// [12-22] PC 내 스케줄 주간·월간 보기 — 주간 날짜 아래 수업 건수, 월간 달력(날짜별 건수, 누르면 그 주), 합계 = 보는 범위, 건수 기준(개인일정·취소·노쇼 제외), 읽기 늘지 않음
//  실행: GAS=1 PROJ=demo-mon<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-month.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  const reqs = []; pc.on('request', r => { if (r.url().includes('/api') && r.method() === 'POST') { try { reqs.push(JSON.parse(r.postData() || '{}')); } catch (_) { reqs.push({}); } } });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const add = o => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched' }, o)); if (!takeSync()) await teamFull(); renderAll(); return r; }, o);
  const env = await pc.evaluate(() => { const td = todayISO(); return { td, mon: mondayOf(td), mine: D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id), s1: D.clients.filter(c => ownerCode(c) === 'step1').map(c => c._id) }; });
  // 다음 주 수요일에 정규·서비스·체험·개인일정·취소·노쇼 섞어서
  const d = await pc.evaluate(m => addDays(m, 9), env.mon), m = env.mine;
  await add({ act: 'add', clientId: m[0], date: d, time: '09:00', len: 50 });
  await add({ act: 'add', clientId: m[1], date: d, time: '10:00', len: 50, type: '서비스' });
  await add({ act: 'add', clientId: m[2], date: d, time: '11:00', len: 50, type: '체험' });
  await add({ act: 'add', type: '개인일정', title: '개인 운동', date: d, time: '13:00', len: 60, coach: 'admin' });
  const cx = (await add({ act: 'add', clientId: m[3], date: d, time: '14:00', len: 50 })).ids[0];
  await add({ act: 'cancel', id: cx, how: 'before', code: '기타', why: '시험' }).catch(() => {});
  await add({ act: 'add', clientId: env.s1[0], date: d, time: '15:00', len: 50 });   // 다른 강사 = 내 스케줄 아님
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const st = () => pc.evaluate(() => ({ seg: [...document.querySelectorAll('.snav .sseg button')].map(b => b.innerText + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(','), lab: (document.getElementById('schedLabel') || {}).innerText, sum: (document.querySelector('.ssum span') || {}).innerText, mon: !!document.querySelector('.smon'), grid: !!document.getElementById('sgrid') }));
  let s = await st();
  ok(s.seg === '주간*,월간' && s.grid, '내 스케줄: 날짜 줄 옆 주간/월간 버튼, 기본 주간 시간표 (' + s.seg + ')');
  await pc.click('[data-act=schedWeek][data-n="7"]'); await wait(300);
  const cnt = await pc.evaluate(d => { const h = [...document.querySelectorAll('.sg-h')].find(x => x.querySelector('.dn') && +x.querySelector('.dn').innerText === +d.slice(8, 10)); const c = h && h.querySelector('.scnt'); return c ? { t: c.innerText, col: getComputedStyle(c).color, fs: getComputedStyle(c).fontSize } : null; }, d);
  ok(cnt && cnt.t === '수업 3건' && /^rgb\(1[2-5]\d/.test(cnt.col) && parseFloat(cnt.fs) <= 12, '주간: 요일·날짜 아래 작은 회색 "수업 3건" (정규·서비스·체험만, 개인일정·취소 제외) ' + JSON.stringify(cnt));
  s = await st(); ok(/이 주 수업 3건/.test(s.sum), '주간 합계 = 그 주 (' + s.sum + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-주간-건수.png' });
  // 월간
  const n0 = reqs.length;
  await pc.click('[data-act=schedMSpan][data-v=month]'); await wait(400);
  s = await st(); const ym = d.slice(0, 7);
  ok(s.mon && !s.grid && s.seg === '주간,월간*' && s.lab === `${+ym.slice(0, 4)}년 ${+ym.slice(5, 7)}월`.replace(/^/, '') || s.lab === `${+env.td.slice(0, 4)}년 ${+env.td.slice(5, 7)}월`, '월간 = 달력 (' + s.lab + ')');
  await pc.evaluate(ym => { schedMon = ym; renderAll(); }, ym); await wait(300);
  const cell = await pc.evaluate(d => { const c = document.querySelector(`.smc[data-d="${d}"]`); return c && c.innerText.replace(/\s+/g, ' '); }, d);
  ok(new RegExp('^' + (+d.slice(8, 10)) + ' 수업 3건 완료 \\d+ · 예정 \\d+').test(cell), '월간 날짜 칸 = 수업 건수 + 완료·예정 (12-22 진우님) (' + cell + ')');
  const tot = await pc.evaluate(() => sAll().filter(b => b.date.slice(0, 7) === schedMon && b.coach === 'admin' && !b.del && b.state !== '노쇼' && (b.type || '정규') !== '개인일정').length);
  s = await st(); ok(new RegExp(' 수업 ' + tot + '건').test(s.sum) && /(이번 달|\d+월) 수업/.test(s.sum), '월간 합계 = 그 달 전체 (' + s.sum + ' / ' + tot + ')');
  const tdc = await pc.evaluate(td => { const c = document.querySelector(`.smc[data-d="${td}"]`); return c && c.classList.contains('today') && getComputedStyle(c.querySelector('.dn')).backgroundColor; }, env.td);
  ok(!!tdc && tdc !== 'rgba(0, 0, 0, 0)', '월간 오늘 = 노란 강조 (' + tdc + ')');
  ok(reqs.slice(n0).filter(r => r.op === 'tsched' || r.op === 'tall').length === 0, '받아 둔 기간 안의 달은 서버에 다시 묻지 않음 (' + JSON.stringify(reqs.slice(n0).map(r => r.op + ':' + (r.act || ''))) + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-월간.png' });
  // 날짜 누르면 그 주 시간표
  await pc.click(`.smc[data-d="${d}"]`); await wait(400);
  s = await st(); const wk = await pc.evaluate(() => schedWeek);
  ok(s.grid && s.seg === '주간*,월간' && wk === (await pc.evaluate(d => mondayOf(d), d)), '월간 날짜 누르면 그 주 시간표로 (' + s.lab + ')');
  // 이번 주: 오늘 노란 머리글 + 현재 시간선 그대로
  await pc.click('[data-act=schedToday]'); await wait(300);
  ok(await pc.evaluate(() => !!document.querySelector('.sg-h.today .dn') && !!document.querySelector('.slane.today .snow')), '주간 오늘 노란 강조·현재 시간 빨간선 그대로');
  // 먼 달 = 한 번만 받아 오고, 다시 가면 안 받음
  await pc.click('[data-act=schedMSpan][data-v=month]'); await wait(200);
  const n1 = reqs.length;
  for (let i = 0; i < 6; i++) { await pc.click('[data-act=schedWeek][data-m="1"]'); await wait(250); }
  await wait(800); const r1 = reqs.slice(n1).filter(r => r.act === 'range');
  for (let i = 0; i < 6; i++) { await pc.click('[data-act=schedWeek][data-m="-1"]'); await wait(150); }
  for (let i = 0; i < 6; i++) { await pc.click('[data-act=schedWeek][data-m="1"]'); await wait(150); }
  await wait(600); const r2 = reqs.slice(n1).filter(r => r.act === 'range');
  ok(r1.length >= 1 && r1.length <= 6 && r2.length === r1.length && r1.every(r => r.op === 'tsched'), '받은 범위 밖 달만 기간 조회 1번씩, 다시 오면 0번 (' + r1.length + '→' + r2.length + ')');
  s = await st(); ok(s.mon && /\d+월 수업 0건/.test(s.sum), '먼 달 월간도 표시 (' + s.lab + ' · ' + s.sum + ')');
  // 전체 화면은 그대로 (일간/주간)
  await pc.click('[data-act=schedMode][data-v=all]'); await wait(300); s = await st();
  ok(s.seg === '일간*,주간,월간' && s.grid, '전체 = 기본 일간, 대표는 월간(강사별)도 (12-23)');
  await pc.click('[data-act=schedMode][data-v=mine]'); await wait(300); s = await st();
  ok(s.mon, '내 스케줄로 돌아오면 고른 보기(월간) 유지');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  console.log(pass + ' OK / ' + fail + ' FAIL'); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
