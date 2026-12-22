// [12-22] 스케줄 월간 날짜 칸 = 수업 N건 + 완료·예정(·미작성) — 합이 N, 칸 합 = 위 '이번 달 수업', 개인일정·노쇼·취소 제외. 모바일 월별 현황엔 '예정 N'
//  실행: GAS=1 PROJ=demo-mc<새 이름> 로 tools/e2e 서버 → SHOT=폴더 node tools/e2e/sched-month-count.js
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
  const env = await pc.evaluate(async () => {
    const td = todayISO(), A = D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id);
    const add = async o => (await rpc(Object.assign({ op: 'tsched', act: 'add', len: 50, date: td }, o))).ids[0];
    const r = { td };
    await add({ clientId: A[0], time: '09:00' });                       // 완료
    await rpc({ op: 'tlesson', act: 'complete', clientId: A[0], id: '', draftId: '', reqId: 'r' + Date.now(), rec: { clientId: A[0], date: td, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    await add({ clientId: A[1], time: '10:00' });                       // 미작성
    r.ns = await add({ clientId: A[2], time: '11:00' });                // 노쇼 → 제외
    r.cx = await add({ clientId: A[3], time: '16:00' });                // 사전 취소 → 제외
    await add({ clientId: A[4], time: '15:00', type: '서비스' });       // 예정
    await add({ type: '개인일정', title: '개인 운동', time: '12:00' }); // 제외
    r.tm = addDays(td, 1); await add({ clientId: A[5], time: '10:00', date: r.tm }); await add({ clientId: A[6], time: '11:00', date: r.tm });
    await rpc({ op: 'tsched', act: 'cancel', id: r.cx, scope: 'one', reason: '출장', code: '업무·학업' });
    await rpc({ op: 'tsched', act: 'cancel', id: r.ns, scope: 'one', reason: '', code: '회원 개인 사정', how: 'noshow', use: '차감', salary: '제외' }).catch(() => null);
    await teamFull(); renderAll(); return r;
  });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  await pc.evaluate(() => { schedMode = 'mine'; schedMSpan = 'month'; schedMon = todayISO().slice(0, 7); renderAll(); }); await wait(400);
  const cell = d => pc.evaluate(d => { const c = document.querySelector(`.smc[data-d="${d}"]`); if (!c) return null; const s = c.querySelector('.sms'); return { n: (c.querySelector('.smn') || {}).innerText, s: s && s.innerText, fit: !s || s.scrollWidth <= s.clientWidth + 1, tip: c.title }; }, d);
  const T = await cell(env.td);
  const ns = await pc.evaluate(id => (sAll().find(b => b._id === id) || {}).state, env.ns);
  ok(T && /수업 3건/.test(T.n) && /완료 1 · 예정 1 · 미작성 1/.test(T.s), '오늘 칸: 수업 3건 · 완료 1 · 예정 1 · 미작성 1 (개인일정·취소' + (ns === '노쇼' ? '·노쇼' : '') + ' 제외) [' + (T && T.n + ' / ' + T.s) + ']');
  ok(T && T.fit && /완료 1 · 예정 1/.test(T.tip), '한 줄에 다 보임 · 툴팁에도');
  const M = await cell(env.tm);
  if (env.tm.slice(0, 7) === env.td.slice(0, 7)) ok(M && /수업 2건/.test(M.n) && M.s === '완료 0 · 예정 2', '내일 칸: 완료 0 · 예정 2 (' + (M && M.s) + ')');
  const sum = await pc.evaluate(() => { const ym = schedMon; let t = 0, parts = 0; document.querySelectorAll('.smc:not(.out)').forEach(c => { const n = +((c.querySelector('.smn') || {}).innerText || '').replace(/\D/g, '') || 0; t += n; const s = c.querySelector('.sms'); if (s) { const v = s.innerText.match(/\d+/g).map(Number); parts += v.reduce((a, b) => a + b, 0); } }); const top = document.querySelector('.sched').innerText.match(/이번 달 수업\s*(\d+)건/); return { t, parts, top: top && +top[1] }; });
  ok(sum.t === sum.top && sum.parts === sum.t, "칸 합 = 위 '이번 달 수업' = 완료+예정+미작성 (" + sum.t + '/' + sum.top + '/' + sum.parts + ')');
  const empty = await pc.evaluate(() => [...document.querySelectorAll('.smc:not(.out)')].filter(c => !c.querySelector('.sms')).every(c => c.querySelector('.smn.z')));
  ok(empty, "수업 없는 날은 예전처럼 '—'");
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-월간.png' });
  await pc.setViewportSize({ width: 1280, height: 860 }); await wait(300);
  const narrow = await pc.evaluate(() => [...document.querySelectorAll('.smc .sms')].every(s => s.scrollWidth <= s.clientWidth + 1));
  ok(narrow, '노트북 폭(1280)에서도 줄바꿈·넘침 없음');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-월간-1280.png' });
  // 모바일 월별 현황
  const mctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 3 : 1, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.clock.install({ time: new Date(today + 'T13:30:00+09:00') });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => { go(4); scheduleView(1); }); await wait(500);
  const mc = await m.evaluate(([a, b]) => { const g = j => { const e = [...document.querySelectorAll('.daycell')].find(x => (x.getAttribute('onclick') || '').endsWith(',' + j + ')')); return e && { t: e.innerText.replace(/\s+/g, ' ').trim(), pl: (e.querySelector('.mgPl') || {}).innerText || '', fit: [...e.children].every(c => c.scrollWidth <= c.clientWidth + 1) }; }; return [g(+a.slice(8)), g(+b.slice(8))]; }, [env.td, env.tm]);
  ok(mc[0] && mc[0].pl === '예정 1' && mc[0].fit, '모바일 월별 현황 오늘: ' + (mc[0] && mc[0].t));
  if (env.tm.slice(0, 7) === env.td.slice(0, 7)) ok(mc[1] && mc[1].pl === '예정 2', '모바일 내일: ' + (mc[1] && mc[1].t));
  if (SHOT) { await m.locator('.monthgrid').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/3-모바일-월별.png' }); }
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
