'use strict';
// [12-18] 수강권 정산 오버라이드(비율·회당 기준, 확정된 달 소급 없음) + 정산 예외 + 확인필요 배지(확인됨·확정 뒤 다시 안 뜸)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-payov' }, 'payov'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] payov', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'ovgym', A = 'admin-pass-1', S1 = 'step1-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const run = async (fn, args) => { const c = await P.center(CID); const r = await c.eng.handle(null, 'RUN', { fn, args }); return r.result; };
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), CUR = T.slice(0, 7);
const PREV = new Date(Date.parse(CUR + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 7);
const day = n => PREV + '-' + String(n).padStart(2, '0');
const tr = (cid, d) => ({ col: 'training', op: 'put', id: cid + '_' + d, data: { clientId: cid, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '', coach: 'step1', gen: 1 } });
const month = (ym, pass) => coach(pass || A, { op: 'tpay', act: 'month', ym });
const s1 = v => v.coaches.find(a => a.slot === 'step1');
const L = (v, id) => s1(v).logs.find(l => l.id === id);
const passPay = (o) => coach(A, Object.assign({ op: 'tpass', act: 'pay', clientId: 'c1', id: 'P1', cost: 2000000, payments: [{ method: '카드', amount: 2000000 }], paid: day(1), reason: '예외 단가' }, o));

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '예외짐', slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-ov' }, mv: {} });
  assert.strictEqual((await call({ op: 'pilotSeed', pass: A })).ok, true);
  await run('applyOps_', ['payroll', [{ op: 'put', id: 'cfg', data: { kind: 'cfg', from: PREV } }]]); await run('bumpCols_', [['payroll']]);
  const cl = id => ({ col: 'clients', op: 'put', id, data: { name: '예외 ' + id, owner: 'step1', type: '웰니스러버', createdAt: T } });
  assert.ok((await coach(A, { op: 'batch', ops: [cl('c1'), cl('c2')] })).ok);
  assert.ok((await coach(S1, { op: 'batch', ops: [tr('c1', day(3)), tr('c2', day(4)), tr('c1', CUR + '-01')] })).ok);
  const ps = (cid, id, regular, cost) => ({ op: 'put', id, data: { clientId: cid, type: 'new', regular, service: 0, cost, payments: cost ? [{ method: '카드', amount: cost }] : [], paid: day(1), start: day(1), end: CUR + '-28', startMode: 'date', from: day(1), used0: { regular: 0, service: 0 }, coach: 'step1', gen: 1, by: 'admin', createdAt: new Date().toISOString(), log: [] } });
  await run('applyOps_', ['passes', [ps('c1', 'P1', 20, 2000000), ps('c2', 'P2', 10, 0)]]);
  for (const c of ['c1', 'c2']) await run('passSettle_', [c]);
  await run('bumpCols_', [['passes', 'training']]);
  assert.ok((await coach(A, { op: 'tpay', act: 'setting', slot: 'step1', from: PREV, pay: { base: 0, mode: 'pct', pct: 40, rules: [{ count: 20, pct: 50 }], svcRate: 0, trialRate: 0 } })).ok);
});

test('오버라이드 없으면 기존 계산 그대로 · 결제금액 0원은 확인필요', async () => {
  const v = await month(PREV), a = s1(v);
  assert.deepStrictEqual([L(v, 'c1_' + day(3)).amount, L(v, 'c1_' + day(3)).rule, L(v, 'c1_' + day(3)).review], [50000, '20회권 규칙 50%', undefined]);
  const z = L(v, 'c2_' + day(4)); assert.strictEqual(z.amount, 0); assert.deepStrictEqual(z.review.map(x => [x.t, x.seen]), [['결제금액 0원', false]]);
  assert.strictEqual(a.pay.review.need, 1);
});

test('권한·값 검사: 강사는 결제 수정 불가, 비율 100 초과·회당 기준 소수는 거절', async () => {
  assert.strictEqual((await coach(S1, { op: 'tpass', act: 'pay', clientId: 'c1', id: 'P1', cost: 2000000, payments: [{ method: '카드', amount: 2000000 }], paid: day(1), reason: 'x', payOv: { kind: 'pct', value: 30 } })).error, 'FORBIDDEN');
  assert.strictEqual((await passPay({ payOv: { kind: 'pct', value: 150 } })).error, 'BAD_PAY');
  assert.strictEqual((await passPay({ payOv: { kind: 'unit', value: 10.5 } })).error, 'BAD_PAY');
});

