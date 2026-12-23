// [12-24] 모바일 개인일정 기간(시작~종료 날짜)·종일 — 등록·목록/전체 표시·전체 기간 수정·이 날짜만·삭제
//  실행: GAS=1 PROJ=demo-mspan<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-sched-span.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); const dlg = []; p.on('dialog', d => { dlg.push(d.message()); d.accept(); });
  await p.goto(B + '/m/index.html'); await p.fill('#teamPw', 'step1PW1'); await p.click('#loginForm button');
  await p.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await p.evaluate(() => go(4)); await wait(200);
  const shot = async n => { if (SHOT) { await wait(300); await p.screenshot({ path: SHOT + '/' + n + '.png' }); } };
  const d = await p.evaluate(() => [30, 31, 32, 33, 34].map(n => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10)));
  const own = () => p.evaluate(() => slots.filter(b => b.title === '제주 교육').sort((a, b) => a.d.localeCompare(b.d)).map(b => ({ id: b.id, d: b.d, time: b.time, ad: b.allDay, sp: b.span })));
  const set = async (n, v) => { await p.fill(n, v); await p.locator(n).dispatchEvent('change'); await wait(80); };
  await p.evaluate(x => pickDay(x), d[0]); await p.click('.svAdd'); await wait(300);
  ok(!(await p.isVisible('[name=dEnd]')) && !(await p.isVisible('[name=allDay]')), '정규: 종료 날짜·종일 없음 (예전 그대로)');
  await p.click('.pick label:has([name=type][value="개인일정"])'); await wait(100);
  ok(await p.isVisible('[name=dEnd]') && await p.isVisible('[name=allDay]') && await p.inputValue('[name=dEnd]') === d[0], '개인일정: 시작·종료 날짜(같은 날 기본) + 종일');
  await p.fill('[name=title]', '제주 교육'); await set('[name=dEnd]', d[2]); await p.check('[name=allDay]'); await wait(100);
  ok(!(await p.isVisible('[name=time]')), '종일이면 시간 칸 숨김');
  await p.waitForFunction(() => { const b = document.querySelector('#nbGo'); return b && !b.disabled; }, null, { timeout: 8000 });
  ok(/3일 일정 등록/.test(await p.innerText('#nbGo')), '3일 일정 등록'); await shot('m1-등록');
  await p.click('#nbGo'); await wait(1300);
  let L = await own(); ok(L.length === 3 && L.every(b => b.ad && b.sp && b.sp.n === 3), '3건 저장');
  ok(/종일/.test(await p.innerText('.svc.priv')), '내 스케줄 목록: 종일'); await shot('m2-내스케줄');
  await p.evaluate(() => scheduleView(2)); await wait(300);
  const h = await p.evaluate(() => { const e = document.querySelector('.svbEv.ad'); return e && [e.offsetHeight, e.parentNode.offsetHeight, Number(document.querySelector('.svbBody').dataset.s)]; });
  ok(h && h[0] >= h[1] - 4 && h[2] >= 360, '전체 시간표: 그 강사 칸 전체가 막힘 ' + JSON.stringify(h)); await shot('m3-전체');
  await p.evaluate(() => scheduleView(0)); await wait(200);
  await p.evaluate(id => booking(id), L[1].id); await wait(200);
  ok(!(await p.isVisible('[name=dEnd]')) && await p.isChecked('[name=allDay]'), '수정 기본 = 이 날짜만');
  await p.selectOption('[name=scope]', 'span'); await wait(100);
  ok(await p.inputValue('[name=d]') === d[0] && await p.inputValue('[name=dEnd]') === d[2], '전체 기간 = 날짜 채워짐'); await shot('m4-수정');
  await set('[name=dEnd]', d[3]); await p.click('#sheet form button.btn:not(.cancelBooking)'); await wait(1300);
  L = await own(); ok(L.length === 4 && L.every(b => b.sp.n === 4), '전체 기간 4일로: ' + (dlg[dlg.length - 1] || '').split('\n')[1]);
  await p.evaluate(id => booking(id), L[1].id); await wait(200); await p.uncheck('[name=allDay]'); await p.click('#sheet form button.btn:not(.cancelBooking)'); await wait(1300);
  L = await own(); ok(L.length === 4 && L[1].time === '10:00' && !L[1].ad && !L[1].sp && L[0].sp.n === 3, '이 날짜만 시간 일정으로');
  await p.evaluate(id => TEAM.cancelPanel(id), L[0].id); await wait(200); await p.selectOption('[name=scope]', 'span'); await p.click('#sheet form button.btn'); await wait(1300);
  L = await own(); ok(L.length === 1, '전체 기간 삭제 (따로 뺀 날짜는 남음)');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
