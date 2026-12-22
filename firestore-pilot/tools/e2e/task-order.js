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
  await pc.evaluate(id => openClient(id, 'task'), cid); await pc.waitForSelector('.tordH');
  const panel = pc.locator('.panel:has(h3:text-is("등록된 과제"))'), po = () => pc.locator('.tordR').evaluateAll(x => x.map(r => r.dataset.id).join());
  await panel.scrollIntoViewIfNeeded(); if (SHOT) await panel.screenshot({ path: SHOT + '/pc-1-목록.png' });
  ok(!/순서 (편집|저장)|↑|↓/.test(await panel.innerText()) && await pc.locator('.tordH').count() === 3, 'PC 순서용 버튼 없음, 줄마다 손잡이만');
  await drag(pc, '.tordH', '.tordR', 0, 2);
  await pc.evaluate(() => softRender()); ok(await pc.locator('.tordR.drag').count() === 1, 'PC 끄는 중 자동 갱신이 와도 끊기지 않음');
  await pc.evaluate(() => renderAll()); const a2 = await pc.locator('.tordR').nth(2).boundingBox(); await pc.mouse.move(a2.x + 12, a2.y + a2.height / 2 + 8, { steps: 3 });
  ok(await po() === 'to2,to3,to1' && await pc.locator('.tordR.drag').count() === 1, 'PC 끄는 중 화면이 다시 그려져도 이어짐');
  if (SHOT) await panel.screenshot({ path: SHOT + '/pc-2-끄는중.png' });
  await pc.mouse.up(); const s1 = await want('to2,to3,to1', 'PC 끌어 놓으면 바로 저장');
  ok(s1.every(t => t.name && t.how && t.end && t.clientId === cid), '과제 내용·기간은 그대로');
  ok(/1\. 네발 자세 플랭크[\s\S]*2\. 사이드[\s\S]*3\. 글루트/.test(await panel.innerText()), 'PC 목록 번호·순서 바뀜');
  await fetch(B + '/log'); await pc.locator('.tordH').first().click(); await sleep(400);
  ok(!JSON.parse(await (await fetch(B + '/log')).text()).some(x => x.op === 'batch'), 'PC 손잡이를 누르기만 하면 저장 없음');
  await pc.locator('.tordH').first().focus(); await pc.keyboard.press('ArrowDown'); await want('to3,to2,to1', 'PC 키보드 ↓'); await pc.keyboard.press('ArrowUp'); await want('to2,to3,to1', 'PC 키보드 ↑ (손잡이 선택 유지)');

  // 회원앱이 받는 값
  const mapi = async b => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'member' }, b)) })).text());
  const lg = await mapi({ op: 'login', memberNo: seed.logins[0].memberNo, pw: seed.logins[0].pw }), v = await mapi({ op: 'view', token: lg.session });
  ok(v && v.ok && v.tasks.slice().sort((a, b) => a.order - b.order).map(t => t.id).join() === 'to2,to3,to1', '회원앱 응답(view)도 같은 순서');

  // 모바일 (폰 360·터치)
  const ctx = await br.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const m = await ctx.newPage(); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  await m.evaluate(id => { const i = people.findIndex(p => p && p._id === id); return (window.BOG_LITE ? BOG_LITE.want(i) : Promise.resolve()).then(() => { init(i); push('member', i); t = 4; draw(); }); }, cid);
  await m.waitForSelector('.ordH');
  const mo = () => m.locator('.ordR').evaluateAll(x => x.map(r => r.dataset.id).join());
  ok(await mo() === 'to2,to3,to1' && !/순서 (편집|저장)/.test(await m.locator('main').innerText()), '모바일: PC 에서 저장한 순서, 순서용 버튼 없음');
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '모바일 360 가로 넘침 없음');
  const hb = await m.locator('.ordH').first().boundingBox(); ok(hb.width >= 40 && hb.height >= 44, '모바일 손잡이 터치 크기 ' + Math.round(hb.width) + '×' + Math.round(hb.height));
  await m.evaluate(() => scrollTo(0, document.querySelector('.ordR').getBoundingClientRect().top + scrollY - 130)); await sleep(200); await shot(m, 'm-1-목록');
  const cdp = await ctx.newCDPSession(m), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x, y0, y1, hold) => { await touch('touchStart', x, y0); for (let i = 1; i <= 10; i++) { await touch('touchMove', x, y0 + (y1 - y0) * i / 10); await sleep(16); } if (hold) await hold(); await touch('touchEnd'); await sleep(300); };
  // 손잡이 밖을 밀면 스크롤만
  await fetch(B + '/log'); const y0 = await m.evaluate(() => scrollY), c0 = await m.locator('.ordR').nth(1).boundingBox();
  await swipe(c0.x + 150, c0.y + 60, c0.y - 90); const y1 = await m.evaluate(() => scrollY);
  ok(Math.abs(y1 - y0) > 40 && await mo() === 'to2,to3,to1' && !JSON.parse(await (await fetch(B + '/log')).text()).some(x => x.op === 'batch'), '모바일 과제 칸을 밀면 스크롤만 되고 순서 그대로 (' + Math.round(y1 - y0) + 'px)');
  // 손잡이를 끌면 순서만 (화면은 그대로)
  await m.evaluate(() => scrollTo(0, document.querySelector('.ordR').getBoundingClientRect().top + scrollY - 130)); await sleep(200);
  const h1 = await m.locator('.ordH').nth(1).boundingBox(), sy = await m.evaluate(() => scrollY);
  await swipe(h1.x + 20, h1.y + 20, 150, async () => { await shot(m, 'm-2-끄는중'); ok(await m.evaluate(() => scrollY) === sy, '모바일 손잡이를 끌 때 화면은 안 밀림'); });
  ok(await mo() === 'to3,to2,to1', '모바일 끌어 놓으면 바로 새 순서'); await want('to3,to2,to1', '모바일 바로 저장');
  // 화면 아래 끝으로 끌면 자동 스크롤되어 맨 아래까지
  await m.evaluate(() => scrollTo(0, document.querySelector('.ordR').getBoundingClientRect().top + scrollY - 130)); await sleep(200);
  const h2 = await m.locator('.ordH').first().boundingBox();
  await swipe(h2.x + 20, h2.y + 20, 720, () => sleep(1500)); await want('to2,to1,to3', '모바일 화면 끝까지 끌면 자동 스크롤, 맨 아래로');
  // 저장 직후 수정 버튼이 새 순서의 과제를 가리키는지
  await m.locator('.ordR').first().locator('text="수정"').click(); ok(await m.inputValue('form input[name=name]') === '네발 자세 플랭크', '모바일 수정 버튼 = 새 순서의 과제'); ok(await m.locator('.ordH').count() === 0, '모바일 수정 중엔 손잡이 숨김');
  ok(await m.evaluate(() => TEAM.busy === 0), '모바일 대기 상태 없음');
  await want('to2,to1,to3', '마지막 순서'); await coach({ op: 'batch', ops: [{ op: 'patch', col: 'tasks', id: 'to1', data: { order: 1 } }, { op: 'patch', col: 'tasks', id: 'to3', data: { order: 2 } }, { op: 'patch', col: 'tasks', id: 'to2', data: { order: 3 } }] });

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
