'use strict';
// 회원앱 이용 권한 (수강권 상태 연동): 수강 중·예정·수강권 없음·상담·홀딩·유예·유예 종료·환불·재등록·대표 정지·허용·연장·센터 유예기간 + 알림 연동
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const { makeKeys } = require('../../tools/migrate/vapid');

const db = getFirestore(initializeApp({ projectId: 'demo-access' }, 'access'));
let sent = [];
const sender = reqs => { reqs.forEach(r => sent.push(r)); return reqs.map(() => ({ code: 201 })); };
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] access', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')], pushSender: sender });
const P = mk();
const CID = 'acgym', A = 'admin-pass-1', S1 = 'step1-pass-1';
const call = async (o, p = P) => { const r = await p.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const run = async (fn, args) => { const c = await P.center(CID); const r = await c.eng.handle(null, 'RUN', { fn, args }); return r.result; };
const pass = (cid, id, o) => run('applyOps_', ['passes', [{ op: 'put', id, data: Object.assign({ clientId: cid, regular: 10, service: 0, cost: 500000, paid: D(-30), start: D(-30), end: D(30), startMode: 'date', from: D(-30), used0: { regular: 0, service: 0 }, coach: 'admin', gen: 1, by: 'admin', createdAt: new Date().toISOString(), log: [{ act: 'add', by: 'admin', at: new Date().toISOString() }] }, o) }]]);
const app = async cid => coach(A, { op: 'tapp', clientId: cid });
const L = {};   // 회원 → { memberNo, pin, session, ep }
async function login(cid, sub) {
  const cr = await coach(A, { op: 'cred', clientId: cid, act: 'issue' });
  L[cid] = { memberNo: cr.memberNo, pin: cr.pin };
  const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin }); assert.ok(lg.ok, cid + ' ' + lg.error); L[cid].session = lg.session;
  if (sub) { L[cid].ep = 'https://fcm.googleapis.com/fcm/send/' + cid + '-' + crypto.randomBytes(3).toString('hex'); assert.ok((await call({ op: 'psub', token: lg.session, endpoint: L[cid].ep })).ok); }
}
const relogin = async cid => call({ op: 'login', memberNo: L[cid].memberNo, pw: L[cid].pin });
const view = cid => call({ op: 'view', token: L[cid].session });
const M = ['m_nopass', 'm_active', 'm_soon', 'm_hold', 'm_grace', 'm_old', 'm_used', 'm_refund', 'm_multi', 'm_wait', 'm_manual', 'm_lead', 'm_task'];

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '권한짐', push: { on: true, subject: 'mailto:owner@bodyoff.test' }, slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: Object.assign({ SECRET: 'sec-' + crypto.randomBytes(8).toString('hex') }, makeKeys()), mv: {} });
  assert.strictEqual((await call({ op: 'pilotSeed', pass: A })).ok, true);
  await coach(A, { op: 'batch', ops: M.map(id => ({ col: 'clients', op: 'put', id, data: { name: '권한 ' + id, owner: id === 'm_task' ? 'step1' : 'admin', type: '웰니스러버', createdAt: T } })).concat(
    M.map(id => ({ col: 'tasks', op: 'put', id: 'tk-' + id, data: { clientId: id, name: '과제 ' + id, start: '2020-01-01', days: [0, 1, 2, 3, 4, 5, 6], order: 0 } }))) });
  for (const id of M) await login(id, true);   // 상담 회원(m_lead)은 지금 로그인 가능한 상태에서 발급 (이후 정책 적용)
  await coach(A, { op: 'batch', ops: [{ col: 'clients', op: 'patch', id: 'm_lead', data: { heldAsLead: 'LTm_lead' } }] });
  await pass('m_active', 'P_act');
  await pass('m_soon', 'P_soon', { start: D(5), from: D(5), end: D(60), paid: T });
  await pass('m_hold', 'P_hold', { hold: [D(-1), D(5)] });
  await pass('m_grace', 'P_gr', { start: D(-60), from: D(-60), paid: D(-60), end: D(-3) });
  await pass('m_old', 'P_old', { start: D(-60), from: D(-60), paid: D(-60), end: D(-8) });
  await pass('m_used', 'P_used', { regular: 1 });
  await run('applyOps_', ['training', [{ op: 'put', id: 'tr-used', data: { clientId: 'm_used', date: D(-2), kind: '정규 PT', use: '차감', salary: '인정', ex: '스쿼트', by: 'admin' } }]]);
  await pass('m_refund', 'P_ref', { stop: { date: D(-1), status: '완료', actual: 100000, amount: 100000, reason: '이사' } });
  await pass('m_multi', 'P_m1', { stop: { date: D(-1), status: '완료', actual: 100000, amount: 100000, reason: '하나만 환불' } });
  await pass('m_multi', 'P_m2');
  await pass('m_wait', 'P_wait', { stop: { date: D(-1), status: '대기', amount: 100000, reason: '환불 요청' } });
  await pass('m_manual', 'P_man');
});

