// [12-22] 반복 일정 표시(↻ 반복·규칙)와 '이번 포함 이후 전체' 다시 짜기 — PC·모바일 같은 서버(reseries), 미리 보기, 차감·수업일지 그대로
//  실행: GAS=1 PROJ=demo-rep<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/sched-repeat.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); const dlg = []; pc.on('dialog', d => { dlg.push(d.message()); d.accept(); });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const rpcx = o => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched' }, o)); if (!takeSync()) await teamFull(); renderAll(); return r; }, o);
  const env = await pc.evaluate(() => { const td = todayISO(), mon = addDays(mondayOf(td), 7); return { td, mon, mine: D.clients.filter(c => ownerCode(c) === 'admin' && !c.heldAsLead).map(c => c._id) }; });
  const tue = await pc.evaluate(m => addDays(m, 1), env.mon), thu = await pc.evaluate(m => addDays(m, 3), env.mon);
  const keep = () => pc.evaluate(() => JSON.stringify({ t: D.training, p: PX.passes.map(p => Object.assign({}, p, { usage: undefined })) }));
  const r0 = await rpcx({ act: 'add', clientId: env.mine[0], date: tue, time: '10:00', len: 50, mode: 'weekly', until: await pc.evaluate(m => addDays(m, 24), env.mon), days: [1, 3], skipConflicts: 1 });
  ok(r0.ok && r0.ids.length >= 6, '반복 일정 등록 (' + r0.ids.length + '회)');
  const one = await rpcx({ act: 'add', clientId: env.mine[1], date: tue, time: '13:00', len: 50 });
  const before = await keep();
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  await pc.evaluate(d => { schedMode = 'mine'; schedMSpan = 'week'; sGo(d); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); g.scrollTop = Math.max(0, (9 * 60 - +g.dataset.s) * 64 / 60 - 40); }, tue); await wait(200);
  const card = await pc.evaluate(([a, b]) => { const c = document.querySelector(`.sc[data-id="${a}"]`), s = document.querySelector(`.sc[data-id="${b}"]`); return { rep: c && c.querySelector('.srp') && c.querySelector('.srp').innerText, tip: c && c.title, single: s && !!s.querySelector('.srp') }; }, [r0.ids[0], one.ids[0]]);
  ok(card.rep && /↻/.test(card.rep) && /반복/.test(card.rep) && card.single === false, '반복 카드 = ↻ 반복 표시, 단건은 표시 없음 (' + card.rep + ')');
  ok(/매주 화·목 10:00/.test(card.tip), '툴팁에 반복 규칙 (' + card.tip + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/r1-반복-카드.png' });
  // 상세(사유·이력)·수정 패널에 규칙
  await pc.click(`.sc[data-id="${r0.ids[0]}"]`); await wait(300);
  const rule = await pc.evaluate(() => (document.querySelector('.srule') || {}).innerText || '');
  ok(/매주 화·목 10:00 · \d+회 중 1회차/.test(rule), '수정 패널에 반복 규칙 (' + rule + ')');
  ok(!(await pc.locator('.srs').count()), "'이번만'이면 날짜·시간만 (반복 다시 짜기 칸 없음)");
  await pc.selectOption('#sfScope', 'future'); await wait(300);
  ok(await pc.locator('.srs').count() === 1 && await pc.evaluate(() => [...document.querySelectorAll('.sfRDay:checked')].map(x => +x.value).join()) === '1,3', "'이번 포함 이후 전체' = 반복 요일(화·목 선택됨)·끝 기준 칸");
  const ends = await pc.evaluate(() => [...document.querySelectorAll('#sfREnd option')].map(o => o.textContent).join(','));
  ok(ends === '회차 수,종료일,수강권 잔여 횟수', '끝 기준 = 회차 수·종료일·수강권 잔여 (' + ends + ')');
  // 월·수 15:00 60분으로, 회차 그대로
  await pc.click('.srs .sday:has(input[value="1"])'); await pc.click('.srs .sday:has(input[value="3"])'); await pc.click('.srs .sday:has(input[value="0"])'); await pc.click('.srs .sday:has(input[value="2"])');
  await pc.fill('#sfTime', '15:00'); await pc.fill('#sfLen', '60'); await pc.evaluate(() => document.getElementById('sfLen').dispatchEvent(new Event('change', { bubbles: true })));
  await pc.click('[data-act=schedRsPrev]'); await wait(800);
  const pv = await pc.evaluate(() => (document.querySelector('.srsprev') || {}).innerText || '');
  ok(new RegExp(r0.ids.length + '회\\s*적용').test(pv) && /옮김/.test(pv) && /휴무·겹침 없음|건너뛸 날짜/.test(pv) && /완료·정산 반영/.test(pv), '미리 보기 = 적용 회차·충돌·완료 제외 안내 (' + pv.replace(/\s+/g, ' ') + ')');
  if (SHOT) { await pc.locator('.srs').scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/r2-이후전체-미리보기.png' }); }
  dlg.length = 0;
  await pc.click('.spanel .go[data-act=schedSave], .spanel [data-act=schedSave]'); await wait(1500);
  ok(dlg.some(m => /회로 바꿀까요/.test(m) && /수업일지 기준/.test(m)), '저장 전 확인 (' + (dlg[0] || '').split('\n')[0] + ')');
  const rows = await pc.evaluate(ids => ids.map(id => sAll().find(b => b._id === id)).filter(Boolean).map(b => ({ d: b.date, w: (new Date(b.date + 'T00:00:00').getDay() + 6) % 7, t: b.time, l: +b.len, s: b.series, lg: b.log.length })), r0.ids);
  ok(rows.length === r0.ids.length && rows.every(x => (x.w === 0 || x.w === 2) && x.t === '15:00' && x.l === 60 && x.s === rows[0].s && x.lg === 2), '저장 → 같은 예약이 월·수 15:00 60분으로 (반복 묶음·이력 이어짐)');
  ok((await keep()) === before, '수강권·수업일지 그대로');
  const tip2 = await pc.evaluate(id => sRule(sAll().find(b => b._id === id), true), r0.ids[0]);
  ok(tip2 === '매주 월·수 15:00', 'PC 반복 규칙도 바뀜 (' + tip2 + ')');
  // 모바일: 같은 데이터
  const m = await (await br.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true })).newPage();
  m.on('pageerror', e => errs.push('m ' + e.message)); const mdlg = []; m.on('dialog', d => { mdlg.push(d.message()); d.accept(); });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(500);
  const ms = await m.evaluate(id => { const b = slots.find(x => x._id === id); return b && { rule: TEAM.svRule(b), d: b.d, id: b.id }; }, r0.ids[0]);
  ok(ms && /^매주 월·수 15:00 · \d+회 중 1회차/.test(ms.rule), '모바일 반복 규칙 = PC 와 같음 (' + (ms && ms.rule) + ')');
  await m.evaluate(d => { go(4); chosen = d; draw(); }, ms.d); await wait(300);
  const msub = await m.evaluate(_id => { const b = slots.find(x => x._id === _id), e = b && document.querySelector(`.svc[data-sv="${b.id}"]`); return e ? e.innerText.replace(/\s+/g, ' ') : document.querySelector('.svList, main') && (document.querySelector('.svc') || {}).outerHTML; }, r0.ids[0]);
  ok(msub && /↻ 반복/.test(msub), '모바일 카드 ↻ 반복 (' + msub + ')');
  ms.id = await m.evaluate(_id => slots.find(x => x._id === _id).id, r0.ids[0]);
  await m.evaluate(id => TEAM.svOpen(id), ms.id); await wait(300);
  ok(/↻ 매주 월·수 15:00/.test(await m.evaluate(() => (document.querySelector('.svDet .svRep') || {}).innerText || '')), '모바일 상세에 반복 규칙');
  if (SHOT) await m.screenshot({ path: SHOT + '/r3-모바일-상세.png' });
  await m.evaluate(id => booking(id), ms.id); await wait(300);
  ok(await m.evaluate(() => !!document.querySelector('.svRuleP') && document.querySelector('[data-rs]').hidden), "모바일 수정: 규칙 표시, '이번만'이면 반복 칸 숨김");
  await m.selectOption('select[name=scope]', 'future'); await wait(200);
  ok(await m.evaluate(() => !document.querySelector('[data-rs]').hidden && [...document.querySelectorAll('[name=rday]:checked')].map(x => x.value).join() === '0,2'), "모바일 '이번 포함 이후 전체' = 반복 요일(월·수)·끝 기준");
  // 금요일만, 3회로
  await m.evaluate(() => { document.querySelectorAll('[name=rday]').forEach(x => { x.checked = x.value === '4'; }); const f = document.querySelector('[data-rs]').closest('form'); f.elements.rcount.value = '3'; f.elements.time.value = '09:00'; f.elements.rday[4].dispatchEvent(new Event('change', { bubbles: true })); });
  await m.click('.svRsBtn'); await wait(800);
  const mpv = await m.evaluate(() => document.querySelector('[data-rp]').innerText.replace(/\s+/g, ' '));
  ok(/3회 적용/.test(mpv) && /남는 회차 정리 \d+/.test(mpv), '모바일 미리 보기 (' + mpv + ')');
  if (SHOT) { await m.locator('[data-rs]').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/r4-모바일-이후전체.png' }); }
  await m.evaluate(() => document.querySelector('[data-rs]').closest('form').requestSubmit()); await wait(2000);
  ok(mdlg.some(x => /3회로 바꿀까요/.test(x)), '모바일 저장 전 확인');
  const after = await m.evaluate(ser => slots.filter(x => x.series === ser).map(x => (new Date(x.d + 'T00:00:00').getDay() + 6) % 7 + '@' + x.time), rows[0].s);
  ok(after.length === 3 && after.every(x => x === '4@09:00'), '모바일 저장 → 금 09:00 3회 (' + after + ')');
  await pc.evaluate(async () => { await teamFull(); renderAll(); }); await wait(300);
  const pcAfter = await pc.evaluate(ser => sAll().filter(x => x.series === ser).length, rows[0].s);
  ok(pcAfter === 3 && (await keep()) === before, 'PC 도 같은 데이터 (3회) · 수강권·수업일지 그대로');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  console.log(pass + ' OK / ' + fail + ' FAIL'); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
