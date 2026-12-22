'use strict';
// [12-22] 반복 일정 '이번 포함 이후 전체' 다시 짜기 (tsched reseries) — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');

const db = getFirestore(initializeApp({ projectId: 'demo-reseries' }, 'reseries'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'reseries', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[시험] reseries', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async (body) => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const all = async slot => (await coach(slot || 'admin', { op: 'tall', full: true })).sched.bookings;
const ser = async (sid) => (await all()).filter(b => b.series === sid).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
const snap = async () => {
  const C = db.collection('centers').doc('reseries'), o = {};
  for (const col of await C.listCollections()) {
    if (col.id === 'g_bookings' || col.id === 'meta' || col.id === 'members') continue;
    o[col.id] = (await col.get()).docs.map(d => d.id + JSON.stringify(d.data())).sort().join('|');
  }
  for (const m of await C.collection('members').listDocuments()) o['recs/' + m.id] = (await m.collection('recs').get()).docs.map(d => d.id + JSON.stringify(d.data())).filter(r => !r.startsWith('inbox~')).sort().join('|');
  return o;
};
let own;
const mk = async (cid, from, until, days, time) => { const r = await S('admin', { act: 'add', clientId: cid, date: from, time: time || '10:00', len: 50, mode: 'weekly', until, days, skipConflicts: true }); assert.ok(r.ok, JSON.stringify(r)); return (await all()).find(b => b._id === r.ids[0]); };
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  const a = await coach('admin', { op: 'tall', full: true });
  own = {}; a.all.data.clients.forEach(c => { (own[c.owner || 'admin'] = own[c.owner || 'admin'] || []).push(c._id); });
});

test('1. 요일·시간·수업 시간 바꾸기: 같은 회차 수 → 예약 ID 그대로 옮김, 이력·차감·정산 그대로', async () => {
  const m = own.admin[0], d1 = addD(8), d2 = addD(10);
  const b = await mk(m, d1, addD(35), [wd(d1), wd(d2)]);
  const rows0 = await ser(b.series), before = await snap();
  const nd = addD(9), req = { act: 'reseries', id: b._id, date: d1, days: [wd(nd)], time: '15:00', len: 60, end: 'count', count: rows0.length };
  const dry = await S('admin', Object.assign({ dry: 1 }, req));
  assert.ok(dry.ok && dry.dry, JSON.stringify(dry));
  assert.strictEqual(dry.dates.length, rows0.length); assert.strictEqual(dry.move, rows0.length); assert.strictEqual(dry.add + dry.drop, 0);
  assert.ok(dry.dates.every(x => wd(x) === wd(nd)), '모두 새 요일');
  assert.deepStrictEqual((await ser(b.series)).map(x => x.date + x.time), rows0.map(x => x.date + x.time), '미리 보기는 저장 안 함');
  const r = await S('admin', Object.assign({ expect: dry.dates.length }, req));
  assert.ok(r.ok, JSON.stringify(r));
  const rows = await ser(b.series);
  assert.deepStrictEqual(rows.map(x => x._id).sort(), rows0.map(x => x._id).sort(), '예약 ID 그대로 (반복 묶음 그대로)');
  assert.ok(rows.every(x => x.time === '15:00' && Number(x.len) === 60 && wd(x.date) === wd(nd)));
  assert.ok(rows.every(x => x.log.length === 2 && x.log[1].act === '변경' && x.log[1].series === true && x.log[1].by === 'admin' && x.log[1].at));
  assert.deepStrictEqual(await snap(), before, '수강권·수업일지·정산 문서 그대로');
});

test('2. 회차 늘리기 = 같은 묶음으로 추가, 줄이기 = 남는 회차 삭제 표시', async () => {
  const m = own.admin[1], d1 = addD(8);
  const b = await mk(m, d1, addD(29), [wd(d1)]);
  const n0 = (await ser(b.series)).length;
  let r = await S('admin', { act: 'reseries', id: b._id, days: [wd(d1)], time: '11:00', len: 50, end: 'count', count: n0 + 2 });
  assert.ok(r.ok && r.add === 2 && r.drop === 0, JSON.stringify(r));
  assert.strictEqual((await ser(b.series)).length, n0 + 2);
  r = await S('admin', { act: 'reseries', id: b._id, days: [wd(d1)], time: '11:00', len: 50, end: 'count', count: 2 });
  assert.ok(r.ok && r.drop === n0, JSON.stringify(r));
  assert.strictEqual((await ser(b.series)).length, 2);
});

