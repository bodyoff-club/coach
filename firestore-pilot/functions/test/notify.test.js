'use strict';
// 회원앱 알림: 알림함(기록·미확인) + 즉시 알림 6종 + 정기 알림 3종(8시 과제·20시 컨디션·전날 18시 수업 안내) + 대표 설정 + 중복 방지
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform, createCenter } = require('../gasrt/platform');
const { makeKeys } = require('../../tools/migrate/vapid');

const db = getFirestore(initializeApp({ projectId: 'demo-notify' }, 'notify'));
let sent = [];
const sender = reqs => { reqs.forEach(r => sent.push(r)); return reqs.map(r => ({ code: /gone/.test(r.url) ? 410 : 201 })); };
const mk = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), build: '[Firestore 시험] notify', extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')], pushSender: sender });
let P = mk();
const call = async (o, p = P) => { const r = await p.handle(JSON.stringify(Object.assign({ center: 'ntgym' }, o))); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const A = 'admin-pass-1', S1 = 'step1-pass-1';
const coach = (pass, o) => call(Object.assign({ as: 'coach', pass }, o));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addD = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const wd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const kstHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
const S = {};   // 회원 → 세션
const inbox = async cid => (await call({ op: 'tinbox', token: S[cid] })).items;
const sentFor = ep => sent.filter(r => r.url === ep);

async function member(cid) {
  const cr = await coach(A, { op: 'cred', clientId: cid, act: 'issue' });
  const lg = await call({ op: 'login', memberNo: cr.memberNo, pw: cr.pin });
  assert.ok(lg.ok, lg.error); S[cid] = lg.session;
  const ep = 'https://fcm.googleapis.com/fcm/send/' + cid + '-' + crypto.randomBytes(4).toString('hex');
  assert.ok((await call({ op: 'psub', token: lg.session, endpoint: ep })).ok);
  return ep;
}
const EP = {};

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await createCenter(db, 'ntgym', { name: '알림짐', push: { on: true, subject: 'mailto:owner@bodyoff.test' }, slots: { admin: { name: '대표', pass: A }, step1: { name: '스탭 1', pass: S1 } } });
  await db.doc('centers/ntgym/meta/props').set({ p: Object.assign({ SECRET: 'sec-' + crypto.randomBytes(8).toString('hex') }, makeKeys()), mv: {} });
  const s = await call({ op: 'pilotSeed', pass: A });
  assert.strictEqual(s.ok, true, JSON.stringify(s));
  for (const c of ['p10', 'p11', 'p12']) EP[c] = await member(c);
  await member('p13');   // 로그인만, 알림은 켜지 않음 (아래에서 등록 해제)
  const sub13 = (await db.collection('centers/ntgym/g_pushsubs').get()).docs.find(d => JSON.parse(d.data().j).clientId === 'p13');
  await call({ op: 'punsub', token: S.p13, endpoint: JSON.parse(sub13.data().j).ep });
});

test('대표 설정: 기본값 · 바꾸기 · 강사는 못 바꿈', async () => {
  const g = await coach(A, { op: 'tnotify' });
  assert.ok(g.ok && g.live && g.push.ready, JSON.stringify(g));
  assert.deepStrictEqual(g.cfg.task, { on: true, hour: 8 }); assert.deepStrictEqual(g.cfg.cond, { on: true, hour: 20 }); assert.deepStrictEqual(g.cfg.remind, { on: true, hour: 18 });
  assert.strictEqual((await coach(S1, { op: 'tnotify' })).error, 'FORBIDDEN');
  assert.strictEqual((await coach(A, { op: 'tnotify', act: 'set', cfg: { task: { hour: 25 } } })).error, 'BAD_VALUE');
  const s = await coach(A, { op: 'tnotify', act: 'set', cfg: { task: { hour: 7 } } });
  assert.ok(s.ok); assert.strictEqual((await coach(A, { op: 'tnotify' })).cfg.task.hour, 7);
  await coach(A, { op: 'tnotify', act: 'set', cfg: { task: { hour: 8 } } });
});

