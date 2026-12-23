// [12-23] 일정 추가 회원 이름 칸: 한글 조합 중에 0.25초 자동 선택이 와도 이름 칸이 그대로(포커스·조합 유지) — 'ㄱㅣㅁ'처럼 풀리던 것 (PC·모바일)
//  실행: GAS=1 PROJ=demo-<새 이름> 로 tools/e2e 서버 → node tools/e2e/sched-member-ime.js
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
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  await pc.click('[data-act=schedNew]'); await pc.waitForSelector('#sfSum');
  const cdp = await ctx.newCDPSession(pc);
  await pc.focus('#sfQ'); await pc.evaluate(() => { window.__q = document.getElementById('sfQ'); window.__ce = 0; window.__q.addEventListener('compositionend', () => window.__ce++); });
  // 맥 한글 입력기처럼: '가상' 입력 뒤 마지막 글자를 조합 중인 채로 멈춤
  await pc.keyboard.insertText('가'); await cdp.send('Input.imeSetComposition', { text: '상', selectionStart: 1, selectionEnd: 1 });
  await wait(900);   // 자동 선택(0.25초)과 미리 보기가 지나가도록
  let S = await pc.evaluate(() => ({ same: document.getElementById('sfQ') === window.__q, focus: document.activeElement === window.__q, v: window.__q.value, ce: window.__ce, cid: SF && SF.cid, sel: (document.getElementById('sfMember').selectedOptions[0] || {}).textContent || '' }));
  ok(S.same && S.focus, 'PC 조합 중 자동 선택 뒤에도 이름 칸이 그대로·포커스 유지');
  ok(S.ce === 0, 'PC 한글 조합이 끊기지 않음 (compositionend ' + S.ce + ')');
  ok(!!S.cid && /가상/.test(S.sel), 'PC 옆 칸 회원 자동 선택 (' + S.sel + ')');
  await cdp.send('Input.insertText', { text: '상' }); await pc.keyboard.insertText(' 회원 07'); await wait(900);
  S = await pc.evaluate(() => ({ same: document.getElementById('sfQ') === window.__q, v: window.__q.value, sel: (document.getElementById('sfMember').selectedOptions[0] || {}).textContent || '', pl: (document.querySelector('.sfx .pl') || {}).textContent || '' }));
  ok(S.v === '가상 회원 07', 'PC 이름 칸 글자 그대로 (' + S.v + ')');
  ok(S.same && /가상 회원 07/.test(S.sel), 'PC 이어 쓰면 그 회원으로 (' + S.sel + ')');
  ok(/잔여|수강권/.test(S.pl), 'PC 회원 아래 수강권 줄도 바뀜 (' + S.pl.slice(0, 30) + ')');
  await wait(600);
  ok(/생성 예정/.test(await pc.locator('#sfSum').innerText()), 'PC 예약 요약도 그 회원으로');
  // 초성
  await pc.fill('#sfQ', ''); await pc.evaluate(() => { window.__q = document.getElementById('sfQ'); }); await pc.focus('#sfQ');
  await cdp.send('Input.imeSetComposition', { text: 'ㄱ', selectionStart: 1, selectionEnd: 1 }); await cdp.send('Input.insertText', { text: 'ㄱ' });
  await cdp.send('Input.imeSetComposition', { text: 'ㅅ', selectionStart: 1, selectionEnd: 1 }); await wait(900);
  S = await pc.evaluate(() => ({ same: document.getElementById('sfQ') === window.__q, v: window.__q.value, sel: (document.getElementById('sfMember').selectedOptions[0] || {}).textContent || '' }));
  ok(S.same && S.v === 'ㄱㅅ' && /가상/.test(S.sel), 'PC 초성 ㄱㅅ 조합 중에도 회원 골라짐·칸 그대로 (' + S.v + ' → ' + S.sel + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-조합중.png' });
  // 모바일
  const mctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => go(4)); await wait(300); await m.click('button.svAdd'); await m.waitForSelector('#nbF');
  const mc = await mctx.newCDPSession(m);
  await m.focus('#nbF input[name=q]'); await m.evaluate(() => { window.__q = document.querySelector('#nbF input[name=q]'); window.__ce = 0; window.__q.addEventListener('compositionend', () => window.__ce++); });
  await m.keyboard.insertText('가'); await mc.send('Input.imeSetComposition', { text: '상', selectionStart: 1, selectionEnd: 1 }); await wait(900);
  const M = await m.evaluate(() => { const s = document.querySelector('#nbF select[name=member]'); return { same: document.querySelector('#nbF input[name=q]') === window.__q, focus: document.activeElement === window.__q, ce: window.__ce, sel: (s.selectedOptions[0] || {}).textContent || '' }; });
  ok(M.same && M.focus && M.ce === 0 && /가상/.test(M.sel), '모바일 조합 중 자동 선택 뒤에도 칸·조합 유지 (' + M.sel + ')');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
