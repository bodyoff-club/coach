'use strict';
// 백업·복구용 내보내기: Firestore 센터 → 운영 시트와 같은 형식의 xlsx (탭마다 id · json · updatedAt)
//   이 파일을 기존 운영 시트의 '사본'에 탭별로 붙여넣으면 기존 Apps Script 가 그대로 읽어요 (전환 뒤 새 기록까지 되돌리기)
//
//   [12-18 읽기 줄이기] 두 가지 방식 (자동 백업 bodyoff-backup.sh 가 골라서 불러요)
//   node backup.js --project P [--center bodyoff] --out DIR --mode full  [--state DIR]
//        전체 백업 (주 1회). 센터 전체를 한 번 읽고, 그 읽은 내용으로 복구 검증(파일을 다시 읽어 비교)·서버 조회(읽기 전용)·
//        '지난 전체 + 그 뒤 변경분 = 이번 전체' 확인까지 해요 (센터 전체를 두 번 읽지 않아요)
//   node backup.js --project P [--center bodyoff] --out DIR --mode incr  --state DIR
//        변경분 백업 (매일). 지난 백업 뒤 저장 시각(u)이 바뀐 문서 + 지운 문서(deleted) 만 읽어요. 건수 집계로 빠진 것이 없는지 확인
//   (--mode 없이 부르면 예전처럼 전체 xlsx 만 만들어요)
//   복구: node chain.js --full <전체.xlsx> --incr <변경분.xlsx…> --out <복구용 전체.xlsx>
const fs = require('fs');
const path = require('path');
const os = require('os');
const { readCenter, F } = require('./store');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore, FieldValue } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const chain = require('./chain');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

async function backup(o) {   // 예전 방식 (전체 xlsx 만). 이전 직후 백업 등에서 그대로 써요
  const db = o.db || getFirestore(initializeApp({ projectId: o.project }, 'bak' + Date.now())), C = o.center || 'bodyoff';
  const cols = await readCenter(db, C);
  const dir = o.out || path.join(os.homedir(), 'bodyoff-backup'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, C + '-' + stamp() + '.xlsx');
  const counts = await chain.writeBook(f, chain.fromPlain(cols), [], null);
  return { file: f, counts };
}

// 사용량 기록: 도구가 읽은 수도 서버 사용량 문서에 같이 남겨요 (실행 1번 = 쓰기 1번)
async function usage(db, C, op, reads) {
  const mo = new Date(Date.now() + 9 * 3600e3).toISOString(), m = mo.slice(0, 7), day = mo.slice(8, 10), inc = FieldValue.increment;
  await db.collection('centers').doc(C).collection('usage').doc(m).set({ reads: inc(reads), u: new Date().toISOString(), days: { [day]: { reads: inc(reads) } }, ops: { [op]: { n: inc(1), reads: inc(reads) } } }, { merge: true }).catch(() => { /* 기록 실패는 백업과 무관 */ });
}

const readJ = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const writeJ = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o), { mode: 0o600 }); fs.renameSync(f + '.tmp', f); };