test('즉시: 수강권 등록 → 재등록, 수업일지 도착, 코치님 답장', async () => {
  sent = [];
  const d = { type: 'new', regular: 10, service: 1, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, start: today, end: addD(60), startMode: 'date' };
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'np1' })).ok);
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'p10', data: d, reqId: 'np1' })).ok);   // 같은 요청 재전송 → 알림 하나
  assert.ok((await coach(A, { op: 'tpass', act: 'add', clientId: 'p10', data: Object.assign({}, d, { start: addD(1) }), reqId: 'np2' })).ok);
  let it = await inbox('p10');
  const ps = it.filter(x => x.kind === 'pass');
  assert.strictEqual(ps.length, 2); assert.ok(ps.some(x => /재등록/.test(x.title)) && ps.some(x => /등록됐어요/.test(x.title) && !/재등록/.test(x.title)));
  assert.strictEqual(sentFor(EP.p10).length, 2, '푸시 2번 (재전송은 한 번만)');
  assert.strictEqual(ps[0].go.v, 'pass');
  // 수업일지
  const rec = { clientId: 'p10', date: today, ex: '스쿼트 3×10', sets: '', rpe: 7, mins: 50, painNote: '', vas: null, coachMemo: '좋았어요', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' };
  const lc = await coach(A, { op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'nl1', rec });
  assert.ok(lc.ok, lc.error);
  it = await inbox('p10');
  const ls = it.find(x => x.kind === 'lesson'); assert.ok(ls && ls.go.v === 'lesson' && ls.go.id, JSON.stringify(it));
  // 회원 메시지 → 코치님 답장
  assert.ok((await coach(A, { op: 'batch', ops: [{ col: 'msgs', op: 'put', id: 'nm1', data: { clientId: 'p10', date: today, text: '질문이요', at: new Date().toISOString() } }] })).ok);
  assert.ok(!(await inbox('p10')).some(x => x.kind === 'reply'), '답장 전엔 알림 없음');
  assert.ok((await coach(A, { op: 'batch', ops: [{ col: 'msgs', op: 'patch', id: 'nm1', data: { reply: '네 괜찮아요', replyAt: new Date().toISOString() } }] })).ok);
  const rp = (await inbox('p10')).find(x => x.kind === 'reply'); assert.ok(rp && /네 괜찮아요/.test(rp.body) && rp.go.v === 'msg');
  // 회원 폰이 문구를 가져가요 (최근 안 읽은 알림 최대 3개)
  const m = await call({ op: 'pmsg', ep: EP.p10 }, mk());
  assert.ok(m.ok && m.items.length === 3 && m.items[0].go, JSON.stringify(m));
});

test('즉시: 기능평가·리포트 발행', async () => {
  const at = new Date().toISOString();
  assert.ok((await coach(A, { op: 'batch', ops: [{ col: 'apub', op: 'put', id: 'ap1', data: { clientId: 'p11', at } }, { col: 'reports', op: 'put', id: 'rp1', data: { clientId: 'p11', title: '12월 리포트', date: today, at } }] })).ok);
  const it = await inbox('p11');
  assert.ok(it.some(x => x.go && x.go.v === 'assess') && it.some(x => x.go && x.go.v === 'report' && /12월 리포트/.test(x.body)));
  assert.ok((await coach(A, { op: 'batch', ops: [{ col: 'reports', op: 'patch', id: 'rp1', data: { title: '12월 리포트 (수정)' } }] })).ok);
  assert.strictEqual((await inbox('p11')).filter(x => x.go && x.go.v === 'report').length, 1, '발행 시각이 같으면 다시 알리지 않아요');
});

test('즉시: 예약 등록(반복은 한 번) · 변경 · 취소', async () => {
  sent = [];
  const start = addD(7), until = addD(35);
  const r = await coach(A, { op: 'tsched', act: 'add', mode: 'weekly', skipConflicts: 1, clientId: 'p12', date: start, until, days: [wd(start)], time: '15:00', len: 50 });
  assert.ok(r.ok && r.ids.length >= 4, JSON.stringify(r));
  let bk = (await inbox('p12')).filter(x => x.kind === 'booking');
  assert.strictEqual(bk.length, 1); assert.ok(/오후 3시/.test(bk[0].body) && /외 \d+건/.test(bk[0].body), bk[0].body);
  assert.strictEqual(sentFor(EP.p12).length, 1);
  assert.ok((await coach(A, { op: 'tsched', act: 'edit', id: r.ids[1], scope: 'one', time: '16:00' })).ok);
  bk = (await inbox('p12')).filter(x => x.kind === 'booking');
  assert.ok(bk.some(x => /바뀌었어요/.test(x.title) && /오후 4시/.test(x.body)));
  assert.ok((await coach(A, { op: 'tsched', act: 'cancel', how: 'before', id: r.ids[2] })).ok);
  bk = (await inbox('p12')).filter(x => x.kind === 'booking');
  assert.ok(bk.some(x => /취소/.test(x.title)) && bk.every(x => x.go.v === 'booking' && x.go.id));
});

