// [12-21] 강사 색 — PC 스케줄 카드 배경 = 강사 색(내 스케줄·전체 같은 값), 설정에서 강사 색 다시 고르기(사용 중 표시·막음) → PC·모바일 반영
//  실행: GAS=1 PROJ=demo-col<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-staff-color.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const rgb = h => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const lum = s => { const [r, g, b] = s.match(/\d+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const add = o => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched' }, o)); if (!takeSync()) await teamFull(); renderAll(); return r; }, o);
  const env = await pc.evaluate(() => { const td = todayISO(), d = addDays(mondayOf(td), 8); return { d, mine: D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id), s1: D.clients.filter(c => ownerCode(c) === 'step1').map(c => c._id) }; });
  const a1 = (await add({ act: 'add', clientId: env.mine[0], date: env.d, time: '10:00', len: 50 })).ids[0];
  const a2 = (await add({ act: 'add', clientId: env.mine[1], date: env.d, time: '13:00', len: 50, type: '서비스' })).ids[0];
  const s1 = (await add({ act: 'add', clientId: env.s1[0], date: env.d, time: '10:00', len: 50 })).ids[0];
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const go = async (mode, span) => { await pc.evaluate(([d, mode, span]) => { schedMode = mode; schedSpan = span || 'week'; sGo(d); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); g.scrollTop = Math.max(0, (9 * 60 - +g.dataset.s) * 64 / 60 - 40); }, [env.d, mode, span]); await wait(200); };
  const look = id => pc.evaluate(id => { const e = document.querySelector(`.sc[data-id="${id}"]`); if (!e) return null; const s = getComputedStyle(e), b = e.querySelector('.r1 b'), tm = e.querySelector('.r2 .tm'), tb = e.querySelector('.tb'); return { bg: s.backgroundColor, bl: s.borderLeftColor, bw: s.borderLeftWidth, bt: s.borderTopStyle, fg: getComputedStyle(b).color, tm: getComputedStyle(tm).color, tbBg: tb && getComputedStyle(tb).backgroundColor, tbFg: tb && getComputedStyle(tb).color }; }, id);
  const pair = c => pc.evaluate(c => sPair(c), c);
  // 1. 내 스케줄(주간): 카드 배경 = 강사 연한 색, 왼쪽 = 진한 색
  await go('mine'); const pA = await pair('admin'); let L = await look(a1);
  ok(L && L.bg === rgb(pA[1]) && L.bl === rgb(pA[0]) && L.bw === '4px' && L.bt === 'none', '내 스케줄: 카드 전체 배경 = 강사 색(연한), 왼쪽 선 = 진한 색, 바깥 테두리 없음 [12-22] (' + JSON.stringify(L) + ' ' + pA + ')');
  ok(contrast(L.fg, L.bg) >= 7 && contrast(L.tm, L.bg) >= 4.5, '글자 대비: 회원명 ' + contrast(L.fg, L.bg).toFixed(1) + ' · 시간 ' + contrast(L.tm, L.bg).toFixed(1) + ' (4.5 이상)');
  const L2 = await look(a2);
  ok(L2.bg === rgb(pA[1]) && L2.tbFg !== L.tbFg && contrast(L2.tbFg, L2.tbBg) >= 4.5 && contrast(L.tbFg, L.tbBg) >= 4.5, '유형은 배지 색으로 구분 (정규 ' + L.tbFg + ' · 서비스 ' + L2.tbFg + '), 배지 글자 대비 4.5 이상');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-내스케줄.png' });
  // 2. 전체(일간·주간): 같은 강사 같은 색
  await go('all', 'day'); const L3 = await look(a1), p1 = await pair('step1'), L4 = await look(s1);
  ok(L3.bg === L.bg && L3.bl === L.bl && L4.bg === rgb(p1[1]) && L4.bl === rgb(p1[0]) && L4.bg !== L3.bg, '전체(일간): 같은 강사 = 같은 색, 강사마다 다른 배경');
  const chip = await pc.evaluate(() => { const e = document.querySelector('.snm .sdot'); return e && getComputedStyle(e).backgroundColor; });
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-전체-일간.png' });
  await go('all', 'week'); const L5 = await look(s1);
  ok(L5 && L5.bg === L4.bg, '전체(주간)도 같은 색');
  // 3. 설정: 강사 색 고르기
  await pc.click('#tabs [data-v=set]'); await wait(800);
  await pc.waitForSelector('[data-act=slotOpen][data-id=step1]', { timeout: 10000 });
  ok(await pc.locator('[data-act=slotOpen][data-id=step1] .scdot').count() === 1, '강사 설정 줄마다 지금 색 점');
  await pc.click('[data-act=slotOpen][data-id=step1]'); await wait(300);
  const sw = await pc.evaluate(() => [...document.querySelectorAll('.scsw button')].map(b => ({ v: b.dataset.v, on: b.classList.contains('on'), used: b.classList.contains('used'), t: b.innerText.replace(/\s+/g, ' ') })));
  ok(sw.length === 7 && sw.filter(x => x.on).length === 1 && sw.find(x => x.on).v === p1[0], '색 7개(버터 옐로 제외) · 지금 색 표시 (' + sw.map(x => x.t).join(' / ') + ')');
  const usedA = sw.find(x => x.v === pA[0]);
  ok(usedA && usedA.used && /사용 중/.test(usedA.t), "다른 강사(대표) 색 = '사용 중 · 이름' 표시");
  if (SHOT) { await pc.locator('.scolors').scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/3-설정-색.png' }); }
  // 대표 색을 저장해 두고(겹침 막음 시험용) step1 에 대표 색 → 막음
  await pc.evaluate(async c => { await rpc({ op: 'tstaff', code: 'admin', color: c }); await teamFull(); renderAll(); }, pA[0]); await wait(200);
  if (!(await pc.locator('.scsw').count())) { await pc.click('[data-act=slotOpen][data-id=step1]'); await wait(300); }
  let n0 = 0; pc.on('request', r => { if (r.url().includes('/api') && /tstaff/.test(r.postData() || '')) n0++; });
  await pc.click(`.scsw button[data-v="${pA[0]}"]`); await wait(500);
  ok(n0 === 0 && /쓰는 색이에요/.test(await pc.evaluate(() => (document.querySelector('#toast,.toast') || {}).innerText || '')), '다른 강사가 저장한 색은 안내하고 저장 안 함');
  // 남는 색으로 바꾸면 바로 반영
  const free = sw.find(x => !x.on && !x.used).v;
  if (!(await pc.locator('.scsw').count())) { await pc.click('[data-act=slotOpen][data-id=step1]'); await wait(300); }
  await pc.click(`.scsw button[data-v="${free}"]`); await wait(1500);
  ok(n0 === 1 && await pc.evaluate(() => sColor('step1')) === free, '남는 색 누르면 저장 → PC 강사 색 바로 바뀜');
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300); await go('all', 'day');
  const L6 = await look(s1), p2 = await pair('step1');
  ok(p2[0] === free && L6.bl === rgb(free) && L6.bg === rgb(p2[1]), '스케줄 카드에 새 색 (' + JSON.stringify(L6) + ')');
  ok(await pc.evaluate(c => { const e = [...document.querySelectorAll('.snm')].find(x => x.closest('[style]') && getComputedStyle(x).getPropertyValue('--c').trim() === c); return !!e; }, free), '강사 칩(머리글)도 새 색');
  // 4. 모바일도 같은 값
  const m = await (await br.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'Asia/Seoul' })).newPage();
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 });
  const mc = await m.evaluate(() => { const k = TEAM.lastTm.staff.findIndex(s => s.code === 'step1'); return [paint[k], tints[k]]; });
  ok(mc[0] === free && mc[1] === p2[1], '모바일 강사 색 = PC 와 같은 값 (' + mc + ')');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  console.log(pass + ' OK / ' + fail + ' FAIL'); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
