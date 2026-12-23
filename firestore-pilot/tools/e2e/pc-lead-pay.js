// [12-23 진우님] 상담 회원 체험(상담) 수업 결제 → 상담 회원 표·상담 기록에 보이고 매출현황에 같이 잡혀요. 적기 = 담당 강사·대표, 취소 = 대표만(사유, 기록 남음·매출 제외)
// PLATFORM=1 PROJ=demo-lp<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-pay.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (fn, args) => fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json());
(async () => {
  const br = await chromium.launch(), errs = [];
  const mk = async () => { const p = await br.newPage({ viewport: { width: 1440, height: 1100 } }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  await run('applyOps_', ['leads', [{ op: 'put', id: 'P1', data: { name: '결제상담', owner: 'step1', kind: '웰니스러버', createdAt: '2026-12-01', history: [{ date: '2026-12-01', stage: '체험 PT 예정', body: '첫 상담', at: '2026-12-01T03:00:00.000Z' }] } },
    { op: 'put', id: 'P2', data: { name: '남의상담', owner: 'step2', kind: '웰니스러버', createdAt: '2026-12-01', history: [{ date: '2026-12-01', stage: '보류', body: 'x', at: '2026-12-01T03:00:00.000Z' }] } }]]);
  await run('bumpCols_', [['leads']]);
  let pg = await mk(); await login(pg, 'adminPW1');
  const td = await pg.evaluate(() => todayISO()), mon = td.slice(0, 7);
  const sales = () => pg.evaluate(m => rpc({ op: 'tsales', month: m, _pass: 'adminPW1' }), mon);
  const s0 = await sales();
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(300);
  T('상담 회원 표에 체험 결제 칸(없으면 -)', await pg.evaluate(() => [...document.querySelectorAll('#listTbl thead th')].some(x => x.textContent.includes('체험 결제'))) && (await pg.textContent('#listTbl tr.click:has-text("결제상담")')).includes('-'));
  await pg.click('[data-act=leadEdit][data-id=P1]'); await sleep(200);
  T('상담 기록에 체험 수업 결제 칸(결제일 오늘·금액·결제수단·메모)', await pg.evaluate(() => [...document.querySelectorAll('[data-lp]')].map(x => x.dataset.lp).join()) === 'date,amount,method,note' && await pg.$eval('[data-lp=date]', x => x.value) === td);
  await pg.click('[data-act=leadPayAdd]'); await sleep(200);
  T('  금액 없으면 저장 안 함', (await pg.textContent('#toast')).includes('금액') && await pg.evaluate(() => !(PX.leads.find(l => l._id === 'P1').pays || []).length));
  await pg.fill('[data-lp=amount]', '50,000'); await pg.selectOption('[data-lp=method]', '카드'); await pg.fill('[data-lp=note]', '체험 PT 1회');
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-상담기록-결제입력.png' });
  await pg.click('[data-act=leadPayAdd]'); await idle(pg);
  const p1 = await pg.evaluate(() => JSON.parse(JSON.stringify(PX.leads.find(l => l._id === 'P1').pays || [])));
  T('결제 기록 저장(50,000·카드·오늘·처리자)', p1.length === 1 && p1[0].amount === 50000 && p1[0].method === '카드' && p1[0].date === td && p1[0].by === 'admin' && p1[0].note === '체험 PT 1회', p1);
  T('  상담 기록에 1건·합계', (await pg.textContent('.lpaybox h4')).includes('1건') && (await pg.textContent('.lpaybox')).includes('50,000원'));
  T('  상담 회원 표에 50,000원', (await pg.textContent('#listTbl tr.click:has-text("결제상담")')).includes('50,000원'));
  const s1 = await sales();
  const tr = s1.payments.find(x => x.trial);
  T('매출현황: 결제 합계 +50,000·카드 +50,000·체험 수업 행', s1.gross - s0.gross === 50000 && s1.byMethod['카드'].paid - s0.byMethod['카드'].paid === 50000 && tr && tr.member === '결제상담' && tr.amount === 50000, { g0: s0.gross, g1: s1.gross, tr });
  const dup = await pg.evaluate(() => rpc({ op: 'tleadpay', id: 'P1', act: 'add', date: todayISO(), amount: 1000, method: '현금', reqId: 'same1' }).then(() => rpc({ op: 'tleadpay', id: 'P1', act: 'add', date: todayISO(), amount: 1000, method: '현금', reqId: 'same1' })));
  T('같은 요청 두 번 → 한 번만', dup.dup === true);
  const bad1 = await pg.evaluate(() => rpc({ op: 'tleadpay', id: 'P1', act: 'add', date: addDays(todayISO(), 1), amount: 1000, method: '현금' }).then(() => 'ok', e => e.message));
  const bad2 = await pg.evaluate(() => rpc({ op: 'tleadpay', id: 'P1', act: 'add', date: todayISO(), amount: 1000, method: '상품권' }).then(() => 'ok', e => e.message));
  T('서버: 미래 결제일 BAD_PAY_DATE·없는 결제수단 BAD_METHOD', bad1 === 'BAD_PAY_DATE' && bad2 === 'BAD_METHOD', [bad1, bad2]);
  // 상담 추가하면서 결제
  await pg.click('[data-act=leadCancel]'); await sleep(100); await pg.click('[data-act=leadAdd]'); await sleep(200);
  T('상담 추가 양식에도 체험 수업 결제(선택)', await pg.evaluate(() => [...document.querySelectorAll('.lform [data-lp]')].map(x => x.dataset.lp).join()) === 'date,amount,method,note');
  await pg.fill('[data-lf=full]', '바로결제'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=body]', '전화 상담 뒤 방문 체험');
  await pg.fill('[data-lp=amount]', '40000'); await pg.selectOption('[data-lp=method]', '현금');
  if (SHOT) await pg.screenshot({ path: SHOT + '/0-상담추가-결제.png' });
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const np = await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '바로결제'); return l && JSON.parse(JSON.stringify(l.pays || [])); });
  T('  상담 추가 + 결제 40,000 현금 같이 저장', np && np.length === 1 && np[0].amount === 40000 && np[0].method === '현금', np);
  await pg.click('[data-act=leadAdd]'); await sleep(200);
  await pg.fill('[data-lf=full]', '결제없음'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=body]', '결제 없이'); await pg.click('[data-act=leadSave]'); await idle(pg);
  T('  금액 비우면 상담만', await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '결제없음'); return !!l && !(l.pays || []).length; }));
  const sx = await sales(); T('  매출현황 +40,000', sx.gross - s1.gross === 41000, sx.gross - s1.gross);
  // 강사
  const st = await mk(); await login(st, 'step1PW1');
  const a1 = await st.evaluate(() => rpc({ op: 'tleadpay', id: 'P1', act: 'add', date: todayISO(), amount: 30000, method: '계좌이체', reqId: 'st1' }).then(() => 'ok', e => e.message));
  const a2 = await st.evaluate(() => rpc({ op: 'tleadpay', id: 'P2', act: 'add', date: todayISO(), amount: 30000, method: '계좌이체' }).then(() => 'ok', e => e.message));
  const P1 = (await pg.evaluate(() => teamFull().then(() => JSON.parse(JSON.stringify(PX.leads.find(l => l._id === 'P1').pays)))));
  const a3 = await st.evaluate(p => rpc({ op: 'tleadpay', id: 'P1', act: 'cancel', pid: p, why: '잘못 적음' }).then(() => 'ok', e => e.message), P1[0].id);
  T('강사: 내 상담 회원 결제 적기 OK·남의 상담 회원 FORBIDDEN·취소 FORBIDDEN', a1 === 'ok' && a2 === 'FORBIDDEN' && a3 === 'FORBIDDEN', [a1, a2, a3]);
  T('  강사 화면엔 취소 버튼 없음', await st.evaluate(() => { document.querySelector('.modetabs [data-v=lead]').click(); return new Promise(r => setTimeout(r, 300)); }).then(() => st.click('[data-act=leadEdit][data-id=P1]')).then(() => sleep(200)).then(() => st.evaluate(() => !document.querySelector('[data-act=leadPayCancel]') && !!document.querySelector('[data-act=leadPayAdd]'))));
  // 대표 취소
  await pg.evaluate(() => renderAll()); await sleep(200); await pg.click('[data-act=leadEdit][data-id=P1]'); await sleep(200);
  await pg.click(`[data-act=leadPayCancel][data-v="${P1[0].id}"]`); await sleep(150);
  await pg.click('[data-act=leadPayCancelGo]'); await sleep(200);
  T('대표 취소: 사유 없으면 안 됨', (await pg.textContent('#toast')).includes('사유'));
  await pg.fill('[data-lpx=why]', '카드 결제 취소'); await pg.click('[data-act=leadPayCancelGo]'); await idle(pg);
  const P1b = await pg.evaluate(() => JSON.parse(JSON.stringify(PX.leads.find(l => l._id === 'P1').pays)));
  const c = P1b.find(x => x.id === P1[0].id);
  T('  취소 → 기록 남음(canceled 사유·처리자)·금액 그대로', P1b.length === 3 && c.canceled && c.canceled.why === '카드 결제 취소' && c.canceled.by === 'admin' && c.amount === 50000, P1b);
  const s2 = await sales();
  T('  매출현황에서 빠짐(남은 1,000 + 30,000 + 상담 추가 40,000)', s2.gross - s0.gross === 71000 && !s2.payments.some(x => x.id.endsWith(':' + P1[0].id)), s2.gross - s0.gross);
  T('  표 합계 = 31,000원', (await pg.textContent('#listTbl tr.click:has-text("결제상담")')).includes('31,000원'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-결제-취소-후.png' });
  // 매출현황 화면
  await pg.evaluate(() => { view = 'pay'; PAYX.tab = 'sales'; renderAll(); }); await sleep(200);
  await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await sleep(1500);
  const sv = await pg.textContent('main');
  T('매출현황 화면: 상담 회원·체험 수업 행', sv.includes('결제상담') && sv.includes('체험 수업') && sv.includes('상담 회원'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-매출현황.png' });
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
