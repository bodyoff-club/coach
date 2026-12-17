// 회원앱 알림 화면 시험: 모바일 대표 알림 설정 → 수업 완료·예약 등록 → 회원앱 알림함(미확인 점·누르면 해당 화면·읽음) → 푸시 알림을 눌러 연 주소(?go=)
//  실행: PROJ=demo-notify node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)  →  node tools/e2e/notify.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins.find(l => l.clientId === 'p01');
  const br = await chromium.launch(), errs = [];
  const page = async vp => { const pg = await br.newPage({ viewport: vp }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };

  // 1) 모바일 대표: 설정 → 회원앱 알림 설정 (수업 전날 안내 19시로)
  const m = await page({ width: 420, height: 900 });
  await m.goto(B + '/m/index.html');
  await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  await m.evaluate(() => settings()); await m.waitForSelector('.notifySet', { timeout: 10000 });
  await m.click('.notifySet summary');
  await m.selectOption('select[name=remind_hour]', '19'); await m.click('.notifySet button');
  await m.waitForTimeout(1500);
  const cfg = await m.evaluate(async () => (await fetch(window.TEAM_API, { method: 'POST', body: JSON.stringify({ as: 'coach', pass: 'adminPW1', op: 'tnotify' }) }).then(r => r.json())).cfg);
  ok(cfg && cfg.remind.hour === 19 && cfg.task.hour === 8 && cfg.cond.hour === 20, '모바일 대표 알림 설정 저장 (수업 전날 안내 19시)');
  await m.screenshot({ path: '/tmp/e2e/notify-settings.png' });

  // 2) 모바일 대표: p01 수업 완료 및 전송 + 다음 주 예약
  await m.evaluate(() => { try { document.querySelector('dialog[open]') && document.querySelector('dialog[open]').close(); } catch (e) {} const i = people.findIndex(p => p._id === 'p01'); init(i); t = 1; day = D; idx = -1; edit = 'l'; push('write', i); });
  await m.waitForSelector('form textarea[name=name]');
  await m.fill('form textarea[name=name]', '스쿼트 (알림 시험)'); await m.click('.doneBtn'); await m.waitForTimeout(2500);
  const lessonId = await m.evaluate(() => (TEAM.lastAll.data.training.find(x => x.clientId === 'p01' && x.date === D && x.kind) || {})._id);
  ok(!!lessonId, '수업 완료 저장');
  const tm = await m.evaluate(async () => { const d = new Date(Date.parse(D) + 7 * 864e5).toISOString().slice(0, 10); const r = await fetch(window.TEAM_API, { method: 'POST', body: JSON.stringify({ as: 'coach', pass: 'adminPW1', op: 'tsched', act: 'add', clientId: 'p01', date: d, time: '15:00', len: 50 }) }).then(r => r.json()); return r.ok; });
  ok(tm, '예약 등록');

  // 3) 회원앱: 종에 미확인 점 → 알림 2개 → 수업일지 알림 누르면 수업 확인 화면 + 읽음
  const c = await page({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html');
  await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(2000);
  await c.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch (e) {} }); });
  ok(await c.isVisible('#homeAlertBadge'), '종 모양 미확인 점');
  await c.click('#homeNotificationsButton'); await c.waitForTimeout(400);
  const items = await c.$$eval('#homeAlertList [data-inbox-id]', a => a.map(x => x.innerText.split('\n')[0]));
  ok(items.some(x => /수업일지가 도착/.test(x)) && items.some(x => /수업 예약이 등록/.test(x)), '알림함: ' + items.join(' / '));
  await c.screenshot({ path: '/tmp/e2e/notify-inbox.png' });
  const lid = await c.getAttribute('#homeAlertList [data-inbox-id*="lesson~' + lessonId + '"]', 'data-inbox-id');
  await c.click('#homeAlertList [data-inbox-id*="lesson~' + lessonId + '"]'); await c.waitForTimeout(1500);
  const atLesson = await c.evaluate(id => { const el = document.getElementById('lesson-' + id); return !!el && !document.getElementById('historyPanel').hidden; }, lessonId);
  ok(atLesson, '수업일지 알림 → 수업 확인 화면');
  const readNow = await c.evaluate(async id => { await loadInbox(); return INBOX.items.find(x => x.id === id).read; }, lid);
  ok(readNow, '누른 알림은 읽음 (서버에도 저장)');
  // 알림 전체 보기 → 예약 알림 → 예약 화면
  await c.evaluate(() => showPage('home')); await c.click('#homeNotificationsButton'); await c.waitForTimeout(300);
  await c.click('[data-inbox-all]'); await c.waitForTimeout(300);
  await c.click('#detail [data-inbox-id*="bk~"]'); await c.waitForTimeout(800);
  ok(await c.evaluate(() => $('schedDialog').open), '예약 알림 → 예약 화면');
  await c.evaluate(() => $('schedDialog').close());
  // 4) 푸시 알림을 눌러 연 주소 (?go=컨디션)
  await c.goto(CLUB + '/index.html?go=' + encodeURIComponent(JSON.stringify({ v: 'cond' })));
  await c.waitForTimeout(3000);
  ok(await c.evaluate(() => !document.getElementById('conditionPanel').hidden && !location.search), '푸시 알림 주소 → 컨디션 화면 (주소 정리)');
  ok(!errs.length, '화면 오류 없음 ' + errs.slice(0, 3).join(' | '));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
