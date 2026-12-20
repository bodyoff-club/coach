'use strict';
// [12-20] 수강권 수정 하나로: 결제(금액·결제일·수단) · 이용기간 · 횟수(유료/서비스) 한 번에 — 대표만·사유·바뀐 부분별 이력·영향 확인·급여 확정 달 막기 (에뮬레이터 필요)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-passedit' }, 'passedit'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'pe', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = (n, d) => new Date(Date.parse(d || today) + n * 864e5).toISOString().slice(0, 10);
const edit = (slot, cid, id, o) => coach(slot, Object.assign({ op: 'tpass', act: 'edit', clientId: cid, id }, o));
const all = async () => coach('admin', { op: 'tall', full: true });
const passOf = async id => (await all()).passes.find(p => p._id === id);
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const OUT = [];

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
});
test.after(() => { console.log('\n수강권 수정 결과:\n' + OUT.map(x => '  ' + x).join('\n')); });

test('대표만 · 사유 2자+ · 바뀐 게 없으면 NO_CHANGE · 없는 값은 그대로', async () => {
  const p = await passOf('PPp25a');
  assert.strictEqual((await edit('step1', 'p25', 'PPp25a', { regular: 21, reason: '횟수 정정' })).error, 'FORBIDDEN');
  assert.strictEqual((await edit('admin', 'p25', 'PPp25a', { regular: 21, reason: ' 가' })).error, 'NEED_REASON');
  const same = await edit('admin', 'p25', 'PPp25a', { cost: p.cost, paid: p.paid, payments: p.payments, start: p.start, end: p.end, regular: p.regular, service: p.service, reason: '그대로' });
  assert.strictEqual(same.error, 'NO_CHANGE');
});

test('결제만 바꾸면 확인 없이 저장 · 이력 act pay (금액·수단·결제일 전후, via edit)', async () => {
  const p = await passOf('PPp25a');
  const r = await edit('admin', 'p25', 'PPp25a', { cost: 1300000, paid: addD(-1, p.paid), payments: [{ method: '현금', amount: 300000 }, { method: '카드', amount: 1000000 }], start: p.start, end: p.end, regular: p.regular, service: p.service, reason: '할인 반영' });
  assert.ok(r.ok, JSON.stringify(r)); assert.deepStrictEqual(r.parts, ['pay']);
  const q = await passOf('PPp25a'), lg = q.log[q.log.length - 1];
  assert.strictEqual(q.cost, 1300000); assert.strictEqual(q.method, '현금+카드'); assert.strictEqual(q.paid, addD(-1, p.paid));
  assert.ok(lg.act === 'pay' && lg.via === 'edit' && lg.by === 'admin' && lg.cost[0] === p.cost && lg.cost[1] === 1300000 && lg.paid[1] === q.paid && lg.reason === '할인 반영', JSON.stringify(lg));
  OUT.push(`결제만: ${p.cost} → ${q.cost}원, ${p.paid} → ${q.paid}, 카드 → 현금+카드 (확인 없이 저장)`);
});

test('결제·기간·횟수 한 번에: 이미 사용한 수강권 횟수 변경은 영향(잔여·만료) 확인 뒤 저장, 이력 3건 같은 시각', async () => {
  const p = await passOf('PPp17a');   // 30회 + 서비스 1, 차감 5회
  assert.strictEqual(p.usage.used, 5);
  const body = { cost: 1750000, paid: p.paid, payments: [{ method: '카드', amount: 1750000 }], start: p.start, end: addD(10, p.end), regular: 25, service: 2, reason: '25회권으로 정정' };
  const r1 = await edit('admin', 'p17', 'PPp17a', body);
  assert.strictEqual(r1.error, 'NEED_CONFIRM'); assert.ok(r1.key);
  const self = r1.impact.find(x => x.self);
  assert.deepStrictEqual([self.before.left, self.after.left, self.before.leftRegular, self.after.leftRegular, self.after.leftService], [26, 22, 25, 20, 2]);
  assert.strictEqual(self.after.aEnd, addD(10, p.end));
  assert.strictEqual((await passOf('PPp17a')).regular, 30, '확인 전에는 바꾸지 않아요');
  assert.strictEqual((await edit('admin', 'p17', 'PPp17a', Object.assign({}, body, { confirm: 'wrong' }))).error, 'NEED_CONFIRM');
  const r2 = await edit('admin', 'p17', 'PPp17a', Object.assign({}, body, { confirm: r1.key }));
  assert.ok(r2.ok, JSON.stringify(r2)); assert.deepStrictEqual(r2.parts, ['pay', 'period', 'count']);
  const q = await passOf('PPp17a'), L = q.log.slice(-3);
  assert.deepStrictEqual([q.regular, q.service, q.cost, q.end, q.usage.left, q.usage.used], [25, 2, 1750000, addD(10, p.end), 22, 5]);
  assert.deepStrictEqual(L.map(l => l.act), ['pay', 'period', 'count']);
  assert.ok(L.every(l => l.at === L[0].at && l.by === 'admin' && l.reason === '25회권으로 정정' && l.via === 'edit' && l.grp && l.grp === L[0].grp));
  assert.notStrictEqual(L[0].grp, q.log.find(l => l.act === 'pay' && l.via === 'edit' && l.reason === '할인 반영')?.grp, '수정마다 다른 묶음 ID');
  assert.deepStrictEqual([L[2].regular, L[2].service, L[2].left], [[30, 25], [1, 2], [26, 22]]);
  OUT.push(`p17 30+1회(5회 사용) → 25+2회: 잔여 26 → 22, 만료 ${p.end} → ${q.end}, 이력 pay·period·count`);
});

