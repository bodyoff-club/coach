// 수강권 유효기간 기준표 (12-20): 설정 탭 횟수-유효기간 표 저장 → 등록 화면 드롭다운 기본값·만료일 계산·수동 변경 유지 (신규·이관 공통)
// 사용: PROJ=demo-pd<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-passdays.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const td = await pg.evaluate(() => todayISO());
  // 1. 설정 탭 기본표
  await pg.click('#tabs [data-v=set]'); await pg.waitForSelector('text=수강권 유효기간 기준');
  const ns = await pg.$$eval('[data-pd$=".n"]', a => a.map(x => +x.value));
  t('설정 기본 횟수 8·10·16·20·24·30', JSON.stringify(ns) === '[8,10,16,20,24,30]', ns);
  // 20회 → 100일로 바꾸고, 12회 줄 추가(45일)
  const i20 = ns.indexOf(20); await pg.fill(`[data-pd="${i20}.days"]`, '100');
  await pg.click('[data-act=pdAdd]'); const k = ns.length; await pg.fill(`[data-pd="${k}.n"]`, '12'); await pg.fill(`[data-pd="${k}.days"]`, '45');
  await pg.click('[data-act=pdSave]'); await pg.waitForSelector('text=수강권 유효기간 기준을 저장했어요');
  // 같은 횟수 두 줄 거부
  await pg.click('[data-act=pdAdd]'); await pg.fill(`[data-pd="${k + 1}.n"]`, '12'); await pg.click('[data-act=pdSave]');
  t('같은 횟수 두 줄 거부', await pg.locator('text=같은 횟수가 두 줄 있어요').count() > 0);
  await pg.click(`[data-act=pdDel][data-n="${k + 1}"]`);
  // 새로고침해도 서버에서 유지 (정렬됨)
  await pg.reload(); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pg.click('#tabs [data-v=set]'); await pg.waitForSelector('text=수강권 유효기간 기준');
  const rows = await pg.$$eval('[data-pd$=".n"]', a => a.map(x => x.value + ':' + document.querySelector(`[data-pd="${x.dataset.pd.split('.')[0]}.days"]`).value));
  t('저장값 유지·횟수순 정렬', rows.join(',') === '8:60,10:60,12:45,16:90,20:100,24:120,30:150', rows);
  // 2. 등록 화면 (신규, 지정일)
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  await pg.click('tr.click[data-act=phOpen] >> nth=3'); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('#pfDurSel');
  if (await pg.locator('[data-pf=startMode][value=date]').count()) await pg.check('[data-pf=startMode][value=date]');
  const val = () => pg.$eval('#pfDurSel', s => s.value), end = () => pg.$eval('[data-pf=end]', e => e.value);
  t('직접 입력 칸은 처음에 숨김', !(await pg.isVisible('#pfDurC')));
  t('처음 20회 → 100일 선택', await val() === '100', await val());
  t('만료일 = 시작일 포함 100일', await end() === add(td, 99), await end());
  await pg.fill('[data-pf=regular]', '10');
  t('횟수 10 → 60일', await val() === '60' && await end() === add(td, 59), [await val(), await end()]);
  await pg.fill('[data-pf=regular]', '12');
  t('표에 추가한 12회 → 45일', await val() === '45' && await end() === add(td, 44), [await val(), await end()]);
  await pg.fill('[data-pf=regular]', '14');
  t('표에 없는 14회 → 아래 가까운 12회 45일', await val() === '45', await val());
  t('입력 중 포커스 유지', await pg.evaluate(() => document.activeElement && document.activeElement.dataset.pf === 'regular'));
  // 드롭다운 변경 → 고정
  await pg.selectOption('#pfDurSel', '120');
  t('드롭다운 120일 → 만료일 계산', await end() === add(td, 119), await end());
  await pg.fill('[data-pf=regular]', '30');
  t('드롭다운 고른 뒤 횟수 바꿔도 유지', await val() === '120' && await end() === add(td, 119), [await val(), await end()]);
  t('설정 기준으로 버튼 노출', await pg.locator('[data-act=pfDurReset]').count() === 1);
  // 시작일 변경 → 시작일 기준 재계산
  const st2 = add(td, 3); await pg.fill('[data-pf=start]', st2);
  t('시작일 바꾸면 만료일 다시 계산', await end() === add(st2, 119), await end());
  // 직접 입력
  await pg.selectOption('#pfDurSel', 'custom'); await pg.fill('[data-pf=durN]', '75');
  t('직접 입력 75일', await end() === add(st2, 74) && await pg.isVisible('#pfDurC'), await end());
  // 만료일 직접 수정 → 직접 입력으로, 일수 표시
  const e3 = add(st2, 99); await pg.fill('[data-pf=end]', e3);
  t('만료일 수정 → 100일로 표시', await val() === '100' && await pg.$eval('[data-pf=durN]', e => e.value) === '100', await val());
  const e4 = add(st2, 40); await pg.fill('[data-pf=end]', e4);
  t('만료일 수정(41일) → 직접 입력', await val() === 'custom' && await pg.$eval('[data-pf=durN]', e => e.value) === '41', await val());
  await pg.fill('[data-pf=regular]', '8');
  t('만료일 수정 뒤 횟수 바꿔도 만료일 유지', await end() === e4, await end());
  // 설정 기준으로 되돌리기
  await pg.click('[data-act=pfDurReset]');
  t('설정 기준으로 → 8회 60일', await val() === '60' && await end() === add(st2, 59), [await val(), await end()]);
  // 저장
  await pg.fill('[data-pf=cost]', '0');
  { const n0 = await pg.evaluate(() => PX.passes.length); await pg.click('[data-act=pfSave]'); await pg.waitForFunction(n => PX.passes.length > n && !PF, n0, { timeout: 15000 }); }
  const saved = await pg.evaluate(st => PX.passes.find(p => p.start === st) || {}, st2);
  t('저장된 시작·만료', saved.start === st2 && saved.end === add(st2, 59), [saved.start, saved.end]);
  // 3. 소진 후 자동 시작: 같은 드롭다운이 이용기간(일)
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('#pfDurSel');
  await pg.check('[data-pf=startMode][value=after]'); await pg.fill('[data-pf=regular]', '16');
  t('자동 시작도 16회 → 90일', await val() === '90', await val());
  await pg.selectOption('#pfDurSel', '150'); await pg.fill('[data-pf=cost]', '0');
  { const n0 = await pg.evaluate(() => PX.passes.length); await pg.click('[data-act=pfSave]'); await pg.waitForFunction(n => PX.passes.length > n && !PF, n0, { timeout: 15000 }); }
  const s2 = await pg.evaluate(cid => { const a = PX.passes.filter(p => p.clientId === cid && p.startMode === 'after'); return { n: a.length, days: a.map(p => +p.days) }; }, await pg.evaluate(() => PF ? PF.cid : selId));
  t('자동 시작 days = 150 저장', s2.days.includes(150), s2);
  // 4. 이관: 같은 규칙
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('#pfDurSel');
  await pg.check('[data-pf=type][value=migrate]');
  const ms = add(td, -30); await pg.fill('[data-pf=start]', ms); await pg.fill('[data-pf=regular]', '24');
  t('이관 24회 → 120일, 시작일 기준', await val() === '120' && await end() === add(ms, 119), [await val(), await end()]);
  await pg.selectOption('#pfDurSel', '90');
  await pg.fill('[data-pf=regular]', '30');
  t('이관도 드롭다운 고른 뒤 유지', await val() === '90' && await end() === add(ms, 89), [await val(), await end()]);
  await pg.fill('[data-pf=from]', add(td, -1)); await pg.fill('[data-pf=leftRegular]', '20'); await pg.fill('[data-pf=cost]', '0');
  { const n0 = await pg.evaluate(() => PX.passes.length); await pg.click('[data-act=pfSave]'); await pg.waitForFunction(n => PX.passes.length > n && !PF, n0, { timeout: 15000 }); }
  const s3 = await pg.evaluate(() => PX.passes.filter(p => p.type === 'migrate').slice(-1)[0] || {});
  t('이관 저장 시작·만료', s3.type === 'migrate' && s3.start === ms && s3.end === add(ms, 89), [s3.start, s3.end]);
  await pg.screenshot({ path: '/tmp/e2e/passdays.png' });
  t('화면 오류 없음', !errs.length, errs);
  console.log(ok + ' ok, ' + bad + ' fail'); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
