// 강사 순서 (12-22 진우님): 스케줄 강사 순서 = 강사 설정 순서(대표 먼저, 강사 번호순), 강사 설정에서 손잡이를 끌어 놓으면 바로 저장 → PC·모바일 스케줄도 같은 순서
//  실행: PLATFORM=1 PROJ=demo-so<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/staff-order.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:' + (process.env.PORT || 8090);
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AD = 'adminPW1', A = 'step1PW1', BB = 'staff2PW1', SHOT = process.env.SHOT;
const listed = async () => { const t = await api(AD, { op: 'tall', full: true }); return { staff: t.staff.filter(s => s.code === 'admin' || s.active !== false).map(s => s.code), all: t.staff.map(s => s.code), colors: Object.fromEntries(t.staff.map(s => [s.code, s.color || ''])), slots: t.all.slots.map(s => s.code) }; };
const setOrder = async () => { const r = await api(AD, { op: 'tslots' }); return { codes: r.slots.map(x => x.code), labels: r.slots.map(x => x.label), names: r.slots.map(x => x.name) }; };
const sameMap = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);
const sameOrder = (a, b) => { const f = a.filter(x => b.includes(x)), g = b.filter(x => a.includes(x)); return f.join() === g.join(); };

(async () => {
  for (let i = 0; i < 40; i++) { if (JSON.parse(await (await fetch(B + '/seed')).text())) break; await sleep(500); }
  /* ── 1. 서버: 처음 순서 = 강사 설정 순서 ── */
  const s0 = await setOrder(), l0 = await listed();
  ok(s0.codes[0] === 'admin' && s0.labels.slice(1).every((x, i) => x === '강사 ' + (i + 1)), '강사 설정: 대표 먼저, 강사 1·2·3… (' + s0.labels.join(', ') + ')');
  ok(l0.staff[0] === 'admin' && sameOrder(s0.codes, l0.staff), '스케줄 강사 순서 = 강사 설정 순서 (' + l0.staff.join(',') + ')');
  ok(sameOrder(s0.codes, l0.slots), 'PC 담당 코치 목록도 같은 순서');
  const teach = s0.codes.filter(c => c !== 'admin');
  // 2. 권한·잘못된 요청
  ok((await api(A, { op: 'tslotOrder', codes: teach.slice().reverse() })).error === 'FORBIDDEN', '강사가 순서 바꾸기 → 거절');
  ok((await api(AD, { op: 'tslotOrder', codes: teach.slice(1) })).error === 'CHANGED', '빠진 강사가 있으면 → CHANGED (저장 안 함)');
  ok((await api(AD, { op: 'tslotOrder', codes: teach.concat(['zzz']) })).error === 'CHANGED', '없는 강사가 섞이면 → CHANGED');
  ok((await setOrder()).codes.join() === s0.codes.join(), '거절된 요청 뒤 순서 그대로');
  // 3. 서버로 순서 바꾸기
  const rev = teach.slice().reverse(), r1 = await api(AD, { op: 'tslotOrder', codes: rev });
  ok(r1.ok && r1.slots.map(x => x.code).join() === ['admin'].concat(rev).join(), '대표가 순서 바꾸기 → 응답 = 새 순서');
  const s1 = await setOrder(), l1 = await listed();
  ok(s1.codes.slice(1).join() === rev.join() && s1.labels.slice(1).every((x, i) => x === '강사 ' + (i + 1)), '강사 번호가 새 순서대로 1·2·3… (' + s1.names.join(', ') + ')');
  ok(sameOrder(s1.codes, l1.staff) && l1.staff[0] === 'admin', '스케줄 강사 순서도 바로 같은 순서 (' + l1.staff.join(',') + ')');
  ok(sameMap(l1.colors, l0.colors), '저장된 강사 색 그대로');
  for (const [p, slot] of [[AD, 'admin'], [A, 'step1'], [BB, 'staff2']]) { const t = await api(p, { op: 'tall', full: true }); ok(t.ok && t.me.slot === slot && sameOrder(s1.codes, t.staff.map(s => s.code)), `순서 바꾼 뒤 ${slot} 로그인·같은 순서`); }
  const tA = await api(A, { op: 'tall', full: true });
  ok(tA.all.data.clients.every(c => c.owner === 'step1'), '담당 회원·권한 그대로 (강사 A 는 본인 회원만)');
  // 처음 순서로 돌려 두기
  await api(AD, { op: 'tslotOrder', codes: teach });

  /* ── 4. PC: 강사 설정에서 손잡이 끌기 → 스케줄 같은 순서 ── */
  const br = await chromium.launch(), errs = [];
  const pc = await (await br.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', AD); await pc.click('[data-act=login]'); await pc.waitForSelector('[data-act=nav][data-v=set]', { timeout: 20000 });
  const colors0 = await pc.evaluate(() => Object.fromEntries(PX.staff.map(s => [s.code, sColor(s.code)])));
  await pc.click('[data-act=nav][data-v=set]'); await pc.waitForSelector('table.slotTbl tbody.tordR .tordH', { timeout: 20000 });
  const pcRows = async () => pc.$$eval('table.slotTbl tbody.tordR', a => a.map(x => x.dataset.id));
  const before = await pcRows();
  ok(before.join() === teach.join() && await pc.locator('table.slotTbl tbody:first-of-type .tordH').count() === 0, 'PC 강사 설정: 강사마다 손잡이, 대표는 손잡이 없이 맨 위');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-강사설정.png' });
  // 마지막 강사를 맨 위(대표 바로 아래)로 끌기
  const last = before[before.length - 1];
  const hb = await pc.locator(`tbody.tordR[data-id="${last}"] .tordH`).boundingBox(), top = await pc.locator(`tbody.tordR[data-id="${before[0]}"]`).boundingBox();
  await pc.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await pc.mouse.down();
  for (let y = hb.y; y > top.y - 4; y -= 12) { await pc.mouse.move(hb.x + hb.width / 2, y); await sleep(15); }
  await pc.mouse.move(hb.x + hb.width / 2, top.y + 2); await pc.mouse.up();
  const want = [last].concat(before.slice(0, -1));
  for (let i = 0; i < 40; i++) { if ((await setOrder()).codes.slice(1).join() === want.join()) break; await sleep(250); }
  ok((await setOrder()).codes.slice(1).join() === want.join(), 'PC 끌어 놓기 → 바로 저장 (버튼 없음)');
  await sleep(1500);
  ok((await pcRows()).join() === want.join(), 'PC 표도 새 순서');
  const labs = await pc.$$eval('table.slotTbl tbody.tordR td.slotLab', a => a.map(x => x.textContent.trim()));
  ok(labs.every((x, i) => x === '강사 ' + (i + 1)), 'PC 강사 번호 다시 매김 (' + labs.join(', ') + ')');
  ok(await pc.locator('table.slotTbl #slPass').count() === 0, '손잡이를 끌어도 줄이 펼쳐지지 않음');
  const colors1 = await pc.evaluate(() => Object.fromEntries(PX.staff.map(s => [s.code, sColor(s.code)])));
  ok(sameMap(colors1, colors0), 'PC 순서를 바꿔도 강사 색 그대로');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-순서변경-뒤.png' });
  await pc.click('[data-act=nav][data-v=sched]'); await sleep(800); await pc.click('[data-act=schedMode][data-v=all]'); await sleep(1200);
  const chips = await pc.$$eval('[data-act=schedPick][data-id]', a => a.map(x => x.dataset.id));
  const sw = ['admin'].concat(want);
  ok(chips.length > 1 && sameOrder(sw, chips), 'PC 스케줄 전체: 강사 칩 순서 = 강사 설정 순서 (' + chips.join(',') + ')');
  ok(sameOrder(sw, await pc.evaluate(() => sCoaches())), 'PC 스케줄 전체: 강사별 줄 순서도 같음');
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-PC-스케줄-전체.png' });
  // 키보드: 손잡이에서 ↓
  await pc.click('[data-act=nav][data-v=set]'); await pc.waitForSelector('table.slotTbl tbody.tordR .tordH');
  await pc.locator(`tbody.tordR[data-id="${want[0]}"] .tordH`).focus(); await pc.keyboard.press('ArrowDown');
  const want2 = [want[1], want[0]].concat(want.slice(2));
  for (let i = 0; i < 40; i++) { if ((await setOrder()).codes.slice(1).join() === want2.join()) break; await sleep(250); }
  ok((await setOrder()).codes.slice(1).join() === want2.join(), 'PC 키보드(손잡이에서 ↓)로도 순서 바꿈');

  /* ── 5. 모바일: 강사 설정 손잡이 끌기 → 모바일 스케줄 같은 순서 ── */
  const m = await (await br.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage(); m.on('pageerror', e => errs.push('m: ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', AD); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.codes && TEAM.codes.length, null, { timeout: 20000 }); await sleep(800);
  ok(sameOrder(['admin'].concat(want2), await m.evaluate(() => TEAM.codes)), '모바일 강사 순서 = 강사 설정 순서 (' + (await m.evaluate(() => TEAM.codes)).join(',') + ')');
  const mcol0 = await m.evaluate(() => Object.fromEntries(TEAM.codes.map((c, k) => [c, paint[k]])));
  await m.evaluate(() => settings()); await m.waitForSelector('tr.slotR .slotH', { timeout: 15000 });
  const mRows = async () => m.$$eval('tr.slotR', a => a.map(x => x.dataset.code));
  ok((await mRows()).join() === want2.join(), '모바일 강사 설정: 같은 순서·손잡이');
  if (SHOT) await m.screenshot({ path: SHOT + '/4-모바일-강사설정.png' });
  const mb = await m.locator(`tr.slotR[data-code="${want2[0]}"] .slotH`).boundingBox(), mlast = await m.locator(`tr.slotR[data-code="${want2[want2.length - 1]}"]`).boundingBox();
  await m.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2); await m.mouse.down();
  for (let y = mb.y; y < mlast.y + mlast.height - 2; y += 10) { await m.mouse.move(mb.x + mb.width / 2, y); await sleep(15); }
  await m.mouse.up();
  const want3 = want2.slice(1).concat([want2[0]]);
  for (let i = 0; i < 40; i++) { if ((await setOrder()).codes.slice(1).join() === want3.join()) break; await sleep(250); }
  ok((await setOrder()).codes.slice(1).join() === want3.join(), '모바일 끌어 놓기 → 바로 저장');
  await sleep(1500);
  ok(sameOrder(['admin'].concat(want3), await m.evaluate(() => TEAM.codes)), '모바일 스케줄 강사 순서도 새 순서');
  const mcol1 = await m.evaluate(() => Object.fromEntries(TEAM.codes.map((c, k) => [c, paint[k]])));
  ok(Object.keys(mcol0).every(c => mcol0[c] === mcol1[c]), '모바일 순서를 바꿔도 강사 색 그대로');
  ok(await m.locator('h1, .sheet h2').filter({ hasText: /^.*강사 \d+ · / }).count() === 0, '손잡이를 끌어도 강사 상세가 열리지 않음');
  if (SHOT) await m.screenshot({ path: SHOT + '/5-모바일-순서변경-뒤.png' });
  // 강사 화면에는 손잡이 없음
  const m2 = await (await br.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage();
  await m2.goto(B + '/m/index.html'); await m2.fill('#teamPw', A); await m2.click('#loginForm .btn'); await m2.waitForFunction(() => window.TEAM && TEAM.codes && TEAM.codes.length, null, { timeout: 20000 });
  ok(sameOrder(['admin'].concat(want3), await m2.evaluate(() => TEAM.codes)), '강사 A 모바일 스케줄도 같은 순서');
  // PC 다시 열면 같은 순서
  await pc.reload(); await pc.waitForSelector('[data-act=nav][data-v=sched]', { timeout: 20000 }); await sleep(800);
  ok(sameOrder(['admin'].concat(want3), await pc.evaluate(() => sStaff().map(s => s.code))), 'PC 새로고침 뒤 스케줄 순서 = 모바일에서 바꾼 순서');
  ok(errs.length === 0, '화면 오류 없음' + (errs.length ? ': ' + errs.slice(0, 3).join(' / ') : ''));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