test('상태 판단: 수강 중·예정·수강권 없음·홀딩·유예·유예 종료·소진·환불·복수 수강권·환불 요청 중·상담', async () => {
  const st = {}; for (const id of M) st[id] = (await app(id)).st;
  assert.deepStrictEqual(st, { m_nopass: 'nopass', m_active: 'active', m_soon: 'upcoming', m_hold: 'hold', m_grace: 'grace', m_old: 'expired', m_used: 'grace', m_refund: 'refunded', m_multi: 'active', m_wait: 'grace', m_manual: 'active', m_lead: 'lead', m_task: 'nopass' });
  const g = await app('m_grace'); assert.strictEqual(g.end, D(-3)); assert.strictEqual(g.graceEnd, D(4), '종료 다음 날부터 7일');
  assert.strictEqual((await app('m_used')).end, D(-2), '소진 = 마지막 차감 수업일');
  assert.strictEqual((await app('m_wait')).refundWait, true);
  const a = await app('m_active'); assert.ok(a.memberNo && a.pushDevices === 1 && a.notify === true);
});

test('회원앱: 유예 중엔 조회·수업 확인만, 새 입력은 막고 안내 · 정지는 로그인·기존 세션 모두 차단', async () => {
  const v = await view('m_grace'); assert.ok(v.ok && v.app.limited && v.app.graceEnd === D(4), JSON.stringify(v.app));
  assert.strictEqual((await call({ op: 'daily', token: L.m_grace.session, date: T, sleep: 5, fatigue: 5, stress: 5 })).error, 'APP_GRACE');
  assert.strictEqual((await call({ op: 'cond', token: L.m_grace.session, date: T, sleep: 5, fatigue: 5, stress: 5 })).error, 'APP_GRACE');
  assert.ok((await call({ op: 'tlessons', token: L.m_grace.session })).ok, '수업일지 조회 가능');
  assert.ok((await call({ op: 'tinbox', token: L.m_grace.session })).ok);
  for (const id of ['m_old', 'm_refund', 'm_lead']) {
    assert.strictEqual((await view(id)).error, 'APP_STOPPED', id + ' 기존 세션');
    assert.strictEqual((await relogin(id)).error, 'APP_STOPPED', id + ' 로그인');
    assert.ok((await call({ op: 'pmsg', ep: L[id].ep })).none, id + ' 알림 문구 없음');
  }
  assert.ok((await view('m_multi')).ok && (await view('m_wait')).ok && (await view('m_hold')).ok && (await view('m_soon')).ok && (await view('m_nopass')).ok);
});

test('정기 알림: 정상=전부, 홀딩=과제만, 유예·정지·상담=없음, 회원별 끄기', async () => {
  // 상담 회원: 회원앱 이용 안 함 (승인 없음 · 회원번호 발급 안 함 · 알림 없음, 12-17 진우님)
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'm_lead', allow: true })).error, 'LEAD_NO_APP');
  assert.strictEqual((await coach(A, { op: 'cred', act: 'reset', clientId: 'm_lead' })).error, 'LEAD_NO_APP');
  assert.strictEqual((await app('m_lead')).blocked, true);
  assert.ok((await coach(A, { op: 'tapp', act: 'list' })).list.every(x => x.clientId !== 'm_lead'), '현황 목록에서 상담 회원 제외');
  assert.strictEqual((await coach(S1, { op: 'tapp', act: 'set', clientId: 'm_task', notify: false })).notify, false, '담당 강사가 정기 알림 끔');
  const kinds = async () => { const o = {}; for (const id of M) { const r = await call({ op: 'tinbox', token: L[id].session }); o[id] = r.ok ? r.items.map(x => x.kind).filter(k => ['task', 'cond'].includes(k)).sort().join(',') : r.error; } return o; };
  await mk().notifyHourly(8); await mk().notifyHourly(20);
  const k = await kinds();
  assert.deepStrictEqual(k, { m_nopass: 'cond,task', m_active: 'cond,task', m_soon: 'cond,task', m_hold: 'task', m_grace: '', m_old: 'APP_STOPPED', m_used: '', m_refund: 'APP_STOPPED', m_multi: 'cond,task', m_wait: '', m_manual: 'cond,task', m_lead: 'APP_STOPPED', m_task: '' });
});