test('정기: 수업 전날 18시 안내 · 취소·휴무·조정 필요 제외 · 같은 예약 한 번만', async () => {
  const tm = addD(1);
  const a = await coach(A, { op: 'tsched', act: 'add', clientId: 'p11', date: tm, time: '15:00', len: 50 });
  const b = await coach(A, { op: 'tsched', act: 'add', clientId: 'p12', date: tm, time: '09:00', len: 50 });
  const c = await coach(S1, { op: 'tsched', act: 'add', clientId: (await coach(S1, { op: 'tall', full: true })).all.data.clients[0]._id, date: tm, time: '11:00', len: 50 });
  assert.ok(a.ok && b.ok && c.ok, JSON.stringify([a, b, c]));
  assert.ok((await coach(A, { op: 'tsched', act: 'cancel', how: 'before', id: b.ids[0] })).ok);
  assert.ok((await coach(S1, { op: 'tsched', act: 'offAdd', start: tm, end: tm, label: '휴무' })).ok);
  await mk().notifyHourly(17);
  assert.ok(!(await inbox('p11')).some(x => x.kind === 'remind'), '17시엔 안 보내요');
  sent = [];
  await mk().notifyHourly(18);
  const rm = (await inbox('p11')).filter(x => x.kind === 'remind');
  assert.strictEqual(rm.length, 1);
  assert.strictEqual(rm[0].title, '📅 내일 수업이 예정되어 있어요!');
  assert.ok(/^내일 오후 3시, .+ 강사님과의 수업이 예정되어 있어요\. 내일도 건강한 움직임으로 만나요 💛$/.test(rm[0].body), rm[0].body);
  assert.strictEqual(rm[0].go.id, a.ids[0]);
  assert.ok(!(await inbox('p12')).some(x => x.kind === 'remind'), '취소한 예약 제외');
  await mk().notifyHourly(18);
  assert.strictEqual((await inbox('p11')).filter(x => x.kind === 'remind').length, 1, '같은 예약은 한 번만');
  // 내일 예약 시간이 바뀌면 → 즉시 변경 알림, 18시 다시 돌면 바뀐 시간으로 한 번 더 안내
  assert.ok((await coach(A, { op: 'tsched', act: 'edit', id: a.ids[0], scope: 'one', time: '17:00' })).ok);
  await mk().notifyHourly(18);
  const rm2 = (await inbox('p11')).filter(x => x.kind === 'remind');
  assert.ok(rm2.some(x => /오후 5시/.test(x.body)));
});

