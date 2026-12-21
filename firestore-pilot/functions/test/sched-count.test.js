'use strict';
// [12-21] 수강권 잔여 횟수만큼 반복 일정 자동 생성 (tsched add mode 'count') — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-schedcount' }, 'schedcount'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'sc', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const S = (slot, o) => coach(slot, Object.assign({ op: 'tsched' }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = (n, d) => new Date(Date.parse(d || today) + n * 864e5).toISOString().slice(0, 10);
const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const M = 'p08';   // step1 담당 · PPp08a(지정일, 지난 수업 2회 차감) + PPp08b(소진 후 자동 시작 10회)
const start = addD(7), days = [wd(start), (wd(start) + 3) % 7];
const base = { act: 'add', mode: 'count', clientId: M, date: start, days, time: '07:00', len: 50 };
const OUT = [];

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
  await put('passes', [{ op: 'patch', id: 'PPp08a', data: { regular: 5 } }]);   // 잔여 정규 3 + 자동 시작 10 = 13
});
test.after(() => console.log('\n' + OUT.join('\n')));

test('미리 보기: 잔여 13회 → 13회 날짜, 차감 순서대로 3회·10회 배정, 자동 시작 수강권 시작·만료 예상', async () => {
  const d = await S('step1', Object.assign({ dry: 1 }, base));
  assert.ok(d.ok && d.dry, JSON.stringify(d));
  const c = d.count;
  assert.strictEqual(c.left, 13); assert.strictEqual(c.booked, 0); assert.strictEqual(c.need, 13); assert.strictEqual(d.dates.length, 13);
  assert.ok(d.dates.every(x => days.includes(wd(x)) && x >= start));
  assert.strictEqual(c.until, d.dates[12]);
  assert.deepStrictEqual(c.passes.map(p => [p.id, p.take]), [['PPp08a', 3], ['PPp08b', 10]]);
  assert.strictEqual(c.passes[1].first, d.dates[3]); assert.strictEqual(c.passes[1].start, d.dates[3]); assert.strictEqual(c.passes[1].end, addD(59, d.dates[3]));
  OUT.push(`기본: ${c.need}회 ${d.dates[0]} ~ ${c.until} · PPp08a 3회 / PPp08b 10회(시작 ${c.passes[1].start})`);
});

test('휴무일: 건너뛰기는 13회 그대로·종료일 늦어짐, 제외는 12회·종료일 그대로', async () => {
  const d0 = (await S('step1', Object.assign({ dry: 1 }, base))).dates;
  assert.ok((await S('step1', { act: 'offAdd', start: d0[1], end: d0[1], label: '교육' })).ok);
  const sk = (await S('step1', Object.assign({ dry: 1, fill: 'skip' }, base))).count;
  assert.strictEqual(sk.dates.length, 13); assert.deepStrictEqual(sk.conflicts, [{ date: d0[1], why: '휴무일이에요', kind: 'off' }]); assert.deepStrictEqual(sk.kinds, { off: 1 }); assert.ok(sk.until > d0[12]);
  const dr = (await S('step1', Object.assign({ dry: 1, fill: 'drop' }, base))).count;
  assert.strictEqual(dr.dates.length, 12); assert.strictEqual(dr.until, d0[12]); assert.strictEqual(dr.conflicts.length, 1);
  OUT.push(`휴무 ${d0[1]}: 건너뛰기 13회 ~ ${sk.until} / 제외 12회 ~ ${dr.until}`);
});

test('홀딩 기간·만료일 뒤 날짜 안내', async () => {
  const d0 = (await S('step1', Object.assign({ dry: 1 }, base))).dates;
  await put('passes', [{ op: 'patch', id: 'PPp08a', data: { hold: [d0[0], d0[0]] } }]);
  const h = (await S('step1', Object.assign({ dry: 1 }, base))).count;
  assert.ok(h.conflicts.some(x => x.date === d0[0] && /홀딩/.test(x.why)), JSON.stringify(h.conflicts));
  await put('passes', [{ op: 'patch', id: 'PPp08a', data: { hold: null, end: d0[1] } }]);
  const l = (await S('step1', Object.assign({ dry: 1 }, base))).count;
  assert.ok(l.passes[0].late >= 1, JSON.stringify(l.passes[0]));
  await put('passes', [{ op: 'patch', id: 'PPp08a', data: { end: addD(90) } }]);
});

