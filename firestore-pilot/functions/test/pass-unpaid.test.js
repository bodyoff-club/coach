'use strict';
// [12-20] 수강권 미결제(결제대기): 신규·이관 등록, 차감 가능·매출 제외, 결제 완료 전환(결제일 달 매출, 이관은 제외 유지), 이력, 급여 회당 기준 소급 없음 — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-passunpaid' }, 'passunpaid'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'pu', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = (n, d) => new Date(Date.parse(d || today) + n * 864e5).toISOString().slice(0, 10);
const op = (slot, act, cid, id, o) => coach(slot, Object.assign({ op: 'tpass', act, clientId: cid, id }, o));
const all = async () => coach('admin', { op: 'tall', full: true });
const passOf = async id => (await all()).passes.find(p => p._id === id);
const sales = month => coach('admin', { op: 'tsales', month });
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const lesson = (cid, date, owner) => ({ op: 'put', id: cid + '_' + date, data: { clientId: cid, name: cid, date, kind: '정규 PT', use: '차감', status: '진행', coach: owner, gen: 1 } });
const ym = today.slice(0, 7);
let NEW = '';

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
});

test('신규 결제 미결제 등록(담당 강사도): 결제일 없이 등록, 수업 차감은 되고 매출에선 빠져요', async () => {
  await put('training', [lesson('p10', addD(-2), 'step1')]);   // 수강권 없이 먼저 쓴 수업 (등록하면 이 수강권으로 차감)
  const r = await coach('step1', { op: 'tpass', act: 'add', clientId: 'p10', reqId: 'pu-1', data: { type: 'new', payState: 'wait', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: '', startMode: 'date', start: addD(-5), end: addD(60) } });
  assert.ok(r.ok, r.error); NEW = r.id;
  const p = await passOf(NEW);
  assert.strictEqual(p.payState, 'wait'); assert.strictEqual(p.paid, ''); assert.strictEqual(p.reg, today); assert.deepStrictEqual(p.payments, []); assert.strictEqual(p.cost, 700000);
  assert.strictEqual(p.usage.used, 1); assert.strictEqual(p.usage.state, '이용 중');
  const lg = p.log[0]; assert.ok(lg.act === 'add' && lg.by === 'step1' && lg.state[1] === 'wait' && lg.at, JSON.stringify(lg));
  const s = await sales(ym);
  assert.ok(!s.payments.some(x => x.id === NEW), '미결제는 매출에 없어요');
  const u = s.unpaid.find(x => x.id === NEW); assert.ok(u && u.amount === 700000 && !u.migrate && u.reg === today);
  const tr = (await all()).all.data.training.find(t => t._id === 'p10_' + addD(-2));
  assert.strictEqual(tr.passId, NEW); assert.strictEqual(tr.basis.unit, 70000);
});

test('미결제: 환불 요청 중단은 막고, 예정 금액만 고칠 수 있어요 (대표만)', async () => {
  assert.strictEqual((await op('step1', 'stop', 'p10', NEW, { date: today, reason: '사정', amount: 100000 })).error, 'UNPAID_REFUND');
  assert.strictEqual((await op('step1', 'pay', 'p10', NEW, { cost: 600000, reason: '할인' })).error, 'FORBIDDEN');
  const r = await op('admin', 'pay', 'p10', NEW, { cost: 680000, reason: '할인 반영' }); assert.ok(r.ok, r.error);
  const p = await passOf(NEW); assert.strictEqual(p.cost, 680000); assert.strictEqual(p.payState, 'wait'); assert.strictEqual(p.paid, '');
  const lg = p.log[p.log.length - 1]; assert.ok(lg.act === 'pay' && lg.cost[0] === 700000 && lg.cost[1] === 680000 && lg.reason === '할인 반영');
});

