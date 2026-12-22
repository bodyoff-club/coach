'use strict';
// [멀티센터] 플랫폼 층: 요청을 센터별 엔진(Engine2)으로 나눠 보내요.
//
// Firestore 구조
//   platform/config                 { serviceName, urls:{team,club}, defaultCenter, hosts:{도메인→센터ID}, moved:{옛 도메인→{to,note}}, v }
//   platform/private                { auth:{salt,hash} }  ← 플랫폼 총관리자 (화면은 추후)
//   platform/config/lib_exercises/* { id, j }              ← 공통 운동 라이브러리 (읽기 전용, 센터 화면엔 pub~ID 로 보여요)
//   centers/{centerId}              { centerId, name, status, brand:{logo,character,colors}, urls:{team,club}, slots:{자리→{name,on}}, createdAt, v }
//   centers/{centerId}/private/auth { slots:{자리→{salt,hash}} }  ← 강사·대표 비밀번호 (해시만, 화면으로 나가지 않아요)
//   centers/{centerId}/meta/props, g_*, members/*  ← 센터 데이터 (Engine2)
//   centers/{centerId}/usage/{YYYY-MM} { req, reads, writes, days:{DD:{req,reads,writes}}, ops:{작업:{n,reads}} }  ← 센터별 사용량 (10분에 한 번 이하로 더해요)
//   centers/{centerId}/meta/props.p.CV  = 센터 문서 v 와 같은 값. 비밀번호·강사 사용 여부·센터 상태가 바뀌면 같이 바뀌어요
//                                         → 서버는 요청마다 어차피 읽는 이 문서로 '센터 설정이 바뀌었나'를 확인해요 (센터 문서를 30초마다 다시 읽지 않아요)
//
// 권한 4단계
//   플랫폼 총관리자: 센터 목록·상태·사용량만 (회원·수업·결제 같은 센터 데이터는 읽는 길이 없어요)
//   센터 대표(admin 자리) / 강사(그 외 자리): 자기 센터 엔진만, 비밀번호는 센터마다 따로
//   회원: 회원앱 세션(센터마다 다른 비밀 키로 서명) → 다른 센터 서버에선 무효
const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { Engine2 } = require('./engine2');

const CENTER_ID = /^[a-z][a-z0-9-]{2,29}$/;
// [12-18 읽기 줄이기] 플랫폼 설정은 5분, 센터 문서는 10분 기억. 센터 설정 변경(비밀번호·강사 중지·상태)은 props.CV 로 바로 알아채요
const CFG_TTL = 300000, CENTER_TTL = 600000, FLUSH_MS = 600000;
// 정기 알림 기본 시각 (notify.js NOTIFY_DEF_ 와 같아야 해요. test/reads.test.js 가 확인해요)
const NOTIFY_HOURS = { task: 8, cond: 20, remind: 18 };
const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
const hashPass = pw => { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: scrypt(pw, salt) }; };
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const month = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
const dayOf = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(8, 10);
// 센터 문서(v)를 바꿀 때 함께: props.p.CV = 같은 v (트랜잭션 tx 또는 batch 에 넣어요)
function touchCv(w, db, cid, v) { w.set(db.collection('centers').doc(cid).collection('meta').doc('props'), { p: { CV: v } }, { merge: true }); }

// [12-18 진우님] 자리 이름 = 대표 / 강사 1 · 강사 2 … (예전 '스탭2'·'스탭 3' 은 같은 번호의 '강사 N'). 화면에는 강사가 등록한 이름이 먼저 보여요 (TeamApp staff.alias)
//   자리 문서: slots.{코드} = { name, on, no?(강사 번호), reg?(대표가 등록한 자리), temp?(대표가 정한 임시 비밀번호 → 첫 로그인 때 변경 안내) }
const SLOT_OPS = { tslots: 1, tslotPass: 1, tslotAdd: 1, tmypass: 1, tslotOrder: 1 };
const ALIAS = /^[가-힣A-Za-z0-9 ]{1,10}$/;
function slotNo(k, d) {
  if (k === 'admin' || !d) return 0;
  if (d.no === 0) return 0;   // 0 = 번호 없는 빈 자리 (등록 안 한 예비 자리)
  if (Number.isInteger(d.no) && d.no > 0) return d.no;
  const m = /^(?:스탭|스태프|강사)\s*(\d{1,3})$/.exec(String(d.name || '').trim());
  return m ? Number(m[1]) : 0;
}
function slotLabel(k, d) { const n = slotNo(k, d); return k === 'admin' ? '대표' : n ? '강사 ' + n : d && d.no === 0 ? '빈 자리' : String((d && d.name) || k).slice(0, 20); }
function normDefs(defs) {
  if (!defs) return null;
  const out = {};
  Object.keys(defs).forEach(k => { const d = defs[k] || {}, name = slotLabel(k, d); out[k] = Object.assign({}, d, { name, old: d.name && d.name !== name ? String(d.name) : '' }); });
  return out;
}

