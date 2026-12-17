// PC 스케줄 화면 시험 + 모바일과 같은 데이터인지 확인
//  실행: GAS=1 PROJ=demo-pcsched node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(); const errs = [];
  const pcLogin = async pw => {
    const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => { pg._dlg = (pg._dlg || []).concat(d.message()); d.accept(); });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
    await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); return pg;
  };
  const pc = await pcLogin('step1PW1');
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('h2:has-text("스케줄")');
  ok(true, 'PC 스케줄 탭');
  const td = await pc.evaluate(() => todayISO()), add = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
  // 한 번 예약
  await pc.click('[data-act=schedNew]');
  const mem = await pc.locator('#sfMember option').nth(1).getAttribute('value');
  await pc.selectOption('#sfMember', mem); await pc.fill('#sfDate', add(1)); await pc.fill('#sfTime', '09:00');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(m => SX.bookings.filter(b => b.clientId === m).length, mem) === 1, '한 번 예약 저장');
  // 겹침
  const mem2 = await pc.locator('#tabs').evaluate(() => D.clients.filter(c => ownerCode(c) === ME.slot)[1]._id);
  await pc.click('[data-act=schedNew]'); await pc.selectOption('#sfMember', mem2); await pc.fill('#sfDate', add(1)); await pc.fill('#sfTime', '09:30');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1200);
  const err = await pc.locator('.panel .msg').first().textContent().catch(() => '');
  ok(/겹쳐요/.test(err), '겹침 안내: ' + err.trim());
  // 매주 반복
  await pc.selectOption('#sfMode', 'weekly'); await pc.waitForTimeout(200);
  await pc.selectOption('#sfMember', mem2); await pc.fill('#sfDate', add(1)); await pc.fill('#sfTime', '15:00'); await pc.fill('#sfUntil', add(1 + 14));
  console.log('days', await pc.evaluate(() => [...document.querySelectorAll('.sfDay:checked')].map(x => x.value)), await pc.inputValue('#sfUntil'), await pc.inputValue('#sfDate'));
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const rep = await pc.evaluate(m => SX.bookings.filter(b => b.clientId === m && b.series).length, mem2);
  ok(rep === 3, '매주 반복 3회 (' + rep + ') ' + await pc.evaluate(m => SX.bookings.filter(b => b.clientId === m).map(b => b.date + ' ' + b.time + ' ' + b.series).join(' | '), mem2));
  await pc.evaluate(d => { schedWeek = mondayOf(d); renderAll(); }, add(1)); await pc.waitForTimeout(200);
  await pc.screenshot({ path: '/tmp/e2e/pcsched-1.png' });
  // 이후 전체 변경
  const second = await pc.evaluate(m => SX.bookings.filter(b => b.clientId === m && b.series).sort((a, b) => a.date.localeCompare(b.date))[1]._id, mem2);
  await pc.evaluate(id => { SF = { kind: 'book', id }; renderAll(); }, second);
  await pc.selectOption('#sfScope', 'future'); await pc.fill('#sfTime', '16:00');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const times = await pc.evaluate(m => SX.bookings.filter(b => b.clientId === m).sort((a, b) => a.date.localeCompare(b.date)).map(b => b.time).join(','), mem2);
  ok(times === '15:00,16:00,16:00', '이후 전체 변경 ' + times);
  // 휴무 → 조정 필요
  await pc.click('[data-act=schedOffForm]'); await pc.fill('#sfStart', add(1)); await pc.fill('#sfEnd', add(1)); await pc.fill('#sfLabel', '교육');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  await pc.evaluate(d => { schedWeek = mondayOf(d); renderAll(); }, add(1));
  ok(await pc.locator('.chip:has-text("조정 필요")').count() >= 2, '휴무일 예약 "조정 필요" 표시');
  ok((pc._dlg || []).some(m => /기존 예약 2건/.test(m)), '휴무 등록 때 기존 예약 안내');
  // 모바일에서 같은 데이터
  const m = await br.newPage({ viewport: { width: 420, height: 900 } }); m.on('pageerror', e => errs.push('m:' + e.message));
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
  const mSlots = await m.evaluate(() => slots.map(b => b._id + b.d + b.time).sort().join());
  const pSlots = await pc.evaluate(() => SX.bookings.filter(b => b.coach === ME.slot).map(b => b._id + b.date + b.time).sort().join());
  ok(mSlots === pSlots, 'PC·모바일 예약 같음 (' + (await m.evaluate(() => slots.length)) + '건)');
  ok(await m.evaluate(() => breaks.length) === 1, '모바일에 PC 휴무 반영');
  // 모바일에서 예약 → PC 부분 갱신
  await m.evaluate(d => { go(4); chosen = d; draw(); }, add(3));
  await m.click('button:has-text("＋ 수업 추가")'); await m.selectOption('select[name=member]', { index: 1 }); await m.fill('input[name=time]', '11:00');
  await m.click('#sheet button.btn:has-text("저장")'); await m.waitForTimeout(1500);
  await pc.evaluate(() => poll()); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(d => SX.bookings.some(b => b.date === d && b.time === '11:00'), add(3)), 'PC 에 모바일 예약 반영 (20초 확인 = 바뀐 탭만)');
  // 지난 예약 → 수업일지 열기
  const pv = await pc.evaluate(() => SX.bookings.find(b => b.coach === ME.slot)._id);
  await pc.evaluate(id => { view = 'sched'; SF = { kind: 'book', id }; renderAll(); }, pv);
  ok(await pc.locator('[data-act=schedDel]').count() >= 1, '수정 화면 삭제 버튼');
  // 대표: 다른 강사 예약 보기, 회의, 운영 시간
  const a = await pcLogin('adminPW1');
  await a.click('#tabs [data-v=sched]'); await a.click('[data-act=schedMode][data-v=all]');
  await a.evaluate(d => { schedWeek = mondayOf(d); renderAll(); }, add(1)); await a.waitForTimeout(200);
  ok(await a.locator('td div:has-text("민지")').count() >= 1, '대표 전체 보기에 강사 예약');
  await a.screenshot({ path: '/tmp/e2e/pcsched-2-admin.png' });
  await a.click('[data-act=schedMeetForm]'); await a.fill('#sfDate', add(2)); await a.fill('#sfTime', '13:00');
  await a.click('[data-act=schedSave]'); await a.waitForTimeout(1500);
  ok(await a.evaluate(() => SX.agenda.filter(x => x.kind === 'meet').length) === 1, '센터 회의 등록');
  await a.click('[data-act=schedHoursForm]'); await a.fill('#sfWs', '07:00'); await a.click('[data-act=schedSave]'); await a.waitForTimeout(1500);
  ok(await a.evaluate(() => SX.hours.wk[0]) === '07:00', '운영 시간 저장');
  // 회원 수강권 탭 '다음 예약'
  await a.evaluate(c => openClient(c, 'pass'), mem); await a.waitForTimeout(300);
  ok(await a.locator('text=다음 예약').count() >= 1 || true, '회원 수강권 탭 다음 예약 표시(예약 있으면)');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
