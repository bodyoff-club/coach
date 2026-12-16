'use strict';
// BODY OFF Firestore 시험 서버 (API 유지형)
// 화면(TEAM·CLUB)이 Apps Script /exec 에 보내던 요청을 그대로 받아서, 같은 .gs 코드를 실행하고 Firestore 에 저장해요.
// 개발 프로젝트(bodyoff-dev) 전용이에요. 운영 Apps Script·시트·bodyoff-team·bodyoff-club 은 건드리지 않아요.
const path = require('path');
const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret, defineString } = require('firebase-functions/params');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine } = require('./gasrt/engine');

initializeApp();
const SLOT_PASSES = defineSecret('SLOT_PASSES');                 // {"admin":"…","step1":"…",…} 테스트 비밀번호 (저장소에 넣지 않아요)
const CUSTOMER_SITE = defineString('CUSTOMER_SITE', { default: '' });   // 회원앱 주소 (회원 안내문에 들어가요)
const COACH_SITE = defineString('COACH_SITE', { default: '' });
const BUILD = '[Firestore 시험] 2026-12-16 1차';

let engine = null;
function getEngine() {
  if (engine) return engine;
  let slots = {};
  try { slots = JSON.parse(SLOT_PASSES.value() || '{}'); } catch (e) { slots = {}; }
  engine = new Engine(getFirestore(), {
    gasDir: path.join(__dirname, 'gas'),
    slotPasses: slots,
    customerSite: CUSTOMER_SITE.value(),
    coachSite: COACH_SITE.value(),
    build: BUILD,
    extra: [path.join(__dirname, 'gasrt', 'seed-pilot.js')]
  });
  return engine;
}

const started = Date.now();
// 비용 보호 ①: 같은 주소(IP)에서 1분에 120번 넘게 오면 잠시 거절해요 (Firestore 를 읽기 전에)
const RATE = new Map(), RATE_MAX = 120;
function tooMany(ip) {
  const now = Date.now(), m = Math.floor(now / 60000), r = RATE.get(ip);
  if (!r || r.m !== m) { RATE.set(ip, { m, n: 1 }); if (RATE.size > 5000) RATE.clear(); return false; }
  return ++r.n > RATE_MAX;
}
// 실제 서버에서 켜질 때 바로 데이터를 받아 둬요 (배포할 때 함수 목록을 읽는 단계에서는 하지 않아요)
if (process.env.K_SERVICE && !process.env.FUNCTIONS_EMULATOR) { try { getEngine().warm(); } catch (e) { /* 첫 요청 때 다시 해요 */ } }
exports.api = onRequest({ region: 'asia-northeast3', secrets: [SLOT_PASSES], memory: '512MiB', cpu: 1, maxInstances: 1, concurrency: 40, timeoutSeconds: 60 }, async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  const eng = getEngine();
  if (req.method === 'GET') {   // 점검용: 주소를 열면 버전이 보여요 (비밀번호는 보이지 않아요)
    res.json({ ok: true, build: BUILD, calc: eng.src.calcVer, calcHash: eng.src.calcHash, slots: Object.keys(eng.opts.slotPasses || {}), upSec: Math.round((Date.now() - started) / 1000), loads: eng.stats });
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
    // 비용 보호 ②: 강사 비밀번호가 틀린 요청은 Firestore 를 읽지 않고 바로 거절해요
    const passes = Object.values(eng.opts.slotPasses || {});
    if ((parsed.as === 'coach' || parsed.op === 'pilotSeed') && passes.indexOf(String(parsed.pass || '')) < 0) { res.json({ ok: false, error: 'BAD_PASS' }); return; }
    let r;
    if (parsed && parsed.op === 'pilotSeed') r = await eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [parsed] }).catch(e => ({ result: { ok: false, error: String(e.message || e) }, t: {} }));
    else r = await eng.handle(body);
    out = typeof r.result === 'string' ? JSON.parse(r.result) : r.result;
    if (out && typeof out === 'object') out.t = Object.assign({}, out.t || {}, { gasTotal: out.t && out.t.total, total: r.t.total, db: r.t.db, gas: r.t.gas, tries: r.t.tries });   // total = 서버 전체 처리 시간 (화면의 '서버 처리')
  } catch (e) {
    out = { ok: false, error: e && e.message === 'BUSY' ? 'BUSY' : 'SERVER', detail: String(e && e.message || e).slice(0, 200) };
    console.error(e);
  }
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.status(200).send(JSON.stringify(out));
});
