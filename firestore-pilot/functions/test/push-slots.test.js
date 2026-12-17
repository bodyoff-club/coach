'use strict';
// [운영 준비] 강사 계정(기존 비밀번호 유지·빈 계정 비활성·대표가 나중에 설정) + 앱 푸시 발송 + 평가 알고리즘 버전 기록
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const { SENT } = require('../gasrt/shims');

const db = getFirestore(initializeApp({ projectId: 'demo-pushslots' }, 'pushslots'));
const sent = [];
const sender = reqs => { reqs.forEach(r => sent.push(r)); return reqs.map(r => ({ code: /gone/.test(r.url) ? 410 : 201 })); };
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] push', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')], pushSender: sender });
let P = mk();
const call = async (o, p = P) => { const r = await p.handle(JSON.stringify(Object.assign({ center: 'gym' }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const ADMIN = 'ab12', STEP1 = 'st-1111';   // 기존 운영 비밀번호는 4자도 그대로 옮겨요 (legacy)

function vapid() {
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  let d = ec.getPrivateKey(); if (d.length < 32) d = Buffer.concat([Buffer.alloc(32 - d.length), d]);
  return { VAPID_PRIVATE: d.toString('base64url'), VAPID_PUBLIC: ec.getPublicKey().toString('base64url') };
}

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await assert.rejects(createCenter(db, 'gym', { slots: { admin: { pass: ADMIN } } }), /ADMIN_PASS_8/);
  await createCenter(db, 'gym', { name: '시험짐', legacy: true, push: { on: true, subject: 'mailto:owner@bodyoff.test', dailyHour: 8 },
    slots: { admin: { name: '내 회원', pass: ADMIN }, step1: { name: '스탭 1', pass: STEP1 }, step2: { name: '스탭 2', on: false }, step3: { name: '스탭 3', pass: '' } } });
  await db.doc('centers/gym/meta/props').set({ p: Object.assign({ SECRET: 'sec-' + crypto.randomBytes(8).toString('hex') }, vapid()), mv: {} });
  const s = await call({ op: 'pilotSeed', pass: ADMIN });
  assert.strictEqual(s.ok, true, JSON.stringify(s));
});

test('강사 계정: 쓰던 비밀번호는 그대로, 빈 계정은 비활성', async () => {
  assert.ok((await coach(ADMIN, { op: 'tall' })).ok, '대표 4자 비밀번호 로그인');
  const st = await coach(STEP1, { op: 'tall' });
  assert.ok(st.ok, st.error);
  const doc = (await db.doc('centers/gym').get()).data();
  assert.strictEqual(doc.slots.step2.on, false); assert.strictEqual(doc.slots.step3.on, false);
  const auth = (await db.doc('centers/gym/private/auth').get()).data();
  assert.ok(!auth.slots.step2 && !auth.slots.step3 && !JSON.stringify(auth).includes(STEP1), '해시만, 빈 계정은 없음');
  const all = await coach(ADMIN, { op: 'tall', full: true });
  assert.deepStrictEqual(all.all.slots.map(x => x.code).sort(), ['admin', 'step1'], '탭에는 쓰는 계정만');
});

test('대표가 나중에 빈 강사 계정 비밀번호를 정해서 열어요 (강사는 못 함)', async () => {
  const l = await coach(ADMIN, { op: 'tslots' });
  assert.ok(l.ok); assert.strictEqual(l.slots.find(x => x.code === 'step2'), undefined, '[12-18] 안 쓰는 빈 자리는 강사 설정 목록에 안 보여요'); assert.ok(l.hidden >= 2);
  assert.deepStrictEqual(l.slots.map(x => [x.code, x.label]), [['admin', '대표'], ['step1', '강사 1']], '스탭 N → 강사 N');
  assert.ok(!JSON.stringify(l).includes('hash'));
  assert.strictEqual((await coach(STEP1, { op: 'tslots' })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(STEP1, { op: 'tslotPass', code: 'step2', newPass: 'new-pass-2' })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(ADMIN, { op: 'tslotPass', code: 'step2', newPass: STEP1 })).error, 'PASS_TAKEN');
  assert.strictEqual((await coach(ADMIN, { op: 'tslotPass', code: 'step2', newPass: '123' })).error, 'PASS_LEN');
  assert.strictEqual((await coach(ADMIN, { op: 'tslotPass', code: 'admin', newPass: 'xxxxxxx1' })).error, 'BAD_SLOT');
  assert.strictEqual((await coach('new-pass-2', { op: 'tall' })).error, 'BAD_PASS');
  const r = await coach(ADMIN, { op: 'tslotPass', code: 'step2', newPass: 'new-pass-2', name: '김코치' });
  assert.ok(r.ok, r.error);
  const s2 = await coach('new-pass-2', { op: 'tall', full: true });
  assert.ok(s2.ok, s2.error); assert.strictEqual(s2.all.me.slot, 'step2'); assert.strictEqual(s2.mustChangePass, true, '대표가 정한 비밀번호 = 임시 → 변경 안내');
  // 다른 서버(인스턴스)에서도 바로 적용
  assert.ok((await coach('new-pass-2', { op: 'tall' }, mk())).ok);
  const all = await coach(ADMIN, { op: 'tall', full: true });
  assert.ok(all.all.slots.some(x => x.code === 'step2' && x.name === '김코치'));
});

test('앱 푸시: 등록 → 대표 발송 → 문구 가져가기 → 매일 발송(시각 맞는 센터만) · 중복 발송 없음', async () => {
  const cr = await coach(ADMIN, { op: 'cred', clientId: 'p10', act: 'issue' });
  const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin });
  assert.ok(lg.ok, lg.error);
  await coach(ADMIN, { op: 'batch', ops: [{ col: 'tasks', op: 'put', id: 'tk-push', data: { clientId: 'p10', name: '푸시 과제 스쿼트', start: '2020-01-01', days: [0, 1, 2, 3, 4, 5, 6], order: 0 } }] });
  const ep = 'https://fcm.googleapis.com/fcm/send/abc-' + Date.now();
  const sub = await call({ op: 'psub', token: lg.session, endpoint: ep });
  assert.ok(sub.ok, sub.error);
  assert.strictEqual((await call({ op: 'psub', token: lg.session, endpoint: 'https://evil.example/x' })).error, 'BAD_ENDPOINT');
  sent.length = 0; SENT.clear();
  const r = await coach(ADMIN, { op: 'push', ids: ['p10'] });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.results.p10.st, 'SENT'); assert.strictEqual(r.results.p10.sent, 1);
  assert.strictEqual(sent.length, 1, '저장 때 다시 실행돼도 한 번만 보내요');
  assert.ok(/^vapid t=.+, k=/.test(sent[0].headers.Authorization));
  const jwt = JSON.parse(Buffer.from(sent[0].headers.Authorization.split(' ')[1].slice(2).split('.')[1], 'base64url').toString());
  assert.strictEqual(jwt.aud, 'https://fcm.googleapis.com'); assert.strictEqual(jwt.sub, 'mailto:owner@bodyoff.test');
  // 마지막 발송 시각 기록
  const ps = await db.collection('centers/gym/g_pushsubs').get();
  assert.ok(ps.docs[0] && JSON.parse(ps.docs[0].data().j).last);
  // 회원 폰(sw.js)이 알림 문구를 가져가요 — 다른 서버에서도
  const m = await call({ op: 'pmsg', ep }, mk());
  assert.ok(m.ok && /푸시 과제 스쿼트/.test(m.body), JSON.stringify(m));
  assert.ok((await call({ op: 'pmsg', ep: 'https://fcm.googleapis.com/fcm/send/none' })).none);
  // 매일 발송: 8시 센터만
  sent.length = 0; SENT.clear();
  assert.deepStrictEqual(await mk().pushDaily(7), []);
  assert.strictEqual(sent.length, 0);
  assert.deepStrictEqual(await mk().pushDaily(8), ['gym']);
  assert.strictEqual(sent.length, 1);
  // 앱을 지운 기기(410)는 등록을 지워요
  const gone = 'https://fcm.googleapis.com/fcm/send/gone-' + Date.now();
  assert.ok((await call({ op: 'psub', token: lg.session, endpoint: gone })).ok);
  SENT.clear(); await coach(ADMIN, { op: 'push', ids: ['p10'] });
  const left = (await db.collection('centers/gym/g_pushsubs').get()).docs.map(d => JSON.parse(d.data().j).ep);
  assert.ok(left.includes(ep) && !left.includes(gone));
});

