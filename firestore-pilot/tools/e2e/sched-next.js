// [12-22] PC 내 스케줄 '다음 수업' = 모바일과 같은 기준(오늘, 아직 시작 전 첫 수업, 개인일정·노쇼·취소 제외), 연노랑 카드 + 배지, 화면을 켜 둔 채 시간이 지나면 다음으로 넘어감, '전체'는 표시 없음
//  실행: GAS=1 PROJ=demo-nx<새 이름> node tools/e2e/server.js hosting/out/team  →  SHOT=폴더 node tools/e2e/sched-next.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => d.accept());
  await pc.clock.install({ time: new Date(today + 'T13:30:00+09:00') });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const ids = await pc.evaluate(async () => {
    const td = todayISO(), A = D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id), S = D.clients.filter(c => ownerCode(c) === 'step1' && !c.heldAsLead).map(c => c._id);
    const add = async o => (await rpc(Object.assign({ op: 'tsched', act: 'add', len: 50, date: td }, o))).ids[0];
    const r = {};
    r.past = await add({ clientId: A[0], time: '12:00' });
    r.own = await add({ type: '개인일정', title: '개인 운동', time: '13:35', len: 10 });
    r.cx = await add({ clientId: A[1], time: '13:47', len: 10 });
    r.n1 = await add({ clientId: A[2], time: '14:00' });
    r.n2 = await add({ clientId: A[3], time: '16:00', type: '서비스' });
    r.other = await add({ clientId: S[0], time: '13:45' });   // 다른 강사(전체에서만 보임)
    await rpc({ op: 'tsched', act: 'cancel', id: r.cx, scope: 'one', reason: '출장', code: '업무·학업' });
    await teamFull(); renderAll(); return r;
  });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const go = async (mode, span) => { await pc.evaluate(([mode, span]) => { schedMode = mode; schedSpan = span || 'week'; schedMSpan = 'week'; sGo(todayISO()); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); g.scrollTop = Math.max(0, (11.5 * 60 - +g.dataset.s) * 64 / 60); }, [mode, span]); await wait(250); };
  const nx = () => pc.evaluate(() => [...document.querySelectorAll('.sc.snext')].map(e => ({ id: e.dataset.id, bg: getComputedStyle(e).backgroundColor, bl: getComputedStyle(e).borderLeftColor, badge: (e.querySelector('.snx') || {}).innerText || '' })));
  await go('mine');
  let N = await nx();
  ok(N.length === 1 && N[0].id === ids.n1, '내 스케줄: 다음 수업 = 14:00 (지난 12:00·개인일정 13:35·취소 13:47 제외)');
  ok(N[0] && N[0].bg === 'rgb(253, 241, 196)' && N[0].badge === '다음 수업' && N[0].bl !== 'rgb(253, 241, 196)', '연노랑 #fdf1c4 + 다음 수업 배지 · 왼쪽 강사 선 유지 (' + (N[0] && N[0].bl) + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-다음수업-1330.png' });
  // 켜 둔 채로 14:00 지나면 → 16:00
  await pc.clock.runFor(40 * 60 * 1000); await wait(300);
  N = await nx();
  ok(N.length === 1 && N[0].id === ids.n2 && N[0].badge === '다음 수업', '화면을 켜 둔 채 14:10 → 다음 수업이 16:00 으로 넘어감 (다시 그리기 없이)');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-다음수업-1410.png' });
  await pc.clock.runFor(120 * 60 * 1000); await wait(300);
  ok((await nx()).length === 0, '오늘 남은 수업이 없으면 표시 없음');
  await pc.clock.setSystemTime(new Date(today + 'T13:30:00+09:00'));
  await go('all', 'day');
  ok((await nx()).length === 0, "'전체'(강사별 일간)는 표시 없음 (모바일 전체와 같음)");
  await go('all', 'week');
  ok((await nx()).length === 0, "'전체' 주간도 표시 없음");
  await go('mine'); await pc.evaluate(() => { schedMSpan = 'month'; renderAll(); }); await wait(200);
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
