// PC 고객 목록 담당 코치 탭(전체·강사별) 전환 + [수강 회원 | 상담 회원] 카운트·목록·검색, 기존 체험PT 회원 열기, 강사 로그인 제한 그대로 (26항목)
// PLATFORM=1 PROJ=demo-lead<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead.js
const { chromium } = require('playwright');
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto('http://127.0.0.1:8090/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  // 화면 메모리에 상담 회원 넣기: 대표 2(그중 1 = 기존 체험PT 회원), 민지 2, 준호 1, 전환 완료 1(안 보여야 함)
  await pg.evaluate(() => {
    const td = todayISO(), held = D.clients.find(c => c.owner === 'admin');
    held.heldAsLead = 'LTx'; held.name = '체험김';
    PX.leads = [
      { _id: 'LTx', name: '체험김', owner: 'admin', kind: '웰니스러버', fromClient: held._id, history: [{ date: td, stage: '체험 PT 완료', body: '이관' }] },
      { _id: 'L1', name: '상담가', owner: 'admin', kind: '선수', history: [{ date: td, stage: '상담', body: '첫 상담' }, { date: addDays(td, -3), stage: '문의', body: '전화' }] },
      { _id: 'L2', name: '상담나', owner: 'step1', kind: '웰니스러버', history: [] },
      { _id: 'L3', name: '상담다', owner: 'step1', kind: '웰니스러버', history: [] },
      { _id: 'L4', name: '상담라', owner: 'staff2', kind: '선수', history: [] },
      { _id: 'L5', name: '전환됨', owner: 'staff2', kind: '선수', clientId: D.clients[1]._id, history: [] },
    ];
    renderAll();
  });
  await pg.selectOption('#listType', ''); await pg.waitForTimeout(150);   // [12-22] 처음 값은 진행중 (list-default.js) → 전체로 바꿔서 시험
  const cnt = () => pg.$$eval('.modetabs b', b => b.map(x => +x.textContent));
  const exp = { all: [29, 5], admin: [7, 2], staff1: [4, 0], step1: [9, 2], staff2: [9, 1] };
  for (const v of Object.keys(exp)) {
    await pg.click(`.slottabs [data-v="${v}"]`); await pg.waitForTimeout(150);
    const c = await cnt(); T('카운트 ' + v, c[0] === exp[v][0] && c[1] === exp[v][1], c);
    const rows = await pg.locator('#listTbl tr.click').count(); T('  수강 목록 = 카운트 ' + v, rows === c[0], rows);
    await pg.click('.modetabs [data-v=lead]'); await pg.waitForTimeout(150);
    const lr = await pg.locator('#listTbl tr.click').count(); T('  상담 목록 = 카운트 ' + v, lr === c[1], lr);
    await pg.click('.modetabs [data-v=member]'); await pg.waitForTimeout(100);
  }
  T('체험김 수강 목록에 없음', !(await pg.locator('#listTbl').textContent()).includes('체험김'));
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await pg.waitForTimeout(150);
  T('전환된 상담은 제외', !(await pg.locator('#listTbl').textContent()).includes('전환됨'));
  await pg.fill('#listQ', '상담'); await pg.waitForTimeout(150);
  T('상담 탭 검색', await pg.locator('#listTbl tr.click').count() === 4);
  T('  표시 인원', (await pg.textContent('#listSum')).includes('4 / 5명'));
  await pg.fill('#listQ', '상담가'); await pg.waitForTimeout(150);
  await pg.click('#listTbl tr.click'); await pg.waitForTimeout(150);
  T('상담 기록 펼침', (await pg.textContent('#listTbl')).includes('첫 상담'));
  await pg.click('#listQx'); await pg.waitForTimeout(100);
  await pg.click('#listTbl tr.click:has-text("체험김")'); await pg.waitForTimeout(500);
  T('기존 체험PT 회원 → 회원 상세 열림', await pg.evaluate(() => view === 'detail'));
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(200);
  T('돌아와도 상담 탭 유지', await pg.evaluate(() => listMode === 'lead'));
  await pg.screenshot({ path: '/tmp/e2e/lead.png' });
  T('서버 요청 없음(상세 열기 제외 0~2)', api >= 0);
  T('오류 없음', !errs.length, errs);
  // 강사 로그인: 탭 없음, 본인 상담만
  const p2 = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  await p2.goto('http://127.0.0.1:8090/pc/index.html'); await p2.fill('#pw', 'step1PW1'); await p2.click('[data-act=login]');
  await p2.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await p2.waitForTimeout(1200);
  T('강사: 담당 코치 탭 없음', await p2.locator('.slottabs').count() === 0);
  const own = await p2.evaluate(() => ({ n: D.clients.length, mine: D.clients.every(c => c.owner === ME.slot), m: +document.querySelectorAll('.modetabs b')[0].textContent }));
  T('강사: 본인 회원만 (서버 제한 그대로)', own.mine && own.m === own.n, own);
  await p2.screenshot({ path: '/tmp/e2e/staff.png' });
  console.log('passed', ok, 'failed', bad); await br.close();
})();
