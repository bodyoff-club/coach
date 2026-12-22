// [12-22] 모바일 '전체' 시간표 카드: 첫 줄 = 이름 + 반복(↻) + 수업형태 칩, 아랫줄 = 시간만 (끝 시간이 잘리지 않게)
//  실행: GAS=1 PROJ=demo-bl<새 이름> 로 tools/e2e 서버 → SHOT=폴더 node tools/e2e/m-board-line.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1400, height: 900 } });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message));
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.evaluate(async () => {
    const td = todayISO(), own = k => D.clients.filter(c => ownerCode(c) === k && !c.heldAsLead).map(c => c._id);
    const add = o => rpc(Object.assign({ op: 'tsched', act: 'add', len: 50, date: td }, o)).catch(() => null);
    const A = own('admin'), S = own('step1'), T2 = own('staff2');
    await add({ clientId: A[0], time: '18:00', mode: 'weekly', until: addDays(td, 21), days: [(new Date(td + 'T00:00:00').getDay() + 6) % 7], skipConflicts: 1 });
    await add({ clientId: A[1], time: '19:00', type: '서비스' });
    await add({ clientId: A[2], time: '20:00', type: '체험' });
    await add({ clientId: A[3], time: '16:00' });
    await rpc({ op: 'tlesson', act: 'complete', clientId: A[3], id: '', draftId: '', reqId: 'r' + Date.now(), rec: { clientId: A[3], date: td, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    if (S[0]) await add({ clientId: S[0], time: '18:00' });
    if (T2[0]) await add({ clientId: T2[0], time: '19:00', mode: 'weekly', until: addDays(td, 14), days: [(new Date(td + 'T00:00:00').getDay() + 6) % 7], skipConflicts: 1 });
  });
  const mctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 3 : 1, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.clock.install({ time: new Date(today + 'T17:40:00+09:00') });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => { go(4); scheduleView(2); }); await wait(500);
  const R = await m.evaluate(() => [...document.querySelectorAll('.svbEv:not(.cx)')].map(e => { const n = e.querySelector('b.svbN'), t = e.querySelector('small.svbT'); return { n: n && n.innerText, rep: !!(n && n.querySelector('.svRepI')), chip: !!(n && n.querySelector('.svChip')), chipInT: !!(t && t.querySelector('.svChip')), t: t && t.innerText, full: t && t.scrollWidth <= t.clientWidth + 1, nameFirst: n && n.firstElementChild && n.firstElementChild.className === 'svbNm' }; }));
  ok(R.length >= 4, '카드 ' + R.length + '장');
  ok(R.every(r => r.chip && !r.chipInT && r.nameFirst), '모든 카드: 이름 다음에 수업형태 칩(첫 줄), 시간 줄엔 칩 없음');
  ok(R.some(r => r.rep) && R.filter(r => r.rep).every(r => r.nameFirst), '반복 ↻ 도 이름 옆 첫 줄 (' + R.filter(r => r.rep).length + '장)');
  ok(R.every(r => /^\d\d:\d\d–\d\d:\d\d✓?/.test(r.t) && r.full), '아랫줄 = 시간만, 끝 시간까지 다 보임 (' + R.map(r => r.t).join(' / ') + ')');
  ok(R.some(r => /✓$/.test(r.t)), '일지 완료 ✓ = 시간 끝 (' + (R.find(r => /✓/.test(r.t)) || {}).t + ')');
  if (SHOT) { await m.evaluate(() => { const g = document.querySelector('.svbEv'); g && g.scrollIntoView({ block: 'start' }); }); await wait(200); await m.screenshot({ path: SHOT + '/모바일-전체-카드.png' }); }
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