test('급여 정산: 미결제 수강권 수업은 예정 금액 기준 계산 + 미결제 표시·건수 요약', async () => {
  const ym2 = addD(-2).slice(0, 7), r = await coach('admin', { op: 'tpay', act: 'month', ym: ym2 });
  assert.ok(r.ok !== false, r.error);
  const a = r.coaches.find(x => x.logs.some(l => l.id === 'p10_' + addD(-2))), l = a.logs.find(x => x.id === 'p10_' + addD(-2));
  assert.ok(l.unpaid && l.unpaid.cost === 680000, JSON.stringify(l.unpaid)); assert.strictEqual(l.unit, 70000);
  assert.strictEqual(a.pay.unpaid.n, 1);
  assert.strictEqual(a.pay.unpaid.amount, l.cat === 'none' || l.issue ? 0 : l.amount);
});

test('결제 완료 전환: 대표만, 결제일·수단·금액 → 그 결제일 달 매출에 들어가요. 이미 저장된 수업 회당 기준은 그대로', async () => {
  const pay = { cost: 650000, paid: addD(-1), payments: [{ method: '계좌이체', amount: 650000 }] };
  assert.strictEqual((await op('step1', 'paydone', 'p10', NEW, pay)).error, 'FORBIDDEN');
  assert.strictEqual((await op('admin', 'paydone', 'p10', NEW, Object.assign({}, pay, { paid: addD(1) }))).error, 'BAD_PAY_DATE');
  assert.strictEqual((await op('admin', 'paydone', 'p10', NEW, Object.assign({}, pay, { payments: [] }))).error, 'BAD_METHOD');
  assert.strictEqual((await op('admin', 'paydone', 'p10', NEW, Object.assign({}, pay, { payments: [{ method: '카드', amount: 600000 }] }))).error, 'PAY_SUM');
  const r = await op('admin', 'paydone', 'p10', NEW, pay); assert.ok(r.ok, r.error);
  const a = await all(), p = a.passes.find(x => x._id === NEW);
  assert.ok(!p.payState); assert.strictEqual(p.paid, addD(-1)); assert.strictEqual(p.method, '계좌이체'); assert.strictEqual(p.cost, 650000); assert.strictEqual(p.payDone.by, 'admin');
  assert.strictEqual(p.usage.used, 1, '차감은 그대로');
  const lg = p.log[p.log.length - 1];
  assert.ok(lg.act === 'paydone' && lg.by === 'admin' && lg.state.join() === 'wait,done' && lg.cost.join() === '680000,650000' && lg.paid[1] === addD(-1) && lg.at, JSON.stringify(lg));
  assert.strictEqual(a.all.data.training.find(t => t._id === 'p10_' + addD(-2)).basis.unit, 70000, '저장된 회당 기준은 바뀌지 않아요 (미확정 달만 급여 재계산 흐름)');
  const s = await sales(addD(-1).slice(0, 7)), x = s.payments.find(y => y.id === NEW);
  assert.ok(x && x.amount === 650000 && x.date === addD(-1)); assert.ok(!s.unpaid.some(y => y.id === NEW));
  assert.strictEqual((await op('admin', 'paydone', 'p10', NEW, pay)).error, 'NOT_WAIT');
});

test('결제 완료 되돌리기(대표·사유) → 다시 미결제, 매출에서 빠지고 이력이 남아요', async () => {
  assert.strictEqual((await op('admin', 'unpay', 'p10', NEW, { reason: ' ' })).error, 'NEED_REASON');
  const r = await op('admin', 'unpay', 'p10', NEW, { reason: '입금 확인 착오' }); assert.ok(r.ok, r.error);
  const p = await passOf(NEW); assert.strictEqual(p.payState, 'wait'); assert.strictEqual(p.paid, ''); assert.strictEqual(p.reg, today); assert.strictEqual(p.usage.used, 1);
  const lg = p.log[p.log.length - 1]; assert.ok(lg.act === 'unpay' && lg.paid[0] === addD(-1) && lg.reason === '입금 확인 착오');
  assert.ok(!(await sales(addD(-1).slice(0, 7))).payments.some(y => y.id === NEW));
  assert.ok((await op('admin', 'paydone', 'p10', NEW, { cost: 650000, paid: today, payments: [{ method: '카드', amount: 650000 }] })).ok);
  assert.ok((await sales(ym)).payments.some(y => y.id === NEW));
});

