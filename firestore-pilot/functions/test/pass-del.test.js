'use strict';
// [12-18] 수강권 삭제 (대표만·사유 필수·연결 수업 확인·급여 확정 달 막기·이력) — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-passdel' }, 'passdel'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'pd', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const del = (slot, cid, id, o) => coach(slot, Object.assign({ op: 'tpass', act: 'del', clientId: cid, id }, o));
const all = async () => (await coach('admin', { op: 'tall', full: true }));

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
});

test('권한·사유: 강사는 담당 회원이어도 삭제 불가, 사유 2글자 미만 막기', async () => {
  assert.strictEqual((await del('step1', 'p08', 'PPp08b', { reason: '중복 등록' })).error, 'FORBIDDEN');
  assert.strictEqual((await del('admin', 'p08', 'PPp08b', { reason: ' ' })).error, 'NEED_REASON');
  assert.strictEqual((await del('admin', 'p08', 'PPp08b', { reason: 'x' })).error, 'NEED_REASON');
  assert.strictEqual((await del('admin', 'p08', 'nope', { reason: '중복 등록' })).error, 'NOT_FOUND');
});

test('연결 수업 없는 수강권: 바로 삭제 + 이력(notices) + 매출에서 빠짐', async () => {
  const before = await coach('admin', { op: 'tsales', month: today.slice(0, 7) });
  const r = await del('admin', 'p12', 'PPp12b', { reason: '중복 등록' });
  assert.ok(r.ok, r.error); assert.deepStrictEqual(r.lessons, []);
  const a = await all();
  assert.ok(!a.passes.some(p => p._id === 'PPp12b'));
  assert.ok(a.passes.some(p => p._id === 'PPp12a'), '다른 수강권은 그대로');
  const n = a.notices.find(x => x.kind === '수강권 삭제' && x.passId === 'PPp12b');
  assert.ok(n && n.reason === '중복 등록' && n.by === 'admin' && n.clientId === 'p12' && n.at && n.pass && n.pass.regular === 10, JSON.stringify(n));
  const after = await coach('admin', { op: 'tsales', month: today.slice(0, 7) });
  if (addD(-2).slice(0, 7) === today.slice(0, 7)) assert.strictEqual(before.gross - after.gross, 700000);
});

test('차감된 수업이 있으면 목록만 돌려주고, 건수 확인 뒤 연결만 해제 (기본 = 미연결, 자동 재차감 없음)', async () => {
  // p01: 수강권 a + 차감 1회. 같은 기간 새 수강권이 있어도 거기로 자동 차감하지 않아요
  const add = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p01', reqId: 'pd-add', data: { type: 'new', regular: 5, service: 0, cost: 0, payments: [], paid: addD(-40), start: addD(-40), end: addD(30), startMode: 'date' } });
  assert.ok(add.ok, add.error);
  const r1 = await del('admin', 'p01', 'PPp01a', { reason: '횟수 잘못 입력' });
  assert.strictEqual(r1.error, 'HAS_LESSONS'); assert.strictEqual(r1.lessons.length, 1); assert.strictEqual(r1.policy, 'unlink');
  assert.ok((await all()).passes.some(p => p._id === 'PPp01a'), '확인 전에는 지우지 않아요');
  assert.strictEqual((await del('admin', 'p01', 'PPp01a', { reason: '횟수 잘못 입력', confirm: 2 })).error, 'HAS_LESSONS', '건수가 다르면 다시 확인');
  const r2 = await del('admin', 'p01', 'PPp01a', { reason: '횟수 잘못 입력', confirm: 1 });
  assert.ok(r2.ok, r2.error); assert.strictEqual(r2.policy, 'unlink'); assert.ok(r2.lessons[0].unlinked && !r2.lessons[0].to);
  const a = await all(), tr = a.all.data.training.filter(t => t.clientId === 'p01' && t.kind);
  assert.ok(tr.length === 1 && !tr[0].passId && !tr[0].basis && tr[0].unlinked && tr[0].unlinked.from === 'PPp01a' && tr[0].unlinked.by === 'admin', JSON.stringify(tr));
  const np = a.passes.find(p => p._id === add.id); assert.strictEqual(np.usage.used, 0, '새 수강권에서 차감하지 않아요');
  const n = a.notices.find(x => x.kind === '수강권 삭제' && x.passId === 'PPp01a'); assert.ok(n && n.policy === 'unlink' && n.lessons.length === 1);
  // 남은 수강권이 없어도 똑같이 미연결
  const r3 = await del('admin', 'p03', 'PPp03a', { reason: '잘못 등록', confirm: 3 });
  assert.ok(r3.ok, r3.error); assert.ok(r3.lessons.every(l => l.unlinked));
  const a3 = await all(); assert.ok(a3.all.data.training.filter(t => t.clientId === 'p03' && t.kind).every(t => !t.passId && !t.basis && t.unlinked));
});

test('미연결 수업은 급여 정산 오류로 막지 않고 0원 + 수기 조정(adj 표시)으로 맞춰요', async () => {
  const tr = (await all()).all.data.training.find(t => t.clientId === 'p01' && t.unlinked);
  const ym = tr.date.slice(0, 7), slot = String(tr.coach || 'admin');
  const m = await coach('admin', { op: 'tpay', act: 'month', ym });
  const row = m.coaches.find(c => (c.logs || []).some(l => l.id === tr._id));
  assert.ok(row, JSON.stringify(m).slice(0, 300));
  const l = row.logs.find(x => x.id === tr._id);
  assert.ok(l.unlinked, JSON.stringify(l));
  assert.ok(!row.pay.issues.some(x => x.id === tr._id), '미연결 수업은 오류로 막지 않아요');
  assert.ok(row.pay.unlinked >= 1);
  const g = row.gen, s = row.slot;
  const r = await coach('admin', { op: 'tpay', act: 'adj', ym, slot: s, gen: g, bonus: [{ amount: 30000, why: '삭제 수강권 수업 보정', adj: true }, { amount: 10000, why: '우수' }] });
  assert.ok(!r.error, r.error);
  const m2 = await coach('admin', { op: 'tpay', act: 'month', ym });
  const r2 = m2.coaches.find(c => c.slot === s && c.gen === g);
  assert.deepStrictEqual(r2.pay.bonus.map(x => !!x.adj), [true, false]);
});

test('환불 요청·환불 완료 수강권은 삭제 불가', async () => {
  assert.ok((await coach('admin', { op: 'tpass', act: 'stop', clientId: 'p09', id: 'PPp09a', date: today, reason: '이사', amount: 1000 })).ok);
  assert.strictEqual((await del('admin', 'p09', 'PPp09a', { reason: '정리' })).error, 'REFUND_WAIT');
});

test('급여 확정된 달의 수업이 연결돼 있으면 막아요 (PAY_LOCKED)', async () => {
  const a = await all(), t = a.all.data.training.find(x => x.clientId === 'p05' && x.passId === 'PPp05a');
  const ym = t.date.slice(0, 7);
  await run('applyOps_', ['payroll', [{ op: 'put', id: 'rec~' + ym + '~staff2~1', data: { kind: 'rec', ym, slot: 'staff2', gen: 1, state: 'confirmed' } }]]); await run('bumpCols_', [['payroll']]);
  const r = await del('admin', 'p05', 'PPp05a', { reason: '정리', confirm: 5 });
  assert.strictEqual(r.error, 'PAY_LOCKED'); assert.deepStrictEqual(r.months.includes(ym), true);
  assert.ok((await all()).passes.some(p => p._id === 'PPp05a'));
});
