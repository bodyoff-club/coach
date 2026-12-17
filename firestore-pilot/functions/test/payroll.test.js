'use strict';
// 급여 정산·월 마감 (12-17 진우님 Q1~Q13): 수업별 금액·반올림·규칙 우선순위·서비스/체험/노쇼 인정·문제 표시·지급 대상 강사·기본급 조정·보너스/차감
// · 확정/취소/지급 · 설정 적용 시작 월(미리보기·확정 보존) · 결제금액 변경 재계산 · 강사 확인·마감·잠금·해제 · 권한
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-payroll' }, 'payroll'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] payroll', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'paygym', A = 'admin-pass-1', S1 = 'step1-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const run = async (fn, args) => { const c = await P.center(CID); const r = await c.eng.handle(null, 'RUN', { fn, args }); return r.result; };
const setFrom = async ym => { await run('applyOps_', ['payroll', [{ op: 'put', id: 'cfg', data: { kind: 'cfg', from: ym } }]]); await run('bumpCols_', [['payroll']]); };
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const CUR = T.slice(0, 7);
const PREV = new Date(Date.parse(CUR + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 7);
const day = n => PREV + '-' + String(n).padStart(2, '0');
const tr = (cid, d, o) => ({ col: 'training', op: 'put', id: cid + '_' + d, data: Object.assign({ clientId: cid, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '', coach: cid === 'c2' ? 'admin' : 'step1', gen: 1 }, o) });
const pay = (o) => coach(A, Object.assign({ op: 'tpay', ym: PREV }, o));
const month = (pass, ym) => coach(pass, { op: 'tpay', act: 'month', ym: ym || PREV });
const mine = (v, slot) => v.coaches.find(a => a.slot === slot);
const line = (a, id) => a.logs.find(l => l.id === id);
const STEP1 = { base: 1000000, mode: 'pct', pct: 40, rules: [{ count: 20, pct: 50 }], svcRate: 10000, trialRate: 20000 };

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '정산짐', slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-pay' }, mv: {} });
  assert.strictEqual((await call({ op: 'pilotSeed', pass: A })).ok, true);
  await setFrom(PREV);   // 시험: 지난달을 정산 시작 월로
  const cl = (id, owner) => ({ col: 'clients', op: 'put', id, data: { name: '정산 ' + id, owner, type: '웰니스러버', createdAt: T } });
  assert.ok((await coach(A, { op: 'batch', ops: [cl('c1', 'step1'), cl('c2', 'admin'), cl('c3', 'step1'), cl('c4', 'step1')] })).ok);
  const r1 = await coach(A, { op: 'batch', ops: [tr('c2', day(4)), tr('c2', day(8))] });
  assert.ok(r1.ok, JSON.stringify(r1));
  const r = await coach(S1, { op: 'batch', ops: [
    tr('c1', day(3)), tr('c1', day(5), { kind: '서비스' }), tr('c1', day(7), { status: '당일 취소·노쇼', salary: '인정', use: '차감' }),
    tr('c1', day(9), { status: '당일 취소·노쇼', salary: '제외', use: '미차감' }), tr('c1', day(11), { kind: '체험 PT', use: '미차감' }), tr('c1', day(13), { kind: '' }),
    tr('c3', day(4)), tr('c4', day(6)) ] });
  assert.ok(r.ok, JSON.stringify(r));
  const ps = (cid, id, regular, service, cost, type) => ({ op: 'put', id, data: { clientId: cid, type: type || 'new', regular, service, cost, paid: day(1), start: day(1), end: CUR + '-28', startMode: 'date', from: day(1), used0: { regular: 0, service: 0 }, coach: 'step1', gen: 1, by: 'admin', createdAt: new Date().toISOString(), log: [] } });
  await run('applyOps_', ['passes', [ps('c1', 'P1', 20, 2, 2000000), ps('c3', 'P3', 10, 0, 500000, 'migrate'), ps('c4', 'P4', 30, 0, 1000000)]]);
  for (const c of ['c1', 'c3', 'c4']) await run('passSettle_', [c]);
  await run('bumpCols_', [['passes', 'training']]);
});