test('3. 끝난 회차(노쇼 처리)·휴무·겹침: 그대로 두고 건너뛰어 이어 채움', async () => {
  const tr = (await coach('admin', { op: 'tall', full: true })).all.data.training || [];
  const pick = own.admin.slice(2).map(c => ({ c, d: [-3, -2, -4, -1, -5].map(addD).find(d => !tr.some(r => r.clientId === c && r.date === d)) })).find(x => x.d);
  const m = pick.c;
  const b = await mk(m, addD(-6), addD(20), [0, 1, 2, 3, 4, 5, 6], '07:00');
  const rows = await ser(b.series), past = rows.find(x => x.date === pick.d);
  const ns = await S('admin', { act: 'cancel', how: 'noshow', id: past._id, use: '차감', salary: '인정' }); assert.ok(ns.ok, JSON.stringify(ns));
  const off = await S('admin', { act: 'offAdd', c: 'admin', start: addD(2), end: addD(2), label: '시험 휴무' }); assert.ok(off.ok, JSON.stringify(off));
  const other = await S('admin', { act: 'add', clientId: own.admin.find(c => c !== m), date: addD(4), time: '08:00', len: 50 }); assert.ok(other.ok, JSON.stringify(other));
  const days = [wd(addD(2)), wd(addD(4))], cnt = 4;
  const dry = await S('admin', { act: 'reseries', id: b._id, dry: 1, days, time: '08:00', len: 50, end: 'count', count: cnt });
  assert.ok(dry.ok, JSON.stringify(dry));
  assert.ok(dry.keep.some(k => k.id === past._id && /노쇼/.test(k.why)), '노쇼 회차는 제외 안내');
  assert.ok(dry.dates.length === cnt && !dry.dates.includes(addD(2)) && !dry.dates.includes(addD(4)), JSON.stringify(dry.dates));
  assert.ok(dry.kinds.off >= 1 && dry.kinds.dup >= 1, JSON.stringify(dry.kinds));
  const r = await S('admin', { act: 'reseries', id: b._id, expect: dry.dates.length, days, time: '08:00', len: 50, end: 'count', count: cnt });
  assert.ok(r.ok, JSON.stringify(r));
  const after = (await all()).find(x => x._id === past._id);
  assert.strictEqual(after.date + after.time + after.state, past.date + past.time + '노쇼', '노쇼 회차는 그대로');
});

test('4. 종료일 기준 · 수강권 잔여 기준 · 미리 본 뒤 바뀌면 CHANGED', async () => {
  const m = own.admin[4], d1 = addD(8);
  const b = await mk(m, d1, addD(22), [wd(d1)]);
  const u = await S('admin', { act: 'reseries', id: b._id, dry: 1, days: [wd(d1), wd(addD(9))], time: '12:00', len: 50, end: 'until', until: addD(21) });
  assert.ok(u.ok && u.last <= addD(21) && u.dates.length >= 4, JSON.stringify(u));
  const l = await S('admin', { act: 'reseries', id: b._id, dry: 1, days: [wd(d1)], time: '12:00', len: 50, end: 'left' });
  assert.ok(l.ok || l.error === 'NO_LEFT', JSON.stringify(l));
  if (l.ok) assert.strictEqual(l.need, Math.min(200, l.left - l.booked));
  const c = await S('admin', { act: 'reseries', id: b._id, expect: 99, days: [wd(d1)], time: '12:00', len: 50, end: 'count', count: 3 });
  assert.strictEqual(c.error, 'CHANGED');
});

test('5. 권한·단건·잘못된 값', async () => {
  const m = own.admin[5], d1 = addD(8);
  const b = await mk(m, d1, addD(22), [wd(d1)], '13:00');
  const f = await S('step1', { act: 'reseries', id: b._id, dry: 1, days: [0], time: '10:00', len: 50, end: 'count', count: 2 });
  assert.strictEqual(f.error, 'FORBIDDEN');
  const one = await S('admin', { act: 'add', clientId: m, date: addD(40), time: '10:00', len: 50 });
  assert.strictEqual((await S('admin', { act: 'reseries', id: one.ids[0], dry: 1, days: [0], end: 'count', count: 2 })).error, 'NOT_SERIES');
  assert.strictEqual((await S('admin', { act: 'reseries', id: b._id, dry: 1, days: [], end: 'count', count: 2 })).error, 'BAD_DAYS');
  assert.strictEqual((await S('admin', { act: 'reseries', id: b._id, dry: 1, days: [1], end: 'count', count: 0 })).error, 'BAD_COUNT');
});
