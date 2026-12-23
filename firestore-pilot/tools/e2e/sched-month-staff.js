// [12-23] 월간 취소 건수 + 대표 '전체' 월간(강사별 월별): PC·모바일 같은 숫자, 강사 계정은 예전 그대로, 보기만으로 저장·차감·정산·이력 변화 없음
//  실행: GAS=1 PROJ=demo-ms<새 이름> 로 tools/e2e 서버 → SHOT=폴더 node tools/e2e/sched-month-staff.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [], reqs = [];
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), at = new Date(today + 'T13:30:00+09:00');
  const open = async (w, h, mobile) => { const c = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: w, height: h }, deviceScaleFactor: SHOT ? 2 : 1, hasTouch: !!mobile, isMobile: !!mobile }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); p.on('request', r => { if (r.url().endsWith('/api') && r.method() === 'POST') { try { const q = JSON.parse(r.postData()); reqs.push(q.op + (q.act ? ':' + q.act : '')); } catch (e) {} } }); await p.clock.install({ time: at }); return p; };
  const pcIn = async (p, pw) => { await p.goto(B + '/pc/index.html'); await p.fill('#pw', pw); await p.click('[data-act=login]'); await p.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); };
  const pc = await open(1600, 1000); await pcIn(pc, 'adminPW1');
  const env = await pc.evaluate(async () => {
    const td = todayISO(), of = s => D.clients.filter(c => ownerCode(c) === s && !c.heldAsLead).map(c => c._id), A = of('admin'), S = of('step1'), T = of('staff2'), fut = addDays(td, 1).slice(0, 7) === td.slice(0, 7) ? addDays(td, 1) : td;
    const add = async o => (await rpc(Object.assign({ op: 'tsched', act: 'add', len: 50, date: td }, o))).ids[0];
    const cancel = (id, o) => rpc(Object.assign({ op: 'tsched', act: 'cancel', id, scope: 'one', reason: '', code: '회원 개인 사정' }, o));
    const log = id => rpc({ op: 'tlesson', act: 'complete', clientId: id, id: '', draftId: '', reqId: 'r' + id + Date.now(), rec: { clientId: id, date: td, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    // 대표: 완료 1 · 미작성 1 · 예정 1 · 사전 취소 1 · 노쇼 1 · 개인일정 취소(제외) · 삭제(제외)
    await add({ clientId: A[0], time: '09:00', coach: 'admin' }); await log(A[0]);
    await add({ clientId: A[1], time: '10:00', coach: 'admin' });
    const ns = await add({ clientId: A[2], time: '11:00', coach: 'admin' });
    await add({ clientId: A[4], time: '15:00', type: '서비스', coach: 'admin' });
    const cx = await add({ clientId: A[3], time: '16:00', coach: 'admin' }); await cancel(cx, { how: 'before' });
    await cancel(ns, { how: 'noshow', use: '차감', salary: '제외' });
    const pv = await add({ type: '개인일정', title: '개인 운동', time: '18:00', coach: 'admin' }); await cancel(pv, { how: 'before' }).catch(() => 0);
    const dl = await add({ clientId: A[5], time: '19:00', coach: 'admin' }); await rpc({ op: 'tsched', act: 'del', id: dl, scope: 'one' });
    // 같은 시간에 다른 수업이 들어와 주간에서 가려지는 취소도 월간 건수엔 남아요
    await add({ clientId: A[6], time: '16:00', coach: 'admin' });
    // 강사 1: 예정 2(다음 날) · 취소만 있는 시간 1 / 강사 2: 취소 1
    await add({ clientId: S[0], time: '10:00', date: fut, coach: 'step1' }); await add({ clientId: S[1], time: '11:00', date: fut, coach: 'step1' });
    const c2 = await add({ clientId: S[2], time: '12:00', date: fut, coach: 'step1' }); await cancel(c2, { how: 'before' });
    const c3 = await add({ clientId: T[0], time: '20:00', coach: 'staff2' }); await cancel(c3, { how: 'before' });
    await teamFull(); renderAll(); return { td, fut };
  });
  const snap = () => pc.evaluate(async () => { const r = await rpc({ op: 'tall' }); const s = r.sched || (r.team && r.team.sched) || {}; const p = await rpc({ op: 'tpay', act: 'month', ym: todayISO().slice(0, 7) }); return JSON.stringify({ s, passes: r.passes, pay: (p.coaches || []).map(c => [c.slot, c.total, c.pay && c.pay.total, c.logs, c.missing]) }); });
  const before = await snap(); reqs.length = 0;
  const cell = (p, d) => p.evaluate(d => { const c = document.querySelector(`.smc[data-d="${d}"]`); return { n: c.querySelector('.smn').innerText.replace(/\s+/g, ' '), s: (c.querySelector('.sms') || {}).innerText, tip: c.title }; }, d);
  const sum = p => p.evaluate(() => document.querySelector('.ssum').innerText.replace(/\s+/g, ' '));
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await pc.click('[data-act=schedMSpan][data-v=month]'); await wait(300);
  let c = await cell(pc, env.td);
  ok(c.n === '수업 4건 · 미작성 1' && c.s === '완료 1 · 예정 2 · 취소 2', '내 월간 오늘 칸: ' + c.n + ' / ' + c.s);
  ok(/사전 취소 1 · 당일 취소·노쇼 1/.test(c.tip), '취소 내역(사전 취소·노쇼)은 말풍선에');
  let t = await sum(pc); ok(/이번 달 수업 4건 \(완료 1 · 예정 2\) · 일지 미작성 1건 · 취소 2건 \(수업 건수에 미포함\)/.test(t), '위 요약: ' + t);
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-내스케줄-월간.png' });
  await pc.click('[data-act=schedMode][data-v=all]'); await wait(200); await pc.click('[data-act=schedSpan][data-v=month]'); await wait(300);
  const cmp = p => p.evaluate(() => [...document.querySelectorAll('.smcmp tr')].slice(1).map(r => [...r.children].map(x => x.innerText.trim())));
  const names = await pc.evaluate(() => ['admin', 'step1', 'staff2'].map(staffName)), R = await cmp(pc), rowOf = n => (R.find(r => r[0] === n) || []).slice(1).join(',');
  const f = env.fut !== env.td;
  ok(rowOf(names[0]) === '4,1,2,2,1' && rowOf(names[1]) === (f ? '2,0,2,1,0' : '2,0,0,1,2') && rowOf(names[2]) === '0,0,0,1,0', '강사별 비교 표(수업,완료,예정,취소,미작성): ' + names.map(n => n + '=' + rowOf(n)).join(' '));
  const col = k => R.slice(0, -1).reduce((a, r) => a + +r[k], 0); ok([1, 2, 3, 4, 5].every(k => col(k) === +R[R.length - 1][k]), '합계 줄 = 강사 합 (' + R[R.length - 1].join(',') + ')');
  t = await sum(pc); ok(/수업 6건/.test(t) && /취소 4건/.test(t), '전체 위 요약 = 합계 (' + t + ')');
  const chips = await pc.evaluate(() => [...document.querySelectorAll('.spick button')].map(b => b.innerText.replace(/\s+/g, ' ') + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))); ok(/^전체 ?6\*$/.test(chips[0]) && chips.some(x => x.replace(/ /g, '') === (names[1] + '2').replace(/ /g, '')), '강사 칩 + 건수: ' + chips.join(' | '));
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-전체-강사비교.png', fullPage: true });
  await pc.click('.spick [data-id=step1]'); await wait(300);
  c = await cell(pc, env.fut); t = await sum(pc);
  ok(/취소 1$/.test(c.s) && /수업 2건/.test(c.n) && !(await pc.$('.smcmp')) && /수업 2건 .*취소 1건/.test(t), '강사 선택 → 그 강사 달력: ' + c.n + ' / ' + c.s + ' / ' + t);
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-PC-강사-선택.png' });
  await pc.click(`.smc[data-d="${env.fut}"]`); await wait(300);
  ok(await pc.evaluate(d => schedSpan === 'day' && schedDay === d && JSON.stringify(schedPick) === '["step1"]', env.fut), '날짜 누르면 그 강사의 그 날 시간표');
  await pc.click('[data-act=schedSpan][data-v=month]'); await wait(300); ok(await pc.evaluate(() => schedMPick === 'step1'), '다시 월간 → 고른 강사 유지');
  await pc.click('.spick [data-id=""]'); await wait(200);
  for (const w of [1280, 1024, 820]) { await pc.setViewportSize({ width: w, height: 860 }); await wait(250); ok(await pc.evaluate(() => [...document.querySelectorAll('.smc .sms')].every(s => s.scrollWidth <= s.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth), '폭 ' + w + ' 넘침 없음 (' + (await cell(pc, env.td)).s + ')'); }
  await pc.setViewportSize({ width: 1280, height: 860 }); if (SHOT) { await wait(200); await pc.screenshot({ path: SHOT + '/4-PC-1280.png' }); }
  // 공휴일 · 먼 달
  await pc.evaluate(() => { schedMon = '2027-02'; renderAll(); }); await wait(600); ok(await pc.evaluate(() => /설날/.test(document.querySelector('.smon').innerText)), '강사별 월간에도 공휴일 표시');
  // 강사 계정
  const p2 = await open(1600, 1000); await pcIn(p2, 'step1PW1'); await p2.click('#tabs [data-v=sched]'); await p2.waitForSelector('.sched .dsh h2');
  await p2.click('[data-act=schedMode][data-v=all]'); await wait(300);
  ok(await p2.evaluate(() => [...document.querySelectorAll('.snav .sseg button')].map(b => b.innerText).join() === '일간,주간'), '강사 계정 전체 = 일간·주간만');
  await p2.evaluate(() => { schedSpan = 'month'; renderAll(); }); ok(!(await p2.$('.smcmp')) && !(await p2.$('.smon')), '강사 계정은 강사별 월간이 열리지 않음');
  await p2.evaluate(() => { schedSpan = 'day'; }); await p2.click('[data-act=schedMode][data-v=mine]'); await p2.click('[data-act=schedMSpan][data-v=month]'); await wait(300);
  c = await cell(p2, env.fut); ok(/수업 2건/.test(c.n) && /취소 1$/.test(c.s), '강사 내 월간에도 본인 취소 건수 (' + c.s + ')');
  // 모바일
  const mIn = async pw => { const m = await open(390, 844, true); await m.goto(B + '/m/index.html'); const f = await m.waitForSelector('input[type=password]'); await f.fill(pw); await f.press('Enter'); await m.waitForFunction(() => window.TEAM && TEAM.staff && TEAM.staff.length, null, { timeout: 20000 }); await wait(800); await m.evaluate(() => { go(4); scheduleView(0); }); await wait(300); return m; };
  const m = await mIn('adminPW1'), mc = (p, d) => p.evaluate(d => document.querySelector(`.svMoD[data-d="${d}"]`).innerText.replace(/\s+/g, ' '), d);
  await m.click('.svMoB'); await wait(300);
  let x = await mc(m, env.td); ok(/완1 예2 취2 미1/.test(x), '모바일 내 월간 오늘 칸 = PC (' + x + ')');
  if (SHOT) await m.screenshot({ path: SHOT + '/5-모바일-내스케줄-월간.png' });
  await m.evaluate(() => scheduleView(2)); await wait(300);
  const MR = await m.evaluate(() => [...document.querySelectorAll('.svMoT tr')].slice(1).map(r => [...r.children].map(x => x.innerText.trim())));
  ok(JSON.stringify(MR) === JSON.stringify(R), '모바일 강사별 비교 = PC (' + JSON.stringify(MR) + ')');
  if (SHOT) await m.screenshot({ path: SHOT + '/6-모바일-전체-강사비교.png', fullPage: true });
  await m.click('.svMoP button:has-text("' + names[1] + '")'); await wait(300); x = await mc(m, env.fut); ok(/취1/.test(x) && !(await m.$('.svMoT')), '모바일 강사 선택 → 그 강사 달력 (' + x + ')');
  if (SHOT) await m.screenshot({ path: SHOT + '/7-모바일-강사-선택.png' });
  ok(await m.evaluate(() => [...document.querySelectorAll('.svMoD')].every(e => e.scrollWidth <= e.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth), '모바일 390 넘침 없음');
  await m.setViewportSize({ width: 360, height: 740 }); ok(await m.evaluate(() => { const a = document.querySelector('.svYmL').getBoundingClientRect(), b = document.querySelector('.svMoB').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && a.right <= b.left; }), '모바일 360: 연월과 주간 버튼 안 겹침'); await m.setViewportSize({ width: 390, height: 844 });
  await m.click('.svMoCal .svArr[aria-label="지난 달"]'); await wait(900); ok(await m.evaluate(() => !!document.querySelector('.svMoG') && !document.querySelector('.svLoad') && document.querySelector('.svMoCal .svArr').disabled), '지난달까지 이동 (범위 밖은 한 번 받아 옴)');
  await m.click('.svToday'); await wait(200); await m.click(`.svMoD[data-d="${env.fut}"]`); await wait(300); ok(await m.evaluate(d => !document.querySelector('.svMoG') && !!document.querySelector('.svBoard') && chosen === d && selected.size === 1, env.fut), '날짜 누르면 그 날 강사 시간표');
  const m2 = await mIn('step1PW1'); await m2.click('.svMoB'); await wait(300); x = await mc(m2, env.fut); ok(/취1/.test(x) && !(await m2.$('.svMoP')), '모바일 강사: 내 월간만 (' + x + ')');
  await m2.evaluate(() => scheduleView(2)); await wait(300); ok(!(await m2.$('.svMoG')) && !(await m2.$('.svMoB')) && !!(await m2.$('.svBoard')), '모바일 강사 전체 = 예전 시간표 그대로');
  const seen = [...new Set(reqs)], bad = seen.filter(o => !/^(login|all|ver|tall|tsched:range|tpay:month|texam|tsales|tread)/.test(o)); ok(!bad.length, '보는 동안 저장 요청 없음 (' + seen.join(', ') + ')');
  ok((await snap()) === before, '예약·이력·수강권·정산 값 보기 전후 같음');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
