// PC 고객 상세 탭 순서 (12-20): 트레이닝 > 컨디션 > 통증 > 과제 > 기능평가 > 결과 리포트 > 수강권, 처음 열면 트레이닝
// PROJ=demo-tab<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-tabs.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const WANT0 = ['트레이닝', '컨디션', '통증', '과제', '시합', '기능평가', '결과 리포트', '수강권'];   // [12-22] 시합 = 선수만
const KEYS0 = ['train', 'cond', 'pain', 'task', 'comp', 'assess', 'report', 'pass'];
const tabs = pg => pg.$$eval('.dtabs button', bs => bs.map(b => ({ t: b.dataset.t, x: b.textContent.trim(), s: b.getAttribute('aria-selected') })));
const sel = async pg => (await tabs(pg)).filter(b => b.s === 'true').map(b => b.t);
const body = pg => pg.evaluate(() => { const d = document.querySelector('.dtabs'); let s = ''; for (let n = d.nextElementSibling; n; n = n.nextElementSibling) s += n.innerText; return s.slice(0, 400); });
(async () => {
  const br = await chromium.launch(); const errs = [];
  for (const [who, pw] of [['대표', 'adminPW1'], ['강사', 'step1PW1']]) {
    const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
    await pg.waitForSelector('tr[data-act=open]', { timeout: 20000 }); await pg.waitForTimeout(500);
    await pg.click('tr[data-act=open]'); await pg.waitForSelector('.dtabs');
    const tb = await tabs(pg), ath = await pg.evaluate(() => sClient(selId).type === '선수'), WANT = WANT0.filter(x => ath || x !== '시합'), KEYS = KEYS0.filter(x => ath || x !== 'comp');
    T(who + ' 탭 이름 순서', tb.map(b => b.x).join('>') === WANT.join('>'), tb.map(b => b.x));
    T(who + ' 탭 키 순서', tb.map(b => b.t).join() === KEYS.join(), tb.map(b => b.t));
    T(who + ' 처음 열면 트레이닝 선택', (await sel(pg)).join() === 'train', await sel(pg));
    const seen = {};
    for (const k of KEYS) {
      await pg.click(`.dtabs button[data-t=${k}]`); await pg.waitForTimeout(250);
      const s = await sel(pg); seen[k] = await body(pg);
      T(who + ' ' + k + ' 누르면 그 탭만 선택·내용 있음', s.join() === k && seen[k].trim().length > 0, s);
    }
    T(who + ' 탭마다 다른 내용', new Set(Object.values(seen)).size === KEYS.length);
    // 다른 탭에 있다가 목록 → 다른 회원 열면 다시 트레이닝
    await pg.click('.dtabs button[data-t=task]');
    await pg.goto(B + '/pc/index.html'); await pg.waitForTimeout(300);
    if (await pg.$('#pw')) { await pg.fill('#pw', pw); await pg.click('[data-act=login]'); }
    await pg.waitForSelector('tr[data-act=open]', { timeout: 20000 });
    const rows = await pg.$$('tr[data-act=open]'); await rows[Math.min(1, rows.length - 1)].click(); await pg.waitForSelector('.dtabs');
    T(who + ' 다시 열어도 트레이닝', (await sel(pg)).join() === 'train', await sel(pg));
    await pg.close();
  }
  T('화면 오류 없음', errs.length === 0, errs.slice(0, 3));
  console.log(`\n${ok} OK / ${bad} FAIL`); await br.close(); process.exit(bad ? 1 : 0);
})();
