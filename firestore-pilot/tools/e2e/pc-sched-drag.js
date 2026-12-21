// [12-21] PC 스케줄 일정 드래그 이동 — 마우스 드래그(시간·날짜·강사), 10분 스냅·점선 미리 보기, 막음/확인, 반복 선택, 되돌리기, ESC 취소, 자동 스크롤,
//   수강권·수업일지 그대로, 패드 터치(길게 누르기)
//  실행: GAS=1 PROJ=demo-drag<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-drag.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const login = async (pw, o = {}) => {
    const ctx = await br.newContext(Object.assign({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }, o));
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); pg._dlg = []; pg._ans = []; pg.on('dialog', d => { pg._dlg.push(d.message()); if (d.type() === 'confirm' && pg._ans.length) { const a = pg._ans.shift(); a ? d.accept() : d.dismiss(); } else d.accept(); });
    pg._reqs = []; pg.on('request', r => { if (r.url().includes('/api') && r.method() === 'POST') { try { pg._reqs.push(JSON.parse(r.postData() || '{}')); } catch (_) { pg._reqs.push({}); } } });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
    await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); return pg;
  };
  const shot = async (pg, n) => { if (SHOT) await pg.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const pc = await login('adminPW1');
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const env = await pc.evaluate(() => { const td = todayISO(), mon = addDays(mondayOf(td), 7); return { td, mon, mine: D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id), s1: D.clients.filter(c => ownerCode(c) === 'step1').map(c => c._id) }; });
  const dTue = await pc.evaluate(m => addDays(m, 1), env.mon), dWed = await pc.evaluate(m => addDays(m, 2), env.mon);
  const add = (o) => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched' }, o)); if (!takeSync()) await teamFull(); renderAll(); return r; }, o);
  const go = async (d, mode, span) => { await pc.evaluate(([d, mode, span]) => { schedMode = mode; schedSpan = span || 'week'; sGo(d); sScrollNow = false; renderAll(); }, [d, mode, span]); await wait(150); };
  const keep = () => pc.evaluate(() => JSON.stringify({ t: D.training, p: PX.passes.map(p => Object.assign({}, p, { usage: undefined })) }));
  const bk = id => pc.evaluate(id => sAll().find(b => b._id === id) || null, id);
  // 카드 위쪽(10px) 잡고 그 날·그 시각으로 (주간: 날짜 칸, 일간: 강사 칸)
  const at = (sel, min) => pc.evaluate(([sel, min]) => { const g = document.getElementById('sgrid'), L = document.querySelector(sel); const st = +g.dataset.s; const r = L.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + (min - st) * 64 / 60 + 10, top: r.top }; }, [sel, min]);
  const scrollTo = (min) => pc.evaluate(min => { const g = document.getElementById('sgrid'); g.scrollTop = Math.max(0, (min - +g.dataset.s) * 64 / 60 - 40); }, min);
  const grab = async id => { const r = await pc.locator(`.sc[data-id="${id}"]`).boundingBox(); return { x: r.x + r.width / 2, y: r.y + 10 }; };
  const drag = async (id, sel, min, o = {}) => {
    const a = await grab(id); await pc.mouse.move(a.x, a.y); await pc.mouse.down(); await pc.mouse.move(a.x + 3, a.y + 3); await pc.mouse.move(a.x + 8, a.y + 8);
    const t = await at(sel, min); await pc.mouse.move(t.x, t.y, { steps: 6 }); await wait(60);
    const pv = await pc.evaluate(() => { const p = document.getElementById('sdrop'); return p && !p.hidden ? { cls: p.className, txt: p.innerText.replace(/\s+/g, ' '), bs: getComputedStyle(p).borderTopStyle, fly: !!document.querySelector('.sdrag-fly'), src: !!document.querySelector('.sc.sdrag-src') } : null; });
    if (o.shot) await shot(pc, o.shot);
    if (o.esc) { await pc.keyboard.press('Escape'); await pc.mouse.up(); } else await pc.mouse.up();
    await wait(o.wait || 900); return pv;
  };
  const m = env.mine;
  const A = (await add({ act: 'add', clientId: m[0], date: dTue, time: '10:00', len: 50 })).ids[0];
  const Bb = (await add({ act: 'add', clientId: m[1], date: dTue, time: '15:00', len: 50 })).ids[0];
  const before = await keep();
  // ── 1. 내 스케줄(주간): 시간 이동 + 미리 보기 + 되돌리기
  await go(dTue, 'mine'); await scrollTo(9 * 60);
  ok(await pc.locator(`.sc.mv[data-id="${A}"]`).count() === 1 && await pc.evaluate(id => getComputedStyle(document.querySelector(`.sc[data-id="${id}"]`)).cursor, A) === 'grab', '옮길 수 있는 카드 = 손 모양(grab)');
  pc._reqs = [];
  let pv = await drag(A, `.slane[data-d="${dTue}"]`, 12 * 60 + 10, { shot: '1-드래그-미리보기' });
  ok(pv && /^12:10–13:00/.test(pv.txt) && pv.bs === 'dashed' && pv.fly && pv.src, '드래그 중: 점선 미리 보기 12:10–13:00 (10분 스냅) · 따라오는 카드 · 원래 자리 흐리게 (' + (pv && pv.txt) + ')');
  let e = pc._reqs.find(r => r.act === 'edit');
  ok(e && e.id === A && e.date === dTue && e.time === '12:10' && e.scope === 'one' && !e.coach, '놓으면 일정 수정 1번 (12:10, 이 일정만)');
  ok((await bk(A)).time === '12:10' && await pc.locator(`.sc[data-id="${A}"]`).count() === 1, '시간표에 바로 반영');
  ok(await pc.locator('#sundo').isVisible() && /되돌리기/.test(await pc.locator('#sundo').innerText()), '아래 되돌리기 토스트: ' + (await pc.locator('#sundo span').innerText()));
  ok(await pc.locator('.spanel').count() === 0, '놓은 뒤 수정 패널이 열리지 않음 (클릭 먹음)');
  await shot(pc, '2-되돌리기-토스트');
  pc._reqs = []; await pc.click('#sundo button[data-u="1"]'); await wait(900);
  const u = pc._reqs.find(r => r.act === 'undo');
  ok(u && u.rows.length === 1 && u.rows[0].time === '10:00' && (await bk(A)).time === '10:00', '되돌리기 → 원래 10:00');
  const lg = (await bk(A)).log.map(l => l.act + (l.undo ? '(되돌리기)' : '') + (l.undone ? '(되돌림)' : ''));
  ok(lg.join(',') === '등록,변경(되돌림),변경(되돌리기)', '변경 이력은 지우지 않고 남음: ' + lg.join(' → '));
  // ── 2. 다른 날짜로 (같은 시간) · Ctrl+Z 되돌리기
  pc._reqs = []; await drag(A, `.slane[data-d="${dWed}"]`, 10 * 60);
  e = pc._reqs.find(r => r.act === 'edit'); ok(e && e.date === dWed && e.time === '10:00', '옆 날짜 칸으로 → 날짜만 바뀜 (' + (e && e.date) + ')');
  await pc.keyboard.press('Control+z'); await wait(900);
  ok((await bk(A)).date === dTue, 'Ctrl+Z 로도 되돌리기');
  // ── 3. ESC 취소 · 원래 자리 · 시간표 밖
  pc._reqs = []; pv = await drag(A, `.slane[data-d="${dTue}"]`, 13 * 60, { esc: 1 });
  ok(!pc._reqs.some(r => r.op === 'tsched') && (await bk(A)).time === '10:00' && await pc.locator('.sdrag-fly,#sdrop').count() === 0, 'ESC = 변경 없이 원래대로');
  pc._reqs = []; await drag(A, `.slane[data-d="${dTue}"]`, 10 * 60);
  ok(!pc._reqs.some(r => r.op === 'tsched'), '원래 자리에 놓으면 저장 안 함');
  { const a = await grab(A); await pc.mouse.move(a.x, a.y); await pc.mouse.down(); await pc.mouse.move(a.x + 10, a.y + 10, { steps: 3 }); await pc.mouse.move(20, 20, { steps: 4 }); await pc.mouse.up(); await wait(400); }
  ok(!pc._reqs.some(r => r.op === 'tsched') && (await bk(A)).time === '10:00', '시간표 밖에 놓으면 취소');
  // ── 4. 겹침 = 막음 (빨간 미리 보기, 저장 안 함)
  pc._reqs = []; pv = await drag(A, `.slane[data-d="${dTue}"]`, 15 * 60 + 20, { shot: '3-겹침-막음' });
  ok(pv && /block/.test(pv.cls) && /겹쳐요/.test(pv.txt) && !pc._reqs.some(r => r.act === 'edit'), '다른 일정과 겹치면 빨간 미리 보기 + 저장 안 함 (' + (pv && pv.txt) + ')');
  // ── 5. 확인 후 진행: 운영 시간 밖·지난 시간 (판정)
  const chk = await pc.evaluate(([id, td]) => { const b = sAll().find(x => x._id === id); return { out: sDropCheck(b, b.date, 21 * 60 + 30, b.coach), past: sDropCheck(b, addDays(td, -1), 600, b.coach), ok: sDropCheck(b, b.date, 11 * 60, b.coach) }; }, [A, env.td]);
  ok(chk.out.lv === 'warn' && /운영 시간/.test(chk.out.msg) && chk.past.lv === 'warn' && /지난/.test(chk.past.msg) && chk.ok.lv === '', '운영 시간 밖·지난 시간 = 확인 후 진행 (' + chk.out.msg + ' / ' + chk.past.msg + ')');
  await add({ act: 'hours', wk: ['08:00', '20:00'], we: ['08:00', '20:00'] });
  const late = (await add({ act: 'add', clientId: m[3], date: dWed, time: '20:00', len: 50 })).ids[0];   // 운영 시간 밖 예약이 있으면 시간표가 그만큼 늘어나요
  const C = (await add({ act: 'add', clientId: m[4], date: dTue, time: '17:00', len: 50 })).ids[0];
  await go(dTue, 'mine'); await scrollTo(16 * 60);
  pc._reqs = []; pc._dlg = []; pc._ans = [false]; pv = await drag(C, `.slane[data-d="${dTue}"]`, 20 * 60);
  ok(pv && /warn/.test(pv.cls) && /운영 시간/.test(pc._dlg.slice(-1)[0] || '') && !pc._reqs.some(r => r.act === 'edit') && (await bk(C)).time === '17:00', '운영 시간 밖 → 주황 미리 보기 + 확인 창, 취소하면 그대로 (' + (pv && pv.txt) + ')');
  pc._reqs = []; pc._ans = [true]; await drag(C, `.slane[data-d="${dTue}"]`, 20 * 60);
  ok((await bk(C)).time === '20:00', '확인하면 운영 시간 밖으로도 옮김');
  await pc.click('#sundo button[data-u="1"]'); await wait(900);
  await add({ act: 'hours', wk: ['08:00', '22:00'], we: ['08:00', '22:00'] }); await add({ act: 'del', id: late }); await add({ act: 'del', id: C });
  // ── 6. 반복 일정: 선택 모달 → 이후 일정도 함께 → 되돌리기
  const S = await add({ act: 'add', mode: 'weekly', skipConflicts: 1, clientId: m[2], date: dTue, until: await pc.evaluate(d => addDays(d, 14), dTue), days: [1], time: '18:00', len: 50 });
  ok(S.ids.length === 3, '반복 3회 만듦');
  await go(dTue, 'mine'); await scrollTo(17 * 60);
  pc._reqs = []; await drag(S.ids[0], `.slane[data-d="${dTue}"]`, 19 * 60, { wait: 300 });
  ok(await pc.locator('#sdlg').isVisible() && (await pc.locator('#sdlg .opts button').allInnerTexts()).map(x => x.split('\n')[0]).join('|') === '이 일정만 이동|이후 일정도 함께 이동 (3회)', '반복 일정 → 이 일정만 / 이후 일정도 함께 (3회) 선택');
  await shot(pc, '4-반복-선택');
  await pc.click('#sdlg .opts button[data-k="1"]'); await wait(1000);
  e = pc._reqs.find(r => r.act === 'edit');
  const ser = await pc.evaluate(ids => ids.map(id => { const b = sAll().find(x => x._id === id); return b.date + ' ' + b.time; }), S.ids);
  ok(e && e.scope === 'future' && ser.every(x => x.endsWith('19:00')), '이후 일정 함께 → 3회 모두 19:00 (' + ser.join(', ') + ')');
  await pc.click('#sundo button[data-u="1"]'); await wait(1000);
  const ser2 = await pc.evaluate(ids => ids.map(id => { const b = sAll().find(x => x._id === id); return b.time + (b.series ? 'S' : ''); }), S.ids);
  ok(ser2.every(x => x === '18:00S'), '되돌리기 → 3회 모두 18:00·반복 묶음 그대로');
  await go(await pc.evaluate(d => addDays(d, 7), dTue), 'mine'); await scrollTo(17 * 60);
  pc._reqs = []; await drag(S.ids[1], `.slane[data-d="${await pc.evaluate(d => addDays(d, 9), dTue)}"]`, 18 * 60, { wait: 300 });
  ok(await pc.locator('#sdlg').isVisible(), '반복 일정 선택 다시');
  await pc.click('#sdlg .opts button[data-k="0"]'); await wait(1000);
  const one = await bk(S.ids[1]);
  ok(one.date === await pc.evaluate(d => addDays(d, 9), dTue) && !one.series && (await bk(S.ids[2])).series, '이 일정만 → 그 날만 옮기고 반복에서 빠짐, 나머지 그대로');
  await pc.click('#sundo button[data-u="1"]'); await wait(1000);
  ok((await bk(S.ids[1])).series === (await bk(S.ids[2])).series && (await bk(S.ids[1])).date === await pc.evaluate(d => addDays(d, 7), dTue), '되돌리면 원래 날짜·반복 묶음으로 복귀');
  pc._reqs = []; await drag(S.ids[1], `.slane[data-d="${await pc.evaluate(d => addDays(d, 8), dTue)}"]`, 18 * 60, { wait: 300 });
  await pc.keyboard.press('Escape'); await wait(300);
  ok(await pc.locator('#sdlg').count() === 0 && !pc._reqs.some(r => r.act === 'edit'), '선택 창 ESC = 옮기지 않음');
  // ── 7. 전체 일간: 강사 칸 이동 (수업 = 막음, 개인일정 = 대표가 강사 변경)
  const P = (await add({ act: 'add', type: '개인일정', title: '외부 교육', coach: 'step1', date: dTue, time: '13:00', len: 60 })).ids[0];
  const L1 = (await add({ act: 'add', clientId: env.s1[0], date: dTue, time: '11:00', len: 50 })).ids[0];
  await go(dTue, 'all', 'day'); await scrollTo(10 * 60);
  const lanes = await pc.evaluate(() => [...document.querySelectorAll('.slane')].map(l => l.dataset.c));
  pc._reqs = []; pv = await drag(L1, '.slane[data-c="staff2"]', 11 * 60, { shot: '5-다른-강사-수업-막음' });
  ok(pv && /block/.test(pv.cls) && /담당 강사/.test(pv.txt) && !pc._reqs.some(r => r.act === 'edit'), '수업을 다른 강사 칸으로 = 막음 (' + (pv && pv.txt) + ')');
  pc._reqs = []; pv = await drag(P, '.slane[data-c="staff2"]', 14 * 60);
  e = pc._reqs.find(r => r.act === 'edit');
  ok(pv && /staff2|강사|·/.test(pv.txt) && e && e.coach === 'staff2' && (await bk(P)).coach === 'staff2' && (await bk(P)).time === '14:00', '개인일정은 다른 강사 칸으로 → 강사·시간 변경 (' + lanes.join(',') + ')');
  await pc.click('#sundo button[data-u="1"]'); await wait(900);
  ok((await bk(P)).coach === 'step1' && (await bk(P)).time === '13:00', '되돌리기 → 원래 강사·시간');
  // ── 8. 자동 스크롤 (시간표 아래 끝)
  await scrollTo(8 * 60);
  { const a = await grab(L1); await pc.mouse.move(a.x, a.y); await pc.mouse.down(); await pc.mouse.move(a.x + 6, a.y + 6, { steps: 2 });
    const gr = await pc.evaluate(() => { const r = document.getElementById('sgrid').getBoundingClientRect(); return { b: r.bottom, s: document.getElementById('sgrid').scrollTop }; });
    await pc.mouse.move(a.x, gr.b - 8, { steps: 4 }); await wait(700);
    const s2 = await pc.evaluate(() => document.getElementById('sgrid').scrollTop);
    ok(s2 > gr.s + 40, `끝으로 끌면 시간표 자동 스크롤 (${gr.s} → ${s2})`);
    await pc.keyboard.press('Escape'); await pc.mouse.up(); await wait(300); }
  // ── 9. 옮길 수 없는 카드: 수업일지 작성 · 다른 강사(강사 계정)
  const logged = await pc.evaluate(() => { const td = todayISO(); const b = sAll().find(x => !x.del && x.clientId && sLogged(x)); return b ? b._id : ''; });
  if (logged) ok(!(await pc.evaluate(id => sCanDrag(sAll().find(x => x._id === id)), logged)), '수업일지 작성한 수업은 드래그 안 됨');
  else { await add({ act: 'add', clientId: m[3], date: env.td, time: '06:00', len: 50 }).catch(() => null); ok(true, '(수업일지 있는 예약 없음 — 건너뜀)'); }
  ok(after_ok = (await keep()) === before, '수강권·수업일지 데이터는 드래그 전과 같음');
  // ── 9-1. 지난 시간대 칸에도 일정 추가 (12-21 진우님): 막지 않고 저장 때 확인, 이력 past
  const dPast = await pc.evaluate(() => addDays(todayISO(), -3));
  await go(dPast, 'mine'); await scrollTo(9 * 60);
  { const t = await at(`.slane[data-d="${dPast}"]`, 9 * 60 + 5); await pc.mouse.move(t.x, t.y); await wait(120);
    ok(/지난 시간/.test(await pc.locator('#sghost').innerText()), '지난 칸 마우스 → ＋ 일정 추가 · 지난 시간 (' + (await pc.locator('#sghost').innerText()) + ')');
    await shot(pc, '7-지난-시간-칸'); await pc.mouse.click(t.x, t.y); await wait(300); }
  ok(await pc.evaluate(() => SF && SF.kind === 'book' && !SF.id) && await pc.evaluate(() => SF.d + ' ' + SF.t) === dPast + ' 09:00', '지난 칸 누르면 그 날짜·시간으로 일정 추가 패널');
  const pm = await pc.evaluate(([ids, d]) => ids.find(id => !D.training.some(r => r.clientId === id && r.date === d)) || ids[0], [m, dPast]);   // 그 날 수업일지 없는 회원
  await pc.selectOption('#sfMember', pm); await wait(1200);
  pc._reqs = []; pc._dlg = []; pc._ans = [false]; await pc.click('.go[data-act=schedSave]'); await wait(500);
  ok(/지난 시간대 일정이에요/.test(pc._dlg.join()) && !pc._reqs.some(r => r.act === 'add' && !r.dry), '저장 때 지난 시간대 확인 → 취소하면 등록 안 함');
  pc._ans = [true]; await pc.click('.go[data-act=schedSave]'); await wait(1500);
  const pb = await pc.evaluate(([d, c]) => sAll().find(b => b.date === d && b.clientId === c && b.time === '09:00'), [dPast, pm]);
  ok(pb && pb.log[0].past === true && pb.log[0].by === 'admin' && !!pb.log[0].at, '확인하면 등록 · 이력에 지난 시간 표시·처리자·시각 (' + (pb && JSON.stringify(pb.log[0])) + ')');
  await go(dPast, 'mine'); await scrollTo(9 * 60); await wait(300);
  pc._reqs = []; pc._ans = [true]; pv = await drag(pb._id, `.slane[data-d="${dPast}"]`, 11 * 60);
  ok(pv && /warn/.test(pv.cls) && /지난 시간대/.test(pv.txt) && pc._reqs.some(r => r.act === 'edit' && r.time === '11:00'), '드래그도 같은 규칙: 지난 시간대 = 주황 안내 + 확인 후 이동 (' + JSON.stringify(pv) + ' ' + JSON.stringify(pc._reqs.filter(r => r.op === 'tsched')) + ')');
  ok((await keep()) === before, '지난 시간 등록·이동 뒤에도 수강권·수업일지 그대로');
  // ── 10. 강사 계정: 남의 일정은 드래그 안 됨
  const co = await login('step1PW1'); await co.click('#tabs [data-v=sched]'); await wait(300);
  await co.evaluate(d => { schedMode = 'all'; schedSpan = 'day'; sGo(d); renderAll(); }, dTue); await wait(200);
  const mv = await co.evaluate(() => [...document.querySelectorAll('.sc')].map(c => ({ c: c.closest('.slane').dataset.c, mv: c.classList.contains('mv') })));
  ok(mv.some(x => x.c === 'step1' && x.mv) && mv.filter(x => x.c !== 'step1').every(x => !x.mv), '강사: 내 칸 일정만 드래그 (' + mv.filter(x => x.mv).length + '개)');
  // ── 11. 패드(터치): 길게 누르기 → 드래그, 짧게 끌면 스크롤
  const tb = await login('adminPW1', { viewport: { width: 1180, height: 820 }, hasTouch: true });
  await tb.click('#tabs [data-v=sched]'); await wait(300);
  await tb.evaluate(d => { schedMode = 'mine'; schedSpan = 'week'; sGo(d); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); g.scrollTop = (9 * 60 - +g.dataset.s) * 64 / 60 - 40; }, dTue); await wait(200);
  const cdp = await tb.context().newCDPSession(tb);
  const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const ab = await tb.locator(`.sc[data-id="${A}"]`).boundingBox(), sx = ab.x + ab.width / 2, sy = ab.y + 10;
  const tg = await tb.evaluate(([d]) => { const g = document.getElementById('sgrid'), L = document.querySelector(`.slane[data-d="${d}"]`), r = L.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + (11 * 60 - +g.dataset.s) * 64 / 60 + 10 }; }, [dTue]);
  tb._reqs = [];
  await T('touchStart', sx, sy); await wait(120); await T('touchMove', sx, sy + 40); await T('touchEnd'); await wait(300);
  ok(!tb._reqs.some(r => r.act === 'edit') && !(await tb.evaluate(() => document.documentElement.classList.contains('sdragging'))), '터치로 바로 끌면 드래그 안 됨 (평소 스크롤, ' + Math.round(sy - (await tb.locator(`.sc[data-id="${A}"]`).boundingBox()).y - 10) + 'px 스크롤)');
  const ab2 = await tb.locator(`.sc[data-id="${A}"]`).boundingBox(), sx2 = ab2.x + ab2.width / 2, sy2 = ab2.y + 10;   // 앞 터치로 스크롤됐을 수 있어요
  const tg2 = await tb.evaluate(([d]) => { const g = document.getElementById('sgrid'), L = document.querySelector(`.slane[data-d="${d}"]`), r = L.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + (11 * 60 - +g.dataset.s) * 64 / 60 + 10 }; }, [dTue]);
  await T('touchStart', sx2, sy2); await wait(560);
  const hold = await tb.evaluate(() => ({ on: document.documentElement.classList.contains('sdragging'), fly: !!document.querySelector('.sdrag-fly'), ta: getComputedStyle(document.getElementById('sgrid')).touchAction }));
  for (let k = 1; k <= 6; k++) await T('touchMove', sx2 + (tg2.x - sx2) * k / 6, sy2 + (tg2.y - sy2) * k / 6);
  await wait(80); await shot(tb, '6-패드-길게누르기-드래그');
  await T('touchEnd'); await wait(1000);
  const ta0 = await tb.evaluate(() => getComputedStyle(document.getElementById('sgrid')).touchAction);
  ok(hold.on && hold.fly && hold.ta === 'none' && ta0 !== 'none', `길게 누르기(450ms) → 드래그 모드, 그때만 touch-action:none (드래그 중 ${hold.ta} / 끝나면 ${ta0})`);
  ok(tb._reqs.some(r => r.act === 'edit' && r.time === '11:00'), '터치 드래그로 11:00 이동');
  console.log('\n' + pass + ' OK / ' + fail + ' FAIL' + (errs.length ? '\n화면 오류: ' + errs.join(' | ') : ''));
  if (errs.length) process.exitCode = 1;
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
var after_ok;
