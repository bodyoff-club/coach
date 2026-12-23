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
  const dup = await S('step1', { act: 'add', clientId: m, date: d, time: '10:20', len: 50 });   // [12-23] 같은 날 두 번은 되고(sched-twice-day), 같은 회원 시간이 겹치면 막아요
  assert.strictEqual(dup.error, 'CONFLICT'); assert.match(dup.conflicts[0], /이 회원의 예약이 같은 시간/);
  const two = await S('step1', { act: 'add', clientId: m, date: d, time: '15:00', len: 50, dry: 1 });
  assert.ok(two.ok && two.dates.length === 1 && !two.conflicts.length, '같은 날 두 번째 예약 (미리 보기) ' + JSON.stringify(two));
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
  const r = await S('step1', { act: 'add', mode: 'weekly', skipConflicts: 1, clientId: m, date: start, until, days: [wd(start)], time: '18:00', len: 50 });
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.dates.length, 3); assert.deepStrictEqual(r.skipped, [addD(14) + ' · 휴무일이에요']);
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

test('7. 일정 유형 · 개인일정은 다른 강사에게 시간만 · 상담 회원 체험 예약 → 전환 시 이어짐', async () => {
  const d = addD(8);
  const p = await S('step1', { act: 'add', type: '개인일정', title: '병원', note: '정형외과', date: d, time: '12:00', len: 60 });
  assert.ok(p.ok, JSON.stringify(p));
  const noTitle = await S('step1', { act: 'add', type: '개인일정', date: d, time: '14:00', len: 30 });
  assert.strictEqual(noTitle.error, 'NO_TITLE');
  const other = await coach('staff2', { op: 'tall', full: true });
  const seen = other.sched.bookings.find(b => b._id === p.ids[0]);
  assert.ok(seen && seen.type === '개인일정' && seen.title === undefined && seen.note === undefined, '다른 강사에게는 제목·메모 비공개');
  const adm = await coach('admin', { op: 'tall', full: true });
  assert.strictEqual(adm.sched.bookings.find(b => b._id === p.ids[0]).title, '병원', '대표는 모두 봐요');
  const clash = await S('step1', { act: 'add', clientId: own.step1[4], date: d, time: '12:30', len: 50 });
  assert.match(clash.conflicts[0], /겹쳐요/, '개인일정도 시간 겹침에 들어가요');
  // 상담 회원
  const lead = await coach('step1', { op: 'tlead', name: '체험 예정 회원', entry: { date: today, stage: '체험 PT 예정', body: '체험 문의' } });
  const lid = lead.id;
  assert.ok(lid, JSON.stringify(lead));
  const bad = await S('step1', { act: 'add', type: '정규', leadId: lid, date: d, time: '16:00', len: 50 });
  assert.strictEqual(bad.error, 'LEAD_TRIAL', '상담 회원은 체험으로만');
  const tr = await S('step1', { act: 'add', type: '체험', leadId: lid, date: d, time: '16:00', len: 50 });
  assert.ok(tr.ok, JSON.stringify(tr));
  const forb = await S('staff2', { act: 'add', type: '체험', leadId: lid, date: d, time: '17:00', len: 50 });
  assert.strictEqual(forb.error, 'FORBIDDEN');
  const cv = await coach('step1', { op: 'tconvert', id: lid });
  assert.ok(cv.ok, JSON.stringify(cv));
  const after = await coach('admin', { op: 'tall', full: true });
  assert.strictEqual(after.sched.bookings.find(b => b._id === tr.ids[0]).clientId, cv.clientId, '전환 뒤 체험 일정이 정식 회원으로 이어짐');
});

test('8. 반복 예약: 충돌 날짜만 빼고 등록 · 잔여 횟수 초과 안내', async () => {
  const a0 = await coach('admin', { op: 'tall', full: true });
  const mine = a0.all.data.clients.filter(c => (c.owner || 'admin') === 'step1').map(c => c._id);
  const withPass = mine.find(cid => a0.passes.some(p => p.clientId === cid && p.usage && p.usage.state === '이용 중'));
  const start = addD(50), until = addD(50 + 7 * 29);
  const blocker = await S('step1', { act: 'add', clientId: mine.find(c => c !== withPass), date: addD(57), time: '07:00', len: 60 });
  assert.ok(blocker.ok);
  const req = { act: 'add', mode: 'weekly', clientId: withPass, date: start, until, days: [wd(start)], time: '07:30', len: 50 };
  const dry = await S('step1', Object.assign({ dry: 1 }, req));
  assert.ok(dry.ok && dry.dry); assert.strictEqual(dry.total, 30); assert.strictEqual(dry.conflicts.length, 1); assert.strictEqual(dry.conflicts[0].date, addD(57));
  assert.ok(dry.over && /많아요/.test(dry.warn), '잔여보다 예약이 많으면 안내: ' + dry.warn);
  const strict = await S('step1', req);
  assert.strictEqual(strict.error, 'CONFLICT', '충돌을 건너뛰라고 하지 않으면 저장 안 함');
  const r = await S('step1', Object.assign({ skipConflicts: 1 }, req));
  assert.ok(r.ok); assert.strictEqual(r.ids.length, 29); assert.strictEqual(r.skipped.length, 1);
});