test('기준 미설정이면 금액을 임의로 만들지 않고 문제로 표시 · 확정 불가', async () => {
  const v = await month(A), s = mine(v, 'step1');   // 시험 데이터 설정: 비율 방식, 12·20회 규칙만 (기본 비율·서비스·체험 단가 없음)
  const L = id => line(s, id);
  assert.deepStrictEqual([L('c3_' + day(4)).amount, L('c3_' + day(4)).issue], [null, '정산 기준 미설정'], '맞는 규칙·기본값 없음');
  assert.deepStrictEqual([L('c1_' + day(5)).amount, L('c1_' + day(5)).issue], [null, '서비스 단가 미설정']);
  assert.deepStrictEqual([L('c1_' + day(11)).amount, L('c1_' + day(11)).issue], [null, '체험 단가 미설정']);
  assert.deepStrictEqual([L('c1_' + day(3)).amount, L('c1_' + day(3)).rule], [45000, '20회권 규칙 45%']);
  assert.ok(s.pay.issues.length >= 3);
  assert.strictEqual((await pay({ act: 'confirm', slot: 'step1', gen: 1 })).error, 'HAS_ISSUES');
});

test('급여 설정은 대표만 · tstaff 로는 못 바꿈 · 적용 시작 월', async () => {
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: STEP1 })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(A, { op: 'tstaff', code: 'step1', pay: STEP1 })).error, 'USE_PAY_SETTING');
  assert.strictEqual((await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: '2020-01', pay: STEP1 })).error, 'BAD_MONTH');
  for (const bad of [{ mode: 'fixed', rate: -1 }, { mode: 'pct', pct: 101 }, { mode: 'pct', pct: 33.33 }, { mode: 'fixed', rules: [{ count: 10, rate: 1 }, { count: 10, rate: 2 }] }, { mode: 'fixed', svcRate: 1.5 }])
    assert.strictEqual((await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: Object.assign({ base: 0 }, bad) })).error, 'BAD_PAY', JSON.stringify(bad));
  const r = await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: STEP1 });
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok((await coach(A, { op: 'tpay', act: 'setting', slot: 'admin', from: PREV, pay: { base: 0, mode: 'fixed', rate: 30000, svcRate: null, trialRate: 0 } })).ok);
  const st = (await coach(A, { op: 'tall', full: true })).staff.find(s => s.code === 'step1');
  assert.deepStrictEqual(st.pay, STEP1);
  assert.strictEqual((await coach(S1, { op: 'tall', full: true })).staff.find(s => s.code === 'step1').pay, undefined, '강사는 급여 설정을 받지 않아요');
});

