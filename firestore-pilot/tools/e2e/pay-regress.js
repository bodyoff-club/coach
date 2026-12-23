// [12-19 진우님] 정산 회귀 7개 시나리오 — 예상 금액 vs 실제(서버·화면) vs 배지/이력, PASS/FAIL 표(JSON)
//  실행: PAY_FROM=2026-12 PROJ=demo-reg<새 이름> node tools/e2e/server.js hosting/out/team &  →  PROJ=<같은 이름> node tools/e2e/pay-regress.js [결과.json]
//  가상 회원(seed)만 써요. 12월 수업을 지우고 시나리오 수업만 넣어요. 2027-01 수업은 '다음 달' 확인용으로 미리 넣어요.
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const F = require('path').join(__dirname, '..', '..', 'functions');
const R = require('module').createRequire(F + '/index.js');
const { initializeApp } = R('firebase-admin/app'); const { getFirestore } = R('firebase-admin/firestore');
const { Engine2 } = require(F + '/gasrt/engine2');
const { chromium } = require('playwright');
const db = getFirestore(initializeApp({ projectId: process.env.PROJ }));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const E = new Engine2(db, { center: 'bodyoff', gasDir: F + '/gas', slotPasses: PASS, extra: [F + '/gasrt/seed-pilot.js'] });
const run = (fn, args) => E.handle(null, 'RUN', { fn, args });
const B = 'http://127.0.0.1:8090', DEC = '2026-12', JAN = '2027-01';
const api = async (req, pass = 'adminPW1') => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const rows = []; let bad = 0;
const rec = (sc, item, expect, actual, extra) => { const pass = JSON.stringify(expect) === JSON.stringify(actual); if (!pass) bad++; rows.push({ sc, item, expect, actual, pass, extra: extra || '' }); console.log((pass ? 'PASS' : 'FAIL') + ` [${sc}] ${item} · 예상 ${JSON.stringify(expect)} · 실제 ${JSON.stringify(actual)}`); };
const month = ym => api({ op: 'tpay', act: 'month', ym });
const co = (v, slot) => v.coaches.find(a => a.slot === slot);
const line = (v, slot, id) => (co(v, slot) || { logs: [] }).logs.find(l => l.id === id) || {};
const tall = async () => api({ op: 'tall', full: true });
const passPay = (cid, id, payOv, payFlag) => api({ op: 'tpass', act: 'pay', clientId: cid, id, cost: 2000000, payments: [{ method: '카드', amount: 2000000 }], paid: '2026-11-01', reason: '회귀 시험', payOv, payFlag });

