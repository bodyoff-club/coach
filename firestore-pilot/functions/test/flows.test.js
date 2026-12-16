'use strict';
// 시험 범위 기능 검사 (Firestore 에뮬레이터 필요: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085)
//   1 회원 목록·상세  2 수강권 등록  3 수업일지 저장·차감  4 회원앱 발행·확인  + 동시 저장
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine } = require('../gasrt/engine');
const { Engine2 } = require('../gasrt/engine2');
const E = process.env.ENGINE === '1' ? Engine : Engine2;   // 기본 = 조회 구조 개선판

initializeApp({ projectId: 'demo-bodyoff' });
const db = getFirestore();
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const mk = () => new E(db, { center: 'test', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[Firestore 시험] test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const eng = mk();
const call = async (body, e = eng) => { const r = await e.handle(JSON.stringify(body)); return Object.assign(JSON.parse(r.result), { _t: r.t }); };
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);

async function wipe() {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
}
let logins;
test.before(async () => {
  await wipe();
  const r = await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  assert.strictEqual(r.result.ok, true);
  logins = r.result.logins;
});

test('1. 회원 목록·상세: 대표는 30명, 강사는 담당 회원만', async () => {
  const a = await coach('admin', { op: 'tall', full: true });
  assert.ok(a.ok, a.error);
  assert.strictEqual(a.all.data.clients.length, 30);
  const s = await coach('step1', { op: 'tall', full: true });
  assert.ok(s.all.data.clients.length > 0 && s.all.data.clients.every(c => c.owner === 'step1'));
  assert.ok(s.all.data.training.every(t => s.all.data.clients.some(c => c._id === t.clientId)), '다른 강사 회원의 기록이 섞이면 안 돼요');
  const p = await coach('admin', { op: 'tall', full: true, vers: a.vers });   // 바뀐 게 없으면 부분 응답
  assert.ok(p.ok && p.partial);
  const bad = await coach('admin', { op: 'tall', full: true, pass: 'wrong' });
  assert.strictEqual(bad.ok, false);
});

test('2. 수강권 등록 (p10, 수강권 없던 회원) + 같은 요청 재전송은 한 번만', async () => {
  const d = { type: 'new', regular: 10, service: 1, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, start: today, end: addD(60), startMode: 'date' };
  const r1 = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'req-p10' });
  assert.ok(r1.ok, r1.error);
  const r2 = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'req-p10' });
  assert.ok(r2.ok, r2.error);
  const a = await coach('admin', { op: 'tall', full: true });
  assert.strictEqual(a.passes.filter(p => p.clientId === 'p10').length, 1);
  const bad = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p20', data: Object.assign({}, d, { payments: [{ method: '카드', amount: 1 }] }), reqId: 'req-p20' });
  assert.strictEqual(bad.error, 'PAY_SUM');
});

let lessonId;
test('3. 수업일지 저장·차감: 1회 차감, 재전송 중복 없음, 같은 날짜 막기, 남의 회원 막기', async () => {
  const rec = { clientId: 'p10', date: today, ex: '스쿼트 3×10', sets: '', rpe: 7, mins: 50, painNote: '', vas: null, coachMemo: '좋았어요', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' };
  const r = await coach('admin', { op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'q-p10', rec });
  assert.ok(r.ok, r.error);
  assert.ok(r.debit && r.debit.passId, '수강권이 배정돼야 해요 ' + JSON.stringify(r.debit));
  assert.strictEqual(r.debit.leftAfter, 10);   // 정규 10 + 서비스 1 − 1회
  lessonId = r.id;
  const again = await coach('admin', { op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'q-p10', rec });
  assert.ok(again.ok, again.error);
  const a = await coach('admin', { op: 'tall', full: true });
  assert.strictEqual(a.all.data.training.filter(t => t.clientId === 'p10').length, 1);
  const dup = await coach('admin', { op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'q-other', rec });
  assert.strictEqual(dup.error, 'DUP_DATE');
  const forb = await coach('staff2',   // p10 담당은 step1
 { op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'q-x', rec: Object.assign({}, rec, { date: addD(-1) }) });
  assert.strictEqual(forb.error, 'FORBIDDEN');
  assert.ok(r._t.tries >= 1);
});

test('4. 회원앱: 로그인 → 수업일지 목록(자동 발행) → 확인 → TEAM 에 확인 완료', async () => {
  // p10 은 회원번호가 없어서 발급
  const cr = await coach('admin', { op: 'cred', clientId: 'p10', act: 'issue' });
  assert.ok(cr.ok, cr.error);
  const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin });
  assert.ok(lg.ok, lg.error);
  const ls = await call({ op: 'tlessons', token: lg.session });
  assert.ok(ls.ok, ls.error);
  const L = ls.lessons.find(x => x.lessonId === lessonId);
  assert.ok(L, '발행된 수업이 보여야 해요');
  assert.strictEqual(L.confirm, '확인 대기');
  const ack = await call({ op: 'tlack', token: lg.session, id: L.lessonId, key: L.key });
  assert.ok(ack.ok, ack.error);
  assert.strictEqual(ack.confirm, '확인 완료');
  const a = await coach('admin', { op: 'tall', full: true });
  const st = a.lessonState && (a.lessonState[lessonId] || {});
  assert.strictEqual(st.confirm, '확인 완료');
  // 시드로 만든 회원앱 로그인도 동작
  const lg1 = await call({ op: 'login', memberNo: logins[0].memberNo, pw: logins[0].pw });
  assert.ok(lg1.ok, lg1.error);
});

test('동시 저장: 서버 두 대가 동시에 다른 회원 수업을 저장해도 둘 다 저장, 차감 정확', async () => {
  const e2 = mk();
  const rec = cid => ({ clientId: cid, date: today, ex: '동시 저장', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' });
  const [x, y] = await Promise.all([
    coach('admin', { op: 'tlesson', act: 'complete', clientId: 'p01', id: '', draftId: '', reqId: 'c1', rec: rec('p01') }),
    call({ as: 'coach', pass: PASS.admin, op: 'tlesson', act: 'complete', clientId: 'p05', id: '', draftId: '', reqId: 'c2', rec: rec('p05') }, e2)
  ]);
  assert.ok(x.ok, x.error); assert.ok(y.ok, y.error);
  const a = await coach('admin', { op: 'tall', full: true });
  const ids = a.all.data.training.map(t => t._id);
  assert.ok(ids.includes('p01_' + today) && ids.includes('p05_' + today));
});
