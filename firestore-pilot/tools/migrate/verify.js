'use strict';
// 3단계: 이전 검증 (복제본 ↔ Firestore). 탭별 건수·문서 내용(해시)·회원별 담당·로그인 색인·서버 조회까지
//   FIRESTORE_EMULATOR_HOST=… node verify.js --project P --source 복제본.xlsx [--center bodyoff] [--exclude exclude.json] [--trial staff1]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readCenter, F } = require('./store');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { Engine2, kstToday } = require(path.join(F, 'gasrt', 'engine2'));
const { readSource, parseTabs, hashJ } = require('./lib');
const { transform } = require('./transform');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : d; };

async function verify(o) {
  const db = o.db || getFirestore(initializeApp({ projectId: o.project }, 'ver' + Date.now())), C = o.center || 'bodyoff';
  const src = o.sourceData || await readSource(o.source);
  const { cols } = transform(parseTabs(src).cols, { exclude: o.exclude || [], trialSlot: o.trial || '', today: kstToday() });
  const got = o.got || await readCenter(db, C), rows = [], bad = [];   // [12-18] 전체 백업이 방금 읽은 내용을 주면 다시 읽지 않아요
  const all = new Set(Object.keys(cols).concat([...Object.keys(got)].filter(c => got[c].size)));
  all.forEach(col => {
    const want = cols[col] || [], g = got[col] || new Map();
    let same = 0, diff = 0, miss = 0;
    want.forEach(r => { const j = g.get(r.id); if (j == null) { miss++; bad.push(col + ' ' + r.id + ' 없음'); } else if (hashJ(JSON.parse(j)) === hashJ(r.o)) same++; else { diff++; bad.push(col + ' ' + r.id + ' 내용 다름'); } });
    const extra = [...g.keys()].filter(id => !want.some(r => r.id === id)).length;
    rows.push({ col, source: want.length, firestore: g.size, same, diff, miss, extra });
  });
  // 회원별 담당·기록 수
  const owners = new Map((cols.clients || []).map(c => [c.id, c.o.owner || 'admin']));
  let ownerBad = 0; (got.clients || new Map()).forEach((j, id) => { if ((JSON.parse(j).owner || 'admin') !== owners.get(id)) ownerBad++; });
  // 서버(엔진)로 실제 조회: 대표 전체 조회 · 회원앱 로그인 유지(세션 서명)
  // [12-18] 읽기 전용: 조회 중 서버가 정리·자동 기록을 하려 해도 운영 데이터에 저장하지 않아요 (readOnly)
  const eng = new Engine2(db, { center: C, gasDir: path.join(F, 'gas'), slotPasses: { admin: '__verify__' }, readOnly: true });
  const tall = JSON.parse((await eng.handle(JSON.stringify({ as: 'coach', pass: '__verify__', op: 'all' }))).result);
  const server = { ok: !!tall.ok, clients: tall.data ? (tall.data.clients || []).length : null, error: tall.error || '' };
  const props = ((await db.collection('centers').doc(C).collection('meta').doc('props').get()).data() || {}).p || {}; eng.reads++;
  let session = '회원 로그인 정보 없음';
  const cr = (cols.creds || [])[0];
  if (cr && props.SECRET) {   // Code.gs makeSession_ 과 같은 방식으로 서명한 로그인 정보가 새 서버에서 열리는지
    const body = Buffer.from(cr.id + '|' + (Math.floor(Date.now() / 1000) + 86400) + '|' + cr.o.v).toString('base64url');
    const tok = 's1.' + body + '.' + crypto.createHmac('sha256', Buffer.from(props.SECRET, 'utf8')).update(Buffer.from(body, 'utf8')).digest('base64url');
    const r = JSON.parse((await eng.handle(JSON.stringify({ token: tok, op: 'view' }))).result);
    session = r && r.ok !== false ? '기존 로그인 유지됨' : '실패 ' + (r && r.error);
  } else if (cr) session = 'SECRET 없음 → 회원은 한 번 다시 로그인해야 해요 (회원번호·비밀번호는 그대로)';
  const reads = (o.got ? 0 : (got.__reads || 0)) + eng.reads;
  return { rows, bad: bad.slice(0, 50), badCount: bad.length, ownerBad, server, session, reads, ok: !bad.length && !ownerBad && server.ok };
}
if (require.main === module) {
  (async () => {
    const readJ = f => f ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
    const r = await verify({ project: arg('project'), center: arg('center', 'bodyoff'), source: arg('source'), exclude: readJ(arg('exclude')) || [], trial: arg('trial', '') });
    console.table(r.rows); console.log('담당 불일치', r.ownerBad, '· 서버 조회', JSON.stringify(r.server), '· 회원앱', r.session);
    if (r.bad.length) console.log('차이:', r.bad.join('\n'));
    console.log(r.ok ? '✅ 일치' : '❌ 차이 있음'); process.exit(r.ok ? 0 : 1);
  })().catch(e => { console.error('멈췄어요:', e.message || e); process.exit(1); });
}
module.exports = { verify };
