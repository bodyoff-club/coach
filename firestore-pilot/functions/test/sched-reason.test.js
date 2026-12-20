'use strict';
// [12-20] 스케줄 취소·불참·변경 사유(코드·메모·참조·보강) — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-schedreason' }, 'schedreason'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'sr', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = (n, d) => new Date(Date.parse(d || today) + n * 864e5).toISOString().slice(0, 10);
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const all = slot => coach(slot || 'admin', { op: 'tall', full: true });

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
});

test('사전 취소: 사유 코드·메모·보강 필요 저장 → cancels 로 보이고 시간표·겹침에서는 빠짐', async () => {
  const a = await S('step1', { act: 'add', clientId: 'p01', date: addD(2), time: '10:00', len: 50 });
  assert.ok(a.ok, JSON.stringify(a));
  const t0 = (await all()).all.data.training.length;
  const c = await S('step1', { act: 'cancel', id: a.ids[0], code: '건강·부상', reason: '허리 통증', makeup: 1 });
  assert.ok(c.ok, JSON.stringify(c));
  const v = (await all('step1')).sched;
  assert.deepStrictEqual(v.reasons, ['회원 개인 사정', '건강·부상', '업무·학업', '강사 사정', '센터 사정', '기타']);
  assert.ok(!v.bookings.some(b => b._id === a.ids[0]), '시간표에서는 빠져요');
  const x = v.cancels.find(b => b._id === a.ids[0]);
  assert.ok(x, '취소 목록에 있어요');
  assert.strictEqual(x.del.kind, 'cancel'); assert.strictEqual(x.del.code, '건강·부상'); assert.strictEqual(x.del.why, '허리 통증'); assert.strictEqual(x.del.makeup, true); assert.strictEqual(x.del.by, 'step1');
  assert.strictEqual(x.log[x.log.length - 1].code, '건강·부상');
  assert.strictEqual((await all()).all.data.training.length, t0, '사전 취소는 수업일지(차감·정산)를 만들지 않아요');
  const again = await S('step1', { act: 'add', clientId: 'p01', date: addD(2), time: '10:00', len: 50 });
  assert.ok(again.ok, '취소한 시간에 다시 예약 가능');
  const other = (await all('staff2')).sched.cancels || [];
  assert.ok(!other.some(b => b._id === a.ids[0]), '다른 강사에겐 취소 사유가 안 보여요');
  const bad = await S('step1', { act: 'add', clientId: 'p01', date: addD(4), time: '10:00', len: 50 });
  await S('step1', { act: 'cancel', id: bad.ids[0], code: '아무거나' });
  const y = (await all('step1')).sched.cancels.find(b => b._id === bad.ids[0]);
  assert.ok(!y.del.code, '목록에 없는 코드는 저장 안 함');
});

test('참조: 같은 회원 수강권 홀딩 사유는 복사하지 않고 링크, 다른 회원 기록은 거부', async () => {
  const h = await coach('step1', { op: 'tpass', act: 'hold', clientId: 'p01', id: 'PPp01a', until: addD(6), reason: '출장' });
  assert.ok(h.ok, h.error);
  const p = (await all()).passes.find(x => x._id === 'PPp01a'), hl = p.log.filter(l => l.act === 'hold').pop();
  const a = await S('step1', { act: 'add', clientId: 'p01', date: addD(3), time: '11:00', len: 50 });
  await S('step1', { act: 'cancel', id: a.ids[0], ref: { kind: 'hold', id: 'PPp01a', at: hl.at } });
  const x = (await all('step1')).sched.cancels.find(b => b._id === a.ids[0]);
  assert.deepStrictEqual(x.del.ref, { kind: 'hold', id: 'PPp01a', at: hl.at }); assert.strictEqual(x.del.why, '', '원문은 복사하지 않아요');
  const b = await S('step1', { act: 'add', clientId: 'p01', date: addD(5), time: '11:00', len: 50 });
  await S('step1', { act: 'cancel', id: b.ids[0], ref: { kind: 'hold', id: 'PPp02a' } });
  const y = (await all('step1')).sched.cancels.find(z => z._id === b.ids[0]);
  assert.ok(!y.del.ref, '다른 회원 수강권은 참조 안 함');
});

test('불참(당일 취소·노쇼): 사유 코드+메모 → 예약 reason, 수업일지 사유 = 코드 · 메모, 차감·급여는 기존대로', async () => {
  const a = await S('step1', { act: 'add', clientId: 'p03', date: today, time: '21:00', len: 50 });
  const id = a.ok ? a.ids[0] : (await all('step1')).sched.bookings.find(b => b.clientId === 'p03' && b.date === today)._id;
  const ns = await S('step1', { act: 'cancel', how: 'noshow', id, use: '차감', salary: '제외', code: '회원 개인 사정', reason: '연락 없음', makeup: 1 });
  if (ns.error === 'DUP_DATE') return;
  assert.ok(ns.ok, JSON.stringify(ns));
  const A = await all('step1'), bk = A.sched.bookings.find(b => b._id === id), L = A.all.data.training.find(r => r._id === ns.lessonId);
  assert.strictEqual(bk.state, '노쇼'); assert.strictEqual(bk.reason.code, '회원 개인 사정'); assert.strictEqual(bk.reason.why, '연락 없음'); assert.strictEqual(bk.reason.makeup, true); assert.strictEqual(bk.reason.by, 'step1');
  assert.strictEqual(L.reason, '회원 개인 사정 · 연락 없음'); assert.strictEqual(L.use, '차감'); assert.strictEqual(L.salary, '제외'); assert.strictEqual(L.status, '당일 취소·노쇼');
});

test('변경: 시간을 바꾸며 사유를 남기면 변경 이력에 코드·메모', async () => {
  const a = await S('step1', { act: 'add', clientId: 'p03', date: addD(8), time: '10:00', len: 50 });
  const e = await S('step1', { act: 'edit', id: a.ids[0], time: '13:00', code: '강사 사정', reason: '외부 교육' });
  assert.ok(e.ok, JSON.stringify(e));
  const bk = (await all('step1')).sched.bookings.find(b => b._id === a.ids[0]), l = bk.log[bk.log.length - 1];
  assert.strictEqual(l.act, '변경'); assert.strictEqual(l.moved, true); assert.strictEqual(l.code, '강사 사정'); assert.strictEqual(l.why, '외부 교육');
  const e2 = await S('step1', { act: 'edit', id: a.ids[0], time: '14:00' });
  const l2 = (await all('step1')).sched.bookings.find(b => b._id === a.ids[0]).log.pop();
  assert.ok(e2.ok && !l2.code && !l2.why, '사유 없이도 바꿀 수 있어요 (선택)');
});