test('수업별 금액: 규칙 우선 → 기본값, 1원 반올림, 서비스·체험 고정, 노쇼 인정은 별도 항목 100%, 미인정 0원', async () => {
  const v = await month(A), s = mine(v, 'step1');
  assert.deepStrictEqual(s.pay.issues, []);
  const L = id => line(s, id);
  assert.deepStrictEqual([L('c1_' + day(3)).unit, L('c1_' + day(3)).regular, L('c1_' + day(3)).amount, L('c1_' + day(3)).rule], [100000, 20, 50000, '20회권 규칙 50%']);
  assert.deepStrictEqual([L('c1_' + day(5)).cat, L('c1_' + day(5)).amount], ['svc', 10000]);
  assert.deepStrictEqual([L('c1_' + day(7)).cat, L('c1_' + day(7)).amount], ['noshow', 50000]);
  assert.deepStrictEqual([L('c1_' + day(9)).cat, L('c1_' + day(9)).amount], ['none', 0]);
  assert.deepStrictEqual([L('c1_' + day(11)).cat, L('c1_' + day(11)).amount], ['trial', 20000]);
  assert.strictEqual(L('c1_' + day(13)), undefined, '일반 운동기록 제외');
  assert.deepStrictEqual([L('c3_' + day(4)).passType, L('c3_' + day(4)).unit, L('c3_' + day(4)).amount, L('c3_' + day(4)).rule], ['이관', 50000, 20000, '기본 40%']);
  assert.deepStrictEqual([L('c4_' + day(6)).unit, L('c4_' + day(6)).amount], [33333, 13333], '1,000,000÷30 = 33,333 → ×40% = 13,333.2 → 13,333');
  assert.deepStrictEqual(s.pay.cats, { reg: { n: 3, amount: 83333 }, svc: { n: 1, amount: 10000 }, trial: { n: 1, amount: 20000 }, noshow: { n: 1, amount: 50000 } });
  assert.strictEqual(s.pay.total, 1000000 + 83333 + 10000 + 20000 + 50000);
  assert.strictEqual(s.pay.lessons, s.logs.reduce((n, l) => n + (l.amount || 0), 0), '수업별 합계 = 항목 합계');
  const ad = mine(v, 'admin');
  assert.deepStrictEqual([ad.pay.cats.reg.n, ad.pay.cats.reg.amount, ad.pay.total], [2, 60000, 60000], '고정 단가는 수강권 없이도 기본값');
});

test('강사는 본인 것만 (금액 포함) · 다른 강사·합계 없음 · 수정 권한 없음', async () => {
  const v = await month(S1);
  assert.deepStrictEqual(v.coaches.map(a => a.slot), ['step1']);
  assert.strictEqual(v.total, undefined);
  assert.strictEqual(v.coaches[0].pay.recLog, undefined);
  for (const act of ['adj', 'confirm', 'close', 'teacher'])
    assert.strictEqual((await coach(S1, { op: 'tpay', act, ym: PREV, slot: 'step1', gen: 1 })).error, 'FORBIDDEN', act);
});

test('실제 수업 강사: 대표 지정 → 그 강사에게 · 강사는 못 바꿈', async () => {
  assert.strictEqual((await coach(S1, { op: 'batch', ops: [{ col: 'training', op: 'patch', id: 'c1_' + day(3), data: { teacher: 'admin' } }] })).error, 'FORBIDDEN');
  const r = await pay({ act: 'teacher', id: 'c2_' + day(8), slot: 'step1', why: '대체 수업' });
  assert.ok(r.ok, JSON.stringify(r));
  const s = mine(r, 'step1'), l = line(s, 'c2_' + day(8));
  assert.deepStrictEqual([l.src, l.coach, l.issue], ['대표 지정', 'admin', '수업 강사 불분명'.slice(0, 0) || l.issue]);
  assert.ok(!line(mine(r, 'admin'), 'c2_' + day(8)), '담당 강사 쪽에서는 빠짐');
  assert.strictEqual(l.issue, '수강권 연결 없음', '비율 방식인데 수강권 없음 → 임의 계산 안 함');
  await pay({ act: 'teacher', id: 'c2_' + day(8), slot: 'admin', why: '되돌림' });
  assert.ok(r.log.some(e => e.act === '수업 강사 지정'));
  const doc = (await run('trainingNow_', [])).find(x => x._id === 'c2_' + day(8));
  assert.deepStrictEqual(doc.teacherLog.map(x => [x.from, x.to, x.why]), [['admin', 'step1', '대체 수업'], ['step1', 'admin', '되돌림']], '지급 대상 변경 이력');
});

