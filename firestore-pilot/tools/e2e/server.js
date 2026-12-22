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
// PLATFORM=1: 실제 서버와 같은 플랫폼 층(센터 문서·해시 비밀번호·강사 계정 관리 tslots/tslotAdd/tmypass)으로 시험. 예전 운영 자리 이름(스탭1·스탭2·빈 자리) 그대로
let E = new (process.env.GAS ? Engine : Engine2)(db, { center: 'bodyoff', gasDir: F + '/gas', slotPasses: PASS, extra: [F + '/gasrt/seed-pilot.js'] });
if (process.env.PLATFORM) {
  const { Platform, createCenter } = require(F + '/gasrt/platform');
  const P = new Platform(db, { gasDir: F + '/gas', extra: [F + '/gasrt/seed-pilot.js'] });
  const ready = (async () => {
    if (!(await db.doc('centers/bodyoff').get()).exists) {
      await createCenter(db, 'bodyoff', { name: '바디오프짐', legacy: true, slots: { admin: { name: '내 회원', pass: PASS.admin }, staff1: { name: '체험PT', pass: PASS.staff1 }, step1: { name: '스탭1', pass: PASS.step1 }, staff2: { name: '스탭2', pass: PASS.staff2 }, step3: { name: '스탭3', pass: '' }, step4: { name: '스탭4', pass: '' }, step5: { name: '스탭5', pass: '' }, staff3: { name: '예비', on: false } } });
      await db.doc('centers/bodyoff/meta/props').set({ p: { SECRET: 'e2e-' + Date.now() }, mv: {} });
    }
    await P.config();
  })();
  E = { handle: async (b, mode, run) => {
    await ready;
    if (mode === 'RUN' && run.fn === 'pilotSeedHttp_') return P.handle(JSON.stringify({ op: 'pilotSeed', pass: PASS.admin }));
    if (mode === 'RUN') { const c = await P.center('bodyoff'); return c.eng.handle(null, 'RUN', run); }
    return P.handle(b);
  } };
}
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
    try { const r = await E.handle(b); const txt = typeof r.result === 'string' ? r.result : JSON.stringify(r.result); let q = {}; try { q = JSON.parse(b); } catch (e) {} LOG.push({ op: q.op + (q.act ? ':' + q.act : ''), since: q.since, lite: q.lite, detail: q.detail, kb: +(txt.length / 1024).toFixed(1), reads: r.t ? r.t.reads : undefined }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(txt); }
    catch (e) { res.writeHead(200); res.end(JSON.stringify({ ok: false, error: String(e.message) })); }
    return;
  }
  if (req.url === '/run' && req.method === 'POST') {   // 시험 전용: 서버 함수 직접 실행 (지난 날짜 수강권 준비 등). 이 시험 서버에만 있어요
    let b = ''; for await (const ch of req) b += ch;
    try { const q = JSON.parse(b), r = await E.handle(null, 'RUN', { fn: q.fn, args: q.args || [] }); res.end(JSON.stringify({ ok: true, result: r && r.result })); } catch (e) { res.end(JSON.stringify({ ok: false, error: String(e.message) })); }
    return;
  }
  if (req.url === '/seed') { res.end(JSON.stringify(SEED)); return; }
  if (req.url === '/log') { res.end(JSON.stringify(LOG.splice(0))); return; }
  let f = path.join(ROOT, decodeURIComponent(req.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(d); });
}).listen(+process.env.PORT || 8090, () => console.log('up'));
