'use strict';
// 끝난 지 오래된 수강권: 조회 기간 밖 수업도 사용 횟수가 정확해야 해요 (전체 로드 방식과 비교, 에뮬레이터 demo-oldpass·demo-oldpass-v1)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine } = require('../gasrt/engine');
const { Engine2, kstToday } = require('../gasrt/engine2');
const { generate, writeOld, writeNew } = require('../bench/gen');

const dbN = getFirestore(initializeApp({ projectId: 'demo-oldpass' }, 'oldpass'));
const dbO = getFirestore(initializeApp({ projectId: 'demo-oldpass-v1' }, 'oldpass-v1'));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', step3: 'step3PW1', staff1: 'staff1PW1' };
const opts = db => ({ center: 'main', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS });
const tall = async e => JSON.parse((await e.handle(JSON.stringify({ as: 'coach', pass: PASS.admin, op: 'tall', full: true }))).result);
const usage = r => { const o = {}; r.passes.forEach(p => { o[p._id] = { used: p.usage.used, left: p.usage.left, state: p.usage.state }; }); return o; };
const today = kstToday();

test.before(async () => {
  for (const db of [dbN, dbO]) for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const data = generate(3, today);
  await writeOld(dbO, data);
  await writeNew(dbN, data, 'main', new Engine2(dbN, opts(dbN)), today);
});

test('오래된 수강권 사용 횟수 = 전체 로드 방식 (처음 계산 → 저장된 값으로 다시 켜도 같음)', async () => {
  const full = usage(await tall(new Engine(dbO, opts(dbO))));
  const e1 = new Engine2(dbN, opts(dbN));
  assert.deepStrictEqual(usage(await tall(e1)), full);
  const e2 = new Engine2(dbN, opts(dbN)), r0 = e2.reads;
  assert.deepStrictEqual(usage(await tall(e2)), full);
  assert.ok(e2.reads - r0 < 40, '확정값을 저장해 두어서 다시 계산하지 않아요 (읽기 ' + (e2.reads - r0) + ')');
});

test('오래된 수업을 지우면 그 수강권만 다시 계산', async () => {
  const e = new Engine2(dbN, opts(dbN));
  const before = usage(await tall(e));
  const old = (await dbN.collection('centers').doc('main').collection('members').doc('b0001').collection('recs').where('col', '==', 'training').orderBy('d').limit(1).get()).docs[0].data();
  const r = JSON.parse((await e.handle(JSON.stringify({ as: 'coach', pass: PASS.admin, op: 'batch', ops: [{ col: 'training', op: 'del', id: old.id }] }))).result);
  assert.ok(r.ok, r.error);
  const after = usage(await tall(e));
  const pid = JSON.parse(old.j).passId;
  assert.strictEqual(after[pid].used, before[pid].used - 1);
  const v1 = new Engine(dbO, opts(dbO));
  await v1.handle(JSON.stringify({ as: 'coach', pass: PASS.admin, op: 'batch', ops: [{ col: 'training', op: 'del', id: old.id }] }));
  assert.deepStrictEqual(after, usage(await tall(v1)), '전체 로드 방식과 같아야 해요');
});
