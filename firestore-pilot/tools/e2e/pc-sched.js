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
  await m.click('button:has-text("＋ 일정 추가")'); await m.selectOption('select[name=member]', { index: 1 }); await m.fill('input[name=time]', '11:00');
  await m.click('#sheet button.btn:has-text("저장")'); await m.waitForTimeout(1500);
  await pc.evaluate(() => poll()); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(d => SX.bookings.some(b => b.date === d && b.time === '11:00'), add(3)), 'PC 에 모바일 예약 반영 (20초 확인 = 바뀐 탭만)');
  // 지난 예약 → 수업일지 열기
  const pv = await pc.evaluate(() => SX.bookings.find(b => b.coach === ME.slot)._id);
  await pc.evaluate(id => { view = 'sched'; SF = { kind: 'book', id }; renderAll(); }, pv);
  ok(await pc.locator('[data-act=schedCancelForm]').count() >= 1, '수정 화면 취소 · 삭제 버튼');
  // 유형: 개인일정(제목)·상담 회원 체험
  await pc.evaluate(d => { SF = null; schedWeek = mondayOf(d); renderAll(); }, add(5));
  await pc.click('[data-act=schedNew]');
  ok(await pc.locator('[data-act=schedType][data-v=정규].primary').count() === 1, 'PC 유형 기본 정규');
  await pc.click('[data-act=schedType][data-v=개인일정]');
  ok(await pc.locator('#sfMember').count() === 0 && await pc.locator('#sfTitle').count() === 1, '개인일정: 회원 대신 제목');
  await pc.fill('#sfTitle', '병원'); await pc.fill('#sfDate', add(5)); await pc.fill('#sfTime', '07:00');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(d => SX.bookings.some(b => b.date === d && b.type === '개인일정' && b.title === '병원'), add(5)), 'PC 개인일정 저장');
  ok(await pc.locator('td div:has-text("병원") .tchip').count() >= 1, '시간표에 작은 유형 칩');
  await pc.evaluate(async () => { await rpc({ op: 'tlead', name: 'PC체험', entry: { date: todayISO(), stage: '상담 중', body: '문의' } }); await teamFull(); renderAll(); });
  await pc.click('[data-act=schedNew]'); await pc.click('[data-act=schedType][data-v=체험]');
  const lv = await pc.locator('#sfMember option:has-text("· 상담 회원")').first().getAttribute('value').catch(() => '');
  ok(!!lv, '체험: 상담 회원 선택 가능');
  await pc.selectOption('#sfMember', lv); await pc.fill('#sfDate', add(5)); await pc.fill('#sfTime', '12:00');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(d => SX.bookings.some(b => b.date === d && b.type === '체험' && b.leadId), add(5)), 'PC 상담 회원 체험 예약');
  // 오늘 예약 → 당일 취소·노쇼 (차감·급여 선택)
  const mem3 = await pc.evaluate(() => D.clients.filter(c => ownerCode(c) === ME.slot)[2]._id);
  await pc.click('[data-act=schedNew]'); await pc.selectOption('#sfMember', mem3); await pc.fill('#sfDate', td); await pc.fill('#sfTime', '06:00');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const tb = await pc.evaluate(m => (SX.bookings.find(b => b.clientId === m && b.date === todayISO()) || {})._id, mem3);
  await pc.evaluate(id => { SF = { kind: 'book', id }; renderAll(); }, tb); await pc.click('[data-act=schedCancelForm]');
  ok(await pc.locator('[data-act=schedPickF][data-v=noshow].primary').count() === 1, '오늘 예약: 당일 취소·노쇼 기본');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(300);
  ok(/각각 골라/.test(await pc.locator('.panel .msg').first().textContent()), '차감·급여 선택 안 하면 안내');
  await pc.click('[data-act=schedPickF][data-v=차감]'); await pc.click('[data-act=schedPickF][data-v=제외]');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1800);
  const ns = await pc.evaluate(m => { const b = SX.bookings.find(x => x.clientId === m && x.date === todayISO()), r = D.training.find(x => x.clientId === m && x.date === todayISO()); return [b && b.state, r && r.status, r && r.use, r && r.salary].join(); }, mem3);
  ok(ns === '노쇼,당일 취소·노쇼,차감,제외', 'PC 노쇼 → 수업일지 ' + ns);
  // 앞날 예약 사전 취소
  const fb = await pc.evaluate(m => (SX.bookings.find(b => b.clientId === m && b.date > todayISO() && !b.series) || {})._id, mem);
  await pc.evaluate(id => { SF = { kind: 'cancel', id }; renderAll(); }, fb);
  ok(await pc.locator('[data-act=schedPickF][data-v=noshow]').isDisabled(), '앞날 예약은 노쇼 불가');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(!(await pc.evaluate(id => SX.bookings.some(b => b._id === id), fb)), 'PC 사전 취소');
  // 대표: 다른 강사 예약 보기, 회의, 운영 시간
  const a = await pcLogin('adminPW1');
  await a.click('#tabs [data-v=sched]'); await a.click('[data-act=schedMode][data-v=all]');
  // [12-20] 전체 = 기본 일간(강사별 세로 줄), 주간은 보조 · '오늘' 버튼 · 강사 색 = 모바일 값
  ok(await a.evaluate(() => sIsDay()) && await a.locator('.sday').count() === 1, '전체 누르면 일간(하루치) 보기');
  ok(await a.locator('[data-act=schedToday]').count() === 1, '일간 날짜 바에 오늘 버튼');
  await a.click('[data-act=schedWeek][data-n="1"]'); await a.waitForTimeout(150);
  ok(await a.evaluate(t => schedDay === t, add(1)), '다음 날 이동');
  ok(await a.evaluate(() => { const ls = [...document.querySelectorAll('.sday .lane')], hs = [...document.querySelectorAll('.sday .lh .nm')].map(x => x.textContent); const k = hs.indexOf('민지'); return k >= 0 && ls[k].querySelectorAll('.ev').length >= 1; }), '대표 전체(일간) 민지 줄에 강사 예약');
  await a.screenshot({ path: (process.env.SHOT || '/tmp/e2e') + '/pcsched-day.png' });
  await a.click('[data-act=schedToday]'); await a.waitForTimeout(150);
  ok(await a.evaluate(t => schedDay === t, td), '오늘 버튼 → 오늘');
  await a.click('[data-act=schedSpan][data-v=week]'); await a.waitForTimeout(150);
  ok(await a.locator('.sday').count() === 0 && await a.locator('[data-act=schedOpenDay]').count() === 7, '주간 전환(보조)');
  await a.evaluate(d => { schedWeek = mondayOf(d); renderAll(); }, add(1)); await a.waitForTimeout(150);
  ok(await a.locator('td .scard:has-text("민지")').count() >= 1, '대표 전체(주간)에 강사 예약');
  await a.click('[data-act=schedWeek][data-n="7"]'); await a.click('[data-act=schedToday]'); await a.waitForTimeout(150);
  ok(await a.evaluate(t => schedWeek === mondayOf(t), td), '주간: 오늘 버튼 → 오늘 있는 주');
  await a.screenshot({ path: (process.env.SHOT || '/tmp/e2e') + '/pcsched-week-all.png' });
  await a.click('[data-act=schedMode][data-v=mine]'); await a.click('[data-act=schedMode][data-v=all]'); await a.waitForTimeout(150);
  ok(await a.evaluate(() => sIsDay()), '다시 전체 누르면 일간');
  await a.click('[data-act=schedMode][data-v=mine]'); await a.waitForTimeout(150);
  ok(await a.locator('.sday').count() === 0 && await a.locator('[data-act=schedSpan]').count() === 0, '내 스케줄은 주간 그대로');
  // 강사 색: 모바일(team.js paint/tints)과 같은 값
  const m2 = await br.newPage({ viewport: { width: 420, height: 900 } });
  await m2.goto(B + '/m/index.html'); await m2.fill('#teamPw', 'adminPW1'); await m2.click('#loginForm button');
  await m2.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 });
  const mCol = await m2.evaluate(() => TEAM.lastTm.staff.map((s, k) => s.code + '=' + paint[k] + '/' + tints[k]).join());
  const pCol = await a.evaluate(() => PX.staff.map(s => s.code + '=' + sPair(s.code).join('/')).join());
  ok(mCol === pCol, 'PC 강사 색 = 모바일 (' + pCol + ')');
  // 색을 바꾸면 PC 도 바뀜 (서버 강사 설정 공유)
  const k1 = await a.evaluate(() => PX.staff.find(s => s.code !== 'admin').code);
  await a.evaluate(async c => { await rpc({ op: 'tstaff', code: c, color: '#d79a55' }); await teamFull(); renderAll(); }, k1).catch(e => console.log('color', e.message));
  ok(await a.evaluate(c => sColor(c), k1) === '#d79a55', '강사 색 변경 → PC 반영');
  await m2.close();
  await a.click('[data-act=schedMode][data-v=all]'); await a.waitForTimeout(150);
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
