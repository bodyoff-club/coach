'use strict';
// [12-21 진우님] 수업일지 · 회원 확인 · 수강권 차감 · 급여 정산 운영 방식
//  1. 일지 저장 즉시 차감 · 회원앱 즉시 반영 · 최초 알림 1번 · 중복 저장(같은 요청·같은 날짜) 이중 차감 없음
//  2. 회원 확인 = 시각 기록 + 담당 강사 알림(읽음 시각 서버 1개) · 차감·정산 영향 없음 · 자동 반복 알림 없음(직접 '다시 알림'만, 하루 1번)
//  3. 수업 문의 = 수업일지에 연결 · 일지 수정·차감 정정 + 수정 이력 보존
//  4. 정산 = 수업일 다음 날 0시(KST) 집계 · 다음 달 1일 0시 전월 마지막 날까지 · 늦게 쓴 일지도 수업일 기준 · 확인 뒤 횟수·금액 바뀌면 재확인
//     · 강사 확인 → 대표 알림 · 같은 확인 두 번 눌러도 1번 · 중복 정산 없음
// 시계: vm 컨텍스트의 Date 를 시험용 시계로 바꿔서 자정 전후를 그대로 재현해요 (서버 코드는 그대로)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const vm = require('vm');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }

let NOW = null;   // null = 실제 시각
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(NOW == null ? RealDate.now() : NOW); }
  static now() { return NOW == null ? RealDate.now() : NOW; }
}
const cc0 = vm.createContext;
vm.createContext = (g, o) => { if (g && typeof g === 'object' && g.Utilities) g.Date = FakeDate; return cc0(g, o); };
const kst = (iso, hm) => Date.parse(iso + 'T' + hm + ':00+09:00');   // KST 시각 → ms
const setKst = (iso, hm) => { NOW = kst(iso, hm); };

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const db = getFirestore(initializeApp({ projectId: 'demo-lessonflow' }, 'lessonflow'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] lesson-flow', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'lfgym', A = 'admin-pass-1', S1 = 'step1-pass-1', S2 = 'staff2-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const run = async (fn, args) => { const c = await P.center(CID); const r = await c.eng.handle(null, 'RUN', { fn, args }); return r.result; };

// 기준 날짜: 지난달 말일(LAST)과 이번 달 1일(FIRST) — 자정·월 전환을 둘 다 봐요
const realToday = new RealDate(RealDate.now() + 9 * 3600e3).toISOString().slice(0, 10);
const FIRST = realToday.slice(0, 7) + '-01';
const LAST = new RealDate(Date.parse(FIRST + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
const PM = LAST.slice(0, 7), CM = FIRST.slice(0, 7);
const dAdd = (iso, n) => new RealDate(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const D3 = dAdd(LAST, -3), D2 = dAdd(LAST, -2), D1 = dAdd(LAST, -1);   // 지난달 수업일
let rq = 0;
const rec = (date, o) => Object.assign({ date, ex: '스쿼트 3x10', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' }, o || {});
const complete = (pass, cid, date, o) => coach(pass, Object.assign({ op: 'tlesson', act: 'complete', clientId: cid, id: '', draftId: '', reqId: 'lf' + (++rq), rec: rec(date) }, o || {}));
const S = {};
const INTRO = '2026-12-14T15:00:00.000Z';
const left = async cid => { const r = await call({ op: 'tpasses', token: S[cid] }); assert.ok(r.ok, r.error); const p = r.passes.find(x => x.id === r.current); return p.left; };
const month = (pass, ym) => coach(pass, { op: 'tpay', act: 'month', ym });
const mineRow = v => v.coaches.find(a => a.slot === 'step1');
const inboxIds = async cid => (await call({ op: 'tinbox', token: S[cid] })).items.map(x => x.id);

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '흐름짐', push: { on: true, subject: 'mailto:owner@bodyoff.test' }, slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 }, staff2: { name: '스탭 2', pass: S2 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-lf' }, mv: {} });
  setKst(D3, '09:00');
  assert.strictEqual((await call({ op: 'pilotSeed', pass: A })).ok, true);
  await run('applyOps_', ['payroll', [{ op: 'put', id: 'cfg', data: { kind: 'cfg', from: PM } }]]); await run('bumpCols_', [['payroll']]);
  const cl = (id, owner) => ({ col: 'clients', op: 'put', id, data: { name: '흐름 ' + id, owner, type: '웰니스러버', createdAt: dAdd(D3, -30) } });
  assert.ok((await coach(A, { op: 'batch', ops: [cl('f1', 'step1'), cl('f2', 'step1')] })).ok);
  for (const cid of ['f1', 'f2']) {
    const p = await coach(A, { op: 'tpass', act: 'add', clientId: cid, reqId: 'p-' + cid, data: { type: 'new', regular: 10, service: 0, cost: 700000, paid: dAdd(D3, -10), start: dAdd(D3, -10), end: dAdd(D3, 80), payments: [{ method: '카드', amount: 700000 }] } });
    assert.ok(p.ok, p.error);
    const cr = await coach(A, { op: 'cred', clientId: cid, act: 'issue' }); assert.ok(cr.ok, cr.error);
    const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin }); assert.ok(lg.ok, lg.error); S[cid] = lg.session;
  }
  await coach(A, { op: 'tpay', ym: PM, act: 'setting', slot: 'step1', from: PM, pay: { base: 0, mode: 'rate', rate: 30000, rules: [], svcRate: 10000, trialRate: 10000 }, why: '시험' });
});
test.after(() => { NOW = null; vm.createContext = cc0; });

test('1. 일지 저장 즉시 차감·회원앱 반영·최초 알림 1번, 중복 저장해도 1번만 차감', async () => {
  setKst(D3, '10:00');
  assert.strictEqual(await left('f1'), 10);
  const r1 = await complete(S1, 'f1', D3, { reqId: 'same-req' });
  assert.ok(r1.ok, r1.error); assert.strictEqual(r1.debit.leftAfter, 9);
  assert.strictEqual(await left('f1'), 9, '회원앱 잔여 즉시 반영');
  const ls = await call({ op: 'tlessons', token: S.f1 });
  assert.ok(ls.lessons.some(x => x.lessonId === r1.id && x.confirm === '확인 대기'), '회원앱 수업일지 즉시');
  // 같은 요청 재전송(네트워크 재시도·두 번 클릭)
  const r2 = await complete(S1, 'f1', D3, { reqId: 'same-req' });
  assert.ok(r2.ok, r2.error); assert.strictEqual(r2.id, r1.id);
  // 다른 요청인데 같은 회원·같은 날짜 → 막음
  const r3 = await complete(S1, 'f1', D3);
  assert.strictEqual(r3.error, 'DUP_DATE');
  assert.strictEqual(await left('f1'), 9, '이중 차감 없음');
  const ib = await inboxIds('f1');
  assert.strictEqual(ib.filter(x => x === 'f1~lesson~' + r1.id).length, 1, '최초 알림 1번');
  assert.strictEqual(ib.filter(x => x.indexOf('lesson~') >= 0).length, 1);
  // 같은 날 수정 저장(내용만) → 차감 그대로, 알림 그대로
  const r4 = await complete(S1, 'f1', D3, { id: r1.id, rec: rec(D3, { ex: '스쿼트 4x8' }) });
  assert.ok(r4.ok, r4.error); assert.strictEqual(await left('f1'), 9);
  assert.strictEqual((await inboxIds('f1')).filter(x => x.indexOf('lesson~') >= 0).length, 1);
});

test('2. 회원 확인: 시각 기록·담당 강사 알림(읽음 서버 1개)·차감/정산 영향 없음·자동 반복 알림 없음', async () => {
  setKst(D2, '11:00');
  const r = await complete(S1, 'f2', D2); assert.ok(r.ok, r.error);
  setKst(D1, '09:00');
  const before = mineRow(await month(A, PM));
  const t0 = await coach(S1, { op: 'tall', full: true });
  assert.strictEqual(t0.me.lsSeen, INTRO, '처음엔 도입 시각(고정)부터');
  assert.ok(!t0.lessonState[r.id].confirmAt);
  // 하루가 지나도 서버가 혼자 다시 알리지 않아요 (정기 알림 시각 전부 돌려 봐도)
  for (const h of [8, 18, 20, 0]) await run('notifyHourly_', [h]);
  assert.strictEqual((await inboxIds('f2')).filter(x => x.indexOf('lesson~') >= 0).length, 1, '자동 반복 알림 없음');
  setKst(D1, '09:30');
  const L = (await call({ op: 'tlessons', token: S.f2 })).lessons.find(x => x.lessonId === r.id);
  const ack = await call({ op: 'tlack', token: S.f2, id: r.id, key: L.key });
  assert.ok(ack.ok, ack.error); assert.strictEqual(ack.confirm, '확인 완료');
  assert.strictEqual(ack.at, new RealDate(kst(D1, '09:30')).toISOString(), '확인 시각 기록');
  const again = await call({ op: 'tlack', token: S.f2, id: r.id, key: L.key });
  assert.ok(again.already, '두 번 눌러도 기록 1개');
  const t1 = await coach(S1, { op: 'tall', full: true });
  assert.strictEqual(t1.lessonState[r.id].confirmAt, ack.at, '담당 강사 화면에 확인 시각');
  const o2 = await coach(S2, { op: 'tall', full: true });
  assert.ok(!o2.lessonState[r.id], '다른 강사에게는 안 보임');
  setKst(D1, '09:40');
  const seen = await coach(S1, { op: 'tlesson', act: 'seen' }); assert.ok(seen.ok, seen.error);
  const t2 = await coach(S1, { op: 'tall', full: true });
  assert.strictEqual(t2.me.lsSeen, seen.lsSeen); assert.ok(t2.lessonState[r.id].confirmAt < t2.me.lsSeen, '읽음 뒤 알림 없음');
  const a2 = await coach(A, { op: 'tall', full: true });
  assert.strictEqual(a2.me.lsSeen, INTRO, '읽음은 강사마다 따로');
  const after = mineRow(await month(A, PM));
  assert.strictEqual(after.total, before.total); assert.strictEqual(after.pay.total, before.pay.total); assert.strictEqual(after.sig, before.sig, '확인해도 정산 그대로');
  assert.strictEqual(await left('f2'), 9, '확인해도 차감 그대로');
  // 강사가 직접 '다시 알림'을 누를 때만 한 번 더 (같은 날 두 번째는 안 보냄)
  const L1 = (await coach(S1, { op: 'tall', full: true })).lessonState;
  const unconf = Object.keys(L1).find(id => L1[id].clientId === 'f1');
  const p1 = await coach(S1, { op: 'tlesson', act: 'publish', ids: [unconf] }); assert.strictEqual(p1.sent, 1);
  const p2 = await coach(S1, { op: 'tlesson', act: 'publish', ids: [unconf] }); assert.strictEqual(p2.sent, 0);
  assert.strictEqual((await inboxIds('f1')).filter(x => x.indexOf('lesson~') >= 0).length, 2);
});

test('3. 수업 문의 → 수업일지에 연결 → 차감 정정 + 수정 이력 보존', async () => {
  setKst(D1, '10:00');
  const all = await coach(S1, { op: 'tall', full: true });
  const id = Object.keys(all.lessonState).find(k => all.lessonState[k].clientId === 'f2');
  const L = (await call({ op: 'tlessons', token: S.f2 })).lessons.find(x => x.lessonId === id);
  const q = await call({ op: 'tlask', token: S.f2, id, key: L.key, cat: '차감', text: '서비스 수업이었어요' });
  assert.ok(q.ok, q.error);
  const t = await coach(S1, { op: 'tall', full: true });
  assert.strictEqual(t.lessonState[id].inquiry, '문의 접수'); assert.ok(t.lessonState[id].debitQ);
  assert.strictEqual(t.lessonState[id].confirm, '확인 완료', '문의는 확인 상태를 바꾸지 않음');
  // 정정: 차감 → 미차감 (담당 강사 권한)
  const fix = await complete(S1, 'f2', D2, { id, why: '회원 문의: 서비스 수업', qid: q.id, rec: rec(D2, { use: '미차감' }) });
  assert.ok(fix.ok, fix.error);
  assert.strictEqual(await left('f2'), 10, '차감 정정 즉시 반영');
  const t2 = await coach(S1, { op: 'tall', full: true }), st = t2.lessonState[id];
  assert.strictEqual(st.edits.length, 1); assert.strictEqual(st.edits[0].why, '회원 문의: 서비스 수업');
  assert.deepStrictEqual(st.edits[0].ch.map(c => [c.label, c.b, c.a]), [['차감', '차감', '미차감']]);
  assert.strictEqual(st.confirm, '재확인 필요', '주요 정보가 바뀌면 회원 재확인');
  const ans = await coach(S1, { op: 'tlesson', act: 'answer', id, qid: q.id, text: '미차감으로 고쳤어요' }); assert.ok(ans.ok, ans.error);
  // 같은 내용 재전송은 이력에 안 쌓여요, 다른 강사는 못 고침
  await complete(S1, 'f2', D2, { id, rec: rec(D2, { use: '미차감' }) });
  assert.strictEqual((await coach(S1, { op: 'tall', full: true })).lessonState[id].edits.length, 1);
  assert.strictEqual((await complete(S2, 'f2', D2, { id, rec: rec(D2) })).error, 'FORBIDDEN');
  const raw = (await coach(A, { op: 'tall', full: true })).all.data.training.find(r => r._id === id);
  assert.strictEqual(raw.editLog[0].qid, q.id, '이력에 문의 연결');
  // 되돌려 두기 (아래 정산 시험용)
  assert.ok((await complete(S1, 'f2', D2, { id, rec: rec(D2) })).ok);
  assert.strictEqual(await left('f2'), 9);
});

test('4. 정산 자동 집계: 수업일 다음 날 0시 · 자정 전후 · 월 전환 · 늦게 쓴 일지 · 중복 없음', async () => {
  // 지난달 말일 23:59 — 오늘 수업은 아직 안 들어가요
  setKst(LAST, '20:00');
  const r = await complete(S1, 'f1', LAST); assert.ok(r.ok, r.error);
  setKst(LAST, '23:59');
  let v = await month(S1, PM), a = mineRow(v);
  assert.strictEqual(v.asOf, D1, '어제까지 집계');
  assert.ok(!a.logs.some(l => l.id === r.id), '당일 수업은 아직 집계 전'); assert.strictEqual(a.pending, 1);
  const n0 = a.total;
  // 다음 달 1일 00:00 — 전월 마지막 날 수업까지 들어가요
  setKst(FIRST, '00:00');
  v = await month(S1, PM); a = mineRow(v);
  assert.strictEqual(v.asOf, '', '지난달은 끝까지');
  assert.ok(a.logs.some(l => l.id === r.id)); assert.strictEqual(a.pending, 0); assert.strictEqual(a.total, n0 + 1);
  assert.strictEqual(a.logs.filter(l => l.id === r.id).length, 1, '중복 정산 없음');
  const v2 = mineRow(await month(A, PM));
  assert.strictEqual(v2.total, a.total); assert.strictEqual(v2.pay.total, a.pay.total, '다시 열어도 같은 값 (볼 때 계산, 누적 없음)');
  assert.strictEqual(a.pay.total, a.total * 30000);
  const cur = await month(S1, CM); assert.strictEqual(cur.asOf, LAST, '이번 달 1일엔 전날(지난달 말일)까지');
  // 강사 확인 → 대표 알림, 두 번 눌러도 1번
  setKst(FIRST, '09:00');
  const k1 = await coach(S1, { op: 'tpay', ym: PM, act: 'ack' }); assert.ok(k1.ok, k1.error);
  assert.ok(mineRow(k1).ack.valid); assert.strictEqual(mineRow(k1).ack.amount, a.pay.total);
  await coach(S1, { op: 'tpay', ym: PM, act: 'ack' });
  const nt = (await coach(A, { op: 'tall', full: true })).notices.filter(n => n.kind === '급여 확인 완료' && n.ym === PM);
  assert.strictEqual(nt.length, 1, '대표에게 확인 완료 1번');
  // 늦게 쓴 일지(이번 달에 지난달 날짜로) → 수업일 기준 지난달에 들어가고, 강사 재확인 필요(횟수)
  setKst(FIRST, '10:00');
  const late = await complete(S1, 'f2', D1); assert.ok(late.ok, late.error);
  a = mineRow(await month(S1, PM));
  assert.ok(a.logs.some(l => l.id === late.id && l.date === D1), '실제 수업일 기준');
  assert.strictEqual(a.ack.valid, false); assert.strictEqual(a.ack.why, '횟수');
  assert.ok(!(await month(A, PM)).ready, '재확인 전엔 마감 불가');
  const k2 = await coach(S1, { op: 'tpay', ym: PM, act: 'ack' }); assert.ok(mineRow(k2).ack.valid);
  // 대표가 보너스를 넣으면 금액이 바뀌어 재확인 필요(금액)
  const adj = await coach(A, { op: 'tpay', ym: PM, act: 'adj', slot: 'step1', gen: 1, bonus: [{ amount: 50000, why: '시험 보너스' }], deduct: [] });
  assert.ok(adj.ok, adj.error);
  a = mineRow(await month(S1, PM)); assert.strictEqual(a.ack.valid, false); assert.strictEqual(a.ack.why, '금액');
  const k3 = await coach(S1, { op: 'tpay', ym: PM, act: 'ack' }); assert.ok(mineRow(k3).ack.valid);
  const nt2 = (await coach(A, { op: 'tall', full: true })).notices.filter(n => n.kind === '급여 확인 완료' && n.ym === PM);
  assert.strictEqual(nt2.length, 3, '재확인마다 대표에게 전달'); assert.ok(/재확인/.test(nt2[2].detail));
  // 회원 확인 여부와 상관없이 집계 (f1 지난 수업은 미확인)
  assert.ok(a.logs.some(l => l.clientId === 'f1' && l.date === D3));
});

test('5. 수강권 연결 오류는 확인필요로 표시 (차감 수업인데 쓸 수강권 없음)', async () => {
  setKst(FIRST, '11:00');
  const cl = { col: 'clients', op: 'put', id: 'f3', data: { name: '흐름 f3', owner: 'step1', type: '웰니스러버', createdAt: D3 } };
  assert.ok((await coach(A, { op: 'batch', ops: [cl] })).ok);
  const r = await complete(S1, 'f3', D1); assert.ok(r.ok, r.error);
  assert.strictEqual(r.debit.passId, '');
  const a = mineRow(await month(A, PM)), l = a.logs.find(x => x.id === r.id);
  assert.ok(l.review && l.review.some(y => /수강권 연결 오류/.test(y.t)), JSON.stringify(l.review));
  assert.ok(a.pay.review.need >= 1);
});

test('6. 미작성 수업: 오늘 예약은 내일 0시부터 미작성으로', async () => {
  setKst(FIRST, '12:00');
  const add = await coach(S1, { op: 'tsched', act: 'add', clientId: 'f1', date: FIRST, time: '13:00', len: 50 });
  assert.ok(add.ok, JSON.stringify(add));
  let a = mineRow(await month(A, CM)); assert.ok(!a || !a.missing.length, '오늘 예약은 아직 미작성 아님');
  setKst(dAdd(FIRST, 1), '00:00');
  a = mineRow(await month(A, CM)); assert.strictEqual(a.missing.length, 1, '다음 날 0시부터 미작성 표시');
});

test('7. 대체 수업: 알림·문의는 담당 강사에게, 실제 진행 강사 표시 · 같은 회원 같은 날 두 번째 수업은 막힘(스케줄과 같은 규칙)', async () => {
  setKst(FIRST, '14:00');
  const r = await complete(S1, 'f2', FIRST); assert.ok(r.ok, r.error);
  const tp = await coach(A, { op: 'tpay', ym: CM, act: 'teacher', id: r.id, slot: 'staff2', why: '대체 수업' }); assert.ok(tp.ok, tp.error);   // 대표가 실제 진행 강사 지정
  const st = (await coach(S1, { op: 'tall', full: true })).lessonState[r.id];
  assert.ok(st, '담당 강사에게 보임');
  assert.ok(!(await coach(S2, { op: 'tall', full: true })).lessonState[r.id], '진행 강사는 담당 회원이 아니라 안 보임 (강사 권한 그대로)');
  const raw = (await coach(A, { op: 'tall', full: true })).all.data.training.find(x => x._id === r.id);
  assert.strictEqual(raw.teacher, 'staff2', '실제 진행 강사'); assert.strictEqual(st.sub, true); assert.ok(st.teach, '진행 강사 이름');
  const again = await complete(S1, 'f2', FIRST); assert.strictEqual(again.error, 'DUP_DATE');
});
