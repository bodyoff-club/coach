'use strict';
// [12-22 진우님] 회원 메모 확인·답장(tmemo) — PC·모바일 공통 서버 규칙. 수강권 차감·정산·수업 문의 데이터는 바뀌지 않아요
const test = require('node:test'), assert = require('node:assert'), path = require('path');
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const db = getFirestore(initializeApp({ projectId: 'demo-memo' }, 'memo'));
const P = new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[시험] memo', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const CID = 'memogym', A = 'admin-pass-1', S1 = 'step1-pass-1', S2 = 'staff2-pass-1';
const call = async o => { const r = await P.handle(JSON.stringify(Object.assign({ center: CID }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const dAdd = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
let tok, C1;
const msg = async (id, pass) => (await coach(pass || A, { op: 'all' })).data.msgs.find(m => m._id === id);
const cond = (date, memo) => call({ op: 'cond', token: tok, date, sleep: 7, fatigue: 3, stress: 3, none: true, memo });
const strip = async () => { const r = await coach(A, { op: 'tall', full: true }); return JSON.stringify([r.passes, r.passPlan, r.lessonState, r.all.data.training]); };

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, CID, { name: '메모짐', slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 }, staff2: { name: '스탭 2', pass: S2 } } });
  await db.doc('centers/' + CID + '/meta/props').set({ p: { SECRET: 'sec-memo' }, mv: {} });
  const seed = await coach(A, { op: 'pilotSeed' }); assert.ok(seed.ok, seed.error);
  const D = (await coach(A, { op: 'all' })).data, mine = new Set(D.clients.filter(c => c.owner === 'step1' && !c.heldAsLead).map(c => c._id));
  const lg = seed.logins.find(l => mine.has(l.clientId)); C1 = lg.clientId;
  const g = await call({ op: 'login', memberNo: lg.memberNo, pw: lg.pw }); assert.ok(g.ok, g.error); tok = g.session;
});

