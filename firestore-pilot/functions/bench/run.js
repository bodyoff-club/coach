'use strict';
// 개선 전(Engine, 전체 로드) vs 개선 후(Engine2, 필요한 회원·기간만) 비교
//   사용: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node --expose-gc bench/run.js 50 100 300 1000
//   결과: bench/result-<날짜>.json
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine } = require('../gasrt/engine');
const { Engine2, kstToday } = require('../gasrt/engine2');
const { generate, writeOld, writeNew } = require('./gen');
if (!process.env.FIRESTORE_EMULATOR_HOST) { console.error('에뮬레이터 주소가 필요해요'); process.exit(1); }

const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1', step3: 'step3PW1' };
const opts = { center: 'main', gasDir: path.join(__dirname, '..', 'gas'), slotPasses: PASS, customerSite: 'https://club.example/', build: '[Firestore 시험] bench' };
const dbOld = getFirestore(initializeApp({ projectId: 'demo-bench-old' }, 'old'));
const dbNew = getFirestore(initializeApp({ projectId: 'demo-bench-new' }, 'new'));
const today = kstToday();
const heap = () => { global.gc && global.gc(); return process.memoryUsage().heapUsed; };
const MB = b => Math.round(b / 1048576 * 10) / 10;

async function wipe(db) { for (const c of await db.listCollections()) await db.recursiveDelete(c); }

async function call(e, body) {
  const r = await e.handle(JSON.stringify(body));
  const s = typeof r.result === 'string' ? r.result : JSON.stringify(r.result);
  return { o: JSON.parse(s), t: r.t, kb: Math.round(Buffer.byteLength(s) / 102.4) / 10, gzKb: Math.round(zlib.gzipSync(s, { level: 5 }).length / 102.4) / 10 };
}
const coach = (e, slot, o) => call(e, Object.assign({ as: 'coach', pass: PASS[slot] }, o));
const row = (x, extra) => Object.assign({ ms: x.t.total, reads: x.t.reads, kb: x.kb, gzKb: x.gzKb, ok: x.o.ok !== false ? true : x.o.error }, extra || {});

