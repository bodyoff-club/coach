'use strict';
// [12-21] 스케줄 드래그 이동 (tsched edit + undo) — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');

const db = getFirestore(initializeApp({ projectId: 'demo-scheddrag' }, 'scheddrag'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'scheddrag', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[시험] drag', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async (body) => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const book = async (slot, id) => (await coach(slot, { op: 'tall', full: true })).sched.bookings.find(b => b._id === id);
const snap = async () => {   // 예약(g_bookings)·버전 말고 전부: 수강권·수업일지(회원 기록 원본)·정산·알림
  const C = db.collection('centers').doc('scheddrag'), o = {};
  for (const col of await C.listCollections()) {
    if (col.id === 'g_bookings' || col.id === 'meta' || col.id === 'members') continue;
    o[col.id] = (await col.get()).docs.map(d => d.id + JSON.stringify(d.data())).sort().join('|');
  }
  for (const m of await C.collection('members').listDocuments()) o['recs/' + m.id] = (await m.collection('recs').get()).docs.map(d => d.id + JSON.stringify(d.data())).sort().join('|');
  return o;
};

let own;
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  const a = await coach('admin', { op: 'tall', full: true });
  own = {}; a.all.data.clients.forEach(c => { (own[c.owner || 'admin'] = own[c.owner || 'admin'] || []).push(c._id); });
});

test('1. 한 건 이동 → undo 목록 → 되돌리기 (이력 보존·차감·정산 그대로)', async () => {
  const m = own.step1[0], d = addD(4);
  const r = await S('step1', { act: 'add', clientId: m, date: d, time: '10:00', len: 50 });
  assert.ok(r.ok, JSON.stringify(r));
  const before = await snap();
  const mv = await S('step1', { act: 'edit', id: r.ids[0], scope: 'one', date: addD(5), time: '14:30' });
  assert.ok(mv.ok, JSON.stringify(mv));
  assert.deepStrictEqual(mv.undo, [{ id: r.ids[0], date: d, time: '10:00', len: 50, coach: 'step1', series: '' }]);
  let b = await book('step1', r.ids[0]);
  assert.strictEqual(b.date + ' ' + b.time, addD(5) + ' 14:30');
  const back = await S('step1', { act: 'undo', rows: mv.undo });
  assert.ok(back.ok, JSON.stringify(back));
  b = await book('step1', r.ids[0]);
  assert.strictEqual(b.date + ' ' + b.time + ' ' + b.len, d + ' 10:00 50');
  assert.deepStrictEqual(b.log.map(l => l.act + (l.undo ? '·undo' : '') + (l.undone ? '·undone' : '')), ['등록', '변경·undone', '변경·undo']);
  const now = await snap(); delete now['recs/' + m]; const was = Object.assign({}, before); delete was['recs/' + m];
  assert.deepStrictEqual(now, was, '다른 회원·수강권·정산 문서는 그대로');
  const strip = x => x.split('|').filter(r => !r.startsWith('inbox~')).join('|');
  assert.strictEqual(strip((await snap())['recs/' + m]), strip(before['recs/' + m]), '이 회원의 수강권·수업일지 기록도 그대로 (바뀐 건 알림함뿐)');
  const moves = (await snap())['recs/' + m].split('|').filter(r => r.startsWith('inbox~') && r.includes('수업 일정이 바뀌었어요'));
  assert.strictEqual(moves.length, 2, '회원 알림 = 이동·되돌리기 각각 실제로 바뀐 대로');
});

test('2. 반복 일정: 이 일정만 이동(묶음에서 빠짐) → 되돌리면 묶음 복귀 · 이후 함께 이동 → 되돌리기', async () => {
  const m = own.step1[1], start = addD(7);
  const r = await S('step1', { act: 'add', mode: 'weekly', skipConflicts: 1, clientId: m, date: start, until: addD(7 + 21), days: [wd(start)], time: '18:00', len: 50 });
  assert.strictEqual(r.dates.length, 4);
  const one = await S('step1', { act: 'edit', id: r.ids[1], scope: 'one', date: addD(15), time: '09:00' });
  assert.ok(one.ok); const ser = one.undo[0].series; assert.ok(ser);
  assert.strictEqual((await book('step1', r.ids[1])).series, '');
  assert.ok((await S('step1', { act: 'undo', rows: one.undo })).ok);
  const b1 = await book('step1', r.ids[1]); assert.strictEqual(b1.series, ser); assert.strictEqual(b1.date + ' ' + b1.time, addD(14) + ' 18:00');
  const fut = await S('step1', { act: 'edit', id: r.ids[1], scope: 'future', date: addD(15), time: '19:00' });
  assert.strictEqual(fut.n, 3); assert.strictEqual(fut.undo.length, 3);
  const t = (await coach('step1', { op: 'tall', full: true })).sched.bookings.filter(b => b.clientId === m).map(b => b.date + ' ' + b.time).sort();
  assert.deepStrictEqual(t, [start + ' 18:00', addD(15) + ' 19:00', addD(22) + ' 19:00', addD(29) + ' 19:00']);
  assert.ok((await S('step1', { act: 'undo', rows: fut.undo })).ok);
  const t2 = (await coach('step1', { op: 'tall', full: true })).sched.bookings.filter(b => b.clientId === m);
  assert.deepStrictEqual(t2.map(b => b.date + ' ' + b.time).sort(), [0, 7, 14, 21].map(k => addD(7 + k) + ' 18:00'));
  assert.ok(t2.every(b => b.series === ser));
});

