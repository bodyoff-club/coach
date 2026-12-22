// 등록된 과제 순서 편집 (12-22 진우님): PC·모바일에서 순서 바꾸기 → 저장 → PC·모바일·회원앱 같은 순서
//  실행: PROJ=demo-to<새 이름> node tools/e2e/server.js hosting/out/team  →  (SHOT=폴더) node tools/e2e/task-order.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async req => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(req) })).text());
const coach = req => api(Object.assign({ as: 'coach', pass: 'adminPW1' }, req));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await sleep(500); }
  const D0 = (await coach({ op: 'all' })).data, cid = seed.logins[0].clientId, td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const plus = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
  const T = [['글루트 브릿지', 2, '10회 (2초 멈춤)'], ['네발 자세 플랭크', 2, '30~40초 버티기'], ['사이드 라잉 힙 어브덕션', 3, '좌우 각 10회']];
  await coach({ op: 'batch', ops: D0.tasks.filter(t => t.clientId === cid).map(t => ({ op: 'del', col: 'tasks', id: t._id })).concat(T.map(([name, sets, dose], i) => ({ op: 'put', col: 'tasks', id: 'to' + (i + 1), data: { clientId: cid, name, sets, dose, how: '누워서 무릎을 세워요 / 엉덩이를 들어요', days: [0, 1, 2, 3, 4, 5, 6], start: plus(-30), end: plus(6), order: i + 1 } }))) });
  const server = async () => (await coach({ op: 'all' })).data.tasks.filter(t => t.clientId === cid).sort((a, b) => a.order - b.order);
  const want = async (ids, m) => { let s; for (let i = 0; i < 20; i++) { s = await server(); if (s.map(t => t._id).join() === ids) break; await sleep(300); } ok(s.map(t => t._id).join() === ids && s.every((t, i) => t.order === i + 1), m + ' → 서버 ' + s.map(t => t._id + ':' + t.order).join(' ')); return s; };
  const br = await chromium.launch(), errs = [];
  const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const drag = async (p, h, r, from, to) => {   // from 번째 손잡이를 to 번째 줄 너머로
    const a = await p.locator(h).nth(from).boundingBox(), b = await p.locator(r).nth(to).boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(a.x + a.width / 2, b.y + b.height / 2 + (to > from ? 6 : -6), { steps: 8 });
  };

  // PC
  const pc = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 }); pc.on('pageerror', e => errs.push(e.message));
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]'); await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.evaluate(id => openClient(id, 'task'), cid); await pc.waitForSelector('[data-act=tOrdOn]');
  const panel = pc.locator('.panel:has(h3:text-is("등록된 과제"))');
  await panel.scrollIntoViewIfNeeded(); if (SHOT) await panel.screenshot({ path: SHOT + '/pc-1-버튼.png' });
  await pc.click('[data-act=tOrdOn]');
  ok(await panel.locator('[data-act=taskEdit],[data-act=taskDelAsk]').count() === 0 && await pc.locator('.tordR').count() === 3, 'PC 편집 중: 3줄, 수정·삭제 버튼 숨김');
  ok(await pc.locator('.tordB:disabled').count() === 2, 'PC 맨 위 ↑·맨 아래 ↓ 비활성');
  await fetch(B + '/log');
  await pc.click('.tordB[data-id=to3][data-n="-1"]'); await pc.keyboard.press('Enter');
  ok((await pc.locator('.tordR').evaluateAll(x => x.map(r => r.dataset.id).join())) === 'to3,to1,to2', 'PC 화살표 두 번(이어 누르기) → 맨 위');
  ok(!JSON.parse(await (await fetch(B + '/log')).text()).some(x => x.op === 'batch'), 'PC 저장 전 서버 저장 없음');
  await pc.click('[data-act=tOrdNo]'); await want('to1,to2,to3', 'PC 취소하면 그대로');
  await pc.click('[data-act=tOrdOn]'); await drag(pc, '.tordH', '.tordR', 0, 2);
  await pc.evaluate(() => softRender()); ok(await pc.locator('.tordR.drag').count() === 1, 'PC 끄는 중 자동 갱신이 와도 끊기지 않음');
  if (SHOT) await panel.screenshot({ path: SHOT + '/pc-2-편집.png' });
  await pc.mouse.up(); ok((await pc.locator('.tordR').evaluateAll(x => x.map(r => r.dataset.id).join())) === 'to2,to3,to1', 'PC 끌어서 맨 아래로');
  await pc.click('[data-act=tOrdSave]'); const s1 = await want('to2,to3,to1', 'PC 저장');
  ok(s1.every(t => t.name && t.how && t.end && t.clientId === cid), '과제 내용·기간은 그대로');
  ok(/1\. 네발 자세 플랭크[\s\S]*2\. 사이드[\s\S]*3\. 글루트/.test(await panel.innerText()), 'PC 목록 번호·순서 바뀜');
  if (SHOT) await panel.screenshot({ path: SHOT + '/pc-3-저장후.png' });

  // 회원앱이 받는 값
  const mapi = async b => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'member' }, b)) })).text());
  const lg = await mapi({ op: 'login', memberNo: seed.logins[0].memberNo, pw: seed.logins[0].pw }), v = await mapi({ op: 'view', token: lg.session });
  ok(v && v.ok && v.tasks.slice().sort((a, b) => a.order - b.order).map(t => t.id).join() === 'to2,to3,to1', '회원앱 응답(view)도 같은 순서');

  // 모바일 (폰 360·터치)
  const ctx = await br.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const m = await ctx.newPage(); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  await m.evaluate(id => { const i = people.findIndex(p => p && p._id === id); return (window.BOG_LITE ? BOG_LITE.want(i) : Promise.resolve()).then(() => { init(i); push('member', i); t = 4; draw(); }); }, cid);
  await m.waitForFunction(() => document.querySelector('.ordBtns'), null, { timeout: 10000 });
  ok(/네발 자세 플랭크[\s\S]*사이드[\s\S]*글루트/.test(await m.evaluate(() => $('main').innerText.split('등록된 과제')[1])), '모바일: PC 에서 저장한 순서로 보임');
  await m.locator('.ordBtns').scrollIntoViewIfNeeded(); await m.evaluate(() => scrollTo(0, document.querySelector('.ordBtns').getBoundingClientRect().top + scrollY - 90)); await shot(m, 'm-1-버튼');
  await m.click('text="순서 편집"'); ok(await m.locator('.ordR').count() === 3, '모바일 편집 3줄');
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '모바일 360 가로 넘침 없음');
  const cdp = await ctx.newCDPSession(m), h = await m.locator('.ordH').nth(2).boundingBox(), top = await m.locator('.ordR').nth(0).boundingBox();
  const pt = y => [{ x: h.x + h.width / 2, y }], y0 = h.y + h.height / 2, y1 = top.y + 10;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y0) });
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y0 + (y1 - y0) * i / 8) }); await sleep(20); }
  await shot(m, 'm-2-편집'); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const mo = () => m.locator('.ordR').evaluateAll(x => x.map(r => r.dataset.id).join());
  ok(await mo() === 'to1,to2,to3', '모바일 터치로 끌어서 맨 위로 ' + await mo());
  await m.locator('.ordR').nth(1).locator('button').nth(1).click(); ok(await mo() === 'to1,to3,to2', '모바일 화살표 ↓');
  await m.click('text="순서 저장"'); await want('to1,to3,to2', '모바일 저장');
  await m.waitForSelector('text="순서 편집"'); ok(await m.evaluate(() => TEAM.busy === 0), '모바일 저장 뒤 대기 상태 없음');

  // 새 과제는 맨 끝 (중간 과제를 지운 뒤에도)
  await coach({ op: 'batch', ops: [{ op: 'del', col: 'tasks', id: 'to3' }] });
  await pc.evaluate(() => poll()); await pc.waitForFunction(() => !D.tasks.some(t => t._id === 'to3'), null, { timeout: 25000 });
  await pc.fill('[data-d="task.name"]', '새 과제'); await pc.click('[data-act=taskSave]'); await sleep(1200);
  const s2 = await server(); ok(s2[s2.length - 1].name === '새 과제' && s2[s2.length - 1].order === 4, '과제를 지운 뒤 추가해도 새 과제는 맨 끝, 번호 안 겹침 ' + s2.map(t => t.name + ':' + t.order).join(' '));

  // 강사 권한 그대로: 담당이면 저장, 아니면 서버가 막음
  const own = (D0.clients.find(c => c._id === cid) || {}).owner, by = pass => api({ as: 'coach', pass, op: 'batch', ops: [{ op: 'patch', col: 'tasks', id: 'to1', data: { order: 1 } }] });
  const PW = { step1: 'step1PW1', staff2: 'staff2PW1' }, other = own === 'step1' ? 'staff2' : 'step1';
  if (PW[own]) ok((await by(PW[own])).ok, '담당 강사(' + own + ')는 저장됨');
  const b0 = (await server()).map(t => t._id + t.order).join();
  await api({ as: 'coach', pass: PW[other], op: 'batch', ops: [{ op: 'patch', col: 'tasks', id: 'to1', data: { order: 99 } }] });
  ok((await server()).map(t => t._id + t.order).join() === b0, '담당 아닌 강사(' + other + ')가 보내도 순서 안 바뀜');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
