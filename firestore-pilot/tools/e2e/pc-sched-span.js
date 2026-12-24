// [12-24] PC 개인일정 기간(시작~종료 날짜)·종일 — 등록 폼·요약·일간/주간/월간 표시·이 날짜만/전체 기간 수정·삭제, 다른 유형 폼은 그대로
//  실행: GAS=1 PROJ=demo-span<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-span.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); const dlg = []; pc.on('dialog', d => { dlg.push(d.message()); d.accept(); });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const shot = async n => { if (SHOT) { await wait(250); await pc.screenshot({ path: SHOT + '/' + n + '.png' }); } };
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const E = await pc.evaluate(() => { const mon = addDays(mondayOf(todayISO()), 7), a = n => addDays(mon, n); return { mon, tue: a(1), wed: a(2), thu: a(3), fri: a(4), sat: a(5), m: D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id) }; });
  const add = o => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched', act: 'add' }, o)); if (!takeSync()) await teamFull(); renderAll(); return r; }, o);
  const go = async (mode, span, d) => { await pc.evaluate(([mode, span, d]) => { schedMode = mode; schedPick = null; schedMPick = null; if (mode === 'mine') schedMSpan = span; else schedSpan = span; sGo(d); schedMon = d.slice(0, 7); SF = null; sScrollNow = false; renderAll(); }, [mode, span, d]); await wait(250); };
  const own = () => pc.evaluate(() => sAll().filter(b => b.title === '제주 교육' && !b.del).sort((a, b) => a.date.localeCompare(b.date)));
  const set = async (id, v) => { await pc.fill(id, v); await pc.locator(id).dispatchEvent('change'); await wait(80); };
  const goBtn = async () => { await pc.waitForFunction(() => { const b = document.querySelector('.sfsum .go'); return b && !b.disabled; }, null, { timeout: 8000 }); return pc.locator('.sfsum .go'); };
  await add({ clientId: E.m[0], date: E.wed, time: '10:00', len: 50 });
  await add({ clientId: E.m[1], date: E.fri, time: '18:00', len: 50 });
  const sundays = await add({ clientId: E.m[2], date: E.mon, time: '09:00', len: 50 });
  ok(sundays.ok, '수업 3건 준비');

  // 1. 폼
  await go('mine', 'week', E.tue);
  await pc.click('[data-act=schedNew]'); await wait(300);
  ok(await pc.locator('#sfDEnd,#sfAllDay').count() === 0 && await pc.getByText('1회 등록').count() === 1, '정규: 날짜 한 칸·종일 없음 (예전 그대로)');
  await pc.click('.seg [data-act=schedType][data-v=개인일정]');
  ok(await pc.locator('#sfDate').count() === 1 && await pc.locator('#sfDEnd').count() === 1 && await pc.locator('#sfAllDay').count() === 1, '개인일정: 시작·종료 날짜 + 종일');
  await set('#sfDate', E.tue);
  ok(await pc.inputValue('#sfDEnd') === E.tue, '종료 날짜 = 시작 날짜로 자동');
  await pc.fill('#sfTitle', '제주 교육'); await set('#sfDEnd', E.fri);
  await pc.check('#sfAllDay'); await wait(100);
  ok(await pc.locator('#sfTime').count() === 0, '종일이면 시간 칸 숨김');
  let bt = await goBtn(); const sum = await pc.locator('#sfSum').innerText();
  ok(/2일 일정 등록/.test(await bt.innerText()) && /종일/.test(sum) && /2일은 빼고/.test(sum), '요약: 화~금 중 수업 있는 2일 제외 → 2일 등록');
  await shot('1-등록-폼');
  await set('#sfDate', E.sat);
  ok(await pc.inputValue('#sfDEnd') === E.sat, '시작이 종료보다 뒤면 종료도 따라감');
  await pc.click('[data-act=schedCancel]');
  // 겹침 없는 기간으로 등록: 다음 주 뒤 주
  const W2 = await pc.evaluate(m => [0, 1, 2, 3, 4, 5].map(n => addDays(m, 7 + n)), E.mon);
  await go('mine', 'week', W2[1]);
  await pc.click('[data-act=schedNew]'); await pc.click('.seg [data-act=schedType][data-v=개인일정]');
  await pc.fill('#sfTitle', '제주 교육'); await set('#sfDate', W2[1]); await set('#sfDEnd', W2[3]); await pc.check('#sfAllDay');
  bt = await goBtn(); ok(/3일 일정 등록/.test(await bt.innerText()), '3일 등록 단추'); await bt.click(); await wait(1200);
  let L = await own(); ok(L.length === 3 && L.every(b => b.allDay && b.spanN === 3) && !(await pc.locator('.spanel').count()), '날짜마다 1건씩 3건 저장, 패널 닫힘');
  // 2. 표시
  const full = await pc.evaluate(() => [...document.querySelectorAll('.sc.ad')].map(e => [e.offsetHeight, e.parentNode.offsetHeight, e.innerText.replace(/\s+/g, ' ')]));
  ok(full.length === 3 && full.every(x => x[0] >= x[1] - 5 && /종일/.test(x[2])), '주간: 3일 칸 전체가 막힘 ' + JSON.stringify(full[0]));
  ok(await pc.evaluate(() => +document.getElementById('sgrid').dataset.s) >= 360, '종일 때문에 시간표가 0시부터 늘어나지 않음');
  await shot('2-주간');
  await go('all', 'week', W2[1]);
  ok(await pc.locator('.cpbar.adbar').count() === 1 && /종일/.test(await pc.locator('.cpbandl').innerText()) && await pc.locator('.sc.ad').count() === 0, '전체 주간: 종일 줄에 이어진 막대 1개');
  await shot('3-전체-주간');
  await go('all', 'day', W2[2]);
  ok(await pc.locator('.slane[data-c="admin"] .sc.ad').count() === 1 && await pc.locator('.sc.ad').count() === 1, '일간: 그 강사 칸만 막힘');
  await shot('4-일간');
  await go('mine', 'month', W2[2]);
  const inM = L.filter(b => b.date.slice(0, 7) === W2[2].slice(0, 7));
  // [12-24 진우님] 연속한 날 = 막대 하나. 첫날 칸 왼쪽부터 마지막 날 칸 오른쪽까지
  const bars = t => pc.evaluate(t => [...document.querySelectorAll('.smp.run')].filter(e => e.innerText.includes(t)).map(e => { const r = e.getBoundingClientRect(), at = x => { const c = [...document.querySelectorAll('.smc')].find(c => { const q = c.getBoundingClientRect(); return x >= q.left && x < q.right && r.top >= q.top && r.bottom <= q.bottom; }); return c && c.dataset.d; }; return { a: at(r.left + 1), b: at(r.right - 2), cl: e.classList.contains('cl'), cr: e.classList.contains('cr'), h: Math.round(r.top) }; }), t);
  let mb = await bars('제주 교육');
  ok(mb.length === 1 && mb[0].a === W2[1] && mb[0].b === W2[3] && !mb[0].cl && !mb[0].cr, '월간: 3일이 막대 하나로 이어짐 ' + JSON.stringify(mb));
  ok(await pc.evaluate(() => [...document.querySelectorAll('.smc')].every(c => c.scrollHeight <= c.clientHeight + 1)), '월간 칸 넘침 없음');
  await shot('5-월간');
  // 주가 바뀌는 기간 + 수업 있는 날·다른 개인일정과 같이
  const X = await pc.evaluate(m => [18, 19, 20, 21, 22, 23].map(n => addDays(m, n)), E.mon);   // 금 토 일 | 월 화 수
  await add({ type: '개인일정', title: '가족 여행', mode: 'span', date: X[0], until: X[4], allDay: true });
  await add({ clientId: E.m[0], date: X[5], time: '10:00', len: 50 });
  await add({ type: '개인일정', title: '치과', date: X[5], time: '15:00', len: 60 });
  await go('mine', 'month', X[0]); mb = await bars('가족 여행');
  ok(mb.length === 2 && mb[0].a === X[0] && mb[0].b === X[2] && mb[0].cr && mb[1].a === X[3] && mb[1].b === X[4] && mb[1].cl && !mb[1].cr, '월간: 주가 바뀌면 다음 줄에서 이어짐 ' + JSON.stringify(mb));
  ok(await pc.locator(`.smc[data-d="${X[5]}"] .smp:not(.gap)`).count() === 1 && await pc.locator(`.smc[data-d="${X[5]}"] .smp.run`).count() === 0, '월간: 하루짜리는 그 칸에만');
  await shot('5-월간-주넘김');
  await pc.setViewportSize({ width: 1024, height: 860 }); await wait(250); mb = await bars('가족 여행');
  ok(mb.length === 2 && mb[0].b === X[2] && mb[1].b === X[4], '좁은 화면에서도 막대가 날짜와 맞음'); await pc.setViewportSize({ width: 1600, height: 1000 });
  // 3. 이 날짜만 수정
  await go('mine', 'week', W2[1]);
  const mid = L[1]._id;
  await pc.click(`.sc[data-id="${mid}"]`); await wait(200);
  ok(await pc.locator('#sfScope').inputValue() === 'one' && await pc.locator('#sfDEnd').count() === 0 && await pc.isChecked('#sfAllDay'), '수정: 기본 = 이 날짜만, 종일 체크됨');
  await pc.selectOption('#sfScope', 'span'); await wait(150);
  ok(await pc.inputValue('#sfDate') === W2[1] && await pc.inputValue('#sfDEnd') === W2[3], '전체 기간 = 시작·종료 날짜가 채워짐');
  await shot('6-수정-전체기간');
  // 4. 전체 기간: 하루 늘리고 저장
  await set('#sfDEnd', W2[4]); ok(await pc.inputValue('#sfDEnd') === W2[4], '종료 날짜 바꿈 유지'); dlg.length = 0; await pc.click('[data-act=schedSave]'); await wait(1300);
  L = await own(); ok(L.length === 4 && L[3].date === W2[4] && L[1]._id === mid && /4일/.test(dlg[0] || ''), '전체 기간 4일로 (확인 창 ' + (dlg[0] || '').split('\n')[1] + ')');
  // 5. 이 날짜만 → 시간 일정
  await pc.click(`.sc[data-id="${mid}"]`); await wait(200); await pc.uncheck('#sfAllDay'); await wait(100);
  ok(await pc.inputValue('#sfTime') === '10:00', '종일 끄면 시간 칸 다시 보임'); await pc.click('[data-act=schedSave]'); await wait(1300);
  L = await own(); const one = L.find(b => b._id === mid);
  ok(L.length === 4 && !one.allDay && one.time === '10:00' && !one.span && L.filter(b => b.span).length === 3, '이 날짜만 시간 일정으로, 나머지 3일은 그대로');
  // 6. 이 날짜만 삭제 → 전체 삭제
  const del = async (id, scope) => { await pc.click(`.sc[data-id="${id}"]`); await wait(200); await pc.click('[data-act=schedCancelForm]'); await wait(150); if (scope) await pc.selectOption('#sfScope', scope); if (scope) await shot('7-삭제'); await pc.click('[data-act=schedSave]'); await wait(1200); };
  await del(L[3]._id); L = await own(); ok(L.length === 3, '이 날짜만 삭제');
  dlg.length = 0; await del(L.find(b => b.span)._id, 'span'); L = await own();
  ok(L.length === 1 && L[0]._id === mid && /전체 기간/.test(dlg[0] || ''), '전체 기간 삭제 (따로 뺀 날짜는 남음)');
  // 7. 하루 일정 → 기간
  await pc.click(`.sc[data-id="${mid}"]`); await wait(200); await set('#sfDEnd', W2[3]); await pc.click('[data-act=schedSave]'); await wait(1300);
  L = await own(); ok(L.length === 2 && L.every(b => b.spanN === 2 && b.time === '10:00'), '하루 일정을 이틀로 늘림');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
