'use strict';
// 저장 응답 줄이기(바뀐 회원만): 화면에서 합친 결과가 전체 다시 받기와 같아야 해요 (에뮬레이터 프로젝트 demo-delta)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const { expand } = require('../../hosting/delta.js');

const db = getFirestore(initializeApp({ projectId: 'demo-delta' }, 'delta'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const mk = () => new Engine2(db, { center: 'bodyoff', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const E = mk();
const call = async (o, e = E) => { const r = await e.handle(JSON.stringify(Object.assign({ as: 'coach', pass: PASS.admin }, o))); return { o: JSON.parse(r.result), kb: Buffer.byteLength(r.result) / 1024 }; };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const rec = (cid, date) => ({ clientId: cid, date, ex: '델타 검사', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' });
const sortById = a => [...a].sort((x, y) => String(x._id || x.clientId + x.date).localeCompare(String(y._id || y.clientId + y.date)));
const KEYS = ['passes', 'passPlan', 'lessonState', 'lessonDrafts'];
function mergeLikeTeam(T, sy) {   // team.js merge() 와 같은 방식
  const A = Object.assign({}, T.lastAll, sy.all, { data: Object.assign({}, T.lastAll.data, sy.all.data) }), M = Object.assign({}, T.lastTm);
  Object.keys(sy).forEach(k => { if (k !== 'all' && k !== 't' && k !== 'sync') M[k] = sy[k]; });
  return { lastAll: A, lastTm: M, vers: sy.vers };
}
function same(T, full) {
  Object.keys(full.all.data).forEach(col => assert.deepStrictEqual(sortById(T.lastAll.data[col] || []), sortById(full.all.data[col]), col));
  KEYS.forEach(k => { if (full[k] === undefined) return; assert.deepStrictEqual(Array.isArray(full[k]) ? sortById(T.lastTm[k]) : T.lastTm[k], Array.isArray(full[k]) ? sortById(full[k]) : full[k], k); });
}
let T;
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await E.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  const f = (await call({ op: 'tall', full: true })).o;
  T = { lastAll: f.all, lastTm: f, vers: f.vers };
});

test('수업 완료: 바뀐 회원만 받아 합친 결과 = 전체 다시 받기', async () => {
  const r = await call({ op: 'tlesson', act: 'complete', clientId: 'p03', id: '', draftId: '', reqId: 'd1', rec: rec('p03', today), vers: T.vers, delta: 1 });
  assert.ok(r.o.ok, r.o.error); assert.ok(r.o.sync && r.o.sync.delta, '줄인 응답이어야 해요');
  T = mergeLikeTeam(T, expand(r.o.sync, T));
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('수강권 등록·임시저장도 같아요', async () => {
  const d = { type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, start: today, end: addD(60), startMode: 'date' };
  let r = await call({ op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'd2', vers: T.vers, delta: 1 });
  assert.ok(r.o.sync.delta); T = mergeLikeTeam(T, expand(r.o.sync, T));
  r = await call({ op: 'tlesson', act: 'draft', clientId: 'p04', rec: rec('p04', addD(-1)), vers: T.vers, delta: 1 });
  assert.ok(r.o.ok, r.o.error); if (r.o.sync && r.o.sync.delta) T = mergeLikeTeam(T, expand(r.o.sync, T)); else if (r.o.sync) T = mergeLikeTeam(T, r.o.sync);
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('그 사이 다른 서버가 저장했으면 줄이지 않고 전체로', async () => {
  const other = mk();
  await call({ op: 'tlesson', act: 'complete', clientId: 'p05', id: '', draftId: '', reqId: 'd3', rec: rec('p05', today) }, other);
  const r = await call({ op: 'tlesson', act: 'complete', clientId: 'p06', id: '', draftId: '', reqId: 'd4', rec: rec('p06', today), vers: T.vers, delta: 1 });
  assert.ok(r.o.ok); assert.ok(r.o.sync && !r.o.sync.delta, '전체 응답이어야 해요');
  T = mergeLikeTeam(T, r.o.sync);
  same(T, (await call({ op: 'tall', full: true })).o);
});
