'use strict';
// [12-20] 수강권 이용기간 수정(대표만·사유·이력·배정 변경 확인·급여 확정 달 막기) + 홀딩 자동 연장·조기 해제 재계산 — 에뮬레이터 필요
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const db = getFirestore(initializeApp({ projectId: 'demo-passperiod' }, 'passperiod'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'pp', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: 'test', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = (slot, o) => call(Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const run = (fn, args) => eng.handle(null, 'RUN', { fn, args });
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = (n, d) => new Date(Date.parse(d || today) + n * 864e5).toISOString().slice(0, 10);
const op = (slot, act, cid, id, o) => coach(slot, Object.assign({ op: 'tpass', act, clientId: cid, id }, o));
const all = async () => coach('admin', { op: 'tall', full: true });
const passOf = async id => (await all()).passes.find(p => p._id === id);
const put = async (col, ops) => { await run('applyOps_', [col, ops]); await run('bumpCols_', [[col]]); };
const RESULTS = [];   // 홀딩 전후 만료일 요약 (끝에 출력)

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]); assert.strictEqual(r.result.ok, true);
});
test.after(() => { console.log('\n홀딩·이용기간 만료일 전후:\n' + RESULTS.map(x => '  ' + x).join('\n')); });

test('홀딩: 오늘부터 마지막 날까지 일수만큼 만료일 연장 → 같은 날 해제하면 원래 만료일', async () => {
  const p0 = await passOf('PPp01a'), e0 = p0.usage.aEnd;
  const r = await op('step1', 'hold', 'p01', 'PPp01a', { until: addD(6), reason: '출장' });   // 담당 강사도 가능
  assert.ok(r.ok, r.error);
  const p1 = await passOf('PPp01a');
  assert.strictEqual(p1.usage.aEnd, addD(7, e0)); assert.strictEqual(p1.usage.state, '홀딩 중'); assert.deepStrictEqual(p1.hold, [today, addD(6)]);
  const lg = p1.log[p1.log.length - 1]; assert.ok(lg.act === 'hold' && lg.end[0] === e0 && lg.end[1] === addD(7, e0) && lg.reason === '출장');
  RESULTS.push(`7일 홀딩(${today}~${addD(6)}): ${e0} → ${p1.usage.aEnd} (+7일)`);
  assert.strictEqual((await op('step1', 'hold', 'p01', 'PPp01a', { until: addD(3), reason: '또' })).error, 'ON_HOLD');
  const u = await op('step1', 'unhold', 'p01', 'PPp01a');
  assert.ok(u.ok, u.error);
  const p2 = await passOf('PPp01a');
  assert.strictEqual(p2.usage.aEnd, e0); assert.ok(!p2.hold); assert.strictEqual(p2.usage.state, '이용 중');
  const ul = p2.log[p2.log.length - 1]; assert.ok(ul.act === 'unhold' && ul.back === 7 && !ul.held, JSON.stringify(ul));
  RESULTS.push(`  → 시작한 날 바로 해제: ${p1.usage.aEnd} → ${p2.usage.aEnd} (홀딩 0일, 원래대로)`);
});

test('조기 해제: 3일 쓰고 해제하면 쓴 3일만 연장으로 남아요 (남은 4일 당김)', async () => {
  const p0 = await passOf('PPp11a'), e0 = p0.usage.aEnd;
  // 사흘 전부터 7일 홀딩을 걸어 둔 상태 (만료일 +7) 를 만들어요
  await put('passes', [{ op: 'patch', id: 'PPp11a', data: { hold: [addD(-3), addD(3)], holdReason: '부상', end: addD(7, p0.end) } }]);
  const p1 = await passOf('PPp11a'); assert.strictEqual(p1.usage.aEnd, addD(7, e0)); assert.strictEqual(p1.usage.state, '홀딩 중');
  const u = await op('admin', 'unhold', 'p11', 'PPp11a'); assert.ok(u.ok, u.error);
  const p2 = await passOf('PPp11a');
  assert.deepStrictEqual(p2.hold, [addD(-3), addD(-1)]); assert.strictEqual(p2.usage.aEnd, addD(3, e0)); assert.strictEqual(p2.usage.state, '이용 중');
  const ul = p2.log[p2.log.length - 1]; assert.ok(ul.act === 'unhold' && ul.back === 4 && ul.end[0] === addD(7, e0) && ul.end[1] === addD(3, e0), JSON.stringify(ul));
  RESULTS.push(`7일 홀딩(${addD(-3)}~${addD(3)}) 4일째 해제: ${addD(7, e0)} → ${p2.usage.aEnd} (원래 ${e0} + 실제 홀딩 3일)`);
  assert.strictEqual((await op('admin', 'unhold', 'p11', 'PPp11a')).error, 'BAD_REQ', '끝난 홀딩은 해제 없음');
});

