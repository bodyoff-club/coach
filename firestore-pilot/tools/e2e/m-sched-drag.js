// [12-21] 모바일(아이폰) 스케줄 일정 드래그 이동 — 길게 누르기(450ms) 뒤 드래그, 짧게 끌면 평소 스크롤, 드래그 중에만 touch-action:none,
//   진동(가능 시)·카드 확대/그림자, 주간 달력 날짜로 이동 · 전체 시간표 칸(시간·강사)으로 이동, 막음/확인, 반복 선택, 되돌리기, 수강권·수업일지 그대로
//  실행: GAS=1 PROJ=demo-mdrag<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-sched-drag.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const open = async (pw, w = 393, h = 852) => {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 3 : 1 });
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); pg._dlg = []; pg._ans = [];
    pg.on('dialog', d => { pg._dlg.push(d.message()); if (d.type() === 'confirm' && pg._ans.length) { pg._ans.shift() ? d.accept() : d.dismiss(); } else d.accept(); });
    pg._reqs = []; pg.on('request', r => { if (r.method() === 'POST' && /\/api/.test(r.url())) { try { pg._reqs.push(JSON.parse(r.postData() || '{}')); } catch (_) { /* */ } } });
    await pg.addInitScript(() => { window.__vib = 0; navigator.vibrate = () => { window.__vib++; return true; }; });
    await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', pw); await pg.click('#loginForm button');
    await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(300);
    await pg.evaluate(() => go(4)); await pg.waitForTimeout(200);
    pg._cdp = await ctx.newCDPSession(pg); return pg;
  };
  const shot = (pg, n) => SHOT ? pg.screenshot({ path: SHOT + '/' + n + '.png' }) : null;
  const T = (pg, type, x, y) => pg._cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const a = await open('adminPW1');
  const env = await a.evaluate(async () => {
    const cl = TEAM.lastAll.data.clients.filter(c => !c.gone), mine = cl.filter(c => c.owner === 'admin'), o1 = cl.filter(c => c.owner === 'step1');
    const ad = (n) => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10);
    const wd = (new Date(D + 'T00:00:00Z').getUTCDay() + 6) % 7, t1 = wd >= 5 ? ad(7 - wd) : ad(1);   // 이번 주 안에서 옮길 날짜가 남도록 (주말이면 다음 주 월요일)
    const add = q => TEAM.rpc(Object.assign({ op: 'tsched', act: 'add', mode: 'single', len: 50, note: '' }, q));
    const A = (await add({ clientId: mine[0]._id, date: t1, time: '10:00' })).ids[0];
    const B2 = (await add({ clientId: mine[1]._id, date: t1, time: '15:00' })).ids[0];
    const P = (await add({ type: '개인일정', title: '외부 교육', date: t1, time: '12:30' })).ids[0];
    const L1 = (await add({ clientId: o1[0]._id, date: t1, time: '11:00' })).ids[0];
    const S = await TEAM.rpc({ op: 'tsched', act: 'add', mode: 'weekly', skipConflicts: 1, clientId: mine[2]._id, date: t1, until: ad((wd >= 5 ? 7 - wd : 1) + 14), days: [(new Date(t1 + 'T00:00:00Z').getUTCDay() + 6) % 7], time: '18:00', len: 50 });
    return { t1, t2: ad((wd >= 5 ? 7 - wd : 1) + 1), A, B2, P, L1, S: S.ids };
  });
  await a.evaluate(() => TEAM.reload()); await a.evaluate(d => pickDay(d), env.t1); await wait(300);
  const keep = () => a.evaluate(() => JSON.stringify({ t: TEAM.lastAll.data.training, p: (TEAM.passRaw || []).map(p => Object.assign({}, p, { usage: undefined })) }));
  const before = await keep();
  const raw = id => a.evaluate(id => (TEAM.lastAll.sched || {}).bookings ? null : null, id);
  const bk = id => a.evaluate(id => { const s = slots.find(x => x.raw && x.raw._id === id); return s ? { d: s.d, time: s.time, coach: T_codes(s.coach), series: s.series } : null; function T_codes(c) { return TEAM.codes ? TEAM.codes[c] : c; } }, id);
  const box = async sel => a.locator(sel).first().boundingBox();
  const slotId = id => a.evaluate(id => (slots.find(x => x.raw && x.raw._id === id) || {}).id, id);
  // ── 1. 짧게 끌면 스크롤 (드래그 아님)
  const idA = await slotId(env.A);
  let c = await box(`.svc[data-sv="${idA}"]`);
  ok(c && await a.locator(`.svc.mv[data-sv="${idA}"]`).count() === 1, '내 스케줄 카드 = 옮길 수 있음');
  const ta0 = await a.evaluate(() => getComputedStyle(document.documentElement).touchAction);
  a._reqs = []; const y0 = await a.evaluate(() => scrollY);
  await T(a, 'touchStart', c.x + 100, c.y + 20); await wait(80); await T(a, 'touchMove', c.x + 100, c.y - 60); await wait(30); await T(a, 'touchEnd'); await wait(300);
  ok(!(await a.evaluate(() => document.documentElement.classList.contains('svDragging'))) && !a._reqs.some(r => r.op === 'tsched'), '바로 끌면 드래그 안 됨 → 평소 스크롤 (touch-action ' + ta0 + ')');
  await a.evaluate(y => scrollTo(0, y), y0); await wait(100);
  // ── 2. 길게 누르기 → 드래그 모드 → 위 주간 달력 날짜에 놓기
  c = await box(`.svc[data-sv="${idA}"]`); const sx = c.x + 100, sy = c.y + 20;
  await T(a, 'touchStart', sx, sy); await wait(200);
  ok(await a.locator(`.svc.svLift[data-sv="${idA}"]`).count() === 1 && !(await a.evaluate(() => document.documentElement.classList.contains('svDragging'))), '누르고 있는 동안 카드가 커지기 시작 (아직 드래그 아님)');
  await wait(330);
  const on = await a.evaluate(() => ({ on: document.documentElement.classList.contains('svDragging'), fly: !!document.querySelector('.svFly'), ta: getComputedStyle(document.documentElement).touchAction, vib: window.__vib, hint: (document.getElementById('svDragHint') || {}).textContent || '', sh: getComputedStyle(document.querySelector('.svFly')).boxShadow }));
  ok(on.on && on.fly && on.ta === 'none' && on.vib >= 1 && /none/.test(on.sh) === false, `450ms 뒤 드래그 모드: 진동 ${on.vib}회 · 따라오는 카드(그림자) · touch-action ${on.ta}`);
  ok(/위 날짜에 놓으면/.test(on.hint), '안내: ' + on.hint);
  const day = await box(`.svD[data-d="${env.t2}"]`);
  for (let k = 1; k <= 8; k++) await T(a, 'touchMove', sx + (day.x + day.width / 2 - sx) * k / 8, sy + (day.y + day.height / 2 - sy) * k / 8);
  await wait(80);
  const ov = await a.evaluate(d => ({ over: document.querySelector(`.svD[data-d="${d}"]`).classList.contains('svOver'), hint: document.getElementById('svDragHint').textContent }), env.t2);
  ok(ov.over && /10:00/.test(ov.hint), '날짜 위: 점선 강조 + 안내 "' + ov.hint + '"');
  await shot(a, 'm1-날짜로-드래그');
  a._reqs = []; await T(a, 'touchEnd'); await wait(1300);
  let e = a._reqs.find(r => r.act === 'edit');
  ok(e && e.date === env.t2 && e.time === '10:00' && e.scope === 'one', '놓으면 그 날짜 같은 시간으로 이동 (' + (e && e.date + ' ' + e.time) + ')');
  ok(await a.evaluate(() => getComputedStyle(document.documentElement).touchAction) === ta0 && !(await a.locator('.svFly').count()), '드래그 끝나면 touch-action 원래대로 (' + ta0 + ')');
  ok(await a.locator('#sheet[open]').count() === 0, '놓은 뒤 상세 창이 열리지 않음');
  ok(await a.locator('#svUndo').isVisible(), '되돌리기 토스트: ' + await a.locator('#svUndo span').innerText());
  await shot(a, 'm2-되돌리기');
  a._reqs = []; await a.click('#svUndo button[data-u="1"]'); await wait(1300);
  ok(a._reqs.some(r => r.act === 'undo') && (await bk(env.A)).d === env.t1, '되돌리기 → 원래 날짜');
  // ── 3. 전체 시간표: 시간 이동 (10분 스냅) · 다른 강사 칸 · 겹침
  await a.evaluate(d => { pickDay(d); scheduleView(2); }, env.t1); await wait(400);
  const lanePt = (ci, min) => a.evaluate(([ci, min]) => { const body = document.querySelector('.svbBody'), L = document.querySelector(`.svbLane[data-c="${ci}"]`); const s = +body.dataset.s, r = L.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + (min - s) * 1.15 + 6 }; }, [ci, min]);
  const dragEv = async (sid, ci, min, o = {}) => {
    await a.evaluate(([sid, min]) => { const el = document.querySelector(`.svbEv[data-sv="${sid}"]`); const sc = document.querySelector('.svbScroll'), s = +document.querySelector('.svbBody').dataset.s; scrollBy(0, sc.getBoundingClientRect().top - 110); sc.scrollTop = Math.max(0, (el.offsetTop + (min - s) * 1.15) / 2 - sc.clientHeight / 2 + 40); sc.scrollLeft = 0; }, [sid, min]); await wait(100);
    const r = await box(`.svbEv[data-sv="${sid}"]`), x = r.x + Math.min(30, r.width / 2), y = r.y + 6;
    await T(a, 'touchStart', x, y); await wait(520);
    const t = await lanePt(ci, min);
    for (let k = 1; k <= 8; k++) await T(a, 'touchMove', x + (t.x - x) * k / 8, y + (t.y - y) * k / 8);
    await wait(80);
    const pv = await a.evaluate(() => { const p = document.getElementById('svDrop'); return p && !p.hidden ? { cls: p.className, txt: p.textContent, hint: document.getElementById('svDragHint').textContent } : null; });
    if (o.shot) await shot(a, o.shot);
    a._reqs = []; a._dlg = []; await T(a, 'touchEnd'); await wait(o.wait || 1300); return pv;
  };
  const ci = await a.evaluate(() => TEAM.codes.indexOf('admin')), cs = await a.evaluate(() => TEAM.codes.indexOf('step1'));
  const sA = await slotId(env.A);
  ok(await a.locator(`.svbEv.mv[data-sv="${sA}"]`).count() === 1, '전체 시간표 카드도 옮길 수 있음');
  let pv = await dragEv(sA, ci, 13 * 60 + 40, { shot: 'm3-시간표-드래그' });
  e = a._reqs.find(r => r.act === 'edit');
  ok(pv && /^13:40–14:30/.test(pv.txt) && e && e.time === '13:40' && e.date === env.t1, '시간표 칸: 점선 미리 보기 ' + (pv && pv.txt) + ' → 13:40 저장');
  await a.click('#svUndo button[data-u="1"]'); await wait(1300);
  ok((await bk(env.A)).time === '10:00', '되돌리기 → 10:00');
  pv = await dragEv(sA, ci, 15 * 60 + 20);
  ok(pv && /block/.test(pv.cls) && /겹쳐요/.test(pv.hint) && !a._reqs.some(r => r.act === 'edit') && /겹쳐요/.test(a._dlg.join()), '겹치면 빨간 미리 보기·안내, 저장 안 함 (' + (pv && pv.hint) + ')');
  pv = await dragEv(sA, cs, 10 * 60);
  ok(pv && /block/.test(pv.cls) && /담당 강사/.test(pv.hint) && !a._reqs.some(r => r.act === 'edit'), '수업을 다른 강사 칸으로 = 막음');
  const sP = await slotId(env.P);
  pv = await dragEv(sP, cs, 13 * 60);
  e = a._reqs.find(r => r.act === 'edit');
  ok(e && e.coach === 'step1' && e.time === '13:00' && (await bk(env.P)).coach === 'step1', '개인일정은 대표가 다른 강사 칸으로 옮김');
  await a.click('#svUndo button[data-u="1"]'); await wait(1300);
  ok((await bk(env.P)).coach === 'admin' && (await bk(env.P)).time === '12:30', '되돌리기 → 원래 강사·시간');
  // ── 4. 반복 일정 → 선택 → 이후 일정도 함께
  const sS = await slotId(env.S[0]);
  pv = await dragEv(sS, ci, 19 * 60, { wait: 300 });
  ok(await a.locator('#svDlg').isVisible() && /이 일정만 이동/.test(await a.locator('#svDlg').innerText()) && /이후 일정도 함께 이동 \(3회\)/.test(await a.locator('#svDlg').innerText()), '반복 일정 → 이 일정만 / 이후 일정도 함께 (3회)');
  await shot(a, 'm4-반복-선택');
  a._reqs = []; await a.click('#svDlg button[data-k="1"]'); await wait(1400);
  e = a._reqs.find(r => r.act === 'edit');
  const ser = await a.evaluate(ids => ids.map(id => (slots.find(x => x.raw && x.raw._id === id) || {}).time), env.S);
  ok(e && e.scope === 'future' && ser.every(t => t === '19:00'), '이후 일정 함께 → 3회 모두 19:00 (' + JSON.stringify(e) + ' ' + ser + ' ' + a._dlg.join('|') + ')');
  await a.click('#svUndo button[data-u="1"]'); await wait(1400);
  ok((await a.evaluate(ids => ids.map(id => (slots.find(x => x.raw && x.raw._id === id) || {}).time), env.S)).every(t => t === '18:00'), '되돌리기 → 3회 모두 18:00');
  ok(await keep() === before, '수강권·수업일지 데이터는 그대로');
  // ── 4-1. 지난 시간대 일정 추가 (12-21 진우님): 지난 날짜를 보고 ＋ → 그 날짜로, 저장 때 확인, 이력 past
  const yd = await a.evaluate(() => new Date(Date.parse(D) - 2 * 864e5).toISOString().slice(0, 10));
  await a.evaluate(d => { scheduleView(0); pickDay(d); }, yd); await wait(300);
  await a.click('.svAdd'); await wait(300);
  ok(await a.inputValue('#nbF [name=d]') === yd, '지난 날짜에서 ＋ → 그 날짜로 일정 추가 (' + await a.inputValue('#nbF [name=d]') + ')');
  const mem = await a.evaluate(() => { const o = [...document.querySelectorAll('#nbF [name=member] option')].filter(x => x.value !== ''); return o[6] ? o[6].value : o[0].value; });
  await a.selectOption('#nbF [name=member]', mem); await a.fill('#nbF [name=time]', '09:00'); await a.dispatchEvent('#nbF [name=time]', 'change'); await wait(1500);
  a._reqs = []; a._dlg = []; a._ans = [false]; await a.click('#nbGo'); await wait(500);
  ok(/지난 시간대 일정이에요/.test(a._dlg.join()) && !a._reqs.some(r => r.act === 'add' && !r.dry), '저장 때 지난 시간대 확인 → 취소하면 등록 안 함');
  a._ans = [true]; await a.click('#nbGo'); await wait(1600);
  const ad = a._reqs.find(r => r.act === 'add' && !r.dry);
  const lg0 = await a.evaluate(([d]) => { const s = slots.find(x => x.d === d && x.time === '09:00'); return s ? s.raw.log[0] : null; }, [yd]);
  ok(ad && ad.date === yd && lg0 && lg0.past === true && lg0.by === 'admin', '확인하면 등록 · 이력에 지난 시간 표시·처리자 (' + JSON.stringify(lg0) + ')');
  ok(await keep() === before, '지난 시간 등록 뒤에도 수강권·수업일지 그대로');
  // ── 5. 강사 계정: 남의 일정은 옮길 수 없음
  const s1 = await open('step1PW1');
  await s1.evaluate(d => { pickDay(d); scheduleView(2); }, env.t1); await wait(400);
  const mv = await s1.evaluate(() => [...document.querySelectorAll('.svbEv')].map(x => ({ c: x.closest('.svbLane').dataset.c, mv: x.classList.contains('mv') })));
  const me1 = await s1.evaluate(() => TEAM.codes.indexOf('step1'));
  ok(mv.some(x => +x.c === me1 && x.mv) && mv.filter(x => +x.c !== me1).every(x => !x.mv), '강사: 내 칸 일정만 옮길 수 있음');
  // ── 6. 아이폰 SE(375) 화면에서도 날짜 드래그
  const se = await open('adminPW1', 375, 667);
  await se.evaluate(d => pickDay(d), env.t1); await wait(300);
  const idB = await se.evaluate(id => (slots.find(x => x.raw && x.raw._id === id) || {}).id, env.B2);
  await se.evaluate(id => document.querySelector(`.svc[data-sv="${id}"]`).scrollIntoView({ block: 'center' }), idB); await wait(150);
  const cb = await se.locator(`.svc[data-sv="${idB}"]`).boundingBox(), x2 = cb.x + 120, y2 = cb.y + 20;
  await T(se, 'touchStart', x2, y2); await wait(520);
  for (let k = 1; k <= 10; k++) await T(se, 'touchMove', x2, y2 - (y2 - 30) * k / 10);   // 화면 위쪽 끝 → 자동 스크롤로 달력까지
  await wait(900);
  const d2 = await se.locator(`.svD[data-d="${env.t2}"]`).boundingBox();
  for (let k = 1; k <= 5; k++) await T(se, 'touchMove', x2 + (d2.x + d2.width / 2 - x2) * k / 5, 30 + (d2.y + d2.height / 2 - 30) * k / 5);
  await wait(80); se._reqs = []; await T(se, 'touchEnd'); await wait(1300);
  const e2 = se._reqs.find(r => r.act === 'edit');
  ok(e2 && e2.date === env.t2 && e2.time === '15:00', 'SE: 위로 끌면 자동 스크롤 → 달력 날짜에 놓아 이동');
  console.log('\n' + pass + ' OK / ' + fail + ' FAIL' + (errs.length ? '\n화면 오류: ' + errs.join(' | ') : ''));
  if (errs.length) process.exitCode = 1;
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
