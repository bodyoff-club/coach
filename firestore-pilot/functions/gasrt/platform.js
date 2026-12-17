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
//   centers/{centerId}/usage/{YYYY-MM} { req, reads, writes }  ← 센터별 사용량
//
// 권한 4단계
//   플랫폼 총관리자: 센터 목록·상태·사용량만 (회원·수업·결제 같은 센터 데이터는 읽는 길이 없어요)
//   센터 대표(admin 자리) / 강사(그 외 자리): 자기 센터 엔진만, 비밀번호는 센터마다 따로
//   회원: 회원앱 세션(센터마다 다른 비밀 키로 서명) → 다른 센터 서버에선 무효
const crypto = require('crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { Engine2 } = require('./engine2');

const CENTER_ID = /^[a-z][a-z0-9-]{2,29}$/;
const TTL = 30000;
const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
const hashPass = pw => { const salt = crypto.randomBytes(16).toString('hex'); return { salt, hash: scrypt(pw, salt) }; };
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const month = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);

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
  }

  async config() {
    if (this.cfg && Date.now() - this.cfgAt < TTL) return this.cfg;
    const s = await this.cfgRef.get(); this.cfgAt = Date.now();
    this.cfg = Object.assign({ serviceName: 'BODY OFF', urls: {}, defaultCenter: 'bodyoff', hosts: {}, moved: {}, v: '0' }, s.exists ? s.data() : {});
    const du = {}; Object.keys(this.opts.defaultUrls || {}).forEach(k => { if (this.opts.defaultUrls[k]) du[k] = this.opts.defaultUrls[k]; });
    this.cfg.urls = Object.assign(du, this.cfg.urls || {});   // 주소는 코드가 아니라 설정에서 (플랫폼 기본 → 센터별 덮어쓰기)
    if (this.libV !== (this.cfg.libV || '0')) {   // 공통 라이브러리는 버전이 바뀔 때만 다시 받아요
      const q = await this.cfgRef.collection('lib_exercises').get();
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

  async center(cid) {
    const hit = this.cache.get(cid);
    if (hit && Date.now() - hit.at < TTL) return hit;
    const ref = this.db.collection('centers').doc(cid);
    const [d, a] = await this.db.getAll(ref, ref.collection('private').doc('auth'));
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
      const internal = {}; const defs = doc.slots || null;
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
    const k = cid + '|' + crypto.createHash('sha256').update(p).digest('hex');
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
    if (req.op === 'platform') return { result: await this.platformOp(req), t: {} };
    const cid = this.resolveCenter(req, ctx.host);
    const c = cid ? await this.center(cid) : { doc: null };
    if (!c.doc || c.doc.status === 'closed') return { result: { ok: false, error: 'NO_CENTER' }, t: {} };
    if (req.op === 'brand') return { result: this.brand(cfg, c, ctx.host), t: {} };
    if (c.doc.status === 'paused') return { result: { ok: false, error: 'CENTER_PAUSED' }, t: {} };
    let sendBody = body;
    if (req.as === 'coach' || req.op === 'pilotSeed') {
      if (this.locked(cid)) return { result: { ok: false, error: 'LOCKED' }, t: {} };
      const slot = this.checkPass(cid, c, req.pass);
      if (!slot) { this.failed(cid); return { result: { ok: false, error: 'BAD_PASS' }, t: {} }; }
      const r2 = Object.assign({}, req, { pass: c.eng.internal[slot] }); delete r2.center;
      sendBody = JSON.stringify(r2);
      if (req.op === 'pilotSeed') { const r = await c.eng.handle(null, 'RUN', { fn: 'pilotSeedHttp_', args: [r2] }); await this.flush(); return r; }
      if (req.op === 'tmember') return { result: await c.eng.memberHistory(r2), t: {} };
      if (req.op === 'tslots' || req.op === 'tslotPass') return { result: await this.slotOp(cid, c, slot, req), t: {} };
    }
    const r = await c.eng.handle(sendBody);
    await this.flush();
    return r;
  }

  // 강사 계정(자리) 관리: 대표만. 비밀번호는 해시로만 저장하고, 화면에는 '설정됨/비어 있음'만 보여요
  //   tslots                         → [{ code, name, on, hasPass }]
  //   tslotPass { code, newPass, name? } → 그 자리 비밀번호를 정하고 사용(on)으로 바꿔요. 비어 있던 강사 계정을 대표가 나중에 여는 길이에요
  async slotOp(cid, c, slot, req) {
    if (slot !== 'admin') return { ok: false, error: 'FORBIDDEN' };
    const defs = c.doc.slots || {};
    if (c.doc.legacy) return { ok: false, error: 'LEGACY' };
    if (req.op === 'tslots') return { ok: true, slots: Object.keys(defs).map(k => ({ code: k, name: defs[k].name, on: defs[k].on !== false, hasPass: !!(c.auth && c.auth.slots && c.auth.slots[k]) })) };
    const code = String(req.code || ''), np = String(req.newPass || '');
    if (!defs[code] || code === 'admin') return { ok: false, error: 'BAD_SLOT' };
    if (np.length < 6 || np.length > 40) return { ok: false, error: 'PASS_LEN' };
    const others = Object.keys((c.auth && c.auth.slots) || {}).filter(k => k !== code);
    if (others.some(k => { const h = c.auth.slots[k]; return h && h.salt && same(scrypt(np, h.salt), h.hash); })) return { ok: false, error: 'PASS_TAKEN' };   // 다른 자리와 같은 비밀번호면 누가 로그인했는지 알 수 없어요
    const ref = this.db.collection('centers').doc(cid), up = {}, v = Date.now().toString(36);
    up['slots.' + code + '.on'] = true; up.v = v;
    if (req.name != null && String(req.name).trim()) up['slots.' + code + '.name'] = String(req.name).trim().slice(0, 20);
    await this.db.runTransaction(async tx => {
      tx.update(ref, up);
      tx.set(ref.collection('private').doc('auth'), { slots: { [code]: hashPass(np) } }, { merge: true });
    });
    this.cache.delete(cid);
    [...this.passOk.keys()].forEach(k => { if (k.indexOf(cid + '|') === 0) this.passOk.delete(k); });
    return { ok: true };
  }

  // 정기 알림: 매시 정각에 불려요(hour = 한국 시각). 앱 푸시를 켠 센터마다 그 센터 설정(오늘의 과제·컨디션·수업 전날 안내 시각)과 맞는 알림만 보내요
  async notifyHourly(hour) {
    await this.config();
    const q = await this.db.collection('centers').where('status', '==', 'active').get(), done = [];
    for (const d of q.docs) {
      const x = d.data();
      if (hour !== 0 && (!x.push || x.push.on !== true)) continue;   // 0시엔 모든 센터 (회원앱 이용 상태 자동 기록)
      const c = await this.center(d.id);
      try { const r = await c.eng.handle(null, 'RUN', { fn: 'notifyHourly_', args: [hour] }); const o = r.result || {}; if (o.task || o.cond || o.remind || (o.access && o.access.changed)) done.push(d.id); } catch (e) { console.error('notifyHourly', d.id, e); }
    }
    await this.flush(true);
    return done;
  }
  pushDaily(hour) { return this.notifyHourly(hour); }

  // 센터별 사용량: 메모리에 모았다가 1분에 한 번 이하로 더해요 (요청마다 쓰지 않게)
  async flush(force) {
    if (!force && Date.now() - this.flushAt < 60000) return;
    this.flushAt = Date.now();
    const b = this.db.batch(); let n = 0;
    this.cache.forEach((c, cid) => {
      const e = c.eng; if (!e) return;
      const last = e._u || { reqs: 0, reads: 0, writes: 0 }, cur = { reqs: e.reqs, reads: e.reads, writes: e.writesN };
      const d = { req: cur.reqs - last.reqs, reads: cur.reads - last.reads, writes: cur.writes - last.writes };
      if (!d.req && !d.reads && !d.writes) return;
      e._u = cur; n++;
      b.set(this.db.collection('centers').doc(cid).collection('usage').doc(month()), { req: FieldValue.increment(d.req), reads: FieldValue.increment(d.reads), writes: FieldValue.increment(d.writes), u: new Date().toISOString() }, { merge: true });
    });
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
      await this.db.collection('centers').doc(req.centerId).update({ status: req.status, v: Date.now().toString(36) });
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
    tx.set(ref.collection('meta').doc('props'), { p: {}, mv: {} });
  });
  return { ok: true, centerId };
}
async function setPlatformAdmin(db, pass) {
  if (String(pass || '').length < 12) throw new Error('PASS_12');
  await db.collection('platform').doc('private').set({ auth: hashPass(pass) });
}

module.exports = { Platform, createCenter, setPlatformAdmin, hashPass, CENTER_ID };
