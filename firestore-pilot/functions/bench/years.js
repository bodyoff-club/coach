'use strict';
// 3년·5년 누적 기록: 회원 묶음 문서 크기, 대표·강사 조회, 회원 상세, 회원 전체 기록, 회원앱 첫 요청
//   사용: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node bench/years.js [회원 수=100]
//   + 묶음 문서 한계 넘는 회원(긴 메모 수업 2년) → 원본에서 기간으로 읽는 길이 맞게 동작하는지
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2, kstToday, addDays } = require('../gasrt/engine2');
const { generate, writeNew } = require('./gen');
if (!process.env.FIRESTORE_EMULATOR_HOST) { console.error('에뮬레이터 주소가 필요해요'); process.exit(1); }
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1', step3: 'step3PW1' };
const opts = { center: 'main', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[Firestore 시험] years' };
const db = getFirestore(initializeApp({ projectId: 'demo-bench-years' }, 'y'));
const today = kstToday();
async function wipe() { for (const c of await db.listCollections()) await db.recursiveDelete(c); }
async function call(e, body) { const r = await e.handle(JSON.stringify(body)); const s = typeof r.result === 'string' ? r.result : JSON.stringify(r.result); return { o: JSON.parse(s), t: r.t, kb: Math.round(Buffer.byteLength(s) / 102.4) / 10, gzKb: Math.round(zlib.gzipSync(s, { level: 5 }).length / 102.4) / 10 }; }
const coach = (e, slot, o) => call(e, Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const row = x => ({ ms: x.t.total, reads: x.t.reads, kb: x.kb, gzKb: x.gzKb, ok: x.o.ok !== false ? true : x.o.error });

async function bundleStats() {
  const s = await db.collection('centers').doc('main').collection('members').get();
  const sz = []; let none = 0; s.forEach(d => { const j = d.data().j; if (j == null) none++; else sz.push(Buffer.byteLength(j)); });
  sz.sort((a, b) => a - b);
  return { members: s.size, avgKB: Math.round(sz.reduce((a, b) => a + b, 0) / sz.length / 102.4) / 10, maxKB: Math.round(sz[sz.length - 1] / 102.4) / 10, overLimit: none };
}
async function run(N, Y) {
  await wipe();
  const data = generate(N, today, Y);
  const docs = [...data.members.values()].reduce((a, M) => a + Object.values(M).reduce((b, l) => b + l.length, 0), 0) + data.global.passes.length + N;
  let t0 = Date.now(); await writeNew(db, data, 'main', new Engine2(db, opts), today); console.log('  ' + Y + '년 데이터 ' + docs + '건 쓰기', Date.now() - t0, 'ms');
  const out = { years: Y, members: N, docs, perMember: Math.round(docs / N), bundle: await bundleStats() };
  let e = new Engine2(db, opts);
  out.coldAdminLite = row(await coach(e, 'admin', { op: 'tall', full: true, lite: 1 }));
  out.coldAdminFull = row(await coach(new Engine2(db, opts), 'admin', { op: 'tall', full: true }));
  out.detail = row(await coach(e, 'admin', { op: 'tall', full: true, detail: 1, clientId: 'b0001' }));
  const hh = await e.memberHistory({ as: 'coach', pass: PASS.staff2, clientId: 'b0001' });
  out.memberAllYears = { ms: hh.t.total, reads: hh.t.reads, records: Object.values(hh.data).reduce((a, l) => a + l.length, 0), lessons: (hh.data.training || []).length };
  const hy = await e.memberHistory({ as: 'coach', pass: PASS.staff2, clientId: 'b0001', from: addDays(today, -365) });
  out.memberLastYear = { ms: hy.t.total, reads: hy.t.reads };
  const cr = (await coach(e, 'admin', { op: 'cred', clientId: 'b0002', act: 'issue' })).o;
  const lg = (await call(e, { op: 'login', memberNo: cr.memberNo, pw: cr.pin })).o;
  out.coldMemberApp = row(await call(new Engine2(db, opts), { op: 'tlessons', token: lg.session }));
  // 사용 끝난 오래된 수강권 사용 횟수(확정값)가 수업 기록과 맞는지: b0001 첫 수강권 = 24회 모두 사용
  const t = (await coach(new Engine2(db, opts), 'admin', { op: 'tall', full: true, detail: 1, clientId: 'b0001' })).o;
  const first = (t.passes || []).filter(p => p.clientId === 'b0001').sort((a, b) => String(a.start).localeCompare(String(b.start)))[0];
  out.oldestPassUsed = first && first.usage ? first.usage.used : null;
  return out;
}
// 묶음 문서 한계(900KB) 넘는 회원: 2년 내내 매일 수업 + 긴 메모 → 묶음 없이 원본에서 기간으로 읽기
async function overLimit() {
  await wipe();
  const data = generate(3, today, 1);
  const M = data.members.get('b0001');
  M.training = []; for (let d = -700; d <= -1; d++) { const date = addDays(today, d); M.training.push(['b0001_' + date, { clientId: 'b0001', date, ex: '긴 기록 '.repeat(200), status: '진행', kind: '정규 PT', use: '차감', salary: '인정', coach: 'step1', passId: 'BPlong' }]); }
  data.global.passes.push(['BPlong', { clientId: 'b0001', type: 'new', regular: 800, service: 0, cost: 1000, payments: [{ method: '카드', amount: 1000 }], method: '카드', paid: addDays(today, -700), start: addDays(today, -700), end: addDays(today, 60), from: addDays(today, -700), used0: { regular: 0, service: 0 }, coach: 'step1', gen: 1, by: 'admin', createdAt: addDays(today, -700) + 'T09:00:00.000Z' }]);
  await writeNew(db, data, 'main', new Engine2(db, opts), today);
  const b = (await db.collection('centers').doc('main').collection('members').doc('b0001').get()).data();
  const e = new Engine2(db, opts), x = await coach(e, 'admin', { op: 'tall', full: true, detail: 1, clientId: 'b0001' });
  const tr = (x.o.all.data.training || []).filter(r => r.clientId === 'b0001').length;
  const p = (x.o.passes || []).find(q => q._id === 'BPlong');
  // 저장도 되는지 (묶음 없이 원본에 쓰기)
  const rec = { clientId: 'b0001', date: today, ex: '오늘', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' };
  const w = await coach(e, 'admin', { op: 'tlesson', act: 'complete', clientId: 'b0001', id: '', draftId: '', reqId: 'big1', rec });
  const after = (await coach(new Engine2(db, opts), 'admin', { op: 'tall', full: true, detail: 1, clientId: 'b0001' })).o;
  const p2 = (after.passes || []).find(q => q._id === 'BPlong');
  return { bundleNull: b.j == null, rawMB: Math.round(M.training.reduce((a, r) => a + JSON.stringify(r[1]).length, 0) / 1048576 * 10) / 10, readMs: x.t.total, reads: x.t.reads, lessonsLoaded: tr, passUsed: p && p.usage.used, saveOk: w.o.ok, saveErr: w.o.error, saveDetail: w.o.detail, usedAfterSave: p2 && p2.usage.used };
}
(async () => {
  const N = Number(process.argv[2]) || 100, res = { today, N, runs: [] };
  const YS = (process.env.YEARS || '1,3,5').split(',').map(Number).filter(Boolean);
  for (const Y of YS) { const r = await run(N, Y); console.log(JSON.stringify(r)); res.runs.push(r); }
  res.overLimit = await overLimit(); console.log('한계 넘는 회원', JSON.stringify(res.overLimit));
  await wipe();
  fs.writeFileSync(path.join(__dirname, 'years-' + today + '.json'), JSON.stringify(res, null, 1));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
