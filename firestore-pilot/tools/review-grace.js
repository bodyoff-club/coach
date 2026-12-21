'use strict';
// [검수 전용] 검수 센터(review)에 회원앱 유예 시험용 가상 회원 2명을 만들어요 (12-21)
//   rv_grace1 '검수 유예중'     — 수강권 만료 2일 전 → 유예 중 (기본 ~만료 + 센터 유예일)  → '유예 종료일 변경' 버튼
//   rv_grace2 '검수 유예지남'   — 수강권 만료 10일 전 → 유예 지나 자동 정지            → '유예 재설정' 버튼
//   다시 실행하면 같은 ID 로 덮어써서 처음 상태로 돌아가요 (유예 지정 기록도 지워요). 다른 센터는 건드리지 않아요.
//   에뮬레이터: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node tools/review-grace.js <프로젝트ID>
//   실제(검수 센터만): node tools/review-grace.js bodyoff-team --real
const path = require('path');
const F = path.join(__dirname, '..', 'functions');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { Platform } = require(path.join(F, 'gasrt', 'platform'));
const argv = process.argv.slice(2), REAL = argv.includes('--real'), project = argv.filter(a => !a.startsWith('--'))[0];
if (!project || project === 'bodyoff-club' || (project === 'bodyoff-team' && !REAL && !process.env.FIRESTORE_EMULATOR_HOST)) { console.error('프로젝트 ID 를 적어 주세요. bodyoff-team 은 --real 을 붙여야 해요 (검수 센터 review 만 바꿔요)'); process.exit(1); }
const CENTER = 'review';
const db = getFirestore(initializeApp({ projectId: project }));
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
(async () => {
  const cdoc = await db.collection('centers').doc(CENTER).get();
  if (!cdoc.exists) throw new Error('검수 센터(review)가 없어요');
  const P = new Platform(db, { gasDir: path.join(F, 'gas') });
  await P.config();
  const c = await P.center(CENTER);
  if (!c || !c.eng) throw new Error('검수 센터 엔진을 열지 못했어요');
  const run = async (fn, args) => (await c.eng.handle(null, 'RUN', { fn, args })).result;
  const now = new Date().toISOString();
  const M = [['rv_grace1', '검수 유예중', D(-2)], ['rv_grace2', '검수 유예지남', D(-10)]];
  await run('applyOps_', ['clients', M.map(([id, name]) => ({ op: 'put', id, data: { name, owner: 'admin', type: '웰니스러버', createdAt: T, memo: '회원앱 유예 검수용 가상 회원' } }))]);
  await run('applyOps_', ['passes', M.map(([id, , end]) => ({ op: 'put', id: 'P_' + id, data: { clientId: id, regular: 10, service: 0, cost: 500000, paid: D(-60), start: D(-60), end, startMode: 'date', from: D(-60), used0: { regular: 0, service: 0 }, coach: 'admin', gen: 1, by: 'admin', createdAt: now, log: [{ act: 'add', by: 'admin', at: now, memo: '검수 준비' }] } }))]);
  await run('applyOps_', ['appstate', M.map(([id]) => ({ op: 'delete', id }))]).catch(() => null);   // 다시 실행 = 처음 상태
  for (const [id] of M) await run('accessTrack_', [id, '검수 준비', 'auto']);
  await run('bumpCols_', [['clients', 'passes', 'appstate']]);
  for (const [id, name] of M) { const a = await run('accessOf_', [id]); console.log(name + ' (' + id + '): ' + a.st + ' · 수강 종료 ' + a.end + ' · 유예 종료 ' + a.graceEnd); }
  process.exit(0);
})().catch(e => { console.error('실패: ' + e.message); process.exit(1); });