(async () => {
  for (let i = 0; i < 40; i++) { if (JSON.parse(await (await fetch(B + '/seed')).text())) break; await new Promise(r => setTimeout(r, 500)); }
  // 준비: 11월 이후 수업 비우기 → 시나리오 회원·수강권·수업
  const a0 = await tall();
  await run('applyOps_', ['training', a0.all.data.training.filter(t => t.date >= '2026-11-01').map(t => ({ op: 'del', id: t._id }))]);
  const bk = (a0.all.data.bookings || []).filter(b => b.date >= '2026-11-01').map(b => ({ op: 'del', id: b._id })); if (bk.length) await run('applyOps_', ['bookings', bk]);
  const C = [['r1', 'staff2', '회귀 확정'], ['r2', 'step1', '회귀 이월'], ['r3', 'admin', '회귀 고정'], ['r4a', 'staff1', '회귀 비율A'], ['r4b', 'staff1', '회귀 회당B'], ['r4c', 'staff1', '회귀 기본C'], ['r5z', 'staff1', '회귀 0원'], ['r5u', 'staff1', '회귀 미연결'], ['r5v', 'staff1', '회귀 미연결2']];
  await api({ op: 'batch', ops: C.map(([id, owner, name]) => ({ col: 'clients', op: 'put', id, data: { name, owner, type: '웰니스러버', createdAt: '2026-11-01' } })) });
  const ps = (cid, id, regular, cost, owner, type) => ({ op: 'put', id, data: { clientId: cid, type: type || 'new', regular, service: 0, cost, payments: cost ? [{ method: '카드', amount: cost }] : [], paid: '2026-11-01', start: '2026-11-01', end: '2027-03-31', startMode: 'date', from: '2026-11-01', used0: { regular: 0, service: 0 }, coach: owner, gen: 1, by: 'admin', createdAt: '2026-11-01T00:00:00Z', log: [] } });
  await run('applyOps_', ['passes', [ps('r1', 'R1', 20, 2000000, 'staff2'), ps('r2', 'R2', 20, 2000000, 'step1'), ps('r3', 'R3', 20, 1000000, 'admin'), ps('r4a', 'R4A', 20, 2000000, 'staff1'), ps('r4b', 'R4B', 20, 2000000, 'staff1'), ps('r4c', 'R4C', 20, 2000000, 'staff1'), ps('r5z', 'R5Z', 10, 0, 'staff1', 'migrate'), ps('r5u', 'R5U', 10, 700000, 'staff1'), ps('r5v', 'R5V', 10, 700000, 'staff1')]]);
  const tr = (cid, d, coach) => ({ op: 'put', id: cid + '_' + d, data: { clientId: cid, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '', coach, gen: 1, payTo: coach, payToGen: 1, paySrc: '작성 강사' } });
  await run('applyOps_', ['training', [tr('r1', '2026-12-02', 'staff2'), tr('r2', '2026-12-03', 'step1'), tr('r2', '2027-01-05', 'step1'), tr('r3', '2026-12-04', 'admin'), tr('r3', '2026-12-05', 'admin'), tr('r3', '2026-12-06', 'admin'),
    tr('r4a', '2026-12-07', 'staff1'), tr('r4b', '2026-12-08', 'staff1'), tr('r4c', '2026-12-09', 'staff1'), tr('r5z', '2026-12-10', 'staff1'), tr('r5u', '2026-12-11', 'staff1'), tr('r5z', '2027-01-06', 'staff1'), tr('r5v', '2027-01-07', 'staff1')]]);
  for (const [c] of C) await run('passSettle_', [c]);
  await run('bumpCols_', [['passes', 'training', 'clients', 'bookings']]);
  const pct = { base: 0, mode: 'pct', pct: 40, rules: [{ count: 20, pct: 50 }], svcRate: 0, trialRate: 0 };
  for (const s of ['step1', 'staff1', 'staff2']) await api({ op: 'tpay', act: 'setting', slot: s, from: DEC, pay: pct });
  await api({ op: 'tpay', act: 'setting', slot: 'admin', from: DEC, pay: { base: 0, mode: 'fixed', rate: 30000, rules: [], svcRate: 0, trialRate: 0 } });
  await api({ op: 'tpass', act: 'del', clientId: 'r5u', id: 'R5U', reason: '회귀 시험 삭제', confirm: 1 });
  await api({ op: 'tpass', act: 'del', clientId: 'r5v', id: 'R5V', reason: '회귀 시험 삭제', confirm: 1 });
  let v;

  // 1. 확정·지급 완료 달: 오버라이드·수기 조정 입력해도 스냅샷 불변
  v = await month(DEC); rec(1, '12월 수업 금액 (20회권 50% × 회당 100,000)', 50000, line(v, 'staff2', 'r1_2026-12-02').amount);
  await api({ op: 'tpay', act: 'confirm', ym: DEC, slot: 'staff2', gen: 1 });
  await api({ op: 'tpay', act: 'paid', ym: DEC, slot: 'staff2', gen: 1, paidOn: '2026-12-19', paidAmount: 50000 });
  const o1 = await passPay('r1', 'R1', { kind: 'pct', value: 30 });
  const adj1 = await api({ op: 'tpay', act: 'adj', ym: DEC, slot: 'staff2', gen: 1, bonus: [{ amount: 10000, why: '회귀', adj: true }] });
  v = await month(DEC); const c1 = co(v, 'staff2');
  rec(1, '지급 완료 뒤 확정 금액·지금 계산·변경 표시', [50000, 50000, false, 'paid'], [c1.pay.snap.total, c1.pay.total, !!c1.pay.changed, c1.pay.state]);
  rec(1, '오버라이드 적용 시작 달 / 수기 조정 입력', ['2027-01', 'CONFIRMED'], [((await tall()).passes.find(p => p._id === 'R1').payOv || [])[0] && (await tall()).passes.find(p => p._id === 'R1').payOv[0].from, adj1.error || (o1.ok ? 'ok' : o1.error)]);
  rec(1, '지급 완료 달 배지', 0, c1.pay.review.need, '엣지: 확정 취소로 풀린 달(지급 전)은 다음 저장부터 그 달이 미확정으로 계산돼요');

  // 2. 미확정 12월 반영 → 12월 확정 → 1월 전환
  await passPay('r2', 'R2', { kind: 'pct', value: 30 });
  let p2 = (await tall()).passes.find(p => p._id === 'R2'); v = await month(DEC);
  rec(2, '미확정 12월에 30% → 시작 달 · 12월 금액', ['2026-12', 30000], [p2.payOv[0].from, line(v, 'step1', 'r2_2026-12-03').amount]);
  await api({ op: 'tpay', act: 'confirm', ym: DEC, slot: 'step1', gen: 1 });
  await passPay('r2', 'R2', { kind: 'pct', value: 35 });
  p2 = (await tall()).passes.find(p => p._id === 'R2'); v = await month(DEC); const vj = await month(JAN);
  rec(2, '12월 확정 뒤 35% → 시작 달 · 12월 확정 금액 · 1월 금액', ['2027-01', 30000, false, 35000], [p2.payOv[1].from, co(v, 'step1').pay.snap.total, !!co(v, 'step1').pay.changed, line(vj, 'step1', 'r2_2027-01-05').amount], '엣지: 한 수강권 수업을 강사 둘이 나눠 했고 한 명만 확정하면 그 달 전체를 잠긴 달로 봐서 다음 달부터');

  // 3. 고정 금액 강사: 금액 그대로 + 배지 + 참고 차액
  v = await month(DEC); const t3 = co(v, 'admin').pay.total;
  await passPay('r3', 'R3', { kind: 'unit', value: 40000 }, { on: true, memo: '40000' });
  v = await month(DEC); const c3 = co(v, 'admin');
  rec(3, '금액 · 배지 · 참고 차액(미반영분)', [t3, 90000, 3, 30000, 3], [c3.pay.total, c3.pay.lessons, c3.pay.review.need, c3.pay.refDiff.pending.amount, c3.pay.refDiff.pending.n], '엣지: 정산 예외만 체크하고 오버라이드는 비우면 참고 차액 없이 배지만 떠요');

  // 4. 비율 강사: % · 원 오버라이드 반영, 다른 수강권과 충돌 없음
  await passPay('r4a', 'R4A', { kind: 'pct', value: 30 }); await passPay('r4b', 'R4B', { kind: 'unit', value: 150000 });
  v = await month(DEC); const c4 = co(v, 'staff1');
  rec(4, 'A 30% · B 회당 150,000 × 50% · C 그대로', [30000, 75000, 50000], [line(v, 'staff1', 'r4a_2026-12-07').amount, line(v, 'staff1', 'r4b_2026-12-08').amount, line(v, 'staff1', 'r4c_2026-12-09').amount]);
  rec(4, '참고 차액 반영분 (−20,000 + 25,000)', [5000, 2], [c4.pay.refDiff.applied.amount, c4.pay.refDiff.applied.n], '엣지: 비율 %를 넣은 수강권은 횟수별 규칙이 바뀌어도 그 비율 그대로라 규칙 변경이 안 먹어요');

  // 5. 0원 이관·미연결: 노출 → 확인됨 → 다음 달 중복 차단, 새 항목만
  rec(5, '12월 0원·미연결 금액 / 사유', [0, 0, '결제금액 0원', '수강권 미연결'], [line(v, 'staff1', 'r5z_2026-12-10').amount, line(v, 'staff1', 'r5u_2026-12-11').amount, (line(v, 'staff1', 'r5z_2026-12-10').review || [])[0].t, (line(v, 'staff1', 'r5u_2026-12-11').review || [])[0].t]);
  rec(5, '12월 확인필요 (A·B·0원·미연결)', 4, c4.pay.review.need);
  v = await api({ op: 'tpay', act: 'review', ym: DEC, slot: 'staff1', gen: 1 }); rec(5, '확인됨 뒤 12월 배지 · 금액 변화', [0, c4.pay.total], [co(v, 'staff1').pay.review.need, co(v, 'staff1').pay.total]);
  const j5 = await month(JAN), c5j = co(j5, 'staff1');
  rec(5, '1월: 같은 0원 수강권은 다시 안 뜸 · 새 미연결 1건만', [[], ['수강권 미연결'], 1], [(line(j5, 'staff1', 'r5z_2027-01-06').review || []).filter(y => !y.seen).map(y => y.t), (line(j5, 'staff1', 'r5v_2027-01-07').review || []).filter(y => !y.seen).map(y => y.t), c5j.pay.review.need], '엣지(12-19 수정): 0원 수강권 금액을 고쳤다가 다시 0원으로 되돌리면 확인필요가 다시 떠요 (단위 시험)');

  // 6. 수기 조정·보너스 → 확정 → 처리 이력에 회원·사유·금액
  await api({ op: 'tpay', act: 'adj', ym: DEC, slot: 'admin', gen: 1, bonus: [{ amount: 30000, why: '회당 40,000 차액 3회', adj: true }, { amount: 20000, why: '우수 강사' }], deduct: [{ amount: 5000, why: '비품' }] });
  v = await api({ op: 'tpay', act: 'confirm', ym: DEC, slot: 'admin', gen: 1 });
  const lg = (v.log || []).filter(e => e.slot === 'admin'), la = lg.find(e => e.act.includes('보너스')), lc = lg.filter(e => /확정/.test(e.act)).pop();
  rec(6, '조정 이력 항목 (구분·사유·금액)', ['수기 조정(+)|회당 40,000 차액 3회|30000', '보너스|우수 강사|20000', '기타 차감|비품|-5000'], (la.items || []).map(x => [x.name, x.t, x.amount].join('|')));
  rec(6, '확정 이력: 확인필요 회원·사유·금액 + 조정', [3, '회귀 고정', 30000, 3], [(lc.items || []).filter(x => x.date).length, ((lc.items || []).find(x => x.date) || {}).name, ((lc.items || []).find(x => x.date) || {}).amount, (lc.items || []).filter(x => !x.date).length], '엣지: 이력은 최근 100줄(강사별)·300줄(월 전체)까지만 보관해요');
  const c6 = co(v, 'admin'); rec(6, '확정 금액 = 90,000 + 30,000 + 20,000 − 5,000', 135000, c6.pay.snap.total);

  // 7. PC·모바일·패드(12.9") 합계 = 서버, 조정 영역 맨 위 접힘 · 급여 설정 맨 아래
  v = await month(DEC); const srv = Object.fromEntries(v.coaches.filter(a => a.logs.length || a.pay.state !== 'draft').map(a => [a.alias, (a.pay.snap || a.pay).total]));
  const br = await chromium.launch(), shots = {};
  for (const [dev, vp, mob] of [['PC', { width: 1280, height: 900 }, false], ['패드 12.9 (PC 화면)', { width: 1024, height: 1366 }, false], ['패드 12.9 (모바일 화면)', { width: 1024, height: 1366 }, true], ['모바일', { width: 393, height: 852 }, true]]) {
    const pg = await br.newPage({ viewport: vp, hasTouch: mob || dev.includes('패드'), isMobile: dev === '모바일' });
    if (!mob) {
      await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
      await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('.dsh h2:has-text("정산")'); await pg.evaluate(() => { payOpenOk = true; renderAll(); }); 
      await pg.evaluate(ym => { PAYX.ym = ym; PAYX.data = {}; renderAll(); }, DEC); await pg.waitForFunction(ym => PAYX.data[ym] && PAYX.data[ym].coaches, DEC, { timeout: 15000 }); await pg.waitForTimeout(300);
      const ui = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('tr[data-act=payOpen]')].map(tr => [tr.querySelector('td b').textContent, Number((tr.children[tr.children.length - (isAdminView() ? 4 : 3)].querySelector('b') || tr.children[0]).textContent.replace(/[^0-9]/g, ''))])));
      rec(7, dev + ' 강사별 세전 합계 = 서버', srv, ui);
      await pg.click('tr[data-act=payOpen]:has-text("' + co(v, 'staff1').alias + '")'); await pg.waitForTimeout(300);
      const order = await pg.evaluate(() => { const d = [...document.querySelectorAll('#main .panel')].find(p => p.querySelector('.adjBox')); const box = d && d.querySelector('.adjBox'); const bar = [...document.querySelectorAll('#main .bar')].find(b => (b.firstElementChild || {}).textContent === '급여 설정'); return { top: !!(box && box === d.querySelector('h3').nextElementSibling), closed: !!box && !box.querySelector('[data-pay]'), setLast: !!(bar && d && (d.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING)) }; });
      rec(7, dev + ' 조정 영역 맨 위·접힘 / 급여 설정은 상세 아래', [true, true, true], [order.top, order.closed, order.setLast]);
    } else {
      await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', 'adminPW1'); await pg.click('#loginForm button');
      await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(400);
      await pg.evaluate(ym => { month = ym; go(4); TEAM.payOk = true; scheduleView(3); }, DEC); await pg.waitForFunction(ym => TEAM.pay[ym] && TEAM.pay[ym].coaches, DEC, { timeout: 10000 }); await pg.waitForTimeout(400);
      const ui = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('.payrollRow')].map(b => [b.querySelector('.grow b').textContent, Number(b.querySelector('span:last-child b').textContent.replace(/[^0-9]/g, ''))])));
      rec(7, dev + ' 강사별 세전 합계 = 서버', srv, ui);
      const k = await pg.evaluate(al => { const i = TEAM.payA.findIndex(a => a.alias === al && a.slot); TEAM.payCoach(i); const s = document.querySelector('#sheet'), d = s.querySelector('details.adjTop'); return { top: !!d && s.querySelector('details.adjTop, .payTable') === d, closed: !!d && !d.open }; }, co(v, 'staff1').alias);
      rec(7, dev + ' 조정 영역 맨 위·접힘', [true, true], [k.top, k.closed]);
    }
    await pg.screenshot({ path: '/tmp/e2e/pay-regress-' + dev.replace(/[^가-힣A-Za-z0-9]/g, '') + '.png', fullPage: false }); await pg.close();
  }
  await br.close();
  require('fs').writeFileSync(process.argv[2] || '/tmp/pay-regress.json', JSON.stringify(rows, null, 1));
  console.log('PASS', rows.length - bad, 'FAIL', bad); if (bad) process.exitCode = 1;
})().catch(e => { console.log('ERR', e); process.exitCode = 1; });
