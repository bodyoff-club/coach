const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 420, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' || /lite|delta/.test(m.text())) errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto(B + '/m/index.html'); await log();
  await pg.fill('#teamPw', 'adminPW1'); await pg.click('#loginForm button');
  await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(500);
  console.log('login', await log());
  const cnt = () => pg.evaluate(() => ({ ax: TEAM.lastAll.data.assessments.filter(x => x.clientId === 'p04').length, tr: TEAM.lastAll.data.training.filter(x => x.clientId === 'p04').length, lite: BOG_LITE.on(), open: BOG_LITE.open.slice() }));
  console.log('before', await cnt());
  const i = await pg.evaluate(() => people.findIndex(p => p._id === 'p04'));
  await pg.click('body'); await pg.evaluate(i => openMember(i), i); await pg.waitForTimeout(1500);
  console.log('after', await cnt(), await log());
  // 저장 뒤에도 열어 본 회원 전체 유지
  await pg.evaluate(async () => { await TEAM.reload(); }); await pg.waitForTimeout(500);
  console.log('after reload', await cnt(), await log());
  console.log('ERRS', errs);
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
