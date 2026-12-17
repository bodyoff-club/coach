'use strict';
// 스케줄 서버 검사 (TeamApp.gs tsched) — 에뮬레이터 필요. ENGINE=1 이면 기존 Apps Script 와 같은 응답 방식
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine } = require('../gasrt/engine');
const { Engine2 } = require('../gasrt/engine2');
const E = process.env.ENGINE === '1' ? Engine : Engine2;

initializeApp({ projectId: 'demo-sched' }, 'sched');
const db = getFirestore(require('firebase-admin/app').getApp('sched'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new E(db, { center: 'sched', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[Firestore 시험] sched', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async (body) => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;

let own, logins;
test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] });
  logins = r.result.logins;
  const a = await coach('admin', { op: 'tall', full: true });
  own = {}; a.all.data.clients.forEach(c => { (own[c.owner || 'admin'] = own[c.owner || 'admin'] || []).push(c._id); });
});

test('1. 예약 등록·겹침 검사·권한', async () => {
  const m = own.step1[0], m2 = own.step1[1], other = own.staff2[0];
  const d = addD(3);
  const r = await S('step1', { act: 'add', clientId: m, date: d, time: '10:00', len: 50, note: '하체' });
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.ids.length, 1);
  const dup = await S('step1', { act: 'add', clientId: m, date: d, time: '15:00', len: 50 });
  assert.strictEqual(dup.error, 'CONFLICT'); assert.match(dup.conflicts[0], /이 회원의 예약/);
  const lap = await S('step1', { act: 'add', clientId: m2, date: d, time: '10:30', len: 50 });
  assert.match(lap.conflicts[0], /시간이 겹쳐요/);
  const ok2 = await S('step1', { act: 'add', clientId: m2, date: d, time: '10:50', len: 50 });
  assert.ok(ok2.ok, '끝나는 시간에 바로 시작은 가능');
  const forb = await S('step1', { act: 'add', clientId: other, date: d, time: '12:00', len: 50 });
  assert.strictEqual(forb.ok, false); assert.strictEqual(forb.error, 'FORBIDDEN');
  const adm = await S('admin', { act: 'add', clientId: other, date: d, time: '10:00', len: 50 });   // 대표가 다른 강사 회원 대신 등록 (강사가 다르면 같은 시간 가능)
  assert.ok(adm.ok, JSON.stringify(adm));
  const bad = await S('step1', { act: 'add', clientId: m2, date: d, time: '23:30', len: 50 });
  assert.strictEqual(bad.ok, false);
});

test('2. 매주 반복·휴무 건너뛰기·이후 전체 변경·삭제', async () => {
  const m = own.step1[2], start = addD(7), until = addD(7 + 27);
  const off = await S('step1', { act: 'offAdd', start: addD(14), end: addD(14), label: '개인 일정' });
  assert.ok(off.ok);
  const r = await S('step1', { act: 'add', mode: 'weekly', clientId: m, date: start, until, days: [wd(start)], time: '18:00', len: 50 });
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.dates.length, 3); assert.deepStrictEqual(r.skipped, [addD(14)]);
  const ch = await S('step1', { act: 'edit', id: r.ids[1], scope: 'future', date: addD(22), time: '19:00', len: 60 });
  assert.ok(ch.ok, JSON.stringify(ch)); assert.strictEqual(ch.n, 2);
  const t = await coach('step1', { op: 'tall', full: true });
  const mine = t.sched.bookings.filter(b => b.clientId === m).map(b => b.date + ' ' + b.time + ' ' + b.len).sort();
  assert.deepStrictEqual(mine, [start + ' 18:00 50', addD(22) + ' 19:00 60', addD(29) + ' 19:00 60']);
  const one = await S('step1', { act: 'edit', id: r.ids[0], scope: 'one', time: '17:00' });
  assert.ok(one.ok);
  const del = await S('step1', { act: 'del', id: r.ids[1], scope: 'future' });
  assert.strictEqual(del.n, 2);
  const t2 = await coach('step1', { op: 'tall', full: true });
  const left = t2.sched.bookings.filter(b => b.clientId === m);
  assert.strictEqual(left.length, 1); assert.strictEqual(left[0].time, '17:00'); assert.strictEqual(left[0].series, '');
  assert.ok(t2.sched.agenda.some(x => x.kind === 'off' && x.c === 'step1'));
});

test('3. 다른 강사 예약은 시간·이름만, 대표는 전체 · 부분 갱신', async () => {
  const a = await coach('admin', { op: 'tall', full: true });
  const s = await coach('step1', { op: 'tall', full: true });
  const theirs = s.sched.bookings.find(b => b.coach === 'staff2');
  assert.ok(theirs && theirs.name && theirs.note === undefined && theirs.log === undefined);
  assert.ok(a.sched.bookings.find(b => b.coach === 'staff2').log);
  const same = await coach('step1', { op: 'tall', full: true, vers: s.vers });
  assert.ok(same.partial && !same.sched, '바뀐 게 없으면 스케줄을 다시 보내지 않아요');
  await S('admin', { act: 'add', clientId: own.staff2[1], date: addD(4), time: '09:00', len: 50 });
  const after = await coach('step1', { op: 'tall', full: true, vers: s.vers });
  assert.ok(after.partial && after.sched, '예약이 바뀌면 스케줄만 다시');
});