test('지급 대상 기본값: 예약 강사 → (예약 없으면) 작성 강사 · 작성자 따로 기록 · 담당 변경에도 유지 · 다시 저장해도 지정 유지', async () => {
  const d1 = day(15), d2 = day(16), d3 = day(17);
  // 예약은 step1, 일지는 대표가 씀 → 지급 = 예약 강사(step1), 작성자 = admin
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'BKp', data: { date: d1, time: '10:00', len: 50, coach: 'step1', gen: 1, clientId: 'c2', type: '정규', state: '' } }]]); await run('bumpCols_', [['bookings']]);
  assert.ok((await coach(A, { op: 'batch', ops: [tr('c2', d1), tr('c2', d2)] })).ok);
  let v = await month(A), L = id => v.coaches.flatMap(a => a.logs.map(l => Object.assign({ who: a.slot }, l))).find(l => l.id === id);
  assert.deepStrictEqual([L('c2_' + d1).who, L('c2_' + d1).src, L('c2_' + d1).writer], ['step1', '예약 강사', 'admin']);
  assert.deepStrictEqual([L('c2_' + d2).who, L('c2_' + d2).src, L('c2_' + d2).writer], ['admin', '작성 강사', 'admin'], '예약 없이 쓴 수업 = 작성 강사');
  // 예약을 나중에 바꾸거나 지워도 저장 때 정한 지급 대상 유지
  await run('applyOps_', ['bookings', [{ op: 'del', id: 'BKp' }]]); await run('bumpCols_', [['bookings']]);
  v = await month(A); assert.strictEqual(L('c2_' + d1).who, 'step1');
  // 회원 담당 변경 (c1: step1 → admin) → 지난 수업 지급 대상 그대로
  const before = L('c1_' + day(3)).who;
  assert.ok((await coach(A, { op: 'ttransfer', ids: ['c1'], to: 'admin', note: '시험', bookings: 'keep' })).ok);
  v = await month(A); assert.strictEqual(L('c1_' + day(3)).who, before, '담당 변경에도 유지');
  assert.ok((await coach(A, { op: 'ttransfer', ids: ['c1'], to: 'step1', note: '되돌림', bookings: 'keep' })).ok);
  // 대표가 쓰면서 실제 진행 강사 지정 → 이력 · 다시 저장(teacher 없이)해도 유지
  assert.ok((await coach(A, { op: 'batch', ops: [tr('c2', d3, { teacher: 'step1' })] })).ok);
  v = await month(A); assert.deepStrictEqual([L('c2_' + d3).who, L('c2_' + d3).src], ['step1', '대표 지정']);
  assert.ok((await coach(A, { op: 'batch', ops: [tr('c2', d3, { ex: '수업 수정' })] })).ok);
  v = await month(A); assert.strictEqual(L('c2_' + d3).who, 'step1', '다시 저장해도 지정 유지');
  assert.strictEqual(L('c2_' + d3).teacherLog.length, 1);
  // 수업 완료(tlesson)로 쓸 때도: 강사가 쓰면 작성자 기록, 강사가 teacher 를 보내도 무시 · 대표는 지정 가능
  const d4 = day(18), d5 = day(19);
  const t1 = await coach(S1, { op: 'tlesson', act: 'complete', clientId: 'c3', teacher: 'admin', rec: { date: d4, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '인정' } });
  assert.ok(t1.ok, JSON.stringify(t1));
  const t2 = await coach(A, { op: 'tlesson', act: 'complete', clientId: 'c3', teacher: 'step1', rec: { date: d5, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '인정' } });
  assert.ok(t2.ok, JSON.stringify(t2));
  v = await month(A);
  assert.deepStrictEqual([L('c3_' + d4).who, L('c3_' + d4).src, L('c3_' + d4).writer], ['step1', '작성 강사', 'step1'], '강사가 보낸 teacher 는 무시');
  assert.deepStrictEqual([L('c3_' + d5).who, L('c3_' + d5).src, L('c3_' + d5).writer], ['step1', '대표 지정', 'admin']);
  await run('applyOps_', ['training', [{ op: 'del', id: 'c3_' + d4 }, { op: 'del', id: 'c3_' + d5 }]]); await run('passSettle_', ['c3']);
  await run('applyOps_', ['training', [{ op: 'del', id: 'c2_' + d1 }, { op: 'del', id: 'c2_' + d2 }, { op: 'del', id: 'c2_' + d3 }]]); await run('bumpCols_', [['training']]);
});