test('9. 당일 취소·노쇼: 차감·급여 개별 선택 → 수업일지로 남고 회원앱 알림', async () => {
  const cid = logins[1].clientId;
  const a0 = await coach('admin', { op: 'tall', full: true });
  const left0 = a0.passes.filter(p => p.clientId === cid).reduce((s, p) => s + (p.usage ? p.usage.left : 0), 0);
  const future = await S('admin', { act: 'add', clientId: cid, date: addD(1), time: '20:00', len: 50 });
  const notYet = await S('admin', { act: 'cancel', how: 'noshow', id: future.ids[0], use: '차감', salary: '인정' });
  assert.strictEqual(notYet.error, 'NOT_YET', '앞으로의 일정은 당일 취소·노쇼 불가');
  const today0 = await S('admin', { act: 'add', clientId: cid, date: today, time: '21:00', len: 50 });
  if (!today0.ok) assert.match(today0.conflicts[0], /이미/);
  const tid = today0.ok ? today0.ids[0] : a0.sched.bookings.find(b => b.clientId === cid && b.date === today)._id;
  const ns = await S('admin', { act: 'cancel', how: 'noshow', id: tid, use: '차감', salary: '제외', reason: '연락 없이 불참' });
  if (ns.error === 'DUP_DATE') return;   // 시험 데이터에 오늘 일지가 이미 있으면 건너뜀
  assert.ok(ns.ok, JSON.stringify(ns)); assert.ok(ns.lessonId);
  const a1 = await coach('admin', { op: 'tall', full: true });
  const L = a1.all.data.training.find(r => r._id === ns.lessonId);
  assert.strictEqual(L.status, '당일 취소·노쇼'); assert.strictEqual(L.use, '차감'); assert.strictEqual(L.salary, '제외');
  const left1 = a1.passes.filter(p => p.clientId === cid).reduce((s, p) => s + (p.usage ? p.usage.left : 0), 0);
  assert.strictEqual(left1, left0 - 1, '차감 선택 → 1회 차감');
  assert.strictEqual(a1.sched.bookings.find(b => b._id === tid).state, '노쇼');
  const again = await S('admin', { act: 'cancel', how: 'noshow', id: tid, use: '차감', salary: '인정' });
  assert.ok(again.already, '두 번 눌러도 한 번만');
  // 사전 취소 + 변경 → 회원앱 알림
  await S('admin', { act: 'cancel', id: future.ids[0], reason: '회원 요청' });
  const mv = await S('admin', { act: 'add', clientId: cid, date: addD(2), time: '08:00', len: 50 });
  await S('admin', { act: 'edit', id: mv.ids[0], time: '09:00' });
  const lg = await call({ op: 'login', memberNo: logins[1].memberNo, pw: logins[1].pw });
  const m = await call({ op: 'tnext', token: lg.session });
  assert.ok(m.ok && Array.isArray(m.list) && m.list.length >= 1);
  assert.ok(m.events.some(e => e.kind === '취소' && e.date === addD(1)), '취소 알림');
  assert.ok(m.events.some(e => e.kind === '변경' && e.date === addD(2)), '변경 알림');
  assert.ok(!m.list.some(x => x.id === future.ids[0]), '취소한 예약은 목록에서 빠짐');
});

test('10. 담당 이관: 예약 함께 이관 / 기존 유지 / 일정 조정 필요', async () => {
  const [c1, c2, c3] = own.staff2.slice(2, 5);
  const ids = {};
  for (const [k, c] of [c1, c2, c3].entries()) { const r = await S('admin', { act: 'add', clientId: c, date: addD(30), time: ['09:00', '10:00', '11:00'][k], len: 50 }); assert.ok(r.ok, JSON.stringify(r)); ids[c] = r.ids[0]; }
  await coach('admin', { op: 'ttransfer', ids: [c1], to: 'step1', bookings: 'move' });
  await coach('admin', { op: 'ttransfer', ids: [c2], to: 'step1', bookings: 'keep' });
  await coach('admin', { op: 'ttransfer', ids: [c3], to: 'step1', bookings: 'adjust' });
  const a = await coach('admin', { op: 'tall', full: true });
  const g = id => a.sched.bookings.find(b => b._id === id);
  assert.strictEqual(g(ids[c1]).coach, 'step1');
  assert.strictEqual(g(ids[c2]).coach, 'staff2'); assert.ok(!g(ids[c2]).adjust);
  assert.strictEqual(g(ids[c3]).coach, 'staff2'); assert.match(g(ids[c3]).adjust, /조정 필요/);
  const s = await coach('step1', { op: 'tall', full: true });
  assert.ok(s.sched.bookings.find(b => b._id === ids[c3]).note !== undefined, '새 담당 강사는 조정할 일정 전체를 봐요');
  const fix = await S('step1', { act: 'edit', id: ids[c3], time: '10:00' });
  assert.ok(fix.ok, '새 담당 강사가 조정 가능 ' + JSON.stringify(fix));
});
