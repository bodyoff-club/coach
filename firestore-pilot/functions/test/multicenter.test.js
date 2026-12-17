'use strict';
// [멀티센터 동시 운영] 센터 3곳 × 서버 2대에서 동시에 수업 완료·수강권 등록·재전송·조회 → 센터끼리 섞이지 않고, 중복 차감 없고, 순번·사용량이 센터별로 따로 (에뮬레이터 프로젝트 demo-multi)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');

const db = getFirestore(initializeApp({ projectId: 'demo-multi' }, 'multi'));
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] multi', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });
const S = [mk(), mk()];   // 서버 2대
const C = ['gym-a', 'gym-b', 'gym-c'];
const PW = c => ({ admin: c + '-admin-1', step1: c + '-step1-1', staff2: c + '-staff2-1', staff1: c + '-staff1-1' });
const call = async (o, p) => { const r = await p.handle(JSON.stringify(o)); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const coach = (c, slot, o, p = S[0]) => call(Object.assign({ as: 'coach', center: c, pass: PW(c)[slot] }, o), p);
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const rec = (c, cid, date) => ({ clientId: cid, date, ex: c + ' 동시 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' });
const owner = {};

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await db.collection('platform').doc('config').set({ serviceName: 'BODY OFF', defaultCenter: 'gym-a', v: '1', libV: '1' });
  for (const c of C) {
    const p = PW(c);
    await createCenter(db, c, { name: c, slots: { admin: { name: '대표', pass: p.admin }, staff1: { name: '체험PT', pass: p.staff1 }, step1: { name: '스탭 1', pass: p.step1 }, staff2: { name: '스탭 2', pass: p.staff2 } } });
    const s = await S[0].handle(JSON.stringify({ op: 'pilotSeed', center: c, pass: p.admin }));
    assert.strictEqual(s.result.ok, true, c);
    owner[c] = {}; (await coach(c, 'admin', { op: 'tall', full: true })).all.data.clients.forEach(x => { owner[c][x._id] = x.owner || 'admin'; });
  }
});

test('센터 3곳 × 서버 2대 동시 요청 48건 → 모두 저장, 센터끼리 섞이지 않음, 같은 수업 재전송은 1건', async () => {
  const jobs = [];
  C.forEach((c, ci) => {
    ['p01', 'p02', 'p03', 'p05', 'p06', 'p07', 'p09', 'p10', 'p11', 'p13'].forEach((cid, k) => {
      const o = { op: 'tlesson', act: 'complete', clientId: cid, id: '', draftId: '', reqId: c + '-' + cid, rec: rec(c, cid, today) };
      jobs.push(coach(c, owner[c][cid], o, S[k % 2]));
      if (k < 3) jobs.push(coach(c, owner[c][cid], o, S[(k + 1) % 2]));   // 같은 요청 재전송 (다른 서버)
    });
    ['p14', 'p15'].forEach((cid, k) => jobs.push(coach(c, 'admin', { op: 'tpass', act: 'add', clientId: cid, reqId: c + '-pass-' + cid, data: { type: 'new', regular: 10, service: 1, cost: 500000, payments: [{ method: '카드', amount: 500000 }], paid: today, startMode: 'date', start: today, end: addD(90) } }, S[(k + ci) % 2])));
    jobs.push(coach(c, 'admin', { op: 'tall', full: true, lite: 1 }, S[ci % 2]));
  });
  const res = await Promise.all(jobs);
  res.forEach((r, i) => assert.ok(r.ok, i + ' ' + r.error));
  assert.strictEqual(res.length, 48);
  for (const c of C) {
    const t = await coach(c, 'admin', { op: 'tall', full: true }, S[1]);
    const mine = t.all.data.training.filter(r => r.date === today);
    assert.strictEqual(mine.length, 10, c + ' 오늘 수업 10건');
    assert.ok(mine.every(r => r.ex === c + ' 동시 수업'), c + ' 다른 센터 수업이 섞이면 안 돼요');
    assert.strictEqual(t.passes.filter(p => p.paid === today && p.regular === 10 && p.service === 1).length, 2, c + ' 새 수강권 2장');
    // 중복 차감 없음: 오늘 수업마다 수강권 1개에만, 1번씩
    const ids = t.passes.flatMap(p => (p.usage && p.usage.ids) || []);
    mine.forEach(r => assert.strictEqual(ids.filter(x => x === r._id).length, t.passes.some(p => p.clientId === r.clientId) ? 1 : 0, c + ' ' + r.clientId + ' 차감 1회 (수강권 없는 회원은 차감 대기)'));
  }
});

test('순번(SEQ)·바뀐 회원·사용량은 센터마다 따로', async () => {
  const seqs = {};
  for (const c of C) seqs[c] = (await coach(c, 'admin', { op: 'tall', full: true }, S[0])).seq;
  // gym-b 에만 저장 → gym-a·gym-c 순번은 그대로, gym-a 의 since 조회는 빈 변화
  const w = await coach('gym-b', 'admin', { op: 'batch', ops: [{ col: 'notes', op: 'put', id: 'mb1', data: { clientId: 'p20', date: today, text: 'B 메모' } }] }, S[1]);
  assert.ok(w.ok, w.error);
  const a2 = await coach('gym-a', 'admin', { op: 'tall', full: true }, S[1]), b2 = await coach('gym-b', 'admin', { op: 'tall', full: true }, S[0]), c2 = await coach('gym-c', 'admin', { op: 'tall', full: true }, S[1]);
  assert.strictEqual(a2.seq, seqs['gym-a']); assert.strictEqual(c2.seq, seqs['gym-c']); assert.ok(b2.seq > seqs['gym-b']);
  const da = await coach('gym-a', 'admin', { op: 'tall', full: true, vers: a2.vers, since: a2.seq }, S[0]);
  assert.ok(da.partial && (!da.delta || da.delta.members.length === 0), 'gym-a 는 바뀐 회원 없음');
  assert.ok(!(a2.all.data.notes || []).some(n => n._id === 'mb1') && (b2.all.data.notes || []).some(n => n._id === 'mb1'));
  await S[0].flush(true); await S[1].flush(true);
  const mo = today.slice(0, 7);
  for (const c of C) { const u = (await db.collection('centers').doc(c).collection('usage').doc(mo).get()).data(); assert.ok(u && u.req > 0 && u.reads > 0 && u.writes > 0, c + ' 사용량 ' + JSON.stringify(u)); }
});
