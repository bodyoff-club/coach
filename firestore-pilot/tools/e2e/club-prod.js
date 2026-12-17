// 회원앱 운영 빌드(MODE=prod) 시험: 예전 운영 앱의 로그인 정보(bog_s)로 바로 열림 · 운영 서비스워커 v6 · 검수 표시 없음
//  실행: MODE=prod API_URL=http://127.0.0.1:8090/api sh hosting/build.sh bodyoff-team → server.js + club 8091 → node tools/e2e/club-prod.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', CLUB = 'http://127.0.0.1:8091';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const L = seed.logins[1];
  const lg = JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify({ op: 'login', memberNo: L.memberNo, pw: L.pw }) })).text());
  ok(lg.ok, '서버 로그인 정보 발급 (예전 앱에 저장돼 있던 것과 같은 형식)');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 420, height: 900 } }), errs = [];
  await ctx.addInitScript(([s, no]) => { if (!localStorage.getItem('bog_s')) { localStorage.setItem('bog_s', s); localStorage.setItem('bog_no', no); } }, [lg.session, String(L.memberNo)]);
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(CLUB + '/'); await p.waitForTimeout(3000);
  ok(await p.locator('#loginScreen').isHidden() && await p.locator('#app').isVisible(), '예전 로그인 정보로 바로 홈 (다시 로그인 안 함)');
  ok(await p.evaluate(() => !document.documentElement.classList.contains('is-preview') && !localStorage.getItem('bogp_s')), '검수 표시·검수 저장 이름 없음');
  await p.reload(); await p.waitForTimeout(2000);
  const sw = await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { url: r && r.active && r.active.scriptURL, caches: await caches.keys() }; });
  ok(/\/sw\.js$/.test(sw.url || '') && sw.caches.includes('bog-member-v6'), '운영 서비스워커 v6 · 화면 저장 ' + JSON.stringify(sw));
  ok(await p.evaluate(() => typeof self.BOG_PUSH !== 'undefined' && !!self.BOG_PUSH), '앱 푸시·알림함 켜짐');
  await p.screenshot({ path: '/tmp/e2e/club-prod-home.png' });
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  await br.close();
})().catch(e => { console.log('FAIL', e.message); process.exitCode = 1; });
