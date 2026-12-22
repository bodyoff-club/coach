'use strict';
// 공통: 운영 시트 복제본(xlsx 또는 탭별 csv 폴더) 읽기 · 규칙
// 시트 형식 (Code.gs sheet_): 탭마다 A=id, B=json(문서 전체), C=updatedAt. 트레이닝기록 D~Q 는 보기용 사본이라 읽지 않아요.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TITLE2COL = { '트레이닝기록': 'training', '기능검사발행': 'apub' };
const COL2TITLE = { training: '트레이닝기록', apub: '기능검사발행' };
// 운영 Code.gs COLS + TEAM 탭(운영엔 없음). 이 밖의 탭은 '모르는 탭'으로 따로 보고해요
const OPS_COLS = ['clients', 'checkins', 'pains', 'rx', 'exercises', 'snapshots', 'assessments', 'notes', 'tasks', 'tlogs', 'msgs', 'selfpain', 'training', 'results', 'reports', 'apub', 'creds', 'pushsubs', 'settings', 'memberstate'];
const TEAM_COLS = ['staff', 'leads', 'notices', 'passes', 'lessondrafts', 'lessonpub', 'lessonacks', 'bookings', 'agenda', 'mdaily'];
// [12-18] 새 서버에서 생긴 탭 (알림함·회원앱 이용 상태·급여 정산). 백업 → 복구 때 빠지지 않게 알아보는 탭에 넣어요
const NEW_COLS = ['inbox', 'appstate', 'payroll', 'comps'];
// 회원 기록이 어느 회원 것인지 (engine2 memberOf 와 같은 규칙)
const memberOf = (col, id, o) => String((o && o.clientId) || ((col === 'results' || col === 'memberstate' || col === 'creds') ? id : '') || '');

function parseCsv(text) {   // RFC 4180 (큰따옴표·줄바꿈 포함 칸)
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const cellText = v => {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t => t.text).join('');
    if (v.text != null) return String(v.text);
    if (v.result != null) return String(v.result);
    if (v instanceof Date) return v.toISOString();
  }
  return String(v);
};

// 결과: { file, sha256, tabs: { 탭이름: [{ id, json, updatedAt }] } }
async function readSource(src) {
  const st = fs.statSync(src), tabs = {};
  let sha = '';
  if (st.isDirectory()) {
    const h = crypto.createHash('sha256');
    fs.readdirSync(src).filter(f => /\.csv$/i.test(f)).sort().forEach(f => {
      const text = fs.readFileSync(path.join(src, f), 'utf8').replace(/^\uFEFF/, ''); h.update(f + '\0' + text);
      // 파일 이름: "시트이름 - 탭이름.csv" (구글 시트 CSV 다운로드) 또는 "탭이름.csv"
      const title = f.replace(/\.csv$/i, '').split(' - ').pop();
      tabs[title] = parseCsv(text).slice(1).map(r => ({ id: String(r[0] || ''), json: String(r[1] || ''), updatedAt: String(r[2] || '') }));
    });
    sha = h.digest('hex');
  } else {
    sha = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex');
    const ExcelJS = require('exceljs');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(src);
    wb.eachSheet(ws => {
      const out = [];
      ws.eachRow({ includeEmpty: false }, (r, n) => { if (n === 1) return; out.push({ id: cellText(r.getCell(1).value), json: cellText(r.getCell(2).value), updatedAt: cellText(r.getCell(3).value) }); });
      tabs[ws.name] = out;
    });
  }
  return { file: path.resolve(src), sha256: sha, tabs };
}

// 탭 → 문서 목록 (JSON 해석). 해석 실패·빈 ID·중복 ID 는 따로 모아요 (가져오지 않고 보고)
function parseTabs(source) {
  const cols = {}, problems = [], unknown = [];
  Object.keys(source.tabs).forEach(title => {
    const col = TITLE2COL[title] || title;
    if (!OPS_COLS.includes(col) && !TEAM_COLS.includes(col) && !NEW_COLS.includes(col)) { unknown.push({ title, rows: source.tabs[title].length }); return; }
    const seen = new Set(), list = [];
    source.tabs[title].forEach((r, k) => {
      const row = k + 2;
      if (!r.id) { if (r.json) problems.push({ col, row, kind: '빈 ID' }); return; }
      if (seen.has(r.id)) { problems.push({ col, row, id: r.id, kind: '중복 ID' }); return; }
      seen.add(r.id);
      let o; try { o = JSON.parse(r.json); } catch (e) { problems.push({ col, row, id: r.id, kind: 'JSON 해석 실패(칸 잘림 의심)', len: r.json.length }); return; }
      if (!o || typeof o !== 'object' || Array.isArray(o)) { problems.push({ col, row, id: r.id, kind: '문서 형식 아님' }); return; }
      delete o._id;
      list.push({ id: r.id, o, updatedAt: r.updatedAt });
    });
    cols[col] = list;
  });
  return { cols, problems, unknown };
}

// 가상·테스트 회원 후보 (운영 TestSeed 규칙 + 이름·메모). 확정은 진우님 확인 후 exclude 파일로
const TEST_NAME = /테스트|가상|샘플|test|demo|sample/i;
function testCandidates(cols) {
  const creds = new Map((cols.creds || []).map(c => [c.id, c.o]));
  return (cols.clients || []).map(c => {
    const why = [];
    if (/^TEST[A-Z0-9]*$/.test(c.id) || /^p\d{2}$/.test(c.id)) why.push('테스트 ID 형식');
    if (TEST_NAME.test(String(c.o.name || ''))) why.push('이름');
    if (TEST_NAME.test(String(c.o.note || ''))) why.push('메모');
    const cr = creds.get(c.id); if (cr && /^T9\d{3}$/.test(String(cr.memberNo || ''))) why.push('테스트 회원번호(T9xxx)');
    return why.length ? { id: c.id, name: String(c.o.name || ''), why } : null;
  }).filter(Boolean);
}
const hashJ = o => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex');
module.exports = { readSource, parseTabs, testCandidates, memberOf, OPS_COLS, TEAM_COLS, NEW_COLS, TITLE2COL, COL2TITLE, hashJ, parseCsv };
