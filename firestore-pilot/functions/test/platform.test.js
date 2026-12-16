'use strict';
// [멀티센터] 센터 간 차단·권한 4단계·공통 라이브러리·사용량·설정 분리 검사 (에뮬레이터 프로젝트 demo-platform)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter, setPlatformAdmin } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-platform' }, 'platform'));
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] platform', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const P = mk();
const BO = { admin: 'bo-admin-1', staff1: 'bo-staff1-1', step1: 'bo-step1-1', staff2: 'bo-staff2-1', step3: 'bo-step3-1' };
const OG = { admin: 'og-admin-1', step1: 'og-coach-1' };
const call = async (o, p = P, host) => { const r = await p.handle(JSON.stringify(o), { host }); const x = typeof r.result === 'string' ? JSON.parse(r.result) : r.result; return x; };
const coach = (center, pass, o) => call(Object.assign({ as: 'coach', center, pass }, o));
const PLATFORM_PASS = 'platform-admin-pass-1';

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await db.collection('platform').doc('config').set({ serviceName: 'BODY OFF', defaultCenter: 'bodyoff', urls: { team: 'https://team.example/', club: 'https://club.example/' }, hosts: { 'og.example': 'other-gym' }, moved: { 'old.example': { to: 'https://new.example/', note: '주소가 바뀌었어요' } }, v: '1', libV: '1' });
  await db.collection('platform').doc('config').collection('lib_exercises').doc('sq').set({ id: 'sq', j: JSON.stringify({ name: '공통 스쿼트', cat: '하체' }) });
  await setPlatformAdmin(db, PLATFORM_PASS);
  await createCenter(db, 'bodyoff', { name: '바디오프짐', brand: { colors: { primary: '#F5C400' } }, slots: { admin: { name: '대표', pass: BO.admin }, staff1: { name: '체험PT', pass: BO.staff1 }, step1: { name: '스탭 1', pass: BO.step1 }, staff2: { name: '스탭 2', pass: BO.staff2 }, step3: { name: '스탭 3', pass: BO.step3 } } });
  await createCenter(db, 'other-gym', { name: '다른 센터', urls: { club: 'https://og-club.example/' }, slots: { admin: { name: '원장', pass: OG.admin }, step1: { name: '코치 A', pass: OG.step1 } } });
  const s1 = await P.handle(JSON.stringify({ op: 'pilotSeed', center: 'bodyoff', pass: BO.admin }));
  assert.strictEqual(s1.result.ok, true, JSON.stringify(s1.result));
  const s2 = await P.handle(JSON.stringify({ op: 'pilotSeed', center: 'other-gym', pass: OG.admin }));
  assert.strictEqual(s2.result.ok, true);
});

test('센터 생성은 코드 배포 없이 문서로, 같은 ID 는 거절', async () => {
  await assert.rejects(createCenter(db, 'bodyoff', { slots: { admin: { pass: 'xxxxxxxx' } } }), /CENTER_EXISTS/);
  await assert.rejects(createCenter(db, 'Bad ID', { slots: { admin: { pass: 'xxxxxxxx' } } }), /BAD_CENTER_ID/);
  const st = (await db.collection('centers').doc('other-gym').collection('private').doc('auth').get()).data();
  assert.ok(st.slots.admin.hash && !JSON.stringify(st).includes(OG.admin), '비밀번호 원문은 저장하지 않아요');
});

test('센터 간 차단: 비밀번호·데이터·회원 세션', async () => {
  assert.strictEqual((await coach('other-gym', BO.admin, { op: 'tall', full: true })).error, 'BAD_PASS');
  const add = await coach('other-gym', OG.admin, { op: 'batch', ops: [{ col: 'clients', op: 'put', id: 'og-only', data: { name: '다른 센터 회원', owner: 'admin' } }] });
  assert.ok(add.ok, add.error);
  const og = await coach('other-gym', OG.admin, { op: 'tall', full: true });
  const bo = await coach('bodyoff', BO.admin, { op: 'tall', full: true });
  assert.ok(og.all.data.clients.some(c => c._id === 'og-only'));
  assert.ok(!bo.all.data.clients.some(c => c._id === 'og-only'), '다른 센터 회원이 보이면 안 돼요');
  // 바디오프짐 회원 세션을 다른 센터에 보내면 무효
  const cr = await coach('bodyoff', BO.admin, { op: 'cred', clientId: 'p10', act: 'issue' });
  const lg = await call({ op: 'login', center: 'bodyoff', memberNo: cr.memberNo, pw: cr.pin });
  assert.ok(lg.ok, lg.error);
  assert.ok((await call({ op: 'tlessons', center: 'bodyoff', token: lg.session })).ok);
  assert.notStrictEqual((await call({ op: 'tlessons', center: 'other-gym', token: lg.session })).ok, true);
  // 도메인으로 센터 찾기
  assert.strictEqual((await call({ op: 'brand' }, P, 'og.example')).center.id, 'other-gym');
  // 저장된 모든 문서에 centerId
  const recs = await db.collection('centers').doc('other-gym').collection('g_clients').get();
  assert.ok(recs.docs.every(d => d.data().c === 'other-gym'));
  const mem = await db.collection('centers').doc('bodyoff').collection('members').doc('p10').get();
  assert.strictEqual(mem.data().c, 'bodyoff');
});