test('이미 차감된 횟수보다 적게는 못 줄여요 (BELOW_USED) · 중단된 수강권 횟수 변경 STOPPED', async () => {
  const r = await edit('admin', 'p17', 'PPp17a', { regular: 4, reason: '줄이기' });
  assert.strictEqual(r.error, 'BELOW_USED'); assert.deepStrictEqual(r.used, { regular: 5, service: 0 });
  assert.ok((await coach('admin', { op: 'tpass', act: 'stop', clientId: 'p19', id: 'PPp19a', date: today, reason: '개인 사정', amount: 0 })).ok);
  assert.strictEqual((await edit('admin', 'p19', 'PPp19a', { regular: 25, reason: '늘리기' })).error, 'STOPPED');
  const p = await passOf('PPp19a');
  assert.ok((await edit('admin', 'p19', 'PPp19a', { cost: 100000, paid: p.paid, payments: [{ method: '카드', amount: 100000 }], reason: '중단돼도 결제 정정은 가능' })).ok);
});

test('유료 횟수를 사용한 만큼으로 줄이면 다음 수강권(소진 후 자동 시작)이 다음 수업부터 이어받아요', async () => {
  const p = await passOf('PPp04a');   // 20회, 차감 4회, 뒤에 PPp04b(소진 후 자동 시작)
  assert.strictEqual(p.usage.used, 4);
  const r1 = await edit('admin', 'p04', 'PPp04a', { regular: 4, service: 0, reason: '4회권 잘못 입력' });
  assert.strictEqual(r1.error, 'NEED_CONFIRM');
  const s = r1.impact.find(x => x.self); assert.strictEqual(s.after.left, 0); assert.strictEqual(s.after.state, '소진');
  assert.ok((await edit('admin', 'p04', 'PPp04a', { regular: 4, service: 0, reason: '4회권 잘못 입력', confirm: r1.key })).ok);
  const a = await all(); assert.strictEqual(a.passPlan.p04.next.regular, 'PPp04b');
  OUT.push(`p04 20+1회(4회 사용) → 4회: 소진, 다음 수업은 자동 시작 수강권에서`);
});

test('기간을 바꿔 급여 확정 달 수업 차감이 바뀌면 PAY_LOCKED (결제·횟수 같이 보내도 아무것도 안 바뀜)', async () => {
  const p = await passOf('PPp23a'), ym = addD(-6).slice(0, 7);
  await put('payroll', [{ op: 'put', id: 'rec~' + ym + '~test~1', data: { kind: 'rec', ym, slot: 'test', gen: 1, state: 'confirmed' } }]);
  const r = await edit('admin', 'p23', 'PPp23a', { start: addD(-5), end: p.end, regular: 28, cost: 1, paid: p.paid, payments: [{ method: '카드', amount: 1 }], reason: '시작일 정정' });
  assert.strictEqual(r.error, 'PAY_LOCKED'); assert.ok(r.months.includes(ym));
  const q = await passOf('PPp23a'); assert.deepStrictEqual([q.start, q.regular, q.cost], [p.start, p.regular, p.cost]);
  await put('payroll', [{ op: 'del', id: 'rec~' + ym + '~test~1' }]);
});

test('미결제 수강권: 예정 금액만 바뀌고(결제일·수단 무시) 이력 state wait, 매출 제외 그대로', async () => {
  const add = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p20', reqId: 'pe-wait', data: { type: 'new', payState: 'wait', regular: 10, service: 0, cost: 500000, payments: [], paid: '', start: today, end: addD(59), startMode: 'date' } });
  assert.ok(add.ok, add.error);
  const r = await edit('admin', 'p20', add.id, { cost: 450000, paid: today, payments: [{ method: '카드', amount: 450000 }], regular: 12, service: 1, reason: '프로모션' });
  assert.ok(r.ok, JSON.stringify(r)); assert.deepStrictEqual(r.parts, ['pay', 'count']);
  const q = await passOf(add.id), lg = q.log.find(l => l.act === 'pay' && l.via === 'edit');
  assert.deepStrictEqual([q.payState, q.paid, q.cost, q.regular, q.service], ['wait', '', 450000, 12, 1]);
  assert.deepStrictEqual(lg.state, ['wait', 'wait']); assert.deepStrictEqual(lg.cost, [500000, 450000]);
});