test('기존 수강권 이관도 미결제로: 매출 제외 그대로, 결제 완료 뒤에도 매출 제외', async () => {
  const r = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p20', reqId: 'pu-2', data: { type: 'migrate', payState: 'wait', regular: 20, service: 2, cost: 1200000, payments: [], paid: '', start: addD(-30), end: addD(60), from: today, leftRegular: 12, leftService: 2 } });
  assert.ok(r.ok, r.error);
  const p = await passOf(r.id); assert.strictEqual(p.type, 'migrate'); assert.strictEqual(p.payState, 'wait'); assert.strictEqual(p.usage.leftRegular, 12);
  assert.ok(p.log[0].act === 'migrate' && p.log[0].state[1] === 'wait');
  let s = await sales(ym); assert.ok(s.unpaid.find(x => x.id === r.id && x.migrate)); assert.ok(!s.payments.some(x => x.id === r.id));
  const d = await op('admin', 'paydone', 'p20', r.id, { cost: 1200000, paid: today, payments: [] });   // 이관은 결제수단 선택(모르면 비움)
  assert.ok(d.ok, d.error);
  s = await sales(ym); assert.ok(!s.payments.some(x => x.id === r.id), '이관은 결제 완료 뒤에도 매출 제외'); assert.ok(!s.unpaid.some(x => x.id === r.id));
  const p2 = await passOf(r.id); assert.ok(!p2.payState); assert.strictEqual(p2.paid, today);
  // [12-22 진우님] 이관: 12-31 까지는 담당 강사도(조정기간), 2027-01-01 부터 대표만 — 서버 날짜(한국 시간)로 정해져요
  const mig3 = await coach('step1', { op: 'tpass', act: 'add', clientId: 'p10', reqId: 'pu-3', data: { type: 'migrate', payState: 'wait', regular: 5, service: 0, cost: 0, start: addD(-3), end: addD(30), from: today, leftRegular: 5, leftService: 0 } });
  if (today <= '2026-12-31') assert.ok(mig3.ok, mig3.error); else assert.strictEqual(mig3.error, 'FORBIDDEN');
});

test('소진 후 자동 시작 미결제: 등록일부터 시작 가능, 결제일이 나중이어도 배정이 바뀌지 않아요', async () => {
  const r = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p30', reqId: 'pu-4', data: { type: 'new', payState: 'wait', regular: 8, service: 0, cost: 480000, startMode: 'after', days: 60 } });
  assert.ok(r.ok, r.error);
  await put('training', [lesson('p30', today, 'staff2')]);
  const p = await passOf(r.id); assert.strictEqual(p.usage.aStart, today); assert.strictEqual(p.usage.used, 1);
  assert.ok((await op('admin', 'paydone', 'p30', r.id, { cost: 480000, paid: today, payments: [{ method: '현금', amount: 480000 }] })).ok);
  const p2 = await passOf(r.id); assert.strictEqual(p2.usage.aStart, today); assert.strictEqual(p2.usage.used, 1);
});

test('미결제 기준일: 지난 날짜로 고르면 그날부터 자동 시작 수강권이 차감해요 (미래·형식 오류는 거절)', async () => {
  await put('training', [lesson('p30', addD(-3), 'staff2')]);
  assert.strictEqual((await coach('admin', { op: 'tpass', act: 'add', clientId: 'p30', reqId: 'pu-5x', data: { type: 'new', payState: 'wait', reg: addD(1), regular: 8, service: 0, cost: 1, startMode: 'after', days: 60 } })).error, 'BAD_REG_DATE');
  // p30 의 앞 수강권(pu-4)은 오늘 시작 → -3일 수업은 차감 대기. 기준일 -4 로 새 미결제 수강권을 넣으면 그 수업이 새 수강권에서 차감
  const r = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p30', reqId: 'pu-5', data: { type: 'new', payState: 'wait', reg: addD(-4), regular: 8, service: 0, cost: 400000, startMode: 'date', start: addD(-4), end: addD(60) } });
  assert.ok(r.ok, r.error);
  const a = await all(), p = a.passes.find(x => x._id === r.id); assert.strictEqual(p.reg, addD(-4));
  assert.strictEqual(a.all.data.training.find(t => t._id === 'p30_' + addD(-3)).passId, r.id, '기준일 뒤 지난 수업이 새 미결제 수강권에서 차감');
});
