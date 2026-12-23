'use strict';
// [12-24] 정산 예외: 강사 응답에는 표시만(메모·단가/비율·금액·사유 없음), 대표 응답은 일반/예외 분리 집계, 금액·확정 값·저장된 이력은 그대로
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-payexc' }, 'payexc'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] payexc', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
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
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-exc' }, mv: {} });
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

const SECRETS = /비밀계약|지인 할인|수강권 예외|payOv|"kind":"pct","value"|"memo"/;
const stored = async id => (await coach(A, { op: 'tall', full: true })).passes.find(p => p._id === id);

test('표시 전후 금액·합계 같음, 일반 + 예외 = 수업 금액 합 (빠지거나 두 번 세지 않음)', async () => {
  const b = s1(await month(PREV));
  assert.deepStrictEqual(b.pay.split, { gen: { n: 2, amount: 50000 }, exc: { n: 0, amount: 0 } });
  assert.ok((await passPay({ reason: '비밀계약 사유', payFlag: { on: true, memo: '지인 할인' } })).ok);
  const a = s1(await month(PREV));
  assert.strictEqual(a.pay.total, b.pay.total); assert.strictEqual(a.pay.lessons, b.pay.lessons);
  assert.deepStrictEqual(a.logs.map(l => [l.id, l.amount, l.rule]), b.logs.map(l => [l.id, l.amount, l.rule]));
  assert.deepStrictEqual(a.pay.split, { gen: { n: 1, amount: 0 }, exc: { n: 1, amount: 50000 } });
  assert.deepStrictEqual(a.logs.filter(l => l.exc).map(l => l.id), ['c1_' + day(3)]);
});

test('강사 응답: 표시만 있고 메모·단가/비율·사유·수업 금액은 없음, 저장된 값과 이력은 그대로', async () => {
  assert.ok((await passPay({ reason: '비밀계약 사유', payOv: { kind: 'pct', value: 30 }, payFlag: { on: true, memo: '지인 할인' } })).ok);
  const ad = await stored('P1'); assert.strictEqual(ad.payFlag.memo, '지인 할인'); assert.strictEqual(ad.payOv[0].value, 30);
  assert.ok(ad.log.some(l => l.reason === '비밀계약 사유'), '대표에게는 이력 그대로');
  const all = await coach(S1, { op: 'tall', full: true }), p = all.passes.find(x => x._id === 'P1');
  assert.deepStrictEqual(p.payFlag, { on: true }); assert.ok(!SECRETS.test(JSON.stringify(all.passes)), JSON.stringify(p.log));
  assert.strictEqual(p.log.length, ad.log.length, '이력 줄 수는 같음');
  const v = await month(PREV, S1), a = s1(v), l = L(v, 'c1_' + day(3)), adm = s1(await month(PREV));
  assert.ok(!SECRETS.test(JSON.stringify(v)), JSON.stringify(l));
  assert.deepStrictEqual([l.exc, l.amount, l.unit, l.rule, l.review], [true, null, null, '', undefined]);
  assert.deepStrictEqual(a.pay.split, { exc: { n: 1 } }); assert.strictEqual(a.pay.total, adm.pay.total, '월 합계는 대표와 같음');
  assert.strictEqual(v.coaches.length, 1);
});

test('확정된 달: 나중에 표시를 풀어도 확정 금액·구분 그대로, 강사 확정 내역에도 내부 정보 없음', async () => {
  const b = s1(await month(PREV));
  assert.ok((await coach(A, { op: 'tpay', act: 'confirm', ym: PREV, slot: 'step1', gen: 1 })).ok);
  const raw = JSON.stringify((await db.collection('centers/' + CID + '/payroll').get()).docs.map(d => d.data()));
  assert.ok(!raw.includes('"split"') && !raw.includes('"exc"'), '확정 저장 값에는 새 칸이 안 생겨요');
  const cv = await month(PREV, S1); assert.ok(!SECRETS.test(JSON.stringify(cv)), JSON.stringify(s1(cv).pay.snap));
  assert.ok((await passPay({ reason: '해제', payOv: null, payFlag: { on: false } })).ok);
  const a = s1(await month(PREV));
  assert.strictEqual(a.pay.snap.total, b.pay.total); assert.deepStrictEqual(a.pay.split, b.pay.split);
  assert.ok(!SECRETS.test(JSON.stringify(await month(PREV, S1))));
  assert.ok(!SECRETS.test(JSON.stringify((await coach(S1, { op: 'tall', full: true })).passes)), '해제 뒤 이력에도 없음');
});

test('강사가 등록할 때 쓴 메모: 저장은 되고 대표만 봄 (저장 응답에도 없음)', async () => {
  const r = await coach(S1, { op: 'tpass', act: 'add', clientId: 'c2', reqId: 'exc-add', data: { type: 'new', regular: 10, service: 0, cost: 100000, payments: [{ method: '현금', amount: 100000 }], paid: T, start: T, end: CUR + '-28', startMode: 'date', payFlag: { on: true, memo: '비밀계약 메모' } } });
  assert.ok(r.ok, r.error); assert.ok(!SECRETS.test(JSON.stringify(r)));
  assert.strictEqual((await stored(r.id)).payFlag.memo, '비밀계약 메모');
  assert.deepStrictEqual((await coach(S1, { op: 'tall', full: true })).passes.find(x => x._id === r.id).payFlag, { on: true });
});