test('대표 정지: 즉시 차단 · 재등록해도 유지 · 해제하면 복구 · 강사는 정지/해제 못 함 · 이력', async () => {
  assert.strictEqual((await coach(S1, { op: 'tapp', act: 'set', clientId: 'm_task', stop: { on: true, why: 'x' } })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'm_manual', stop: { on: true } })).error, 'BAD_REQ', '사유 필수');
  const s = await coach(A, { op: 'tapp', act: 'set', clientId: 'm_manual', stop: { on: true, why: '회비 미납' } });
  assert.strictEqual(s.st, 'manual'); assert.strictEqual(s.stop.why, '회비 미납');
  assert.strictEqual((await view('m_manual')).error, 'APP_STOPPED');
  const d = { type: 'new', regular: 10, service: 0, cost: 500000, payments: [{ method: '카드', amount: 500000 }], paid: T, start: T, end: D(60), startMode: 'date' };
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'm_manual', data: d, reqId: 'man-re' })).ok);
  assert.strictEqual((await app('m_manual')).st, 'manual', '재등록해도 대표 정지 유지');
  const r = await coach(A, { op: 'tapp', act: 'set', clientId: 'm_manual', stop: { on: false } });
  assert.strictEqual(r.st, 'active'); assert.ok((await view('m_manual')).ok, '같은 로그인으로 다시 열려요');
  assert.ok(r.log.length >= 2 && r.log[0].by === 'admin' && /해제/.test(r.log[0].why) && r.log[1].to === 'manual');
});

test('재등록: 유예 종료(정지) 회원 → 즉시 재활성화 · 같은 회원번호 · 수강권 알림 · 이력(자동)', async () => {
  const d = { type: 'new', regular: 8, service: 0, cost: 400000, payments: [{ method: '카드', amount: 400000 }], paid: T, start: T, end: D(60), startMode: 'date' };
  sent = [];
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'm_old', data: d, reqId: 'old-re' })).ok);
  const a = await app('m_old');
  assert.strictEqual(a.st, 'active'); assert.strictEqual(a.memberNo, L.m_old.memberNo);
  assert.ok(a.log.some(x => x.from === 'expired' && x.to === 'active' && x.by === 'auto'), JSON.stringify(a.log));
  assert.ok((await view('m_old')).ok, '기존 로그인 그대로');
  const ib = (await call({ op: 'tinbox', token: L.m_old.session })).items;
  assert.ok(ib.some(x => x.kind === 'pass' && /재등록/.test(x.title)));
  assert.ok(sent.some(r => r.url === L.m_old.ep));
  // 환불 완료(정지) 회원도 재등록하면 복구
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'm_refund', data: d, reqId: 'ref-re' })).ok);
  assert.strictEqual((await app('m_refund')).st, 'active');
});

test('환불 완료 처리 → 즉시 정지 (다른 유효 수강권 없을 때) · 이관 수강권은 알림 없음', async () => {
  // m_wait: 환불 요청 중(유예) → 대표 환불 완료 → 정지
  const r = await coach(A, { op: 'tpass', act: 'refund', clientId: 'm_wait', id: 'P_wait', actual: 100000, date: T, method: '계좌이체' });
  assert.ok(r.ok, r.error);
  const a = await app('m_wait'); assert.strictEqual(a.st, 'refunded');
  assert.ok(a.log.some(x => x.to === 'refunded'));
  assert.strictEqual((await view('m_wait')).error, 'APP_STOPPED');
  // 이관 등록(기존 수강권 이관)은 회원에게 알리지 않아요
  const before = (await call({ op: 'tinbox', token: L.m_nopass.session })).items.filter(x => x.kind === 'pass').length;
  const mg = { type: 'migrate', regular: 10, service: 0, cost: 500000, payments: [{ method: '카드', amount: 500000 }], paid: D(-20), start: D(-20), end: D(40), from: T, leftRegular: 6, leftService: 0 };
  const m = await coach(A, { op: 'tpass', act: 'add', clientId: 'm_nopass', data: mg, reqId: 'mig1' });
  assert.ok(m.ok, m.error);
  assert.strictEqual((await call({ op: 'tinbox', token: L.m_nopass.session })).items.filter(x => x.kind === 'pass').length, before);
  assert.strictEqual((await app('m_nopass')).st, 'active');
});

