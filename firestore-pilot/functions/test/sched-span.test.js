'use strict';
// [12-24] 개인일정 기간(여러 날 span)·종일(allDay): 등록·전체 기간 수정(respan)·이 날짜만·전체 삭제·되돌리기·권한 — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');

const db = getFirestore(initializeApp({ projectId: 'demo-schedspan' }, 'schedspan'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'schedspan', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[시험] span', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async (body) => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const all = async slot => (await coach(slot, { op: 'tall', full: true })).sched.bookings;
const P = (o) => Object.assign({ act: 'add', type: '개인일정', title: '외부 교육' }, o);

let m1, m2;
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  const a = await coach('admin', { op: 'tall', full: true });
  [m1, m2] = a.all.data.clients.filter(c => c.owner === 'step1').map(c => c._id);
});

let ids;
test('1. 기간 + 종일 등록 = 날짜마다 1건·같은 묶음, 그 시간엔 수업 예약이 막힘', async () => {
  const d = await S('step1', P({ mode: 'span', date: addD(10), until: addD(14), allDay: true, dry: 1 }));
  assert.deepStrictEqual(d.dates, [10, 11, 12, 13, 14].map(addD));
  const r = await S('step1', P({ mode: 'span', date: addD(10), until: addD(14), allDay: true, expect: 5, skipConflicts: 1 }));
  assert.ok(r.ok, JSON.stringify(r)); ids = r.ids;
  const bs = (await all('step1')).filter(b => ids.includes(b._id));
  assert.strictEqual(bs.length, 5);
  assert.strictEqual(new Set(bs.map(b => b.span)).size, 1);
  bs.forEach(b => { assert.strictEqual(b.time + ' ' + b.len + ' ' + b.allDay + ' ' + (b.series || '-'), '00:00 1440 true -'); assert.deepStrictEqual([b.spanFrom, b.spanTo, b.spanN], [addD(10), addD(14), 5]); });
  const no = await S('step1', { act: 'add', clientId: m1, date: addD(12), time: '10:00', len: 50 });
  assert.strictEqual(no.error, 'CONFLICT');
});

test('2. 다른 강사에게는 종일 표시만 (제목·묶음 없음), 고치기·지우기 막힘', async () => {
  const b = (await all('staff2')).find(x => x._id === ids[0]);
  assert.deepStrictEqual([b.allDay, b.title, b.span, b.spanFrom], [true, undefined, undefined, undefined]);
  assert.ok(!(await S('staff2', { act: 'respan', id: ids[0], date: addD(10), until: addD(11) })).ok);
  assert.ok(!(await S('staff2', { act: 'del', id: ids[0], scope: 'span' })).ok);
});

test('3. 겹치는 날짜는 빼고 등록, 빠진 날짜를 알려 줌. 종료일이 앞서거나 200일 초과·수업 유형은 거부', async () => {
  const x = await S('step1', { act: 'add', clientId: m1, date: addD(21), time: '10:00', len: 50 }); assert.ok(x.ok);
  const q = P({ mode: 'span', date: addD(20), until: addD(22), allDay: true });
  const stop = await S('step1', q); assert.strictEqual(stop.error, 'CONFLICT');
  const r = await S('step1', Object.assign({ skipConflicts: 1 }, q));
  assert.deepStrictEqual(r.dates, [addD(20), addD(22)]); assert.strictEqual(r.skipped.length, 1);
  assert.strictEqual((await S('step1', Object.assign({}, q, { skipConflicts: 1, expect: 2 }))).error, 'CHANGED');
  assert.strictEqual((await S('step1', P({ mode: 'span', date: addD(5), until: addD(4), allDay: true }))).error, 'BAD_DATE');
  assert.strictEqual((await S('step1', P({ mode: 'span', date: addD(30), until: addD(230), allDay: true }))).error, 'TOO_LONG');
  assert.ok(!(await S('step1', { act: 'add', clientId: m1, mode: 'span', date: addD(30), until: addD(31), time: '10:00', len: 50 })).ok);
  assert.ok(!(await S('step1', { act: 'add', clientId: m1, allDay: true, date: addD(30), len: 50 })).ok, '수업에는 종일이 없어요');
  await S('step1', { act: 'del', id: r.ids[0], scope: 'span' });
  assert.ok((await all('step1')).some(b => b._id === x.ids[0]), '수업 예약은 그대로');
});

test('4. 전체 기간 수정: 날짜 옮김·줄임·시간으로 바꿈, 남는 날짜는 같은 일정 ID', async () => {
  const d = await S('step1', { act: 'respan', id: ids[2], date: addD(12), until: addD(17), allDay: true, title: '제주 교육', dry: 1 });
  assert.deepStrictEqual([d.dates.length, d.add, d.drop], [6, 1, 0]);
  const r = await S('step1', { act: 'respan', id: ids[2], date: addD(12), until: addD(17), allDay: true, title: '제주 교육', expect: 6 });
  assert.ok(r.ok, JSON.stringify(r));
  let bs = (await all('step1')).filter(b => b.title === '제주 교육').sort((a, b) => a.date.localeCompare(b.date));
  assert.deepStrictEqual(bs.map(b => b.date), [12, 13, 14, 15, 16, 17].map(addD));
  assert.strictEqual(bs[0]._id, ids[2]); assert.strictEqual(new Set(bs.map(b => b.span)).size, 1);
  assert.ok((await S('step1', { act: 'respan', id: ids[2], date: addD(12), until: addD(14), allDay: false, time: '09:00', len: 120 })).ok);
  bs = (await all('step1')).filter(b => b.title === '제주 교육');
  assert.deepStrictEqual(bs.map(b => b.time + ' ' + b.len + ' ' + !!b.allDay + ' ' + b.spanN), Array(3).fill('09:00 120 false 3'));
  assert.ok((await S('step1', { act: 'add', clientId: m1, date: addD(13), time: '14:00', len: 50 })).ok, '시간 일정이면 다른 시간 예약 가능');
});

