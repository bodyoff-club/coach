// 수강권 미결제(결제대기) (12-20): 신규 결제를 미결제로 등록 → 목록 '미결제' 배지·차감 가능·매출 제외·매출현황 미결제 목록
//   → 결제 완료(결제일·수단·금액) → 그 결제일 달 매출 → 변경 이력(상태·금액·결제일·처리자) → 미결제로 되돌리기
//   → 기존 수강권 이관도 미결제 → 결제 완료 뒤에도 매출 제외 → 강사: 미결제 등록 가능, '결제 완료' 버튼 없음
// 사용: PROJ=demo-pu<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-unpaid.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const login = async (br, pw) => {
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') pg.errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  return pg;
};
const openMember = async (pg, name) => {   // 수강권 없는 회원은 현황 목록에 없어서 회원 상세 수강권 탭으로 바로 열어요
  const cid = 'p' + name.slice(-2);
  await pg.evaluate(id => { openClient(id, 'pass'); renderAll(); }, cid); await pg.waitForSelector('[data-act=passNew]');
};
const row = pg => pg.locator('tr:has([data-act=passHist])').first();
const rowText = async pg => (await row(pg).innerText()).replace(/\s+/g, ' ');
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const panelText = async (pg, h) => (await pg.locator(`.panel:has(h3:has-text("${h}"))`).first().innerText()).replace(/\s+/g, ' ');
(async () => {
  const br = await chromium.launch();
  const pg = await login(br, 'adminPW1');
  const td = await pg.evaluate(() => todayISO()), ym = td.slice(0, 7);
  // 0. 가상 회원 10 에 수강권 없이 쓴 수업 1건 (미결제 수강권을 등록하면 거기서 차감 → 급여 정산에 미결제로 보여야 해요)
  const LD = add(td, -2), w = await api('step1PW1', { op: 'batch', ops: [{ col: 'training', op: 'put', id: 'p10_' + LD, data: { clientId: 'p10', date: LD, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', coach: 'step1', gen: 1 } }] });
  t('준비: 수업 1건 저장', w && w.ok !== false, w);
  await pg.evaluate(async () => { await teamLoad(); renderAll(); }).catch(() => {});
  // 1. 신규 결제 · 미결제 등록 (가상 회원 10: 수강권 없음)
  await openMember(pg, '가상 회원 10');
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('h3:has-text("수강권 등록")');
  await pg.check('input[name=pf_payState][value=wait]');
  t('미결제 고르면 결제일·결제수단 칸이 사라지고 예정 금액', await pg.locator('[data-pf=paid]').count() === 0 && await pg.locator('[data-pp]').count() === 0 && (await panelText(pg, '수강권 등록')).includes('예정 금액'));
  t('미결제 기준일 칸 · 기본값 오늘', await pg.$eval('[data-pf=reg]', e => e.value) === td);
  await pg.fill('[data-pf=reg]', add(td, -3));   // 지난 날짜 기준일 (서버에 reg 로 저장)
  await pg.fill('[data-pf=regular]', '10'); await pg.click('[data-pf=cost]'); await pg.keyboard.type('700000');
  t('예정 금액 칸: 치는 동안 콤마 700,000 · 내부 값은 숫자만', await pg.$eval('[data-pf=cost]', e => e.value) === '700,000' && await pg.evaluate(() => PF.v.cost) === '700000', await pg.$eval('[data-pf=cost]', e => e.value));
  await pg.check('input[name=pf_startMode][value=date]').catch(() => {});
  await pg.fill('[data-pf=start]', add(td, -5));
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 등록했어요 · 미결제', { timeout: 10000 });
  const r1 = await rowText(pg);
  t("목록에 '미결제' 배지·예정 금액·매출 제외", r1.includes('미결제') && r1.includes('예정 700,000원') && r1.includes('매출 제외'), r1);
  const pid = await pg.evaluate(() => PX.passes.find(x => x.clientId === 'p10' && x.payState === 'wait')._id);
  const sv = await api('adminPW1', { op: 'tall', full: true });
  t('서버에는 숫자 700000 으로 저장', sv.passes.find(x => x._id === pid).cost === 700000, sv.passes.find(x => x._id === pid).cost);
  t('기준일 저장 (오늘 −3일)', sv.passes.find(x => x._id === pid).reg === add(td, -3), sv.passes.find(x => x._id === pid).reg);
  t('수업이 미결제 수강권에서 차감', sv.passes.find(x => x._id === pid).usage.used === 1);
  // 1-2. 급여 정산: 미결제 배지 상시 · 상단 요약 · 미결제만 모아보기 · 강사 상세 필터
  await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('.dsh h2:has-text("정산")'); await pg.evaluate(() => { payOpenOk = true; renderAll(); }); 
  await pg.evaluate(ym => { PAYX.ym = ym; PAYX.data = {}; renderAll(); }, LD.slice(0, 7)); await pg.waitForFunction(ym => PAYX.data[ym] && PAYX.data[ym].coaches, LD.slice(0, 7), { timeout: 15000 });
  const sumMsg = (await pg.locator('.msg:has-text("미결제 수강권 수업")').innerText()).replace(/\s+/g, ' ');
  const pv = await pg.evaluate(ym => { const a = PAYX.data[ym].coaches.find(x => x.pay.unpaid && x.pay.unpaid.n); return a ? { k: a.slot + '~' + a.gen, amt: a.pay.unpaid.amount, n: a.pay.unpaid.n } : null; }, LD.slice(0, 7));
  t('정산 상단 요약: 미결제 1건 · 예정 급여 합계', pv && pv.n === 1 && sumMsg.includes('미결제 수강권 수업 1건') && sumMsg.includes('예정 급여 합계 ' + pv.amt.toLocaleString('ko-KR') + '원'), [sumMsg, pv]);
  const coachRow = (await pg.locator(`tr[data-act=payOpen][data-id="${pv.k}"] td`).first().innerText()).replace(/\s+/g, ' ');
  t("강사 행: '미결제 1' 배지가 맨 앞 (확인 필요 배지보다 먼저)", /미결제 1/.test(coachRow) && (coachRow.indexOf('확인') < 0 || coachRow.indexOf('미결제') < coachRow.indexOf('확인')), coachRow);
  await pg.click('[data-act=payUnpAll]');
  const allT = (await pg.locator('.msg:has-text("미결제 수강권 수업") table').innerText()).replace(/\s+/g, ' ');
  t('미결제만 모아보기: 가상 회원 10 · 예정 700,000원', allT.includes('가상 회원 10') && allT.includes('예정 700,000원'), allT);
  await pg.click(`button[data-act=payUnpGo][data-id="${pv.k}"]`);
  const detRows = await pg.locator('.panel:has(button[data-act=payCat]) tbody tr').allInnerTexts();
  t("상세 '미결제' 필터: 그 수업만 · 행마다 '미결제' 배지(접힘 없이)", await pg.evaluate(() => PAYX.cat) === 'unpaid' && detRows.length === 1 && detRows[0].includes('가상 회원 10') && detRows[0].includes('미결제'), detRows);
  await pg.click('[data-act=payCat][data-v=""]');
  const allRows = await pg.locator('.panel:has(button[data-act=payCat]) tbody tr').allInnerTexts();
  t("'전체'로 봐도 그 수업 행에 '미결제' 배지", allRows.some(r => r.includes('가상 회원 10') && r.includes('미결제')), allRows);
  await openMember(pg, '가상 회원 10');
  // 2. 차감 가능: 서버에 수업을 넣는 대신 화면 데이터로 확인 (수업일지 저장 흐름은 기존 시험)
  t("'결제 완료' 버튼 (대표)", await row(pg).locator('[data-act=passPaid]').count() === 1);
  const hub = await pg.evaluate(() => passTag('p10'));   // 고객 목록·수강권 현황 목록이 같이 쓰는 한 줄 요약
  t("목록 요약(passTag)에도 '미결제'", hub.includes('미결제'), hub);
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  // 3. 매출현황: 결제에 없음, 미결제 목록에 있음
  await pg.click('#tabs [data-v=pay]'); await pg.click('[data-act=payTab][data-v=sales]'); await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  let st = await panelText(pg, '대표 전용 매출현황');
  const g0 = await pg.evaluate(() => SALES.gross), inPays = () => pg.evaluate(id => SALES.payments.some(x => x.id === id), pid);   // 가상 회원들의 기존 결제가 있어서 늘어난 만큼 비교
  t('매출현황: 미결제 1건 · 예정 700,000원 · 결제 목록엔 없음', st.includes('미결제 1건') && st.includes('예정 700,000원') && !(await inPays()), st.slice(0, 500));
  // 4. 미결제 목록의 '결제 완료 처리' → 결제 완료 양식
  await pg.click('[data-act=passRefundGo]:has-text("결제 완료 처리")'); await pg.waitForSelector('h3:has-text("결제 완료")');
  await pg.fill('[data-pf=cost]', '650000'); await pg.fill('[data-pf=paid]', td);
  t('결제 완료 결제금액 칸 콤마 650,000', await pg.$eval('[data-pf=cost]', e => e.value) === '650,000');
  await pg.click('[data-act=pfSave]');
  t('결제수단 없으면 막기', await pg.locator('text=결제수단').count() > 0);
  await pg.check('input[name=pp_0][value=계좌이체]'); await pg.fill('[data-pp="0.amount"]', '650000');
  t('결제수단 금액 칸도 콤마 650,000 · 합계 일치 안내', await pg.$eval('[data-pp="0.amount"]', e => e.value) === '650,000' && (await pg.textContent('#pfSum')).includes('결제금액과 같아요'), await pg.textContent('#pfSum'));
  await pg.fill('[data-pf=reason]', '입금 확인');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=결제 완료로 바꿨어요', { timeout: 10000 });
  const r2 = await rowText(pg);
  t('서버 결제금액 숫자 650000', (await api('adminPW1', { op: 'tall', full: true })).passes.find(x => x._id === pid).cost === 650000);
  t('결제 완료 뒤 목록: 배지 없음·결제일·650,000원·계좌이체', !r2.includes('미결제') && r2.includes(td) && r2.includes('650,000원') && r2.includes('계좌이체'), r2);
  await row(pg).locator('[data-act=passLog]').click(); await pg.waitForSelector('h3:has-text("변경 이력")');
  const lg = await panelText(pg, '변경 이력');
  t('변경 이력: 등록(미결제·예정) → 결제 완료(상태·금액·결제일·대표)', lg.includes('신규 등록 · 미결제 · 예정 700,000원') && lg.includes('결제 완료 · 미결제 → 결제 완료 · 700,000원 → 650,000원') && lg.includes('결제일 없음 → ' + td) && lg.includes('대표'), lg);
  await pg.click('[data-act=passSelClose]');
  // 매출 반영
  await pg.click('#tabs [data-v=pay]'); await pg.click('[data-act=payTab][data-v=sales]'); await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  await pg.fill('#salesMonth', ym).catch(() => {});
  await pg.evaluate(async () => { await salesLoad(salesKey); renderAll(); });
  st = await panelText(pg, '대표 전용 매출현황');
  t('결제일 달 매출: 결제 합계 +650,000원 · 미결제 목록 없음', await pg.evaluate(() => SALES.gross) === g0 + 650000 && await inPays() && !st.includes('미결제 1건'), st.slice(0, 400));
  // 5. 미결제로 되돌리기 (수강권 수정 안쪽, 사유 필요)
  await openMember(pg, '가상 회원 10');
  await row(pg).locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  await pg.click('summary:has-text("미결제로 되돌리기")'); await pg.click('[data-act=pfUnpay]');
  t('사유 없으면 되돌리기 막기', await pg.locator('text=되돌리는 이유').count() > 0);
  await pg.fill('[data-pf=reason]', '입금 확인 착오'); await pg.click('[data-act=pfUnpay]');
  await pg.waitForSelector('text=미결제로 되돌렸어요', { timeout: 10000 });
  t('되돌린 뒤 다시 미결제 배지', (await rowText(pg)).includes('미결제'), await rowText(pg));
  // 예정 금액 수정 (미결제)
  await row(pg).locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  t('미결제 수강권 수정 양식엔 결제일·결제수단 없음', await pg.locator('[data-pf=paid]').count() === 0 && await pg.locator('[data-pp]').count() === 0);
  await pg.fill('[data-pf=cost]', '640000'); await pg.fill('[data-pf=reason]', '할인');
  t('결제금액 수정 칸 콤마 640,000', await pg.$eval('[data-pf=cost]', e => e.value) === '640,000'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  t('예정 640,000원', (await rowText(pg)).includes('예정 640,000원'), await rowText(pg));
  // 6. 이관도 미결제 (가상 회원 20) → 결제 완료 뒤에도 매출 제외
  await openMember(pg, '가상 회원 20');
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('h3:has-text("수강권 등록")');
  await pg.check('input[name=pf_type][value=migrate]'); await pg.check('input[name=pf_payState][value=wait]');
  await pg.fill('[data-pf=regular]', '20'); await pg.fill('[data-pf=cost]', '1200000');
  t('이관 결제금액 칸 콤마 1,200,000', await pg.$eval('[data-pf=cost]', e => e.value) === '1,200,000');
  await pg.fill('[data-pf=start]', add(td, -30)); await pg.fill('[data-pf=leftRegular]', '12');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=기존 수강권을 이관했어요 · 미결제', { timeout: 10000 });
  const r3 = await rowText(pg);
  t('이관 미결제: 배지 + 이관 매출 제외', r3.includes('미결제') && r3.includes('기존 수강권 이관'), r3);
  await row(pg).locator('[data-act=passPaid]').click(); await pg.waitForSelector('h3:has-text("결제 완료")');
  t('이관 결제 완료 안내: 매출 제외 유지', (await panelText(pg, '결제 완료')).includes('결제 완료 뒤에도 매출에 넣지 않아요'));
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=이관 · 매출 제외', { timeout: 10000 });
  await pg.click('#tabs [data-v=pay]'); await pg.click('[data-act=payTab][data-v=sales]'); await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  await pg.evaluate(async () => { await salesLoad(salesKey); renderAll(); });
  st = await panelText(pg, '대표 전용 매출현황');
  t('이관 결제 완료는 매출에 안 들어가요 (결제 합계 그대로 · 미결제는 회원 10 한 건)', await pg.evaluate(() => SALES.gross) === g0 && st.includes('미결제 1건') && st.includes('640,000원'), st.slice(0, 500));
  t('대표 화면 오류 없음', !pg.errs.length, pg.errs);
  // 7. 강사: 미결제로 등록 가능, '결제 완료' 버튼은 없음
  const sp = await login(br, 'step1PW1');
  await openMember(sp, '가상 회원 10');
  t("강사: '결제 완료' 버튼 없음", await row(sp).locator('[data-act=passPaid]').count() === 0);
  t("강사 화면에도 '미결제' 배지", (await rowText(sp)).includes('미결제'));
  await sp.click('[data-act=passNew]'); await sp.waitForSelector('h3:has-text("수강권 등록")');
  await sp.check('input[name=pf_payState][value=wait]'); await sp.fill('[data-pf=regular]', '8'); await sp.fill('[data-pf=cost]', '480000');
  await sp.click('[data-act=pfSave]'); await sp.waitForSelector('text=수강권을 등록했어요 · 미결제', { timeout: 10000 });
  t('강사 미결제 등록 → 미결제 2건', await sp.evaluate(() => PX.passes.filter(x => x.clientId === 'p10' && x.payState === 'wait').length) === 2);
  t('강사 화면 오류 없음', !sp.errs.length, sp.errs);
  await br.close();
  console.log(`\n${ok} ok / ${bad} fail`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
