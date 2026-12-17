// 회원앱 컨디션 (12-17 진우님 최종): 근육통 항목 없음 · 순서 = 오늘 통증 → 수면·식단(선택) → 코치님께 전할 말(선택)
//  세 제목 크기·굵기 같음 · 통증 부위는 몸 그림에서만(드롭다운 없음) · 통증은 selfpain 으로 저장 → PC·모바일 강사 화면
//  실행: GAS=1 PROJ=demo-cross node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)
//        node tools/e2e/club-cond.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins.find(l => l.clientId === 'p02') || seed.logins[0], cid = mem.clientId;
  const br = await chromium.launch(), errs = [];
  const page = async vp => { const pg = await br.newPage({ viewport: vp }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };

  const c = await page({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html');
  await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
  await c.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); showPage('condition', true); if (!document.getElementById('conditionResult').hidden) document.getElementById('conditionEdit').click(); }); await c.waitForTimeout(500);
  ok(await c.locator('input[name=sore]').count() === 0 && !/근육통 유무|오늘 근육통/.test(await c.innerText('#conditionPanel')), '근육통 선택란 없음');
  ok(await c.evaluate(() => !document.getElementById('painRegionPicker') && !document.querySelector('#conditionPainDetails select:not(#painIntensity)')), '통증 부위 드롭다운 없음 (몸 그림만)');
  const heads = await c.evaluate(() => [...document.querySelectorAll('.condition-details legend, .condition-details > .condition-text-label')].map(e => { const s = getComputedStyle(e); return [e.textContent.trim().split(/\s/)[0], s.fontSize, s.fontWeight]; }));
  ok(heads.map(h => h[0]).join('/') === '오늘/수면·식단/코치님께', '순서: 오늘 통증 → 수면·식단 → 코치님께 전할 말 ' + JSON.stringify(heads.map(h => h[0])));
  ok(heads.every(h => h[1] === heads[0][1] && h[2] === heads[0][2]), '세 제목 크기·굵기 같음 ' + JSON.stringify(heads));
  ok(/근육통이 아닌/.test(await c.innerText('#conditionPainHelp')), '기존 통증 문구 유지');
  await c.evaluate(() => { for (const [n, v] of [['sleep', 7], ['fatigue', 6], ['stress', 3]]) { const i = document.querySelector('input[type=range][name=' + n + ']'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } });
  await c.click('label:has(input[name=pain][value=yes])');
  await c.click('#painMarkers [data-pain-point="knee-front-right"]');
  await c.selectOption('#painIntensity', '4');
  ok(!(await c.isDisabled('#conditionSend')), '수면·식단·전할 말 비워도 보내기 켜짐 (선택 입력)');
  await c.screenshot({ path: '/tmp/e2e/club-cond.png', fullPage: true });
  await c.click('#conditionSend'); await c.waitForSelector('#conditionResult:not([hidden])', { timeout: 15000 });
  ok(true, '보내기 완료');

  const pc = await page({ width: 1400, height: 1000 });
  await pc.goto(B + '/pc/index.html');
  await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const sp = await pc.evaluate(id => D.selfpain.filter(x => x.clientId === id).sort((p, q) => String(q.date).localeCompare(String(p.date)))[0] || null, cid);   // 회원앱 날짜 = 한국 시간
  ok(sp && !sp.none && sp.items.length === 1 && sp.items[0].r === 'knee_r' && sp.items[0].v === 4, 'PC: 회원 통증 저장 ' + JSON.stringify(sp && sp.items));
  const m = await page({ width: 420, height: 900 });
  await m.goto(B + '/m/index.html');
  await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  ok(await m.evaluate(id => (TEAM.lastAll.data.selfpain || []).some(x => x.clientId === id && !x.none && x.items.some(i => i.r === 'knee_r')), cid), '모바일: 회원이 알린 통증 받음');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
