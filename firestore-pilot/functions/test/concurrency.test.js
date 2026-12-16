'use strict';
// 여러 강사 동시 저장·중복 차감·충돌 방지 (에뮬레이터 프로젝트 demo-conc)
//   서버 3대(엔진 3개)가 같은 Firestore 를 함께 쓰는 상황까지 확인해요 (실제는 최대 1대 × 동시 40요청)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');

const db = getFirestore(initializeApp({ projectId: 'demo-conc' }, 'conc'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1', step3: 'step3PW1' };
const mk = () => new Engine2(db, { center: 'bodyoff', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, build: '[Firestore 시험] conc', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const E = [mk(), mk(), mk()];
const call = async (e, o) => { const r = await e.handle(JSON.stringify(o)); return Object.assign(JSON.parse(r.result), { _t: r.t }); };
const coach = (e, slot, o) => call(e, Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const rec = (cid, date) => ({ clientId: cid, date, ex: '동시 저장 검사', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' });
const complete = (e, slot, cid, date, reqId) => coach(e, slot, { op: 'tlesson', act: 'complete', clientId: cid, id: '', draftId: '', reqId, rec: rec(cid, date) });
let owner = {};
const trainings = async cid => (await coach(E[0], 'admin', { op: 'tall', full: true })).all.data.training.filter(t => t.clientId === cid);

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await E[0].handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  assert.strictEqual(r.result.ok, true);
  (await coach(E[0], 'admin', { op: 'tall', full: true })).all.data.clients.forEach(c => { owner[c._id] = c.owner || 'admin'; });
});

test('강사 여러 명이 동시에 서로 다른 회원 수업 완료 (12건, 서버 3대) → 모두 저장, 회원별 1회 차감', async () => {
  const cids = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p11', 'p12', 'p13'];
  const res = await Promise.all(cids.map((cid, i) => complete(E[i % 3], owner[cid], cid, today, 'm-' + cid)));
  res.forEach((r, i) => assert.ok(r.ok, cids[i] + ' ' + r.error));
  const all = (await coach(E[1], 'admin', { op: 'tall', full: true })).all.data.training;
  cids.forEach(cid => assert.strictEqual(all.filter(t => t.clientId === cid && t.date === today).length, 1, cid));
  const tries = res.map(r => r._t.tries); console.log('  다시 실행 횟수:', tries.join(','));
});

test('같은 회원·같은 날짜를 두 강사가 동시에 저장 → 1건만 저장, 나머지는 같은 날짜 안내', async () => {
  const res = await Promise.all([complete(E[0], 'admin', 'p14', today, 'd-1'), complete(E[1], owner.p14, 'p14', today, 'd-2'), complete(E[2], 'admin', 'p14', today, 'd-3')]);
  assert.strictEqual(res.filter(r => r.ok).length, 1, JSON.stringify(res.map(r => r.error || 'ok')));
  assert.ok(res.filter(r => !r.ok).every(r => r.error === 'DUP_DATE'));
  assert.strictEqual((await trainings('p14')).filter(t => t.date === today).length, 1);
});

test('같은 요청을 두 서버로 동시에 재전송 (같은 reqId) → 1건만', async () => {
  const res = await Promise.all([complete(E[0], 'admin', 'p15', today, 'same'), complete(E[1], 'admin', 'p15', today, 'same'), complete(E[2], 'admin', 'p15', today, 'same')]);
  res.forEach(r => assert.ok(r.ok, r.error));
  assert.strictEqual((await trainings('p15')).filter(t => t.date === today).length, 1);
  assert.strictEqual(new Set(res.map(r => r.id)).size, 1, '모두 같은 수업 ID');
});

test('같은 회원 다른 날짜 3건 동시 저장 → 3건 모두, 남은 횟수가 겹치지 않게 차례로 차감', async () => {
  const before = (await trainings('p16')).length;
  const res = await Promise.all([1, 2, 3].map((k, i) => complete(E[i], 'admin', 'p16', addD(-40 - k), 'f-' + k)));
  res.forEach(r => assert.ok(r.ok, r.error));
  assert.strictEqual((await trainings('p16')).length, before + 3);
  // 저장 순간의 '남은 횟수'는 저장 순서에 따라 달라 보일 수 있어요. 최종 상태를 회원앱 수강권 화면으로 확인해요
  const cr = await coach(E[0], 'admin', { op: 'cred', clientId: 'p16', act: 'issue' });
  const lg = await call(E[1], { op: 'login', memberNo: cr.memberNo, pw: cr.pin });
  const tp = await call(E[2], { op: 'tpasses', token: lg.session });
  assert.ok(tp.ok, tp.error);
  const usage = tp.passes.flatMap(p => p.usage);
  const mine = [1, 2, 3].map(k => usage.find(u => u.date === addD(-40 - k)));
  assert.ok(mine.every(Boolean), '세 수업 모두 차감 내역에 있어야 해요');
  const after = mine.map(u => u.leftAfter);
  assert.strictEqual(new Set(after).size, 3, '수업마다 남은 횟수가 달라야 해요(중복 차감 없음): ' + after);
  assert.deepStrictEqual(after, [after[0], after[0] + 1, after[0] + 2], '날짜 순서대로 1회씩 줄어요 (k=1 이 가장 늦은 날짜)');
  const all = usage.map(u => u.lessonId); assert.strictEqual(new Set(all).size, all.length, '같은 수업이 두 번 차감되면 안 돼요');
});

test('수강권 등록과 수업 완료가 같은 회원에 동시에 → 둘 다 저장', async () => {
  const d = { type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, start: today, end: addD(60), startMode: 'date' };
  const [a, b] = await Promise.all([coach(E[0], 'admin', { op: 'tpass', act: 'add', clientId: 'p20', data: d, reqId: 'pp-20' }), complete(E[1], 'admin', 'p20', today, 'l-20')]);
  assert.ok(a.ok, a.error); assert.ok(b.ok, b.error);
  const all = await coach(E[2], 'admin', { op: 'tall', full: true });
  assert.ok(all.passes.some(p => p.clientId === 'p20'));
  assert.strictEqual(all.all.data.training.filter(t => t.clientId === 'p20' && t.date === today).length, 1);
});

test('한 서버에 동시 요청 30건 (같은 엔진, 다른 회원·같은 회원 섞임) → 데이터 깨짐 없음', async () => {
  const cids = ['p21', 'p22', 'p23', 'p24', 'p25', 'p26'];
  const jobs = [];
  cids.forEach(cid => { for (let k = 1; k <= 5; k++) jobs.push(complete(E[0], 'admin', cid, addD(-60 - k), 'z-' + cid + k)); });
  const res = await Promise.all(jobs);
  res.forEach(r => assert.ok(r.ok, r.error));
  const all = (await coach(E[1], 'admin', { op: 'tall', full: true })).all.data.training;
  cids.forEach(cid => { for (let k = 1; k <= 5; k++) assert.strictEqual(all.filter(t => t.clientId === cid && t.date === addD(-60 - k)).length, 1); });
  console.log('  최대 다시 실행:', Math.max(...res.map(r => r._t.tries)));
});
