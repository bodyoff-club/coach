// E2E 용 로컬 서버: 정적 파일(빌드된 TEAM) + /api (Engine2, 에뮬레이터 demo-pc)
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
const F = require('path').join(__dirname, '..', '..', 'functions');
const path = require('path'), http = require('http'), fs = require('fs');
const R = require('module').createRequire(F + '/index.js');
const { initializeApp } = R('firebase-admin/app');
const { getFirestore } = R('firebase-admin/firestore');
const { Engine2 } = require(F + '/gasrt/engine2');
const { Engine } = require(F + '/gasrt/engine');   // GAS=1: 기존 Apps Script 와 같은 응답(바뀐 회원만·요약 없음)으로 시험
const db = getFirestore(initializeApp({ projectId: process.env.PROJ || 'demo-pc' }));
const PASS = { admin: 'adminPW1', step1: 'step1PW1', staff2: 'staff2PW1', staff1: 'staff1PW1' };
const E = new (process.env.GAS ? Engine : Engine2)(db, { center: 'bodyoff', gasDir: F + '/gas', slotPasses: PASS, extra: [F + '/gasrt/seed-pilot.js'] });
const ROOT = process.argv[2];
const LOG = [];
let SEED = null;
E.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [{ pass: PASS.admin }] }).then(async r => {
  // PAY_FROM=YYYY-MM: 시험용 정산 시작 월 (payroll cfg 문서). 운영 서버에는 이 경로가 없어요
  if (process.env.PAY_FROM) { await E.handle(null, 'RUN', { fn: 'applyOps_', args: ['payroll', [{ op: 'put', id: 'cfg', data: { kind: 'cfg', from: process.env.PAY_FROM } }]] }); await E.handle(null, 'RUN', { fn: 'bumpCols_', args: [['payroll']] }); }
  SEED = r.result; console.log('seeded');
}, e => console.log('seed fail', e));
http.createServer(async (req, res) => {
  if (req.url.startsWith('/api')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    let b = ''; for await (const ch of req) b += ch;
    try { const r = await E.handle(b); const txt = typeof r.result === 'string' ? r.result : JSON.stringify(r.result); let q = {}; try { q = JSON.parse(b); } catch (e) {} LOG.push({ op: q.op + (q.act ? ':' + q.act : ''), since: q.since, lite: q.lite, detail: q.detail, kb: +(txt.length / 1024).toFixed(1) }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(txt); }
    catch (e) { res.writeHead(200); res.end(JSON.stringify({ ok: false, error: String(e.message) })); }
    return;
  }
  if (req.url === '/seed') { res.end(JSON.stringify(SEED)); return; }
  if (req.url === '/log') { res.end(JSON.stringify(LOG.splice(0))); return; }
  let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(d); });
}).listen(8090, () => console.log('up'));
