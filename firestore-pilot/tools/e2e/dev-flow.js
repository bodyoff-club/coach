// [12-21 진우님] DEV 실제 화면 연동 검증 (검수 센터 review · 가상 회원만, 운영 데이터 X)
//  강사 모바일 일지 저장 → 회원앱 차감 반영 → 회원 수업 확인 → 강사 알림(PC) → 회원 문의 → 모바일 메모 탭 수신 → PC 일지 수정(수정 이력)
//  실행(맥): TEAM=https://bodyoff-team-dev.web.app CLUB=https://bodyoff-club-dev.web.app API=https://asia-northeast3-bodyoff-team.cloudfunctions.net/apirc \
//            ADMIN_PW=<검수 대표 비번> TEACHER_PW=<검수 강사 비번> [CENTER=review] [SHOT=폴더] node tools/e2e/dev-flow.js
//  주의: 대상 가상 회원 1명의 회원앱 비밀번호를 새로 발급해요(검수 센터만). 오늘 날짜 수업일지 1건이 생겨요.
const { chromium } = require('playwright');
const E = process.env, TEAM = E.TEAM, CLUB = E.CLUB, API = E.API, SHOT = E.SHOT || '';
if (!TEAM || !CLUB || !API || !E.ADMIN_PW || !E.TEACHER_PW) { console.log('TEAM·CLUB·API·ADMIN_PW·TEACHER_PW 가 필요해요'); process.exit(2); }
if (/bodyoff-team\.web\.app|bodyoff-club\.web\.app|cloudfunctions\.net\/api$/.test(TEAM + CLUB + API)) { console.log('운영 주소예요. DEV 주소만 써 주세요'); process.exit(2); }
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async o => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign(E.CENTER ? { center: E.CENTER } : {}, o)) }); return JSON.parse(await r.text()); };
const coach = (pass, o) => api(Object.assign({ as: 'coach', pass }, o));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const me = await coach(E.TEACHER_PW, { op: 'tall', full: true });
  ok(me.ok, '강사 로그인(API) ' + (me.error || me.me.slot));
  const slot = me.me.slot, today = me.today, D = me.all.data;
  const hasToday = new Set(D.training.filter(t => t.date === today).map(t => t.clientId));
  const live = (me.passes || []).filter(p => p.usage && /이용 중/.test(p.usage.state || '') && Number(p.usage.leftRegular) > 0).map(p => p.clientId);
  // 대상 = 담당·이용 중 수강권·오늘 일지 없음·회원앱 로그인 되는 가상 회원 (정지된 회원은 건너뛰어요)
  const cands = D.clients.filter(c => (c.owner || 'admin') === slot && !c.heldAsLead && !hasToday.has(c._id) && live.includes(c._id));
  let cl = null, cr = null, lg = null;
  for (const x of cands) {
    let r = await coach(E.ADMIN_PW, { op: 'cred', clientId: x._id, act: 'issue' }); if (r.error === 'EXISTS') r = await coach(E.ADMIN_PW, { op: 'cred', clientId: x._id, act: 'reset' });
    if (!r.ok) continue;
    const g = await api({ op: 'login', memberNo: r.memberNo, pw: r.pin }); if (!g.ok) continue;
    const t = await api({ op: 'tpasses', token: g.session }); if (!t.ok) continue;
    cl = x; cr = r; lg = g; break;
  }
  ok(!!cl, '대상 가상 회원 ' + (cl ? cl.name + ' (' + cl._id + ')' : '없음'));
  if (!cl) process.exit(1);
  const leftOf = async () => { const r = await api({ op: 'tpasses', token: lg.session }); const p = r.passes.find(x => x.id === r.current); return p ? p.left : null; };
  const left0 = await leftOf();

  const br = await chromium.launch(), errs = [];
  const pg = async vp => { const p = await br.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  // 1) 강사 모바일: 수업일지 저장 (수업 완료 및 전송)
  const m = await pg({ width: 393, height: 852 });
  await m.goto(TEAM + '/m/index.html'); await m.fill('#teamPw', E.TEACHER_PW); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 30000 }); await m.waitForTimeout(800);
  await m.evaluate(id => { const i = people.findIndex(p => p._id === id); init(i); t = 1; day = D; idx = -1; edit = 'l'; push('write', i); }, cl._id);
  await m.waitForSelector('form textarea[name=name]');
  await m.fill('form textarea[name=name]', 'DEV 연동 검증 · 스쿼트 3x10');
  await m.click('.doneBtn'); await m.waitForTimeout(3500);
  const lesson = await m.evaluate(id => TEAM.lastAll.data.training.find(x => x.clientId === id && x.date === D && x.kind), cl._id);
  ok(!!lesson, '모바일 수업 완료 및 전송 저장');
  const lessonId = lesson && lesson._id;
  // 2) 회원앱: 잔여 차감 반영 · 수업일지 도착 · 확인
  const left1 = await leftOf();
  ok(left1 === left0 - 1, '회원앱 잔여 즉시 차감 ' + left0 + ' → ' + left1);
  const c = await pg({ width: 393, height: 852 });
  await c.goto(CLUB + '/index.html'); await c.waitForSelector('#member-number', { state: 'visible', timeout: 30000 });
  await c.fill('#member-number', String(cr.memberNo)); await c.fill('#member-password', String(cr.pin)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 30000 }); await c.waitForTimeout(2000);
  const pop = c.locator('#lessonPopGo', { hasText: /수업일지 \d+건 보기/ });
  ok(await pop.count() > 0, '회원앱 수업일지 도착 표시');
  if (await pop.count()) { await pop.first().click(); await c.waitForTimeout(1500); }
  const go = c.locator('#lessonWaitList [data-lesson-go="' + lessonId + '"]'); if (await go.count()) { await go.first().click(); await c.waitForTimeout(1000); }
  const ack = c.locator('[data-lesson-ack="' + lessonId + '"]:visible');
  ok(await ack.count() > 0, '회원앱 수업 확인 버튼');
  if (SHOT) await c.screenshot({ path: SHOT + '/dev-1-회원앱-수업확인.png' });
  await ack.first().click({ timeout: 10000 }); await c.waitForTimeout(2500);
  ok(await c.evaluate(() => document.body.innerText.includes('수업 확인을 저장했어요')), '회원앱 확인 저장');
  ok(await leftOf() === left1, '확인해도 잔여 그대로');
  // 3) PC 강사: 회원 수업 확인 알림
  const pc = await pg({ width: 1440, height: 1000 });
  await pc.goto(TEAM + '/pc/index.html'); await pc.fill('#pw', E.TEACHER_PW); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 30000 }); await pc.waitForTimeout(1200);
  const rows = async () => pc.$$eval('.ckcard .ckrow', bs => bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  ok((await pc.evaluate(id => (TEAMX.ls[id] || {}).confirm, lessonId)) === '확인 완료', 'PC 수업 상태 = 확인 완료');
  ok((await pc.evaluate(id => lsNewConfirms().some(x => x.id === id), lessonId)), 'PC 강사 알림: 회원 수업 확인 · ' + (await rows()).join(' | '));
  if (SHOT) await pc.screenshot({ path: SHOT + '/dev-2-PC-확인알림.png' });
  // 4) 회원앱: 수업 문의
  await c.click('[data-lesson-ask="' + lessonId + '"]'); await c.waitForTimeout(500);
  await c.fill('[data-lesson-text="' + lessonId + '"]', 'DEV 검증 문의: 오늘 운동 순서가 궁금해요'); await c.click('[data-lesson-send="' + lessonId + '"]'); await c.waitForTimeout(2500);
  // 5) 모바일 강사: 메모 탭 수신
  await m.evaluate(async () => { await TEAM.reload(); }); await m.waitForTimeout(1500);
  await m.evaluate(() => go(3)); await m.waitForTimeout(500);
  const memo = await m.locator('main').innerText();
  ok(/수업 문의/.test(memo) && /DEV 검증 문의/.test(memo), '모바일 메모 탭: 수업 문의 수신');
  if (SHOT) await m.screenshot({ path: SHOT + '/dev-3-모바일-메모함.png', fullPage: true });
  await pc.evaluate(() => poll()); await pc.waitForTimeout(2000);
  ok((await rows()).some(x => /수업 문의 답변 필요 [1-9]/.test(x)), 'PC: 수업 문의 답변 필요 (강조)');
  // 6) PC 강사: 일지 수정 → 수정 이력
  await pc.evaluate(id => openClient(id, 'train'), cl._id); await pc.waitForTimeout(1200);
  await pc.click('[data-act=trEdit][data-id="' + lessonId + '"]'); await pc.waitForTimeout(800);
  await pc.fill('[data-d="tr.ex"]', 'DEV 연동 검증 · 스쿼트 3x10 · 런지 3x12 (수정)');
  await pc.click('[data-act=trDone]'); await pc.waitForTimeout(3000);
  await pc.evaluate(id => openClient(id, 'train'), cl._id); await pc.waitForTimeout(1000);
  const det = await pc.locator('#main').innerText();
  ok(/수정 이력 1건/.test(det), 'PC 수업일지 수정 이력 1건');
  ok(await leftOf() === left1, '내용만 수정 → 잔여 그대로 (이중 차감 없음)');
  if (SHOT) { await pc.click('summary:has-text("수정 이력")').catch(() => {}); await pc.screenshot({ path: SHOT + '/dev-4-PC-수정이력.png' }); }
  ok(errs.length === 0, '화면 오류 없음 ' + JSON.stringify(errs.slice(0, 3)));
  console.log('대상', cl._id, '수업', lessonId);
  await br.close();
})().catch(e => { console.log('FAIL', e); process.exitCode = 1; });