test('4. 센터 회의·센터 휴무(대표만)·운영 시간', async () => {
  const no = await S('step1', { act: 'meetAdd', date: addD(5), time: '13:00', len: 60, label: '회의' });
  assert.strictEqual(no.error, 'FORBIDDEN');
  const busy = await S('admin', { act: 'meetAdd', date: addD(3), time: '10:00', len: 60 });
  assert.strictEqual(busy.error, 'CONFLICT'); assert.ok(busy.busy.length >= 1);
  const out = await S('admin', { act: 'meetAdd', date: addD(5), time: '07:00', len: 60 });
  assert.strictEqual(out.error, 'OUT_OF_HOURS');
  const mt = await S('admin', { act: 'meetAdd', date: addD(5), time: '13:00', len: 60, label: '월간 회의' });
  assert.ok(mt.ok, JSON.stringify(mt));
  const clash = await S('step1', { act: 'add', clientId: own.step1[3], date: addD(5), time: '13:30', len: 50 });
  assert.match(clash.conflicts[0], /센터 회의/);
  const coachAll = await S('step1', { act: 'offAdd', c: 'all', start: addD(40), end: addD(41) });
  assert.strictEqual(coachAll.error, 'FORBIDDEN');
  const hol = await S('admin', { act: 'offAdd', c: 'all', start: addD(3), end: addD(3), label: '임시 휴관' });
  assert.ok(hol.ok); assert.ok(hol.adjust >= 3, '이미 잡힌 예약은 남기고 조정 필요 수를 알려요');
  const blocked = await S('admin', { act: 'add', clientId: own.admin[0], date: addD(3), time: '20:00', len: 50 });
  assert.match(blocked.conflicts[0], /휴무/);
  const h = await S('admin', { act: 'hours', wk: ['06:00', '23:00'], we: ['09:00', '18:00'] });
  assert.ok(h.ok);
  const t = await coach('step1', { op: 'tall', full: true });
  assert.deepStrictEqual(t.sched.hours, { wk: ['06:00', '23:00'], we: ['09:00', '18:00'] });
  const undo = await S('admin', { act: 'agendaDel', id: hol.id });
  assert.ok(undo.ok);
});

test('5. 회원앱 다음 수업 · 담당 이관 시 앞으로의 예약도 이동', async () => {
  const p = logins[0];
  const ownerOf = Object.keys(own).find(k => own[k].includes(p.clientId));
  const d = addD(6);
  const r = await S('admin', { act: 'add', clientId: p.clientId, date: d, time: '11:00', len: 50 });
  assert.ok(r.ok, JSON.stringify(r));
  const login = await call({ op: 'login', memberNo: p.memberNo, pw: p.pw });
  const m = await call({ op: 'tnext', token: login.session });
  assert.ok(m.ok, JSON.stringify(m).slice(0, 200));
  const a1 = await coach('admin', { op: 'tall', full: true });
  const first = a1.sched.bookings.filter(b => b.clientId === p.clientId && b.date >= today).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time))[0];
  assert.strictEqual(m.next.date, first.date); assert.strictEqual(m.next.time, first.time);
  const tp = await call({ op: 'tpasses', token: login.session });
  assert.strictEqual(tp.nextLesson && tp.nextLesson.date, first.date);
  const to = ownerOf === 'staff2' ? 'step1' : 'staff2';
  const tr = await coach('admin', { op: 'ttransfer', ids: [p.clientId], to });
  assert.ok(tr.ok); assert.ok(tr.bookings >= 1);
  const a = await coach('admin', { op: 'tall', full: true });
  const b = a.sched.bookings.find(x => x._id === r.ids[0]);
  assert.strictEqual(b.coach, to); assert.ok(b.log.some(l => l.act === '담당 이관'));
});

test('6. 기간 조회 (120일 밖)', async () => {
  const far = addD(200);
  const r = await S('admin', { act: 'add', clientId: own.admin[1], date: far, time: '10:00', len: 50 });
  assert.ok(r.ok);
  const t = await coach('admin', { op: 'tall', full: true });
  assert.ok(!t.sched.bookings.some(b => b.date === far));
  const g = await S('admin', { act: 'range', from: addD(190), to: addD(210) });
  assert.ok(g.ok && g.bookings.some(b => b.date === far));
  const big = await S('admin', { act: 'range', from: addD(0), to: addD(200) });
  assert.strictEqual(big.ok, false);
});
