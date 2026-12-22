'use strict';
// [12-22 진우님] 선수 시합(tcomp) — 등록·수정·취소·완료·이력·권한. 특이사항·수업일지·차감·정산 데이터는 바뀌지 않아요
const test = require('node:test'), assert = require('node:assert'), path = require('path');
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const db = getFirestore(initializeApp({ projectId: 'demo-comp' }, 'comp'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[시험] comp', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'compgym', A = 'admin-pass-1', S1 = 'step1-pass-1', S2 = 'staff2-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const dAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
let tok, C1, C2, base, seq = 0;
const nid = () => 'cptest' + String(++seq).padStart(6, '0');
const all = async pass => (await coach(pass || A, { op: 'all' })).data;
const get = async (id, pass) => (await all(pass)).comps.find(x => x._id === id);
const save = (pass, clientId, rec, x) => coach(pass, Object.assign({ op: 'tcomp', act: 'save', id: nid(), clientId, rec }, x));
// 시합 말고 다른 데이터 전부 (수강권·잔여·수업일지·특이사항·예약·정산)
const rest = async () => { const r = await coach(A, { op: 'tall', full: true }), d = Object.assign({}, r.all.data); delete d.comps; const p = await coach(A, { op: 'tpay', act: 'month', ym: today.slice(0, 7) }); assert.ok(p.ok, p.error); assert.ok(r.passes.length && r.all.data.training.length); delete p.t; return JSON.stringify([d, r.passes, r.passPlan, r.lessonState, r.sched || r.schedule || null, p]); };

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '시합짐', slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 }, staff2: { name: '스탭 2', pass: S2 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-comp' }, mv: {} });
  const seed = await coach(A, { op: 'pilotSeed' }); assert.ok(seed.ok, seed.error);
  const D = await all(), mine = o => D.clients.filter(c => c.owner === o && !c.heldAsLead).map(c => c._id);
  const lg = seed.logins.find(l => mine('step1').includes(l.clientId)); C1 = lg.clientId; C2 = mine('staff2')[0]; assert.ok(C1 && C2);
  const r = await coach(A, { op: 'batch', ops: [C1, C2].map(id => ({ op: 'patch', col: 'clients', id, data: { type: '학생 선수', sport: '테니스' } }))
    .concat([{ op: 'put', col: 'notes', id: 'n-old', data: { clientId: C1, date: dAdd(today, -3), cat: '시합·일정', text: '동계 대회 8강 원문', match: true, matchTitle: '동계 대회' } }]) }); assert.ok(r.ok, r.error);
  const g = await call({ op: 'login', memberNo: lg.memberNo, pw: lg.pw }); assert.ok(g.ok, g.error); tok = g.session;
  base = await rest();
});

