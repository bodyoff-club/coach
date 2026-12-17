// [12-18 진우님] 강사 계정·강사 설정 화면 시험: 대표 강사 설정 표(등록한 강사만) · ＋ 강사 추가(강사 N) · 임시 비밀번호 첫 로그인 변경 · 본인 이름/비밀번호 변경 · 이름이 모든 화면에 같게 · PC 설정
//  실행: PLATFORM=1 PROJ=demo-acc<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/accounts.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const txt = async (pg, sel) => (await pg.locator(sel).innerText()).replace(/\s+/g, ' ');
require('fs').mkdirSync('/tmp/e2e', { recursive: true });
(async () => {
  let seed = null; for (let i = 0; i < 60 && !seed; i++) { try { seed = JSON.parse(await (await fetch(B + '/seed')).text()); } catch (e) { seed = null; } if (!seed) await new Promise(r => setTimeout(r, 500)); }
  ok(!!seed, '가상 데이터 준비');
  const br = await chromium.launch(), errs = [];
  const page = async vp => { const pg = await br.newPage({ viewport: vp }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };
  const mLogin = async (pg, pw) => { await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', pw); await pg.click('#loginForm button'); await pg.waitForFunction(() => (window.TEAM && TEAM.lastAll) || document.getElementById('forcePass') || document.querySelector('#loginForm .warn'), null, { timeout: 20000 }); await pg.waitForTimeout(400); };

  // 1) 모바일 대표: 설정 메뉴 · 강사 설정 표 (등록한 강사만)
  const m = await page({ width: 420, height: 900 });
  await mLogin(m, 'adminPW1');
  await m.evaluate(() => accountMenu());
  const menu = await txt(m, '#sheet');
  ok(/내 계정/.test(menu) && /강사 설정/.test(menu) && /로그아웃/.test(menu), '대표 설정 메뉴: 내 계정 · 강사 설정 · 로그아웃');
  await m.evaluate(() => settings()); await m.waitForSelector('.staffTable', { timeout: 10000 });
  const tb = await txt(m, '.staffTable');
  ok(/강사 구분 이름 상태/.test(tb), '표 머리: 강사 구분 · 이름 · 상태');
  ok(/대표 대표 사용 중/.test(tb) && /강사 1 민지 사용 중/.test(tb) && /강사 2 준호 사용 중/.test(tb), '대표 · 강사 1 민지 · 강사 2 준호 (' + tb + ')');
  ok(/강사 3 체험PT/.test(tb) && !/강사 4|강사 5|예비|스탭|빈 자리/.test(tb), '빈 예비 자리·스탭 명칭 없음, 번호는 빈칸 없이 1·2·3');
  ok(/＋ 강사 추가/.test(tb), '＋ 강사 추가 줄');
  await m.screenshot({ path: '/tmp/e2e/acc-m-staff.png' });

  // 2) ＋ 강사 추가 → 강사 3 · 임시 비밀번호
  await m.evaluate(() => addStaffForm());
  ok(/강사 4\(으\)로 등록/.test(await txt(m, '#sheet')), '추가 화면: 다음 번호 강사 4 안내');
  await m.fill('#sheet input[name=alias]', '민지'); await m.fill('#sheet input[name=pw]', 'temp-3333'); await m.click('#sheet form .btn'); await m.waitForTimeout(800);
  ok(/이미 다른 강사가 쓰는 이름/.test(await txt(m, '#newStaffWarning')), '같은 이름은 막아요');
  await m.fill('#sheet input[name=alias]', '서연'); await m.click('#sheet form .btn');
  await m.waitForFunction(() => { const t = document.querySelector('.staffTable'); return t && /서연/.test(t.textContent); }, null, { timeout: 15000 });
  const tb2 = await txt(m, '.staffTable');
  ok(/강사 4 서연 사용 중 · 임시 비밀번호/.test(tb2), '강사 4 서연 · 임시 비밀번호 상태');
  await m.screenshot({ path: '/tmp/e2e/acc-m-added.png' });

  // 3) 대표가 강사 2 이름 변경 → 모바일 담당 표시
  await m.evaluate(() => staffDetail(TEAM.slotList.findIndex(x => x.code === 'staff2')));
  const det = await txt(m, '#sheet');
  ok(/급여 설정/.test(det) && /비밀번호 초기화/.test(det) && /권한 중지/.test(det), '강사 상세: 이름 · 비밀번호 초기화 · 급여 설정 · 권한 중지');
  await m.screenshot({ path: '/tmp/e2e/acc-m-detail.png' });
  await m.fill('#sheet input[name=alias]', '지훈'); await m.click('#sheet form .btn');
  await m.waitForFunction(() => { const t = document.querySelector('.staffTable'); return t && /지훈/.test(t.textContent); }, null, { timeout: 15000 });
  const cap = await m.evaluate(() => staffCaption(TEAM.codes.indexOf('staff2')));
  ok(cap === '지훈', '담당 강사 표시 = 등록한 이름만 (' + cap + ')');

  // 4) 새 강사: 임시 비밀번호 로그인 → 새 비밀번호부터
  const n = await page({ width: 420, height: 900 });
  await mLogin(n, 'temp-3333');
  ok(await n.locator('#forcePass').count() === 1, '임시 비밀번호 로그인 → 비밀번호 변경 화면');
  await n.screenshot({ path: '/tmp/e2e/acc-m-force.png' });
  await n.fill('#forcePass input[name=np]', 'seoyeon-1234'); await n.fill('#forcePass input[name=np2]', 'seoyeon-9999'); await n.click('#forcePass .btn');
  ok(/확인이 달라요/.test(await txt(n, '#forcePass .warn')), '새 비밀번호 확인 불일치 안내');
  await n.fill('#forcePass input[name=np2]', 'seoyeon-1234'); await n.click('#forcePass .btn');
  await n.waitForFunction(() => !document.getElementById('forcePass') && window.TEAM && TEAM.lastAll && !document.querySelector('nav').hidden, null, { timeout: 20000 });
  ok(await n.evaluate(() => crew[TEAM.codes.indexOf(TEAM.slot)]) === '서연', '새 비밀번호로 바로 시작 · 이름 서연');
  ok((await api('temp-3333', { op: 'tall' })).error === 'BAD_PASS' && (await api('seoyeon-1234', { op: 'tall' })).ok, '임시 비밀번호 무효 · 새 비밀번호 로그인');

  // 5) 강사 본인: 내 계정에서 이름·비밀번호 변경
  const s = await page({ width: 420, height: 900 });
  await mLogin(s, 'staff2PW1');
  await s.evaluate(() => accountMenu());
  ok(!/강사 설정/.test(await txt(s, '#sheet')), '강사 메뉴엔 강사 설정 없음');
  await s.evaluate(() => myAccount());
  ok(await s.inputValue('#sheet input[name=alias]') === '지훈', '내 계정 이름 = 대표가 바꾼 이름');
  await s.fill('#sheet input[name=cur]', 'wrong-pass'); await s.fill('#sheet input[name=np]', 'jihoon-2026'); await s.fill('#sheet input[name=np2]', 'jihoon-2026');
  await s.click('#sheet form:nth-of-type(2) .btn'); await s.waitForTimeout(800);
  ok(/현재 비밀번호가 맞지 않아요/.test(await txt(s, '#myPassWarn')), '현재 비밀번호 틀림 안내');
  await s.screenshot({ path: '/tmp/e2e/acc-m-mypass.png' });
  await s.fill('#sheet input[name=cur]', 'staff2PW1'); await s.click('#sheet form:nth-of-type(2) .btn'); await s.waitForTimeout(1200);
  ok((await api('jihoon-2026', { op: 'tall' })).ok && (await api('staff2PW1', { op: 'tall' })).error === 'BAD_PASS', '본인 비밀번호 변경 완료');
  ok(await s.evaluate(() => TEAM.pass) === 'jihoon-2026', '이 기기는 새 비밀번호로 계속 사용');
  await s.evaluate(() => myAccount()); await s.fill('#sheet input[name=alias]', '지훈쌤'); await s.click('#sheet form:nth-of-type(1) .btn'); await s.waitForTimeout(1500);
  const mine = await api('jihoon-2026', { op: 'tall', full: true });
  ok(mine.all.me.name === '지훈쌤' && mine.me.alias === '지훈쌤', '강사가 바꾼 이름이 서버 이름(PC·검사자·회원앱 공통)');

  // 6) PC 대표: 담당 탭 · 설정 → 내 계정 · 강사 설정
  const p = await page({ width: 1280, height: 900 });
  await p.goto(B + '/pc/index.html'); await p.fill('#pw', 'adminPW1'); await p.click('[data-act=login]');
  await p.waitForFunction(() => typeof SLOT_LIST !== 'undefined' && SLOT_LIST.length > 1, null, { timeout: 20000 });
  const tabs = await p.evaluate(() => SLOT_LIST.map(x => x.name).join(','));
  ok(/지훈쌤/.test(tabs) && /서연/.test(tabs) && /민지/.test(tabs) && !/스탭/.test(tabs), '담당자 탭 = 등록한 이름 (' + tabs + ')');
  ok(await p.evaluate(() => exName({ examiner: '스탭2' })) === '지훈쌤', '예전 검사자 기록 "스탭2" → 지금 이름으로 표시');
  await p.click('[data-act=nav][data-v=set]'); await p.waitForSelector('#myAlias');
  await p.waitForFunction(() => /서연/.test(document.querySelector('main').textContent) && /＋ 강사 추가/.test(document.querySelector('main').textContent), null, { timeout: 10000 });
  const pt = (await p.locator('main table.grid').first().innerText()).replace(/\s+/g, ' ');
  ok(/강사 1 민지/.test(pt) && /강사 2 지훈쌤/.test(pt) && /강사 4 서연 사용 중/.test(pt) && !/강사 5|스탭/.test(pt), 'PC 강사 설정 표 (' + pt.slice(0, 160) + ')');
  await p.screenshot({ path: '/tmp/e2e/acc-pc-set.png', fullPage: true });
  await p.click('tr[data-act=slotOpen][data-id=' + mine.me.slot + ']');
  await p.fill('#slPass', 'reset-2222'); await p.click('[data-act=slotReset]');
  await p.waitForFunction(() => /지훈쌤\s*사용 중 · 임시 비밀번호/.test(document.querySelector('main').textContent), null, { timeout: 15000 });
  ok(true, 'PC 비밀번호 초기화 → 임시 비밀번호 상태');
  ok((await api('jihoon-2026', { op: 'tall' })).error === 'BAD_PASS' && (await api('reset-2222', { op: 'tall' })).mustChangePass === true, '초기화 뒤 예전 비밀번호 무효 · 변경 안내');

  // 7) PC 강사: 임시 비밀번호 → 변경 화면 → 설정 탭엔 내 계정만
  const q = await page({ width: 1280, height: 900 });
  await q.goto(B + '/pc/index.html'); await q.fill('#pw', 'reset-2222'); await q.click('[data-act=login]');
  await q.waitForSelector('[data-act=pwForce]', { timeout: 20000 });
  await q.screenshot({ path: '/tmp/e2e/acc-pc-force.png' });
  await q.fill('#fpNew', 'jihoon-3030'); await q.fill('#fpNew2', 'jihoon-3030'); await q.click('[data-act=pwForce]');
  await q.waitForSelector('[data-act=nav][data-v=set]', { timeout: 15000 });
  await q.click('[data-act=nav][data-v=set]'); await q.waitForSelector('#myAlias');
  const qs = await q.locator('main').innerText();
  ok(/내 계정/.test(qs) && !/강사 설정/.test(qs) && !/상태 색 기준/.test(qs), 'PC 강사 설정 탭 = 내 계정만');
  ok(await q.inputValue('#myAlias') === '지훈쌤', 'PC 내 계정 이름');
  ok((await api('jihoon-3030', { op: 'tall' })).ok, 'PC 에서 바꾼 새 비밀번호로 로그인');

  // 8) 기존 데이터: 담당 회원 그대로
  const all = await api('adminPW1', { op: 'tall', full: true });
  const owners = all.all.data.clients.reduce((o, c) => { o[c.owner] = (o[c.owner] || 0) + 1; return o; }, {});
  ok(owners.staff2 > 0 && owners.step1 > 0, '담당 회원 연결 그대로 ' + JSON.stringify(owners));
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.log('FAIL 예외 ' + e.stack); process.exitCode = 1; });
