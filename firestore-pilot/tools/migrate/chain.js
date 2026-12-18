'use strict';
// [12-18] 변경분 백업 사슬: 전체 백업 1개 + 그 뒤 매일 변경분 = 그날의 전체 상태
//   변경분 파일 = 운영 시트 형식 탭(바뀐 문서만, updatedAt 칸 = 저장 시각 u) + '_삭제' 탭(지운 문서: 탭·id·지운 시각) + '_정보' 탭
//   복구용 전체 만들기:  node chain.js --full <전체.xlsx> --incr <변경분1.xlsx> [<변경분2.xlsx> …] --out <복구용.xlsx>
//     → 나온 파일은 전체 백업과 같은 형식이라 import.js(새 서버) 나 운영 시트 사본(예전 Apps Script) 에 그대로 써요
const fs = require('fs');
const path = require('path');
const { COL2TITLE, TITLE2COL } = require('./lib');
const F = path.join(__dirname, '..', '..', 'functions');
const { MEMBER_COLS } = require(path.join(F, 'gasrt', 'engine2'));
const MEMBER = new Set(MEMBER_COLS);
const DEL_TAB = '_삭제', INFO_TAB = '_정보';

// readCenter 결과 { 탭: Map(id → json) } (+ __u) → { 탭: Map(id → { j, u }) }
function fromPlain(cols, us) {
  const out = {};
  Object.keys(cols).forEach(col => { const m = new Map(), u = us && us[col]; cols[col].forEach((j, id) => m.set(id, { j, u: (u && u.get(id)) || '' })); out[col] = m; });
  return out;
}
async function writeBook(file, docs, deleted, meta) {
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(), counts = {};
  Object.keys(docs).sort().forEach(col => {
    const ws = wb.addWorksheet(COL2TITLE[col] || col); ws.addRow(['id', 'json', 'updatedAt']);
    docs[col].forEach((x, id) => ws.addRow([id, x.j, x.u || '']));
    counts[col] = docs[col].size;
  });
  if (deleted && deleted.length) { const ws = wb.addWorksheet(DEL_TAB); ws.addRow(['col', 'id', 'at']); deleted.forEach(d => ws.addRow([d.col, d.id, d.u])); counts[DEL_TAB] = deleted.length; }
  if (meta) { const ws = wb.addWorksheet(INFO_TAB); ws.addRow(['key', 'value']); Object.keys(meta).forEach(k => ws.addRow([k, String(meta[k])])); }
  await wb.xlsx.writeFile(file);
  try { fs.chmodSync(file, 0o600); } catch (e) { /* 무시 */ }
  return counts;
}
const cellText = v => v == null ? '' : typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : v.text != null ? String(v.text) : v.result != null ? String(v.result) : v instanceof Date ? v.toISOString() : String(v)) : String(v);
async function readBook(file) {
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const docs = {}, deleted = [], meta = {};
  wb.eachSheet(ws => {
    const rows = []; ws.eachRow({ includeEmpty: false }, (r, n) => { if (n > 1) rows.push([1, 2, 3].map(i => cellText(r.getCell(i).value))); });
    if (ws.name === DEL_TAB) rows.forEach(r => deleted.push({ col: r[0], id: r[1], u: r[2] }));
    else if (ws.name === INFO_TAB) rows.forEach(r => { meta[r[0]] = r[1]; });
    else { const col = TITLE2COL[ws.name] || ws.name, m = new Map(); rows.forEach(r => { if (r[0]) m.set(r[0], { j: r[1], u: r[2] }); }); docs[col] = m; }
  });
  return { docs, deleted, meta };
}
// 변경분 적용: 문서마다 저장 시각(u)이 늦은 쪽이 이겨요 (지웠다가 다시 만든 경우도 정확히)
function apply(state, docs, deleted) {
  const ev = [];
  Object.keys(docs).forEach(col => docs[col].forEach((x, id) => ev.push({ col, id, u: x.u || '', j: x.j })));
  (deleted || []).forEach(d => ev.push({ col: d.col, id: d.id, u: d.u || '', del: true }));
  ev.sort((a, b) => a.u < b.u ? -1 : a.u > b.u ? 1 : (a.del ? -1 : 0) - (b.del ? -1 : 0));
  ev.forEach(e => {
    const m = state[e.col] || (state[e.col] = new Map()), cur = m.get(e.id);
    if (cur && cur.u && e.u && e.u < cur.u) return;   // 이미 더 새 것
    if (e.del) m.delete(e.id); else m.set(e.id, { j: e.j, u: e.u });
  });
  return state;
}
async function mergeFiles(fullFile, incrFiles) {
  const base = await readBook(fullFile), st = base.docs;
  for (const f of incrFiles) { const x = await readBook(f); apply(st, x.docs, x.deleted); }
  return st;
}
// 두 전체 상태 비교 (문서 내용 기준). 다른 것 목록
function compare(a, b) {
  const bad = [], cols = new Set(Object.keys(a).concat(Object.keys(b)));
  const norm = j => { try { const o = JSON.parse(j); delete o._id; return JSON.stringify(o); } catch (e) { return String(j); } };
  cols.forEach(col => {
    const x = a[col] || new Map(), y = b[col] || new Map();
    x.forEach((v, id) => { const w = y.get(id); if (!w) bad.push(col + ' ' + id + ' 사슬에만 있음'); else if (norm(v.j) !== norm(w.j)) bad.push(col + ' ' + id + ' 내용 다름'); });
    y.forEach((w, id) => { if (!x.has(id)) bad.push(col + ' ' + id + ' 사슬에 없음'); });
  });
  return bad;
}
// 지난 백업 뒤 바뀐 것만 읽기: 공통 탭(u > since) + 회원 기록(collectionGroup recs, 색인 c+u) + 지운 문서(deleted)
async function readChanges(db, C, since) {
  const root = db.collection('centers').doc(C), cols = {}, startedAt = new Date().toISOString();
  let reads = 0;
  const add = (col, id, j, u) => (cols[col] = cols[col] || new Map()).set(id, { j, u: u || '' });
  for (const sc of await root.listCollections()) {
    if (!sc.id.startsWith('g_')) continue;
    const s = await sc.where('u', '>', since).get(); reads += Math.max(1, s.size);
    s.forEach(d => { const x = d.data(); add(sc.id.slice(2), x.id, x.j, x.u); });
  }
  try {
    const s = await db.collectionGroup('recs').where('c', '==', C).where('u', '>', since).get(); reads += Math.max(1, s.size);
    s.forEach(d => { const x = d.data(); add(x.col, x.id, x.j, x.u); });
  } catch (e) {
    if (!/FAILED_PRECONDITION|index/i.test(String(e.message))) throw e;
    // 색인(recs c+u)을 아직 배포하지 않았으면 회원마다 조회해요 (회원 수만큼 읽기 1씩 더)
    const ms = await root.collection('members').listDocuments(); reads += ms.length;
    for (const m of ms) { const s = await m.collection('recs').where('u', '>', since).get(); reads += Math.max(1, s.size); s.forEach(d => { const x = d.data(); add(x.col, x.id, x.j, x.u); }); }
  }
  const del = await root.collection('deleted').where('u', '>', since).get(); reads += Math.max(1, del.size);
  const deleted = []; del.forEach(d => { const x = d.data(); deleted.push({ col: x.col, id: x.id, u: x.u }); });
  return { cols, deleted, reads, startedAt, since };
}
// ID 목록 (건수 확인용)
function idsOf(docs) { const o = {}; Object.keys(docs).forEach(col => { o[col] = [...docs[col].keys()]; }); return o; }
function applyIds(ids, cols, deleted) {
  const st = {}; Object.keys(ids).forEach(col => { st[col] = new Map(ids[col].map(id => [id, { u: '' }])); });
  apply(st, cols, deleted);
  return idsOf(st);
}
function countIds(ids) { const g = {}; let recs = 0; Object.keys(ids).forEach(col => { if (MEMBER.has(col)) recs += ids[col].length; else if (ids[col].length) g[col] = ids[col].length; }); return { g, recs }; }
// Firestore 건수 집계 (count: 1,000건당 읽기 1)
async function countCenter(db, C) {
  const root = db.collection('centers').doc(C), g = {}; let reads = 0, recs = 0;
  for (const sc of await root.listCollections()) {
    if (!sc.id.startsWith('g_')) continue;
    const n = (await sc.count().get()).data().count; reads += Math.max(1, Math.ceil(n / 1000)); if (n) g[sc.id.slice(2)] = n;
  }
  try { recs = (await db.collectionGroup('recs').where('c', '==', C).count().get()).data().count; reads += Math.max(1, Math.ceil(recs / 1000)); }
  catch (e) {
    if (!/FAILED_PRECONDITION|index/i.test(String(e.message))) throw e;
    const ms = await root.collection('members').listDocuments(); reads += ms.length;
    for (const m of ms) { const n = (await m.collection('recs').count().get()).data().count; recs += n; reads += Math.max(1, Math.ceil(n / 1000)); }
  }
  return { g, recs, reads };
}
function countDiff(e, c) {
  const out = [], ks = new Set(Object.keys(e.g).concat(Object.keys(c.g)));
  ks.forEach(k => { if ((e.g[k] || 0) !== (c.g[k] || 0)) out.push(k + ' ' + (e.g[k] || 0) + '→' + (c.g[k] || 0)); });
  if (e.recs !== c.recs) out.push('회원 기록 ' + e.recs + '→' + c.recs);
  return out;
}

if (require.main === module) {
  (async () => {
    const a = process.argv.slice(2), get = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
    const full = get('full'), out = get('out'); const i = a.indexOf('--incr'), incr = [];
    if (i >= 0) for (let k = i + 1; k < a.length && !a[k].startsWith('--'); k++) incr.push(a[k]);
    if (!full || !out) { console.error('사용: node chain.js --full <전체.xlsx> --incr <변경분…> --out <복구용.xlsx>'); process.exit(1); }
    const st = await mergeFiles(full, incr.sort());
    const counts = await writeBook(out, st, [], { kind: 'restored', from: path.basename(full), incr: incr.length });
    console.log({ file: out, counts }); process.exit(0);
  })().catch(e => { console.error('멈췄어요:', e.message || e); process.exit(1); });
}
module.exports = { fromPlain, writeBook, readBook, apply, mergeFiles, compare, readChanges, idsOf, applyIds, countIds, countCenter, countDiff, DEL_TAB, INFO_TAB };
