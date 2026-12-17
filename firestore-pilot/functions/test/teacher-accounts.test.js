'use strict';
// [12-18 진우님] 강사 계정·강사 설정: 이름 통일 · 스탭 → 강사 N · ＋ 강사 추가 · 임시 비밀번호(첫 로그인 변경 안내) · 본인 비밀번호 변경 · 대표 초기화 · 중지/다시 사용
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter, normDefs } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-teachers' }, 'teachers'));
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] teachers', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
let P = mk();
const call = async (o, p = P) => { const r = await p.handle(JSON.stringify(Object.assign({ center: 'tcgym' }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o, p) => call(Object.assign({ as: 'coach', pass }, o), p);
const ADMIN = 'admin-pass', STEP1 = 'step1-pass', STAFF2 = 'staff2-pass', TRIAL = 'trial-pass';
const snapshot = async () => { const out = {}; for (const c of ['g_clients', 'g_passes']) { const q = await db.collection('centers/tcgym/' + c).get(); out[c] = q.docs.map(d => d.id + '=' + d.data().j).sort(); } return out; };

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, 'tcgym', { name: '시험짐', legacy: true, slots: {
    admin: { name: '내 회원', pass: ADMIN }, staff1: { name: '체험PT', pass: TRIAL }, step1: { name: '스탭1', pass: STEP1 }, staff2: { name: '스탭2', pass: STAFF2 },
    step3: { name: '스탭3', pass: '' }, step4: { name: '스탭4', pass: '' }, step5: { name: '스탭5', pass: '' }, staff3: { name: '예비', on: false } } });
  await db.doc('centers/tcgym/meta/props').set({ p: { SECRET: 'sec-' + crypto.randomBytes(8).toString('hex') }, mv: {} });
  const s = await call({ op: 'pilotSeed', pass: ADMIN });
  assert.strictEqual(s.ok, true, JSON.stringify(s));
});

test('자리 이름: 스탭 N → 강사 N, 대표 = 대표 (번호 없는 자리는 그대로)', () => {
  const d = normDefs({ admin: { name: '내 회원' }, step1: { name: '스탭1' }, step3: { name: '스탭 3' }, staff1: { name: '체험PT' }, k7: { name: 'x', no: 7 } });
  assert.deepStrictEqual(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.name])), { admin: '대표', step1: '강사 1', step3: '강사 3', staff1: '체험PT', k7: '강사 7' });
  assert.strictEqual(d.step1.old, '스탭1');
});

let before = null;
test('강사가 정한 이름이 모든 화면에 같게: 로그인 이름·담당 탭·TEAM 목록·회원앱 담당 코치', async () => {
  before = await snapshot();
  assert.ok((await coach(STAFF2, { op: 'talias', alias: '지수' })).ok);
  const me = await coach(STAFF2, { op: 'tall', full: true });
  assert.strictEqual(me.all.me.name, '지수', 'PC 상단·검사자 기본값');
  assert.deepStrictEqual(me.all.slots.map(x => [x.code, x.name, x.def, x.old]), [['staff2', '지수', '강사 2', '스탭2']]);
  assert.strictEqual(me.me.alias, '지수');
  const ad = await coach(ADMIN, { op: 'tall', full: true });
  const s2 = ad.all.slots.find(x => x.code === 'staff2');
  assert.strictEqual(s2.name, '지수', '대표 화면 담당 탭');
  assert.strictEqual(ad.all.slots.find(x => x.code === 'admin').name, '대표');
  assert.strictEqual(ad.all.slots.find(x => x.code === 'staff1').name, '체험PT', '번호 없는 예전 자리는 그 이름');
  const st = ad.staff.find(x => x.code === 'staff2');
  assert.deepStrictEqual([st.alias, st.defName], ['지수', '강사 2']);
  // 회원앱: staff2 담당 회원의 수업일지 담당 코치
  const cid = ad.all.data.clients.find(c => c.owner === 'staff2')._id;
  const cr = await coach(ADMIN, { op: 'cred', clientId: cid, act: 'reset' });
  assert.ok(cr.ok, JSON.stringify(cr));
  const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin });
  assert.ok(lg.ok, JSON.stringify(lg) + cid);
  const ls = await call({ op: 'tlessons', token: lg.session });
  assert.ok(ls.ok && ls.lessons.length, JSON.stringify(ls).slice(0, 200));
  assert.ok(ls.lessons.every(l => l.coach === '지수'), '회원앱 담당 코치 = 지수');
  // 대표 본인 이름
  assert.ok((await coach(ADMIN, { op: 'talias', alias: '배진우' })).ok);
  const ad2 = await coach(ADMIN, { op: 'tall', full: true });
  assert.strictEqual(ad2.all.me.name, '배진우');
});