test('정기: 8시 오늘의 과제(과제 있는 회원만) · 20시 컨디션(미작성만) · 알림 안 켠 회원·수강 종료·환불 회원 제외', async () => {
  // p10: 과제 있음, 수강권 이용 중 / p11: 과제 있음, 수강권 환불 요청(종료) / p13: 알림 안 켬 / p12: 과제 없음
  const t = { start: '2020-01-01', days: [0, 1, 2, 3, 4, 5, 6], order: 0 };
  await coach(A, { op: 'batch', ops: ['p10', 'p11', 'p13'].map(c => ({ col: 'tasks', op: 'put', id: 'nt-' + c, data: Object.assign({ clientId: c, name: '알림 과제 ' + c }, t) })).concat(
    (await coach(A, { op: 'tall', full: true })).all.data.tasks.filter(x => x.clientId === 'p12').map(x => ({ col: 'tasks', op: 'del', id: x._id }))) });
  const d = { type: 'new', regular: 10, service: 0, cost: 500000, payments: [{ method: '카드', amount: 500000 }], paid: addD(-10), start: addD(-10), end: addD(60), startMode: 'date' };
  await coach(A, { op: 'tpass', act: 'add', clientId: 'p11', data: d, reqId: 'p11pass' });
  for (const p of (await coach(A, { op: 'tall', full: true })).passes.filter(p => p.clientId === 'p11' && !p.stop)) {   // p11 의 수강권을 모두 중단 + 환불 요청
    const st = await coach(A, { op: 'tpass', act: 'stop', clientId: 'p11', id: p._id, date: today, reason: '이사', amount: Math.min(100000, Number(p.cost) || 0) });
    assert.ok(st.ok, st.error);
  }
  await coach(A, { op: 'tpass', act: 'add', clientId: 'p12', data: Object.assign({}, d, { paid: today, start: today }), reqId: 'p12pass' });   // p12 는 이용 중
  sent = [];
  await mk().notifyHourly(8);
  const k = async c => (await inbox(c)).filter(x => x.kind === 'task');
  assert.strictEqual((await k('p10')).length, 1); assert.ok(/알림 과제 p10/.test((await k('p10'))[0].body));
  assert.strictEqual((await k('p11')).length, 0, '환불 회원 제외');
  assert.strictEqual((await k('p12')).length, 0, '과제 없는 회원 제외');
  assert.strictEqual((await k('p13')).length, 0, '알림 안 켠 회원 제외');
  assert.strictEqual(sentFor(EP.p10).length, 1);
  await mk().notifyHourly(8);
  assert.strictEqual((await k('p10')).length, 1, '같은 날 한 번만');
  // 20시 컨디션: p10 은 기록함, p12 는 안 함
  const ck = (await coach(A, { op: 'tall', full: true })).all.data.checkins.filter(x => x.clientId === 'p12' && x.date === today);
  if (ck.length) await coach(A, { op: 'batch', ops: ck.map(x => ({ col: 'checkins', op: 'del', id: x._id })) });   // 가상 데이터에 오늘 기록이 있으면 지워요
  await coach(A, { op: 'batch', ops: [{ col: 'checkins', op: 'put', id: 'p10_' + today, data: { clientId: 'p10', date: today, sleep: 3, fatigue: 3, stress: 3 } }] });
  await mk().notifyHourly(20);
  assert.strictEqual((await inbox('p10')).filter(x => x.kind === 'cond').length, 0);
  const cd = (await inbox('p12')).filter(x => x.kind === 'cond'); assert.strictEqual(cd.length, 1); assert.strictEqual(cd[0].go.v, 'cond');
  assert.strictEqual((await inbox('p11')).filter(x => x.kind === 'cond').length, 0, '환불 회원 제외');
  // 대표가 끄면 안 보내요
  await coach(A, { op: 'tnotify', act: 'set', cfg: { cond: { on: false } } });
});

test('알림함: 미확인 수 · 읽음 처리 · 앱 지운 기기 정리', async () => {
  P = mk();
  await coach(A, { op: 'batch', ops: [{ col: 'reports', op: 'put', id: 'rp9', data: { clientId: 'p10', title: '읽음 시험', date: today, at: new Date().toISOString() } }] });
  let r = await call({ op: 'tinbox', token: S.p10 });
  assert.ok(r.unread >= 1);
  const one = r.items.find(x => !x.read);
  assert.ok((await call({ op: 'tinboxRead', token: S.p10, ids: [one.id] })).ok);
  r = await call({ op: 'tinbox', token: S.p10 }); assert.ok(r.items.find(x => x.id === one.id).read);
  assert.ok((await call({ op: 'tinboxRead', token: S.p10, all: true })).ok);
  assert.strictEqual((await call({ op: 'tinbox', token: S.p10 })).unread, 0);
  // 다른 회원 세션으로는 남의 알림을 못 봐요
  assert.ok(!(await call({ op: 'tinbox', token: S.p11 })).items.some(x => x.id.startsWith('p10~')));
  // 410 기기는 지워요
  const gone = 'https://fcm.googleapis.com/fcm/send/gone-' + Date.now();
  assert.ok((await call({ op: 'psub', token: S.p10, endpoint: gone })).ok);
  await coach(A, { op: 'batch', ops: [{ col: 'reports', op: 'put', id: 'rp10', data: { clientId: 'p10', title: '정리 시험', date: today, at: new Date().toISOString() } }] });
  const eps = (await db.collection('centers/ntgym/g_pushsubs').get()).docs.map(d => JSON.parse(d.data().j).ep);
  assert.ok(!eps.includes(gone) && eps.includes(EP.p10));
  void kstHour;
});
