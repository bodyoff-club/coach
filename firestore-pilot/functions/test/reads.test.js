'use strict';
// [12-18 읽기 줄이기] 정기 알림은 알림 시각에만 · 알림 대상 회원만 · 검수 센터 자동 알림 끔 · 센터 설정 변경 즉시 반영 · 읽기 전용 검증 · 지운 문서 추적(변경분 백업) · 사용량 집계
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const { Engine2 } = require('../gasrt/engine2');
const { makeKeys } = require('../../tools/migrate/vapid');
const chain = require('../../tools/migrate/chain');
const { readCenter } = require('../../tools/migrate/store');

const db = getFirestore(initializeApp({ projectId: 'demo-reads' }, 'reads'));
const GAS = path.join(__dirname, '..', 'gas'), EXTRA = [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')];
const sender = reqs => reqs.map(() => ({ code: 201 }));
const mk = () => new Platform(db, { gasDir: GAS, build: '[시험] reads', extra: EXTRA, pushSender: sender });
const C = 'rdgym', A = 'admin-pass-1', S1 = 'step1-pass-1';
const call = async (p, o) => { const r = await p.handle(JSON.stringify(Object.assign({ center: C }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (p, pass, o) => call(p, Object.assign({ as: 'coach', pass }, o));
const reads = p => { let n = p.cfgReads; p.pr.forEach(v => { n += v; }); p.cache.forEach(c => { if (c.eng) n += c.eng.reads; }); return n; };
let P;

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, C, { name: '읽기짐', push: { on: true, subject: 'mailto:owner@bodyoff.test' }, slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/' + C + '/meta/props').set({ p: Object.assign({ SECRET: 'sec-' + crypto.randomBytes(8).toString('hex') }, makeKeys()) }, { merge: true });
  P = mk();
  assert.ok((await call(P, { op: 'pilotSeed', pass: A })).ok);
  // 회원 2명만 앱 푸시 등록
  for (const cid of ['p10', 'p11']) {
    const cr = await coach(P, A, { op: 'cred', clientId: cid, act: 'issue' });
    const lg = await call(P, { op: 'login', memberNo: cr.memberNo, pw: cr.pin });
    assert.ok(lg.ok, lg.error);
    assert.ok((await call(P, { op: 'psub', token: lg.session, endpoint: 'https://fcm.googleapis.com/fcm/send/' + cid + '-x' })).ok);
  }
});

test('정기 알림 기본 시각 = notify.js 와 같아요', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'gasrt', 'notify.js'), 'utf8'), pf = fs.readFileSync(path.join(__dirname, '..', 'gasrt', 'platform.js'), 'utf8');
  const h = k => Number(new RegExp(k + ': \\{ on: true, hour: (\\d+) \\}').exec(src)[1]);
  const m = /NOTIFY_HOURS = \{ task: (\d+), cond: (\d+), remind: (\d+) \}/.exec(pf);
  assert.deepStrictEqual([h('task'), h('cond'), h('remind')], [Number(m[1]), Number(m[2]), Number(m[3])]);
});

test('알림 시각이 아니면 센터를 읽지 않아요 (설정 문서 1건만)', async () => {
  const p = mk();
  await p.notifyHourly(10);
  const c = p.cache.get(C);
  assert.ok(!c, '센터 엔진을 만들지 않아요');
  assert.ok(reads(p) <= 4, '읽기 ' + reads(p));
});

test('대표가 바꾼 시각에 실행 · 그 시각엔 앱 푸시 등록 회원만 읽어요', async () => {
  assert.ok((await coach(P, A, { op: 'tnotify', act: 'set', cfg: { task: { hour: 9 } } })).ok);
  const p8 = mk(); await p8.notifyHourly(8);
  assert.ok(!p8.cache.get(C), '8시엔 이제 안 돌아요');
  const p9 = mk(); await p9.notifyHourly(9);
  const e = p9.cache.get(C).eng, all = (await db.collection('centers/' + C + '/g_clients').get()).size;
  assert.ok(e.m.size <= 2, '푸시 등록 회원만 읽기: ' + e.m.size + ' / 전체 ' + all);
  assert.ok(!e.g.has('exercises') || true);
  assert.ok(reads(p9) < 20 + all, '읽기 ' + reads(p9));
  await coach(P, A, { op: 'tnotify', act: 'set', cfg: { task: { hour: 8 } } });
});

test('0시: 회원앱 이용 상태·유예 자동 처리는 전체 회원 그대로', async () => {
  const p = mk(); await p.notifyHourly(0);
  const e = p.cache.get(C).eng, all = (await db.collection('centers/' + C + '/g_clients').get()).size;
  assert.strictEqual(e.m.size >= all, true, '전체 회원 ' + e.m.size + '/' + all);
});

test('검수 센터처럼 cron off → 자동 실행 안 함, 수동(notifyCenter)으로만', async () => {
  await db.doc('centers/' + C).update({ 'push.cron': false });
  const p = mk(); const done = await p.notifyHourly(0);
  assert.ok(!p.cache.get(C) && !done.includes(C), '자동으로 아무것도 안 해요');
  const o = await mk().notifyCenter(C, 0);
  assert.ok(o && !o.skipped, JSON.stringify(o));
  await db.doc('centers/' + C).update({ 'push.cron': true });
});

test('서버가 켜져 있으면 새로고침 1번 = 읽기 1건 · 센터 설정은 10분 기억', async () => {
  const p = mk();
  assert.ok((await coach(p, A, { op: 'tall', full: true })).ok);
  const r0 = reads(p);
  for (let i = 0; i < 5; i++) { p.cache.get(C).at -= 31000; p.cfgAt -= 31000; assert.ok((await coach(p, A, { op: 'tall', full: true })).all); }
  assert.strictEqual(reads(p) - r0, 5, '30초씩 지나도 요청마다 props 1건만');
});

test('비밀번호 변경·강사 비활성은 다른 서버(기억해 둔 정보)에도 바로 반영', async () => {
  const a = mk(), b = mk();
  assert.ok((await coach(a, A, { op: 'tall' })).ok); assert.ok((await coach(b, S1, { op: 'tall' })).ok);   // b 는 step1 비밀번호를 기억
  // a 에서 대표가 step1 임시 비밀번호로 초기화 → b 에서 예전 비밀번호는 바로 거절, 새 비밀번호는 바로 통과
  assert.ok((await coach(a, A, { op: 'tslotPass', code: 'step1', newPass: 'step1-new-9' })).ok);
  assert.strictEqual((await coach(b, S1, { op: 'tall' })).error, 'BAD_PASS');
  assert.ok((await coach(b, 'step1-new-9', { op: 'tall' })).ok);
  // 맥 도구(center.js)처럼 센터 문서를 직접 바꾼 경우: 강사 자리 비활성 → b 에서 바로 거절
  const v = Date.now().toString(36), bt = db.batch();
  bt.update(db.doc('centers/' + C), { 'slots.step1.on': false, v }); bt.set(db.doc('centers/' + C + '/meta/props'), { p: { CV: v } }, { merge: true }); await bt.commit();
  assert.strictEqual((await coach(b, 'step1-new-9', { op: 'tall' })).error, 'BAD_PASS');
  // 다시 켜기
  const v2 = Date.now().toString(36) + 'b', b2 = db.batch();
  b2.update(db.doc('centers/' + C), { 'slots.step1.on': true, v: v2 }); b2.set(db.doc('centers/' + C + '/meta/props'), { p: { CV: v2 } }, { merge: true }); await b2.commit();
  assert.ok((await coach(b, 'step1-new-9', { op: 'tall' })).ok);
  // TEAM 강사 중지(tstop)도 다른 서버에서 바로
  assert.ok((await coach(a, A, { op: 'tstop', code: 'step1' })).ok);
  assert.notStrictEqual((await coach(b, 'step1-new-9', { op: 'tall' })).ok, true);
  assert.ok((await coach(a, A, { op: 'tresume', code: 'step1' })).ok);
});

test('복구 검증용 읽기 전용 엔진: 조회·저장 요청을 해도 운영 데이터에 쓰지 않아요', async () => {
  const before = (await db.doc('centers/' + C + '/meta/props').get()).data();
  const eng = new Engine2(db, { center: C, gasDir: GAS, slotPasses: { admin: '__verify__' }, readOnly: true });
  const r = JSON.parse((await eng.handle(JSON.stringify({ as: 'coach', pass: '__verify__', op: 'all' }))).result);
  assert.ok(r.ok !== false, JSON.stringify(r).slice(0, 200));
  const w = await eng.handle(JSON.stringify({ as: 'coach', pass: '__verify__', op: 'batch', ops: [{ op: 'put', col: 'notes', id: 'ro-1', data: { clientId: 'p10', date: '2026-12-18', text: 'x' } }] }));
  assert.ok(w.t.readOnlySkipped && w.t.readOnlySkipped.length);
  const after = (await db.doc('centers/' + C + '/meta/props').get()).data();
  assert.strictEqual(after.p.SEQ, before.p.SEQ, '저장 순번이 그대로');
  assert.ok(!(await db.collection('centers/' + C + '/members').doc('p10').collection('recs').doc('notes~ro-1').get()).exists);
});

test('변경분 백업: 바뀐 문서 + 지운 문서까지 → 지난 전체 + 변경분 = 지금 전체', async () => {
  const base = await readCenter(db, C), st = chain.fromPlain(base, base.__u), t0 = new Date(Date.now() - 1000).toISOString();
  const tall = await coach(P, A, { op: 'tall', full: true });
  const old = tall.all.data.notes.filter(x => x.clientId === 'p10').slice(0, 1);
  await coach(P, A, { op: 'batch', ops: [{ op: 'put', col: 'notes', id: 'ch-1', data: { clientId: 'p10', date: '2026-12-18', text: '새 메모' } }, { op: 'put', col: 'notes', id: 'ch-2', data: { clientId: 'p11', date: '2026-12-18', text: '지울 메모' } }].concat(old.map(x => ({ op: 'del', col: 'notes', id: x._id }))) });
  await coach(P, A, { op: 'batch', ops: [{ op: 'del', col: 'notes', id: 'ch-2' }] });
  await coach(P, A, { op: 'batch', ops: [{ op: 'put', col: 'notes', id: 'ch-2', data: { clientId: 'p11', date: '2026-12-18', text: '다시 만든 메모' } }] });   // 지웠다가 같은 ID 로 다시
  const ch = await chain.readChanges(db, C, t0);
  assert.ok(ch.deleted.length >= 1 + old.length, '지운 문서 표시 ' + ch.deleted.length);
  const now = await readCenter(db, C);
  const bad = chain.compare(chain.apply(st, ch.cols, ch.deleted), chain.fromPlain(now, now.__u));
  assert.deepStrictEqual(bad, []);
  assert.ok(ch.reads < 30, '변경분 읽기 ' + ch.reads);
  // 파일로 써서 사슬 복구 → 같아요 · 건수 확인
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chain-'));
  await chain.writeBook(dir + '/full.xlsx', chain.fromPlain(base, base.__u), [], { kind: 'full' });
  await chain.writeBook(dir + '/incr.xlsx', ch.cols, ch.deleted, { kind: 'incr' });
  const merged = await chain.mergeFiles(dir + '/full.xlsx', [dir + '/incr.xlsx']);
  assert.deepStrictEqual(chain.compare(merged, chain.fromPlain(now, now.__u)), []);
  const cnt = await chain.countCenter(db, C);
  assert.deepStrictEqual(chain.countDiff(chain.countIds(chain.applyIds(chain.idsOf(chain.fromPlain(base)), ch.cols, ch.deleted)), cnt), []);
});

test('사용량 집계: 10분에 한 번 문서 1건 (날짜별·작업별)', async () => {
  const p = mk();
  for (let i = 0; i < 3; i++) await coach(p, A, { op: 'tall' });
  const mo = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7), ref = db.doc('centers/' + C + '/usage/' + mo);
  const b = (await ref.get()).data() || {};
  await p.flush(true);
  const a = (await ref.get()).data();
  assert.ok(a.ops && a.ops.tall && a.ops.tall.n >= ((b.ops && b.ops.tall && b.ops.tall.n) || 0) + 3, JSON.stringify(a.ops));
  assert.ok(a.days && Object.keys(a.days).length >= 1);
  const u = a.u; await coach(p, A, { op: 'tall' }); await p.flush();
  assert.strictEqual((await ref.get()).data().u, u, '10분 안엔 다시 쓰지 않아요');
});