class Platform {
  // opts: gasDir, extra, build, legacySlots(첫 센터용 예전 비밀값, 선택)
  constructor(db, opts) {
    this.db = db; this.opts = opts;
    this.cfgRef = db.collection('platform').doc('config');
    this.cache = new Map();     // 센터 → { at, doc, auth, eng, key }
    this.passOk = new Map();    // 센터|비번 해시 → { slot, at }  (요청마다 scrypt 하지 않게 10분 기억)
    this.fails = new Map();     // 센터 → { m, n }  (틀린 비밀번호 10분 20회 넘으면 잠시 잠금)
    this.cfg = null; this.cfgAt = 0; this.lib = new Map(); this.libV = null;
    this.flushAt = Date.now();
    this.pr = new Map();        // 센터 → 플랫폼 층이 읽은 문서 수 (센터 문서·비밀번호·props·알림 설정) — 사용량 집계용
    this.cfgReads = 0;          // 플랫폼 설정 읽기
    this.ops = new Map();       // 센터 → { 작업: { n, reads } } (10분마다 사용량 문서에 더해요)
  }
  pread(cid, n) { this.pr.set(cid, (this.pr.get(cid) || 0) + (n == null ? 1 : n)); }
  opAdd(cid, op, reads) {
    const k = /^[a-z][a-zA-Z0-9]{0,15}$/.test(String(op || '')) ? String(op) : 'other';
    if (!this.ops.has(cid)) this.ops.set(cid, {});
    const m = this.ops.get(cid), x = m[k] || (m[k] = { n: 0, reads: 0 }); x.n++; x.reads += Math.max(0, Number(reads) || 0);
  }

  async config() {
    if (this.cfg && Date.now() - this.cfgAt < CFG_TTL) return this.cfg;
    const s = await this.cfgRef.get(); this.cfgAt = Date.now(); this.cfgReads++;
    this.cfg = Object.assign({ serviceName: 'BODY OFF', urls: {}, defaultCenter: 'bodyoff', hosts: {}, moved: {}, v: '0' }, s.exists ? s.data() : {});
    const du = {}; Object.keys(this.opts.defaultUrls || {}).forEach(k => { if (this.opts.defaultUrls[k]) du[k] = this.opts.defaultUrls[k]; });
    this.cfg.urls = Object.assign(du, this.cfg.urls || {});   // 주소는 코드가 아니라 설정에서 (플랫폼 기본 → 센터별 덮어쓰기)
    if (this.libV !== (this.cfg.libV || '0')) {   // 공통 라이브러리는 버전이 바뀔 때만 다시 받아요
      const q = await this.cfgRef.collection('lib_exercises').get(); this.cfgReads += Math.max(1, q.size);
      const m = new Map(); q.forEach(d => { const x = d.data(); m.set('pub~' + x.id, x.j); });
      this.lib = m; this.libV = this.cfg.libV || '0';
    }
    return this.cfg;
  }

  resolveCenter(req, host) {
    const c = this.cfg || {};
    const id = String((req && req.center) || (host && c.hosts && c.hosts[host]) || c.defaultCenter || 'bodyoff');
    return CENTER_ID.test(id) ? id : '';
  }

  async center(cid, force) {
    const hit = this.cache.get(cid);
    if (!force && hit && Date.now() - hit.at < CENTER_TTL) return hit;
    const ref = this.db.collection('centers').doc(cid);
    const [d, a] = await this.db.getAll(ref, ref.collection('private').doc('auth')); this.pread(cid, 2);
    let doc = d.exists ? d.data() : null, auth = a.exists ? a.data() : null;
    // 첫 센터(바디오프짐)를 아직 등록하지 않았으면 예전 비밀값(SLOT_PASSES)으로 동작해요
    if (!doc && cid === (this.cfg && this.cfg.defaultCenter || 'bodyoff') && this.opts.legacySlots) doc = { centerId: cid, name: '바디오프짐', status: 'active', slots: null, legacy: true, v: '0' };
    if (!doc) { this.cache.set(cid, { at: Date.now(), doc: null }); return this.cache.get(cid); }
    const key = (doc.v || '0') + '|' + (this.cfg.v || '0');
    let eng = hit && hit.key === key ? hit.eng : null;
    if (!eng) {
      // 엔진 안의 .gs 는 '내부 비밀번호'만 알아요. 사람이 입력한 비밀번호는 여기서 해시로 확인한 뒤 바꿔 넣어요
      // 내부 비밀번호는 '비밀번호 해시'에서 만들어요: 같은 비밀번호면 늘 같고(권한 발급 때 '이전 강사 비밀번호 그대로' 확인용), 바뀌면 달라져요.
      // 비밀번호를 아직 정하지 않은 자리(비활성 강사 계정)는 빈 값 → 로그인할 수 없어요
      const internal = {}; const defs = normDefs(doc.slots || null);
      Object.keys(defs || this.opts.legacySlots || {}).forEach(k => {
        if (doc.legacy) { internal[k] = this.opts.legacySlots[k] ? crypto.createHash('sha256').update('int|' + k + '|' + this.opts.legacySlots[k]).digest('base64url').slice(0, 24) : ''; return; }
        const h = auth && auth.slots && auth.slots[k];
        internal[k] = h && h.hash && defs[k].on !== false ? crypto.createHash('sha256').update('int|' + cid + '|' + k + '|' + h.salt + '|' + h.hash).digest('base64url').slice(0, 24) : '';
      });
      const urls = Object.assign({}, this.cfg.urls || {}, doc.urls || {});
      eng = new Engine2(this.db, {
        center: cid, gasDir: this.opts.gasDir, extra: this.opts.extra, build: this.opts.build,
        slotPasses: internal, slotDefs: defs || undefined,
        customerSite: urls.club || '', coachSite: urls.team || '',
        pushSender: this.opts.pushSender,   // 시험에서만 가짜 발송기를 넣어요
        push: doc.push ? { on: doc.push.on === true, subject: String(doc.push.subject || '') } : undefined,
        common: () => this.lib
      });
      eng.internal = internal;
      if (hit && hit.eng) { eng.g = hit.eng.g; eng.m = hit.eng.m; }   // 설정만 바뀐 경우 읽어 둔 데이터는 그대로 써요
    }
    const out = { at: Date.now(), doc, auth, eng, key };
    this.cache.set(cid, out); return out;
  }

