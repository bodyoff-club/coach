'use strict';
// 2단계: 복제본 → Firestore (센터 1곳). 먼저 에뮬레이터에서, 실제 프로젝트는 진우님 승인 뒤에만.
//   에뮬레이터: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node import.js --project demo-bodyoff --source 복제본.xlsx [옵션]
//   옵션 --center bodyoff        센터 ID (먼저 tools/center.js create 로 만들어 둬요)
//        --props props.json      운영 스크립트 속성 중 옮길 것 (SECRET = 회원앱 로그인 유지, VAPID… = 앱 알림 유지)
//        --exclude exclude.json  ["회원ID", …] 가상·테스트 회원
//        --trial staff1          이 슬롯 회원을 대표의 상담 회원으로
//        --wipe                  센터의 기존 데이터를 지우고 새로 (최종 전환 직전 다시 가져올 때). 센터 설정·비밀번호는 그대로
//        --dry                   쓰지 않고 건수만
const fs = require('fs');
const path = require('path');
const F = path.join(__dirname, '..', '..', 'functions');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { Engine2, MEMBER_COLS, dateOf, enc, kstToday } = require(path.join(F, 'gasrt', 'engine2'));
const { readSource, parseTabs, memberOf } = require('./lib');
const { transform } = require('./transform');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d; };
const BLOCK_PROPS = /^(V_|SEQ$|VER$|SSID$)/;

async function run(o) {
  const project = o.project, C = o.center || 'bodyoff';
  if (!project) throw new Error('--project 가 필요해요');
  if (!process.env.FIRESTORE_EMULATOR_HOST && !o.real) throw new Error('실제 프로젝트에 쓰려면 --real 을 붙여야 해요 (진우님 승인 후에만)');
  if (['bodyoff-club'].includes(project)) throw new Error('회원앱 호스팅 프로젝트에는 쓰지 않아요');
  const db = o.db || getFirestore(initializeApp({ projectId: project }, 'mig' + Date.now()));
  const src = o.sourceData || await readSource(o.source);
  const parsed = parseTabs(src);
  if (parsed.problems.length && !o.force) throw new Error('복제본에 문제 ' + parsed.problems.length + '건 (inventory.js 로 확인). 그래도 진행하려면 --force');
  if (parsed.unknown.length && !o.force) throw new Error('모르는 탭: ' + parsed.unknown.map(u => u.title).join(', ') + ' (연결할 곳을 정한 뒤 --force)');
  const today = kstToday();
  const { cols, report } = transform(parsed.cols, { exclude: o.exclude || [], trialSlot: o.trial || '', today });
  const counts = {}; Object.keys(cols).forEach(c => { counts[c] = cols[c].length; });
  if (o.dry) return { dry: true, counts, report, problems: parsed.problems.length };

  const root = db.collection('centers').doc(C);
  if (!(await root.get()).exists) throw new Error('센터 ' + C + ' 가 없어요. 먼저 tools/center.js create 로 만들어 주세요');
  const propsRef = root.collection('meta').doc('props');
  const cur = (await propsRef.get()).data() || {};
  if (Object.keys(cur.mv || {}).length && !o.wipe) throw new Error('센터에 이미 데이터가 있어요. 다시 가져오려면 --wipe');
  if (o.wipe) for (const sc of await root.listCollections()) { if (sc.id === 'private' || sc.id === 'usage' || sc.id === 'meta') continue; await db.recursiveDelete(sc); }

  const eng = new Engine2(db, { center: C, gasDir: path.join(F, 'gas'), slotPasses: {} });
  const now = new Date().toISOString(), stamp = Date.now().toString(36) + '-mig', seq = '1';
  const bw = db.bulkWriter(); bw.onWriteError(e => e.failedAttempts < 5);
  const bundles = new Map();   // 회원 → rows Map(탭 → Map(id → {j,d}))
  Object.keys(cols).forEach(col => cols[col].forEach(r => {
    const j = JSON.stringify(r.o);
    if (MEMBER_COLS.includes(col)) {
      const m = memberOf(col, r.id, r.o) || '_none', d = dateOf(col, r.id, r.o);
      bw.set(root.collection('members').doc(enc(m)).collection('recs').doc(enc(col + '~' + r.id)), { c: C, col, id: r.id, j, d, u: now });
      if (!bundles.has(m)) bundles.set(m, new Map());
      const b = bundles.get(m); if (!b.has(col)) b.set(col, new Map()); b.get(col).set(r.id, { j, d });
    } else {
      const doc = { c: C, id: r.id, j, u: now };
      if (col === 'creds') doc.no = String(r.o.memberNo || '').toLowerCase();
      bw.set(root.collection('g_' + col).doc(enc(r.id)), doc);
    }
  }));
  // 회원 묶음 (최근 기간 기록을 문서 1개로) — 운영 엔진과 같은 함수로 만들어요
  (cols.clients || []).forEach(c => { if (!bundles.has(c.id)) bundles.set(c.id, new Map()); });
  const mv = {};
  bundles.forEach((rows, cid) => {
    if (cid === '_none') return;
    const b = eng.bundleOf(cid, today, rows);
    bw.set(root.collection('members').doc(enc(cid)), { c: C, j: b.j, lf: b.lf, v: seq, u: now, fz: {} });
    mv[cid] = seq;
  });
  await bw.close();
  const extra = {}; Object.keys(o.props || {}).forEach(k => { if (!BLOCK_PROPS.test(k)) extra[k] = String(o.props[k]); });
  const p = Object.assign({}, o.wipe ? {} : (cur.p || {}), extra, { SEQ: seq, VER: stamp });
  Object.keys(cols).forEach(col => { p['V_' + col] = stamp; });
  ['clients', 'creds', 'leads', 'staff', 'notices', 'bookings', 'agenda', 'settings', 'exercises', 'pushsubs'].forEach(col => { p['V_' + col] = stamp; });
  await propsRef.set({ p, mv });
  const rec = { at: now, file: path.basename(src.file || ''), sha256: src.sha256 || '', counts, excluded: report.excluded, trial: report.trial, by: 'tools/migrate/import.js' };
  await root.collection('meta').doc('migration').set(rec);
  return Object.assign({ ok: true, members: Object.keys(mv).length }, rec);
}

if (require.main === module) {
  (async () => {
    const readJ = f => f ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
    const r = await run({ project: arg('project'), center: arg('center', 'bodyoff'), source: arg('source'), props: readJ(arg('props')), exclude: readJ(arg('exclude')) || [], trial: arg('trial', ''), wipe: !!arg('wipe'), dry: !!arg('dry'), force: !!arg('force'), real: !!arg('real') });
    console.log(JSON.stringify(r, null, 2)); process.exit(0);
  })().catch(e => { console.error('멈췄어요:', e.message || e); process.exit(1); });
}
module.exports = { run };
