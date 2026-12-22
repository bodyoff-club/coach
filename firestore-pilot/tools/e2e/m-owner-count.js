// [12-22] 모바일 회원 목록 횟수 칩: 대표 '전체 회원' = 강사 이름 · N회, 강사 한 명·강사 계정 = N회만, 대표 처음 값 = 대표 담당
//  실행: PROJ=demo-oc<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/m-owner-count.js (SHOT=폴더)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', DIR = process.env.SHOT || '/tmp/e2e';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  const chips = m => m.$$eval('.roster .ownerchip', a => a.map(x => x.textContent.trim()));
  const only = a => a.length > 0 && a.every(x => /^\d+회$/.test(x)), named = a => a.length > 0 && a.every(x => /^.+ · \d+회$/.test(x));
  const open = async pw => {
    const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 }); m.on('pageerror', e => errs.push(e.message));
    await m.goto(B + '/m/index.html'); await m.fill('#teamPw', pw); await m.click('#loginForm button');
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
    await m.click('nav button:has-text("회원")'); await m.waitForTimeout(200); return m;
  };
  const shot = (m, n) => m.screenshot({ path: DIR + '/' + n + '.png' });
  const m = await open('adminPW1');
  const adm = await m.evaluate(() => String(TEAM.adminIdx));
  ok(await m.$eval('#ownerChoice', s => s.value) === adm, '대표: 처음 = 대표 담당 ' + await m.$eval('#ownerChoice', s => s.selectedOptions[0].textContent));
  ok(await m.evaluate(() => document.querySelectorAll('.roster .member').length === ids.filter(i => own(i) === me()).length), '대표: 대표 담당 회원만 보임');
  let c = await chips(m); ok(only(c), '대표 담당: 횟수만 ' + c.slice(0, 3)); ok(await m.$$eval('.roster .ownerchip', a => a.every(x => x.scrollWidth <= x.clientWidth)), '횟수 글자가 잘리지 않음'); await shot(m, '1-대표-처음');
  await m.selectOption('#ownerChoice', '-1'); await m.waitForTimeout(150);
  c = await chips(m); ok(named(c) && new Set(c.map(x => x.split(' · ')[0])).size > 1, '전체 회원: 강사 이름 · 횟수 ' + [...new Set(c.map(x => x.split(' · ')[0]))]); await shot(m, '2-대표-전체');
  await m.click('nav button:has-text("홈")'); await m.click('nav button:has-text("회원")'); await m.evaluate(() => draw()); 
  ok(await m.$eval('#ownerChoice', s => s.value) === '-1', '직접 고른 전체는 탭을 옮겨도 유지');
  const other = await m.$$eval('#ownerChoice option', (o, a) => o.map(x => x.value).find(v => v !== '-1' && v !== a && ids.some(i => own(i) === Number(v))), adm);
  await m.selectOption('#ownerChoice', other); await m.waitForTimeout(150);
  c = await chips(m); ok(only(c), '강사 한 명 선택: 횟수만 ' + c.slice(0, 3));
  await m.evaluate(o => preview(Number(o)), other); await m.evaluate(() => switchCoachView(true)); await m.waitForTimeout(150);
  ok(await m.$eval('#ownerChoice', s => s.value) === adm, '강사 화면 미리보기에서 돌아오면 다시 대표 담당');
  await m.close();
  const s = await open('step1PW1');
  c = await chips(s); ok(only(c), '강사 계정: 횟수만 ' + c.slice(0, 3)); ok(!await s.$('#ownerChoice'), '강사 계정: 담당 코치 칸 없음');
  ok(!!await s.$('#app .monthbar') || !!await s.$('.monthbar'), '강사 계정: 몇 월 횟수인지 보임'); await shot(s, '3-강사');
  const same = () => s.evaluate(() => { const v = [...document.querySelectorAll('.roster .member')]; return v.every(r => { const n = r.querySelector('.memberNameLine>span').textContent, i = ids.find(k => names[k] === n && own(k) === me()); return r.querySelector('.ownerchip').textContent === data[i].l.filter(x => x.d.startsWith(month)).length + '회'; }); });
  ok(await same(), '강사 계정: 횟수 = 고른 달 수업일지 수');
  await s.click('.monthbar button'); await s.waitForTimeout(150); ok(await same(), '지난달로 옮기면 지난달 횟수');
  await s.setViewportSize({ width: 360, height: 740 }); ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '360 폭 가로 밀림 없음');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
