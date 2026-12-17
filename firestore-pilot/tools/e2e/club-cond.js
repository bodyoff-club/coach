// 회원앱 컨디션: 통증 부위는 몸 그림에서만, 근육통(있음/없음)은 통증과 따로 저장 → PC·모바일 강사 화면에서 각각 보임 (12-17)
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

  // 1) 회원앱: 컨디션 입력
  const c = await page({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html');
  await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
  await c.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); showPage('condition', true); if (!document.getElementById('conditionResult').hidden) document.getElementById('conditionEdit').click(); }); await c.waitForTimeout(500);
  ok(await c.evaluate(() => !document.getElementById('painRegionPicker') && !document.querySelector('#conditionPainDetails select:not(#painIntensity)')), '통증 부위 드롭다운 없음 (몸 그림만)');
  ok(await c.locator('input[name=sore]').count() === 2, '근육통 있음/없음 항목');
  await c.evaluate(() => { for (const [n, v] of [['sleep', 7], ['fatigue', 6], ['stress', 3]]) { const i = document.querySelector('input[type=range][name=' + n + ']'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } });
  await c.click('label:has(input[name=pain][value=yes])');
  ok(await c.isDisabled('#conditionSend'), '근육통을 안 고르면 보내기 꺼짐');
  await c.click('label:has(input[name=sore][value=y])');
  await c.click('#painMarkers [data-pain-point="knee-front-right"]');
  await c.selectOption('#painIntensity', '4');
  await c.screenshot({ path: '/tmp/e2e/club-cond.png', fullPage: true });
  ok(!(await c.isDisabled('#conditionSend')), '근육통·통증 고르면 보내기 켜짐');
  await c.click('#conditionSend'); await c.waitForSelector('#conditionResult:not([hidden])', { timeout: 15000 });
  ok(/근육통 있음/.test(await c.innerText('#conditionResultMore')), '보낸 뒤 결과에 근육통 있음');

  // 2) PC: 근육통과 통증이 따로 저장·표시
  const pc = await page({ width: 1400, height: 1000 });
  await pc.goto(B + '/pc/index.html');
  await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const st = await pc.evaluate(id => { const last = a => a.filter(x => x.clientId === id).sort((p, q) => String(q.date).localeCompare(String(p.date)))[0] || null; return { ck: last(D.checkins), sp: last(D.selfpain) }; }, cid);   // 회원앱 날짜 = 한국 시간 (시험 브라우저는 UTC 라 자정 근처엔 하루 차이)
  ok(st.ck && st.ck.sore === 'y', '서버 컨디션(checkins) sore = ' + (st.ck && st.ck.sore));
  ok(st.sp && !st.sp.none && st.sp.items.length === 1 && st.sp.items[0].r === 'knee_r' && !('sore' in st.sp), '통증(selfpain)은 따로: ' + JSON.stringify(st.sp && st.sp.items));
  await pc.evaluate(id => openClient(id, 'cond'), cid); await pc.waitForTimeout(500);
  const pcTxt = await pc.evaluate(() => document.body.innerText);
  ok(/근육통 있음/.test(pcTxt), 'PC 컨디션 목록에 근육통 있음');

  // 3) 모바일 TEAM: 컨디션 기록에 근육통
  const m = await page({ width: 420, height: 900 });
  await m.goto(B + '/m/index.html');
  await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  const mc = await m.evaluate(id => { const i = people.findIndex(x => x._id === id); return i >= 0 && (data[i].c || [])[0]; }, cid);
  ok(mc && mc.sore === 'y', '모바일 컨디션 데이터 sore = ' + (mc && mc.sore));
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
