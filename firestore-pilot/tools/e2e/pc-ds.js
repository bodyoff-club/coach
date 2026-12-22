// PC 회원 관리 디자인 v2 (12-21): 오늘의 컨디션(좌)·확인할 사항(우) 좌우 배치, 상태 숫자 → 그 상태 회원만, 확인할 사항 펼치기(예전 알림 띠 버튼 그대로),
// 날짜 바·오늘, 상담 회원 전환, 강사 화면, 다른 탭·회원 상세는 예전 디자인(main.ds 없음), 누르는 동안 서버 요청 0
// PROJ=demo-ds<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-ds.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const rect = (pg, sel) => pg.$eval(sel, e => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; });
(async () => {
  const br = await chromium.launch(); const errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  T('머리글 BODY OFF GYM + ADMIN', (await pg.textContent('.brand h1')) === 'BODY OFF GYM' && (await pg.textContent('#roleBadge')) === 'ADMIN' && await pg.isVisible('#roleBadge'));
  T('메뉴 첫 탭 = 회원 관리(선택)', (await pg.textContent('#tabs [data-v=list]')).trim() === '회원관리' && (await pg.getAttribute('#tabs [data-v=list]', 'aria-selected')) === 'true');
  T('회원 관리 = main.ds · 사이드바', await pg.evaluate(() => $('main').classList.contains('ds') && document.body.classList.contains('hasnav')));
  // 메모리에서만 상태 만들기: 주의(피로 9)·새 통증 신고·과제 곧 종료·시합
  await pg.evaluate(() => {
    const vis = visClients(), td = todayISO();
    D.checkins = D.checkins.filter(x => x.clientId !== vis[0]._id); D.checkins.push({ _id: 'z1', clientId: vis[0]._id, date: td, sleep: 5, fatigue: 9, stress: 5 });
    D.selfpain.push({ _id: 'z2', clientId: vis[1]._id, date: td, items: [{ region: 'shoulder_r', v: 8 }] });
    D.tasks.push({ _id: 'z3', clientId: vis[2]._id, name: '시험 과제', start: addDays(td, -10), end: addDays(td, 2), days: [0, 1, 2, 3, 4, 5, 6] });
    vis[3].type = '선수'; D.comps.push({ _id: 'cpz4', clientId: vis[3]._id, name: '시험 대회', start: addDays(td, 3), end: addDays(td, 3), status: '예정', level: '일반 시합', rev: 1 });   // [12-22] 시합 = comps 탭 (특이사항 체크 아님)
    renderAll();
  });
  const L = await rect(pg, '#listSum .dcard'), R = await rect(pg, '.ckcard');
  T('1440: 오늘의 컨디션 왼쪽 · 확인할 사항 오른쪽 같은 줄', L.r < R.l && Math.abs(L.t - R.t) <= 1 && Math.abs(L.b - R.b) <= 1, [L, R]);
  const tblTop = (await rect(pg, '#listTbl')).t;
  T('1440: 회원 표가 첫 화면 위쪽에서 시작', tblTop < 600, tblTop);
  const rows = await pg.$$eval('.ckrow', b => b.map(x => ({ k: x.dataset.v, n: x.querySelector('.ckn').textContent })));
  console.log('확인할 사항', JSON.stringify(rows));
  T('확인할 사항 = 통증·과제 + 있을 때만 주의·시합', ['pain', 'task', 'danger', 'match'].every(k => rows.some(r => r.k === k)) && rows[0].k === 'pain' && rows[1].k === 'task');
  const api0 = api;
  await pg.click('.ckrow[data-v=pain]'); await pg.waitForTimeout(150);
  T('통증 확인 펼침 → 회원 버튼', (await pg.$$('.ckmore [data-act=painGo]')).length >= 1 && (await pg.getAttribute('.ckrow[data-v=pain]', 'aria-expanded')) === 'true');
  T('  새 통증 표시', (await pg.textContent('.ckmore')).includes('새 통증 1'));
  await pg.click('.ckrow[data-v=task]'); await pg.waitForTimeout(150);
  T('과제 펼침 → openTask 버튼(D-2)', (await pg.$$('.ckmore [data-act=openTask]')).length >= 1 && (await pg.textContent('.ckmore')).includes('D-2'));
  await pg.click('.ckrow[data-v=danger]'); await pg.waitForTimeout(150);
  T('컨디션 주의 펼침 → 피로 9', (await pg.textContent('.ckmore')).includes('피로 9'));
  T('7일 내 시합 예정 1명', (await pg.textContent('.ckrow[data-v=match] .ckn')) === '1명');   // 누르면 그 선수만 보기: pc-comp.js
  if (await pg.$('.ckrow[data-v=ls]')) { await pg.click('.ckrow[data-v=ls]'); await pg.waitForTimeout(150); T('수업 확인 펼침 → lsGo·다시 알림 버튼', (await pg.$$('.ckmore [data-act=lsGo]')).length >= 1); }
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-확인할사항-펼침.png' });
  await pg.click('.ckmore .ckx'); await pg.waitForTimeout(150);
  T('접기', !(await pg.$('.ckmore')));
  // 상태 숫자 → 그 상태만
  const all = await pg.$$eval('#listTbl tbody tr', t => t.length);
  const nd = +(await pg.textContent('#listSum [data-v=danger] b'));
  await pg.click('#listSum [data-v=danger]'); await pg.waitForTimeout(150);
  const shown = await pg.$$eval('#listTbl tbody tr', t => t.map(r => r.querySelector('.lsdot .dot').className));   // 12-21 상태 = 회원명 왼쪽 점
  T('주의 누름 → 주의 회원만', shown.length === nd && shown.every(c => c.includes('danger')), [nd, shown.length]);
  T('  눌림 표시·표시 인원', (await pg.getAttribute('#listSum [data-v=danger]', 'aria-pressed')) === 'true' && (await pg.textContent('#listCap')).includes(`표시 ${nd}명 / ${all}명`));
  T('  컨디션 숫자는 그대로(걸러도 전체 기준)', +(await pg.textContent('#listSum [data-v=danger] b')) === nd);
  await pg.click('#listCap [data-act=listStat]'); await pg.waitForTimeout(150);
  T('전체 보기 → 다시 전체', (await pg.$$eval('#listTbl tbody tr', t => t.length)) === all && !(await pg.textContent('#listCap')).trim());
  await pg.click('#listSum [data-v=ok]'); await pg.click('#listSum [data-v=ok]'); await pg.waitForTimeout(150);
  T('같은 숫자 두 번 → 해제', (await pg.$$eval('#listTbl tbody tr', t => t.length)) === all);
  // 날짜 바
  await pg.click('[data-act=listDay][data-n="-1"]'); await pg.waitForTimeout(150);
  T('전날 → 오늘 버튼 눌림 해제', (await pg.getAttribute('.dnow', 'aria-pressed')) === 'false');
  await pg.click('.dnow'); await pg.waitForTimeout(150);
  T('오늘 → 눌림', (await pg.getAttribute('.dnow', 'aria-pressed')) === 'true');
  await pg.$eval('#listDateIn', e => { e.value = '2026-12-01'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await pg.waitForTimeout(150);
  T('날짜 고르기(숨은 달력 칸) → 12월 1일', (await pg.textContent('.dpick b')).startsWith('12월 1일'));
  await pg.click('.dnow'); await pg.waitForTimeout(100);
  T('펼치기·상태·날짜 누르는 동안 서버 요청 0', api === api0, api - api0);
  // 머리글 정렬 그대로
  await pg.click('th.sortth [data-v=name]'); await pg.waitForTimeout(100);
  T('머리글 정렬 그대로(회원명 ▲)', (await pg.textContent('th.sortth.on .sorti')) === '▲' && (await pg.textContent('th.sortth.on')).includes('회원명'));
  if (SHOT) { await pg.selectOption('#listSort', 'risk'); await pg.waitForTimeout(100); await pg.screenshot({ path: SHOT + '/1-회원관리-1440.png' }); }
  // 상담 회원
  await pg.click('.modetabs [data-v=lead]'); await pg.waitForTimeout(150);
  T('상담 회원: 제목 줄 유지·회원 추가 없음·표', !(await pg.$('.dsh [data-act=toggleAdd]')) && !!(await pg.$('#listSum')) && (await pg.textContent('.dsh h2')) === '회원 관리');
  await pg.click('.modetabs [data-v=member]'); await pg.waitForTimeout(150);
  // 회원 상세·다른 탭도 공통 디자인(12-21 2차)
  await pg.click('#listTbl tbody tr.click td.cname'); await pg.waitForTimeout(300);
  T('회원 상세 = 공통 디자인(ds)', await pg.evaluate(() => view === 'detail' && $('main').classList.contains('ds')));
  for (const v of ['pass', 'sched', 'pay', 'app', 'lib', 'set']) {
    await pg.click(`#tabs [data-v=${v}]`); await pg.waitForTimeout(250);
    T(`  ${v} 탭 = 공통 디자인(ds)`, await pg.evaluate(() => $('main').classList.contains('ds')));
  }
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(200);
  T('다시 회원 관리 = ds', await pg.evaluate(() => $('main').classList.contains('ds')));
  // 좁은 화면: 위아래로
  await pg.setViewportSize({ width: 820, height: 1180 }); await pg.waitForTimeout(200);
  const L2 = await rect(pg, '#listSum .dcard'), R2 = await rect(pg, '.ckcard');
  T('820: 컨디션 위 · 확인할 사항 아래', R2.t >= L2.b && Math.abs(L2.l - R2.l) <= 1, [L2, R2]);
  T('820: 가로 넘침 없음', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-패드-세로-820.png' });
  await pg.setViewportSize({ width: 390, height: 844 }); await pg.waitForTimeout(200);
  T('390: 가로 넘침 없음', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  T('390: 표 회원명 칸 고정(sticky)', await pg.$eval('#listTbl tbody td.cname', e => getComputedStyle(e).position === 'sticky'));
  await pg.close();
  // 강사 화면
  const p2 = await br.newPage({ viewport: { width: 1440, height: 900 } }); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'staff2PW1'); await p2.click('[data-act=login]');
  await p2.waitForSelector('#listSum .dcard', { timeout: 20000 }); await p2.waitForTimeout(800);
  T('강사: COACH 배지 · 담당 강사 필터 없음 · 회원 추가 있음', (await p2.textContent('#roleBadge')) === 'COACH' && !(await p2.$('.slottabs')) && !!(await p2.$('.dsh [data-act=toggleAdd]')));
  if (SHOT) await p2.screenshot({ path: SHOT + '/4-강사-화면.png' });
  await p2.close();
  T('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3));
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
