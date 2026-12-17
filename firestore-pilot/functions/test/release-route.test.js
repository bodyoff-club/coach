'use strict';
// 출시 순서 그대로: 검수 센터(review) + 미리보기 주소 연결 → 실제 센터(bodyoff)와 완전히 분리되는지, hosts:{} 로 연결을 지우면 미리보기가 실제 센터로 가는지
//   tools/center.js 를 실제와 같은 방식으로 실행해요 (에뮬레이터 프로젝트 demo-release)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync } = require('child_process');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Platform } = require('../gasrt/platform');
const fs = require('fs'), os = require('os');
const PROJ = 'demo-release', db = getFirestore(initializeApp({ projectId: PROJ }, 'release'));
const CJ = path.join(__dirname, '..', '..', 'tools', 'center.js');
const center = (...a) => execFileSync('node', [CJ, PROJ, ...a], { env: process.env, encoding: 'utf8' });
const P = () => new Platform(db, { gasDir: path.join(__dirname, '..', 'gas'), extra: [path.join(__dirname, '..', 'gasrt', 'seed-pilot.js')] });   // 설정 캐시(30초) 없이 새로 읽게 매번 새로
const call = async (o, host) => { const r = await P().handle(JSON.stringify(o), { host }); return typeof r.result === 'string' ? JSON.parse(r.result) : r.result; };
const TEAM_RC = 'bodyoff-team--rc-ab12cd34.web.app', CLUB_RC = 'bodyoff-club--rc-ef56gh78.web.app';
const REAL = { admin: { name: '대표', pass: 'real-admin-1' } }, REVIEW = { admin: { name: '대표', pass: 'review-admin-1' }, step1: { name: '스탭1', pass: 'review-step1-1' } };

test.before(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'));
  fs.writeFileSync(dir + '/real.json', JSON.stringify(REAL)); fs.writeFileSync(dir + '/review.json', JSON.stringify(REVIEW));
  center('create', 'review', dir + '/review.json', '검수 센터');
  center('create', 'bodyoff', dir + '/real.json', '바디오프짐', '--legacy');
});

test('미리보기 주소 → 검수 센터, 그 밖 → 실제 센터 · 서로 비밀번호·데이터 분리', async () => {
  const out = center('config', JSON.stringify({ defaultCenter: 'bodyoff', hosts: { [TEAM_RC]: 'review', [CLUB_RC]: 'review' } }));
  assert.match(out, /review/);
  assert.strictEqual((await call({ op: 'brand' }, TEAM_RC)).center.id, 'review');
  assert.strictEqual((await call({ op: 'brand' }, CLUB_RC)).center.id, 'review');
  assert.strictEqual((await call({ op: 'brand' }, 'bodyoff-team.web.app')).center.id, 'bodyoff');
  // 미리보기에서 실제 대표 비밀번호는 안 돼요 · 실제 주소에서 검수 비밀번호는 안 돼요
  assert.strictEqual((await call({ as: 'coach', pass: REAL.admin.pass, op: 'tall' }, TEAM_RC)).error, 'BAD_PASS');
  assert.strictEqual((await call({ as: 'coach', pass: REVIEW.admin.pass, op: 'tall' }, 'bodyoff-team.web.app')).error, 'BAD_PASS');
  // 검수 센터에 가상 회원 → 실제 센터에는 안 보여요
  const s = await call({ op: 'pilotSeed', pass: REVIEW.admin.pass }, TEAM_RC);
  assert.ok(s.ok, JSON.stringify(s));
  const rv = await call({ as: 'coach', pass: REVIEW.admin.pass, op: 'tall', full: true }, TEAM_RC), bo = await call({ as: 'coach', pass: REAL.admin.pass, op: 'tall', full: true }, 'bodyoff-team.web.app');
  assert.ok(rv.all.data.clients.length > 0);
  assert.strictEqual(bo.all.data.clients.length, 0, '실제 센터에 가상 회원이 들어가면 안 돼요');
  assert.strictEqual((await db.collection('centers').doc('bodyoff').collection('g_clients').get()).size, 0);
});

test('hosts:{} → 미리보기 연결이 모두 지워지고 실제 센터로 (기본 센터는 그대로)', async () => {
  center('config', JSON.stringify({ hosts: {} }));
  const cfg = (await db.collection('platform').doc('config').get()).data();
  assert.deepStrictEqual(cfg.hosts, {}, '합치기(merge)로 예전 연결이 남으면 안 돼요');
  assert.strictEqual(cfg.defaultCenter, 'bodyoff');
  assert.strictEqual((await call({ op: 'brand' }, TEAM_RC)).center.id, 'bodyoff');
  assert.ok((await call({ as: 'coach', pass: REAL.admin.pass, op: 'tall' }, TEAM_RC)).ok);
});
