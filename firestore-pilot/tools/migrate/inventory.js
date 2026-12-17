'use strict';
// 1단계: 운영 시트 복제본 조사 (읽기만). 회원 이름·연락처 같은 내용은 출력하지 않아요 (탭·칸 이름·건수·ID만)
//   node inventory.js <복제본.xlsx 또는 csv 폴더> [--slots '{"staff1":"체험PT",...}']
// 결과: 화면 출력 + out/inventory.md (이 파일은 진우님 맥에만 남아요)
const fs = require('fs');
const path = require('path');
const { readSource, parseTabs, testCandidates, memberOf, OPS_COLS, TEAM_COLS } = require('./lib');

(async () => {
  const src = process.argv[2]; if (!src) { console.error('사용: node inventory.js <복제본.xlsx|csv폴더>'); process.exit(1); }
  const si = process.argv.indexOf('--slots'), slotNames = si > 0 ? JSON.parse(process.argv[si + 1]) : {};
  const s = await readSource(src), { cols, problems, unknown } = parseTabs(s);
  const L = [], p = x => { L.push(x); };
  p('# 운영 데이터 조사 결과'); p(''); p('- 파일: ' + path.basename(s.file) + ' (sha256 ' + s.sha256.slice(0, 16) + '…)'); p('- 조사 시각: ' + new Date().toISOString()); p('');
  p('## 탭별 건수'); p(''); p('| 탭 | 건수 | 회원 연결 | 회원 없는 기록 | 칸(필드) 이름 (건수) |'); p('| --- | --- | --- | --- | --- |');
  const cids = new Set((cols.clients || []).map(c => c.id));
  OPS_COLS.concat(TEAM_COLS).filter(c => cols[c]).forEach(col => {
    const rows = cols[col], keys = {};
    rows.forEach(r => Object.keys(r.o).forEach(k => { keys[k] = (keys[k] || 0) + 1; }));
    const linked = col === 'clients' ? '' : rows.filter(r => memberOf(col, r.id, r.o)).length;
    const orphan = col === 'clients' ? '' : rows.filter(r => { const m = memberOf(col, r.id, r.o); return m && !cids.has(m); }).length;
    p('| ' + col + ' | ' + rows.length + ' | ' + linked + ' | ' + orphan + ' | ' + Object.keys(keys).sort((a, b) => keys[b] - keys[a]).map(k => k + '(' + keys[k] + ')').join(', ') + ' |');
  });
  const missing = OPS_COLS.filter(c => !cols[c]); if (missing.length) { p(''); p('- 시트에 없는 탭(아직 기록 없음): ' + missing.join(', ')); }
  if (unknown.length) { p(''); p('## ⚠️ 모르는 탭 (연결할 곳을 정해야 해요)'); unknown.forEach(u => p('- ' + u.title + ' · ' + u.rows + '줄')); }
  // 회원
  const C = cols.clients || [];
  const cnt = f => { const m = {}; C.forEach(c => { const v = f(c.o); m[v] = (m[v] || 0) + 1; }); return m; };
  p(''); p('## 회원 (clients ' + C.length + '명)'); p('');
  const own = cnt(o => o.owner || 'admin'); p('- 담당(슬롯): ' + Object.keys(own).map(k => k + (slotNames[k] ? '(' + slotNames[k] + ')' : '') + ' ' + own[k] + '명').join(', '));
  const ty = cnt(o => o.type || '(없음)'); p('- 구분(type): ' + Object.keys(ty).map(k => k + ' ' + ty[k]).join(', '));
  const trialField = C.filter(c => Object.keys(c.o).some(k => k !== 'owner' && /체험/.test(String(c.o[k]))));
  p('- 담당 외 칸에 \'체험\' 글자가 있는 회원: ' + trialField.length + '명' + (trialField.length ? ' (칸: ' + [...new Set(trialField.flatMap(c => Object.keys(c.o).filter(k => k !== 'owner' && /체험/.test(String(c.o[k])))))].join(', ') + ')' : ''));
  p('- 예전 전용 링크(token) 있는 회원: ' + C.filter(c => c.o.token).length + '명');
  const cr = cols.creds || [];
  const nos = {}; cr.forEach(c => { const n = String(c.o.memberNo || '').toLowerCase(); nos[n] = (nos[n] || 0) + 1; });
  p('- 회원번호 로그인(creds): ' + cr.length + '명 · 해시 없음 ' + cr.filter(c => !c.o.h || !c.o.s).length + ' · 회원번호 중복 ' + Object.values(nos).filter(n => n > 1).length + ' · 회원 없는 로그인 ' + cr.filter(c => !cids.has(c.id)).length);
  p('- 앱 알림 등록(pushsubs): ' + (cols.pushsubs || []).length + '건');
  const tc = testCandidates(cols);
  p(''); p('## 가상·테스트 회원 후보 (' + tc.length + '명) — 확인해 주시면 이전에서 빼요'); tc.forEach(t => p('- ' + t.id + ' · ' + t.name + ' · ' + t.why.join(', ')));
  // 기간
  const dates = {}; Object.keys(cols).forEach(col => cols[col].forEach(r => { const d = String(r.o.date || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d)) { const x = dates[col] = dates[col] || [d, d]; if (d < x[0]) x[0] = d; if (d > x[1]) x[1] = d; } }));
  p(''); p('## 기록 기간'); Object.keys(dates).forEach(c => p('- ' + c + ': ' + dates[c][0] + ' ~ ' + dates[c][1]));
  // 큰 문서
  const big = []; Object.keys(cols).forEach(col => cols[col].forEach(r => { const n = JSON.stringify(r.o).length; if (n > 30000) big.push(col + ' ' + r.id + ' ' + n + '자'); }));
  if (big.length) { p(''); p('## 큰 문서 (3만 자 이상, 잘림 여부 확인)'); big.forEach(b => p('- ' + b)); }
  p(''); p('## 문제 (' + problems.length + '건)'); problems.slice(0, 200).forEach(x => p('- ' + x.col + ' ' + x.row + '행 ' + (x.id || '') + ' · ' + x.kind + (x.len ? ' (' + x.len + '자)' : '')));
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'out', 'inventory.md'), L.join('\n') + '\n');
  console.log(L.join('\n')); console.log('\n→ out/inventory.md 에 저장했어요');
})().catch(e => { console.error(e); process.exit(1); });
