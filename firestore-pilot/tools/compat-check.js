// 예전 서버 코드 vs 새 서버 코드를 같은 데이터(에뮬레이터에 가져온 운영 백업)로 돌려서 정산·수업 상태가 어떻게 달라지는지 비교 (읽기만, 이름 출력 없음)
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node tools/compat-check.js <예전 functions 폴더> <새 functions 폴더> --project demo-compat [--center bodyoff] [--months 2026-11,2026-12]
//   운영 프로젝트에는 연결하지 않아요 (에뮬레이터 필수)
const path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
if (!process.env.FIRESTORE_EMULATOR_HOST) { console.log('에뮬레이터에서만 돌려요 (FIRESTORE_EMULATOR_HOST)'); process.exit(2); }
const [OLD, NEW] = process.argv.slice(2, 4).map(p => path.resolve(p));
const R = require('module').createRequire(NEW + '/index.js');
const { initializeApp } = R('firebase-admin/app'); const { getFirestore } = R('firebase-admin/firestore');
const db = getFirestore(initializeApp({ projectId: arg('project', 'demo-compat') }));
const center = arg('center', 'bodyoff');
const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const months = String(arg('months', '')).split(',').filter(Boolean);
if (!months.length) { const m = kst.slice(0, 7), p = new Date(Date.parse(m + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 7); months.push(p, m); }

async function run(dir) {
  const { Engine2 } = require(dir + '/gasrt/engine2');
  const eng = new Engine2(db, { center, gasDir: dir + '/gas', slotPasses: {}, extra: [] });
  const R = async (fn, args) => (await eng.handle(null, 'RUN', { fn, args })).result;
  await R('payFrom_', []);   // 데이터 불러오기
  const out = { pay: {} };
  for (const ym of months) {
    let rows; try { rows = await R('payMonth_', [ym]); } catch (e) { out.pay[ym] = { error: String(e.message || e) }; continue; }
    out.pay[ym] = rows.map(a => {
      const keys = {}; a.logs.forEach(l => (l.review || []).forEach(y => { const k = y.k.split(':')[0]; keys[k] = (keys[k] || 0) + 1; }));
      return { slot: a.slot, gen: a.gen, lessons: a.logs.length, total: a.total, amount: a.pay.total, issues: a.pay.issues.length, missing: a.missing.length, pending: a.pending || 0, review: keys, ack: a.ack ? (a.ack.valid ? 'valid' : 'invalid:' + (a.ack.why || '')) : '' };
    });
  }
  return out;
}
(async () => {
  const a = await run(OLD), b = await run(NEW);
  for (const ym of months) {
    console.log('■ ' + ym + ' 정산 (강사별: 수업 건수 / 인정 횟수 / 세전 / 기준 문제 / 미작성 / 집계 예정 / 확인필요 종류 / 강사 확인)');
    const key = x => x.slot + '~' + x.gen, A = {}, B = {};
    (Array.isArray(a.pay[ym]) ? a.pay[ym] : []).forEach(x => { A[key(x)] = x; });
    (Array.isArray(b.pay[ym]) ? b.pay[ym] : []).forEach(x => { B[key(x)] = x; });
    if (!Array.isArray(a.pay[ym]) || !Array.isArray(b.pay[ym])) console.log('  오류', JSON.stringify(a.pay[ym].error || ''), JSON.stringify(b.pay[ym].error || ''));
    new Set(Object.keys(A).concat(Object.keys(B))).forEach(k => {
      const x = A[k] || {}, y = B[k] || {}, f = o => [o.lessons, o.total, o.amount, o.issues, o.missing, o.pending, JSON.stringify(o.review || {}), o.ack].join(' / ');
      console.log('  ' + k + '\n    예전 ' + f(x) + '\n    새것 ' + f(y) + (f(x) === f(y) ? '  (같음)' : '  ← 다름'));
    });
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
