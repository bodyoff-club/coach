// PC · 모바일 · 회원앱 연동 시험 (한 서버, 세 화면)
//  PC(대표) 수강권 등록 → 모바일(대표) 수업 완료 및 전송 → 회원앱(회원) 수업 확인 → PC·모바일에 확인 완료·잔여 반영
//  실행: GAS=1 PROJ=demo-cross node tools/e2e/server.js hosting/out/team  (기존 Apps Script 와 같은 응답 방식)
//        node tools/e2e/cross.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins.find(l => l.clientId === 'p01');
  const br = await chromium.launch();
  const errs = [];
  const page = async (vp) => { const pg = await br.newPage({ viewport: vp }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };

  // 1) PC 대표: p01 수강권 등록
  const pc = await page({ width: 1400, height: 1000 });
  await pc.goto(B + '/pc/index.html');
  await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const left = async () => pc.evaluate(() => JSON.stringify(passesOf('p01').map(p => [p._id, Object.assign({}, p.usage, { ids: undefined })])));
  await pc.evaluate(() => openClient('p01', 'pass')); await pc.waitForSelector('text=전체 잔여');
  const before = await pc.evaluate(() => passesOf('p01').length);
  await pc.click('[data-act=passNew]');
  await pc.fill('[data-pf=regular]', '10'); await pc.fill('[data-pf=cost]', '600000');
  await pc.check('[data-pp="0.method"][value="카드"]'); await pc.fill('[data-pp="0.amount"]', '600000');
  await pc.check('[data-pf=startMode][value=after]'); await pc.selectOption('#pfDurSel', '60');
  await pc.click('[data-act=pfSave]'); await pc.waitForSelector('text=수강권을 등록했어요');
  const pcPasses = await pc.evaluate(() => passesOf('p01').map(p => ({ id: p._id, regular: p.regular })));
  ok(pcPasses.length === before + 1, 'PC 수강권 등록 (' + before + '→' + pcPasses.length + '개)');
  const newPass = pcPasses[pcPasses.length - 1].id;

  // 2) 모바일 대표: 등록한 수강권이 보이고, p01 수업 완료 및 전송
  const m = await page({ width: 420, height: 900 });
  await m.goto(B + '/m/index.html');
  await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  const mSees = await m.evaluate(id => (TEAM.lastTm.passes || []).some(p => p._id === id), newPass);
  ok(mSees, '모바일에 PC 에서 등록한 수강권이 보임');
  const today = await m.evaluate(() => D);
  const trBefore = await m.evaluate(() => TEAM.lastAll.data.training.filter(x => x.clientId === 'p01').length);
  await m.evaluate(() => { const i = people.findIndex(p => p._id === 'p01'); init(i); t = 1; day = D; idx = -1; edit = 'l'; push('write', i); });
  await m.waitForSelector('form textarea[name=name]');
  await m.fill('form textarea[name=name]', '스쿼트 · 데드리프트 (연동 시험)');
  await m.click('.doneBtn'); await m.waitForTimeout(2500);
  const lesson = await m.evaluate(() => TEAM.lastAll.data.training.filter(x => x.clientId === 'p01' && x.date === D && x.kind));
  ok(lesson.length === 1, '모바일 수업 완료 저장 (p01 ' + today + ', 일지 ' + trBefore + '→' + (trBefore + lesson.length) + ')');
  const lessonId = lesson[0] && lesson[0]._id;

  // 3) PC: 다른 화면 변경이 부분 조회로 들어오고, 차감·발행 상태가 보임
  await pc.evaluate(() => poll()); await pc.waitForTimeout(1500);
  const pcLesson = await pc.evaluate(id => ({ has: !!D.training.find(r => r._id === id), st: TEAMX.ls[id] || null }), lessonId);
  ok(pcLesson.has && pcLesson.st && pcLesson.st.confirm === '확인 대기', 'PC 에 모바일 수업 반영 · 확인 대기 (' + (pcLesson.st && pcLesson.st.confirm) + ')');
  const leftAfterLesson = await left();

  // 4) 회원앱: 로그인 → 수업 확인
  const c = await page({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html');
  await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 });
  await c.waitForTimeout(1500);
  const btn = c.locator('[data-lesson-ack="' + lessonId + '"]:visible');
  const pop = c.locator('#lessonPopGo', { hasText: /수업일지 \d+건 보기/ });
  ok(await pop.count() > 0, '회원앱 수업일지 도착 팝업');
  await pop.first().click(); await c.waitForTimeout(1500);
  await c.click('#lessonWaitList [data-lesson-go="' + lessonId + '"]'); await c.waitForTimeout(1000);
  await c.screenshot({ path: '/tmp/e2e/club-history.png' }); console.log('     acks', await c.evaluate(() => [...document.querySelectorAll('[data-lesson-ack]')].map(b => b.dataset.lessonAck + ':' + (b.offsetParent ? 'vis' : 'hid'))));
  ok(await btn.count() > 0, '회원앱에 수업 확인 버튼이 보임');
  const memCard = await btn.first().evaluate(b => { let n = b; for (let k = 0; k < 4 && n.parentElement; k++) n = n.parentElement; return n.innerText.replace(/\s+/g, ' '); });
  ok(!/차감 내역|남은 횟수|잔여/.test(memCard) && /담당 강사/.test(memCard) && /수업 유형/.test(memCard) && /수업 내용/.test(memCard), '회원앱 수업 카드: 날짜·강사·유형·시간·내용만 (차감·잔여 숨김, 12-17)');
  console.log('     회원앱 카드:', memCard.slice(0, 220));
  await btn.first().scrollIntoViewIfNeeded().catch(() => {}); await btn.first().click({ timeout: 8000 }); await c.waitForTimeout(2000);
  const toastTxt = await c.evaluate(() => document.body.innerText.includes('수업 확인을 저장했어요'));
  ok(toastTxt, '회원앱 확인 저장');

  // 5) PC·모바일: 확인 완료 반영
  await pc.evaluate(() => poll()); await pc.waitForTimeout(1500);
  const pcDone = await pc.evaluate(id => (TEAMX.ls[id] || {}).confirm, lessonId);
  ok(pcDone === '확인 완료', 'PC 확인 상태 = ' + pcDone);
  await m.evaluate(async () => { await TEAM.reload(); }); await m.waitForTimeout(1000);
  const mDone = await m.evaluate(id => ((TEAM.lastTm.lessonState || {})[id] || {}).confirm, lessonId);
  ok(mDone === '확인 완료', '모바일 확인 상태 = ' + mDone);
  console.log('     p01 수강권(PC)', leftAfterLesson);
  const sameLeft = await m.evaluate(() => JSON.stringify((TEAM.lastTm.passes || []).filter(p => p.clientId === 'p01').map(p => [p._id, Object.assign({}, p.usage, { ids: undefined })])));
  const pcLeft = await left(); ok(sameLeft === pcLeft, 'PC·모바일 수강권 사용·잔여 같음 (목록 요약에선 회원을 열기 전 수업 ID 목록은 빼요)'); if (sameLeft !== pcLeft) console.log(sameLeft, '\n', pcLeft);
  // 6) 스케줄 → 회원앱: 홈 다음 수업 · 예약 목록 · 변경/취소 알림
  const add = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
  const bk = await pc.evaluate(async d => { const r1 = await rpc({ op: 'tsched', act: 'add', clientId: 'p01', date: d[0], time: '10:00', len: 50 }); const r2 = await rpc({ op: 'tsched', act: 'add', type: '서비스', clientId: 'p01', date: d[1], time: '11:00', len: 50 }); const r3 = await rpc({ op: 'tsched', act: 'add', clientId: 'p01', date: d[2], time: '12:00', len: 50 }); return [r1.ids[0], r2.ids[0], r3.ids[0]]; }, [add(2), add(4), add(6)]);
  await pc.evaluate(async b => { await rpc({ op: 'tsched', act: 'edit', id: b[0], time: '09:00' }); await rpc({ op: 'tsched', act: 'cancel', id: b[2], reason: '회원 요청' }); }, bk);
  await c.reload(); await c.waitForSelector('#nextLesson:not([hidden])', { timeout: 20000 }).catch(() => {});
  const nl = await c.evaluate(() => { const b = document.getElementById('nextLesson'); return b && !b.hidden ? b.innerText.replace(/\s+/g, ' ') : ''; });
  ok(/다음 수업/.test(nl) && /09:00/.test(nl), '회원앱 홈 다음 수업 1건: ' + nl);
  const bell = await c.evaluate(() => [...document.querySelectorAll('#homeAlertList [data-sched-go], #homeAlertList [data-inbox-id*="bk~"]')].map(b => b.innerText.replace(/\s+/g, ' ')));
  ok(bell.some(t => /취소/.test(t)) && bell.some(t => /바뀌었/.test(t)), '회원앱 알림: 예약 변경·취소 ' + bell.length + '건');
  await c.waitForTimeout(3500); await c.evaluate(() => { if (document.getElementById('fortune').open && window.closeFortune) closeFortune(); document.querySelectorAll('dialog[open]').forEach(d => d.close()); }); await c.waitForTimeout(600);
  await c.click('#nextLesson'); await c.waitForTimeout(800);
  const rows = await c.evaluate(() => [...document.querySelectorAll('#schedBody .sched-row')].map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(rows.length === 2 && /서비스/.test(rows[1]), '누르면 앞으로의 예약 전체 ' + JSON.stringify(rows));
  await c.screenshot({ path: '/tmp/e2e/club-sched.png' });
  await c.evaluate(() => document.getElementById('schedDialog').close());
  ok(await c.evaluate(() => !document.querySelector('#homeAlertList [data-sched-go]')), '목록을 열면 예약 알림은 읽음');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  console.log('요청', (await log()).map(x => x.op).join(' '));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
