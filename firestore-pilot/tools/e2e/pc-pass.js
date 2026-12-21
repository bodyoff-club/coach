const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await log();
  await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  console.log('login', await log());
  const hasCol = await pg.locator('thead th', { hasText: '수강권' }).count(); console.log('list pass col', hasCol);
  // open p01 via hub tab
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  await pg.screenshot({ path: '/tmp/e2e/hub.png', fullPage: true }).catch(()=>{});
  await pg.click('tr.click[data-act=phOpen] >> nth=0'); await pg.click('#phDetail [data-act=passOpen]');
  await pg.waitForSelector('text=전체 잔여'); await pg.waitForTimeout(800);
  console.log('open', await log());
  const name = await pg.locator('h2').first().textContent(); console.log('member', name);
  // new pass: 신규, 소진 후 자동 시작 or date
  await pg.click('[data-act=passNew]');
  await pg.fill('[data-pf=regular]', '10'); await pg.fill('[data-pf=service]', '2'); await pg.fill('[data-pf=cost]', '500000');
  await pg.check('[data-pp="0.method"][value="카드"]'); await pg.fill('[data-pp="0.amount"]', '300000');
  await pg.click('[data-act=pfPayAdd]'); await pg.check('[data-pp="1.method"][value="현금"]'); await pg.fill('[data-pp="1.amount"]', '200000');
  console.log('sum', await pg.textContent('#pfSum'));
  await pg.check('[data-pf=startMode][value=after]'); await pg.selectOption('#pfDurSel', '60');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 등록했어요');
  await pg.waitForTimeout(500);
  console.log('add', await log());
  const rows = await pg.locator('table.grid tbody tr').allTextContents(); console.log('rows', rows.map(r => r.replace(/\s+/g, ' ').slice(0, 160)));
  // 이용내역 on first pass
  await pg.click('[data-act=passHist] >> nth=0'); await pg.waitForSelector('text=이용내역 닫기');
  console.log('hist', (await pg.locator('.panel', { hasText: '이용내역' }).last().textContent()).replace(/\s+/g, ' ').slice(0, 300));
  // hold first live
  await pg.click('[data-act=passHold] >> nth=0'); await pg.fill('[data-pf=reason]', '여행'); await pg.click('[data-act=pfSave]');
  await pg.waitForSelector('text=홀딩을 적용했어요').catch(() => console.log('hold toast missing', ));
  await pg.waitForTimeout(400); console.log('hold', await log());
  // unhold
  await pg.click('[data-act=passHold] >> nth=0'); await pg.waitForSelector('text=홀딩을 해제했어요').catch(() => console.log('unhold toast missing'));
  await pg.waitForTimeout(400);
  // pay edit on new pass (last row '수정' = 수강권 수정)
  await pg.click('[data-act=passEdit] >> nth=-1'); await pg.fill('[data-pf=cost]', '450000'); await pg.fill('[data-pp="0.amount"]', '250000'); await pg.fill('[data-pf=reason]', '할인 적용');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 수정했어요');
  await pg.click('[data-act=passLog] >> nth=-1'); await pg.waitForTimeout(200);
  console.log('log', (await pg.locator('.panel', { hasText: '변경 이력' }).last().textContent()).replace(/\s+/g, ' ').slice(0, 300));
  // stop with refund on new pass
  await pg.click('[data-act=passStop] >> nth=-1'); await pg.fill('[data-pf=reason]', '이사'); await pg.fill('[data-pf=amount]', '100000');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=환불 요청을 남겼어요');
  await pg.waitForTimeout(400);
  // refund complete
  await pg.click('[data-act=passRefund] >> nth=0'); await pg.check('[data-pf=method][value="계좌이체"]'); await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=환불 완료를 기록했어요');
  // hub: notices + sales
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('text=대표 알림');
  await pg.click('#tabs [data-v=pay]'); await pg.click('[data-act=payTab][data-v=sales]'); await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  console.log('sales', (await pg.locator('.panel', { hasText: '대표 전용 매출현황' }).textContent()).replace(/\s+/g, ' ').slice(0, 400));
  await pg.screenshot({ path: '/tmp/e2e/hub2.png', fullPage: true });
  const nb = await pg.locator('[data-act=noticeCheckAll]').count(); if (nb) { await pg.click('[data-act=noticeCheckAll]'); await pg.waitForSelector('text=확인했어요'); }
  console.log('notices read', nb, await log());
  // coach view
  const p2 = await br.newPage({ viewport: { width: 1400, height: 1000 } }); p2.on('pageerror', e => errs.push('coach ' + e.message)); p2.on('dialog', d => d.accept());
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'step1PW1'); await p2.click('[data-act=login]');
  await p2.waitForSelector('table.grid tbody tr.click');
  await p2.click('#tabs [data-v=pass]'); await p2.waitForSelector('#phTbl');
  console.log('coach hub has sales', await p2.locator('text=매출현황').count(), 'notices', await p2.locator('text=대표 알림').count());
  await p2.click('tr.click[data-act=phOpen] >> nth=0'); await p2.click('#phDetail [data-act=passOpen]'); await p2.waitForSelector('text=전체 잔여');
  await p2.click('[data-act=passNew]');
  console.log('coach migrate option', await p2.locator('[data-pf=type][value=migrate]').count(), 'pay edit btns', await p2.locator('[data-act=passEdit]').count());
  await p2.screenshot({ path: '/tmp/e2e/coach.png', fullPage: true });
  // other coach changes → admin poll gets delta
  await p2.fill('[data-pf=regular]', '8'); await p2.fill('[data-pf=cost]', '400000'); await p2.check('[data-pp="0.method"][value="현금"]'); await p2.fill('[data-pp="0.amount"]', '400000');
  await p2.click('[data-act=pfSave]'); await p2.waitForSelector('text=수강권을 등록했어요');
  console.log('coach rows', (await p2.locator('table.grid tbody tr').allTextContents()).map(r => r.replace(/\s+/g, ' ').slice(0, 120)));
  await log();
  await pg.evaluate(() => poll()); await pg.waitForTimeout(800); console.log('admin poll', await log());
  console.log('PX.notices', await pg.evaluate(() => JSON.stringify(PX.notices.slice(-3))), await pg.evaluate(() => view));
  await pg.click('#tabs [data-v=pass]'); await pg.click('[data-act=phNote]');
  await pg.waitForSelector('[data-act=noticeCheckAll]'); console.log('admin notice', (await pg.locator('.panel', { hasText: '대표 알림' }).textContent()).replace(/\s+/g, ' ').slice(0, 200));
  await pg.click('[data-act=noticeCheckAll]'); await pg.waitForSelector('text=확인했어요'); console.log('read', await log());
  // 부분 갱신을 여러 번 합친 결과 = 처음부터 다시 받은 결과?
  console.log('consistency', await pg.evaluate(async () => {
    const r = await rpc({ op: 'tall', full: true }), bad = [];
    const srt = a => JSON.stringify([...a].map(x => JSON.stringify(x, Object.keys(x).sort())).sort());
    COLS.forEach(c => { if (['settings'].includes(c)) return; if (srt(D[c] || []) !== srt(r.all.data[c] || [])) bad.push(c + ' ' + (D[c] || []).length + '/' + (r.all.data[c] || []).length); });
    const pp = a => srt(a.map(p => Object.assign({}, p, { usage: Object.assign({}, p.usage) })));
    if (pp(PX.passes) !== pp(r.passes)) bad.push('passes');
    if (JSON.stringify(PX.plan, Object.keys(PX.plan).sort()) !== JSON.stringify(r.passPlan, Object.keys(r.passPlan).sort())) bad.push('plan');
    if (srt(Object.values(TEAMX.ls)) !== srt(Object.values(r.lessonState || {}))) bad.push('ls');
    return bad.length ? bad : 'same';
  }));
  console.log('ERRS', errs);
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
