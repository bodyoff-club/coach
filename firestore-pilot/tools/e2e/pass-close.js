// [12-23] 수강권 등록 저장 뒤 양식이 닫히는지 (수강권 메뉴 · 회원 추가 뒤 · 상담 전환 뒤 · 모바일)
// PLATFORM=1 PROJ=demo-pc<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pass-close.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500);
  await pg.click('.slottabs [data-v=all]').catch(() => {}); await sleep(150);
  const fillSave = async (n) => {
    await pg.waitForSelector('[data-pf=cost]', { timeout: 15000 }); await sleep(200);
    await pg.fill('[data-pf=regular]', String(n)); await pg.fill('[data-pf=cost]', '500,000'); await sleep(100);
    await pg.click('[data-pp="0.method"][value="카드"]'); await sleep(100);
    const cnt = await pg.evaluate(() => PX.passes.length);
    await pg.click('[data-act=pfSave]'); await pg.waitForFunction(c => PX.passes.length > c, cnt, { timeout: 15000 }); await sleep(500);
    return pg.evaluate(() => ({ PF: !!PF, form: !!document.querySelector('[data-pf=cost]'), btn: !!document.querySelector('[data-act=pfSave]') }));
  };
  // 1) 수강권 메뉴 ＋ 수강권 등록
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl'); await sleep(200);
  await pg.click('[data-act=phPickOpen]'); await sleep(150); await pg.click('#phPickL [data-act=phPick]'); 
  let r = await fillSave(7); T('수강권 메뉴: 저장 뒤 양식 닫힘', !r.PF && !r.form && !r.btn, r);
  // 2) 회원 추가 → 추가 후 수강권 등록
  await pg.click('#tabs [data-v=list]'); await sleep(200);
  await pg.click('[data-act=toggleAdd].big'); await sleep(150); await pg.fill('[data-d="newC.name"]', '닫힘확인'); await pg.selectOption('[data-d="newC.owner"]', 'step1');
  await pg.click('[data-act=addClientPass]');
  r = await fillSave(8); T('회원 추가 뒤: 저장 뒤 양식 닫힘', !r.PF && !r.form && !r.btn, r);
  // 3) 상담 회원 전환 → 등록
  await pg.click('[data-act=back]').catch(() => {}); await sleep(200); await pg.click('.modetabs [data-v=lead]'); await sleep(100);
  await pg.click('[data-act=leadAdd]'); await sleep(100); await pg.fill('[data-lf=full]', '전환닫힘'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=body]', '등록');
  await pg.click('[data-act=leadSave]'); await pg.waitForFunction(() => !leadBusy && PX.leads.some(l => l.name === '전환닫힘'), null, { timeout: 15000 }); await sleep(300);
  const lid = await pg.evaluate(() => PX.leads.find(l => l.name === '전환닫힘')._id);
  await pg.click(`[data-act=leadConv][data-id="${lid}"]`); await sleep(150); await pg.click('[data-act=leadConvGo]');
  r = await fillSave(9); T('상담 전환 뒤: 저장 뒤 양식 닫힘', !r.PF && !r.form && !r.btn, r);
  // 4) 모바일
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  await m.evaluate(() => { const i = people.findIndex(p => p && !p.prospect); passForm(i); }); await sleep(300);
  await m.fill('#sheet [name=regular]', '6'); await m.fill('#sheet [name=cost]', '300000'); await m.click('#sheet [name=pm0][value="카드"] + span'); await sleep(100);
  await m.click('#sheet form.passF button.btn:not([type=button])'); await sleep(3000);
  const mr = await m.evaluate(() => ({ open: !!(sheet && sheet.open), form: !!document.querySelector('#sheet form.passF') }));
  T('모바일: 저장 뒤 등록 창 닫힘(또는 다른 화면)', !mr.form || !mr.open, mr);
  T('화면 오류 없음', !errs.length, errs);
  console.log(`passed ${ok} failed ${bad}`); await br.close(); process.exit(bad ? 1 : 0);
})();