test('푸시 꺼진 센터는 보내지 않아요 · 모르는 주소로는 못 보내요', async () => {
  await db.doc('centers/gym').update({ 'push.on': false, v: 'off-' + Date.now() });
  P = mk();
  sent.length = 0; SENT.clear();
  assert.deepStrictEqual(await mk().pushDaily(8), []);
  const r = await coach(ADMIN, { op: 'push', ids: ['p10'] });
  assert.strictEqual(r.ok, false); assert.strictEqual(sent.length, 0);
  const { makeGlobals } = require('../gasrt/shims');
  const g = makeGlobals({ logs: [] }, { pushSender: sender });
  assert.throws(() => g.UrlFetchApp.fetch('https://example.com/x'), /NO_FETCH/);
});

test('평가 알고리즘 버전: 새로 저장한 검사·결과에 버전이 남아요', async () => {
  const r = await coach(ADMIN, { op: 'batch', ops: [{ col: 'assessments', op: 'put', id: 'as-cv', data: { clientId: 'p10', date: '2026-12-17', ob_x: 1 } }] });
  assert.ok(r.ok, r.error);
  const q = await db.collectionGroup('recs').where('c', '==', 'gym').where('col', '==', 'assessments').get();
  const d = q.docs.map(x => x.data()).find(x => x.id === 'as-cv');
  assert.ok(d && /^[^@]+@[0-9a-f]{12}$/.test(d.cv), JSON.stringify(d && d.cv));
});