test('등록: 종료일 비우면 하루, 만든 사람·시각·이력, 두 번 보내도 한 건', async () => {
  const id = nid(), rec = { name: ' 동계 테니스 대회 ', start: dAdd(today, 5), event: '단식', place: '올림픽공원', prep: '전날 가볍게' };
  const r = await coach(S1, { op: 'tcomp', act: 'save', id, clientId: C1, rec }); assert.ok(r.ok, r.error); assert.strictEqual(r.rev, 1);
  assert.ok((await coach(S1, { op: 'tcomp', act: 'save', id, clientId: C1, rec })).dup);
  const m = await get(id); assert.deepStrictEqual([m.name, m.start, m.end, m.level, m.status, m.createdBy, m.log.length, m.log[0].act], ['동계 테니스 대회', rec.start, rec.start, '일반 시합', '예정', 'step1', 1, '등록']);
  assert.ok(m.createdAt && m.createdByName);
});
test('같은 날 여러 경기, 여러 날 대회, 잘못된 값', async () => {
  const d = dAdd(today, 10), n0 = (await all()).comps.length;
  for (const name of ['오전 경기', '오후 경기']) assert.ok((await save(S1, C1, { name, start: d })).ok);
  assert.ok((await save(S1, C1, { name: '리그', start: d, end: dAdd(d, 4), level: '주요 시합' })).ok);
  assert.strictEqual((await all()).comps.length, n0 + 3);
  const bad = async (rec, e) => assert.strictEqual((await save(S1, C1, rec)).error, e, JSON.stringify(rec));
  await bad({ name: '  ', start: d }, 'NO_NAME'); await bad({ name: 'x', start: '' }, 'BAD_DATE'); await bad({ name: 'x', start: '2026-02-31' }, 'BAD_DATE');
  await bad({ name: 'x', start: d, end: dAdd(d, -1) }, 'BAD_DATE'); await bad({ name: 'x', start: d, end: dAdd(d, 90) }, 'BAD_DATE');
  await bad({ name: 'x', start: d, level: '최고' }, 'BAD_VALUE'); await bad({ name: 'x'.repeat(81), start: d }, 'TOO_LONG');
  assert.strictEqual((await all()).comps.length, n0 + 3);
});
test('수정: 바뀐 항목 전·후가 이력에, 다른 기기가 먼저 바꾸면 덮어쓰지 않아요', async () => {
  const id = nid(), rec = { name: '봄 대회', start: dAdd(today, 7) }; await coach(S1, { op: 'tcomp', act: 'save', id, clientId: C1, rec });
  const r = await coach(A, { op: 'tcomp', act: 'save', id, clientId: C1, rev: 1, rec: Object.assign({}, rec, { start: dAdd(today, 8), place: '부산' }) }); assert.ok(r.ok, r.error);
  assert.strictEqual((await coach(S1, { op: 'tcomp', act: 'save', id, clientId: C1, rev: 1, rec })).error, 'CHANGED');
  const m = await get(id); assert.deepStrictEqual(m.log[1].changes, [['시작일', rec.start, dAdd(today, 8)], ['종료일', rec.start, dAdd(today, 8)], ['장소', '', '부산']]);
  assert.deepStrictEqual([m.createdBy, m.updatedBy, m.rev], ['step1', 'admin', 2]);
});
test('취소·되돌리기, 시작 전 완료 불가', async () => {
  const id = nid(), q = o => coach(S1, Object.assign({ op: 'tcomp', id, clientId: C1 }, o)); await q({ act: 'save', rec: { name: '취소 대회', start: dAdd(today, 3) } });
  assert.strictEqual((await q({ act: 'result', rev: 1, result: { outcome: '우승' } })).error, 'NOT_STARTED');
  assert.strictEqual((await q({ act: 'status', rev: 1, status: '완료' })).error, 'BAD_VALUE');
  assert.strictEqual((await q({ act: 'status', status: '취소' })).error, 'CHANGED');
  assert.ok((await q({ act: 'status', rev: 1, status: '취소', why: '부상' })).ok);
  assert.strictEqual((await q({ act: 'result', rev: 2, result: {} })).error, 'CANCELED');
  assert.ok((await q({ act: 'status', rev: 2, status: '예정' })).ok);
  const m = await get(id); assert.strictEqual(m.status, '예정'); assert.deepStrictEqual(m.log.map(x => x.act), ['등록', '취소', '예정으로 되돌림']); assert.strictEqual(m.log[1].why, '부상');
});
test('지난 시합: 자동 완료 없음 → 결과·복기·연결 기록 저장, 수정 이력', async () => {
  const id = nid(), d = dAdd(today, -4), q = o => coach(S1, Object.assign({ op: 'tcomp', id, clientId: C1 }, o)); await q({ act: 'save', rec: { name: '지난 대회', start: d, end: dAdd(d, 1) } });
  assert.strictEqual((await get(id)).status, '예정');
  assert.strictEqual((await q({ act: 'result', rev: 1, result: { cond: dAdd(d, -1) } })).error, 'BAD_LINK');
  assert.strictEqual((await q({ act: 'result', rev: 1, result: { pains: [{ r: 'nope', d }] } })).error, 'BAD_LINK');
  assert.ok((await q({ act: 'result', rev: 1, result: { outcome: '8강', memo: '후반 체력', plan: '하체 지구력', cond: dAdd(d, 1), pains: [{ r: 'knee_r', d: dAdd(d, 2) }] } })).ok);
  assert.ok((await q({ act: 'result', rev: 2, result: { outcome: '4강', memo: '후반 체력', plan: '하체 지구력', cond: dAdd(d, 1), pains: [] } })).ok);
  const m = await get(id); assert.strictEqual(m.status, '완료'); assert.deepStrictEqual(m.log.map(x => x.act), ['등록', '완료', '결과 수정']);
  assert.deepStrictEqual(m.log[2].changes[0], ['경기 결과', '8강', '4강']);
  assert.deepStrictEqual(Object.keys(m.result).sort(), ['cond', 'memo', 'outcome', 'pains', 'plan']);   // 수치는 복사하지 않아요
  // 완료한 시합의 날짜 수정: 앞선 연결만 풀고, 시작 전 날짜면 다시 예정. 결과 글은 그대로
  const a = await q({ act: 'save', rev: 3, rec: { name: '지난 대회', start: dAdd(d, 1), end: dAdd(d, 2) } }); assert.ok(a.ok && !a.unlinked && !a.reopened); assert.strictEqual((await get(id)).result.cond, dAdd(d, 1));
  const b = await q({ act: 'save', rev: 4, rec: { name: '지난 대회', start: dAdd(d, 2) } }); assert.ok(b.unlinked && !b.reopened); assert.deepStrictEqual([(await get(id)).status, (await get(id)).result.cond], ['완료', '']);
  const c = await q({ act: 'save', rev: 5, rec: { name: '지난 대회', start: dAdd(today, 2) } }); assert.ok(c.reopened);
  const n = await get(id); assert.deepStrictEqual([n.status, n.result.outcome, n.result.memo, n.log.length], ['예정', '4강', '후반 체력', 6]); assert.deepStrictEqual(n.log[5].changes.pop(), ['상태', '완료', '예정']);
});
test('권한: 강사는 담당 선수만 (조회·등록·수정·취소), 대표는 전체, 일반 회원은 불가', async () => {
  const id = nid(); assert.ok((await coach(S2, { op: 'tcomp', act: 'save', id, clientId: C2, rec: { name: 'B 대회', start: today, prep: '비공개 메모' } })).ok);
  assert.strictEqual(await get(id, S1), undefined); assert.ok(await get(id, S2)); assert.ok(await get(id, A));
  const t = await coach(S1, { op: 'tall', full: true }); assert.ok(!JSON.stringify(t).includes('비공개 메모'));
  const det = await coach(S1, { op: 'tall', full: true, detail: 1, clientId: C2 }); assert.ok(!JSON.stringify(det).includes('비공개 메모'));
  for (const o of [{ act: 'save', rev: 1, rec: { name: '바꿈', start: today } }, { act: 'status', rev: 1, status: '취소' }, { act: 'result', rev: 1, result: {} }])
    for (const clientId of [C2, C1]) assert.match(String((await coach(S1, Object.assign({ op: 'tcomp', id, clientId }, o))).error), /FORBIDDEN|NOT_FOUND/);
  assert.match(String((await save(S1, C2, { name: 'x', start: today })).error), /FORBIDDEN|NOT_FOUND/);
  assert.ok((await coach(A, { op: 'tcomp', act: 'save', id, clientId: C2, rev: 1, rec: { name: 'B 대회', start: today, place: '서울' } })).ok);
  assert.ok((await coach('wrong', { op: 'tcomp', act: 'save', id: nid(), clientId: C1, rec: { name: 'x', start: today } })).error);
  const wl = (await all()).clients.find(c => c.type === '웰니스러버' && !c.heldAsLead); assert.strictEqual((await save(A, wl._id, { name: 'x', start: today })).error, 'NOT_ATHLETE');
});
test('batch 로는 시합을 쓰거나 지울 수 없어요 (이력 우회 방지)', async () => {
  const m = (await all()).comps[0];
  for (const op of [{ op: 'put', data: { clientId: m.clientId, name: 'x' } }, { op: 'patch', data: { name: 'x' } }, { op: 'del' }]) assert.ok((await coach(A, { op: 'batch', ops: [Object.assign({ col: 'comps', id: m._id }, op)] })).error);
  assert.deepStrictEqual(await get(m._id), m);
});
test('회원앱 응답에는 시합이 나가지 않아요', async () => {
  const v = await call({ op: 'view', token: tok }); assert.ok(v.ok, v.error); const s = JSON.stringify(v);
  for (const w of ['동계 테니스 대회', '전날 가볍게', 'comps', '하체 지구력']) assert.ok(!s.includes(w), w);
});
test('특이사항 원문·수업일지·수강권 잔여·예약·정산이 그대로예요', async () => {
  const now = await rest(); let i = 0; while (i < base.length && base[i] === now[i]) i++;
  assert.ok(now === base, base.slice(i - 200, i + 120) + '\n→\n' + now.slice(i - 200, i + 120));
  const n = (await all()).notes.find(x => x._id === 'n-old'); assert.deepStrictEqual([n.text, n.match, n.matchTitle], ['동계 대회 8강 원문', true, '동계 대회']);
});
test('회원을 삭제하면 그 회원 시합만 함께 지워져요', async () => {
  const keep = (await all()).comps.filter(x => x.clientId === C1).length; assert.ok(keep && (await all()).comps.some(x => x.clientId === C2));
  assert.ok((await coach(A, { op: 'batch', ops: [{ op: 'del', col: 'clients', id: C2 }] })).ok);
  const l = (await all()).comps; assert.ok(!l.some(x => x.clientId === C2)); assert.strictEqual(l.filter(x => x.clientId === C1).length, keep);
});
