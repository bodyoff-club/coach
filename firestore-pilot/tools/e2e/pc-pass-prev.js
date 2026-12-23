// 직전 수강권 조건 불러오기 (12-20): 수강권 등록 화면의 버튼을 눌렀을 때만 직전 수강권 조건을 채워요
//   불러옴 = 유료/서비스 횟수 · 유효기간(홀딩으로 늘어난 일수 뺀 원래 기간) · 결제금액·결제수단 · 정산 예외 · 수강권 단가/비율(대표만)
//   그대로 = 등록 방식(신규/이관) · 결제 상태(미결제) · 결제일 · 시작 방식 · 변경 이력
//   직전이 이관이어도 신규 결제로 저장하면 매출 제외가 따라오지 않아요. 불러온 뒤 금액(콤마)·횟수·결제일·시작 방식 자유롭게 수정
// 사용: PROJ=demo-prev<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-pass-prev.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const login = async (br, pw) => {
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') pg.errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  return pg;
};
const openNew = async (pg, cid) => { await pg.evaluate(id => { openClient(id, 'pass'); renderAll(); }, cid); await pg.waitForSelector('[data-act=passNew]'); await pg.click('[data-act=passNew]'); await pg.waitForSelector('h3:has-text("수강권 등록")'); };
const panel = async pg => (await pg.locator('.panel:has(h3:has-text("수강권 등록"))').first().innerText()).replace(/\s+/g, ' ');
const val = (pg, k) => pg.$eval(`[data-pf=${k}]`, e => e.value);
(async () => {
  const br = await chromium.launch();
  const pg = await login(br, 'adminPW1');
  const td = await pg.evaluate(() => todayISO());
  // 준비: p12 에 예전 수강권(신규 10회) → 그 뒤 이관 수강권(16+2회, 카드 120만, 정산 예외·비율 45%), 이관 수강권 5일 홀딩
  const a1 = await api('adminPW1', { op: 'tpass', act: 'add', clientId: 'p12', reqId: 'pv-old', data: { type: 'new', regular: 10, service: 0, cost: 500000, paid: add(td, -80), payments: [{ method: '현금', amount: 500000 }], startMode: 'date', start: add(td, -80), end: add(td, 5) } });
  const a2 = await api('adminPW1', { op: 'tpass', act: 'add', clientId: 'p12', reqId: 'pv-mig', data: { type: 'migrate', regular: 16, service: 2, cost: 1200000, paid: add(td, -30), payments: [{ method: '카드', amount: 1200000 }], start: add(td, -30), end: add(td, 60), from: add(td, -2), leftRegular: 10, leftService: 2, payFlag: { on: true, memo: '할인가' }, payOv: { kind: 'pct', value: 45 } } });
  t('준비: 수강권 2개 저장 (등록 때 단가/비율도)', a1.ok && a2.ok, [a1, a2]);
  const h = await api('adminPW1', { op: 'tpass', act: 'hold', clientId: 'p12', id: a2.id, until: add(td, 4), reason: '여행' });
  t('준비: 이관 수강권 5일 홀딩 → 만료일 +5', h.ok !== false, h);
  let sv = await api('adminPW1', { op: 'tall', full: true }); let mp = sv.passes.find(x => x._id === a2.id);
  t('서버: 등록 때 단가/비율 저장 · 이력에 남음', mp.payOv && mp.payOv.length === 1 && mp.payOv[0].kind === 'pct' && mp.payOv[0].value === 45 && mp.log[0].act === 'migrate' && mp.log[0].payOv && mp.log[0].payOv[1] === 'pct:45', [mp.payOv, mp.log[0]]);
  const bad1 = await api('step1PW1', { op: 'tpass', act: 'add', clientId: 'p01', reqId: 'pv-t1', data: { type: 'new', regular: 10, cost: 0, paid: td, startMode: 'date', start: td, end: add(td, 59), payOv: { kind: 'pct', value: 50 } } });
  t('서버: 강사가 등록 때 단가/비율 보내면 막힘', bad1.ok === false || bad1.error === 'FORBIDDEN' || /FORBIDDEN/.test(JSON.stringify(bad1)), bad1);
  await pg.evaluate(async () => { await teamLoad(); renderAll(); });

  // 1. 수강권 없는 회원: 버튼 없음
  await openNew(pg, 'p10');
  t('수강권 기록 없는 회원은 불러오기 버튼 없음', await pg.locator('[data-act=pfPrev]').count() === 0);
  await pg.click('[data-act=pfCancel]');

  // 2. p12: 열기만 하면 자동으로 바뀌지 않음
  await openNew(pg, 'p12');
  const before = { regular: await val(pg, 'regular'), cost: await val(pg, 'cost') };
  t('버튼 보임 · 직전 수강권 요약(이관)', await pg.locator('[data-act=pfPrev]').count() === 1 && (await panel(pg)).includes('PT 16회 + 서비스 2회 · 이관'), await panel(pg));
  t('누르기 전에는 기본값 그대로 (자동 덮어쓰기 없음)', before.regular === '20' && before.cost === '', before);
  await pg.fill('[data-pf=paid]', add(td, -1));   // 현재 기준 결제일 (불러와도 유지돼야 해요)
  await pg.check('input[name=pf_startMode][value=date]');
  await pg.click('[data-act=pfPrev]'); await pg.waitForSelector('#pfPrevDone');
  const pt = await panel(pg);
  t('횟수: 유료 16 · 서비스 2', await val(pg, 'regular') === '16' && await val(pg, 'service') === '2');
  t('유효기간: 홀딩 5일 뺀 원래 91일 (직접 입력) · 만료일 = 시작일 + 90', await pg.evaluate(() => PF.v.dur) === 91 && await val(pg, 'end') === add(td, 90) && await pg.evaluate(() => PF.v.durLock) === true, [await pg.evaluate(() => PF.v.dur), await val(pg, 'end')]);
  t('결제금액 1,200,000 (콤마) · 결제수단 카드 1,200,000', await val(pg, 'cost') === '1,200,000' && await pg.$eval('[data-pp="0.method"][value="카드"]', e => e.checked) && await pg.$eval('[data-pp="0.amount"]', e => e.value) === '1,200,000');
  t('정산 예외 체크 · 메모', await pg.$eval('[data-pf=flag]', e => e.checked) && await val(pg, 'flagMemo') === '할인가');
  t('수강권 단가/비율 45% (대표)', await val(pg, 'ovVal') === '45' && await val(pg, 'ovKind') === 'pct');
  t('결제일은 현재 기준일 그대로', await val(pg, 'paid') === add(td, -1));
  t('등록 방식 신규 결제 · 결제 완료 · 시작 방식 그대로', await pg.$eval('input[name=pf_type][value=new]', e => e.checked) && await pg.$eval('input[name=pf_payState][value=done]', e => e.checked) && await pg.$eval('input[name=pf_startMode][value=date]', e => e.checked));
  t('안내: 이관 건이지만 신규 결제라 매출에 들어감', pt.includes('직전 수강권(PT 16회 + 서비스 2회) 조건을 불러왔어요') && pt.includes('신규 결제'), pt);
  if (SHOT) await pg.locator('.panel:has(h3:has-text("수강권 등록"))').first().screenshot({ path: SHOT + '/1-불러온-뒤.png' });
  // 3. 불러온 뒤 자유롭게 수정: 금액·횟수·결제일·시작 방식
  await pg.fill('[data-pf=cost]', ''); await pg.click('[data-pf=cost]'); await pg.keyboard.type('1300000');
  t('금액 다시 입력: 1,300,000 콤마', await val(pg, 'cost') === '1,300,000');
  await pg.fill('[data-pp="0.amount"]', ''); await pg.click('[data-pp="0.amount"]'); await pg.keyboard.type('1300000');
  await pg.fill('[data-pf=regular]', '20');
  t('횟수 바꿔도 불러온 유효기간(91일) 유지', await pg.evaluate(() => PF.v.dur) === 91);
  await pg.fill('[data-pf=paid]', add(td, -2));
  await pg.check('input[name=pf_startMode][value=after]');
  t('시작 방식 바꾸기 가능 (소진 후 자동 시작)', await pg.$eval('input[name=pf_startMode][value=after]', e => e.checked) && await pg.locator('[data-pf=start]').count() === 0);
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 등록했어요', { timeout: 10000 });
  sv = await api('adminPW1', { op: 'tall', full: true });
  const np = sv.passes.filter(x => x.clientId === 'p12').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).pop();
  t('저장: 신규 결제 (매출 제외 아님) · 이관 정보 없음', np.type === 'new' && !np.used0.regular && !np.used0.service && np.from === '', { type: np.type, from: np.from, used0: np.used0 });
  t('저장: 고친 값 20회+서비스 2 · 1,300,000 · 결제일 −2일 · 자동 시작 91일', np.regular === 20 && np.service === 2 && np.cost === 1300000 && np.paid === add(td, -2) && np.startMode === 'after' && np.days === 91, np);
  t('저장: 정산 예외·단가/비율 따라옴', np.payFlag && np.payFlag.on && np.payFlag.memo === '할인가' && np.payOv && np.payOv[0].value === 45);
  t('저장: 이력은 새로 1줄(등록)만 · 직전 사유·홀딩 이력 안 따라옴', np.log.length === 1 && np.log[0].act === 'add' && !np.hold && !np.holdReason && !np.ext, np.log);
  const ym = add(td, -2).slice(0, 7), sal = await api('adminPW1', { op: 'tsales', ym });
  const ids = (sal.payments || []).map(x => x.id);
  t('매출현황: 새 수강권은 결제일 달 매출에 들어감 (직전 이관 건은 계속 제외)', ids.includes(np._id) && !ids.includes(a2.id), ids);

  // 4. 미결제 상태를 먼저 고른 뒤 불러와도 미결제 유지 (미결제는 별도 선택)
  await openNew(pg, 'p12');
  await pg.check('input[name=pf_payState][value=wait]');
  await pg.click('[data-act=pfPrev]'); await pg.waitForSelector('#pfPrevDone');
  t('미결제 선택 유지 · 예정 금액에 직전 금액 1,300,000', await pg.$eval('input[name=pf_payState][value=wait]', e => e.checked) && await val(pg, 'cost') === '1,300,000' && await pg.locator('[data-pf=paid]').count() === 0);
  await pg.check('input[name=pf_payState][value=done]');
  t('결제 완료로 바꾸면 결제일 = 오늘 그대로', await val(pg, 'paid') === td);
  await pg.click('[data-act=pfCancel]');

  // 5. 강사: 본인 회원(p01) — 단가/비율은 불러오지 않고 칸도 없음
  const a3 = await api('adminPW1', { op: 'tpass', act: 'add', clientId: 'p01', reqId: 'pv-p01', data: { type: 'new', regular: 8, service: 1, cost: 480000, paid: add(td, -10), payments: [{ method: '계좌이체', amount: 480000 }], startMode: 'date', start: add(td, -10), end: add(td, 49), payOv: { kind: 'unit', value: 55000 } } });
  t('준비: p01 수강권 (회당 기준 55,000)', a3.ok, a3);
  const tp = await login(br, 'step1PW1');
  await openNew(tp, 'p01');
  await tp.click('[data-act=pfPrev]'); await tp.waitForSelector('#pfPrevDone');
  const tt = await panel(tp);
  t('강사: 횟수·금액·수단 불러옴', await val(tp, 'regular') === '8' && await val(tp, 'service') === '1' && await val(tp, 'cost') === '480,000' && await tp.$eval('[data-pp="0.method"][value="계좌이체"]', e => e.checked));
  t('강사: 단가/비율 칸도, 따로 정한 단가/비율이 있다는 안내도 없음 (12-24)', await tp.locator('[data-pf=ovVal]').count() === 0 && !tt.includes('단가/비율'), tt);
  await tp.click('[data-act=pfSave]'); await tp.waitForSelector('text=수강권을 등록했어요', { timeout: 10000 });
  sv = await api('adminPW1', { op: 'tall', full: true });
  const tq = sv.passes.filter(x => x.clientId === 'p01').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).pop();
  t('강사 저장: 단가/비율 없이 등록', tq.regular === 8 && !tq.payOv, tq.payOv);
  t('화면 오류 없음', !pg.errs.length && !tp.errs.length, pg.errs.concat(tp.errs));
  console.log(`\n${ok} ok · ${bad} fail`); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