test('유예기간: 대표 연장 · 센터 기본값(0/3/7/14/30) · 수강권 없이 허용 · 0시 자동 기록', async () => {
  // m_grace: 종료 D(-3). 센터 3일 → 종료 + 3일 = D(0) 까지 → 아직 유예. 0일 → 정지
  assert.strictEqual((await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 5 } })).error, 'BAD_VALUE');
  await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 3 } }); assert.strictEqual((await app('m_grace')).st, 'grace');
  await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 0 } }); assert.strictEqual((await app('m_grace')).st, 'expired');
  // 대표가 회원별 연장
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'm_grace', graceUntil: D(-1) })).error, 'BAD_DATE');
  const e = await coach(A, { op: 'tapp', act: 'set', clientId: 'm_grace', graceUntil: D(10) });
  assert.strictEqual(e.st, 'grace'); assert.strictEqual(e.graceEnd, D(10));
  // 수강권 없이 이용 허용
  await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 7 } });
  const al = await coach(A, { op: 'tapp', act: 'set', clientId: 'm_used', allow: true });
  assert.strictEqual(al.st, 'allowed'); assert.ok((await call({ op: 'daily', token: L.m_used.session, date: T, sleep: 5, fatigue: 5, stress: 5 })).error !== 'APP_GRACE');
  // 0시 정리: 상태가 바뀐 회원만 기록
  await coach(A, { op: 'tapp', act: 'set', clientId: 'm_grace', graceUntil: '' });
  assert.strictEqual((await app('m_grace')).st, 'grace');
  await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 0 } });   // 센터 설정만 바뀜 → 0시 정리에서 자동 기록
  const r = await mk().notifyHourly(0);
  assert.ok(r.includes(CID));
  const lg = (await app('m_grace')).log; assert.strictEqual(lg[0].to, 'expired'); assert.strictEqual(lg[0].by, 'auto');
  await coach(A, { op: 'tnotify', act: 'set', cfg: { grace: 7 } });
});

test('PC 현황: 대표는 전체, 강사는 담당 회원만 · 수업·매출 계산은 그대로', async () => {
  const all = await coach(A, { op: 'tapp', act: 'list' });
  assert.ok(all.ok && all.grace === 7 && all.list.length > M.length);
  const st = await coach(S1, { op: 'tapp', act: 'list' });
  assert.ok(st.list.every(x => x.clientId !== 'm_active') && st.list.some(x => x.clientId === 'm_task'));
  assert.strictEqual((await coach(S1, { op: 'tapp', clientId: 'm_active' })).error, 'FORBIDDEN');
  const sales = await coach(A, { op: 'tsales', month: T.slice(0, 7) });
  assert.ok(sales.ok, sales.error);
});

test('유예 중 즉시 알림은 수업일지·답장만 · 상담 회원 정식 전환 → 같은 기록으로 회원번호·이용', async () => {
  const add = (cid, kind) => run('inboxAdd_', [cid, kind, kind + '~t-' + crypto.randomBytes(3).toString('hex'), '시험', '시험', { v: 'home' }]);
  const g = 'm_used';   // 유예 회원 (허용은 풀어 둠)
  await coach(A, { op: 'tapp', act: 'set', clientId: g, allow: false });
  assert.strictEqual((await app(g)).st, 'grace');
  const res = {}; for (const k of ['lesson', 'reply', 'booking', 'pass', 'report', 'task']) res[k] = !!(await add(g, k));
  assert.deepStrictEqual(res, { lesson: true, reply: true, booking: false, pass: false, report: false, task: false });
  assert.strictEqual(!!(await add("m_lead", "lesson")), false, '상담 회원은 알림 없음');
  // 정식 전환
  await coach(A, { op: 'batch', ops: [{ col: 'clients', op: 'patch', id: 'm_lead', data: { heldAsLead: '' } }] });
  assert.strictEqual((await app('m_lead')).st, 'nopass');
  const cr = await coach(A, { op: 'cred', act: 'reset', clientId: 'm_lead' });
  assert.ok(cr.ok && cr.memberNo === L.m_lead.memberNo, '같은 회원번호');
  assert.ok((await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin })).ok);
});

