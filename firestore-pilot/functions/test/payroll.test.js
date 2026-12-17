'use strict';
// 급여 정산·월 마감 (금액 제외 단계): 횟수 집계(v37 기준) · 강사 본인만 · 미작성 예약 · 강사 확인 · 확인 뒤 변경 감지 · 마감 조건 · 마감 달 잠금 · 해제 · 12월 검증용 표시
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-payroll' }, 'payroll'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] payroll', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'paygym', A = 'admin-pass-1', S1 = 'step1-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const run = async (fn, args) => { const c = await P.center(CID); const r = await c.eng.handle(null, 'RUN', { fn, args }); return r.result; };
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const CUR = T.slice(0, 7);
const PREV = (() => { const d = new Date(Date.parse(CUR + '-01T00:00:00Z') - 864e5); return d.toISOString().slice(0, 7); })();
const day = n => PREV + '-' + String(n).padStart(2, '0');
const tr = (cid, d, o) => ({ col: 'training', op: 'put', id: cid + '_' + d, data: Object.assign({ clientId: cid, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', salary: '', coach: cid === 'c2' ? 'admin' : 'step1', gen: 1 }, o) });
const month = (pass, ym) => coach(pass, { op: 'tpay', act: 'month', ym });
const mine = (v, slot) => v.coaches.find(a => a.slot === slot);

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '정산짐', slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-pay' }, mv: {} });
  assert.strictEqual((await call({ op: 'pilotSeed', pass: A })).ok, true);
  const r = await coach(A, { op: 'batch', ops: [
    { col: 'clients', op: 'put', id: 'c1', data: { name: '정산 회원1', owner: 'step1', type: '웰니스러버', createdAt: T } },
    { col: 'clients', op: 'put', id: 'c2', data: { name: '정산 회원2', owner: 'admin', type: '웰니스러버', createdAt: T } },
    tr('c1', day(3)), tr('c1', day(5)), tr('c1', day(7), { kind: '서비스' }),
    tr('c1', day(9), { status: '당일 취소·노쇼', salary: '인정', use: '차감' }), tr('c1', day(11), { status: '당일 취소·노쇼', salary: '제외', use: '미차감' }),
    tr('c1', day(13), { kind: '' }),   // 일반 운동기록 = 정산 제외
    tr('c2', day(4)) ] });
  assert.ok(r.ok, JSON.stringify(r));
});

test('횟수 집계 = v37 기준 (정산 인정·진행·서비스·불참)', async () => {
  const v = await month(A, PREV);
  assert.ok(v.ok, JSON.stringify(v));
  const s = mine(v, 'step1');
  assert.deepStrictEqual([s.logs.length, s.total, s.reg, s.service, s.abs], [5, 3, 3, 1, 2]);
  assert.strictEqual(mine(v, 'admin').total, 1);
  assert.strictEqual(v.trial, PREV < '2027-01');
  assert.strictEqual(v.amounts, null, '금액은 기준 확정 전');
  assert.strictEqual(v.ready, false, '강사 확인 전에는 마감 불가');
});

test('강사는 본인 것만 · 마감 권한 없음', async () => {
  const v = await month(S1, PREV);
  assert.deepStrictEqual(v.coaches.map(a => a.slot), ['step1']);
  assert.strictEqual(v.ready, undefined);
  const c = await coach(S1, { op: 'tpay', act: 'close', ym: PREV });
  assert.strictEqual(c.error, 'FORBIDDEN');
});

test('미작성 예약이 있으면 강사 확인 불가', async () => {
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'bk1', data: { date: day(15), time: '10:00', len: 50, coach: 'step1', gen: 1, clientId: 'c1', type: '정규', name: '정산 회원1' } }]]);
  await run('bumpCols_', [['bookings']]);
  const v = await month(S1, PREV);
  assert.strictEqual(mine(v, 'step1').missing.length, 1);
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'ack', ym: PREV })).error, 'MISSING_LOGS');
  const r = await coach(S1, { op: 'batch', ops: [tr('c1', day(15))] });   // 일지 작성 → 미작성 해소
  assert.ok(r.ok, JSON.stringify(r));
  assert.strictEqual(mine(await month(S1, PREV), 'step1').missing.length, 0);
});