test('홀딩 기간에 이미 차감된 수업이 있으면 서버도 막고, 홀딩 중 차감 수업 저장은 ON_HOLD_LESSON', async () => {
  await put('training', [{ op: 'put', id: 'p13_' + today, data: { clientId: 'p13', name: '가상 회원 13', date: today, kind: '정규 PT', use: '차감', status: '진행', coach: 'step1', gen: 1, passId: 'PPp13a' } }]);
  assert.strictEqual((await op('admin', 'hold', 'p13', 'PPp13a', { until: addD(2), reason: '여행' })).error, 'HOLD_HAS_LESSON');
  await put('training', [{ op: 'del', id: 'p13_' + today }]);
  const r = await op('admin', 'hold', 'p13', 'PPp13a', { until: addD(2), reason: '여행' }); assert.ok(r.ok, r.error);
  const a = await all(); assert.strictEqual(a.passPlan.p13.next.block, 'hold');
});

test('중단으로 잘린 홀딩은 중단 취소 때 되살아나요 (만료일은 그대로)', async () => {
  const e0 = (await passOf('PPp13a')).usage.aEnd;
  assert.ok((await op('admin', 'stop', 'p13', 'PPp13a', { date: today, reason: '개인 사정', amount: 0 })).ok);
  assert.deepStrictEqual((await passOf('PPp13a')).hold, [today, today]);
  assert.ok((await op('admin', 'unstop', 'p13', 'PPp13a')).ok);
  const p = await passOf('PPp13a'); assert.deepStrictEqual(p.hold, [today, addD(2)]); assert.strictEqual(p.usage.aEnd, e0); assert.strictEqual(p.usage.state, '홀딩 중');
});

test('이용기간 수정: 대표만·사유 필수·변경 없음·중단·홀딩 범위·자동 시작 전', async () => {
  const p = await passOf('PPp09a');
  assert.strictEqual((await op('step1', 'period', 'p09', 'PPp09a', { start: p.start, end: addD(10, p.end), reason: '연장' })).error, 'FORBIDDEN');
  assert.strictEqual((await op('admin', 'period', 'p09', 'PPp09a', { start: p.start, end: addD(10, p.end), reason: ' ' })).error, 'NEED_REASON');
  assert.strictEqual((await op('admin', 'period', 'p09', 'PPp09a', { start: p.start, end: p.end, reason: '그대로' })).error, 'NO_CHANGE');
  assert.strictEqual((await op('admin', 'period', 'p09', 'PPp09a', { start: p.end, end: p.start, reason: '거꾸로' })).error, 'BAD_PASS_DATE');
  assert.strictEqual((await op('admin', 'period', 'p13', 'PPp13a', { start: today, end: addD(1), reason: '홀딩보다 짧게' })).error, 'HOLD_RANGE');
  assert.strictEqual((await op('admin', 'period', 'p08', 'PPp08b', { start: today, end: addD(30), reason: '시작 전' })).error, 'NOT_STARTED');
});

test('이용기간 수정: 만료일 연장 → 이력, 시작일 늦추면 기간 밖 수업 목록 확인 뒤 차감 대기, 되돌리면 다시 차감', async () => {
  const p = await passOf('PPp09a'), e0 = p.end, s0 = p.start;
  const r = await op('admin', 'period', 'p09', 'PPp09a', { start: s0, end: addD(14, e0), reason: '병원 진단서 확인 연장' });
  assert.ok(r.ok, r.error); assert.deepStrictEqual(r.lessons, []);
  const p1 = await passOf('PPp09a'); assert.strictEqual(p1.usage.aEnd, addD(14, e0));
  const lg = p1.log[p1.log.length - 1]; assert.ok(lg.act === 'period' && lg.by === 'admin' && lg.end[0] === e0 && lg.end[1] === addD(14, e0) && lg.reason === '병원 진단서 확인 연장', JSON.stringify(lg));
  RESULTS.push(`이용기간 수정(만료일 +14): ${e0} → ${p1.usage.aEnd}`);
  // p09 수업: -3·-6·-9 일 (3회). 시작일을 -5 로 → -6·-9 두 건이 기간 밖
  const r1 = await op('admin', 'period', 'p09', 'PPp09a', { start: addD(-5), end: p1.end, reason: '시작일 잘못 입력' });
  assert.strictEqual(r1.error, 'HAS_LESSONS'); assert.strictEqual(r1.lessons.length, 2); assert.ok(r1.lessons.every(l => l.from === 'PPp09a' && l.to === ''));
  assert.strictEqual((await passOf('PPp09a')).start, s0, '확인 전에는 바꾸지 않아요');
  const r2 = await op('admin', 'period', 'p09', 'PPp09a', { start: addD(-5), end: p1.end, reason: '시작일 잘못 입력', confirm: 2 });
  assert.ok(r2.ok, r2.error);
  const a = await all(), p2 = a.passes.find(x => x._id === 'PPp09a');
  assert.strictEqual(p2.start, addD(-5)); assert.strictEqual(p2.from, addD(-5)); assert.strictEqual(p2.usage.used, 1);
  assert.ok(a.all.data.training.filter(t => t.clientId === 'p09' && t.date < addD(-5)).every(t => !t.passId && !t.basis));
  const back = await op('admin', 'period', 'p09', 'PPp09a', { start: s0, end: p1.end, reason: '원래대로', confirm: 2 });
  assert.ok(back.ok, back.error); assert.ok(back.lessons.every(l => l.to === 'PPp09a'));
  const p3 = await passOf('PPp09a'); assert.strictEqual(p3.usage.used, 3); assert.strictEqual(p3.log.filter(l => l.act === 'period').length, 3);
});

