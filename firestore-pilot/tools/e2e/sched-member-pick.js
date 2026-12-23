// [12-23] 일정 추가 회원 고르기: 이름·초성을 쓰는 동안 옆 칸에 맞는 회원이 바로 골라짐 (PC·모바일), 미리 보기도 그 회원으로
//  실행: GAS=1 PROJ=demo-mp<새 이름> 로 tools/e2e 서버 → SHOT=폴더 node tools/e2e/sched-member-pick.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message));
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const C = await pc.evaluate(() => D.clients.filter(c => !c.heldAsLead).map(c => ({ id: c._id, name: c.name })));
  const tgt = C.find(c => /07/.test(c.name)) || C[3];
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  await pc.click('[data-act=schedNew]'); await pc.waitForSelector('#sfSum');
  const sel = () => pc.evaluate(() => ({ v: $('sfMember').value, t: $('sfMember').selectedOptions[0].textContent, cid: SF.cid }));
  await pc.locator('#sfQ').pressSequentially(tgt.name, { delay: 40 }); await wait(700);
  let S = await sel();
  ok(S.v === tgt.id && S.cid === tgt.id, 'PC 이름 쓰면 옆 칸에 바로 그 회원 (' + S.t + ')');
  await pc.waitForFunction(() => SF && !SF.loading, null, { timeout: 8000 }).catch(() => null);
  ok(/잔여/.test(await pc.locator('.sfx .pl').innerText().catch(() => '')), 'PC 회원 잔여·미리 보기도 바로');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-이름.png' });
  await pc.fill('#sfQ', ''); await pc.locator('#sfQ').pressSequentially('ㄱㅅ', { delay: 40 }); await wait(700);
  S = await sel();
  const cho = await pc.evaluate(() => [...$('sfMember').options].filter(o => o.value).length);
  ok(S.v && /가상/.test(S.t) && cho > 1, '초성 ㄱㅅ → 맞는 회원 ' + cho + '명, 첫 회원 바로 골라짐 (' + S.t + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-초성.png' });
  await pc.fill('#sfQ', ''); await pc.dispatchEvent('#sfQ', 'input'); await wait(500);
  ok((await sel()).v === S.v, '검색칸을 지워도 고른 회원 그대로');
  // 모바일
  const mctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 3 : 1, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => go(4)); await wait(300);
  await m.click('button.svAdd'); await m.waitForSelector('#nbF');
  const msel = () => m.evaluate(() => { const s = document.querySelector('#nbF select[name=member]'); return { v: s.value, t: (s.selectedOptions[0] || {}).textContent || '' }; });
  await m.locator('#nbF input[name=q]').pressSequentially(tgt.name, { delay: 40 }); await wait(800);
  let M = await msel();
  ok(M.t.startsWith(tgt.name), '모바일 이름 쓰면 옆 칸에 바로 그 회원 (' + M.t + ')');
  await m.waitForFunction(() => TEAM.nb && !TEAM.nb.loading, null, { timeout: 8000 }).catch(() => null);
  ok(/잔여/.test(await m.locator('#nbF [data-pl]').innerText().catch(() => '')), '모바일 잔여도 바로');
  if (SHOT) { await m.locator('#nbF [data-m]').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/3-모바일-이름.png' }); }
  await m.fill('#nbF input[name=q]', ''); await m.locator('#nbF input[name=q]').pressSequentially('ㄱㅅ', { delay: 40 }); await wait(800);
  M = await msel();
  ok(M.v !== '' && /가상/.test(M.t), '모바일 초성 ㄱㅅ → 첫 회원 바로 (' + M.t + ')');
  if (SHOT) await m.screenshot({ path: SHOT + '/4-모바일-초성.png' });
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
