// 모바일 스케줄 화면 시험: 수업 추가(한 번·매주 반복) → 겹침 안내 → 휴무(건너뛰기·조정 필요) → 센터 회의 → 전체 시간표 → 삭제
//  실행: GAS=1 PROJ=demo-msched node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-sched.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const shot = (pg, n) => pg.screenshot({ path: '/tmp/e2e/msched-' + n + '.png' }).catch(() => {});
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch();
  const errs = [];
  const login = async (pw) => {
    const pg = await br.newPage({ viewport: { width: 420, height: 900 } });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => { pg._dlg = (pg._dlg || []).concat(d.message()); d.accept(); });
    await pg.goto(B + '/m/index.html');
    await pg.fill('#teamPw', pw); await pg.click('#loginForm button');
    await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(300);
    return pg;
  };
  // [12-21] 새 일정 등록 = 간소화 화면: 바꾸면 예약 요약 자동 계산 → 'N회 일정 등록'
  const nbGo = async pg => { await pg.dispatchEvent('#nbF input[name=time]', 'change'); await pg.waitForTimeout(400); await pg.waitForFunction(() => TEAM.nb && !TEAM.nb.loading, null, { timeout: 8000 }).catch(() => {}); if (!(await pg.locator('#nbGo').isDisabled())) { await pg.click('#nbGo'); await pg.waitForTimeout(1500); } };
  const s = await login('step1PW1');   // 강사 민지
  await s.evaluate(() => go(4)); await s.waitForTimeout(300);
  ok(await s.locator('text=오늘 수업').count() > 0 || await s.locator('.svList').count() > 0, '스케줄 탭 열림 (내 스케줄)');
  await shot(s, '1-mine');
  const D = await s.evaluate(() => D), add = (n) => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10);
  // 1) 한 번 예약
  await s.evaluate(d => { chosen = d; draw(); }, add(2));
  await s.click('button.svAdd');
  const opts = await s.locator('select[name=member] option').count();
  ok(opts > 1, '회원 선택 목록 (본인 담당 ' + (opts - 1) + '명)');
  const v1 = await s.locator('select[name=member] option').nth(1).getAttribute('value');
  await s.selectOption('select[name=member]', v1);
  await s.fill('input[name=time]', '10:00'); await s.fill('input[name=len]', '50');
  await nbGo(s);
  const n1 = await s.evaluate(() => slots.filter(b => b.coach === me()).length);
  ok(n1 >= 1, '한 번 예약 저장 (내 예약 ' + n1 + '건)');
  ok(await s.locator('.svList .svc').count() >= 1, '내 스케줄 목록에 보임');
  await shot(s, '2-added');
  // 2) 겹침 → 서버 안내
  await s.click('button.svAdd');
  const v2 = await s.locator('select[name=member] option').nth(2).getAttribute('value');
  await s.selectOption('select[name=member]', v2); await s.fill('input[name=time]', '10:30');
  await nbGo(s);
  const warn = await s.locator('#nbSum').innerText();
  ok(/겹쳐요/.test(warn), '시간 겹침 안내: ' + warn.trim());
  await s.evaluate(() => sheet.close());
  // 3) 매주 반복 + 휴무 건너뛰기
  await s.evaluate(() => offPanel()); await s.waitForTimeout(200);
  await s.fill('#sheet input[name=start]', add(9)); await s.fill('#sheet input[name=end]', add(9)); await s.fill('#sheet input[name=label]', '교육');
  await s.click('#sheet button:has-text("기간 일괄 휴무")'); await s.waitForTimeout(1500);
  ok(await s.evaluate(() => breaks.length) >= 1, '내 휴무 등록');
  await s.evaluate(d => { chosen = d; draw(); }, add(2));
  await s.click('button.svAdd');
  await s.selectOption('select[name=member]', v2); await s.click('#nbF label:has(input[name=rep][value="1"])');
  await s.fill('input[name=time]', '18:00');
  await s.click('#nbF label:has(input[name=cnt][value=num])'); await s.fill('#nbF input[name=num]', '4');
  await s.click('#nbF [data-adv] summary'); await s.click('#nbF label:has(input[name=fill][value=drop])');
  await s.dispatchEvent('#nbF input[name=time]', 'change'); await s.waitForTimeout(500); await s.waitForFunction(() => TEAM.nb && !TEAM.nb.loading);
  const sum = await s.locator('#nbSum').innerText();
  await nbGo(s);
  const rep = await s.evaluate(v => slots.filter(b => b.i === Number(v) && b.series).map(b => b.d), v2);
  ok(rep.length === 3 && !rep.includes(add(9)), '매주 반복 4회 → 휴무일 빼고 ' + rep.length + '회');
  ok(/휴무 1회 · 제외 적용/.test(sum) && /생성 예정\s*3회/.test(sum), '휴무 미리 안내 → 그 날짜만 빼고 등록');
  // 4) 이후 전체 변경
  const sid = await s.evaluate(v => slots.filter(b => b.i === Number(v) && b.series).sort((a, b) => a.d.localeCompare(b.d))[1].id, v2);
  await s.evaluate(id => booking(id), sid);
  await s.selectOption('select[name=scope]', 'future'); await s.fill('input[name=time]', '19:00');
  await s.click('#sheet button.btn:has-text("저장")'); await s.waitForTimeout(1800);
  const times = await s.evaluate(v => slots.filter(b => b.i === Number(v)).sort((a, b) => a.d.localeCompare(b.d)).map(b => b.time), v2);
  ok(JSON.stringify(times) === JSON.stringify(['18:00', '19:00', '19:00']), '이후 전체 변경 ' + times.join(','));
  // 5) 대표: 전체 시간표·센터 회의·운영 시간
  const a = await login('adminPW1');
  await a.evaluate(d => { go(4); chosen = d; scheduleView(2); }, add(2)); await a.waitForTimeout(300);
  const ev = await a.locator('.svBoard .svbEv').count();
  ok(ev >= 1, '대표 전체 시간표에 강사 예약 ' + ev + '건');
  await shot(a, '3-board');
  await a.click('button.svSet'); await a.waitForTimeout(150);
  ok(await a.locator('#sheet button:has-text("운영 시간")').count() === 1 && await a.locator('#sheet button:has-text("휴무 설정")').count() === 1 && await a.locator('#sheet button:has-text("센터 회의 추가")').count() === 1, '대표 설정 메뉴: 휴무 설정·센터 회의·운영 시간');
  await a.evaluate(() => sheet.close());
  await a.evaluate(d => meetingForm(d, '13:00', 60), add(3)); await a.waitForTimeout(200);
  await a.click('#sheet button:has-text("회의 저장")'); await a.waitForTimeout(1500);
  ok(await a.evaluate(() => meetings.length) === 1, '센터 회의 등록');
  // 강사 화면: 다른 강사 예약은 보기만, 회의는 보임
  await s.evaluate(() => TEAM.reload()); await s.waitForTimeout(1200);
  ok(await s.evaluate(() => meetings.length) === 1, '강사 화면에 회의 반영 (부분 갱신)');
  await s.evaluate(d => { chosen = d; scheduleView(2); }, add(3)); await s.waitForTimeout(300);
  await shot(s, '4-board-coach');
  // 6) 회원 상세 '다음 예약'
  await s.evaluate(v => { scheduleView(0); openMember(Number(v)); }, v1); await s.waitForTimeout(500);
  const nx = await s.evaluate(() => (document.querySelector('.next') || {}).innerText || '');
  ok(/코치/.test(nx), '회원 상세 다음 예약: ' + nx.replace(/\s+/g, ' ').trim());
  await shot(s, '5-next');
  // 7) 삭제 (이번만)
  await s.evaluate(() => go(4));
  const one = await s.evaluate(v => slots.find(b => b.i === Number(v) && !b.series).id, v1);
  await s.evaluate(id => booking(id), one);
  await s.click('#sheet button:has-text("취소 · 삭제")'); await s.waitForTimeout(200);
  ok(await s.locator('#sheet input[name=how][value=noshow]').isDisabled(), '앞날 예약은 당일 취소·노쇼 선택 불가');
  await s.click('#sheet label:has(input[name=how][value=before]) span'); await s.fill('#sheet input[name=reason]', '회원 요청');
  await s.click('#sheet button.btn:has-text("확인")'); await s.waitForTimeout(1500);
  ok(!(await s.evaluate(v => slots.some(b => b.i === Number(v) && !b.series), v1)), '사전 취소 (목록에서 빠짐)');
  // 8) 유형: 개인일정(제목) · 서비스 · 상담 회원 체험
  await s.evaluate(d => { chosen = d; draw(); }, add(4));
  await s.click('button.svAdd');
  ok(await s.locator('#sheet input[name=type][value=정규]').isChecked(), '유형 기본값 정규');
  await s.click('#sheet label:has(input[name=type][value=개인일정]) span');
  ok(await s.locator('#sheet select[name=member]').isHidden(), '개인일정은 회원 선택 숨김');
  await s.fill('#sheet input[name=title]', '외부 교육'); await s.fill('input[name=time]', '08:00'); await s.fill('input[name=len]', '60');
  await nbGo(s);
  ok(await s.evaluate(d => slots.some(b => b.d === d && b.type === '개인일정' && b.title === '외부 교육'), add(4)), '개인일정 저장');
  ok(/외부 교육\s*개인일정/.test(await s.locator('.svList').innerText()), '내 목록: 제목 + 작은 유형 칩');
  await shot(s, '6-types');
  await s.evaluate(async () => { await TEAM.rpc({ op: 'tlead', name: '체험희망', entry: { date: D, stage: '체험 PT 예정', body: '체험 문의' } }); await TEAM.reload(); });
  await s.evaluate(d => { chosen = d; draw(); }, add(4));
  await s.click('button.svAdd');
  await s.click('#sheet label:has(input[name=type][value=체험]) span');
  const leadOpt = await s.locator('#sheet select[name=member] option:has-text("· 상담 회원")').count();
  await shot(s, '8-form');
  ok(leadOpt >= 1, '체험: 상담 회원 검색 목록 ' + leadOpt + '명');
  if (leadOpt) {
    await s.selectOption('#sheet select[name=member]', await s.locator('#sheet select[name=member] option:has-text("· 상담 회원")').first().getAttribute('value'));
    await s.fill('input[name=time]', '11:00'); await nbGo(s);
    ok(await s.evaluate(d => slots.some(b => b.d === d && b.type === '체험' && b.leadId), add(4)), '상담 회원 체험 예약 저장 ' + await s.textContent('#conflict').catch(() => ''));
    await s.evaluate(() => sheet.open && sheet.close());
  }
  // 대표 화면: 다른 강사의 개인일정은 '개인일정'만? (대표는 전체 관리라 제목도 보임) · 강사2 화면은 제목 숨김
  // 9) 당일 취소·노쇼: 차감·급여 따로 선택
  await s.evaluate(() => { chosen = D; draw(); });
  await s.click('button.svAdd');
  const v3 = await s.locator('select[name=member] option').nth(3).getAttribute('value');
  await s.selectOption('select[name=member]', v3); await s.fill('input[name=time]', '06:00'); await s.fill('input[name=len]', '50');
  await nbGo(s);
  const tid = await s.evaluate(v => (slots.find(b => b.i === Number(v) && b.d === D) || {}).id, v3);
  await s.evaluate(id => TEAM.cancelPanel(id), tid); await s.waitForTimeout(200);
  ok(await s.locator('#sheet input[name=how][value=noshow]').isChecked(), '오늘 예약은 당일 취소·노쇼 기본 선택');
  await shot(s, '7-cancel');
  await s.click('#sheet label:has(input[name=use][value=미차감]) span'); await s.click('#sheet label:has(input[name=salary][value=인정]) span');
  await s.click('#sheet button.btn:has-text("확인")'); await s.waitForTimeout(1800);
  const nsr = await s.evaluate(v => { const b = slots.find(x => x.i === Number(v) && x.d === D); const l = data[Number(v)].l.find(x => x.d === D); return { st: b && b.state, l: l && [l.status, l.use, l.salary] }; }, v3);
  ok(nsr.st === '노쇼' && nsr.l && nsr.l.join() === '당일 취소·노쇼,미차감,인정', '노쇼 → 수업일지(미차감·급여 인정) ' + JSON.stringify(nsr));
  ok(/당일 취소·노쇼/.test(await s.locator('.svList').innerText()), '목록에 당일 취소·노쇼 표시');
  // 10) 대표 이관 창: 앞으로의 예약 처리 선택
  await a.evaluate(v => { openMember(Number(v)); }, v1); await a.waitForTimeout(400);
  await a.evaluate(v => transferForm(Number(v)), v1); await a.waitForTimeout(200);
  ok(await a.locator('#sheet input[name=bookings]').count() === 3, '이관 창: 예약 함께 이관 / 기존 유지 / 일정 조정 필요');
  await a.evaluate(() => sheet.close());
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