test('이용기간 수정: 급여 정산이 확정된 달의 수업 배정이 바뀌면 막아요 (소급 없음)', async () => {
  const ym = addD(-6).slice(0, 7);
  await put('payroll', [{ op: 'put', id: 'rec~' + ym + '~test~1', data: { kind: 'rec', ym, slot: 'test', gen: 1, state: 'confirmed' } }]);
  const p = await passOf('PPp09a');
  const r = await op('admin', 'period', 'p09', 'PPp09a', { start: addD(-5), end: p.end, reason: '시작일 잘못 입력', confirm: 2 });
  assert.strictEqual(r.error, 'PAY_LOCKED'); assert.ok(r.months.includes(ym));
  // 확정 달에 영향이 없는 만료일 연장은 그대로 돼요
  assert.ok((await op('admin', 'period', 'p09', 'PPp09a', { start: p.start, end: addD(1, p.end), reason: '하루 연장' })).ok);
  await put('payroll', [{ op: 'del', id: 'rec~' + ym + '~test~1' }]);
});

test('소진 후 자동 시작 수강권: 만료일만 바꾸면 연장 일수(ext), 시작일까지 바꾸면 지정일 수강권으로', async () => {
  await put('training', [{ op: 'put', id: 'p20_' + addD(-2), data: { clientId: 'p20', name: '가상 회원 20', date: addD(-2), kind: '정규 PT', use: '차감', status: '진행', coach: 'step1', gen: 1 } }]);
  const add = await coach('admin', { op: 'tpass', act: 'add', clientId: 'p20', reqId: 'pp-after', data: { type: 'new', regular: 10, service: 0, cost: 0, payments: [], paid: addD(-5), startMode: 'after', days: 60 } });
  assert.ok(add.ok, add.error);
  const p = await passOf(add.id); assert.strictEqual(p.usage.aStart, addD(-2)); assert.strictEqual(p.usage.aEnd, addD(59, addD(-2)));
  // 홀딩도 자동 시작 수강권에서 ext 로 늘어나요
  assert.ok((await op('admin', 'hold', 'p20', add.id, { until: addD(4), reason: '출장' })).ok);
  const ph = await passOf(add.id); assert.strictEqual(ph.usage.aEnd, addD(64, addD(-2))); assert.strictEqual(ph.ext, 5);
  RESULTS.push(`자동 시작 수강권 5일 홀딩: ${p.usage.aEnd} → ${ph.usage.aEnd} (ext +5)`);
  assert.ok((await op('admin', 'unhold', 'p20', add.id)).ok);
  const r = await op('admin', 'period', 'p20', add.id, { start: addD(-2), end: addD(89, addD(-2)), reason: '90일로' });
  assert.ok(r.ok, r.error);
  const p1 = await passOf(add.id); assert.strictEqual(p1.startMode, 'after'); assert.strictEqual(p1.usage.aEnd, addD(89, addD(-2))); assert.strictEqual(p1.ext, 30);
  const r2 = await op('admin', 'period', 'p20', add.id, { start: addD(-3), end: addD(89, addD(-2)), reason: '시작일 확정' });
  assert.ok(r2.ok, r2.error);
  const p2 = await passOf(add.id); assert.strictEqual(p2.startMode, 'date'); assert.strictEqual(p2.start, addD(-3)); assert.strictEqual(p2.usage.aEnd, addD(89, addD(-2))); assert.strictEqual(p2.usage.used, 1);
  assert.ok(p2.converted && p2.converted.from === 'after');
});