test('유예 종료일 직접 변경(앞당김·늦춤)·자동 정지 회원 재설정·환불/대표 정지는 따로·재등록 뒤 기본 유예·이력 (12-21)', async () => {
  const N = ['g_mid', 'g_exp', 'g_ref', 'g_man'];
  await coach(A, { op: 'batch', ops: N.map(id => ({ col: 'clients', op: 'put', id, data: { name: '유예 ' + id, owner: 'admin', type: '웰니스러버', createdAt: T } })) });
  await pass('g_mid', 'PG_mid', { start: D(-60), from: D(-60), paid: D(-60), end: D(-2) });   // 기본 유예 ~D(5)
  await pass('g_exp', 'PG_exp', { start: D(-60), from: D(-60), paid: D(-60), end: D(-10) });  // 기본 유예 ~D(-3) → 자동 정지
  await pass('g_ref', 'PG_ref', { stop: { date: D(-1), status: '완료', actual: 1, amount: 1, reason: '환불' } });
  await pass('g_man', 'PG_man', { start: D(-60), from: D(-60), paid: D(-60), end: D(-2) });
  await coach(A, { op: 'tapp', act: 'set', clientId: 'g_man', stop: { on: true, why: '대표 정지 시험' } });
  let a = await app('g_mid');
  assert.strictEqual(a.st, 'grace'); assert.strictEqual(a.graceEnd, D(5)); assert.strictEqual(a.graceAuto, D(5)); assert.strictEqual(a.graceEditable, true); assert.strictEqual(a.graceSet, false);
  // 강사는 못 바꿔요
  assert.strictEqual((await coach(S1, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: D(9) })).error, 'FORBIDDEN');
  // 앞당기기 (기본보다 이른 날)
  a = await coach(A, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: D(1), graceWhy: '회원 요청' });
  assert.ok(a.ok, a.error); assert.strictEqual(a.st, 'grace'); assert.strictEqual(a.graceEnd, D(1)); assert.strictEqual(a.graceSet, true);
  assert.ok(a.log[0].why.includes(D(5) + ' → ' + D(1)) && a.log[0].why.includes('회원 요청'), a.log[0].why);
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: D(1) })).error, 'NO_CHANGE');
  // 오늘로 → 오늘까지 유예, 오늘 전 날짜는 거부
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: D(-1) })).error, 'BAD_DATE');
  // 늦추기
  a = await coach(A, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: D(20) }); assert.strictEqual(a.graceEnd, D(20));
  // 기본으로 되돌리기
  a = await coach(A, { op: 'tapp', act: 'set', clientId: 'g_mid', graceUntil: '' }); assert.strictEqual(a.graceEnd, D(5)); assert.strictEqual(a.graceSet, false);
  assert.ok(a.log[0].why.startsWith('유예 종료일 기본으로'));
  // 자동 정지(유예 종료) 회원 → 대표가 유예 재설정 → 바로 유예(조회 가능)
  a = await app('g_exp'); assert.strictEqual(a.st, 'expired'); assert.strictEqual(a.graceEditable, true);
  a = await coach(A, { op: 'tapp', act: 'set', clientId: 'g_exp', graceUntil: D(7), graceWhy: '기록 확인 요청' });
  assert.ok(a.ok, a.error); assert.strictEqual(a.st, 'grace'); assert.strictEqual(a.graceEnd, D(7));
  assert.strictEqual(a.log[0].from, 'expired'); assert.strictEqual(a.log[0].to, 'grace'); assert.ok(a.log[0].why.includes('유예 재설정'));
  // 환불 완료·대표 정지는 유예 지정으로 풀지 않아요
  a = await app('g_ref'); assert.strictEqual(a.st, 'refunded'); assert.strictEqual(a.graceEditable, false);
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'g_ref', graceUntil: D(7) })).error, 'NOT_GRACE');
  assert.strictEqual((await coach(A, { op: 'tapp', act: 'set', clientId: 'g_man', graceUntil: D(7) })).error, 'NOT_GRACE');
  assert.strictEqual((await app('g_man')).st, 'manual');
  a = await coach(A, { op: 'tapp', act: 'set', clientId: 'g_man', stop: { on: false } }); assert.strictEqual(a.st, 'grace', '정지 해제 → 수강권 상태대로');
  // 재등록 → 이용 중, 다시 끝나면 예전 지정(D(7))은 안 쓰고 새 종료일 + 7일
  await pass('g_exp', 'PG_exp2', { start: D(-30), from: D(-30), paid: D(-30), end: D(-1) });
  a = await app('g_exp'); assert.strictEqual(a.st, 'grace'); assert.strictEqual(a.end, D(-1)); assert.strictEqual(a.graceEnd, D(6)); assert.strictEqual(a.graceSet, false);
  // 기존 기록은 그대로 (이력·회원번호)
  assert.ok(a.log.length >= 2);
});
