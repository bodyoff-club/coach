// 수강권 이용기간 수정 + 홀딩 자동 연장 (12-20, 12-20 '수강권 수정' 하나로 합침): 대표 '수정'의 이용기간 → 만료일 연장·변경 이력 → 시작일 늦추면 옮겨질 수업 목록 확인 뒤 저장
//   → 홀딩 적용(만료일 +일수)·해제(원래대로)·이력 → 강사 화면에는 버튼 없음
// 사용: PROJ=demo-pp<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-period.js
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
const openMember = async (pg, name) => {
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  await pg.click(`tr.click[data-act=phOpen]:has-text("${name}")`); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
};
const row = pg => pg.locator('tr:has([data-act=passHist])').first();
const rowText = async pg => (await row(pg).innerText()).replace(/\s+/g, ' ');
(async () => {
  const br = await chromium.launch();
  const pg = await login(br, 'adminPW1');
  const td = await pg.evaluate(() => todayISO());
  await openMember(pg, '가상 회원 21');
  const p0 = await pg.evaluate(() => { const p = PX.passes.find(x => x._id === 'PPp21a'); return { s: p.usage.aStart, e: p.usage.aEnd, used: p.usage.used }; });
  t('p21 시작 상태: 차감 3회', p0.used === 3, p0);
  // 1. 버튼 위치: '수정' 이 '삭제' 바로 왼쪽, 예전 '결제금액 수정'·'이용기간 수정' 버튼 없음
  const btns = await row(pg).locator('button').allInnerTexts();
  t("'수정' 이 '삭제' 바로 왼쪽 · 예전 버튼 없음", btns.indexOf('수정') >= 0 && btns.indexOf('수정') === btns.indexOf('삭제') - 1 && !btns.includes('이용기간 수정') && !btns.includes('결제금액 수정'), btns);
  // 2. 만료일 연장
  await row(pg).locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  t('양식 기본값 = 지금 기간', await pg.$eval('[data-pf=start]', e => e.value) === p0.s && await pg.$eval('[data-pf=end]', e => e.value) === p0.e);
  await pg.fill('[data-pf=end]', add(p0.e, 14));
  t('일수 바로 계산', (await pg.textContent('#pfDays')).includes('일'), await pg.textContent('#pfDays'));
  await pg.click('[data-act=pfSave]');
  t('사유 없으면 막기', await pg.locator('text=수정 사유를 2글자 이상').count() > 0);
  await pg.fill('[data-pf=reason]', '진단서 확인 연장'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  t('목록에 새 만료일', (await rowText(pg)).includes(p0.s + ' ~ ' + add(p0.e, 14)), await rowText(pg));
  await row(pg).locator('[data-act=passLog]').click(); await pg.waitForSelector('h3:has-text("변경 이력")');
  const log1 = (await pg.locator('.panel:has(h3:has-text("변경 이력"))').innerText()).replace(/\s+/g, ' ');
  t('변경 이력: 이용기간 수정 · 만료 전→후 · 사유 · 대표', log1.includes('이용기간 수정') && log1.includes('만료 ' + p0.e + ' → ' + add(p0.e, 14)) && log1.includes('진단서 확인 연장') && log1.includes('대표'), log1);
  await pg.click('[data-act=passSelClose]');
  // 3. 시작일을 늦추면 기간 밖 수업 목록 → 한 번 더 눌러 저장
  await row(pg).locator('[data-act=passEdit]').click(); await pg.waitForSelector('h3:has-text("수강권 수정")');
  await pg.fill('[data-pf=start]', add(td, -5)); await pg.fill('[data-pf=reason]', '시작일 잘못 입력'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=저장 전에 확인해 주세요', { timeout: 10000 });
  const moved = await pg.locator('.panel:has(h3:has-text("수강권 수정")) table:has(th:has-text("수업일")) tbody tr').allInnerTexts();
  t('옮겨질 수업 2건 · 바뀐 뒤 = 차감 대기', moved.length === 2 && moved.every(x => x.includes('차감 대기')), moved);
  t('저장 전에는 그대로', await pg.evaluate(() => PX.passes.find(x => x._id === 'PPp21a').usage.used) === 3);
  await pg.click('[data-act=pfSave]:has-text("확인했어요 · 저장")'); await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  const p1 = await pg.evaluate(() => { const p = PX.passes.find(x => x._id === 'PPp21a'); return { s: p.usage.aStart, used: p.usage.used }; });
  t('저장 뒤 시작일·차감 1회', p1.s === add(td, -5) && p1.used === 1, p1);
  // 원래대로 되돌리기 (다시 차감)
  await row(pg).locator('[data-act=passEdit]').click(); await pg.fill('[data-pf=start]', p0.s); await pg.fill('[data-pf=reason]', '원래대로'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=저장 전에 확인해 주세요'); await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 수정했어요', { timeout: 10000 });
  t('되돌리면 다시 차감 3회', await pg.evaluate(() => PX.passes.find(x => x._id === 'PPp21a').usage.used) === 3);
  // 4. 홀딩 → 만료일 자동 연장 → 같은 날 해제 → 원래대로
  const e1 = await pg.evaluate(() => PX.passes.find(x => x._id === 'PPp21a').usage.aEnd);
  await row(pg).locator('[data-act=passHold]').click(); await pg.waitForSelector('h3:has-text("홀딩 신청")');
  await pg.fill('[data-pf=until]', add(td, 9)); await pg.fill('[data-pf=reason]', '여행'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=홀딩을 적용했어요', { timeout: 10000 });
  const h = await pg.evaluate(() => { const p = PX.passes.find(x => x._id === 'PPp21a'); return { e: p.usage.aEnd, st: p.usage.state }; });
  t('10일 홀딩 → 만료일 +10 · 홀딩 중', h.e === add(e1, 10) && h.st === '홀딩 중', [e1, h]);
  t('목록에 홀딩 기간 표시', (await rowText(pg)).includes('홀딩 ' + td + ' ~ ' + add(td, 9)), await rowText(pg));
  await row(pg).locator('[data-act=passHold]:has-text("홀딩 해제")').click(); await pg.waitForSelector('text=홀딩을 해제했어요', { timeout: 10000 });
  const u = await pg.evaluate(() => { const p = PX.passes.find(x => x._id === 'PPp21a'); return { e: p.usage.aEnd, st: p.usage.state }; });
  t('해제 → 남은 10일 당겨 원래 만료일', u.e === e1 && u.st === '이용 중', [e1, u]);
  await row(pg).locator('[data-act=passLog]').click(); await pg.waitForSelector('h3:has-text("변경 이력")');
  const log2 = (await pg.locator('.panel:has(h3:has-text("변경 이력"))').innerText()).replace(/\s+/g, ' ');
  t('이력: 홀딩 만료 +10 · 해제 남은 10일 당김', log2.includes('만료 ' + e1 + ' → ' + add(e1, 10)) && log2.includes('남은 10일 당김'), log2);
  t('대표 화면 오류 없음', !pg.errs.length, pg.errs);
  // 5. 강사 화면에는 '수정' 없음 (홀딩은 있음)
  const sp = await login(br, 'step1PW1');
  await openMember(sp, '가상 회원 01');
  const sb = await row(sp).locator('button').allInnerTexts();
  t("강사: '수정' 없음, '홀딩' 있음", !sb.includes('수정') && !sb.includes('이용기간 수정') && sb.includes('홀딩'), sb);
  t('강사 화면 오류 없음', !sp.errs.length, sp.errs);
  await br.close();
  console.log(`\n${ok} ok / ${bad} fail`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
