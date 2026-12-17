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
const lessonOf = (cid, date, reqId) => ({ op: 'tlesson', act: 'complete', clientId: cid, id: '', draftId: '', reqId, rec: rec(cid, date) });
// 화면처럼: 가진 버전·순번을 보내고, 받은 응답(sync)을 합쳐요
async function save(o, e = E) {
  const r = await call(Object.assign({}, o, { vers: T.vers, since: T.seq }), e);
  assert.ok(r.o.ok, r.o.error);
  r.delta = r.o.sync && r.o.sync.delta ? JSON.parse(JSON.stringify(r.o.sync.delta)) : null;
  if (r.o.sync) { if (r.o.sync.delta) expand(r.o.sync, T); T = mergeLikeTeam(T, r.o.sync); T.seq = r.o.sync.seq; }
  return r;
}
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await E.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  const f = (await call({ op: 'tall', full: true })).o;
  T = { lastAll: f.all, lastTm: f, vers: f.vers, seq: f.seq };
  assert.ok(f.seq > 0, '응답에 저장 순번이 있어야 해요 ' + f.seq + ' ' + Object.keys(f).join(','));
});

test('수업 완료: 바뀐 회원만 받아 합친 결과 = 전체 다시 받기', async () => {
  const r = await save(lessonOf('p03', today, 'd1'));
  assert.deepStrictEqual(r.delta && r.delta.members, ['p03']);
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('수강권 등록·임시저장도 같아요', async () => {
  const d = { type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, start: today, end: addD(60), startMode: 'date' };
  const r = await save({ op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'd2' });
  assert.ok(r.delta); assert.ok(r.kb < 30, '수강권 등록 응답 ' + r.kb.toFixed(1) + 'KB');
  await save({ op: 'tlesson', act: 'draft', clientId: 'p04', rec: rec('p04', addD(-1)) });
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('다른 서버(다른 강사)가 저장한 뒤 내 저장 → 두 회원 것만 받아도 같아요', async () => {
  const other = mk();
  await call(lessonOf('p05', today, 'd3'), other);
  const r = await save(lessonOf('p06', today, 'd4'));
  assert.deepStrictEqual([...r.delta.members].sort(), ['p05', 'p06']);
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('다른 강사 저장 뒤 다시 조회 → 그 회원 것만 (전체 다시 받지 않음)', async () => {
  const other = mk();
  await call(lessonOf('p07', today, 'd5'), other);
  const r = await call({ op: 'tall', full: true, vers: T.vers, since: T.seq });
  assert.ok(r.o.partial && r.o.delta, '부분 + 바뀐 회원만');
  assert.deepStrictEqual(r.o.delta.members, ['p07']);
  assert.ok(r.o.all.data.training.every(x => x.clientId === 'p07'));
  expand(r.o, T); T = mergeLikeTeam(T, r.o); T.seq = r.o.seq;
  same(T, (await call({ op: 'tall', full: true })).o);
});

test('요약 목록(lite) + 회원 상세 = 그 회원 전체와 같아요', async () => {
  await call({ op: 'batch', ops: [{ col: 'assessments', op: 'put', id: 'A1', data: { clientId: 'p01', date: addD(-50), items: { squat: 2 } } }, { col: 'assessments', op: 'put', id: 'A2', data: { clientId: 'p02', date: addD(-50), items: { squat: 1 } } }] });
  const full = (await call({ op: 'tall', full: true })).o;
  const lite = (await call({ op: 'tall', full: true, lite: 1, open: ['p02'] })).o;
  assert.ok(lite.lite, '요약 표시');
  assert.ok(!lite.all.data.assessments.some(x => x.clientId === 'p01'), '열지 않은 회원의 검사는 빠져요');
  assert.ok(lite.all.data.assessments.some(x => x.clientId === 'p02'), '열어 둔 회원은 전부');
  const det = (await call({ op: 'tall', full: true, detail: 1, clientId: 'p01' })).o;
  Object.keys(full.all.data).filter(c => c !== 'clients' && c !== 'creds' && c !== 'exercises' && c !== 'settings').forEach(col => {
    const want = sortById(full.all.data[col].filter(r => (r.clientId || r._id) === 'p01')), got = sortById((det.all.data[col] || []).filter(r => (r.clientId || r._id) === 'p01'));
    assert.deepStrictEqual(got, want, col);
  });
  assert.deepStrictEqual(det.passes.filter(p => p.clientId === 'p01'), full.passes.filter(p => p.clientId === 'p01'));
  const st = (await call({ op: 'tall', full: true, detail: 1, clientId: 'p01' }, mk())).o;
  const staff = JSON.parse((await E.handle(JSON.stringify({ as: 'coach', pass: PASS.staff2, op: 'tall', full: true, detail: 1, clientId: 'p01' }))).result);   // p01 담당은 step1
  assert.ok(!(staff.all.data.training || []).some(r => r.clientId === 'p01'), '담당이 아니면 상세가 비어요');
  assert.ok(st.ok);
});