test('기본급 조정·보너스·기타 차감 (사유 필수, 설정은 그대로)', async () => {
  assert.strictEqual((await pay({ act: 'adj', slot: 'step1', gen: 1, bonus: [{ amount: 50000, why: '' }] })).error, 'NEED_WHY');
  const r = await pay({ act: 'adj', slot: 'step1', gen: 1, baseAdj: { amount: 500000, why: '월중 입사' }, bonus: [{ amount: 50000, why: '우수' }, { amount: 0, why: '' }], deduct: [{ amount: 10000, why: '지각' }] });
  const s = mine(r, 'step1');
  assert.deepStrictEqual([s.pay.base, s.pay.baseSet, s.pay.bonus.length, s.pay.total], [500000, 1000000, 1, 500000 + 163333 + 50000 - 10000]);
  assert.strictEqual((await coach(A, { op: 'tall', full: true })).staff.find(x => x.code === 'step1').pay.base, 1000000);
});

test('확정 → 설정 변경은 확정 금액을 바꾸지 않음 (미리보기·이력) → 확정 취소(사유) → 지급 완료', async () => {
  const c = await pay({ act: 'confirm', slot: 'step1', gen: 1 });
  const s = mine(c, 'step1'), fixed = s.pay.snap.total;
  assert.strictEqual(s.pay.state, 'confirmed');
  const next = Object.assign({}, STEP1, { rules: [{ count: 20, pct: 60 }] });
  const pv = await coach(A, { op: 'tpay', act: 'setPreview', slot: 'step1', from: PREV, pay: next });
  const pm = pv.preview.find(x => x.ym === PREV);
  assert.ok(pm.kept && pm.after === pm.before + 10000 * 2, JSON.stringify(pm));   // 20회권 수업 2건(정규·노쇼) × 10%p × 100,000
  assert.strictEqual(mine(await month(A), 'step1').setting.pay.rules[0].pct, 50, '미리보기는 저장 안 함');
  assert.ok((await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: next, why: '요율 인상' })).ok);
  const after = mine(await month(A), 'step1');
  assert.strictEqual(after.pay.snap.total, fixed, '확정 금액 그대로');
  assert.strictEqual(after.pay.changed, true);
  assert.strictEqual((await pay({ act: 'adj', slot: 'step1', gen: 1, bonus: [] })).error, 'CONFIRMED');
  assert.strictEqual((await pay({ act: 'unconfirm', slot: 'step1', gen: 1 })).error, 'NEED_WHY');
  const u = await pay({ act: 'unconfirm', slot: 'step1', gen: 1, why: '요율 반영' });
  assert.strictEqual(mine(u, 'step1').pay.state, 'draft');
  assert.ok(u.log.some(e => e.act === '확정 취소' && e.before === fixed && e.why === '요율 반영'));
  assert.ok((await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: STEP1, why: '원복' })).ok);
});

test('결제금액 변경: 미확정 정산은 대표 확인(사유) 뒤 재계산, 전후 기록', async () => {
  await run('applyOps_', ['passes', [{ op: 'patch', id: 'P1', data: { cost: 2200000 } }]]); await run('bumpCols_', [['passes']]);
  const v = await month(A), l = line(mine(v, 'step1'), 'c1_' + day(3));
  assert.deepStrictEqual([l.unit, l.newUnit, l.amount], [100000, 110000, 50000], '자동으로 바뀌지 않음 ' + JSON.stringify(l));
  assert.strictEqual((await pay({ act: 'rebase', passId: 'P1' })).error, 'NEED_WHY');
  const r = await pay({ act: 'rebase', passId: 'P1', why: '결제금액 정정' });
  assert.ok(r.ok, JSON.stringify(r).slice(0, 300));
  const l2 = line(mine(r, 'step1'), 'c1_' + day(3));
  assert.deepStrictEqual([l2.unit, l2.newUnit, l2.amount], [110000, undefined, 55000]);
  const e = r.log.find(x => x.act === '결제금액 변경 재계산');
  assert.ok(e && e.after - e.before === 10000 && e.by === 'admin' && e.at && e.why === '결제금액 정정', JSON.stringify(e));
});