async function run(o) {
  const db = o.db || getFirestore(initializeApp({ projectId: o.project }, 'bak' + Date.now())), C = o.center || 'bodyoff';
  const out = o.out || path.join(os.homedir(), 'bodyoff-backup', 'daily'), st = o.state || path.join(os.homedir(), 'bodyoff-backup', 'state');
  fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(st, { recursive: true });
  const SF = path.join(st, 'chain-' + C + '.json');   // { full: 전체 파일, fullAt, incrs: [변경분 파일…], last: 마지막 백업 시작 시각, ids: { 탭: [ID…] } }
  const S = readJ(SF);
  if (o.mode === 'incr') {
    if (!S || !S.last || !S.full || !fs.existsSync(S.full)) return { ok: false, needFull: true, error: '기준 전체 백업이 없어요 → 전체 백업부터' };
    const since = new Date(Date.parse(S.last) - 10 * 60000).toISOString();   // 10분 겹쳐 읽어요 (저장 시각과 실제 저장 사이 틈)
    const ch = await chain.readChanges(db, C, since);
    const f = path.join(out, C + '-incr-' + stamp() + '.xlsx');
    const counts = await chain.writeBook(f, ch.cols, ch.deleted, { kind: 'incr', center: C, since, startedAt: ch.startedAt });
    // 빠진 것 확인: 지금까지의 ID 목록 + 이번 변경분 → 탭별 건수를 Firestore 건수 집계(1,000건당 읽기 1)와 비교
    const ids = chain.applyIds(S.ids || {}, ch.cols, ch.deleted);
    const cnt = await chain.countCenter(db, C);
    const expect = chain.countIds(ids), diff = chain.countDiff(expect, cnt);
    const reads = ch.reads + cnt.reads;
    await usage(db, C, 'backupIncr', reads);
    if (diff.length) return { ok: false, needFull: true, file: f, counts, reads, error: '건수 불일치 ' + diff.join(', ') };
    writeJ(SF, Object.assign({}, S, { incrs: (S.incrs || []).concat([f]), last: ch.startedAt, ids }));
    return { ok: true, mode: 'incr', file: f, counts, deleted: ch.deleted.length, reads };
  }
  // 전체
  // 사슬 확인 준비: 지난 백업 뒤 바뀐 것을 먼저 읽어 둬요 (바뀐 문서만이라 적어요)
  const hasChain = !!(S && S.full && fs.existsSync(S.full) && (S.incrs || []).every(x => fs.existsSync(x)));
  const ch = hasChain ? await chain.readChanges(db, C, new Date(Date.parse(S.last) - 10 * 60000).toISOString()) : null;
  const startedAt = new Date().toISOString();
  const cols = await readCenter(db, C);
  const docs = chain.fromPlain(cols, cols.__u);
  const f = path.join(out, C + '-' + stamp() + '.xlsx');
  const counts = await chain.writeBook(f, docs, [], { kind: 'full', center: C, startedAt });
  // ① 파일 복구 검증: 방금 쓴 파일을 이전 도구로 다시 읽어 지금 읽은 내용과 문서 해시 비교 (Firestore 를 다시 읽지 않아요)
  const { verify } = require('./verify');
  const v = await verify({ db, center: C, source: f, got: cols, readOnly: true });
  // ② 변경분 사슬 확인: 지난 전체 + 그 뒤 변경분들 = 이번 전체 (변경분만으로도 정확히 복구되는지)
  let chainOk = null, chainBad = [];
  if (hasChain) {
    const merged = chain.apply(await chain.mergeFiles(S.full, S.incrs || []), ch.cols, ch.deleted);
    // 사슬 확인 직후~전체 읽기 사이에 저장된 문서는 빼고 비교해요 (그 사이 저장은 정상)
    chainBad = chain.compare(merged, docs).filter(b => { const [col, id] = b.split(' '); const x = docs[col] && docs[col].get(id); return !(x && x.u && x.u >= ch.startedAt); });
    chainOk = !chainBad.length;
  }
  const reads = (cols.__reads || 0) + (v.reads || 0) + (ch ? ch.reads : 0);
  await usage(db, C, 'backupFull', reads);
  if (!v.ok) return { ok: false, file: f, counts, verify: v, reads, error: '복구 검증 불일치' };
  writeJ(SF, { full: f, fullAt: startedAt, incrs: [], last: startedAt, ids: chain.idsOf(docs) });
  return { ok: true, mode: 'full', file: f, counts, reads, server: v.server, session: v.session, chainOk, chainBad: chainBad.slice(0, 20) };
}

if (require.main === module) {
  const mode = arg('mode', '');
  const p = mode ? run({ project: arg('project'), center: arg('center', 'bodyoff'), out: arg('out'), state: arg('state'), mode }) : backup({ project: arg('project'), center: arg('center', 'bodyoff'), out: arg('out') });
  p.then(r => { console.log(r); if (r.file) console.log("file: '" + r.file + "'"); process.exit(r.ok === false ? 2 : 0); }).catch(e => { console.error(e.message || e); process.exit(1); });
}
module.exports = { backup, run };