test('서비스 = 서비스 잔여 기준, 체험·개인일정은 직접 입력만, 기존 같은 유형 예약은 빼고 계산', async () => {
  const sv = (await S('step1', Object.assign({ dry: 1, type: '서비스' }, base))).count;
  assert.strictEqual(sv.left, 1); assert.strictEqual(sv.need, 1); assert.strictEqual(sv.dates.length, 1); assert.strictEqual(sv.passes[0].id, 'PPp08a');
  assert.strictEqual((await S('step1', Object.assign({ dry: 1, type: '체험' }, base))).error, 'COUNT_TYPE');
  const tr = (await S('step1', Object.assign({ dry: 1, type: '체험', count: 3 }, base))).count;
  assert.strictEqual(tr.dates.length, 3); assert.strictEqual(tr.linked, false); assert.deepStrictEqual(tr.passes, []);
  const pv = (await S('step1', Object.assign({ dry: 1, type: '개인일정', title: '운동', count: 2 }, base))).count;
  assert.strictEqual(pv.dates.length, 2);
  assert.strictEqual((await S('step1', Object.assign({ dry: 1, count: 0 }, base))).error, 'BAD_COUNT');
  assert.ok((await S('step1', { act: 'add', clientId: M, date: addD(3), time: '20:00', len: 50 })).ok);
  assert.ok((await S('step1', { act: 'add', type: '서비스', clientId: M, date: addD(4), time: '20:00', len: 50 })).ok);
  const c = (await S('step1', Object.assign({ dry: 1 }, base))).count;
  assert.strictEqual(c.booked, 1); assert.strictEqual(c.need, 12); assert.strictEqual(c.passes[0].booked, 1); assert.strictEqual(c.passes[0].take, 2);
  assert.strictEqual((await S('step1', Object.assign({ dry: 1, type: '서비스' }, base))).count.need, 0, '서비스 예약 1회가 서비스 잔여 1회를 씀');
  const ov = (await S('step1', Object.assign({ dry: 1, count: 15 }, base))).count;
  assert.strictEqual(ov.dates.length, 15); assert.strictEqual(ov.over, 3); assert.strictEqual(ov.unassigned.length, 3, '잔여보다 많이 직접 입력 → 배정 불가 3회');
});

test('저장: 미리 본 값과 다르면 CHANGED, 같으면 반복 묶음으로 저장 → 남은 횟수 0', async () => {
  const d = (await S('step1', Object.assign({ dry: 1 }, base))).count;
  const bad = await S('step1', Object.assign({ skipConflicts: 1, expect: d.dates.length + 1, until: d.until }, base));
  assert.strictEqual(bad.error, 'CHANGED'); assert.strictEqual(bad.count.dates.length, d.dates.length);
  const r = await S('step1', Object.assign({ skipConflicts: 1, expect: d.dates.length, until: d.until }, base));
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.ids.length, d.dates.length); assert.deepStrictEqual(r.dates, d.dates);
  const t = await coach('step1', { op: 'tall', full: true });
  const mine = t.sched.bookings.filter(b => b.clientId === M && b.time === '07:00');
  assert.strictEqual(mine.length, d.dates.length); assert.ok(mine.every(b => b.series && b.series === mine[0].series && b.type === '정규'));
  const z = await S('step1', Object.assign({ dry: 1 }, base));
  assert.strictEqual(z.count.need, 0); assert.strictEqual(z.dates.length, 0);
  assert.strictEqual((await S('step1', Object.assign({ skipConflicts: 1, expect: 0, until: '' }, base))).error, 'NO_LEFT');
  const once = Object.assign({}, base, { time: '06:00', count: 2, reqId: 'rq1' }), p2 = (await S('step1', Object.assign({ dry: 1 }, once))).count;
  const a1 = await S('step1', Object.assign({ skipConflicts: 1, expect: 2, until: p2.until }, once)), a2 = await S('step1', Object.assign({ skipConflicts: 1, expect: 2, until: p2.until }, once));
  assert.ok(a1.ok && a2.ok && a2.dup); assert.deepStrictEqual(a2.ids.sort(), a1.ids.sort(), '같은 등록 두 번 → 한 번만');
  OUT.push(`저장: ${r.ids.length}회 (기존 정규 예약 1회 제외) → 다시 보면 0회`);
});

test('다른 강사 회원은 FORBIDDEN', async () => {
  assert.strictEqual((await S('staff2', Object.assign({ dry: 1 }, base))).error, 'FORBIDDEN');
});