  // 사람이 입력한 비밀번호 → 자리(slot). 틀리면 ''
  checkPass(cid, c, pass) {
    const p = String(pass || ''); if (p.length < 4 || p.length > 100) return '';
    const k = cid + '|' + (c.doc.v || '0') + '|' + crypto.createHash('sha256').update(p).digest('hex');   // 비밀번호를 바꾸면(v 변경) 예전 비밀번호 기억도 바로 무효
    const hit = this.passOk.get(k);
    if (hit && Date.now() - hit.at < 600000 && c.eng.internal[hit.slot]) return hit.slot;
    let found = '';
    if (c.doc.legacy) Object.keys(this.opts.legacySlots || {}).forEach(s => { const v = String(this.opts.legacySlots[s] || ''); if (v && same(crypto.createHash('sha256').update(v).digest('hex'), crypto.createHash('sha256').update(p).digest('hex')) && !found) found = s; });
    else Object.keys((c.auth && c.auth.slots) || {}).forEach(s => { const h = c.auth.slots[s]; if (h && h.salt && c.eng.internal[s] && same(scrypt(p, h.salt), h.hash) && !found) found = s; });
    if (found) { this.passOk.set(k, { slot: found, at: Date.now() }); if (this.passOk.size > 2000) this.passOk.clear(); }
    return found;
  }
  locked(cid) { const f = this.fails.get(cid), m = Math.floor(Date.now() / 600000); return !!(f && f.m === m && f.n >= 20); }
  failed(cid) { const m = Math.floor(Date.now() / 600000), f = this.fails.get(cid); if (!f || f.m !== m) this.fails.set(cid, { m, n: 1 }); else f.n++; }

  // 공개 정보: 서비스명·센터명·로고·색상·주소 (비밀번호·회원 정보 없음). 화면이 나중에 이걸로 브랜드를 바꿔요
  brand(cfg, c, host) {
    const urls = Object.assign({}, cfg.urls || {}, c.doc.urls || {});
    return { ok: true, service: cfg.serviceName, center: { id: c.doc.centerId, name: c.doc.name, brand: c.doc.brand || {} }, urls, moved: (host && cfg.moved && cfg.moved[host]) || null };
  }