test('대표 강사 설정: 등록한 강사만 (빈 예비 자리는 숨김), 비밀번호는 보이지 않아요', async () => {
  const l = await coach(ADMIN, { op: 'tslots' });
  assert.ok(l.ok, l.error);
  assert.deepStrictEqual(l.slots.map(x => [x.code, x.label, x.name]), [['admin', '대표', '배진우'], ['step1', '강사 1', '민지'], ['staff2', '강사 2', '지수'], ['staff1', '강사 3', '체험PT']], '빈 번호 없이 강사 1·2·3, 예전 자리 이름은 등록한 이름으로');
  assert.strictEqual(l.hidden, 4);
  assert.ok(!/hash|salt|pass"/.test(JSON.stringify(l).replace(/hasPass/g, '')));
  assert.ok(l.slots.find(x => x.code === 'staff2').members > 0);
  assert.strictEqual((await coach(STAFF2, { op: 'tslots' })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(STAFF2, { op: 'tslotAdd', name: '몰래', newPass: 'sneaky-1' })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(STAFF2, { op: 'tslotPass', code: 'step1', newPass: 'sneaky-1' })).error, 'FORBIDDEN');
});

let K3 = '';
test('＋ 강사 추가: 다음 번호(강사 4)부터 순서대로, 임시 비밀번호 → 첫 로그인 변경 안내', async () => {
  assert.strictEqual((await coach(ADMIN, { op: 'tslotAdd', name: '민지', newPass: 'temp-new-1' })).error, 'DUP_ALIAS');
  assert.strictEqual((await coach(ADMIN, { op: 'tslotAdd', name: '서연', newPass: STEP1 })).error, 'PASS_TAKEN');
  assert.strictEqual((await coach(ADMIN, { op: 'tslotAdd', name: '서연', newPass: '123' })).error, 'PASS_LEN');
  const r = await coach(ADMIN, { op: 'tslotAdd', name: '서연', newPass: 'temp-new-1' });
  assert.ok(r.ok, JSON.stringify(r)); assert.strictEqual(r.label, '강사 4'); assert.ok(!r.warn, r.warn);
  K3 = r.code;
  const r4 = await coach(ADMIN, { op: 'tslotAdd', name: '하준', newPass: 'temp-new-2' });
  assert.strictEqual(r4.label, '강사 5');
  const t = await coach('temp-new-1', { op: 'tall', full: true });
  assert.ok(t.ok, t.error);
  assert.strictEqual(t.me.slot, K3); assert.strictEqual(t.all.me.name, '서연'); assert.strictEqual(t.mustChangePass, true);
  const l = await coach(ADMIN, { op: 'tslots' });
  assert.deepStrictEqual(l.slots.filter(x => /강사 [45]/.test(x.label)).map(x => [x.label, x.name, x.temp, x.on]), [['강사 4', '서연', true, true], ['강사 5', '하준', true, true]]);
  const ad = await coach(ADMIN, { op: 'tall', full: true });
  assert.ok(ad.all.slots.some(x => x.code === K3 && x.name === '서연'), '담당 지정 목록에도 바로');
  assert.ok(ad.staff.find(x => x.code === K3).color, '색 자동 배정');
});

test('본인 비밀번호 변경: 현재 비밀번호 확인 · 길이 · 다른 강사와 겹침 · 변경 뒤 예전 비밀번호 무효 (다른 서버도)', async () => {
  const other = mk();
  assert.ok((await coach('temp-new-1', { op: 'tall' }, other)).ok);   // 다른 서버가 예전 비밀번호를 기억한 상태
  assert.strictEqual((await coach('temp-new-1', { op: 'tmypass', cur: 'wrong-1', newPass: 'seoyeon-2026' })).error, 'BAD_CUR');
  assert.strictEqual((await coach('temp-new-1', { op: 'tmypass', cur: 'temp-new-1', newPass: '12345' })).error, 'PASS_LEN');
  assert.strictEqual((await coach('temp-new-1', { op: 'tmypass', cur: 'temp-new-1', newPass: 'temp-new-1' })).error, 'SAME_PASS');
  assert.strictEqual((await coach('temp-new-1', { op: 'tmypass', cur: 'temp-new-1', newPass: STAFF2 })).error, 'PASS_TAKEN');
  assert.ok((await coach('temp-new-1', { op: 'tmypass', cur: 'temp-new-1', newPass: 'seoyeon-2026' })).ok);
  assert.strictEqual((await coach('temp-new-1', { op: 'tall' })).error, 'BAD_PASS');
  const n = await coach('seoyeon-2026', { op: 'tall', full: true });
  assert.ok(n.ok); assert.ok(!n.mustChangePass, '바꾼 뒤에는 안내 없음');
  await new Promise(ok => setTimeout(ok, 31000));   // 다른 서버는 센터 설정을 30초 기억해요
  assert.strictEqual((await coach('temp-new-1', { op: 'tall' }, other)).error, 'BAD_PASS', '다른 서버에서도 예전 비밀번호 무효');
  // 대표도 본인 비밀번호 변경 (8자 이상)
  assert.strictEqual((await coach(ADMIN, { op: 'tmypass', cur: ADMIN, newPass: 'short1' })).error, 'PASS_LEN');
  assert.ok((await coach(ADMIN, { op: 'tmypass', cur: ADMIN, newPass: 'admin-pass-2' })).ok);
  assert.ok((await coach('admin-pass-2', { op: 'tall' })).ok);
});

test('비밀번호 분실: 대표가 임시 비밀번호로 초기화 (기존 비밀번호는 모름·조회 불가) → 다시 변경 안내', async () => {
  assert.strictEqual((await coach('admin-pass-2', { op: 'tslotPass', code: 'admin', newPass: 'xxxxxxxx1' })).error, 'BAD_SLOT', '대표 계정은 따로');
  assert.ok((await coach('admin-pass-2', { op: 'tslotPass', code: K3, newPass: 'reset-temp-3' })).ok);
  assert.strictEqual((await coach('seoyeon-2026', { op: 'tall' })).error, 'BAD_PASS');
  const t = await coach('reset-temp-3', { op: 'tall', full: true });
  assert.strictEqual(t.mustChangePass, true);
  assert.strictEqual(t.all.me.name, '서연', '이름·기록은 그대로');
  // 예전 비활성 자리(강사 1, 비밀번호 있음)·숨은 빈 자리(→ 다음 번호 강사 6)도 대표가 열 수 있어요
  const r = await coach('admin-pass-2', { op: 'tslotPass', code: 'step5', newPass: 'open-step-5', name: '도윤' });
  assert.ok(r.ok, JSON.stringify(r));
  const l = await coach('admin-pass-2', { op: 'tslots' });
  assert.ok(l.slots.some(x => x.code === 'step5' && x.label === '강사 6' && x.name === '도윤'));
});

test('중지 → 로그인 차단, 이름은 지난 기록에 그대로 · 다시 사용 = 같은 강사(근무 차수 유지)', async () => {
  const g0 = (await coach('admin-pass-2', { op: 'tall' })).staff.find(x => x.code === 'staff2').gen;
  assert.ok((await coach('admin-pass-2', { op: 'tstop', code: 'staff2' })).ok);
  assert.strictEqual((await coach(STAFF2, { op: 'tall' })).error, 'BAD_PASS');
  const ad = await coach('admin-pass-2', { op: 'tall', full: true });
  const s = ad.staff.find(x => x.code === 'staff2');
  assert.deepStrictEqual([s.alias, s.stopped], ['지수', true]);
  assert.strictEqual(ad.all.slots.find(x => x.code === 'staff2').name, '지수');
  const l = await coach('admin-pass-2', { op: 'tslots' });
  assert.strictEqual(l.slots.find(x => x.code === 'staff2').stopped, true);
  assert.ok((await coach('admin-pass-2', { op: 'tresume', code: 'staff2' })).ok);
  const me = await coach(STAFF2, { op: 'tall' });
  assert.ok(me.ok, me.error); assert.strictEqual(me.me.gen, g0, '같은 강사 → 근무 차수 그대로');
  assert.strictEqual(me.me.alias, '지수');
});

test('기존 데이터 보호: 회원 담당·수강권은 이름 변경·강사 추가·비밀번호 변경 뒤에도 그대로', async () => {
  assert.deepStrictEqual(await snapshot(), before);
});

test('검수 전용 서버(apirc): 요청에 다른 센터를 적어도 검수 센터만 · 플랫폼 관리 요청 거절', async () => {
  const r = await P.handle(JSON.stringify({ center: 'bodyoff', as: 'coach', pass: 'admin-pass-2', op: 'tall' }), { forceCenter: 'tcgym' });
  const o = typeof r.result === 'string' ? JSON.parse(r.result) : r.result;
  assert.ok(o.ok, o.error);
  const n = await P.handle(JSON.stringify({ as: 'coach', pass: 'admin-pass-2', op: 'tall' }), { forceCenter: 'nocenter' });
  assert.strictEqual(n.result.error, 'NO_CENTER');
  const pl = await P.handle(JSON.stringify({ op: 'platform', act: 'centers', pass: 'x' }), { forceCenter: 'tcgym' });
  assert.strictEqual(pl.result.error, 'BAD_OP');
});

test('운영과 같은 경우: 강사 1 자리가 비어 있고 사람 이름으로 된 자리 → 강사 1 · 강사 2 순서, 이름 그대로', async () => {
  await createCenter(db, 'likeprod', { name: '시험짐2', legacy: true, slots: {
    admin: { name: '내 회원', pass: 'lp-admin' }, step1: { name: '스탭1', pass: '' }, staff2: { name: '스탭2', pass: 'lp-staff2' }, step3: { name: '스탭3', pass: '' }, ychoi: { name: '최영기', pass: 'lp-choi1' } } });
  await db.doc('centers/likeprod/meta/props').set({ p: { SECRET: 'x-' + Date.now() }, mv: {} });
  const c2 = o => P.handle(JSON.stringify(Object.assign({ center: 'likeprod', as: 'coach' }, o))).then(r => typeof r.result === 'string' ? JSON.parse(r.result) : r.result);
  assert.ok((await c2({ pass: 'lp-staff2', op: 'talias', alias: '여은택' })).ok);
  const l = await c2({ pass: 'lp-admin', op: 'tslots' });
  assert.deepStrictEqual(l.slots.map(x => [x.code, x.label, x.name]), [['admin', '대표', '대표'], ['staff2', '강사 1', '여은택'], ['ychoi', '강사 2', '최영기']]);
  const a = await c2({ pass: 'lp-admin', op: 'tall', full: true });
  assert.deepStrictEqual(a.all.slots.filter(x => x.code !== 'admin').map(x => [x.code, x.name, x.def]), [['staff2', '여은택', '강사 1'], ['ychoi', '최영기', '강사 2']], '다른 화면도 같은 번호·이름');
  assert.strictEqual(a.all.slots.find(x => x.code === 'staff2').old, '스탭2', '예전 검사자 기록 연결');
  assert.strictEqual((await c2({ pass: 'lp-admin', op: 'tslotAdd', name: '새강사', newPass: 'lp-new-1' })).label, '강사 3');
  const l2 = await c2({ pass: 'lp-admin', op: 'tslots' });
  assert.deepStrictEqual(l2.slots.map(x => x.label), ['대표', '강사 1', '강사 2', '강사 3'], '두 번째 열어도 그대로');
});