test('5. 이미 있던 날짜가 겹치면 아무것도 바꾸지 않음', async () => {
  const r = await S('step1', { act: 'respan', id: ids[2], date: addD(12), until: addD(14), allDay: true });
  assert.strictEqual(r.error, 'CONFLICT');
  assert.ok((await all('step1')).filter(b => b.title === '제주 교육').every(b => b.time === '09:00' && !b.allDay));
});

test('6. 이 날짜만 수정 = 묶음에서 빠짐, 전체 이동·되돌리기, 전체 삭제', async () => {
  const one = await S('step1', { act: 'edit', id: ids[2], scope: 'one', date: addD(12), time: '11:00' });
  assert.ok(one.ok, JSON.stringify(one));
  let b = (await all('step1')).find(x => x._id === ids[2]); assert.deepStrictEqual([b.time, b.span || '', b.spanN], ['11:00', '', undefined]);
  assert.ok((await S('step1', { act: 'undo', rows: one.undo })).ok);
  b = (await all('step1')).find(x => x._id === ids[2]); assert.deepStrictEqual([b.time, b.spanN], ['09:00', 3]);
  const mv = await S('step1', { act: 'edit', id: ids[2], scope: 'span', date: addD(13), time: '08:00' });
  assert.ok(mv.ok, JSON.stringify(mv)); assert.strictEqual(mv.n, 3);
  assert.deepStrictEqual((await all('step1')).filter(x => x.title === '제주 교육').map(x => x.date).sort(), [13, 14, 15].map(addD));
  const del = await S('step1', { act: 'del', id: ids[2], scope: 'span' }); assert.ok(del.ok); assert.strictEqual(del.n, 3);
  assert.strictEqual((await all('step1')).filter(x => x.title === '제주 교육').length, 0);
});

test('7. 하루 일정을 여러 날로 늘림 · 하루로 줄이면 묶음 해제 · 반복에 종일', async () => {
  const s = await S('step1', P({ date: addD(40), time: '10:00', len: 60 })); assert.ok(s.ok);
  assert.ok((await S('step1', { act: 'respan', id: s.ids[0], date: addD(40), until: addD(42) })).ok);
  assert.strictEqual((await all('step1')).find(b => b._id === s.ids[0]).spanN, 3);
  const r = await S('step1', { act: 'respan', id: s.ids[0], date: addD(41), until: addD(41) }); assert.ok(r.ok); assert.strictEqual(r.drop, 2);
  const left = (await all('step1')).filter(b => b.title === '외부 교육' && b.date >= addD(39) && b.date <= addD(43));
  assert.deepStrictEqual(left.map(b => [b.date, b.span || '']), [[addD(41), '']]);
  const wd = (new Date(addD(50) + 'T00:00:00Z').getUTCDay() + 6) % 7, q = P({ mode: 'count', date: addD(50), days: [wd], count: 2, allDay: true });
  const dr = await S('step1', Object.assign({ dry: 1 }, q)); assert.strictEqual(dr.count.dates.length, 2);
  const w = await S('step1', Object.assign({ expect: 2, until: dr.count.until, skipConflicts: 1 }, q)); assert.ok(w.ok, JSON.stringify(w));
  const bs = (await all('step1')).filter(b => w.ids.includes(b._id)); assert.ok(bs.every(b => b.allDay && b.series && !b.span));
  assert.ok(!(await S('step1', { act: 'respan', id: w.ids[0], date: addD(50), until: addD(52) })).ok, '반복 일정은 기간 수정 대상 아님');
});

test('8. 부분 동기화: 하루만 지워도 남은 날짜의 기간·일수가 새 값으로', async () => {
  const s = await S('step1', P({ mode: 'span', date: addD(60), until: addD(63), allDay: true, title: '휴가' })); assert.ok(s.ok);
  const a = await coach('step1', { op: 'tall', full: true });
  const r = await S('step1', { act: 'del', id: s.ids[0], vers: a.vers }); assert.ok(r.ok);
  const sync = r.sync || r, sc = sync.sched || (sync.all && sync.all.sched);
  if (sc) assert.deepStrictEqual(sc.bookings.filter(b => b.title === '휴가').map(b => [b.spanFrom, b.spanN]), Array(3).fill([addD(61), 3]));
  else assert.deepStrictEqual((await all('step1')).filter(b => b.title === '휴가').map(b => b.spanN), [3, 3, 3]);
  console.log('sync 모양:', Object.keys(r).join(','), sc ? '스케줄 전체' : '없음');
});
