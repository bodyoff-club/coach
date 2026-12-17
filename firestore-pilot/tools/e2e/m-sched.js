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
  const s = await login('step1PW1');   // 강사 민지
  await s.evaluate(() => go(4)); await s.waitForTimeout(300);
  ok(await s.locator('text=오늘 수업').count() > 0 || await s.locator('.agenda').count() > 0, '스케줄 탭 열림 (내 스케줄)');
  await shot(s, '1-mine');
  const D = await s.evaluate(() => D), add = (n) => new Date(Date.parse(D) + n * 864e5).toISOString().slice(0, 10);
  // 1) 한 번 예약
  await s.evaluate(d => { chosen = d; draw(); }, add(2));
  await s.click('button:has-text("＋ 수업 추가")');
  const opts = await s.locator('select[name=member] option').count();
  ok(opts > 1, '회원 선택 목록 (본인 담당 ' + (opts - 1) + '명)');
  const v1 = await s.locator('select[name=member] option').nth(1).getAttribute('value');
  await s.selectOption('select[name=member]', v1);
  await s.fill('input[name=time]', '10:00'); await s.fill('input[name=len]', '50');
  await s.click('#sheet button.btn:has-text("저장")'); await s.waitForTimeout(1500);
  const n1 = await s.evaluate(() => slots.filter(b => b.coach === me()).length);
  ok(n1 >= 1, '한 번 예약 저장 (내 예약 ' + n1 + '건)');
  ok(await s.locator('.agenda .session').count() >= 1, '내 스케줄 목록에 보임');
  await shot(s, '2-added');
  // 2) 겹침 → 서버 안내
  await s.click('button:has-text("＋ 수업 추가")');
  const v2 = await s.locator('select[name=member] option').nth(2).getAttribute('value');
  await s.selectOption('select[name=member]', v2); await s.fill('input[name=time]', '10:30');
  await s.click('#sheet button.btn:has-text("저장")'); await s.waitForTimeout(1200);
  const warn = await s.textContent('#conflict');
  ok(/겹쳐요/.test(warn), '시간 겹침 안내: ' + warn.trim());
  await s.evaluate(() => sheet.close());
  // 3) 매주 반복 + 휴무 건너뛰기
  await s.evaluate(() => offPanel()); await s.waitForTimeout(200);
  await s.fill('#sheet input[name=start]', add(9)); await s.fill('#sheet input[name=end]', add(9)); await s.fill('#sheet input[name=label]', '교육');
  await s.click('#sheet button:has-text("기간 일괄 휴무")'); await s.waitForTimeout(1500);
  ok(await s.evaluate(() => breaks.length) >= 1, '내 휴무 등록');
  await s.evaluate(d => { chosen = d; draw(); }, add(2));
  await s.click('button:has-text("＋ 수업 추가")');
  await s.selectOption('select[name=member]', v2); await s.selectOption('select[name=mode]', 'weekly');
  await s.fill('input[name=time]', '18:00');
  await s.fill('input[name=until]', add(2 + 21));
  await s.waitForTimeout(200);
  const sum = await s.textContent('#repeatSummary');
  await s.click('#sheet button.btn:has-text("저장")'); await s.waitForTimeout(1800);
  const rep = await s.evaluate(v => slots.filter(b => b.i === Number(v) && b.series).map(b => b.d), v2);
  ok(rep.length === 3 && !rep.includes(add(9)), '매주 반복 ' + sum.trim() + ' → 휴무일 빼고 ' + rep.length + '회');
  ok((s._dlg || []).some(m => /휴무 1회를 건너뛰고/.test(m)), '휴무 건너뛰기 확인 창');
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
  const ev = await a.locator('.scheduleBoard .event').count();
  ok(ev >= 1, '대표 전체 시간표에 강사 예약 ' + ev + '건');
  await shot(a, '3-board');
  ok(await a.locator('button:has-text("운영 시간")').count() === 1, '대표 운영 시간 버튼');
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
  await s.click('#sheet button:has-text("예약 삭제")'); await s.waitForTimeout(1500);
  ok(!(await s.evaluate(v => slots.some(b => b.i === Number(v) && !b.series), v1)), '예약 삭제');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
