// [12-22 진우님] 홈 화면 추가 안내 되살리기
//  회원앱 설정(⋯)에 '홈 화면에 앱처럼 추가하기' 한 줄 → 누르면 아이폰·안드로이드 안내 화면. 이미 홈 화면 앱으로 연 경우엔 줄 없음
//  모바일 강사 앱 '회원 앱 안내문' = PC '안내 글'(credMsg)과 같은 내용 (회원 정보 화면엔 비밀번호 없음, 발급 직후 화면에만)
//  실행: PROJ=demo-inst<새 이름> node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)
//        node tools/e2e/club-install.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins[1], mem2 = seed.logins[2];   // mem2 = 모바일 안내문·비밀번호 새로 발급 시험 (회원앱 로그인 회원과 따로)
  const br = await chromium.launch(), errs = [];
  const club = async (standalone) => {
    const c = await br.newPage({ viewport: { width: 393, height: 852 } }); c.on('pageerror', e => errs.push(e.message)); c.on('dialog', d => d.accept());
    if (standalone) await c.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q); });
    await c.goto(CLUB + '/index.html');
    await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
    await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
    await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
    await c.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    await c.click('#homeSettingsButton'); await c.waitForTimeout(300);
    return c;
  };
  // 1) 브라우저로 연 회원앱
  const c = await club(false);
  const row = c.locator('#homeSettingsBody [data-install]');
  ok(await row.count() === 1 && (await row.textContent()) === '홈 화면에 앱처럼 추가하기', "설정에 '홈 화면에 앱처럼 추가하기' 한 줄");
  const order = await c.$$eval('#homeSettingsBody button.home-settings-link', b => b.map(x => x.textContent.trim()));
  ok(order[order.length - 1] === '로그아웃' && order.indexOf('홈 화면에 앱처럼 추가하기') < order.indexOf('로그아웃'), '로그아웃 위에 있음 ' + JSON.stringify(order));
  if (SHOT) await c.screenshot({ path: SHOT + '/1-회원앱-설정.png' });
  await row.click(); await c.waitForTimeout(400);
  const det = await c.evaluate(() => ({ open: document.getElementById('detail').open, txt: document.getElementById('detail').innerText }));
  ok(det.open && /홈 화면에 앱처럼 추가하기/.test(det.txt) && /아이폰/.test(det.txt) && /갤럭시·안드로이드/.test(det.txt) && /링크 복사하기/.test(det.txt), '누르면 아이폰·안드로이드 안내 화면');
  if (SHOT) await c.screenshot({ path: SHOT + '/2-회원앱-안내화면.png' });
  // 2) 홈 화면 앱으로 연 경우
  const s = await club(true);
  ok(await s.locator('#homeSettingsBody [data-install]').count() === 0, '홈 화면 앱으로 열면 줄 없음');
  ok(await s.locator('#homeSettingsBody [data-out]').count() > 0, '설정 나머지(로그아웃)는 그대로');

  // 3) 모바일 강사 앱 안내문 = PC 안내 글
  const pc = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pc.on('pageerror', e => errs.push(e.message));
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const pcMsg = await pc.evaluate(no => credMsg(null, no, ''), String(mem2.memberNo));
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
  const i = await m.evaluate(cid => people.findIndex(p => p && p._id === cid), mem2.clientId);
  ok(i >= 0, '모바일에서 회원 찾기 ' + mem2.clientId);
  await m.evaluate(i => { go(1); info(i); }, i); await m.waitForTimeout(400);
  const inv = await m.inputValue('#invite');
  ok(inv === pcMsg, '회원 정보 안내문 = PC 안내 글 (글자 그대로)');
  ok(!/삭제/.test(inv), "'기존 아이콘 삭제' 줄 없음");
  ok(/비밀번호: 따로 안내받은 비밀번호/.test(inv) && !inv.includes(String(mem2.pw)), '회원 정보 안내문엔 비밀번호 없음');
  ok(/3\) 홈 화면에 추가하면/.test(inv) && /아이폰: 사파리 공유 버튼/.test(inv) && /안드로이드: 크롬 메뉴/.test(inv), '홈 화면 추가 방법 들어 있음');
  if (SHOT) { await m.locator('#sharePanel').scrollIntoViewIfNeeded(); await m.screenshot({ path: SHOT + '/3-모바일-회원정보-안내문.png' }); }
  // 발급 직후 화면 (가상 회원 비밀번호 새로 발급)
  await m.evaluate(i => finishIssue(i), i); await m.waitForTimeout(1500);
  const inv2 = await m.inputValue('#invite');
  const pin = (/비밀번호 <b>([^<]+)<\/b>/.exec(await m.innerHTML('#sheet, body')) || [])[1] || '';
  ok(!!pin && inv2 === await pc.evaluate(([no, p]) => credMsg(null, no, p), [String(mem2.memberNo), pin]), '발급 직후 안내문 = PC 안내 글(새 비밀번호 포함)');
  ok((inv2.match(/비밀번호: /g) || []).length === 1, '비밀번호 줄 한 번만 (예전처럼 끝에 또 붙지 않음)');
  if (SHOT) await m.screenshot({ path: SHOT + '/4-모바일-발급직후-안내문.png' });
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
