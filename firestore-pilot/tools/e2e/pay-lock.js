// 급여 정산 잠금 (12-23 진우님): PC 정산 [급여 정산] 탭·모바일 정산관리/월별 현황을 열 때마다 지금 로그인한 계정 비밀번호
//  대표 = 대표 비밀번호, 강사 = 본인 비밀번호 · 확인 전 tpay 요청 0·금액 없음 · 틀리면 안 열림 · 다른 계정 비밀번호도 안 열림 · 떠나면 다시 잠김
//  실행: PROJ=demo-paylock node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pay-lock.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let n = 0, bad = 0; const t = (name, c, x) => { n++; if (!c) bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + name + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const PW = { admin: 'adminPW1', step1: 'step1PW1' };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  const pc = async pw => {
    const pg = await br.newPage({ viewport: { width: 1440, height: 900 } }); pg.reqs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('request', r => { if (r.method() === 'POST' && /\/api/.test(r.url())) pg.reqs.push(r.postData() || ''); });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); return pg;
  };
  const tpay = pg => pg.reqs.filter(x => x.includes('"tpay"')).length;
  for (const [who, pw, other] of [['대표', PW.admin, PW.step1], ['강사', PW.step1, PW.admin]]) {
    const pg = await pc(pw); await pg.waitForTimeout(500); const r0 = tpay(pg);
    await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('#payPin');
    const tx = await pg.textContent('#main');
    t(`PC ${who}: 정산 열면 비밀번호 칸 · 급여 숫자 없음 · tpay 요청 0`, tpay(pg) === r0 && !/세전|정산액|기본급/.test(tx) && tx.includes(who === '대표' ? '대표 비밀번호' : '본인 비밀번호'), { tx: tx.slice(0, 200), r: tpay(pg) - r0 });
    if (SHOT) await pg.screenshot({ path: `${SHOT}/pc-${who}-잠금.png` });
    await pg.fill('#payPin', 'wrong-pass'); await pg.click('[data-act=payUnlock]'); await pg.waitForTimeout(300);
    t(`PC ${who}: 틀린 비밀번호 = 안 열림`, await pg.locator('#payPin').count() === 1 && tpay(pg) === r0);
    await pg.fill('#payPin', other); await pg.click('[data-act=payUnlock]'); await pg.waitForTimeout(300);
    t(`PC ${who}: 다른 계정 비밀번호 = 안 열림`, await pg.locator('#payPin').count() === 1 && tpay(pg) === r0);
    await pg.fill('#payPin', pw); await pg.press('#payPin', 'Enter');
    await pg.waitForFunction(() => !document.querySelector('#payPin') && PAYX.data[PAYX.ym] && !PAYX.data[PAYX.ym].loading, null, { timeout: 10000 });
    t(`PC ${who}: 맞는 비밀번호(Enter) → 급여 정산 열림`, tpay(pg) > r0 && await pg.locator('#payPin').count() === 0);
    if (SHOT) await pg.screenshot({ path: `${SHOT}/pc-${who}-열림.png` });
    await pg.click('#tabs [data-v=list]'); await pg.click('#tabs [data-v=pay]'); await pg.waitForTimeout(200);
    t(`PC ${who}: 다른 메뉴 다녀오면 다시 잠김`, await pg.locator('#payPin').count() === 1);
    if (who === '대표') {
      await pg.fill('#payPin', pw); await pg.click('[data-act=payUnlock]'); await pg.waitForTimeout(300);
      await pg.click('[data-act=payTab][data-v=sales]'); await pg.waitForSelector('#salesPin');
      t('PC 대표: 매출현황은 따로 비밀번호 (그대로)', await pg.locator('#salesPin').count() === 1);
      await pg.click('[data-act=payTab][data-v=pay]'); await pg.waitForTimeout(200);
      t('PC 대표: 같은 정산 페이지 안 탭 이동은 급여 정산 열린 채', await pg.locator('#payPin').count() === 0);
      const c = await pg.evaluate(() => { const x = D.clients.find(c => !c.heldAsLead); return x && x._id; });
      await pg.evaluate(id => { selId = id; view = 'detail'; renderAll(); }, c); await pg.waitForTimeout(200);
      await pg.click('#tabs [data-v=pay]'); await pg.waitForTimeout(200);
      t('PC 대표: 회원 상세 다녀와도 다시 잠김', await pg.locator('#payPin').count() === 1);
      const tabs = await pg.$$eval('.dsh .modetabs [role=tab]', b => b.map(x => [x.textContent.trim(), !!x.querySelector('svg')]));
      t('PC 대표: 탭 [🔒 급여 정산 | 🔒 매출현황]', JSON.stringify(tabs) === JSON.stringify([['급여 정산', true], ['매출현황', true]]), tabs);
    }
    await pg.close();
  }
  // 모바일
  const mp = async pw => {
    const pg = await br.newPage({ viewport: { width: 400, height: 900 } }); pg.reqs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('request', r => { if (r.method() === 'POST' && /\/api/.test(r.url())) pg.reqs.push(r.postData() || ''); });
    await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', pw); await pg.click('#loginForm button'); await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(500); return pg;
  };
  for (const [who, pw, other, tabs] of [['대표', PW.admin, PW.step1, [1, 3]], ['강사', PW.step1, PW.admin, [1]]]) {
    const pg = await mp(pw);
    for (const v of tabs) {
      const nm = v === 3 ? '정산관리' : '월별 현황';
      await pg.evaluate(v => { go(4); scheduleView(v); }, v); await pg.waitForTimeout(300);
      const tx = await pg.locator('main').innerText();
      t(`모바일 ${who} ${nm}: 비밀번호 칸 · 급여 금액 없음`, await pg.locator('#payPinError').count() === 1 && !/세전 급여 합계|정산 \d+회 확인|강사별 정산/.test(tx), tx.slice(0, 200));
      if (SHOT) await pg.screenshot({ path: `${SHOT}/m-${who}-${nm}-잠금.png` });
      await pg.fill('main input[name=pin]', 'wrong-pass'); await pg.click('main form button'); await pg.waitForTimeout(200);
      t(`모바일 ${who} ${nm}: 틀린 비밀번호 = 안 열림 · 안내`, (await pg.textContent('#payPinError')).includes('확인해 주세요'));
      await pg.fill('main input[name=pin]', other); await pg.click('main form button'); await pg.waitForTimeout(200);
      t(`모바일 ${who} ${nm}: 다른 계정 비밀번호 = 안 열림`, await pg.locator('#payPinError').count() === 1);
      await pg.fill('main input[name=pin]', pw); await pg.click('main form button'); await pg.waitForTimeout(1500);
      const tx2 = await pg.locator('main').innerText();
      t(`모바일 ${who} ${nm}: 맞는 비밀번호 → 열림`, await pg.locator('#payPinError').count() === 0 && (v === 3 ? /정산/.test(tx2) : /정산 횟수 확인/.test(tx2)), tx2.slice(0, 160));
      if (SHOT) await pg.screenshot({ path: `${SHOT}/m-${who}-${nm}-열림.png` });
      await pg.evaluate(() => scheduleView(0)); await pg.waitForTimeout(100); await pg.evaluate(v => scheduleView(v), v); await pg.waitForTimeout(200);
      t(`모바일 ${who} ${nm}: 내 스케줄 다녀오면 다시 잠김`, await pg.locator('#payPinError').count() === 1);
      await pg.fill('main input[name=pin]', pw); await pg.click('main form button'); await pg.waitForTimeout(300);
      await pg.evaluate(() => go(0)); await pg.waitForTimeout(100); await pg.evaluate(v => { go(4); scheduleView(v); }, v); await pg.waitForTimeout(200);
      t(`모바일 ${who} ${nm}: 다른 메뉴 다녀오면 다시 잠김`, await pg.locator('#payPinError').count() === 1);
    }
    if (who === '대표') {
      await pg.fill('main input[name=pin]', pw); await pg.click('main form button'); await pg.waitForTimeout(300);
      await pg.evaluate(() => scheduleView(3)); await pg.waitForTimeout(300);
      t('모바일 대표: 월별 현황 ↔ 정산관리 이동은 열린 채', await pg.locator('#payPinError').count() === 0);
    }
    await pg.close();
  }
  t('화면 오류 없음', !errs.length, errs);
  console.log(`\n${n - bad}/${n} 통과`); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
