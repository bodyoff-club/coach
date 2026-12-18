'use strict';
// BODY OFF Firestore 시험 서버 (API 유지형)
// 화면(TEAM·CLUB)이 Apps Script /exec 에 보내던 요청을 그대로 받아서, 같은 .gs 코드를 실행하고 Firestore 에 저장해요.
// 개발 프로젝트(bodyoff-dev) 전용이에요. 운영 Apps Script·시트·bodyoff-team·bodyoff-club 은 건드리지 않아요.
const path = require('path');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret, defineString } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const zlib = require('zlib');
const crypto = require('crypto');
const { Platform } = require('./gasrt/platform');   // 센터별 엔진(Engine2)으로 나눠 보내는 플랫폼 층

initializeApp();
const SLOT_PASSES = defineSecret('SLOT_PASSES');                 // {"admin":"…","step1":"…",…} 테스트 비밀번호 (저장소에 넣지 않아요)
const CUSTOMER_SITE = defineString('CUSTOMER_SITE', { default: '' });   // 회원앱 주소 (회원 안내문에 들어가요)
const COACH_SITE = defineString('COACH_SITE', { default: '' });
const BUILD_LABEL = defineString('BUILD_LABEL', { default: '' });   // 점검 화면에 보이는 배포 이름 (운영: release.sh 가 넣어요)
const BUILD_DEFAULT = '[Firestore 시험] 2026-12-17 멀티센터·회원별 읽기';
let BUILD = BUILD_DEFAULT;
const CALC_SRC = fs.readFileSync(path.join(__dirname, 'gas', 'Calc.gs'), 'utf8');
const CALC = { ver: (CALC_SRC.match(/BOG_CALC_VERSION_\s*=\s*'([^']*)'/) || [])[1] || '', hash: crypto.createHash('sha256').update(CALC_SRC).digest('hex').slice(0, 12) };

let platform = null;
function getPlatform() {
  if (platform) return platform;
  try { BUILD = BUILD_LABEL.value() || BUILD_DEFAULT; } catch (e) { BUILD = BUILD_DEFAULT; }
  let slots = null;
  try { slots = JSON.parse(SLOT_PASSES.value() || 'null'); } catch (e) { slots = null; }
  platform = new Platform(getFirestore(), {
    gasDir: path.join(__dirname, 'gas'),
    build: BUILD,
    extra: [path.join(__dirname, 'gasrt', 'seed-pilot.js')],
    legacySlots: slots,   // 첫 센터를 아직 문서로 등록하지 않았을 때만 써요 (tools/center.js 로 등록하면 해시 비밀번호로 바뀌어요)
    defaultUrls: { team: COACH_SITE.value(), club: CUSTOMER_SITE.value() }   // 주소 기본값. platform/config.urls·센터 urls 가 있으면 그게 우선
  });
  return platform;
}

const started = Date.now();
// [12-18] 서버가 꺼질 때(15분 동안 요청 없음 등) 아직 더하지 않은 사용량을 한 번 저장해요 (사용량은 10분에 한 번만 모아서 써요)
process.once('SIGTERM', () => { if (platform) platform.flush(true).catch(() => {}); });
// 비용 보호 ①: 같은 주소(IP)에서 1분에 120번 넘게 오면 잠시 거절해요 (Firestore 를 읽기 전에)
const RATE = new Map(), RATE_MAX = 120;
function tooMany(ip) {
  const now = Date.now(), m = Math.floor(now / 60000), r = RATE.get(ip);
  if (!r || r.m !== m) { RATE.set(ip, { m, n: 1 }); if (RATE.size > 5000) RATE.clear(); return false; }
  return ++r.n > RATE_MAX;
}
// 실제 서버에서 켜질 때 바로 데이터를 받아 둬요 (배포할 때 함수 목록을 읽는 단계에서는 하지 않아요)
if (process.env.K_SERVICE && !process.env.FUNCTIONS_EMULATOR) { try { getPlatform().config().catch(() => {}); } catch (e) { /* 첫 요청 때 다시 해요 */ } }
const handler = forceCenter => async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  const pf = getPlatform();
  if (req.method === 'GET') {   // 점검용: 주소를 열면 버전이 보여요 (비밀번호·센터 데이터는 보이지 않아요)
    res.json({ ok: true, build: BUILD, calc: CALC.ver, calcHash: CALC.hash, centersLoaded: pf.cache.size, upSec: Math.round((Date.now() - started) / 1000), review: forceCenter || undefined });
    return;
  }
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  if (tooMany(ip)) { res.status(429).json({ ok: false, error: 'BUSY' }); return; }
  const body = req.rawBody ? req.rawBody.toString('utf8') : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
  let out;
  try {
    if (body.length > 200000) throw new Error('TOO_BIG');
    let parsed = null; try { parsed = JSON.parse(body); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== 'object') { res.json({ ok: false, error: 'BAD_REQ' }); return; }
    // 비용 보호 ②: 강사 비밀번호는 센터 설정(30초 기억)의 해시로 확인해요. 틀리면 센터 데이터를 읽기 전에 거절, 10분 20회 넘으면 잠시 잠금
    // 센터 찾기: 요청의 center → 화면 주소(도메인) → 기본 센터(바디오프짐)
    let host = ''; try { host = new URL(String(req.headers.origin || '')).hostname; } catch (e) { host = ''; }
    const r = await pf.handle(body, { host, forceCenter }).catch(e => ({ result: { ok: false, error: /^[A-Z_]+$/.test(String(e.message)) ? e.message : 'SERVER' }, t: {} }));
    out = typeof r.result === 'string' ? JSON.parse(r.result) : r.result;
    if (out && typeof out === 'object' && r.t && r.t.total != null) out.t = Object.assign({}, out.t || {}, { gasTotal: out.t && out.t.total, total: r.t.total, db: r.t.db, gas: r.t.gas, tries: r.t.tries });   // total = 서버 전체 처리 시간 (화면의 '서버 처리')
  } catch (e) {
    out = { ok: false, error: e && e.message === 'BUSY' ? 'BUSY' : 'SERVER', detail: String(e && e.message || e).slice(0, 200) };
    console.error(e);
  }
  res.set('Content-Type', 'application/json; charset=utf-8');
  const txt = JSON.stringify(out);
  // 응답이 크면 압축해서 보내요 (브라우저가 알아서 풀어요). JSON 은 보통 1/8~1/10 로 줄어요
  if (txt.length > 8000 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    res.set('Content-Encoding', 'gzip'); res.set('Vary', 'Accept-Encoding');
    res.status(200).send(zlib.gzipSync(Buffer.from(txt, 'utf8'), { level: 5 }));
  } else res.status(200).send(txt);
};
const API_OPTS = { region: 'asia-northeast3', secrets: [SLOT_PASSES], memory: '512MiB', cpu: 1, maxInstances: 1, concurrency: 40, timeoutSeconds: 60 };
exports.api = onRequest(API_OPTS, handler(''));
// [12-18] 검수 전용 서버: 같은 코드지만 검수 센터(review, 가상 회원)만 읽고 써요. 실제 바디오프짐 데이터에는 닿지 않아요.
//   새 서버 코드를 운영(api)보다 먼저 여기에만 배포해서 확인해요: sh release.sh review-server → sh release.sh review
exports.apirc = onRequest(API_OPTS, handler('review'));

// 정기 알림: 매시 정각에 깨어나서, 센터마다 대표 설정(오늘의 과제 8시·컨디션 20시·수업 전날 안내 18시 기본)과 시각이 맞는 알림만 보내요.
// (예전 Apps Script 시간 트리거 대신. push.on 이 아닌 센터는 아무것도 하지 않아요)
exports.pushHourly = onSchedule({ schedule: '0 * * * *', timeZone: 'Asia/Seoul', region: 'asia-northeast3', secrets: [SLOT_PASSES], memory: '512MiB', maxInstances: 1, timeoutSeconds: 120 }, async () => {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  const done = await getPlatform().notifyHourly(hour);
  if (done.length) console.log('notifyHourly', hour, done.join(','));
});
