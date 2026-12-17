'use strict';
// 운동검사·심폐·자동평가·리포트 연동 (새 Firebase 서버): 강사 화면 저장 → 발행 → 회원앱에 같은 계산 결과
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
if (!getApps().length) initializeApp({ projectId: 'demo-bodyoff' });
const db = getFirestore();
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const eng = new Engine2(db, { center: 'aslink', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[시험] aslink', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const call = async body => JSON.parse((await eng.handle(JSON.stringify(body))).result);
const coach = o => call(Object.assign({ as: 'coach', pass: PASS.admin }, o));
const run = async (fn, args) => (await eng.handle(null, 'RUN', { fn, args })).result;
const S = require('./calc-samples.json');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
let tok, cid;

test.before(async () => {
  await db.recursiveDelete(db.collection('centers').doc('aslink'));
  const r = await run('pilotSeedHttp_', [{ pass: PASS.admin }]);
  assert.strictEqual(r.ok, true);
  const L = r.logins[0]; cid = L.clientId;
  const lg = await call({ op: 'login', memberNo: L.memberNo, pw: L.pw }); assert.ok(lg.ok, lg.error); tok = lg.session;
});

test('기능검사 저장만 하면 회원앱엔 안 보이고, 발행하면 보여요 · 코치 의견은 빠져요', async () => {
  const smp = S[0].r, at = new Date().toISOString();
  const a = Object.assign({}, smp, { clientId: cid, updatedAt: at, coachOpinion: '내부 의견' });   // 검사일 = 기준 결과와 같은 날
  const before = await call({ op: 'view', token: tok });
  assert.ok(before.ok, before.error);
  const w = await coach({ op: 'batch', ops: [{ col: 'assessments', op: 'put', id: 'ax-1', data: a }] }); assert.ok(w.ok, w.error);
  const v1 = await call({ op: 'view', token: tok });
  assert.deepStrictEqual(JSON.stringify(v1.assess), JSON.stringify(before.assess), '저장만으로는 회원 화면 그대로');
  const snap = Object.assign({}, a); delete snap.coachOpinion;
  const p = await coach({ op: 'batch', ops: [{ col: 'apub', op: 'put', id: 'ax-1', data: { clientId: cid, date: smp.date, snap, at } }] }); assert.ok(p.ok, p.error);
  const v2 = await call({ op: 'view', token: tok });
  assert.ok(v2.assess, '발행 뒤 기능평가가 보여요');
  assert.ok(!JSON.stringify(v2.assess).includes('내부 의견'), '코치 의견은 회원에게 안 가요');
  global.__v2 = v2;
});

test('자동평가: 서버 계산(Calc.gs)과 회원앱 결과가 같아요 · 심폐 결과도 같은 계산', async () => {
  const v2 = global.__v2, G = require('./calc-golden.json').results[0].out;   // calc-golden = Calc.gs 기준 결과 (Apps Script 와 같은 계산)
  const rec = v2.assess.recs[v2.assess.recs.length - 1], sc = rec.s || rec.scores || rec;
  let n = 0;
  v2.assess.axes.forEach(a => { const g = G.wl && G.wl[a]; if (g == null || !isFinite(g)) return; n++; assert.strictEqual(sc[a], Math.round(Math.max(0, Math.min(1, g)) * 100), a); });
  assert.ok(n >= 4, '비교한 축 ' + n + '개 · ' + JSON.stringify(rec).slice(0, 200));
  assert.strictEqual(v2.cardio, null, '심폐는 코치가 달리기 결과를 공개하기 전엔 안 보여요 (기존 기준)');
  const smp = S[0].r, w2 = await coach({ op: 'batch', ops: [{ col: 'results', op: 'put', id: cid, data: { clientId: cid, snap: { date: smp.date, kind: 'adult' }, pubAt: new Date().toISOString() } }] });
  assert.ok(w2.ok, w2.error);
  const v3 = await call({ op: 'view', token: tok });
  assert.ok(v3.cardio && v3.cardio.length === 1 && v3.cardio[0].v === Math.round(G.runDist), '공개 뒤 심폐 기록 = 기준 계산 ' + JSON.stringify(v3.cardio));
});

test('결과 리포트: 발행하면 목록·본문이 보이고, 다른 회원 것은 못 봐요', async () => {
  const at = new Date().toISOString();
  const w = await coach({ op: 'batch', ops: [{ col: 'reports', op: 'put', id: 'rp-1', data: { clientId: cid, date: today, title: '12월 결과 리포트', html: '<p>잘하고 있어요</p>', at } }, { col: 'reports', op: 'put', id: 'rp-other', data: { clientId: 'p02', date: today, title: '남의 것', html: 'x', at } }] });
  assert.ok(w.ok, w.error);
  const v = await call({ op: 'view', token: tok });
  assert.ok(v.reports.some(r => r.id === 'rp-1') && !v.reports.some(r => r.id === 'rp-other'));
  const r = await call({ op: 'report', token: tok, id: 'rp-1' }); assert.ok(r.ok && /잘하고/.test(r.html));
  assert.strictEqual((await call({ op: 'report', token: tok, id: 'rp-other' })).error, 'NO_REPORT');
  const ib = await call({ op: 'tinbox', token: tok });
  assert.ok(ib.items.some(x => x.kind === 'report'), '리포트·기능평가 발행 알림이 알림함에 있어요');
});
