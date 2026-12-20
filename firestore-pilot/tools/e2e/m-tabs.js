// [12-21] 모바일 회원 상세 탭 순서: 트레이닝 · 컨디션 · 통증 · 과제 · 운동검사, 처음 열면 트레이닝, 탭마다 내용
//  실행: PROJ=demo-mt<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/m-tabs.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  for (const pw of ['adminPW1', 'step1PW1']) {
    const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push(e.message));
    await m.goto(B + '/m/index.html'); await m.fill('#teamPw', pw); await m.click('#loginForm button');
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
    await m.evaluate(() => { go(1); openMember((admin ? ids : ids.filter(i => own(i) === me()))[0]); }); await m.waitForTimeout(300);
    const labels = await m.$$eval('.memberTabs button', b => b.map(x => x.textContent.trim()));
    ok(labels.join(',') === '트레이닝,컨디션,통증,과제,운동검사', pw + ' 탭 순서 ' + labels.join(','));
    ok(await m.textContent('.memberTabs .sel') === '트레이닝', pw + ' 처음 열면 트레이닝');
    const want = { '트레이닝': 1, '컨디션': 0, '통증': 2, '과제': 4, '운동검사': 3 };
    for (const [lb, n] of Object.entries(want)) {
      await m.click(`.memberTabs button:has-text("${lb}")`); await m.waitForTimeout(150);
      ok(await m.evaluate(() => t) === n && await m.textContent('.memberTabs .sel') === lb, pw + ' ' + lb + ' 탭 선택·내용');
    }
    if (pw === 'adminPW1') await m.screenshot({ path: (process.env.SHOT || '/tmp/e2e') + '/m-tabs.png' });
    await m.close();
  }
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