test('3. 겹침·휴무로 이동 차단, 되돌리는 자리에 새 일정이 생기면 되돌리기 차단', async () => {
  const m = own.step1[2], m2 = own.step1[3], d = addD(40);
  const a = await S('step1', { act: 'add', clientId: m, date: d, time: '10:00', len: 50 });
  const b = await S('step1', { act: 'add', clientId: m2, date: d, time: '12:00', len: 50 });
  const lap = await S('step1', { act: 'edit', id: a.ids[0], scope: 'one', date: d, time: '11:30' });
  assert.strictEqual(lap.error, 'CONFLICT');
  assert.ok((await S('step1', { act: 'offAdd', start: addD(41), end: addD(41) })).ok);
  const off = await S('step1', { act: 'edit', id: a.ids[0], scope: 'one', date: addD(41), time: '10:00' });
  assert.match(off.conflicts[0], /휴무/);
  const mv = await S('step1', { act: 'edit', id: a.ids[0], scope: 'one', date: d, time: '15:00' });
  assert.ok(mv.ok);
  const fill = await S('step1', { act: 'edit', id: b.ids[0], scope: 'one', date: d, time: '10:00' });   // 그 사이 다른 일정이 원래 자리로
  assert.ok(fill.ok);
  const back = await S('step1', { act: 'undo', rows: mv.undo });
  assert.strictEqual(back.error, 'CONFLICT');
  assert.strictEqual((await book('step1', a.ids[0])).time, '15:00', '되돌리기 실패 시 그대로');
});

test('4. 권한: 다른 강사 일정 이동·되돌리기 불가, 수업은 강사 칸을 바꿔도 담당 강사 그대로, 개인일정은 대표가 강사 변경·되돌리기', async () => {
  const other = own.staff2[0], d = addD(50);
  const r = await S('admin', { act: 'add', clientId: other, date: d, time: '10:00', len: 50 });
  const f = await S('step1', { act: 'edit', id: r.ids[0], scope: 'one', time: '11:00' });
  assert.strictEqual(f.error, 'FORBIDDEN');
  const fu = await S('step1', { act: 'undo', rows: [{ id: r.ids[0], date: d, time: '09:00' }] });
  assert.strictEqual(fu.error, 'FORBIDDEN');
  const c = await S('admin', { act: 'edit', id: r.ids[0], scope: 'one', time: '11:00', coach: 'step1' });
  assert.ok(c.ok); assert.strictEqual((await book('admin', r.ids[0])).coach, 'staff2');
  const p = await S('admin', { act: 'add', type: '개인일정', title: '외부 교육', coach: 'staff2', date: d, time: '15:00', len: 60 });
  const pm = await S('admin', { act: 'edit', id: p.ids[0], scope: 'one', time: '16:00', coach: 'step1' });
  assert.ok(pm.ok); assert.strictEqual((await book('admin', p.ids[0])).coach, 'step1');
  assert.ok((await S('admin', { act: 'undo', rows: pm.undo })).ok);
  const pb = await book('admin', p.ids[0]); assert.strictEqual(pb.coach + ' ' + pb.time, 'staff2 15:00');
  const sf = await S('step1', { act: 'undo', rows: [{ id: p.ids[0], date: d, time: '15:00', coach: 'staff2' }] });
  assert.strictEqual(sf.error, 'FORBIDDEN');
});

test('5. 당일 취소·노쇼로 처리한 예약은 이동·되돌리기 불가 (수업일지·차감 보존)', async () => {
  const m = own.step1[4];
  const r = await S('step1', { act: 'add', clientId: m, date: today, time: '06:00', len: 50 });
  assert.ok(r.ok, JSON.stringify(r));
  const mv = await S('step1', { act: 'edit', id: r.ids[0], scope: 'one', time: '07:00' });
  assert.ok(mv.ok);
  const ns = await S('step1', { act: 'cancel', how: 'noshow', id: r.ids[0], use: '차감', salary: '인정' });
  assert.ok(ns.ok, JSON.stringify(ns));
  const before = await snap();
  assert.strictEqual((await S('step1', { act: 'edit', id: r.ids[0], scope: 'one', time: '08:00' })).error, 'DONE_BOOKING');
  assert.strictEqual((await S('step1', { act: 'undo', rows: mv.undo })).error, 'DONE_BOOKING');
  assert.deepStrictEqual(await snap(), before);
});

test('6. 지난 시간대 등록·이동 허용 + 이력에 past 표시(처리자·시각), 앞으로의 시간은 표시 없음', async () => {
  const m = own.step1[5], m2 = own.step1[6];
  const p = await S('step1', { act: 'add', clientId: m, date: addD(-1), time: '09:00', len: 50 });
  assert.ok(p.ok, JSON.stringify(p));
  const lg = (await book('step1', p.ids[0])).log[0];
  assert.strictEqual(lg.act, '등록'); assert.strictEqual(lg.past, true); assert.strictEqual(lg.by, 'step1'); assert.ok(lg.at);
  const f = await S('step1', { act: 'add', clientId: m2, date: addD(9), time: '09:00', len: 50 });
  assert.strictEqual((await book('step1', f.ids[0])).log[0].past, undefined);
  const mv = await S('step1', { act: 'edit', id: f.ids[0], scope: 'one', date: addD(-2), time: '08:00' });
  assert.ok(mv.ok);
  const l2 = (await book('step1', f.ids[0])).log.pop(); assert.strictEqual(l2.act + l2.past, '변경true');
});
