// [12-21] PC 회원 관리 등록 방식 = 모바일과 같게: 수강 회원 탭 '+ 회원 추가' / 상담 회원 탭 '+ 상담 추가'
//   상담 추가(이름·담당 코치·상담일·진행 단계·상담 내용 → tlead) · 상담 기록 더하기 · 수강 회원 전환(tconvert, 같은 이름 확인) ·
//   강사 = 본인 상담만·담당 고르기 없음 · 모바일에서 같은 상담 회원 보임 · 성별 남/여 버튼 · 회원 정보 수정 제목·'수강 종료' 체크
// PLATFORM=1 PROJ=demo-la<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-add.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  let dlg = 'accept';
  const page = async () => { const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => (dlg === 'accept' ? d.accept() : d.dismiss())); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  const pg = await page(); await login(pg, 'adminPW1');
  await pg.click('.slottabs [data-v=all]'); await sleep(150);
  // 1) 탭별 버튼
  T('수강 회원 탭: + 회원 추가만', await pg.locator('[data-act=toggleAdd].big').count() === 1 && await pg.locator('[data-act=leadAdd]').count() === 0);
  await pg.click('.modetabs [data-v=lead]'); await sleep(150);
  T('상담 회원 탭: + 상담 추가만', await pg.locator('[data-act=leadAdd]').count() === 1 && await pg.locator('[data-act=toggleAdd].big').count() === 0);
  T('  "모바일에서 해요" 안내 없음', !(await pg.textContent('main')).includes('모바일 회원 관리에서 해요'));
  const n0 = await pg.evaluate(() => +document.querySelectorAll('.modetabs b')[1].textContent);
  // 2) 상담 추가 (모바일과 같은 항목)
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  const f = await pg.evaluate(() => ({ h: document.querySelector('.lform h3').textContent, keys: [...document.querySelectorAll('.lform [data-lf]')].map(x => x.dataset.lf), st: [...document.querySelectorAll('.lform [data-lf=stage] option')].map(o => o.textContent), max: document.querySelector('[data-lf=date]').max, d: document.querySelector('[data-lf=date]').value }));
  T('상담 추가 양식 항목 = 모바일(이름·담당 코치·상담일·진행 단계·상담 내용)', f.h === '상담 회원 추가' && f.keys.join() === 'full,owner,date,stage,trialDate,time,body', f);
  T('  진행 단계 2개(12-21: 체험 PT 예정·보류)', f.st.join() === '체험 PT 예정,보류', f.st);
  T('  상담일 기본 오늘·오늘까지(12-22 체험 예약 날짜 따로)', f.d === f.max, f);
  await pg.click('[data-act=leadSave]'); await sleep(200);
  T('  빈 내용이면 저장 안 함', await pg.evaluate(() => !!LF && !PX.leads.some(l => l.name === '상담새로')));
  await pg.fill('[data-lf=full]', '상담새로'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.selectOption('[data-lf=stage]', '체험 PT 예정'); await pg.fill('[data-lf=body]', '평일 저녁 희망\n무릎 통증');
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-상담-추가.png' });
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const L1 = await pg.evaluate(() => PX.leads.find(l => l.name === '상담새로'));
  T('저장 → 서버 상담 기록(담당 step1·단계·내용)', L1 && L1.owner === 'step1' && L1.history.length === 1 && L1.history[0].stage === '체험 PT 예정' && L1.history[0].body === '평일 저녁 희망\n무릎 통증', L1);
  T('  양식 닫힘·목록에 보임·카운트 +1', await pg.evaluate(n0 => !LF && document.querySelector('#listTbl').textContent.includes('상담새로') && +document.querySelectorAll('.modetabs b')[1].textContent === n0 + 1, n0));
  // 3) 기록 보기(펼침)·상담 기록 더하기(단계 바꾸기)
  await pg.click('#listTbl tr.click:has-text("상담새로") td:first-child'); await sleep(150);
  T('행 누르면 상담 기록 펼침(기존)', (await pg.textContent('#listTbl')).includes('평일 저녁 희망'));
  await pg.click(`[data-act=leadEdit][data-id="${L1._id}"]`); await sleep(150);
  const f2 = await pg.evaluate(() => ({ h: document.querySelector('.lform h3').textContent, keys: [...document.querySelectorAll('.lform [data-lf]')].map(x => x.dataset.lf), st: document.querySelector('[data-lf=stage]').value, hist: document.querySelectorAll('.lform .lent').length, conv: !!document.querySelector('.lform [data-act=leadConv]') }));
  T('상담 기록 양식: 제목·이름/담당 없음·현재 단계 선택·지난 상담·전환 버튼', f2.h === '상담새로 · 상담 기록' && f2.keys.join() === 'date,stage,trialDate,time,body' && f2.st === '체험 PT 예정' && f2.hist === 1 && f2.conv, f2);
  await pg.selectOption('[data-lf=stage]', '보류'); await pg.fill('[data-lf=body]', '체험 완료 · 목요일 저녁');
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const L1b = await pg.evaluate(id => PX.leads.find(l => l._id === id), L1._id);
  T('  기록 추가 → 2건·최근 단계 보류(같은 상담 ID)', L1b.history.length === 2 && await pg.evaluate(id => leadHist(PX.leads.find(l => l._id === id))[0].stage, L1._id) === '보류', L1b.history);
  T('  목록 최근 상담 = 보류', (await pg.textContent(`#listTbl tr.click:has-text("상담새로")`)).includes('보류'));
  // 4) 수강 회원 전환
  await pg.click(`[data-act=leadConv][data-id="${L1._id}"]`); await sleep(150);
  T('전환 양식: 담당 강사 기본 = 상담 담당', await pg.evaluate(() => document.querySelector('.lform h3').textContent === '상담새로 · 수강 회원 전환' && document.querySelector('[data-lf=owner]').value === 'step1'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-전환.png' });
  await pg.click('[data-act=leadConvGo]'); await idle(pg);
  // [12-22] 전환 뒤에는 그 회원 수강권 등록 양식이 바로 열려요(pc-pass-link.js). 여기서는 취소하고 목록을 봐요
  const cv = await pg.evaluate(id => { const l = PX.leads.find(x => x._id === id), c = l && D.clients.find(x => x._id === l.clientId); return { cid: l && l.clientId, owner: c && c.owner, lead: c && c.leadId, mode: listMode, pf: !!(PF && PF.cid === l.clientId && PF.kind === 'add') }; }, L1._id);
  T('전환 → 회원 생성(담당 step1·상담 연결)·수강권 등록 양식', cv.cid && cv.owner === 'step1' && cv.lead === L1._id && cv.mode === 'member' && cv.pf, cv);
  await pg.click('[data-act=pfCancel]'); await pg.click('[data-act=back]'); await sleep(200);
  T('  상담 회원 목록에서 빠짐', await pg.evaluate(n0 => +document.querySelectorAll('.modetabs b')[1].textContent === n0, n0));
  // 5) 같은 이름 확인
  const dupName = await pg.evaluate(() => D.clients.find(c => !c.heldAsLead && c.owner === 'admin').name);
  await pg.click('.modetabs [data-v=lead]'); await pg.click('[data-act=leadAdd]'); await sleep(100);
  await pg.fill('[data-lf=full]', dupName); await pg.selectOption('[data-lf=owner]', 'admin'); await pg.fill('[data-lf=body]', '같은 이름 시험');
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const L2 = await pg.evaluate(n => PX.leads.find(l => l.name === n && !l.clientId), dupName);
  await pg.click(`[data-act=leadConv][data-id="${L2._id}"]`); await sleep(100);
  dlg = 'dismiss'; await pg.click('[data-act=leadConvGo]'); await idle(pg);
  T('같은 이름: 확인 창 취소 → 전환 안 됨·양식 유지', await pg.evaluate(id => !PX.leads.find(l => l._id === id).clientId && !!LF, L2._id));
  dlg = 'accept'; await pg.click('[data-act=leadConvGo]'); await idle(pg);
  T('  확인 → 새 회원으로 전환', await pg.evaluate(id => !!PX.leads.find(l => l._id === id).clientId, L2._id));
  if (await pg.evaluate(() => !!PF)) { await pg.click('[data-act=pfCancel]'); await pg.click('[data-act=back]'); await sleep(200); }
  // 6) 성별 남/여 버튼 (회원 추가)
  await pg.click('.modetabs [data-v=member]'); await pg.click('[data-act=toggleAdd].big'); await sleep(150);
  T('회원 추가: 성별 드롭다운 없음·남/여 버튼(기본 남)', await pg.evaluate(() => !document.querySelector('[data-d="newC.sex"]') && [...document.querySelectorAll('.segpick [role=radio]')].map(b => b.textContent + b.getAttribute('aria-checked')).join() === '남true,여false'));
  await pg.fill('[data-d="newC.name"]', '성별시험'); await pg.click('.segpick [data-v=여]');
  T('  여 누르면 여만 선택', await pg.evaluate(() => [...document.querySelectorAll('.segpick [role=radio]')].map(b => b.getAttribute('aria-checked')).join() === 'false,true'));
  const geo = await pg.evaluate(() => { const s = document.querySelector('.segpick').getBoundingClientRect(), i = document.querySelector('[data-d="newC.name"]').getBoundingClientRect(); return { sh: Math.round(s.height), ih: Math.round(i.height), dt: Math.round(s.top - i.top) }; });
  T('  버튼 높이 = 입력칸(40px)·같은 줄 윗변', geo.sh === geo.ih && Math.abs(geo.dt) <= 1, geo);
  if (SHOT) await pg.screenshot({ path: SHOT + '/4-회원추가-성별.png' });
  await pg.click('[data-act=addClient]'); await pg.waitForFunction(() => D.clients.some(c => c.name === '성별시험'), null, { timeout: 15000 }).catch(() => {}); await sleep(500);
  T('  저장 → sex 여', await pg.evaluate(() => (D.clients.find(c => c.name === '성별시험') || {}).sex === '여'), await pg.evaluate(() => [view, JSON.stringify(drafts.newC), document.getElementById('toast').textContent, canWrite]));
  // 7) 회원 정보 수정: 제목·성별 버튼·수강 종료 체크
  await pg.waitForFunction(() => view === 'detail', null, { timeout: 10000 });
  await pg.click('[data-act=editInfo]'); await sleep(200);
  const ed = await pg.evaluate(() => { const p = [...document.querySelectorAll('.panel')].find(x => x.querySelector('[data-d="edit.name"]')), ck = p.querySelector('label.fchk'), cb = ck.querySelector('input').getBoundingClientRect(), nm = p.querySelector('[data-d="edit.name"]').getBoundingClientRect();
    return { h: p.querySelector('h3').textContent, sel: !!p.querySelector('[data-d="edit.sex"]'), sex: [...p.querySelectorAll('.segpick [aria-checked=true]')].map(b => b.textContent).join(), lab: ck.querySelector('.flab').textContent, tip: ck.title, cbc: Math.round(cb.top + cb.height / 2), inputs: [...p.querySelectorAll('input:not([type=checkbox]),select')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.top + r.height / 2)]; }) }; });
  T('회원 정보 수정 제목·성별 버튼(현재 여)', ed.h === '회원 정보 수정' && !ed.sel && ed.sex === '여', ed);
  T("  '수강 종료' 문구·설명은 툴팁", ed.lab === '수강 종료' && ed.tip.includes('진행중이 우선'), ed);
  T('  체크박스 = 같은 줄 입력칸 세로 가운데(±2px)', ed.inputs.some(x => Math.abs(x[1] - ed.cbc) <= 2), { c: ed.cbc, inputs: ed.inputs });
  await pg.click('.segpick [data-v=남]'); await pg.click('[data-act=saveInfo]'); await pg.waitForFunction(() => (D.clients.find(c => c.name === '성별시험') || {}).sex === '남', null, { timeout: 15000 }).catch(() => {});
  T('  남으로 바꿔 저장', await pg.evaluate(() => (D.clients.find(c => c.name === '성별시험') || {}).sex === '남'));
  if (SHOT) { await pg.click('[data-act=editInfo]'); await sleep(200); await pg.screenshot({ path: SHOT + '/5-회원정보수정.png' }); await pg.click('[data-act=editInfo]'); }
  // 8) 강사: 본인 상담만, 담당 고르기 없음
  const p2 = await page(); await login(p2, 'step1PW1');
  await p2.click('.modetabs [data-v=lead]'); await sleep(150);
  T('강사: 대표 담당 상담 안 보임', await p2.evaluate(() => !document.querySelector('#listTbl').textContent.includes('같은 이름 시험') && PX.leads.every(l => l.clientId || l.owner === ME.slot)));
  await p2.click('[data-act=leadAdd]'); await sleep(100);
  T('  상담 추가: 담당 코치 칸 없음', await p2.locator('[data-lf=owner]').count() === 0);
  await p2.fill('[data-lf=full]', '강사상담'); await p2.fill('[data-lf=body]', '강사가 추가'); await p2.click('[data-act=leadSave]'); await idle(p2);
  T('  저장 → 본인 담당', await p2.evaluate(() => (PX.leads.find(l => l.name === '강사상담') || {}).owner === 'step1'));
  if (SHOT) await p2.screenshot({ path: SHOT + '/2-강사-상담목록.png' });
  // 9) 모바일에도 같은 상담 회원
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  T('모바일: PC에서 추가한 상담 회원 보임', await m.evaluate(() => people.some(p => p && p.prospect && p.name === '강사상담')));
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