test('운영 Code.gs → slots.json: 쓰는 계정만 비밀번호 유지, 체험PT 자리는 만들지 않음', () => {
  const { plan } = require('../../tools/migrate/slots');
  const code = "const SLOTS = {\n  admin: { name: '내 회원', pass: 'aaaa1', on: true },\n  staff1: { name: '체험PT', pass: 'bbbb1', on: true },\n  step1: { name: '스탭 1', pass: 'cccc1', on: true },\n  step2: { name: '스탭 2', pass: '여기에-비밀번호-입력', on: true },\n  step3: { name: '스탭 3', pass: 'aaaa1', on: true },\n  staff3: { name: '예비', pass: 'dddd1', on: false }\n};\nconst SLOT_ORDER = ['admin', 'staff1', 'step1', 'step2', 'step3'];\nconst PUSH = {\n  on: true,\n  subject: 'mailto:me@x.kr',\n  title: 'x'\n};";
  const p = plan(code, { admin: 3, step1: 1, step3: 2 });
  assert.deepStrictEqual(Object.keys(p.slots), ['admin', 'step1', 'step2', 'step3', 'staff3']);
  assert.strictEqual(p.slots.admin.pass, 'aaaa1'); assert.strictEqual(p.slots.step1.pass, 'cccc1');
  assert.strictEqual(p.slots.step2.on, false); assert.strictEqual(p.slots.step3.on, false); assert.strictEqual(p.slots.staff3.on, false);
  assert.strictEqual(p.rows.find(r => r.slot === 'step3').why, '앞 자리와 같은 비밀번호');
  assert.deepStrictEqual(p.push, { on: true, subject: 'mailto:me@x.kr', dailyHour: null });
});

test('vapid.js: 새 키는 Code.gs 서명과 짝이 맞아요 · 있으면 그대로', () => {
  const { fill } = require('../../tools/migrate/vapid');
  const r = fill({ SECRET: 's' });
  assert.ok(r.made && r.o.SECRET === 's' && Buffer.from(r.o.VAPID_PRIVATE, 'base64url').length === 32 && Buffer.from(r.o.VAPID_PUBLIC, 'base64url').length === 65);
  assert.strictEqual(fill(r.o).made, false);
  // Code.gs pushSetup 의 짝 확인(vapidPub_)으로 검사
  const vm = require('vm'), fs = require('fs');
  const { makeGlobals } = require('../gasrt/shims');
  const run = { props: { VAPID_PRIVATE: r.o.VAPID_PRIVATE, VAPID_PUBLIC: r.o.VAPID_PUBLIC }, propsDirty: {}, logs: [] };
  const ctx = vm.createContext(makeGlobals(run, {}));
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8').replace(/on: false,/, 'on: true,'), ctx);
  assert.strictEqual(vm.runInContext('pushSetup()', ctx), r.o.VAPID_PUBLIC);
});
