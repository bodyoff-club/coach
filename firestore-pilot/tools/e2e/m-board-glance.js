// [12-24] 모바일 '전체' 시간표 가독성: 강사 칩 → 그 강사 열로 가로 이동(스냅) · 한눈에 보기(1시간 줄 × 강사 좁은 열) · 내리면 위쪽 접기
//  실행: GAS=1 PROJ=demo-gl<새 이름> node tools/e2e/server.js hosting/out/team → SHOT=폴더 node tools/e2e/m-board-glance.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  // 실제 서버로 일정 넣기 (강사 4명 · 겹치는 시간 · 30분 시작 · 종일 개인일정 · 일지 완료)
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1400, height: 900 } });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message));
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.evaluate(async () => {
    const td = todayISO(), own = k => D.clients.filter(c => ownerCode(c) === k && !c.heldAsLead).map(c => c._id);
    const add = o => rpc(Object.assign({ op: 'tsched', act: 'add', len: 50, date: td }, o)).catch(e => console.log('add', e.message));
    const A = own('admin'), S = own('step1'), T2 = own('staff2'), T1 = own('staff1');
    await add({ clientId: A[0], time: '09:00' }); await add({ clientId: A[1], time: '15:00', len: 30, type: '체험' }); await add({ clientId: A[2], time: '15:30' }); await add({ clientId: A[3], time: '18:00', type: '서비스' });
    await rpc({ op: 'tlesson', act: 'complete', clientId: A[0], id: '', draftId: '', reqId: 'r' + Date.now(), rec: { clientId: A[0], date: td, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    if (S[0]) { await add({ clientId: S[0], time: '10:00' }); await add({ clientId: S[1], time: '18:30' }); }
    if (T2[0]) { await add({ clientId: T2[0], time: '11:00' }); await add({ clientId: T2[1], time: '19:00' }); }
    await add({ type: '개인일정', title: '외부 교육', allDay: true, time: '00:00', len: 1440, coach: 'staff1' });   // 종일은 그날을 막아서 수업 없는 강사에게
  });
  const open = async (w, h, at) => {
    const c = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: w, height: h }, deviceScaleFactor: SHOT ? 2 : 1, isMobile: true, hasTouch: true });
    const m = await c.newPage(); m.on('pageerror', e => errs.push(w + ' ' + e.message));
    await m.clock.install({ time: new Date(today + 'T' + (at || '16:10') + ':00+09:00') });
    await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
    return m;
  };
  const m = await open(393, 852);
  await m.evaluate(() => { try { localStorage.removeItem('svMx'); } catch (e) {} TEAM.svMx = false; go(4); scheduleView(0); }); await wait(300);
  ok(await m.$('.svList') && !(await m.$('.svCtl')) && !(await m.$('.svFold')) && !(await m.$('.svMini')), '내 스케줄: 예전 목록 그대로 (칩 줄·접기 없음)');
  await m.evaluate(() => scheduleView(2)); await wait(500);
  const live = await m.evaluate(() => seq(crew.length).filter(i => live[i]));
  ok(await m.$('.svCtl .teamPick') && await m.$('.svCtl .svMxT') && await m.$('.svBoard .svbLane'), '전체: 강사 칩 줄 + 한눈에 버튼 + 시간표');
  ok(!(await m.evaluate(() => TEAM.svMin)), '열 때 지금 시간으로 옮긴 스크롤로는 접히지 않음');
  await m.evaluate(async () => { const sc = document.querySelector('.svbScroll'); await new Promise(r => setTimeout(r, 700)); for (let y = 0; y <= 300; y += 30) { sc.scrollTop = y; await new Promise(r => setTimeout(r, 30)); } }); await wait(300);
  ok(!(await m.evaluate(() => TEAM.svMin)), '손가락 없이 프로그램이 옮긴 스크롤(일정 끌기 자동 스크롤 등)로는 안 접힘');
  // 1) 칩 → 그 강사 열로 이동 (모두 유지)
  const last = live[live.length - 1];
  await m.click('.svCtl .teamPick button[data-c="' + last + '"]'); await wait(700);
  const g1 = await m.evaluate(i => { const sc = document.querySelector('.svbScroll'), ln = sc.querySelector('.svbLane[data-c="' + i + '"]'), r = ln.getBoundingClientRect(), s = sc.getBoundingClientRect(); return { all: seq(crew.length).filter(k => live[k]).every(k => selected.has(k)), left: sc.scrollLeft, max: sc.scrollWidth - sc.clientWidth, fo: !!document.querySelector('.svCtl button.fo[data-c="' + i + '"]'), vis: r.left >= s.left + 40 && r.right <= s.right + 2, snap: getComputedStyle(sc).scrollSnapType }; }, last);
  ok(g1.all, "'모두' 그대로 (필터 안 바뀜)");
  ok(g1.left > 0 && g1.vis && g1.fo, '마지막 강사 칩 → 그 강사 열이 보이게 가로 이동·칩 강조 (scrollLeft ' + g1.left + '/' + g1.max + ')');
  ok(/x/.test(g1.snap), '가로 스냅 (' + g1.snap + ')');
  const first = live[0];
  await m.click('.svCtl .teamPick button[data-c="' + first + '"]'); await wait(700);
  ok(await m.evaluate(() => document.querySelector('.svbScroll').scrollLeft) <= 2, '첫 강사 칩 → 처음 열로 돌아옴');
  await m.click('.svCtl .teamPick button[data-c="' + first + '"]'); await wait(400);
  ok(await m.evaluate(i => selected.size === 1 && selected.has(i), first), '같은 칩 한 번 더 → 그 강사만 (예전 필터)');
  await m.click('.svCtl .teamPick button[data-c="-1"]'); await wait(400);
  ok(await m.evaluate(() => seq(crew.length).filter(k => live[k]).every(k => selected.has(k))), "'모두' → 다시 전체");
  // 3) 내리면 접기 · 맨 위로 올리면 펼침 · 날짜 줄 누르면 펼침
  const h0 = await m.evaluate(() => document.querySelector('.svbScroll').clientHeight);
  const fold = async () => { await m.evaluate(async () => { TEAM.svProg = 0; TEAM.svMinAt = 0; const sc = document.querySelector('.svbScroll'); sc.scrollTop = 0; await new Promise(r => setTimeout(r, 400)); for (let y = 10; y <= 220; y += 30) { document.dispatchEvent(new Event('touchmove')); sc.scrollTop = y; await new Promise(r => setTimeout(r, 40)); } }); await wait(400); };
  await m.evaluate(() => { TEAM.svProg = 0; TEAM.svMinAt = 0; }); await fold();
  const f1 = await m.evaluate(() => ({ min: document.querySelector('.sv2').classList.contains('svMin'), mini: getComputedStyle(document.querySelector('.svMini')).display, cal: document.querySelector('.svCal').getBoundingClientRect().height, h: document.querySelector('.svbScroll').clientHeight, chips: !!document.querySelector('.svCtl .teamPick').offsetHeight }));
  ok(f1.min && f1.mini === 'flex' && f1.chips, '시간표를 내리면 위쪽 접힘 · 날짜 한 줄 + 강사 칩만');
  ok(f1.h > h0 + 120, '시간표 보이는 높이 ' + h0 + ' → ' + f1.h + 'px');
  await m.click('.svMiniT'); await wait(400);
  ok(!(await m.evaluate(() => TEAM.svMin)) && await m.isVisible('.svCal'), '날짜 줄 누르면 다시 펼침');
  await fold(); await m.evaluate(async () => { await new Promise(r => setTimeout(r, 400)); const sc = document.querySelector('.svbScroll'); for (let y = sc.scrollTop; y >= 0; y -= 40) { document.dispatchEvent(new Event('touchmove')); sc.scrollTop = Math.max(0, y); await new Promise(r => setTimeout(r, 40)); } sc.scrollTop = 0; }); await wait(400);
  ok(!(await m.evaluate(() => TEAM.svMin)), '맨 위로 올리면 다시 펼침');
  await fold(); await m.click('.svMini .svArr[aria-label="다음 날"]'); await wait(400);
  ok(await m.evaluate(() => chosen !== D && TEAM.svMin && !!document.querySelector('.sv2.svMin')), '접힌 채로 ‹ › 날짜 넘기기');
  await m.evaluate(() => { pickDay(D); TEAM.svMinSet(false); }); await wait(300);
  // 2) 한눈에 보기
  const cnt = await m.evaluate(() => document.querySelectorAll('.svbEv').length);
  await m.click('.svMxT'); await wait(500);
  const x = await m.evaluate(() => { const sc = document.querySelector('.svBoard.mx .svbScroll'); return { mx: !!sc, cols: document.querySelectorAll('.mxH .mxN').length, pills: document.querySelectorAll('.mxP').length - document.querySelectorAll('.mxLeg .mxP').length, more: [...document.querySelectorAll('.mxMore')].reduce((a, e) => a + Number(e.textContent.slice(1)), 0), over: sc.scrollWidth - sc.clientWidth, page: document.documentElement.scrollWidth - innerWidth, ad: !!document.querySelector('.mxAd .mxP.sv-priv'), now: !!document.querySelector('.mxNow'), pressed: document.querySelector('.svMxT').getAttribute('aria-pressed'), hf: [...document.querySelectorAll('.mxP.hf')].map(e => e.title) }; });
  ok(x.mx && x.pressed === 'true', '한눈에 버튼 → 한눈에 보기');
  ok(x.cols === await m.evaluate(() => selected.size), '고른 강사 ' + x.cols + '명 = 열 ' + x.cols + '개');
  ok(x.over <= 1 && x.page <= 1, '가로 스크롤 없이 한 화면 (넘침 ' + x.over + 'px)');
  ok(x.pills + x.more === cnt, '시간표 카드 수 = 한눈에 칸 수 (' + cnt + ' / ' + (x.pills + x.more) + ')');
  ok(x.ad, '종일 개인일정 = 맨 위 종일 줄');
  ok(x.hf.length >= 2 && x.hf.every(t => /:[2-5]\d–/.test(t)), '30분 시작은 칸 아래쪽 (' + x.hf.join(', ') + ')');
  ok(x.now, '오늘은 현재 시간선');
  // 칸 누르면 상세 / 2건이면 목록
  const one = await m.$('button.mxC[onclick^="slotInfo"]'); const nm1 = await one.evaluate(e => e.querySelector('.mxP').textContent); await one.click(); await wait(400);
  ok(await m.isVisible('#sheet') && (await m.textContent('#sheet')).includes(nm1.replace('…', '')) && /일정 수정|조회만/.test(await m.textContent('#sheet')), '칸 누르면 상세·수정 시트 (' + nm1 + ')');
  await m.evaluate(() => sheet.close()); await wait(200);
  const two = await m.$('button.mxC[onclick*="svMxCell"]');
  ok(!!two, '같은 시간대 2건 칸 = 목록 버튼');
  if (two) { await two.click(); await wait(400); const n = await m.evaluate(() => document.querySelectorAll('#sheet .svc').length); ok(n === 2, '2건 칸 → 목록 ' + n + '건'); await m.click('#sheet .svc'); await wait(400); ok(/일정 수정|조회만/.test(await m.textContent('#sheet')), '목록에서 누르면 상세'); await m.evaluate(() => sheet.close()); }
  // 회의 · 휴무 · 다른 날
  await m.evaluate(() => { meetings.push({ d: D, time: '12:00', len: 30, label: '주간 회의' }); breaks.push({ c: seq(crew.length).filter(i => live[i]).pop(), start: D, end: D, label: '' }); draw(); }); await wait(400);
  const y = await m.evaluate(() => ({ meet: (document.querySelector('.mxMeet') || {}).textContent || '', off: document.querySelectorAll('.mxC.off').length, offH: [...document.querySelectorAll('.mxN small')].some(e => e.textContent === '휴무') }));
  ok(/12:00–12:30센터 회의주간 회의/.test(y.meet), '센터 회의 = 강사 열 전체 한 줄 (' + y.meet + ')');
  ok(y.off > 5 && y.offH, '휴무 강사 열 = 빗금 + 머리글 휴무');
  if (SHOT) { await m.evaluate(() => { document.querySelector('.svbScroll').scrollTop = 0; }); await wait(200); await m.screenshot({ path: SHOT + '/한눈에-393.png' }); }
  await m.evaluate(() => { meetings.pop(); breaks.pop(); shiftDay(1); }); await wait(300);
  ok(!(await m.$('.mxNow')), '다른 날은 현재 시간선 없음');
  await m.evaluate(() => pickDay(D)); await wait(200);
  // 유지 · 다시 열기
  await m.reload(); await wait(800); if (await m.isVisible('#teamPw')) { await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button'); } await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => { go(4); scheduleView(2); }); await wait(400);
  ok(!!(await m.$('.svBoard.mx')), '다시 열어도 한눈에 보기 기억');
  await m.click('.svMxT'); await wait(300);
  ok(!!(await m.$('.svBoard .svbLane')) && !(await m.$('.svBoard.mx')), '한 번 더 누르면 시간표');
  // 하단 내비에 안 가림 · 작은 화면 · 넓은 화면
  for (const [w, h] of [[375, 667], [430, 932], [1024, 1366]]) {
    const p = await open(w, h); await p.evaluate(() => { go(4); scheduleView(2); TEAM.svMxSet(true); }); await wait(400);
    const r = await p.evaluate(() => { const sc = document.querySelector('.svBoard.mx .svbScroll'), nav = document.querySelector('nav, .bottomNav, #nav'); scrollTo(0, 1e5); const lg = document.querySelector('.mxLeg').getBoundingClientRect(), nb = nav ? nav.getBoundingClientRect().top : innerHeight; return { over: sc.scrollWidth - sc.clientWidth, page: document.documentElement.scrollWidth - innerWidth, leg: Math.round(lg.bottom), nav: Math.round(nb) }; });
    ok(r.over <= 1 && r.page <= 1 && r.leg <= r.nav, w + 'px: 넘침 없음 · 맨 아래 범례가 하단 내비 위 (' + r.leg + ' ≤ ' + r.nav + ')');
    await p.context().close();
  }
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
