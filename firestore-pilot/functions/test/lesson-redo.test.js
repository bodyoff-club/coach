'use strict';
// [12-20] 지난 날짜로 수업일지를 소급 작성·수정하면 그 날짜 이후 차감 수업의 수강권 배정을 다시 계산 — 에뮬레이터 필요
// (앞 수강권이 넘치지 않고, 넘친 수업은 '기존 수강권 소진 후 자동 시작' 수강권으로 넘어가 시작·만료일이 따라와요. 급여 확정 달 배정이 바뀌면 저장 막기)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-lessonredo' }, 'lessonredo'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'lr', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const A = async o => JSON.parse((await eng.handle(JSON.stringify(Object.assign({ as: 'coach', pass: PASS.admin }, o)))).result);
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
let n = 0;
const rec = (cid, date, use) => ({ clientId: cid, date, ex: '소급 검사', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: use || '차감', salary: '인정', reason: '' });
const lesson = (cid, date, id, use) => A({ op: 'tlesson', act: 'complete', clientId: cid, id: id || '', draftId: '', reqId: 'r' + (++n), rec: rec(cid, date, use) });
const addPass = async (cid, data) => { const r = await A({ op: 'tpass', act: 'add', clientId: cid, reqId: 'p' + (++n), data }); assert.ok(r.ok, r.error); return r.id; };
const datePass = (reg, start, end) => ({ type: 'new', regular: reg, service: 0, cost: reg * 70000, paid: start, start, end, payments: [{ method: '카드', amount: reg * 70000 }] });
const afterPass = (reg, days, paid) => ({ type: 'new', regular: reg, service: 0, cost: reg * 70000, startMode: 'after', days, paid, payments: [{ method: '카드', amount: reg * 70000 }] });
async function state(cid) {
  const all = await A({ op: 'tall', full: true });
  const ps = {}; all.passes.filter(p => p.clientId === cid).forEach(p => { ps[p._id] = p.usage; });
  const tr = all.all.data.training.filter(r => r.clientId === cid).sort((a, b) => a.date.localeCompare(b.date));
  return { ps, tr, by: id => tr.filter(r => r.passId === id).map(r => r.date) };
}
const client = id => ({ op: 'put', id, data: { name: '소급 ' + id, type: '웰니스러버', sex: '여', age: 30, createdAt: D(-90), owner: 'admin' } });
const P = {};

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
  await put('clients', ['w1', 'w2'].map(client));
  for (const cid of ['w1', 'w2']) {
    P[cid] = { a: await addPass(cid, datePass(3, D(-30), D(60))), b: await addPass(cid, afterPass(5, 30, D(-25))) };
    for (const d of [-20, -18, -16, -14, -12]) { const x = await lesson(cid, D(d)); assert.ok(x.ok, x.error); }
  }
  const s = await state('w1');
  assert.deepStrictEqual(s.by(P.w1.a), [D(-20), D(-18), D(-16)]);
  assert.strictEqual(s.ps[P.w1.b].aStart, D(-14));
});

test('맨 뒤 날짜 수업은 다른 수업 배정·정산 기준을 건드리지 않아요', async () => {
  const s0 = await state('w2');
  const r = await lesson('w2', D(-10)); assert.ok(r.ok, r.error); assert.deepStrictEqual(r.moved, []);
  const s1 = await state('w2');
  s0.tr.forEach(x => { const y = s1.tr.find(z => z._id === x._id); assert.strictEqual(y.passId, x.passId); assert.deepStrictEqual(y.basis, x.basis); });
});

test('앞 수강권 기간 중 날짜로 소급 작성 → 앞 수강권 3/3 유지, 넘친 수업은 자동 시작 수강권으로, 시작·만료일 당김', async () => {
  const r = await lesson('w1', D(-17)); assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.moved.map(x => [x.date, x.to]), [[D(-16), P.w1.b]]);
  const s = await state('w1');
  assert.deepStrictEqual(s.by(P.w1.a), [D(-20), D(-18), D(-17)]);
  assert.deepStrictEqual(s.by(P.w1.b), [D(-16), D(-14), D(-12)]);
  assert.strictEqual(s.ps[P.w1.a].leftRegular, 0);
  assert.strictEqual(s.ps[P.w1.b].aStart, D(-16)); assert.strictEqual(s.ps[P.w1.b].aEnd, D(-16 + 29));
  const mv = s.tr.find(x => x.date === D(-16)); assert.strictEqual(mv.basis.passId, P.w1.b);
});

test('수업 날짜를 앞 수강권 기간으로 당겨 수정해도 같아요', async () => {
  const r = await lesson('w1', D(-19), 'w1_' + D(-12)); assert.ok(r.ok, r.error);
  const s = await state('w1');
  assert.deepStrictEqual(s.by(P.w1.a), [D(-20), D(-19), D(-18)]);
  assert.deepStrictEqual(s.by(P.w1.b), [D(-17), D(-16), D(-14)]);
  assert.strictEqual(s.ps[P.w1.b].aStart, D(-17)); assert.strictEqual(s.ps[P.w1.b].aEnd, D(-17 + 29));
});

test('뒤로 미뤄 수정하면 빈자리를 다음 수업이 채우고 자동 시작일도 늦춰져요', async () => {
  const s0 = await state('w1'), id = s0.tr.find(x => x.date === D(-19))._id;
  const r = await lesson('w1', D(-11), id); assert.ok(r.ok, r.error);
  const s = await state('w1');
  assert.deepStrictEqual(s.by(P.w1.a), [D(-20), D(-18), D(-17)]);
  assert.deepStrictEqual(s.by(P.w1.b), [D(-16), D(-14), D(-11)]);
  assert.strictEqual(s.ps[P.w1.b].aStart, D(-16));
});

test('미차감으로 바꾸면 그 이후 배정을 다시 맞춰요', async () => {
  const s0 = await state('w1'), id = s0.tr.find(x => x.date === D(-18))._id;
  const r = await lesson('w1', D(-18), id, '미차감'); assert.ok(r.ok, r.error);
  const s = await state('w1');
  assert.deepStrictEqual(s.by(P.w1.a), [D(-20), D(-17), D(-16)]);
  assert.deepStrictEqual(s.by(P.w1.b), [D(-14), D(-11)]);
  assert.strictEqual(s.ps[P.w1.b].aStart, D(-14)); assert.strictEqual(s.ps[P.w1.b].aEnd, D(-14 + 29));
});

test('배정이 바뀌는 수업이 급여 확정 달이면 저장을 막아요 (아무것도 바뀌지 않음)', async () => {
  const ym = D(-16).slice(0, 7);
  await put('payroll', [{ op: 'put', id: 'rec~' + ym + '~test~1', data: { kind: 'rec', ym, slot: 'test', gen: 1, state: 'confirmed' } }]);
  const s0 = await state('w2');
  const r = await lesson('w2', D(-17));
  assert.strictEqual(r.error, 'LESSON_PAY_LOCKED');
  const s1 = await state('w2');
  assert.strictEqual(s1.tr.length, s0.tr.length);
  assert.deepStrictEqual(s1.by(P.w2.a), s0.by(P.w2.a));
  await put('payroll', [{ op: 'del', id: 'rec~' + ym + '~test~1' }]);
});