  async handle(body, ctx = {}) {
    let req = null; try { req = JSON.parse(body); } catch (e) { req = null; }
    if (!req || typeof req !== 'object') return { result: { ok: false, error: 'BAD_REQ' }, t: {} };
    const cfg = await this.config();
    if (req.op === 'platform') return ctx.forceCenter ? { result: { ok: false, error: 'BAD_OP' }, t: {} } : { result: await this.platformOp(req), t: {} };
    const cid = ctx.forceCenter || this.resolveCenter(req, ctx.host);   // forceCenter = 검수 전용 서버(apirc): 요청·주소와 관계없이 검수 센터만
    let c = cid ? await this.center(cid) : { doc: null };
    const gate = () => !c.doc || c.doc.status === 'closed' ? 'NO_CENTER' : c.doc.status === 'paused' ? 'CENTER_PAUSED' : '';
    if (!c.doc || c.doc.status === 'closed') return { result: { ok: false, error: 'NO_CENTER' }, t: {} };
    if (req.op === 'brand') return { result: this.brand(cfg, c, ctx.host), t: {} };
    if (c.doc.status === 'paused') return { result: { ok: false, error: 'CENTER_PAUSED' }, t: {} };
    const coachReq = req.as === 'coach' || req.op === 'pilotSeed';
    let sendBody = body, slot = '', pre = null;
    // [12-18] 센터 설정이 바뀌었는지: 엔진이 어차피 읽는 props 문서를 먼저 읽어 CV(=센터 문서 v)를 비교해요.
    //   다르면 센터 문서·비밀번호를 바로 다시 읽어요 → 비밀번호 변경·강사 비활성·센터 중지가 캐시 때문에 늦게 반영되지 않아요. 읽은 props 는 엔진이 그대로 써요(추가 읽기 없음)
    const fresh = async () => {
      if (c.doc.legacy) return;
      pre = await c.eng.propsRef.get(); this.pread(cid);
      const cv = pre.exists && pre.data().p ? pre.data().p.CV : null;
      if (cv && cv !== c.doc.v) c = await this.center(cid, true);
    };
    if (coachReq) {
      if (this.locked(cid)) return { result: { ok: false, error: 'LOCKED' }, t: {} };
      slot = this.checkPass(cid, c, req.pass);
      if (!slot) {   // 틀렸어도 다른 곳에서 막 바꾼 새 비밀번호일 수 있어요 → 바뀌었으면 새로 읽고 한 번 더 (틀린 비밀번호는 10분 20번까지라 읽기가 늘지 않아요)
        await fresh(); if (gate()) return { result: { ok: false, error: gate() }, t: {} };
        slot = this.checkPass(cid, c, req.pass);
        if (!slot) { this.failed(cid); return { result: { ok: false, error: 'BAD_PASS' }, t: {} }; }
      } else {
        await fresh(); if (gate()) return { result: { ok: false, error: gate() }, t: {} };
        slot = this.checkPass(cid, c, req.pass);   // 새로 읽었으면 새 정보로 다시 확인 (예전 비밀번호·비활성 강사 거절)
        if (!slot) { this.failed(cid); return { result: { ok: false, error: 'BAD_PASS' }, t: {} }; }
      }
    } else { await fresh(); if (gate()) return { result: { ok: false, error: gate() }, t: {} }; }
    if (coachReq) {
      const r2 = Object.assign({}, req, { pass: c.eng.internal[slot] }); delete r2.center;
      sendBody = JSON.stringify(r2);
      if (req.op === 'pilotSeed') { const r = await c.eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [r2] }); await this.flush(); return r; }
      if (req.op === 'tmember') { const out = await c.eng.memberHistory(r2); this.opAdd(cid, 'tmember', out && out.t && out.t.reads); await this.flush(); return { result: out, t: {} }; }
      if (SLOT_OPS[req.op]) { const out = await this.slotOp(cid, c, slot, req); if (out && out.error === 'PASS_TAKEN') this.failed(cid); return { result: out, t: {} }; }
    }
    const r = await c.eng.handle(sendBody, 'POST', { pre });
    this.opAdd(cid, req.op, ((r && r.t && r.t.reads) || 0) + (pre ? 1 : 0));
    await this.flush();
    // [12-18] 대표가 정한 임시 비밀번호로 들어왔으면 화면에 '비밀번호 변경' 안내를 띄우게 표시해요 (로그인·새로고침 응답에만)
    const sd = req.as === 'coach' && (req.op === 'tall' || req.op === 'all') && slot && c.doc.slots && c.doc.slots[slot];
    if (sd && sd.temp && r && r.result) { const o = typeof r.result === 'string' ? JSON.parse(r.result) : r.result; if (o && typeof o === 'object') { o.mustChangePass = true; r.result = o; } }
    return r;
  }

  // 강사 계정(자리) 관리. 비밀번호는 해시로만 저장하고, 화면에는 '설정됨/비어 있음'만 보여요 (대표도 강사 비밀번호를 볼 수 없어요)
  //   tslots                               (대표) 등록한 강사만: [{ code, label(강사 N), name(표시 이름), on, hasPass, temp, stopped, members, … }] + hidden(안 쓰는 빈 자리 수)
  //   tslotAdd  { name, newPass }          (대표) ＋ 강사 추가: 다음 번호 '강사 N' 자리를 새로 만들고 임시 비밀번호·이름을 정해요
  //   tslotPass { code, newPass, name? }   (대표) 임시 비밀번호 설정·초기화 (비밀번호 분실). 그 강사는 다음 로그인 때 새 비밀번호로 바꾸라는 안내를 받아요
  //   tmypass   { cur, newPass }           (본인) 현재 비밀번호 확인 → 새 비밀번호. 임시 비밀번호 표시도 지워요
  async slotOp(cid, c, slot, req) {
    if (c.doc.legacy) return { ok: false, error: 'LEGACY' };
    const defs = normDefs(c.doc.slots || {}), raw = c.doc.slots || {}, ref = this.db.collection('centers').doc(cid);
    const hasPass = k => !!(c.auth && c.auth.slots && c.auth.slots[k] && c.auth.slots[k].hash);
    const taken = (np, except) => Object.keys((c.auth && c.auth.slots) || {}).filter(k => k !== except && defs[k] && defs[k].on !== false).some(k => { const h = c.auth.slots[k]; return h && h.salt && same(scrypt(np, h.salt), h.hash); });   // 비밀번호만으로 누구인지 정해서, 다른 강사와 같은 비밀번호는 쓸 수 없어요
    const done = () => { this.cache.delete(cid); [...this.passOk.keys()].forEach(k => { if (k.indexOf(cid + '|') === 0) this.passOk.delete(k); }); };
    const minLen = k => k === 'admin' ? 8 : 6;
    if (req.op === 'tmypass') {
      const np = String(req.newPass || ''), cur = String(req.cur || '');
      if (this.checkPass(cid, c, cur) !== slot) { this.failed(cid); return { ok: false, error: 'BAD_CUR' }; }
      if (np.length < minLen(slot) || np.length > 40) return { ok: false, error: 'PASS_LEN', min: minLen(slot) };
      if (np === cur) return { ok: false, error: 'SAME_PASS' };
      if (taken(np, slot)) return { ok: false, error: 'PASS_TAKEN' };
      const up = { v: Date.now().toString(36) }; up['slots.' + slot + '.temp'] = FieldValue.delete();
      await this.db.runTransaction(async tx => { tx.update(ref, up); touchCv(tx, this.db, cid, up.v); tx.set(ref.collection('private').doc('auth'), { slots: { [slot]: hashPass(np) } }, { merge: true }); });
      done();
      return { ok: true };
    }
    if (slot !== 'admin') return { ok: false, error: 'FORBIDDEN' };
    const infoR = await c.eng.handle(null, 'RUN', { fn: 'teamSlotInfo_', args: [] }).catch(() => null);
    const info = (infoR && infoR.result) || {};
    const shown = k => k === 'admin' || (defs[k] && (defs[k].on !== false || defs[k].reg)) || hasPass(k) || !!(info[k] && (info[k].row || info[k].members || info[k].leads));
    const nameOf = k => (info[k] && info[k].alias) || defs[k].name;
    const nameOk = (name, except) => {
      if (!ALIAS.test(name) || ['나', '전체', '관리자', '대표'].includes(name)) return 'BAD_ALIAS';
      const low = name.toLowerCase();
      if (Object.keys(defs).some(k => k !== except && shown(k) && (nameOf(k).toLowerCase() === low || defs[k].name.toLowerCase() === low))) return 'DUP_ALIAS';
      return '';
    };
    // 이름·색은 TEAM 강사 설정(staff 탭)에 저장해요 → 모든 화면이 같은 이름을 써요
    const staffSet = async (code, o) => {
      const c2 = await this.center(cid);
      const r = await c2.eng.handle(JSON.stringify(Object.assign({ as: 'coach', pass: c2.eng.internal.admin, op: 'tstaff', code }, o)));
      const x = r && (typeof r.result === 'string' ? JSON.parse(r.result) : r.result);
      return x && x.ok ? '' : String((x && x.error) || 'ERR');
    };
    if (req.op === 'tslots') {
      // [12-18 진우님] 보이는 강사는 빈 번호 없이 강사 1, 2, 3 … 순서로. 번호(no)만 바꾸고 내부 자리 코드·담당·기록은 그대로예요.
      //   예전 자리 이름이 사람 이름이었으면(예: '최영기') 그 이름을 등록한 이름으로 옮겨서 화면 이름이 바뀌지 않게 해요
      if (!req._renumbered) {
        const order = Object.keys(defs), teach = order.filter(k => k !== 'admin' && shown(k)).sort((a, b) => (slotNo(a, raw[a]) || 999) - (slotNo(b, raw[b]) || 999) || order.indexOf(a) - order.indexOf(b));
        const up = {};
        teach.forEach((k, i) => { if (raw[k].no !== i + 1) up['slots.' + k + '.no'] = i + 1; });
        order.filter(k => k !== 'admin' && !shown(k)).forEach(k => { if (raw[k].no !== 0) up['slots.' + k + '.no'] = 0; });
        if (Object.keys(up).length) {
          for (const k of teach) { const nm = String(raw[k].name || '').trim(); if (!(info[k] && (info[k].alias || info[k].stopped)) && !slotNo(k, raw[k]) && ALIAS.test(nm)) await staffSet(k, { alias: nm }); }
          up.v = Date.now().toString(36);
          const b = this.db.batch(); b.update(ref, up); touchCv(b, this.db, cid, up.v); await b.commit(); done();
          return this.slotOp(cid, await this.center(cid), slot, Object.assign({}, req, { _renumbered: true }));
        }
      }
      const keys = Object.keys(defs).filter(shown).sort((a, b) => (a === 'admin' ? -1 : b === 'admin' ? 1 : (slotNo(a, defs[a]) || 999) - (slotNo(b, defs[b]) || 999)));
      return { ok: true, hidden: Object.keys(defs).length - keys.length, slots: keys.map(k => { const i = info[k] || {}; return { code: k, label: defs[k].name, name: nameOf(k), on: defs[k].on !== false, hasPass: hasPass(k), temp: !!raw[k].temp, stopped: !!i.stopped, gen: i.gen || 1, members: i.members || 0, leads: i.leads || 0, color: i.color || '' }; }) };
    }
    if (req.op === 'tslotOrder') {
      // [12-22 진우님] 강사 설정에서 손잡이로 끌어 순서 바꾸기 → 강사 번호(no)를 새 순서대로 1, 2, 3 … (대표는 늘 맨 앞)
      //   번호는 화면 순서·'강사 N' 표시에만 써요. 자리 코드·비밀번호·담당 회원·수업·정산 기록은 그대로예요
      const teach = Object.keys(defs).filter(k => k !== 'admin' && shown(k));
      const codes = Array.isArray(req.codes) ? req.codes.map(String) : [];
      if (codes.length !== teach.length || new Set(codes).size !== codes.length || codes.some(k => !teach.includes(k))) return { ok: false, error: 'CHANGED' };   // 그 사이 강사가 추가·변경됨 → 화면을 새로 불러요
      const up = {};
      codes.forEach((k, i) => { if (raw[k].no !== i + 1) up['slots.' + k + '.no'] = i + 1; });
      if (Object.keys(up).length) {
        up.v = Date.now().toString(36);
        const b = this.db.batch(); b.update(ref, up); touchCv(b, this.db, cid, up.v); await b.commit(); done();
      }
      return this.slotOp(cid, await this.center(cid), slot, { op: 'tslots', _renumbered: true });
    }
    const np = String(req.newPass || '');
    if (np.length < 6 || np.length > 40) return { ok: false, error: 'PASS_LEN', min: 6 };
    if (taken(np, req.op === 'tslotPass' ? String(req.code || '') : '')) return { ok: false, error: 'PASS_TAKEN' };
    if (req.op === 'tslotAdd') {
      const name = String(req.name || '').trim(), bad = nameOk(name, '');
      if (bad) return { ok: false, error: bad };
      const no = Math.max(0, ...Object.keys(defs).filter(k => k !== 'admin' && shown(k)).map(k => slotNo(k, defs[k]))) + 1;
      let code = 'k' + no; for (let n = 2; defs[code]; n++) code = 'k' + no + 'x' + n;   // 새 자리 코드 (예전 자리·기록과 겹치지 않아요)
      if (Object.keys(defs).length >= 60) return { ok: false, error: 'TOO_MANY' };
      const up = { v: Date.now().toString(36) }; up['slots.' + code] = { name: '강사 ' + no, no, on: true, reg: true, temp: true, addedAt: new Date().toISOString() };
      await this.db.runTransaction(async tx => { tx.update(ref, up); touchCv(tx, this.db, cid, up.v); tx.set(ref.collection('private').doc('auth'), { slots: { [code]: hashPass(np) } }, { merge: true }); });
      done();
      const used = Object.keys(info).filter(k => info[k] && !info[k].stopped).map(k => info[k].color), PAL = ['#aa91dd', '#68bc98', '#ee9986', '#77bade', '#d481aa', '#88a668', '#7d8fbd'];   // [12-22] 강사 7색 (TeamApp TEAM_PICK_ 와 같음)
      const color = PAL.find(x => !used.includes(x));
      const err = await staffSet(code, Object.assign({ alias: name }, color ? { color } : {}));
      return err ? { ok: true, code, label: '강사 ' + no, warn: err } : { ok: true, code, label: '강사 ' + no };
    }
    if (req.op === 'tslotPass') {
      const code = String(req.code || '');
      if (!defs[code] || code === 'admin') return { ok: false, error: 'BAD_SLOT' };
      const name = req.name != null ? String(req.name).trim() : '';
      if (name) { const bad = nameOk(name, code); if (bad) return { ok: false, error: bad }; }
      const up = { v: Date.now().toString(36) }; up['slots.' + code + '.on'] = true; up['slots.' + code + '.reg'] = true; up['slots.' + code + '.temp'] = true;
      if (!shown(code) || !slotNo(code, raw[code])) up['slots.' + code + '.no'] = Math.max(0, ...Object.keys(defs).filter(k => k !== 'admin' && shown(k)).map(k => slotNo(k, raw[k]))) + 1;   // 숨어 있던 빈 자리를 열면 다음 번호
      await this.db.runTransaction(async tx => { tx.update(ref, up); touchCv(tx, this.db, cid, up.v); tx.set(ref.collection('private').doc('auth'), { slots: { [code]: hashPass(np) } }, { merge: true }); });
      done();
      const err = name && !(info[code] && info[code].stopped) ? await staffSet(code, { alias: name }) : '';
      return err ? { ok: true, warn: err } : { ok: true };
    }
    return { ok: false, error: 'BAD_OP' };
  }

  // 정기 알림: 매시 정각에 불려요(hour = 한국 시각). 앱 푸시를 켠 센터마다 그 센터 설정(오늘의 과제·컨디션·수업 전날 안내 시각)과 맞는 알림만 보내요
  // [12-18 읽기 줄이기]
  //   · 알림 시각이 아닌 시간에는 센터의 알림 설정 문서 1건만 읽고 끝 (예전: 매시간 센터 전체를 읽었어요). 대표가 바꾼 시각도 이 문서로 바로 반영돼요
  //   · 과제(8시)·컨디션(20시) = 앱 푸시를 등록한 회원만, 수업 전날 안내(18시) = 그 회원 + 내일 예약이 있는 회원만 읽어요
  //   · 0시(회원앱 이용 상태·유예기간 자동 처리)는 예전처럼 전체 회원
  //   · push.cron === false 인 센터(검수 센터)는 자동으로 아무것도 하지 않아요. 필요할 때 tools/center.js notify 로 직접 실행
  async notifyHourly(hour) {
    await this.config();
    const q = await this.db.collection('centers').where('status', '==', 'active').get(), done = [];
    this.cfgReads += Math.max(1, q.size);
    for (const d of q.docs) {
      const x = d.data();
      if (x.push && x.push.cron === false) continue;
      if (hour !== 0 && (!x.push || x.push.on !== true)) continue;   // 0시엔 모든 센터 (회원앱 이용 상태 자동 기록)
      const o = await this.notifyCenter(d.id, hour).catch(e => { console.error('notifyHourly', d.id, e); return null; });
      if (o && (o.task || o.cond || o.remind || (o.access && o.access.changed))) done.push(d.id);
    }
    await this.flush(true);
    return done;
  }
  // 이 시각에 할 일: null(없음) | { full } | { task, cond, remind }
  async notifyPlan(cid, hour) {
    if (hour === 0) return { full: true };
    const s = await this.db.collection('centers').doc(cid).collection('g_settings').doc('notify').get(); this.pread(cid);
    let v = {}; try { v = s.exists ? JSON.parse(s.data().j) || {} : {}; } catch (e) { v = {}; }
    const due = k => { const x = v[k] || {}, on = x.on == null ? true : x.on === true, h = Number(x.hour), hr = x.hour != null && h >= 0 && h <= 23 && h === Math.floor(h) ? h : NOTIFY_HOURS[k]; return on && hr === hour; };
    const p = { task: due('task'), cond: due('cond'), remind: due('remind') };
    return p.task || p.cond || p.remind ? p : null;
  }
  // 센터 한 곳의 정기 알림 (자동 실행 · tools/center.js notify 수동 실행 공용)
  async notifyCenter(cid, hour) {
    await this.config();
    const plan = await this.notifyPlan(cid, hour);
    if (!plan) return { skipped: true };
    const c = await this.center(cid);
    if (!c.doc) return { skipped: true };
    const r0 = c.eng.reads;
    const r = await c.eng.handle(null, 'RUN', plan.full ? { fn: 'notifyHourly_', args: [hour] } : { fn: 'notifyHourly_', args: [hour], scope: 'push', remind: !!plan.remind });
    this.opAdd(cid, 'notify', c.eng.reads - r0);
    return r.result || {};
  }
  pushDaily(hour) { return this.notifyHourly(hour); }

  // 센터별 사용량: 메모리에 모았다가 10분에 한 번 이하로 더해요 (요청마다 쓰지 않게. 서버가 꺼질 때도 한 번)
  //   reads = 엔진 + 플랫폼 층(센터 문서·비밀번호·props·알림 설정) 읽기. 날짜별(days)·작업별(ops)도 같은 문서 한 번 쓰기에 같이 넣어요
  async flush(force) {
    if (!force && Date.now() - this.flushAt < FLUSH_MS) return;
    this.flushAt = Date.now();
    const b = this.db.batch(); let n = 0; const day = dayOf(), now = new Date().toISOString(), inc = FieldValue.increment;
    this.cache.forEach((c, cid) => {
      const e = c.eng; if (!e) return;
      const pr = this.pr.get(cid) || 0; this.pr.set(cid, 0);
      const last = e._u || { reqs: 0, reads: 0, writes: 0 }, cur = { reqs: e.reqs, reads: e.reads, writes: e.writesN };
      const d = { req: cur.reqs - last.reqs, reads: cur.reads - last.reads + pr, writes: cur.writes - last.writes };
      const ops = this.ops.get(cid) || {}; this.ops.delete(cid);
      e._u = cur;
      if (!d.req && !d.reads && !d.writes && !Object.keys(ops).length) return;
      n++;
      const up = { req: inc(d.req), reads: inc(d.reads), writes: inc(d.writes), u: now, days: { [day]: { req: inc(d.req), reads: inc(d.reads), writes: inc(d.writes) } }, ops: {} };
      Object.keys(ops).forEach(k => { up.ops[k] = { n: inc(ops[k].n), reads: inc(ops[k].reads) }; });
      b.set(this.db.collection('centers').doc(cid).collection('usage').doc(month()), up, { merge: true });
    });
    // 센터에 속하지 않는 읽기 (플랫폼 설정·정기 알림의 센터 목록)
    this.pr.forEach((v, cid) => { if (v && !this.cache.has(cid)) { this.pr.set(cid, 0); n++; b.set(this.db.collection('centers').doc(cid).collection('usage').doc(month()), { reads: inc(v), u: now, days: { [day]: { reads: inc(v) } } }, { merge: true }); } });
    if (this.cfgReads) { const v = this.cfgReads; this.cfgReads = 0; n++; b.set(this.db.collection('platform').doc('usage-' + month()), { reads: inc(v), u: now, days: { [day]: { reads: inc(v) } } }, { merge: true }); }
    if (n) await b.commit().catch(e => console.error('usage', e));
  }

  // 플랫폼 총관리자: 센터 목록·상태·이번 달 사용량만 (센터 데이터는 보지 않아요)
  async platformOp(req) {
    const s = await this.db.collection('platform').doc('private').get();
    const a = s.exists && s.data().auth;
    if (!a || !same(scrypt(req.pass || '', a.salt), a.hash)) return { ok: false, error: 'BAD_PASS' };
    if (req.act === 'centers') {
      const q = await this.db.collection('centers').get(), mo = month(), out = [];
      for (const d of q.docs) {
        const x = d.data(), u = await d.ref.collection('usage').doc(mo).get();
        out.push({ centerId: d.id, name: x.name, status: x.status, createdAt: x.createdAt, usage: u.exists ? { req: u.data().req, reads: u.data().reads, writes: u.data().writes } : null });
      }
      return { ok: true, month: mo, centers: out };
    }
    if (req.act === 'setStatus') {
      if (!CENTER_ID.test(String(req.centerId || '')) || ['active', 'paused', 'closed'].indexOf(req.status) < 0) return { ok: false, error: 'BAD_VALUE' };
      const v = Date.now().toString(36), b = this.db.batch();
      b.update(this.db.collection('centers').doc(req.centerId), { status: req.status, v }); touchCv(b, this.db, req.centerId, v); await b.commit();
      this.cache.delete(req.centerId);
      return { ok: true };
    }
    return { ok: false, error: 'BAD_OP' };
  }
}