test('확인: 미확인 → 완료, 처리자·시각 기록, 두 번 눌러도 이력 1건, 차감·정산 데이터 그대로', async () => {
  const r0 = await cond(today, '무릎이 뻐근해요'); assert.ok(r0.ok, r0.error);
  const id = C1 + '_' + today, m = await msg(id), before = await strip(); assert.strictEqual(m.read, false);
  assert.match((await coach(S2, { op: 'tmemo', act: 'confirm', id, at: m.at })).error, /FORBIDDEN|NOT_FOUND/);   // 담당이 아닌 회원 메모는 서버가 아예 읽지 않아요
  assert.strictEqual((await coach(S1, { op: 'tmemo', act: 'confirm', id, at: 'x' })).error, 'CHANGED');
  const r = await coach(S1, { op: 'tmemo', act: 'confirm', id, at: m.at }); assert.ok(r.ok, r.error); assert.strictEqual(r.n, 1);
  assert.strictEqual((await coach(A, { op: 'tmemo', act: 'confirm', id, at: m.at })).n, 0);
  const n = await msg(id); assert.strictEqual(n.read, true); assert.strictEqual(n.log.length, 1);
  assert.deepStrictEqual([n.log[0].act, n.log[0].by, n.log[0].memo], ['확인', 'step1', '무릎이 뻐근해요']); assert.ok(n.log[0].at && n.log[0].byName);
  assert.strictEqual(await strip(), before);
});
test('답장 · 답장 수정 · 답장 삭제가 확인과 따로 남고, 회원앱에 답장이 보여요', async () => {
  const id = C1 + '_' + today; let m = await msg(id);
  assert.ok((await coach(S1, { op: 'tmemo', act: 'reply', id, at: m.at, was: '', text: '내일 봐 드릴게요' })).ok);
  assert.strictEqual((await coach(A, { op: 'tmemo', act: 'reply', id, at: m.at, was: '', text: '다른 기기 답장' })).error, 'CHANGED');   // 그 사이 답장이 있으면 덮어쓰지 않아요
  const v = await call({ op: 'view', token: tok }), mine = v.memos.find(x => x.date === today);
  assert.strictEqual(mine.reply, '내일 봐 드릴게요'); assert.ok(!('log' in mine));
  m = await msg(id); assert.ok((await coach(A, { op: 'tmemo', act: 'reply', id, at: m.at, was: m.replyAt, text: '오늘 봐 드릴게요' })).ok);
  m = await msg(id); assert.ok((await coach(A, { op: 'tmemo', act: 'replyDel', id, at: m.at, was: m.replyAt })).ok);
  m = await msg(id); assert.deepStrictEqual(m.log.map(x => x.act), ['확인', '답장', '답장 수정', '답장 삭제']);
  assert.strictEqual(m.log[2].before, '내일 봐 드릴게요'); assert.ok(!m.reply);
});
test('회원이 메모를 고치면 다시 미확인, 지워도 처리 이력은 남아요. 같은 내용 재저장은 그대로', async () => {
  const id = C1 + '_' + today;
  await cond(today, '무릎이 뻐근해요'); assert.strictEqual((await msg(id)).read, true);
  assert.ok((await cond(today, '이제 허리도 아파요')).ok);
  let m = await msg(id); assert.strictEqual(m.read, false); assert.strictEqual(m.log.length, 5); assert.deepStrictEqual([m.log[4].act, m.log[4].before], ['회원 수정', '무릎이 뻐근해요']);
  assert.ok((await cond(today, '')).ok); m = await msg(id); assert.strictEqual(m.text, ''); assert.strictEqual(m.log[5].act, '회원 삭제');
  assert.ok((await cond(today, '')).ok); assert.strictEqual((await msg(id)).log.length, 6);
  const v = await call({ op: 'view', token: tok }); assert.ok(!v.memos.some(x => x.date === today));
});
test('아무도 처리하지 않은 메모는 예전처럼 고치기·지우기 (이력 없음)', async () => {
  const d = dAdd(today, -1), id = C1 + '_' + d; assert.ok((await cond(d, '가')).ok); assert.ok((await cond(d, '나')).ok);
  assert.ok(!(await msg(id)).log); assert.ok((await cond(d, '')).ok); assert.strictEqual(await msg(id), undefined);
});
test('여러 건 확인: 바뀐 메모는 남기고, 담당이 아니면 막아요', async () => {
  const d = dAdd(today, -1); await cond(d, '하나'); await cond(today, '둘');
  const a = await msg(C1 + '_' + d), b = await msg(C1 + '_' + today);
  assert.ok(!(await coach(S2, { op: 'tmemo', act: 'confirm', items: [a, b].map(m => ({ id: m._id, at: m.at })) })).n); assert.strictEqual((await msg(a._id)).read, false);
  const r = await coach(S1, { op: 'tmemo', act: 'confirm', items: [{ id: a._id, at: a.at }, { id: b._id, at: 'old' }] });
  assert.deepStrictEqual([r.n, r.skipped], [1, 1]); assert.strictEqual((await msg(b._id)).read, false);
});
test('예전 화면(batch 저장)도 처리자·시각이 남고, 화면이 보낸 이력은 믿지 않아요', async () => {
  const id = C1 + '_' + today, n0 = ((await msg(id)).log || []).length;
  assert.ok((await coach(S1, { op: 'batch', ops: [{ op: 'patch', col: 'msgs', id, data: { read: true, log: [] } }] })).ok);
  assert.ok((await coach(S1, { op: 'batch', ops: [{ op: 'patch', col: 'msgs', id, data: { reply: '예전 화면 답장', replyAt: new Date().toISOString(), read: true } }] })).ok);
  const m = await msg(id); assert.deepStrictEqual(m.log.slice(n0).map(x => [x.act, x.by]), [['확인', 'step1'], ['답장', 'step1']]);
});
test('보내기 취소: 확인 전 메모만 지우고 컨디션·통증은 그대로, 확인·답장 뒤에는 거절', async () => {
  const d = dAdd(today, -2), id = C1 + '_' + d, before = await strip();
  assert.ok((await cond(d, '잘못 보낸 메모')).ok);
  const mine = async () => (await call({ op: 'view', token: tok })).memos.find(x => x.date === d), cancel = sent => call({ op: 'mcancel', token: tok, date: d, sent });
  const others = async () => { const D = (await coach(A, { op: 'all' })).data; return JSON.stringify([D.checkins.find(x => x._id === id), D.selfpain.find(x => x._id === id)]); };
  const kept = await others(); let v = await mine(); assert.strictEqual(v.st, 'wait'); assert.ok(kept.includes('"sleep":7'));
  assert.strictEqual((await cancel('x')).error, 'CHANGED'); assert.ok(await msg(id));
  assert.ok((await cancel(v.sent)).ok); assert.strictEqual(await msg(id), undefined); assert.strictEqual(await mine(), undefined); assert.strictEqual(await others(), kept);
  assert.ok((await cancel(v.sent)).gone);   // 두 번 눌러도 같아요
  await cond(d, '확인할 메모'); let m = await msg(id); assert.ok((await coach(S1, { op: 'tmemo', act: 'confirm', id, at: m.at })).ok);
  v = await mine(); assert.strictEqual(v.st, 'seen'); assert.strictEqual((await cancel(v.sent)).error, 'MEMO_SEEN'); assert.strictEqual((await msg(id)).text, '확인할 메모');
  await cond(d, '고친 메모'); v = await mine(); assert.strictEqual(v.st, 'wait');   // 확인한 뒤 회원이 고치면 다시 확인 전. 취소해도 처리 이력은 남아요
  assert.ok((await cancel(v.sent)).ok); m = await msg(id); assert.strictEqual(m.text, ''); assert.deepStrictEqual(m.log.map(x => x.act), ['확인', '회원 수정', '회원 삭제']);
  await cond(d, '답장 받을 메모'); m = await msg(id); assert.ok((await coach(S1, { op: 'tmemo', act: 'reply', id, at: m.at, was: '', text: '네' })).ok);
  v = await mine(); assert.strictEqual(v.st, 'seen'); assert.strictEqual((await cancel(v.sent)).error, 'MEMO_SEEN');
  assert.strictEqual((await call({ op: 'mcancel', token: tok, date: '어제', sent: '' })).error, 'BAD_DATE');
  assert.strictEqual(await strip(), before);
});
// 이력이 있는 메모는 취소해도 문서가 남아서, 늦게 온 확인은 '바뀐 것 없음'(n 0)이 돼요
test('확인과 취소가 동시에 와도 한쪽만 돼요', async () => {
  const d = dAdd(today, -1), id = C1 + '_' + d; await cond(d, '동시에'); const m = await msg(id);
  const [a, b] = await Promise.all([call({ op: 'mcancel', token: tok, date: d, sent: m.at }), coach(S1, { op: 'tmemo', act: 'confirm', id, at: m.at })]);
  assert.strictEqual([a.ok, b.ok && b.n === 1].filter(Boolean).length, 1, JSON.stringify([a, b]));
});
