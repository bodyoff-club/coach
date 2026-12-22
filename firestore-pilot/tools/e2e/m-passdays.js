// [12-22 진우님] 모바일 수강권 등록 이용기간 버튼 = PC 설정 '수강권 유효기간 기준'(settings/passdays) · '소진 후 자동 시작' 문구
// PLATFORM=1 PROJ=demo-md<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/m-passdays.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  // PC 대표가 기준표를 바꿈 (10회=45일, 20회=100일, 30회=150일)
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1000);
  const r = await pg.evaluate(async () => { try { await batch([{ op: 'put', col: 'settings', id: 'passdays', data: { rows: [{ n: 10, days: 45 }, { n: 20, days: 100 }, { n: 30, days: 150 }] } }]); await new Promise(r => setTimeout(r, 1500)); return {}; } catch (e) { return { error: e.message }; } });
  T('PC 설정 저장', !(r && r.error), r);
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  await m.evaluate(() => { const i = people.findIndex(p => p && !p.prospect); passForm(i); }); await sleep(400);
  T('소진 후 자동일 때 날짜용 버튼 숨김', !(await m.isVisible('#sheet #dateDur')));
  const btn = await m.$$eval('#sheet #afterBox .pdB', b => b.map(x => x.textContent));
  T('버튼 = 설정 일수 (45·100·150일)', btn.join(',') === '45일,100일,150일', btn);
  T('모드 문구 = 소진 후 자동 · 지정한 날짜부터', (await m.textContent('#sheet [name=modeBox]')).replace(/\s+/g, '') === '이용시작소진후자동지정한날짜부터', await m.textContent('#sheet [name=modeBox]'));
  const v = () => m.evaluate(() => { const f = document.querySelector('#sheet form'); return { days: f.elements.days.value, start: f.elements.start.value, end: f.elements.end.value, hot: [...f.querySelectorAll('.pdB.hot')].map(b => b.textContent) }; });
  let a = await v(); T('20회 기본 = 100일, 만료일 = 시작일+99', a.days === '100', a);
  await m.fill('#sheet [name=regular]', '10'); await sleep(100); a = await v(); T('횟수 10 → 45일', a.days === '45', a);
  await m.click('#sheet [name=startMode][value=date] + span'); await sleep(150);
  const st = await m.evaluate(() => document.querySelector('#sheet form').elements.start.value);
  a = await v(); T('지정한 날짜: 만료일 = 시작일 + 44, 버튼 45일 표시', a.end === new Date(new Date(st).getTime() + 44 * 864e5).toISOString().slice(0, 10) && a.hot.includes('45일'), a);
  await m.click('#sheet #dateDur .pdB[data-d="150"]'); await sleep(100); a = await v(); T('150일 누르면 만료일 = 시작일 + 149', a.end === new Date(new Date(st).getTime() + 149 * 864e5).toISOString().slice(0, 10), a);
  await m.fill('#sheet [name=regular]', '30'); await sleep(100); a = await v(); T('직접 고른 뒤 횟수 바꿔도 그대로', a.days === '150', a);
  T('화면 오류 없음', !errs.length, errs);
  console.log(`passed ${ok} failed ${bad}`); await br.close(); process.exit(bad ? 1 : 0);
})();