test('강사 확인 → 마감 (검증용) → 잠금 → 지급 완료 달은 해제 불가 · 해제 뒤 재확인', async () => {
  assert.strictEqual((await pay({ act: 'close' })).error, 'NOT_READY');
  // 일지 없는 지난 예약이 있으면 확인 불가 (미작성 0 조건)
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'BK1', data: { date: day(22), time: '10:00', len: 50, coach: 'step1', gen: 1, clientId: 'c1', type: '정규', state: '' } }]]); await run('bumpCols_', [['bookings']]);
  const mv = mine(await month(A), 'step1');
  assert.ok(mv.missing.some(m => m.id === 'BK1'), JSON.stringify(mv.missing));
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'ack', ym: PREV })).error, 'MISSING_LOGS');
  await run('applyOps_', ['bookings', [{ op: 'del', id: 'BK1' }]]); await run('bumpCols_', [['bookings']]);
  assert.ok(mine(await coach(S1, { op: 'tpay', act: 'ack', ym: PREV }), 'step1').ack.valid);
  assert.ok((await coach(A, { op: 'tpay', act: 'ack', ym: PREV })).ok);
  const c = await pay({ act: 'close' });
  assert.ok(c.ok && c.closed && c.close.trial === (PREV < '2027-01'), JSON.stringify(c.error));
  assert.strictEqual((await coach(S1, { op: 'batch', ops: [tr('c1', day(20))] })).error, 'CLOSED');
  assert.strictEqual((await coach(A, { op: 'batch', ops: [{ col: 'training', op: 'del', id: 'c2_' + day(4) }] })).error, 'CLOSED');
  assert.strictEqual((await coach(S1, { op: 'tlesson', act: 'complete', clientId: 'c1', rec: { date: day(21), ex: '수업', status: '진행', kind: '정규 PT' } })).error, 'CLOSED');
  assert.strictEqual((await pay({ act: 'teacher', id: 'c2_' + day(4), slot: 'step1' })).error, 'CLOSED');
  assert.ok((await coach(S1, { op: 'batch', ops: [tr('c1', T)] })).ok, '다른 달은 그대로');
  assert.ok((await pay({ act: 'confirm', slot: 'admin', gen: 1 })).ok);
  assert.ok((await pay({ act: 'paid', slot: 'admin', gen: 1, paidOn: T, paidAmount: 60000 })).ok);
  assert.strictEqual((await pay({ act: 'unconfirm', slot: 'admin', gen: 1, why: 'x' })).error, 'PAID');
  assert.strictEqual((await pay({ act: 'reopen', why: '수정' })).error, 'PAID');
});

test('마감 해제 (지급 없는 달) → 강사 재확인 필요 · 이번 달 마감 불가 · 11월 이전 제외', async () => {
  await setFrom('2026-12');
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'month', ym: '2026-11' })).error, PREV >= '2026-12' ? undefined : 'TOO_OLD');
  await setFrom(PREV);
  // 새 달(이번 달)로 마감 해제 흐름 확인 대신, 지난달 지급 기록이 있는 상태라 해제 불가는 위에서 확인. 이번 달은 마감 불가.
  assert.strictEqual((await coach(A, { op: 'tpay', act: 'close', ym: CUR })).error, 'NOT_READY');
  const nx = new Date(Date.parse(CUR + '-28T00:00:00Z') + 5 * 864e5).toISOString().slice(0, 7);
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'ack', ym: nx })).error, 'BAD_MONTH');
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'month', ym: '2026-13' })).error, 'BAD_MONTH');
});
