// [12-22] 스케줄 법정공휴일(참고용) — 2026·2027 공식 목록과 같은지, PC 월간·주간·일간·모바일 주간 달력·날짜 머리글·월별 현황 표시,
//   일정 추가·반복 다시 짜기 미리 보기 안내(등록은 막지 않음), 센터 휴무와 따로
//  실행: GAS=1 PROJ=demo-hol<새 이름> node tools/e2e/server.js hosting/out/team  →  SHOT=폴더 node tools/e2e/sched-holiday.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const HC = 'rgb(176, 48, 106)';
// 공식: 2026 월력요항(+2026.4.30 개정 노동절·제헌절, 지방선거), 2027 월력요항(우주항공청 2026-06-29)
const OFF = {
  2026: '01-01 02-16 02-17 02-18 03-01 03-02 05-01 05-05 05-24 05-25 06-03 06-06 07-17 08-15 08-17 09-24 09-25 09-26 10-03 10-05 10-09 12-25',
  2027: '01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27',
};
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  // 1. 계산 = 공식 목록
  for (const y of [2026, 2027]) {
    const L = await pc.evaluate(y => KHOL.list(y).map(x => x.d.slice(5)).join(' '), y);
    ok(L === OFF[y], y + '년 공휴일·대체공휴일 = 공식 목록 (' + L + ')');
  }
  const names = await pc.evaluate(() => ['2026-12-25', '2027-01-01', '2027-02-09', '2027-05-03', '2027-10-11', '2026-06-03', '2028-10-05', '2026-12-27'].map(d => d + ':' + (KHOL.of(d) || { n: '-' }).n).join(' '));
  ok(/12-25:크리스마스/.test(names) && /01-01:신정/.test(names) && /02-09:대체공휴일/.test(names) && /05-03:대체공휴일/.test(names) && /10-11:대체공휴일/.test(names) && /06-03:지방선거/.test(names) && /2028-10-05:대체공휴일/.test(names) && /12-27:-/.test(names), '이름 · 2028년 이후도 계산 (' + names + ')');
  const far = await pc.evaluate(() => [2030, 2040, 2050].map(y => KHOL.list(y).length));
  ok(far.every(n => n >= 18), '2030·2040·2050년도 설·추석·부처님오신날 포함 (' + far.join('/') + '개)');
  // 2. PC 월간
  const cid = await pc.evaluate(() => D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead)[0]._id);
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const goS = (mode, span, ms, d) => pc.evaluate(([mode, span, ms, d]) => { schedMode = mode; schedSpan = span; schedMSpan = ms; sGo(d); sScrollNow = false; renderAll(); }, [mode, span, ms, d]).then(() => wait(400));
  await goS('mine', 'week', 'month', '2026-12-25');
  const mc = await pc.evaluate(() => { const c = document.querySelector('.smc[data-d="2026-12-25"]'), s = document.querySelector('.smc[data-d="2026-12-27"]'); return c && { cls: c.className, txt: c.querySelector('.smd').innerText, col: getComputedStyle(c.querySelector('.dn')).color, tip: c.title, sun: getComputedStyle(s.querySelector('.dn')).color, sunHol: s.classList.contains('hol'), jan: (document.querySelector('.smc[data-d="2027-01-01"] .shol') || {}).innerText }; });
  ok(mc && /hol/.test(mc.cls) && /25\s*크리스마스/.test(mc.txt) && mc.col === HC && /참고용/.test(mc.tip), 'PC 월간: 25 크리스마스 · 공휴일 색 · 참고용 툴팁 (' + (mc && mc.txt) + ')');
  ok(mc && mc.sun !== HC && !mc.sunHol, 'PC 월간: 일요일 색과 다름 (' + (mc && mc.sun) + ')');
  ok(mc && mc.jan === '신정', 'PC 월간: 다음 달 칸 1 신정');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-월간.png' });
  // 3. PC 주간(내 스케줄·전체)·일간
  for (const [mode, span] of [['mine', 'week'], ['all', 'week']]) {
    await goS(mode, span, 'week', '2026-12-25');
    const h = await pc.evaluate(() => [...document.querySelectorAll('.sg-h.hol')].map(e => e.innerText.replace(/\s+/g, ' ')));
    const col = await pc.evaluate(() => { const e = document.querySelector('.sg-h.hol .dn'); return e && getComputedStyle(e).color; });
    ok(h.length === 1 && /크리스마스/.test(h[0]) && col === HC, 'PC ' + (mode === 'mine' ? '내 스케줄' : '전체') + ' 주간 머리글 (' + h.join('|') + ')');
    if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-주간-' + mode + '.png' });
  }
  await goS('all', 'day', 'week', '2026-12-25');
  const dp = await pc.evaluate(() => { const e = document.querySelector('.sholp'); return e && { t: e.innerText, tip: e.title, lab: document.getElementById('schedLabel').innerText }; });
  ok(dp && dp.t === '크리스마스' && /센터 휴무/.test(dp.tip), 'PC 일간: 날짜 옆 크리스마스 (' + (dp && dp.lab + ' ' + dp.t) + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-PC-일간.png' });
  await goS('all', 'day', 'week', '2026-12-24');
  ok(!(await pc.locator('.sholp').count()), 'PC 일간: 평일은 표시 없음');
  // 4. PC 일정 추가 미리 보기 (금요일 반복 → 12/25·1/1 포함)
  await goS('mine', 'week', 'week', '2026-12-25');
  const settle = async () => { await wait(450); await pc.waitForFunction(() => SF && !SF.loading, null, { timeout: 8000 }); };
  await pc.click('[data-act=schedNew]'); await pc.waitForSelector('#sfSum');
  await pc.selectOption('#sfMember', cid); await settle();
  await pc.fill('#sfDate', '2026-12-25'); await pc.dispatchEvent('#sfDate', 'change'); await pc.fill('#sfTime', '10:00'); await pc.dispatchEvent('#sfTime', 'change'); await settle();
  let sum = await pc.locator('#sfSum').innerText();
  ok(/공휴일 포함 1회/.test(sum) && /12\/25 크리스마스/.test(sum) && /그대로 등록/.test(sum) && !(await pc.locator('#sfSum .go').isDisabled()), 'PC 1회 미리 보기: 공휴일 안내 · 등록 버튼 그대로');
  await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await settle();
  sum = await pc.locator('#sfSum').innerText();
  ok(/공휴일 포함 [2-9]회/.test(sum) && /12\/25 크리스마스, 1\/1 신정/.test(sum), 'PC 반복 미리 보기: 12/25·1/1 (' + (sum.match(/공휴일 포함[^\n]*/) || [''])[0] + ')');
  await pc.evaluate(() => { const d = document.querySelector('#sfSum details:last-of-type'); if (d) d.open = true; }); await wait(100);
  if (SHOT) { await pc.locator('#sfSum .w.hol').scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/4-PC-일정추가-미리보기.png' }); }
  await pc.keyboard.press('Escape'); await wait(200);
  // 5. PC 반복 다시 짜기 미리 보기 (수 반복 → 금으로)
  const r0 = await pc.evaluate(async c => { const r = await rpc({ op: 'tsched', act: 'add', clientId: c, date: '2026-12-23', time: '15:00', len: 50, mode: 'weekly', until: '2027-01-20', days: [2], skipConflicts: 1 }); if (!takeSync()) await teamFull(); renderAll(); return r; }, cid);
  await goS('mine', 'week', 'week', '2026-12-23');
  await pc.evaluate(() => { const g = document.getElementById('sgrid'); g.scrollTop = Math.max(0, (14 * 60 - +g.dataset.s) * 64 / 60); }); await wait(150);
  await pc.click(`.sc[data-id="${r0.ids[0]}"]`); await wait(300);
  await pc.selectOption('#sfScope', 'future'); await wait(300);
  await pc.click('.srs .sday:has(input[value="2"])'); await pc.click('.srs .sday:has(input[value="4"])');
  await pc.click('[data-act=schedRsPrev]'); await wait(900);
  const pv = await pc.evaluate(() => (document.querySelector('.srsprev') || {}).innerText || '');
  ok(/공휴일 포함 \d+회/.test(pv) && /12\/25 크리스마스/.test(pv), 'PC 반복 다시 짜기 미리 보기 (' + (pv.match(/공휴일 포함[^\n]*/) || [pv.replace(/\s+/g, ' ')])[0] + ')');
  if (SHOT) { await pc.locator('.srs').scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/5-PC-반복변경-미리보기.png' }); }
  await pc.keyboard.press('Escape');
  // 6. 모바일
  const mctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 3 : 1, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => { go(4); chosen = '2026-12-25'; draw(); }); await wait(300);
  const mw = await m.evaluate(() => { const b = document.querySelector('.svD[data-d="2026-12-25"]'), s = document.querySelector('.svD[data-d="2026-12-27"]'), l = document.querySelector('.svHolL'); return { cls: b && b.className, lab: b && b.getAttribute('aria-label'), sm: b && getComputedStyle(b.querySelector('small')).color, sun: s && s.classList.contains('hol'), h: l && l.innerText, h2: document.querySelector('.svDayH h2').innerText }; });
  ok(/hol/.test(mw.cls) && /크리스마스/.test(mw.lab) && mw.sm === HC && !mw.sun, '모바일 주간 달력: 25일 공휴일 색 (' + mw.lab + ')');
  ok(/크리스마스/.test(mw.h) && /센터 휴무 아님/.test(mw.h), '모바일 날짜 머리글: ' + mw.h + ' / ' + mw.h2);
  if (SHOT) await m.screenshot({ path: SHOT + '/6-모바일-주간.png' });
  await m.evaluate(() => { chosen = '2026-12-24'; draw(); }); await wait(200);
  ok(!(await m.locator('.svHolL').count()), '모바일: 평일 머리글은 표시 없음');
  await m.evaluate(() => { chosen = '2026-12-25'; draw(); }); await wait(200);
  await m.evaluate(() => { TEAM.payOk = true; scheduleView(1); }); await wait(400);
  const mm = await m.evaluate(() => [...document.querySelectorAll('.daycell.hol')].map(e => ({ t: e.innerText.replace(/\s+/g, ' ').trim(), tip: e.title, c: getComputedStyle(e.querySelector('small')).color })));
  ok(mm.length === 1 && mm[0].t === '25' && /크리스마스/.test(mm[0].tip) && mm[0].c === HC, '모바일 월별 현황(정산) 달력: 이름 없이 날짜 색만 (' + JSON.stringify(mm) + ')');
  if (SHOT) { await m.locator('.monthgrid').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/7-모바일-월별.png' }); }
  await m.evaluate(() => { scheduleView(0); chosen = '2026-12-25'; draw(); }); await wait(300);
  await m.click('button.svAdd'); await m.waitForSelector('#nbF');
  const msettle = async () => { await wait(450); await m.waitForFunction(() => TEAM.nb && !TEAM.nb.loading, null, { timeout: 8000 }); };
  await m.selectOption('#nbF select[name=member]', await m.evaluate(() => [...document.querySelectorAll('#nbF select[name=member] option')].find(o => o.value).value)); await msettle();
  let ms = await m.locator('#nbSum').innerText();
  ok(/공휴일 포함 1회/.test(ms) && /12\/25 크리스마스/.test(ms) && !(await m.locator('#nbGo').isDisabled()), '모바일 1회 미리 보기: 공휴일 안내 · 등록 버튼 그대로');
  await m.click('#nbF label:has(input[name=rep][value="1"])'); await msettle();
  ms = await m.locator('#nbSum').innerText();
  ok(/공휴일 포함 [2-9]회/.test(ms) && /1\/1 신정/.test(ms), '모바일 반복 미리 보기 (' + (ms.match(/공휴일 포함[^\n]*/) || [''])[0] + ')');
  if (SHOT) { await m.locator('#nbSum .w.hol').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/8-모바일-일정추가-미리보기.png' }); }
  // 7. 센터 휴무와 따로: 공휴일이라 휴무/충돌로 세지 않음 (서버 미리 보기엔 휴무 건너뛰기 없음)
  ok(!/휴무 \d+회/.test(ms) && !/휴무 \d+회/.test(sum), '공휴일은 센터 휴무로 세지 않음 (건너뛰기 없음)');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