test('강사 확인 → 마감 (검증용 표시) → 마감 달 수업일지 잠금', async () => {
  assert.strictEqual((await coach(A, { op: 'tpay', act: 'close', ym: PREV })).error, 'NOT_READY');
  const a1 = await coach(S1, { op: 'tpay', act: 'ack', ym: PREV });
  assert.ok(mine(a1, 'step1').ack.valid);
  assert.strictEqual(mine(a1, 'step1').ack.count, 4);
  assert.ok((await coach(A, { op: 'tpay', act: 'ack', ym: PREV })).ok);
  const c = await coach(A, { op: 'tpay', act: 'close', ym: PREV });
  assert.ok(c.ok && c.closed, JSON.stringify(c));
  assert.strictEqual(c.close.trial, PREV < '2027-01');
  assert.match(c.close.log[0].act, /마감/);
  // 잠금: 새로 쓰기·고치기·지우기·다른 달에서 옮겨 오기 · 수업 완료
  assert.strictEqual((await coach(S1, { op: 'batch', ops: [tr('c1', day(20))] })).error, 'CLOSED');
  assert.strictEqual((await coach(A, { op: 'batch', ops: [{ col: 'training', op: 'patch', id: 'c1_' + day(3), data: { status: '당일 취소·노쇼' } }] })).error, 'CLOSED');
  assert.strictEqual((await coach(A, { op: 'batch', ops: [{ col: 'training', op: 'del', id: 'c2_' + day(4) }] })).error, 'CLOSED');
  assert.strictEqual((await coach(S1, { op: 'tlesson', act: 'complete', clientId: 'c1', rec: { date: day(21), ex: '수업', status: '진행', kind: '정규 PT' } })).error, 'CLOSED');
  // 다른 달(이번 달)은 그대로 저장돼요
  assert.ok((await coach(S1, { op: 'batch', ops: [tr('c1', T)] })).ok);
  // 강사 확인도 마감 뒤엔 불가
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'ack', ym: PREV })).error, 'CLOSED');
});

test('마감 해제(사유 필수) → 수정 가능 → 확인 뒤 변경은 다시 확인 필요', async () => {
  assert.strictEqual((await coach(A, { op: 'tpay', act: 'reopen', ym: PREV })).error, 'BAD_REQ');
  const r = await coach(A, { op: 'tpay', act: 'reopen', ym: PREV, why: '검증: 일지 수정' });
  assert.ok(r.ok && !r.closed);
  assert.strictEqual(r.close.log.length, 2);
  assert.ok((await coach(S1, { op: 'batch', ops: [{ col: 'training', op: 'patch', id: 'c1_' + day(5), data: { status: '당일 취소·노쇼', salary: '제외' } }] })).ok);
  const v = await month(A, PREV), s = mine(v, 'step1');
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.ack.valid, false, '확인 뒤 기록이 바뀌면 다시 확인');
  assert.strictEqual(v.ready, false);
});

test('이번 달은 마감 불가 · 미래 달 확인 불가 · 잘못된 달', async () => {
  assert.ok((await coach(S1, { op: 'tpay', act: 'ack', ym: CUR })).ok);
  assert.strictEqual((await coach(A, { op: 'tpay', act: 'close', ym: CUR })).error, 'NOT_READY');
  const nx = new Date(Date.parse(CUR + '-28T00:00:00Z') + 5 * 864e5).toISOString().slice(0, 7);
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'ack', ym: nx })).error, 'BAD_MONTH');
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'month', ym: '2026-13' })).error, 'BAD_MONTH');
  assert.strictEqual((await coach(S1, { op: 'tpay', act: 'month', ym: '2025-01' })).error, 'TOO_OLD');
});

test('급여 설정: 대표만 · 고정/비율 + 기본값 + 같은 단위 횟수별 규칙 · 서비스·체험 따로 · 0원과 미설정 구분', async () => {
  const save = (pass, pay) => coach(pass, { op: 'tstaff', code: 'step1', pay });
  const get = async () => (await coach(A, { op: 'tall', full: true })).staff.find(s => s.code === 'step1').pay;
  assert.strictEqual((await save(S1, { base: 0, mode: 'fixed', rate: 30000 })).error, 'FORBIDDEN');
  assert.ok((await save(A, { base: 1000000, mode: 'pct', pct: 40, rules: [{ count: 10, pct: 50 }, { count: 20, pct: 45.5 }], svcRate: 0, trialRate: '' })).ok);
  assert.deepStrictEqual(await get(), { base: 1000000, mode: 'pct', pct: 40, rules: [{ count: 10, pct: 50 }, { count: 20, pct: 45.5 }], svcRate: 0, trialRate: null });
  assert.ok((await save(A, { base: 0, mode: 'fixed', rate: '', rules: [{ count: 20, rate: 30000 }], svcRate: 15000, trialRate: 20000 })).ok);
  assert.deepStrictEqual(await get(), { base: 0, mode: 'fixed', rate: null, rules: [{ count: 20, rate: 30000 }], svcRate: 15000, trialRate: 20000 });
  assert.ok((await save(A, { base: 0, mode: 'pct', pct: 50, rules: [] })).ok, '규칙 없이 기본값만');
  for (const bad of [{ mode: 'fixed', rate: -1 }, { mode: 'pct', pct: 101 }, { mode: 'pct', pct: 33.33 }, { mode: 'fixed', rules: [{ count: 10, rate: 1 }, { count: 10, rate: 2 }] }, { mode: 'fixed', rules: [{ count: 0, rate: 1 }] }, { mode: 'fixed', svcRate: 1.5 }])
    assert.strictEqual((await save(A, Object.assign({ base: 0 }, bad))).error, 'BAD_PAY', JSON.stringify(bad));
  const own = (await coach(S1, { op: 'tall', full: true })).staff.find(s => s.code === 'step1');
  assert.strictEqual(own.pay, undefined, '강사는 급여 설정을 받지 않아요');
});
