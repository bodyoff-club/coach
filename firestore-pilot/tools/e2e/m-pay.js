// 모바일 정산 화면 시험: 강사 월별 현황(예상 급여 = 서버 금액) → 횟수 확인 → 대표 정산관리(검증 기간·서버 합계) → 강사별 정산표·상세 → 확정
//  → 검증용 마감 → 일지 잠금 → 마감 해제 → 급여 설정(적용 시작 월·예상 금액 확인) 저장 뒤에도 확정 금액 그대로
//  실행: PAY_FROM=<지난달> PROJ=demo-pay node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-pay.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), CUR = T.slice(0, 7);
const PREV = new Date(Date.parse(CUR + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 7);
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all = await api(PASS.admin, { op: 'tall', full: true }), D = (all.all || all).data;
  const c1 = D.clients.find(c => c.owner === 'step1' && !c.heldAsLead), c2 = D.clients.find(c => c.owner === 'admin' && !c.heldAsLead);
  const tr = (c, d, o) => ({ col: 'training', op: 'put', id: c._id + '_' + d, data: Object.assign({ clientId: c._id, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', coach: c.owner, gen: 1 }, o) });
  const w = await api(PASS.step1, { op: 'batch', ops: [tr(c1, PREV + '-03'), tr(c1, PREV + '-05', { kind: '서비스' }), tr(c1, PREV + '-07', { status: '당일 취소·노쇼', salary: '인정' })] }), w2 = await api(PASS.admin, { op: 'batch', ops: [tr(c2, PREV + '-04')] });
  ok(w.ok && w2.ok, '지난달 수업일지 4건 넣기 (작성 강사 = 지급 대상) ' + (w.error || w2.error || ''));
  let v0 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
  ok(v0.ok, '지난달 정산 조회 (서버 PAY_FROM=' + PREV + ' 필요) ' + (v0.error || ''));
  // 시험 기준: 고정 금액 방식 (수강권 연결 없이도 계산). step1 기본급 100만 원
  for (const a of v0.coaches) if (a.logs.length && a.slot !== '?') {
    const r = await api(PASS.admin, { op: 'tpay', act: 'setting', slot: a.slot, from: PREV, pay: { base: a.slot === 'step1' ? 1000000 : 0, mode: 'fixed', rate: 30000, rules: [], svcRate: 10000, trialRate: 20000 } });
    ok(r.ok, a.slot + ' 시험 급여 설정 ' + (r.error || ''));
  }
  v0 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
  const s1 = v0.coaches.find(a => a.slot === 'step1');
  ok(s1.pay.total === 1000000 + 30000 + 10000 + 30000 && s1.pay.cats.noshow.amount === 30000 && s1.pay.cats.svc.amount === 10000, 'step1 금액 = 기본급 + 정규 3만 + 서비스 1만 + 노쇼 인정 3만 (' + s1.pay.total + ')');
  const won = v => Number(v).toLocaleString('ko-KR') + '원';
  const br = await chromium.launch(), errs = [];
  const page = async () => { const pg = await br.newPage({ viewport: { width: 400, height: 900 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept(d.type() === 'prompt' ? '시험: 일지 수정' : undefined)); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', pw); await pg.click('#loginForm button'); await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(500); };

  // 1) 강사: 월별 현황 → 서버 집계와 같은 횟수 → 확인
  const s = await page(); await login(s, PASS.step1);
  await s.evaluate(ym => { month = ym; go(4); TEAM.payOk = true; scheduleView(1); }, PREV); await s.waitForFunction(ym => TEAM.pay[ym] && TEAM.pay[ym].coaches, PREV, { timeout: 10000 }); await s.waitForTimeout(400);
  const st = await s.locator('main').innerText();
  ok(/검증 기간/.test(st) === (PREV < '2027-01'), '검증 기간 안내 (' + PREV + ')');
  ok(st.includes('정산 ' + s1.total + '회 확인 완료'), '강사 화면 확인 버튼 횟수 = 서버 ' + s1.total + '회');
  ok(st.includes('세전 급여 합계') && st.includes(won(s1.pay.total)) && st.includes('예상 급여'), '강사 화면 예상 급여 ' + won(s1.pay.total) + ' = 서버');
  ok(!/세무사용 CSV|정산액 확정/.test(st), '강사 화면엔 대표 기능 없음');
  const other = await api(PASS.step1, { op: 'tpay', act: 'month', ym: PREV });
  ok(other.coaches.every(a => a.slot === 'step1') && other.total == null, '강사 서버 응답엔 본인만 · 전체 합계 없음');
  await s.screenshot({ path: '/tmp/e2e/pay-m-coach.png', fullPage: true });
  await s.click('text=정산 ' + s1.total + '회 확인 완료'); await s.waitForTimeout(1500);
  const v1 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
  ok(v1.coaches.find(a => a.slot === 'step1').ack.valid, '강사 확인 → 서버 저장');
  ok(/확인 완료/.test(await s.locator('main').innerText()), '강사 화면: 확인 완료');

  // 다른 강사(대표 포함)도 확인 (API)
  for (const a of v1.coaches) if (a.slot !== 'step1' && a.logs.length && !a.missing.length && PASS[a.slot]) await api(PASS[a.slot], { op: 'tpay', act: 'ack', ym: PREV });
  const v2 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });

  // 2) 대표: 정산관리
  const m = await page(); await login(m, PASS.admin);
  await m.evaluate(ym => { month = ym; go(4); TEAM.payOk = true; scheduleView(3); }, PREV); await m.waitForFunction(ym => TEAM.pay[ym] && TEAM.pay[ym].coaches, PREV, { timeout: 10000 }); await m.waitForTimeout(400);
  const mt = await m.locator('main').innerText();
  const total = v2.coaches.filter(a => !a.past).reduce((n, a) => n + a.total, 0);
  ok(/정산관리/.test(mt) && mt.includes(total + '회'), '대표 정산관리 전체 ' + total + '회 = 서버 합계');
  ok(mt.includes(won(v2.total)) && v2.total === v2.coaches.reduce((n, a) => n + a.pay.total, 0), '대표 세전 급여 합계 ' + won(v2.total) + ' = 강사별 합');
  await m.screenshot({ path: '/tmp/e2e/pay-m-admin.png', fullPage: true });
  // 강사별 정산표 → 항목 상세 → 확정
  await m.click('.payrollRow:has-text("' + s1.alias + '")'); await m.waitForSelector('#sheet .payTable');
  const sh = await m.locator('#sheet').innerText();
  ok(['기본급', '정규 수업', '서비스 수업', '체험 수업', '당일 취소·노쇼 급여 인정', '보너스', '기타 차감', '세전 급여 합계'].every(x => sh.includes(x)), '정산표 8항목');
  await m.click('#sheet .payline:has-text("당일 취소·노쇼")'); await m.waitForTimeout(300);
  const nd = await m.locator('#sheet').innerText();
  ok(nd.includes('기본 30000원') || nd.includes('30,000원'), '노쇼 상세: 정상 단가 100% (' + nd.replace(/\s+/g, ' ').slice(0, 120) + ')');
  await m.screenshot({ path: '/tmp/e2e/pay-m-lines.png', fullPage: true });
  await m.evaluate(() => sheet.close()); await m.click('.payrollRow:has-text("' + s1.alias + '")'); await m.waitForSelector('#sheet .payTable');
  await m.click('#sheet button:has-text("정산액 확정")'); await m.waitForTimeout(1500);
  const vc = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
  const c1v = vc.coaches.find(a => a.slot === 'step1');
  ok(c1v.pay.state === 'confirmed' && c1v.pay.snap && c1v.pay.snap.total === s1.pay.total, '확정 → 서버 확정 금액 저장');
  if (v2.ready) {
    await m.click('button:has-text("정산 마감")'); await m.waitForTimeout(1500);
    const v3 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
    ok(v3.closed && v3.close.trial === (PREV < '2027-01'), '검증용 마감 저장');
    const lk = await api(PASS.step1, { op: 'batch', ops: [tr(c1, PREV + '-20')] });
    ok(lk.error === 'CLOSED', '마감 달 일지 저장 막힘');
    ok(/마감 해제/.test(await m.locator('main').innerText()), '대표: 마감 해제 버튼');
    await m.screenshot({ path: '/tmp/e2e/pay-m-closed.png', fullPage: true });
    await m.click('button:has-text("마감 해제")'); await m.waitForTimeout(1500);
    const v4 = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
    ok(!v4.closed && v4.close.log.slice(-1)[0].why === '시험: 일지 수정', '마감 해제 + 사유 기록');
  } else ok(false, '마감 준비 안 됨: ' + JSON.stringify(v2.coaches.map(a => [a.slot, a.logs.length, a.missing.length, a.ack && a.ack.valid])));
  // 3) 대표 강사 설정: 고정/비율 중 선택한 방식 칸만 · 기본 한 칸 + 추가 · 서비스·체험 따로 (0원 / 빈칸 = 미설정)
  await m.evaluate(() => payrollSettings(TEAM.codes.indexOf('step1'))); await m.waitForSelector('#sheet .payForm');
  await m.selectOption('#sheet select[name=mode]', 'fixed');
  ok(await m.locator('#sheet .payRule').count() === 1 && /기본 회당 단가/.test(await m.locator('#payBody').innerText()) && !/비율/.test(await m.locator('#payBody').innerText()), '고정 금액: 금액 칸만, 규칙 기본 한 칸');
  await m.fill('#sheet input[name=def]', '30000');
  await m.fill('#sheet .payRule >> nth=0 >> [data-count]', '20'); await m.fill('#sheet .payRule >> nth=0 >> [data-v]', '28000');
  await m.click('#sheet button:has-text("＋ 추가")'); ok(await m.locator('#sheet .payRule').count() === 2, '＋ 추가로 규칙 칸 늘리기');
  await m.fill('#sheet .payRule >> nth=1 >> [data-count]', '30'); await m.fill('#sheet .payRule >> nth=1 >> [data-v]', '26000');
  await m.fill('#sheet input[name=svcRate]', '0'); await m.fill('#sheet input[name=trialRate]', '');
  await m.screenshot({ path: '/tmp/e2e/pay-m-settings.png', fullPage: true });
  ok(await m.locator('#sheet details.paySetBox select[name=from]').count() === 1, '급여 설정 접이식 + 적용 시작 월');
  await m.selectOption('#sheet select[name=from]', PREV);
  const dlg = []; m.on('dialog', d => dlg.push(d.message()));
  await m.click('#sheet button.btn:has-text("강사 설정 저장")'); await m.waitForTimeout(2500);
  ok(dlg.some(x => x.includes('적용할까요') && x.includes('확정됨 · 변경 없음')), '저장 전 예상 금액 확인 (확정된 달은 변경 없음)');
  const va = await api(PASS.admin, { op: 'tpay', act: 'month', ym: PREV });
  ok(va.coaches.find(a => a.slot === 'step1').pay.snap.total === s1.pay.total, '설정 바꿔도 확정 금액 그대로');
  const sp = (await api(PASS.admin, { op: 'tall', full: true })).staff.find(x => x.code === 'step1').pay || {};
  ok(sp.mode === 'fixed' && sp.rate === 30000 && JSON.stringify(sp.rules) === JSON.stringify([{ count: 20, rate: 28000 }, { count: 30, rate: 26000 }]) && sp.svcRate === 0 && sp.trialRate === null, '저장: ' + JSON.stringify(sp));
  await m.evaluate(() => payrollSettings(TEAM.codes.indexOf('step1'))); await m.waitForSelector('#sheet .payForm');
  await m.selectOption('#sheet select[name=mode]', 'pct');
  const pb = await m.locator('#payBody').innerText();
  ok(/기본 정산 비율/.test(pb) && !/회당 단가/.test(pb) && await m.locator('#sheet .payRule').count() === 1, '비율: 비율 칸만, 규칙 기본 한 칸');
  await m.screenshot({ path: '/tmp/e2e/pay-m-settings-pct.png' });
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
