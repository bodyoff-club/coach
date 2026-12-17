// 모바일 과제명: 운동 라이브러리(PC 예시 운동 + 직접 추가 운동)에서 검색·선택, 직접 입력도 그대로 (12-17)
//  실행: PROJ=demo-x node tools/e2e/server.js hosting/out/team & → node tools/e2e/m-tasklib.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  const m = await br.newPage({ viewport: { width: 420, height: 900 } }); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html');
  await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  ok(await m.evaluate(() => Array.isArray(window.TEAM_EXLIB) && TEAM_EXLIB.length >= 60), '운동 라이브러리 이름 불러옴');
  await m.evaluate(() => { const i = people.findIndex(p => p && p._id === 'p01'); init(i); t = 4; day = D; idx = -1; edit = 'a'; push('write', i); });
  await m.waitForSelector('form input[name=name]');
  const f = await m.evaluate(() => { const i = document.querySelector('form input[name=name]'), l = document.getElementById(i.getAttribute('list')); return { list: !!l, n: l ? l.options.length : 0, first: l ? [...l.options].slice(0, 3).map(o => o.value) : [], ph: i.placeholder, other: [...document.querySelectorAll('form input, form textarea')].filter(x => x.name !== 'name' && x.value && x.type !== 'hidden' && x.type !== 'date').map(x => x.name) }; });
  ok(f.list && f.n >= 60, '과제명 검색 목록 ' + f.n + '개 ' + JSON.stringify(f.first));
  ok(/라이브러리/.test(f.ph), '안내 문구: ' + f.ph);
  const pick = f.first[0];
  await m.fill('form input[name=name]', pick); await m.waitForTimeout(300);
  const after = await m.evaluate(() => [...document.querySelectorAll('form textarea, form input[type=text]')].filter(x => x.name !== 'name' && x.value).map(x => x.name));
  ok(!after.length, '선택해도 이름만 들어감 (다른 칸 자동 입력 없음) ' + JSON.stringify(after));
  await m.fill('form input[name=name]', '직접 쓴 과제 (시험)');
  ok(await m.inputValue('form input[name=name]') === '직접 쓴 과제 (시험)', '직접 입력 가능');
  await m.screenshot({ path: '/tmp/e2e/m-tasklib.png' });
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
