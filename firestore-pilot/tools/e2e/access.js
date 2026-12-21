// 회원앱 이용 권한 화면 시험 (12-17 정책): 수강 중단 → 유예 → 모바일 '회원앱 관리' 한 줄 · 대표/강사 화면 차이 · PC 회원앱 현황 · 회원앱 유예 안내 · 대표 정지 → 회원앱 종료 안내
//  실행: PROJ=demo-access node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)  →  node tools/e2e/access.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const STOP_MSG = '현재 회원앱 이용이 종료되었습니다. 이용 관련 문의는 센터로 연락해 주세요.';
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all = await api('adminPW1', { op: 'tall', full: true });
  const data = (all.all || all).data, td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), y = new Date(Date.parse(td) - 864e5).toISOString().slice(0, 10);
  // 회원앱 로그인이 있고 사용 중 수강권이 1개뿐인 회원 → 어제 날짜로 수강 중단(환불 없음) → 유예
  const target = seed.logins.map(l => l.clientId).find(cid => { const ps = all.passes.filter(p => p.clientId === cid); return ps.length === 1 && !ps[0].stop; });
  const pass = all.passes.find(p => p.clientId === target);
  const st = await api('adminPW1', { op: 'tpass', act: 'stop', clientId: target, id: pass._id, date: y, reason: '시험: 수강 종료', amount: 0 });
  ok(st.ok, '수강 중단 (환불 없음) ' + target + ' ' + (st.error || ''));
  const a0 = await api('adminPW1', { op: 'tapp', clientId: target });
  ok(a0.st === 'grace' && a0.end === y, '서버 상태 = 유예, 종료일 = 중단일 (' + a0.st + ' ' + a0.graceEnd + ')');
  const br = await chromium.launch(), errs = [];
  const page = async vp => { const pg = await br.newPage({ viewport: vp }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };

  // 1) 모바일 대표: 회원 정보 → 회원 앱 로그인 칸 안 '회원앱 관리' 한 줄 → 상세
  const m = await page({ width: 420, height: 900 });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  await m.evaluate(cid => info(people.findIndex(p => p._id === cid)), target);
  await m.waitForFunction(() => { const b = document.getElementById('appSt'); return b && b.textContent !== '확인 중'; }, null, { timeout: 10000 });
  const line = await m.locator('.account .appLine').innerText();
  ok(/회원앱 관리/.test(line) && /종료 유예/.test(line), '모바일 회원 정보: 회원앱 관리 한 줄 = ' + line.replace(/\s+/g, ' '));
  ok(await m.locator('.appLine').count() === 1, '한 줄만 추가 (중복 메뉴 없음)');
  await m.locator('.account .appLine').scrollIntoViewIfNeeded(); await m.screenshot({ path: '/tmp/e2e/access-m-info.png' });
  await m.click('.account .appLine'); await m.waitForSelector('.appAdmin', { timeout: 8000 });
  const pn = (await m.locator('#sheet').innerText()).replace(/\s+/g, ' ');
  ok(/유예 종료/.test(pn) && /정기 알림/.test(pn) && /대표 관리/.test(pn), '모바일 대표: 상태·유예 종료·정기 알림·대표 관리');
  await m.click('.appAdmin summary'); await m.screenshot({ path: '/tmp/e2e/access-m-panel.png' });
  // 대표 설정: 유예기간 칸
  await m.evaluate(() => { try { sheet.close(); } catch (e) {} settings(); }); await m.waitForSelector('.notifySet', { timeout: 10000 });
  ok(await m.locator('.notifySet select[name=grace]').count() === 1 && /회원앱 운영 설정/.test(await m.locator('.notifySet summary').innerText()), '대표 설정: 회원앱 운영 설정 · 유예기간 선택');

  // 2) 모바일 강사: 대표 관리 안 보임
  const own = await api('step1PW1', { op: 'tapp', act: 'list' });
  const sCid = own.list[0] && own.list[0].clientId;
  const s = await page({ width: 420, height: 900 });
  await s.goto(B + '/m/index.html'); await s.fill('#teamPw', 'step1PW1'); await s.click('#loginForm button');
  await s.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await s.waitForTimeout(500);
  await s.evaluate(cid => info(people.findIndex(p => p._id === cid)), sCid);
  await s.waitForSelector('.account .appLine'); await s.click('.account .appLine'); await s.waitForTimeout(1200);
  ok(await s.locator('.appAdmin').count() === 0 && /정기 알림/.test(await s.locator('#sheet').innerText()), '모바일 강사: 정기 알림만, 정지·유예 연장 없음');

  // 3) PC 대표: 상단 회원앱 탭 — 회원 누르면 같은 탭 안에 '회원앱 이용' (12-19: 과제 탭에서 옮김)
  const pc = await page({ width: 1400, height: 1000 });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.click('#tabs [data-v=app]'); await pc.waitForSelector('h2:has-text("회원앱")'); await pc.waitForSelector('[data-act=appOpen]', { timeout: 10000 });
  const rowTxt = await pc.locator('[data-act=appOpen][data-id="' + target + '"]').innerText();
  ok(/유예 중/.test(rowTxt) && !/종료 유예/.test(rowTxt) && rowTxt.includes(a0.graceEnd), 'PC 회원앱 현황: 유예 중·유예 종료일 표시 (12-21 PC 표기 \'유예 중\', 모바일은 서버 표기 그대로)');
  await pc.click('[data-act=appFilter][data-v=grace]'); await pc.waitForTimeout(300);
  ok(await pc.locator('[data-act=appOpen]').count() >= 1, 'PC 현황: 유예 필터');
  await pc.screenshot({ path: '/tmp/e2e/access-pc-list.png' });
  await pc.click('[data-act=appOpen][data-id="' + target + '"]'); await pc.waitForSelector('#appDetail h3:has-text("회원앱 이용")'); await pc.waitForSelector('[data-act=appNotify]', { timeout: 10000 });
  ok(await pc.locator('[data-act=appAsk][data-v=grace]').count() === 1, 'PC 대표: 유예 연장 버튼');
  await pc.locator('h3:has-text("회원앱 이용")').scrollIntoViewIfNeeded(); await pc.screenshot({ path: '/tmp/e2e/access-pc-detail.png' });

  // 4) 회원앱: 유예 안내 · 새 컨디션 막힘 안내
  const mem = seed.logins.find(l => l.clientId === target);
  const c = await page({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html'); await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
  await c.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => { try { d.close(); } catch (e) {} }));
  const gn = await c.locator('#graceNote').innerText().catch(() => '');
  const ge = a0.graceEnd, kd = Number(ge.slice(5, 7)) + '월 ' + Number(ge.slice(8, 10)) + '일';
  ok(gn === '수강이 종료되었어요. ' + kd + '까지 기존 운동 기록을 확인하실 수 있어요. 다시 함께하는 날을 기다릴게요 💛', '회원앱 홈 유예 안내: ' + gn);
  await c.screenshot({ path: '/tmp/e2e/access-club-grace.png' });
  const r = await c.evaluate(async () => { try { await capi({ op: 'cond', date: S.today, sleep: 5, fatigue: 5, stress: 5 }); return 'ok'; } catch (e) { return e.message; } });
  ok(r === 'APP_GRACE', '유예 중 새 컨디션 저장 막힘 (' + r + ')');
  ok(await c.evaluate(async () => { try { await capi({ op: 'tlessons' }); return true; } catch (e) { return false; } }), '유예 중 수업일지 조회 가능');

  // 5) 대표 정지 → 회원앱 다음 요청에서 종료 안내 · 로그인도 막힘 → 해제
  const so = await api('adminPW1', { op: 'tapp', act: 'set', clientId: target, stop: { on: true, why: '시험 정지' } });
  ok(so.st === 'manual', '대표 정지');
  await c.evaluate(() => load(false)); await c.waitForSelector('#loginScreen', { state: 'visible', timeout: 10000 });
  ok((await c.locator('#login-message').innerText()) === STOP_MSG, '회원앱: 기존 로그인으로 열면 종료 안내');
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit'); await c.waitForTimeout(1500);
  ok((await c.locator('#login-message').innerText()) === STOP_MSG, '회원앱: 다시 로그인해도 종료 안내');
  await c.screenshot({ path: '/tmp/e2e/access-club-stopped.png' });
  const un = await api('adminPW1', { op: 'tapp', act: 'set', clientId: target, stop: { on: false } });
  ok(un.st === 'grace' && un.log[0].by === 'admin', '정지 해제 → 다시 유예 · 이력');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  await br.close();
})().catch(e => { console.log('FAIL', e.message); process.exitCode = 1; process.exit(); });