test('비율 오버라이드: 확정 전 달부터 적용 · 확인필요 → 확인됨 → 다시 안 뜸', async () => {
  assert.ok((await passPay({ payOv: { kind: 'pct', value: 30 }, payFlag: { on: true, memo: '지인 할인' } })).ok);
  const p1 = (await coach(A, { op: 'tall', full: true })).passes.find(p => p._id === 'P1');
  assert.deepStrictEqual([p1.payOv.length, p1.payOv[0].from, p1.payOv[0].kind, p1.payOv[0].value, p1.payFlag.memo], [1, PREV, 'pct', 30, '지인 할인']);
  let v = await month(PREV), l = L(v, 'c1_' + day(3));
  assert.deepStrictEqual([l.amount, l.rule], [30000, '수강권 예외 30%']);
  assert.deepStrictEqual(l.review.map(x => x.t), ['정산 예외 · 지인 할인', '수강권 예외 30%']);
  assert.strictEqual(s1(v).pay.review.need, 2);
  const sv = await month(PREV, S1); assert.strictEqual(s1(sv).pay.review.need, 1, '강사에게는 정산 예외·단가/비율 사유는 빼고(표시만) 0원 수강권만 확인필요 [12-24]');
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'review', ym: PREV, slot: 'step1', gen: 1 })).error, 'FORBIDDEN');
  v = await coach(A, { op: 'tpay', act: 'review', ym: PREV, slot: 'step1', gen: 1 }); assert.ok(v.ok, v.error);
  assert.strictEqual(s1(v).pay.review.need, 0);
  const lg = v.log.filter(e => e.act === '확인필요 확인됨').pop(); assert.ok(lg && lg.why === '2건' && lg.items.length === 2 && lg.items[0].name === '예외 c1' && lg.items[0].t.includes('수강권 예외 30%') && lg.items[1].t === '결제금액 0원', JSON.stringify(lg));
  assert.ok(L(v, 'c1_' + day(3)).review.every(x => x.seen));
  // 같은 예외는 다음 달에도 다시 안 떠요
  const c = await month(CUR); assert.strictEqual(s1(c).pay.review.need, 0, JSON.stringify(s1(c).logs.map(x => x.review)));
  assert.strictEqual(L(c, 'c1_' + CUR + '-01').amount, 30000);
});

test('확정된 달은 소급 없음: 확정 뒤 바꾼 오버라이드는 다음 미확정 달부터', async () => {
  const before = s1(await month(PREV)).pay.total;
  const cf = await coach(A, { op: 'tpay', act: 'confirm', ym: PREV, slot: 'step1', gen: 1 }); assert.ok(cf.ok);
  const cl = cf.log.filter(e => /확정/.test(e.act)).pop(); assert.ok(cl.items && cl.items.length >= 1 && /확인필요 \d+건 포함/.test(cl.why), JSON.stringify(cl));
  assert.ok((await passPay({ payOv: { kind: 'unit', value: 200000 }, payFlag: { on: true, memo: '지인 할인' } })).ok);
  const p1 = (await coach(A, { op: 'tall', full: true })).passes.find(p => p._id === 'P1');
  assert.deepStrictEqual([p1.payOv.length, p1.payOv[1].from, p1.payOv[1].kind], [2, CUR, 'unit']);
  const v = await month(PREV), a = s1(v);
  assert.deepStrictEqual([a.pay.state, a.pay.snap.total, a.pay.total, a.pay.changed], ['confirmed', before, before, false]);
  assert.strictEqual(a.pay.review.need, 0, '확정된 달은 배지 없음');
  const c = await month(CUR), l = L(c, 'c1_' + CUR + '-01');
  assert.deepStrictEqual([l.unit, l.amount], [200000, 100000]);   // 회당 기준 200,000 × 20회권 규칙 50%
  assert.strictEqual(s1(c).pay.review.need, 1, '새 오버라이드는 다시 확인필요');
  // 오버라이드 해제 → 기존 계산 (CUR 은 미확정)
  assert.ok((await passPay({ payOv: null, payFlag: { on: false } })).ok);
  const c2 = await month(CUR), l2 = L(c2, 'c1_' + CUR + '-01');
  assert.deepStrictEqual([l2.unit, l2.amount, l2.review], [100000, 50000, undefined]);
  const p1b = (await coach(A, { op: 'tall', full: true })).passes.find(p => p._id === 'P1'); assert.ok(!p1b.payFlag, '정산 예외 해제');
});

test('강사 등록 때 정산 예외 체크·메모', async () => {
  const r = await coach(S1, { op: 'tpass', act: 'add', clientId: 'c2', reqId: 'ov-add', data: { type: 'new', regular: 10, service: 0, cost: 100000, payments: [{ method: '현금', amount: 100000 }], paid: T, start: T, end: CUR + '-28', startMode: 'date', payFlag: { on: true, memo: '패키지 분할' } } });
  assert.ok(r.ok, r.error);
  const p = (await coach(A, { op: 'tall', full: true })).passes.find(x => x._id === r.id);
  assert.deepStrictEqual([p.payFlag.on, p.payFlag.memo, p.payFlag.by], [true, '패키지 분할', 'step1']);
});

test('0원 수강권: 금액을 고쳤다가 다시 0원으로 되돌리면 확인필요가 다시 떠요', async () => {
  const z = async () => (await month(CUR)).coaches.flatMap(a => a.logs).find(l => l.id === 'c2z_' + CUR + '-02');
  await coach(A, { op: 'batch', ops: [{ col: 'training', op: 'put', id: 'c2z_' + CUR + '-02', data: { clientId: 'c2', date: CUR + '-02', ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '', coach: 'step1', gen: 1 } }] });
  await run('passSettle_', ['c2']); await run('bumpCols_', [['training']]);
  let l = await z(); assert.deepStrictEqual(l.review.map(y => [y.t, y.seen]), [['결제금액 0원', true]], '앞 달에 확인한 0원 수강권은 안 떠요');
  const pp = (cost, pays) => coach(A, { op: 'tpass', act: 'pay', clientId: 'c2', id: 'P2', cost, payments: pays, paid: day(1), reason: '금액 정정' });
  assert.ok((await pp(500000, [{ method: '카드', amount: 500000 }])).ok); l = await z(); assert.ok(!l.review, '금액 넣으면 0원 사유 없음');
  assert.ok((await pp(0, [])).ok); l = await z(); assert.deepStrictEqual(l.review.map(y => [y.t, y.seen]), [['결제금액 0원', false]], '다시 0원 → 확인필요 다시');
});