test('강사 권한: 센터 안에서도 담당 회원만, 대표만 전체', async () => {
  const a = await coach('bodyoff', BO.admin, { op: 'tall', full: true });
  const s = await coach('bodyoff', BO.step1, { op: 'tall', full: true });
  assert.ok(s.all.data.clients.length < a.all.data.clients.length && s.all.data.clients.every(c => c.owner === 'step1'));
  const h = await coach('bodyoff', BO.staff2, { op: 'tmember', clientId: 'p01' });   // p01 담당은 step1
  assert.strictEqual(h.error, 'FORBIDDEN');
});

test('설정 분리: 서비스명·센터명·브랜드·주소는 설정값, 비밀 정보 없음, 옛 주소 안내', async () => {
  const b = await call({ op: 'brand', center: 'other-gym' });
  assert.strictEqual(b.service, 'BODY OFF'); assert.strictEqual(b.center.name, '다른 센터');
  assert.strictEqual(b.urls.club, 'https://og-club.example/'); assert.strictEqual(b.urls.team, 'https://team.example/');
  assert.ok(!/hash|salt|pass/i.test(JSON.stringify(b)));
  assert.strictEqual((await call({ op: 'brand' }, P, 'old.example')).moved.to, 'https://new.example/');
  const og = await coach('other-gym', OG.admin, { op: 'tall', full: true });
  assert.strictEqual(og.all.siteUrl, 'https://og-club.example/', '회원 안내문 주소도 센터 설정을 따라요');
});

test('공통 운동 라이브러리: 모든 센터에 보이고, 센터에서 바꿀 수 없어요', async () => {
  const a = await coach('other-gym', OG.admin, { op: 'tall', full: true });
  assert.ok(a.all.data.exercises.some(e => e._id === 'pub~sq'));
  await coach('other-gym', OG.admin, { op: 'batch', ops: [{ col: 'exercises', op: 'put', id: 'pub~sq', data: { name: '바꿈' } }, { col: 'exercises', op: 'put', id: 'own1', data: { name: '센터 운동' } }] });
  const b = await coach('other-gym', OG.admin, { op: 'tall', full: true });
  assert.strictEqual(b.all.data.exercises.find(e => e._id === 'pub~sq').name, '공통 스쿼트');
  assert.ok(b.all.data.exercises.some(e => e._id === 'own1'));
  const c = await coach('bodyoff', BO.admin, { op: 'tall', full: true });
  assert.ok(c.all.data.exercises.some(e => e._id === 'pub~sq') && !c.all.data.exercises.some(e => e._id === 'own1'), '센터 자체 운동은 그 센터만');
});

test('플랫폼 총관리자: 센터 목록·사용량만, 센터 데이터 없음, 일시 중지', async () => {
  await P.flush(true);
  assert.strictEqual((await call({ op: 'platform', act: 'centers', pass: 'wrong' })).error, 'BAD_PASS');
  const l = await call({ op: 'platform', act: 'centers', pass: PLATFORM_PASS });
  assert.ok(l.ok); assert.deepStrictEqual(l.centers.map(c => c.centerId).sort(), ['bodyoff', 'other-gym']);
  assert.ok(l.centers.every(c => c.usage && c.usage.req > 0 && c.usage.reads > 0), JSON.stringify(l.centers));
  assert.ok(!/가상 회원|clients|training/.test(JSON.stringify(l)), '회원 정보가 섞이면 안 돼요');
  assert.strictEqual((await call({ op: 'platform', act: 'tall', pass: PLATFORM_PASS })).error, 'BAD_OP');
  assert.strictEqual((await coach('other-gym', PLATFORM_PASS, { op: 'tall', full: true })).error, 'BAD_PASS', '총관리자 비밀번호로 센터 데이터 접근 불가');
  assert.ok((await call({ op: 'platform', act: 'setStatus', centerId: 'other-gym', status: 'paused', pass: PLATFORM_PASS })).ok);
  assert.strictEqual((await coach('other-gym', OG.admin, { op: 'tall', full: true })).error, 'CENTER_PAUSED');
  await call({ op: 'platform', act: 'setStatus', centerId: 'other-gym', status: 'active', pass: PLATFORM_PASS });
  assert.ok((await coach('other-gym', OG.admin, { op: 'tall', full: true })).ok);
});
