// 수강권 수정 하나로 (12-20): 대표 '수정'(삭제 왼쪽) → 결제·이용기간·횟수 한 화면 → 횟수 바꾸면 잔여·주의 안내 → 저장 전 영향(잔여·만료·다음 수강권) 확인 → 이력(결제·이용기간·횟수 따로, 같은 사유·처리자)
//   → 이미 차감된 횟수보다 적게는 막기 → 다음 수강권(소진 후 자동 시작) 이어받기 → 강사 화면엔 '수정' 없음
// 사용: PROJ=demo-pe<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-pass-edit.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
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
const openMember = async (pg, name) => {
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  if (await pg.locator('.slottabs [data-v=all]').count()) { await pg.click('.slottabs [data-v=all]'); await pg.waitForTimeout(200); await pg.click('#tabs [data-v=pass]'); await pg.waitForTimeout(300); }
  await pg.click(`tr.click[data-act=phOpen]:has-text("${name}")`); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
};
const row = (pg, id) => pg.locator(`tr:has([data-act=passHist][data-id=${id}])`);
const panel = pg => pg.locator('.panel:has(h3:has-text("수강권 수정"))');
const txt = async l => (await l.innerText()).replace(/\s+/g, ' ');
const shot = async (pg, name) => { if (SHOT) await panel(pg).screenshot({ path: SHOT + '/' + name + '.png' }); };
const P = (pg, id) => pg.evaluate(i => { const p = PX.passes.find(x => x._id === i); return { regular: p.regular, service: p.service, cost: p.cost, start: p.usage.aStart, end: p.usage.aEnd, left: p.usage.left, lr: p.usage.leftRegular, used: p.usage.used, log: p.log || [] }; }, id);
(async () => {
  const br = await chromium.launch();
  const pg = await login(br, 'adminPW1');
  await openMember(pg, '가상 회원 11');
  const p0 = await P(pg, 'PPp11a');
  t('p11 시작: 30회+서비스 1 · 차감 5회', p0.regular === 30 && p0.service === 1 && p0.used === 5, p0);
  // 1. 버튼: '수정' 이 '삭제' 바로 왼쪽, 예전 두 버튼 없음
  const btns = await row(pg, 'PPp11a').locator('button').allInnerTexts();
  t("'수정' 이 '삭제' 바로 왼쪽", btns.indexOf('수정') >= 0 && btns.indexOf('수정') === btns.indexOf('삭제') - 1, btns);
  t("'결제금액 수정'·'이용기간 수정' 버튼 없음", !btns.includes('결제금액 수정') && !btns.includes('이용기간 수정'), btns);
  // 2. 한 화면: 결제·이용기간·횟수·사유
  await row(pg, 'PPp11a').locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  const legends = await panel(pg).locator('legend').allInnerTexts();
  t('결제·이용기간·횟수 칸이 한 화면에', ['결제', '이용기간', '횟수'].every(x => legends.some(l => l.startsWith(x))), legends);
  t('기본값 = 지금 값', await pg.$eval('[data-pf=regular]', e => e.value) === '30' && await pg.$eval('[data-pf=service]', e => e.value) === '1' && await pg.$eval('[data-pf=end]', e => e.value) === p0.end && await pg.$eval('[data-pf=cost]', e => e.value) === '2,100,000');
  // 3. 횟수 바꾸면 바로 잔여·주의 안내
  await pg.fill('[data-pf=regular]', '25'); await pg.fill('[data-pf=service]', '2');
  const cnt = await txt(pg.locator('#pfCnt'));
  t('횟수 바꾸면 잔여 26 → 22 바로 표시', cnt.includes('잔여 26회 → 22회') && cnt.includes('유료 25 → 20') && cnt.includes('서비스 1 → 2'), cnt);
  t('이미 차감된 수강권 주의 안내 (지난 수업 그대로·새 회당 기준·만료일 자동 변경 안 됨)', cnt.includes('이미 5회 차감된 수강권이에요') && cnt.includes('지난 수업의 차감과 급여 회당 기준은 그대로') && cnt.includes('만료일은 자동 변경되지 않아요'), cnt);
  t('횟수 칸 아래 고정 안내: 만료일 자동 변경 안 됨', (await txt(panel(pg).locator('fieldset:has(legend:has-text("횟수"))'))).includes('만료일은 자동으로 바뀌지 않아요'));
  await shot(pg, '2-횟수-변경-주의-안내');
  // 4. 결제금액·만료일도 같이 바꾸고 저장 → 영향 확인 → 저장
  await pg.fill('[data-pf=cost]', '1750000'); await pg.fill('[data-pp="0.amount"]', '1750000'); await pg.fill('[data-pf=end]', add(p0.end, 10));
  await pg.click('[data-act=pfSave]');
  t('사유 없으면 막기', await pg.locator('text=수정 사유를 2글자 이상').count() > 0);
  await pg.fill('[data-pf=reason]', '25회권으로 정정'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=저장 전에 확인해 주세요', { timeout: 10000 });
  const imp = await txt(panel(pg).locator('table:has(th:has-text("바뀐 뒤"))').first());
  t('영향 표: 잔여 26 → 22 · 새 만료일', imp.includes('잔여 26회') && imp.includes('잔여 22회') && imp.includes(add(p0.end, 10)), imp);
  t('확인 전에는 그대로', (await P(pg, 'PPp11a')).regular === 30);
  await shot(pg, '3-저장-전-영향-확인');
  await pg.click('[data-act=pfSave]:has-text("확인했어요 · 저장")'); await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  const p1 = await P(pg, 'PPp11a');
  t('저장: 25+2회 · 1,750,000원 · 만료 +10 · 잔여 22', p1.regular === 25 && p1.service === 2 && p1.cost === 1750000 && p1.end === add(p0.end, 10) && p1.left === 22, p1);
  const L = p1.log.slice(-3);
  t('이력 3건(결제·이용기간·횟수) 같은 시각·대표·사유', L.map(l => l.act).join() === 'pay,period,count' && L.every(l => l.at === L[0].at && l.by === 'admin' && l.reason === '25회권으로 정정'), L);
  await row(pg, 'PPp11a').locator('[data-act=passLog]').click(); await pg.waitForSelector('h3:has-text("변경 이력")');
  const lg = await txt(pg.locator('.panel:has(h3:has-text("변경 이력"))'));
  t('변경 이력 화면: 횟수 전후·잔여·금액·만료·사유·(수강권 수정)', lg.includes('횟수 수정') && lg.includes('유료 30회 → 25회') && lg.includes('서비스 1회 → 2회') && lg.includes('잔여 26회 → 22회') && lg.includes('2,100,000원 → 1,750,000원') && lg.includes('만료 ' + p0.end + ' → ' + add(p0.end, 10)) && lg.includes('25회권으로 정정'), lg);
  const grp = pg.locator('.panel:has(h3:has-text("변경 이력")) tr.loggrp');
  t('한 번의 수정 3줄이 한 칸으로 묶여 보임 (한 번에 3건·사유 한 번)', await grp.count() === 1 && (await txt(grp)).includes('한 번에 3건') && (await txt(grp)).split('25회권으로 정정').length === 2 && await grp.locator('div.small').count() === 3, await grp.count() && await txt(grp));
  if (SHOT) await pg.locator('.panel:has(h3:has-text("변경 이력"))').screenshot({ path: SHOT + '/4-변경-이력.png' });
  await pg.click('[data-act=passSelClose]');
  // 5. 차감된 횟수보다 적게 → 바로 막기 안내 + 서버도 BELOW_USED
  await row(pg, 'PPp11a').locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  await pg.fill('[data-pf=regular]', '4');
  t('사용한 5회보다 적게 → 화면 안내', (await txt(pg.locator('#pfCnt'))).includes('그보다 적게 줄일 수 없어요'));
  await pg.fill('[data-pf=reason]', '줄이기'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=이미 유료 5회', { timeout: 10000 });
  t('서버도 막기 · 저장 버튼 숨김', await panel(pg).locator('[data-act=pfSave]').count() === 0);
  await pg.click('[data-act=pfCancel]');
  // 6. 결제만 바꾸면 확인 없이 바로 저장
  await row(pg, 'PPp11a').locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  await pg.fill('[data-pf=cost]', '1700000'); await pg.fill('[data-pp="0.amount"]', '1700000'); await pg.fill('[data-pf=reason]', '추가 할인');
  await pg.click('[data-act=pfSave]'); await pg.waitForFunction(() => PX.passes.find(x => x._id === 'PPp11a').cost === 1700000, null, { timeout: 10000 });
  t('결제만 저장 안내', (await pg.locator('text=수강권을 수정했어요 · 결제').last().innerText()).trim().endsWith('· 결제'));
  const p2 = await P(pg, 'PPp11a');
  t('결제만: 확인 없이 저장 · 이력 1건', p2.cost === 1700000 && p2.log.length === p1.log.length + 1 && p2.log[p2.log.length - 1].act === 'pay', p2.log.slice(-1));
  // 7. 사용한 만큼으로 줄이면 다음 '소진 후 자동 시작' 수강권이 이어받음 (p04)
  await openMember(pg, '가상 회원 04');
  await row(pg, 'PPp04a').locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  await pg.fill('[data-pf=regular]', '4'); await pg.fill('[data-pf=service]', '0');
  const c4 = await txt(pg.locator('#pfCnt'));
  t('소진 안내 (다음 수강권이 이어받음)', c4.includes('소진돼요') && c4.includes('소진 후 자동 시작'), c4);
  await pg.fill('[data-pf=reason]', '4회권 잘못 입력'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=저장 전에 확인해 주세요', { timeout: 10000 });
  const imp4 = await txt(panel(pg).locator('table:has(th:has-text("바뀐 뒤"))').first());
  t('영향 표: 이 수강권 소진', imp4.includes('소진'), imp4);
  t('횟수만 바꾸면 영향 안내에 만료일 자동 변경 안 됨', (await txt(panel(pg).locator('.alert:has-text("저장 전에 확인해 주세요")'))).includes('만료일은 자동 변경되지 않아요'));
  await shot(pg, '5-소진-영향');
  await pg.click('[data-act=pfSave]:has-text("확인했어요 · 저장")'); await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  t('다음 차감 = 자동 시작 수강권', await pg.evaluate(() => PX.plan.p04.next.regular) === 'PPp04b');
  t('대표 화면 오류 없음', !pg.errs.length, pg.errs);
  // 8. 강사 화면엔 '수정' 없음
  const sp = await login(br, 'step1PW1');
  await openMember(sp, '가상 회원 01');
  const sb = await sp.locator('tr:has([data-act=passHist])').first().locator('button').allInnerTexts();
  t("강사: '수정' 없음", !sb.includes('수정'), sb);
  t('강사 화면 오류 없음', !sp.errs.length, sp.errs);
  await br.close();
  console.log(`\n${ok} ok / ${bad} fail`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