// 새 센터 만들기 (코드 배포 없이 문서만 만들어요). slots: { admin:{name, pass}, coach1:{name, pass}, … }
async function createCenter(db, centerId, o) {
  if (!CENTER_ID.test(String(centerId || ''))) throw new Error('BAD_CENTER_ID');
  const ref = db.collection('centers').doc(centerId);
  // legacy: 기존 운영 비밀번호를 그대로 옮길 때 (4자 이상, 예전 Apps Script 기준). 새 센터는 대표 8자 이상
  const slots = o.slots || {}, min = o.legacy ? 4 : 8;
  if (!slots.admin || String(slots.admin.pass || '').length < min) throw new Error(o.legacy ? 'ADMIN_PASS_4' : 'ADMIN_PASS_8');
  const defs = {}, auth = {};
  Object.keys(slots).forEach(k => {
    if (!/^[a-z][a-z0-9]{0,15}$/.test(k)) throw new Error('BAD_SLOT');
    const pw = String(slots[k].pass || ''), has = pw.length >= 4;
    defs[k] = { name: String(slots[k].name || k).slice(0, 20), on: slots[k].on !== false && has };   // 비밀번호가 없는 자리는 비활성 (대표가 나중에 설정)
    if (has && defs[k].on) auth[k] = hashPass(pw);
  });
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).exists) throw new Error('CENTER_EXISTS');
    const doc = { centerId, name: String(o.name || centerId).slice(0, 40), status: 'active', brand: o.brand || {}, urls: o.urls || {}, slots: defs, createdAt: new Date().toISOString(), v: Date.now().toString(36) };
    if (o.push) doc.push = { on: o.push.on === true, subject: String(o.push.subject || ''), dailyHour: o.push.dailyHour == null ? null : Number(o.push.dailyHour) };
    tx.set(ref, doc);
    tx.set(ref.collection('private').doc('auth'), { slots: auth });
    tx.set(ref.collection('meta').doc('props'), { p: { CV: doc.v }, mv: {} });
  });
  return { ok: true, centerId };
}
async function setPlatformAdmin(db, pass) {
  if (String(pass || '').length < 12) throw new Error('PASS_12');
  await db.collection('platform').doc('private').set({ auth: hashPass(pass) });
}

module.exports = { Platform, createCenter, setPlatformAdmin, hashPass, CENTER_ID, normDefs, slotLabel };
