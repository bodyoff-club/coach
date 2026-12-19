// 회원 계정·링크 → 상단 '회원앱' 탭 이관 (12-19 진우님)
//  과제 탭 = 과제 체크표·등록된 과제·과제 추가 + 회원앱 탭 바로가기 1줄 (계정·이용·링크·오늘과제 문구 없음)
//  회원앱 탭 = 회원 선택 → 로그인 정보(발급·새 비밀번호·로그인 끄기) · 이용 상태(정지·해제·정기 알림) · 회원앱 주소 안내(복사·처음 등록 안내)
//  화면 크기: PC 1440 · 12.9" 패드 가로 1366 / 세로 1024 · 폰 390
//  실행: PROJ=demo-appacct<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-appacct.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async f => { for (let i = 0; i < 30; i++) { const A = await api('adminPW1', { op: 'all' }); const v = f(A.data); if (v) return v; await sleep(400); } return null; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await sleep(500); }
  const all0 = await api('adminPW1', { op: 'all' });
  const D0 = all0.data, td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const withCred = seed.logins[0].clientId;
  const noCred = D0.clients.find(c => !c.heldAsLead && !(D0.creds || []).some(r => r._id === c._id) && !seed.logins.some(l => l.clientId === c._id))._id;
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });

  // 1) 목록 '오늘 과제 앱 푸시': 글 복사·공유·구 링크 버튼 없음
  await pc.click('[data-act=toggleSend]'); await sleep(200);
  ok(await pc.locator('[data-act=copyToday],[data-act=sendToday],[data-act=copyLink],[data-act=mkLink]').count() === 0, '목록: 오늘 과제 글 복사·공유·링크 버튼 없음');
  ok(/오늘 과제 앱 푸시/.test(await pc.locator('.panel h3').first().innerText()), '목록: 앱 푸시 패널만 남음');
  await pc.click('[data-act=toggleSend]');

  // 2) 과제 탭 슬림화
  await pc.evaluate(id => openClient(id, 'task'), withCred); await pc.waitForSelector('h3:has-text("과제 체크표")');
  const h3 = await pc.locator('#main .panel h3').allInnerTexts();
  ok(!h3.some(x => /회원 로그인|회원앱 이용|고객 전용 링크|회원앱 주소/.test(x)), '과제 탭: 로그인·회원앱 이용·링크 패널 없음 (' + h3.join(' / ') + ')');
  ok(h3.includes('과제 체크표') && h3.includes('과제 추가'), '과제 탭: 체크표·과제 추가 있음');
  ok(await pc.locator('textarea.share').count() === 0 && await pc.locator('[data-act=credIssue],[data-act=credAsk],[data-act=appNotify],[data-act=appUrlSave]').count() === 0, '과제 탭: 계정·이용 컴포넌트가 숨김으로도 남지 않음 (DOM 0)');
  ok(await pc.locator('[data-act=appGo]').count() === 1, '과제 탭: 회원앱 탭 바로가기 1줄');
  ok(!(await pc.content()).includes('script.google.com/macros/s/AKfycbz51'), 'PC 화면에 구 script.google.com 링크 없음');

  // 3) 과제 등록·체크·수정 회귀
  await pc.fill('[data-d="task.name"]', 'E2E 브릿지'); await pc.click('[data-act=taskSave]'); await pc.waitForSelector('h3:has-text("등록된 과제")');
  const tk = await until(d => d.tasks.find(t => t.clientId === withCred && t.name === 'E2E 브릿지'));
  ok(!!tk, '과제 등록 → 서버 저장'); if (!tk) throw new Error('과제 저장 안 됨');
  await pc.click(`[data-act=tgl][data-task="${tk._id}"][data-date="${td}"]`); 
  ok(!!await until(d => d.tlogs.some(l => l.taskId === tk._id && l.date === td)), '과제 체크 → 서버 기록');
  await pc.click(`[data-act=taskEdit][data-id="${tk._id}"]`); await pc.fill('[data-d="task.name"]', 'E2E 브릿지 수정'); await pc.click('[data-act=taskSave]');
  ok(!!await until(d => d.tasks.some(t => t._id === tk._id && t.name === 'E2E 브릿지 수정')), '과제 수정 → 서버 반영');
  await pc.click('[data-act=editInfo]'); await sleep(200);
  const info = await pc.locator('.panel:has(h3:has-text("고객 정보 수정"))').innerText();
  ok(!/회원번호|비밀번호|링크|회원앱/.test(info), '고객 정보 수정란에 계정·링크 항목 없음');
  await pc.click('[data-act=editInfo]');

  // 4) 바로가기 → 회원앱 탭, 같은 회원 ID
  await pc.click('[data-act=appGo]'); await pc.waitForSelector('#appDetail h3:has-text("회원앱 이용")', { timeout: 15000 });
  await pc.waitForSelector('#appDetail [data-act=appNotify]', { timeout: 10000 });
  const nm = D0.clients.find(c => c._id === withCred).name;
  ok((await pc.locator('#appDetail h3').first().innerText()) === nm, '회원앱 탭: 같은 회원 열림 (' + nm + ')');
  ok(await pc.locator(`tr.sel[data-id="${withCred}"]`).count() === 1, '회원앱 탭: 목록에서 선택 표시');
  const det = await pc.locator('#appDetail').innerText();
  ok(/회원 로그인/.test(det) && /회원앱 이용/.test(det) && /회원앱 주소 안내/.test(det), '회원앱 탭: 로그인·이용 상태·주소 안내 한곳');
  const no = seed.logins[0].memberNo;
  ok(det.includes(String(no)), '로그인 정보: 회원번호 ' + no);
  const L = await pc.evaluate(() => [document.querySelectorAll('.appsplit > .panel')[0].getBoundingClientRect().left, document.getElementById('appDetail').getBoundingClientRect().left]);
  ok(L[1] > L[0] + 300, 'PC 1440: 목록 옆에 상세 (나란히)');
  await pc.screenshot({ path: '/tmp/e2e/appacct-pc.png' });
  await pc.evaluate(() => window.scrollTo(0, 300)); await sleep(300);
  ok(await pc.evaluate(() => document.getElementById('appDetail').getBoundingClientRect().top >= document.querySelector('header.top').getBoundingClientRect().bottom - 1), 'PC: 목록을 내려도 상세가 머리글 아래에 붙어 있음');
  await pc.evaluate(() => window.scrollTo(0, 0)); await sleep(200);

  // 5) 최신 주소 복사 + 처음 등록 안내
  const site = await pc.evaluate(() => SITE_URL);
  if (site) {
    await pc.click('[data-act=appSiteCopy]'); await sleep(200);
    ok((await pc.evaluate(() => navigator.clipboard.readText())) === site, '주소 복사 = 서버 회원앱 주소 ' + site);
    await pc.click('#appDetail [data-act=appGuideCopy]'); await sleep(200);
    const g = await pc.evaluate(() => navigator.clipboard.readText());
    ok(g.includes(site) && g.includes('회원번호: ' + no) && !/script\.google/.test(g), '처음 등록 안내 글: 최신 주소·회원번호, 구 링크 없음');
  } else ok(/회원앱 주소가 아직 없어요/.test(det), '주소 미설정 안내 (시험 서버 siteUrl 비어 있음)');

  // 6) 정기 알림 토글 · 정지 · 해제 (tapp, 같은 회원 ID)
  const nBefore = (await api('adminPW1', { op: 'tapp', clientId: withCred })).notify;
  await pc.click('#appDetail [data-act=appNotify]'); await sleep(1200);
  ok((await api('adminPW1', { op: 'tapp', clientId: withCred })).notify === !nBefore, '정기 알림 켜기/끄기 → 서버 반영');
  await pc.click('#appDetail [data-act=appNotify]'); await sleep(1200);
  await pc.click('#appDetail [data-act=appAsk][data-v=stop]'); await pc.fill('#appWhy', '시험 정지'); await pc.click('#appDetail [data-act=appStop]');
  await pc.waitForSelector('#appDetail [data-act=appUnstop]', { timeout: 10000 });
  let s = await api('adminPW1', { op: 'tapp', clientId: withCred }); ok(s.st === 'manual' && s.blocked, '정지 → 서버 manual');
  await pc.waitForFunction(id => { const r = document.querySelector(`tr[data-id="${id}"]`); return r && /정지/.test(r.innerText); }, withCred, { timeout: 10000 });
  ok(true, '정지 → 목록 상태도 바로 정지');
  await pc.click('#appDetail [data-act=appUnstop]'); await pc.waitForSelector('#appDetail [data-act=appAsk][data-v=stop]', { timeout: 10000 });
  s = await api('adminPW1', { op: 'tapp', clientId: withCred }); ok(!s.blocked, '해제 → 서버 정상');

  // 7) 미발급 회원: 발급 → 새 비밀번호 → 로그인 끄기 (op cred)
  await pc.fill('#appQ', D0.clients.find(c => c._id === noCred).name); await sleep(200);
  ok(await pc.locator('#appQ').evaluate(e => e === document.activeElement), '이름 검색: 입력 중 포커스 유지');
  await pc.click(`[data-act=appOpen][data-id="${noCred}"]`); await pc.waitForSelector('#appDetail [data-act=credIssue]', { timeout: 10000 });
  ok(/회원번호를 발급하면/.test(await pc.locator('#appDetail').innerText()), '미발급: 안내 글 대신 발급 안내');
  await pc.click('#appDetail [data-act=credIssue]'); await pc.waitForSelector('#appDetail [data-act=credCopy]', { timeout: 10000 });
  const box = await pc.locator('#appDetail').innerText(); const newNo = (box.match(/회원번호\s*\n?\s*(\w+)/) || [])[1];
  ok(!!newNo && /방금 발급한 로그인 정보/.test(box), '발급 → 회원번호·비밀번호 1회 표시 (' + newNo + ')');
  await pc.click('#appDetail [data-act=credCopy]'); await sleep(200);
  ok(/비밀번호: \w+/.test(await pc.evaluate(() => navigator.clipboard.readText())) && !/따로 안내받은/.test(await pc.evaluate(() => navigator.clipboard.readText())), '발급 직후 안내 글 복사 = 비밀번호 포함');
  await pc.waitForFunction(id => { const r = document.querySelector(`tr[data-id="${id}"]`); return r && !/미발급/.test(r.innerText); }, noCred, { timeout: 10000 });
  ok(true, '발급 → 목록 회원번호도 갱신');
  await pc.click('#appDetail [data-act=credAsk][data-v=reset]'); await pc.click('#appDetail [data-act=credReset]'); await sleep(1500);
  ok(/방금 발급한 로그인 정보/.test(await pc.locator('#appDetail').innerText()), '새 비밀번호 발급');
  await pc.click('#appDetail [data-act=credAsk][data-v=revoke]'); await pc.click('#appDetail [data-act=credRevoke]');
  await pc.waitForSelector('#appDetail [data-act=credIssue]', { timeout: 10000 });
  await pc.waitForFunction(id => { const r = document.querySelector(`tr[data-id="${id}"]`); return r && /미발급/.test(r.innerText); }, noCred, { timeout: 10000 });
  ok(true, '로그인 끄기 → 상세·목록 미발급');
  // 다른 회원으로 바꾸면 방금 비밀번호 상자는 따라가지 않아요
  await pc.fill('#appQ', ''); await sleep(200);
  await pc.click(`[data-act=appOpen][data-id="${withCred}"]`); await pc.waitForSelector('#appDetail [data-act=appNotify]', { timeout: 10000 });
  ok(!/방금 발급한/.test(await pc.locator('#appDetail').innerText()), '회원 바꾸면 이전 회원 비밀번호 상자 안 보임');
  await pc.click('[data-act=appClose]'); await sleep(200); ok(await pc.locator('#appDetail').count() === 0, '닫기');

  // 8) 화면 크기별: 회원 선택 → 상세가 화면에 보이고 가로 밀림 없음
  for (const [w, h, name, side] of [[1366, 1024, '12.9" 패드 가로', true], [1024, 1366, '12.9" 패드 세로', false], [390, 844, '폰', false]]) {
    await pc.setViewportSize({ width: w, height: h }); await sleep(200);
    await pc.click(`[data-act=appOpen][data-id="${withCred}"]`); await pc.waitForSelector('#appDetail [data-act=appNotify]', { timeout: 10000 }); await sleep(300);
    const g = await pc.evaluate(() => { const hb = document.querySelector('header.top').getBoundingClientRect().bottom, d0 = document.getElementById('appDetail').getBoundingClientRect(), d = { top: d0.top - hb, left: d0.left }, l = document.querySelector('.appsplit > .panel').getBoundingClientRect(); return { top: d.top, left: d.left, lleft: l.left, over: document.documentElement.scrollWidth - window.innerWidth, h: window.innerHeight }; });
    ok(g.top >= -2 && g.top < g.h - 100, name + ': 선택한 회원 상세가 머리글 아래 화면 안 (머리글과 간격 ' + Math.round(g.top) + ')');
    ok(g.over <= 1, name + ': 가로 밀림 없음 (' + g.over + ')');
    ok(side ? g.left > g.lleft + 300 : Math.abs(g.left - g.lleft) < 4, name + (side ? ': 나란히' : ': 위아래 (상세가 위)'));
    await pc.screenshot({ path: '/tmp/e2e/appacct-' + w + '.png', fullPage: false });
    await pc.click('[data-act=appClose]');
  }
  ok(!errs.length, '페이지 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