async function scenario(E, db, N) {
  const out = {};
  const mk = () => new E(db, opts);
  // 0) (개선 후) 데이터를 옮긴 뒤 첫 실행: 끝난 수강권 사용 횟수를 한 번 확정해 저장 (이후엔 다시 안 읽어요)
  if (E.prototype.shapeOut) { const s0 = await coach(mk(), 'admin', { op: 'tall', full: true, lite: 1 }); out.importSettleOnce = row(s0); }
  // 1) 서버가 막 켜진 상태에서 대표 전체 조회
  let h0 = heap(); let e = mk();
  let x = await coach(e, 'admin', { op: 'tall', full: true });
  out.coldAdminTall = row(x, { heapMB: MB(heap() - h0), clients: x.o.all && x.o.all.data.clients.length, training: x.o.all && x.o.all.data.training.length });
  const vers = x.o.vers;
  // 2) 켜져 있는 서버에서 다시 조회(바뀐 것만)
  x = await coach(e, 'admin', { op: 'tall', full: true, vers }); out.warmAdminPartial = row(x);
  // 3) 수업 완료 및 전송 (담당 강사, 서버 켜진 상태)
  const rec = { clientId: 'b0002', date: today, ex: '스쿼트 3×10', sets: '', rpe: 7, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' };
  x = await coach(e, 'step3', { op: 'tlesson', act: 'complete', clientId: 'b0002', id: '', draftId: '', reqId: 'bench-' + N, rec, vers });
  out.warmLessonComplete = row(x, { leftAfter: x.o.debit && x.o.debit.leftAfter });
  // 3-2) 같은 저장을 '바뀐 회원만' 응답으로 (개선 후 서버만: 가진 순번 since 를 보내요)
  if (E.prototype.shapeOut) {
    const v2 = x.o.sync && x.o.sync.vers, s2 = x.o.sync && x.o.sync.seq;
    const rec2 = Object.assign({}, rec, { clientId: 'b0006', date: today });
    const y = await coach(e, 'step3', { op: 'tlesson', act: 'complete', clientId: 'b0006', id: '', draftId: '', reqId: 'benchd-' + N, rec: rec2, vers: v2, since: s2 });
    out.warmLessonCompleteDelta = row(y, { delta: !!(y.o.sync && y.o.sync.delta) });
    // 4) 수강권 등록 (바뀐 회원만 응답)
    const d = { type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, startMode: 'after', days: 60 };
    const z = await coach(e, 'admin', { op: 'tpass', act: 'add', clientId: 'b0003', data: d, reqId: 'benchp-' + N, vers: y.o.sync.vers, since: y.o.sync.seq, lite: 1 }); out.warmPassAddDelta = row(z, { delta: !!(z.o.sync && z.o.sync.delta) });
    // 4-2) 다른 강사가 저장한 뒤 대표 화면 새로고침 (바뀐 회원만)
    const w = await coach(e, 'admin', { op: 'tall', full: true, vers: z.o.sync.vers, since: z.o.sync.seq, lite: 1 }); out.warmAdminSince = row(w, { members: w.o.delta ? w.o.delta.members.length : 'full' });
    // 4-3) 막 켜진 서버에서 대표 목록 요약(lite) + 회원 1명 상세
    let h1 = heap(); const e2 = mk();
    const lt = await coach(e2, 'admin', { op: 'tall', full: true, lite: 1 }); out.coldAdminLite = row(lt, { heapMB: MB(heap() - h1) });
    out.detail = row(await coach(e2, 'admin', { op: 'tall', full: true, detail: 1, clientId: 'b0004' }));
  } else {
    // 4) 수강권 등록
    const d = { type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '카드', amount: 700000 }], paid: today, startMode: 'after', days: 60 };
    x = await coach(e, 'admin', { op: 'tpass', act: 'add', clientId: 'b0003', data: d, reqId: 'benchp-' + N, vers }); out.warmPassAdd = row(x);
  }
  // 5) 회원번호 발급 후, 막 켜진 서버에서 회원앱 수업일지 목록
  const cr = (await coach(e, 'admin', { op: 'cred', clientId: 'b0002', act: 'issue' })).o;
  const lg = (await call(e, { op: 'login', memberNo: cr.memberNo, pw: cr.pin })).o;
  h0 = heap(); e = mk();
  x = await call(e, { op: 'tlessons', token: lg.session }); out.coldMemberLessons = row(x, { heapMB: MB(heap() - h0), lessons: x.o.lessons && x.o.lessons.length });
  // 6) 막 켜진 서버에서 강사(담당 회원만) 전체 조회
  h0 = heap(); e = mk();
  x = await coach(e, 'step1', { op: 'tall', full: true }); out.coldStaffTall = row(x, { heapMB: MB(heap() - h0), clients: x.o.all && x.o.all.data.clients.length });
  // 7) 회원 1명 1년치 누적 기록 (개선 후만)
  if (e.memberHistory) { const hh = await e.memberHistory({ as: 'coach', pass: PASS.staff2, clientId: 'b0001' }); out.memberYear = hh.ok === false ? { ok: hh.error } : { ms: hh.t.total, reads: hh.t.reads, records: Object.values(hh.data).reduce((a, l) => a + l.length, 0) }; }
  else out.memberYear = { reads: '(전체 로드에 포함)' };
  return out;
}

(async () => {
  const sizes = process.argv.slice(2).map(Number).filter(Boolean);
  const res = { today, sizes: {} };
  for (const N of sizes) {
    const data = generate(N, today);
    const recCount = [...data.members.values()].reduce((a, M) => a + Object.values(M).reduce((b, l) => b + l.length, 0), 0) + data.global.passes.length + N;
    console.log(`\n== 회원 ${N}명, 문서 ${recCount}건`);
    const R = res.sizes[N] = { docs: recCount };
    const ONLY = process.env.ONLY || '';   // 'after' 면 개선 후만 (큰 규모에서 에뮬레이터 메모리 아끼기)
    let prev = {}; try { prev = JSON.parse(fs.readFileSync(path.join(__dirname, 'result-' + today + '.json'), 'utf8')).sizes || {}; } catch (e) { prev = {}; }
    Object.keys(prev).forEach(k => { if (!res.sizes[k]) res.sizes[k] = prev[k]; });
    if (ONLY !== 'after') {
    let t = Date.now(); await wipe(dbOld); const nOld = await writeOld(dbOld, data); console.log('개선 전 데이터', nOld, (Date.now() - t) + 'ms');
    R.before = await scenario(Engine, dbOld, N); console.log('개선 전', JSON.stringify(R.before));
    await wipe(dbOld);
    } else R.before = (prev[N] || {}).before;
    let t = Date.now(); await wipe(dbNew); const nNew = await writeNew(dbNew, data, 'main', new Engine2(dbNew, opts), today); console.log('개선 후 데이터', nNew, (Date.now() - t) + 'ms');
    R.after = await scenario(Engine2, dbNew, N); console.log('개선 후', JSON.stringify(R.after));
    await wipe(dbNew);
    fs.writeFileSync(path.join(__dirname, 'result-' + today + '.json'), JSON.stringify(res, null, 1));
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
