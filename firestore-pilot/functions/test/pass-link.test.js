'use strict';
// [12-24] 수강권 연결 안 된 수업: 까닭·저장 때 기록·대표 직접 연결 (차감 없이/1회 차감)·되돌리기, 기존 차감·정산 그대로 — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-passlink' }, 'passlink'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'pl', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const as = pw => async o => JSON.parse((await eng.handle(JSON.stringify(Object.assign({ as: 'coach', pass: pw }, o)))).result);
const A = as(PASS.admin), S1 = as(PASS.step1);
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
let n = 0;
const lesson = (cid, date, o, id) => A({ op: 'tlesson', act: 'complete', clientId: cid, id: id || '', draftId: '', reqId: 'r' + (++n), rec: Object.assign({ clientId: cid, date, ex: '검사', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' }, o) });
const MIG = { type: 'migrate', regular: 30, service: 0, cost: 2100000, paid: D(-60), start: D(-60), end: D(30), from: D(-4), leftRegular: 3, leftService: 0, payments: [{ method: '카드', amount: 2100000 }] };
const all = async cid => { const r = await A({ op: 'tall', full: true }); const p = r.passes.filter(x => x.clientId === cid)[0]; return { p, plan: r.passPlan[cid], tr: r.all.data.training.filter(x => x.clientId === cid) }; };
const pay = async (id, ym) => { const v = await A({ op: 'tpay', act: 'month', ym }); for (const a of v.coaches) for (const l of a.logs) if (l.id === id) return l; return null; };
const link = (cid, o) => A(Object.assign({ op: 'tpass', act: 'link', clientId: cid, reason: '확인함' }, o));
const linkGo = async (cid, o) => { const q = await link(cid, o); assert.strictEqual(q.error, 'NEED_CONFIRM', JSON.stringify(q)); const r = await link(cid, Object.assign({}, o, { confirm: q.key })); assert.ok(r.ok, r.error); return Object.assign(r, { ask: q }); };
const pid = {};

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
  await put('payroll', [{ op: 'put', id: 'cfg', data: { kind: 'cfg', from: D(-70).slice(0, 7) } }]);
  assert.ok((await A({ op: 'tpay', act: 'setting', slot: 'admin', from: D(-70).slice(0, 7), pay: { base: 0, mode: 'pct', pct: 50, rules: [], svcRate: 10000, trialRate: 0 } })).ok);
  await put('clients', ['m1', 'm2', 'm3', 'm4'].map(id => ({ op: 'put', id, data: { name: '연결 ' + id, type: '웰니스러버', sex: '여', age: 30, createdAt: D(-90), owner: 'admin' } })));
  for (const c of ['m1', 'm2', 'm3', 'm4']) { const x = await A({ op: 'tpass', act: 'add', clientId: c, reqId: 'p' + c, data: MIG }); assert.ok(x.ok, x.error); pid[c] = x.id; }
});

test("미차감 정규 수업: 연결 끊김이 아니라 '미차감'으로 표시, 까닭 기록, 차감 없이 연결하면 잔여 그대로·급여 기준만 생김", async () => {
  const r = await lesson('m1', D(-2), { use: '미차감' });
  assert.ok(r.ok, r.error); assert.match(r.linkWhy, /미차감/);
  const s0 = await all('m1');
  assert.strictEqual(s0.p.usage.left, 3);
  assert.deepStrictEqual(s0.plan.chk.map(x => [x.id, x.debit]), [[r.id, false]]);
  assert.strictEqual(s0.tr[0].linkLog.length, 1); assert.strictEqual(s0.tr[0].linkLog[0].act, 'miss');
  assert.strictEqual((await pay(r.id, D(-2).slice(0, 7))).issue, '미차감 · 급여 기준 없음');
  await lesson('m1', D(-2), { use: '미차감', ex: '내용만 수정' }, r.id);
  assert.strictEqual((await all('m1')).tr[0].linkLog.length, 1, '같은 까닭은 한 번만 남겨요');
  assert.strictEqual((await link('m1', { id: pid.m1, lessonId: r.id, mode: 'debit' })).error, 'BAD_REQ', '미차감 수업은 차감으로 연결하지 않아요');
  const k = await linkGo('m1', { id: pid.m1, lessonId: r.id, mode: 'nodebit' });
  assert.deepStrictEqual([k.left, k.ask.pay], [[3, 3], { before: null, after: 35000 }]);
  const s1 = await all('m1');
  assert.deepStrictEqual([s1.p.usage.left, s1.p.usage.used, s1.plan.chk.length, s1.plan.links.length], [3, 27, 0, 1]);
  assert.deepStrictEqual(s1.p.log, s0.p.log, '수강권 이력은 그대로');
  const l = await pay(r.id, D(-2).slice(0, 7)); assert.deepStrictEqual([l.amount, l.issue], [35000, '']);
  // 내용 수정·다른 수업 저장 뒤에도 연결 유지
  await lesson('m1', D(-2), { use: '미차감', ex: '또 수정' }, r.id);
  assert.ok((await lesson('m1', D(-3), {})).ok);
  const s2 = await all('m1'); assert.strictEqual(s2.plan.links.length, 1); assert.strictEqual(s2.p.usage.left, 2);
});

test('이관 기준일 전 차감 수업: 까닭 표시, 차감 없이 연결 → 중복 차감 없음, 두 번 연결·강사 연결 막기, 되돌리기', async () => {
  const r = await lesson('m2', D(-6), {});
  assert.ok(r.linkWhy.includes('이관 기준일(' + D(-4) + ') 전 수업'), r.linkWhy);
  assert.strictEqual((await S1({ op: 'tpass', act: 'link', clientId: 'm2', id: pid.m2, lessonId: r.id, mode: 'nodebit', reason: '확인' })).error, 'FORBIDDEN');
  assert.strictEqual((await link('m2', { id: pid.m2, lessonId: r.id, mode: 'nodebit', reason: '' })).error, 'NEED_REASON');
  const k = await linkGo('m2', { id: pid.m2, lessonId: r.id, mode: 'nodebit' }); assert.deepStrictEqual(k.left, [3, 3]);
  assert.strictEqual((await link('m2', { id: pid.m2, lessonId: r.id, mode: 'debit' })).error, 'ALREADY_LINKED');
  // 더 이른 날짜로 소급 작성·이용기간 수정이 와도 직접 연결은 그대로
  assert.ok((await lesson('m2', D(-8), {})).ok);
  let s = await all('m2'); assert.strictEqual(s.p.usage.left, 3); assert.strictEqual(s.plan.links.length, 1);
  const e = await A({ op: 'tpass', act: 'period', clientId: 'm2', id: pid.m2, start: D(-60), end: D(40), reason: '연장 확인' }); assert.ok(e.ok, e.error);
  s = await all('m2'); assert.strictEqual(s.plan.links.length, 1); assert.strictEqual(s.p.usage.left, 3);
  const u = await A({ op: 'tpass', act: 'unlink', clientId: 'm2', id: pid.m2, lessonId: r.id, reason: '잘못 연결' }); assert.ok(u.ok, u.error);
  s = await all('m2'); assert.strictEqual(s.plan.links.length, 0); assert.ok(s.plan.chk.some(x => x.id === r.id));
  assert.deepStrictEqual(s.tr.find(x => x._id === r.id).linkLog.map(x => x.act), ['miss', 'link', 'unlink']);
});

test('1회 차감하고 연결 → 잔여 −1 한 번만, 자동 차감된 수업은 손대지 않음', async () => {
  const ok = await lesson('m3', D(-1), {}); assert.strictEqual(ok.linkWhy, '');
  const b0 = (await all('m3')).tr.find(x => x._id === ok.id);
  const r = await lesson('m3', D(-6), {});
  const k = await linkGo('m3', { id: pid.m3, lessonId: r.id, mode: 'debit' }); assert.deepStrictEqual(k.left, [2, 1]);
  const s = await all('m3'); assert.strictEqual(s.p.usage.left, 1);
  assert.deepStrictEqual(s.tr.find(x => x._id === ok.id), b0, '이미 차감된 수업 기록은 그대로');
  assert.strictEqual((await A({ op: 'tpass', act: 'unlink', clientId: 'm3', id: pid.m3, lessonId: ok.id, reason: '취소' })).error, 'NOT_MANUAL');
});

test('급여 확정된 달 수업은 연결 막기', async () => {
  const r = await lesson('m4', D(-6), {}), ym = D(-6).slice(0, 7);
  await put('payroll', [{ op: 'put', id: 'rec~' + ym + '~admin~1', data: { kind: 'rec', ym, slot: 'admin', gen: 1, state: 'confirmed' } }]);
  const x = await link('m4', { id: pid.m4, lessonId: r.id, mode: 'nodebit' });
  assert.strictEqual(x.error, 'PAY_LOCKED'); assert.strictEqual((await all('m4')).tr[0].passId, undefined);
});
