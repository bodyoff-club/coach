'use strict';
// 조회 구조 개선판 엔진 (센터별·회원별 저장, 필요한 회원·기간만 읽기)
//
// Firestore 구조 (센터 하나 = centers/{센터ID} 아래 전부. 센터끼리 데이터가 섞이지 않아요)
//   centers/{C}/meta/props                     스크립트 속성(p) + 회원별 버전(mv)
//   centers/{C}/g_{탭}/{id}                     센터 공통 탭: 회원·강사·수강권·상담·알림 등 (작고 자주 함께 쓰는 것)
//   centers/{C}/members/{회원ID}/recs/{탭~id}   회원 기록 원본 (수업일지·컨디션·과제 기록…, 전체 기간)
//   centers/{C}/members/{회원ID}               회원 묶음: 최근 기간 기록을 문서 1개로 (읽기 1건으로 회원 1명)
//
// 요청 하나: props 1건 읽기 → 필요한 회원 묶음만(서버 메모리에 없거나 바뀐 것만) 읽기 → .gs 그대로 실행 → 트랜잭션 저장
// 저장 충돌 확인: 읽은 공통 탭 버전 + 저장한 회원 버전. 다른 회원끼리의 동시 저장은 서로 기다리지 않아요.
const { FieldPath } = require('firebase-admin/firestore');
const crypto = require('crypto');
const { loadSources } = require('./engine');
const vm = require('vm');
const { makeGlobals } = require('./shims');

// 회원별로 나누는 탭 (나머지는 센터 공통)
const MEMBER_COLS = ['inbox', 'appstate', 'passes', 'lessondrafts', 'training', 'lessonpub', 'lessonacks', 'checkins', 'tlogs', 'tasks', 'msgs', 'notes', 'pains', 'selfpain', 'rx', 'snapshots', 'assessments', 'results', 'reports', 'apub', 'memberstate', 'comps'];
const MEMBER_SET = new Set(MEMBER_COLS);
// 기간을 나눠 읽는 탭: 수업 관련은 '아직 끝나지 않은 수강권 시작일'부터(차감 계산에 필요), 일상 기록은 최근 90일
const LESSON_COLS = new Set(['training', 'lessonpub', 'lessonacks']);
const LOG_COLS = new Set(['inbox', 'checkins', 'tlogs', 'msgs', 'notes', 'pains', 'selfpain']);
const PASS_GRACE_DAYS = 90, LOG_DAYS = 90, LESSON_MIN_DAYS = 120, LESSON_MAX_DAYS = 730, BUNDLE_MAX = 900000;
const ALWAYS = '9999-12-31';
const PUB = 'pub~';
const PARTIAL_COLS = ['clients', 'creds'];
const LITE_HEAVY = new Set(['assessments', 'results', 'reports', 'rx', 'snapshots', 'apub']);   // 회원 목록 요약에서 빼는 탭 (회원을 열면 받아요)
const LITE_LOG_DAYS = 14;   // 회원앱 요청이 본인 문서만 읽는 공통 탭

const enc = id => (id === '.' || id === '..' || id.startsWith('__') || id.includes('/') || Buffer.byteLength(id) > 600) ? 'b64.' + Buffer.from(id).toString('base64url') : id;
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dateOf = (col, id, o) => {
  if (!LESSON_COLS.has(col) && !LOG_COLS.has(col)) return ALWAYS;   // 기간 없이 항상 읽는 탭 (과제·검사·결과 등, 회원당 수가 적어요)
  if (o && /^\d{4}-\d{2}-\d{2}$/.test(String(o.date || ''))) return o.date;
  const m = /\d{4}-\d{2}-\d{2}/.exec(id); if (m) return m[0];
  const at = String((o && (o.at || o.createdAt || o.updatedAt)) || '');
  return /^\d{4}-\d{2}-\d{2}/.test(at) ? at.slice(0, 10) : ALWAYS;
};
const memberOf = (col, id, o) => String((o && o.clientId) || ((col === 'results' || col === 'memberstate') ? id : '') || '_none');

// 평가 알고리즘(Calc.gs)으로 계산되는 기록: 저장할 때 그때의 알고리즘 버전(cv = 버전@해시)을 문서에 함께 남겨요. 기존 기록은 건드리지 않아요
const CALC_COLS = new Set(['assessments', 'results', 'apub', 'reports']);
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;
function postPush(r) {
  return new Promise(res => {
    if (!PUSH_HOST.test(String(r.url || ''))) { res({ code: 0 }); return; }
    const u = new URL(r.url);
    const req = require('https').request({ method: 'POST', hostname: u.hostname, path: u.pathname + u.search, headers: Object.assign({ 'Content-Length': '0' }, r.headers || {}), timeout: 8000 }, resp => { resp.resume(); resp.on('end', () => res({ code: resp.statusCode || 0 })); });
    req.on('timeout', () => req.destroy(new Error('TIMEOUT'))); req.on('error', () => res({ code: 0 })); req.end();
  });
}
class Conflict extends Error { constructor() { super('CONFLICT'); } }

class Engine2 {
  constructor(db, opts) {
    this.db = db; this.opts = opts;
    this.C = opts.center || 'bodyoff';   // 센터 ID. 이 엔진은 자기 센터 경로 밖은 읽지도 쓰지도 않아요
    this.root = db.collection('centers').doc(this.C);
    this.propsRef = this.root.collection('meta').doc('props');
    this.src = loadSources(opts.gasDir, opts);
    this.calcStamp = (this.src.calcVer || '?') + '@' + this.src.calcHash;   // 평가 알고리즘 버전 (검사·결과를 저장할 때 함께 남겨요)
    this.g = new Map();   // 공통 탭 → { ver, rows: Map(id → JSON) }
    this.m = new Map();   // 회원 → { v, lf, gf, rows: Map(탭 → Map(id → { j, d })) }
    this.reads = 0;       // 이 서버가 지금까지 읽은 Firestore 문서 수 (측정·센터별 사용량)
    this.writesN = 0; this.reqs = 0;
    this.common = opts.common || (() => null);   // 공통 운동 라이브러리 (플랫폼 공용, 읽기 전용)
    this.slotOfPass = {}; Object.keys(opts.slotPasses || {}).forEach(k => { this.slotOfPass[opts.slotPasses[k]] = k; });
  }

  /* ── 읽기 ── */
  async loadGlobal(col, ver) {
    const s = await this.root.collection('g_' + col).get(); this.reads += Math.max(1, s.size);
    const rows = new Map(); s.forEach(d => { const x = d.data(); rows.set(x.id, x.j); });
    this.g.set(col, { ver, rows });
  }
  async warmGlobals(props) {
    if (this._gl) return this._gl;
    this._gl = (async () => {
      const cols = (await this.root.listCollections()).map(c => c.id).filter(id => id.startsWith('g_')).map(id => id.slice(2));
      await Promise.all(cols.filter(c => !this.g.has(c)).map(c => this.loadGlobal(c, props['V_' + c] || '0')));
    })().catch(e => { this._gl = null; throw e; });
    return this._gl;
  }
  // 회원의 '수업 기록 기간' 시작일: 사용 중이거나 끝난 지 90일이 안 된 수강권 중 가장 이른 시작일 (최소 120일, 최대 730일 전)
  // 그보다 오래된 수업은 누적 기록 조회(memberHistory)로 봐요
  lessonFrom(cid, passRows, today) {
    let lf = addDays(today, -LESSON_MIN_DAYS);
    const floor = addDays(today, -LESSON_MAX_DAYS), old = addDays(today, -PASS_GRACE_DAYS);
    (passRows || []).forEach(j => { let p; try { p = JSON.parse(j); } catch (e) { return; } if (p.clientId !== cid) return; if (p.end && p.end < old) return; const s = [p.from, p.start, p.paid, p.reg].filter(x => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ''))).sort()[0]; if (s && s < lf) lf = s; });
    return lf < floor ? floor : lf;
  }
  // 수업 조회 기간보다 먼저 시작해서 이미 끝난 수강권 (그 기간 수업이 메모리에 다 없어요)
  oldPasses(rows, lf, today) {
    const t = rows.get('passes'), out = [], old = addDays(today, -PASS_GRACE_DAYS); if (!t) return out;
    t.forEach((x, id) => { let p; try { p = JSON.parse(x.j); } catch (e) { return; } const s = [p.from, p.start, p.paid, p.reg].filter(v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))).sort()[0]; if (p.end && p.end < old && s && s < lf) out.push(id); });
    return out;
  }
  // 그 수강권 기간의 수업만 원본에서 읽어 .gs 계산으로 사용 횟수를 확정해요 (수강권마다 한 번)
  async settle(cid, rows, ids, fz, mv) {
    let lo = '9999', hi = '0000';
    ids.forEach(id => { const p = JSON.parse(rows.get('passes').get(id).j); const s = [p.from, p.start, p.paid, p.reg].filter(v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))).sort()[0]; if (s < lo) lo = s; if (p.end > hi) hi = p.end; });
    const q = await this.recs(cid).where('col', '==', 'training').where('d', '>=', lo).where('d', '<=', hi).get(); this.reads += q.size;   // 사용 횟수는 수업일지만으로 계산해요 (색인: recs col+d)
    const ext = new Map(); rows.forEach((t, col) => ext.set(col, new Map(t)));
    q.forEach(d => { const x = d.data(); if (!LESSON_COLS.has(x.col)) return; if (!ext.has(x.col)) ext.set(x.col, new Map()); ext.get(x.col).set(x.id, { j: x.j, d: x.d }); });
    const snap = await this.propsRef.get(); this.reads++;
    const props = (snap.exists && snap.data().p) || {};
    for (let k = 0; k < 3; k++) {
      const keep = this.m.get(cid); this.m.set(cid, { v: 'settle', lf: '', rows: ext, fz: {} });
      const run = { props: Object.assign({}, props), propsDirty: {}, reads: new Set(), writes: new Map(), bumped: new Set(), members: new Set(), delMember: new Map(), scope: [cid], logs: [], partial: null, missing: new Set() };
      let by; try { by = this.exec(run, null, 'RUN', { fn: '__usageOf_', args: [cid] }); } finally { if (keep) this.m.set(cid, keep); else this.m.delete(cid); }
      if (run.missing.size) { await Promise.all([...run.missing].map(c => this.loadGlobal(c, props['V_' + c] || '0'))); continue; }
      const up = [];
      ids.forEach(id => { if (by && by[id]) { const u = Object.assign({}, by[id]); delete u.refundWait; fz[id] = u; up.push(new FieldPath('fz', id), u); } });
      if (up.length && !this.opts.readOnly) await this.root.collection('members').doc(enc(cid)).update(...up).catch(() => { /* 다음에 다시 계산 */ });
      return;
    }
  }
  // 저장 뒤에도 유효한 확정값만 남겨요 (그 수강권이나 그 기간 수업이 바뀌면 지워서 다음에 다시 계산)
  fzAfter(cid, run, rows) {
    const mm = this.m.get(cid), fz = Object.assign({}, (mm && mm.fz) || {});
    const pw = run.writes.get('passes'), tw = ['training', 'lessonpub', 'lessonacks'].map(c => run.writes.get(c)).filter(Boolean);
    Object.keys(fz).forEach(id => {
      if (pw && pw.has(id)) { delete fz[id]; return; }
      const pr = rows.get('passes') && rows.get('passes').get(id); if (!pr) { delete fz[id]; return; }
      const end = JSON.parse(pr.j).end || '9999';
      tw.forEach(w => w.forEach((x, rid) => { const d = x ? x.d : (rid.match(/\d{4}-\d{2}-\d{2}/) || ['0000'])[0]; if (d <= end) delete fz[id]; }));
    });
    return fz;
  }
  // 조회 기간 밖의 예전 기록을 고치거나 지우는 요청이면, 그 문서를 먼저 찾아 메모리에 올려요 (누적 기록 화면에서 예전 수업 수정 등)
  async preloadOld(req, scope) {
    if (!req || typeof req !== 'object') return;
    const want = [];
    if (req.op === 'batch' && Array.isArray(req.ops)) req.ops.slice(0, 600).forEach(o => { if (o && MEMBER_SET.has(o.col) && typeof o.id === 'string' && (o.op === 'del' || o.op === 'patch' || o.op === 'put')) want.push([o.col, o.id]); });
    if (req.op === 'tlesson' && typeof req.id === 'string' && req.id) LESSON_COLS.forEach(c => want.push([c, req.id]));
    if (req.op === 'tmemo' && typeof req.id === 'string' && req.id) want.push(['msgs', req.id]);   // 조회 기간(90일)보다 오래된 메모
    const inScope = new Set(scope), have = (col, id) => scope.some(c => { const mm = this.m.get(c), t = mm && mm.rows.get(col); return !!(t && t.has(id)); });
    const miss = want.filter(([col, id]) => !have(col, id)).slice(0, 50);
    await Promise.all(miss.map(async ([col, id]) => {
      const q = await this.db.collectionGroup('recs').where('c', '==', this.C).where('col', '==', col).where('id', '==', id).limit(2).get(); this.reads += Math.max(1, q.size);
      q.forEach(d => { const mem = d.ref.parent.parent.id, cid = mem.startsWith('b64.') ? Buffer.from(mem.slice(4), 'base64url').toString() : mem; const mm = this.m.get(cid); if (!mm || !inScope.has(cid)) return; if (!mm.rows.has(col)) mm.rows.set(col, new Map()); const x = d.data(); mm.rows.get(col).set(x.id, { j: x.j, d: x.d }); });
    }));
  }
  // 회원 한 명이 쓰는 공통 탭 문서 (회원 목록·로그인 정보는 문서 ID = 회원 ID). 탭 버전이 같으면 다시 읽지 않아요
  async partialGlobals(cid, props) {
    const out = {}, need = [];
    this.gp = this.gp || new Map();
    PARTIAL_COLS.forEach(col => {
      if (this.g.has(col)) return;
      const k = col + '\u0001' + cid, ver = props['V_' + col] || '0', hit = this.gp.get(k);
      if (hit && hit.ver === ver) out[col] = hit.rows; else need.push(col);
    });
    if (need.length) {
      const snaps = await this.db.getAll(...need.map(col => this.root.collection('g_' + col).doc(enc(cid)))); this.reads += snaps.length;
      snaps.forEach((s, i) => {
        const col = need[i], rows = new Map(); if (s.exists) rows.set(s.data().id, s.data().j);
        this.gp.set(col + '\u0001' + cid, { ver: props['V_' + col] || '0', rows }); out[col] = rows;
      });
      if (this.gp.size > 5000) this.gp.clear();
    }
    return out;
  }
  // 회원앱 로그인: 회원번호로 로그인 문서 1개만 찾아요 (creds 문서의 no = 소문자 회원번호)
  async loginGlobals(memberNo, props) {
    if (this.g.has('creds')) return null;
    const no = memberNo.replace(/\s/g, '').toLowerCase().slice(0, 20);
    const q = await this.root.collection('g_creds').where('no', '==', no).limit(3).get(); this.reads += Math.max(1, q.size);
    const creds = new Map(); q.forEach(d => creds.set(d.data().id, d.data().j));
    const out = { creds };
    if (creds.size === 1 && !this.g.has('clients')) {
      const cid = [...creds.keys()][0], c = await this.partialGlobals(cid, props);
      out.clients = c.clients;
    }
    return out;
  }
  loginCid(memberNo, partial) {
    const no = memberNo.replace(/\s/g, '').toLowerCase().slice(0, 20);
    if (partial && partial.creds) return partial.creds.size === 1 ? [...partial.creds.keys()][0] : '';
    const g = this.g.get('creds'); if (!g) return '';
    const hit = []; g.rows.forEach((j, id) => { try { if (String(JSON.parse(j).memberNo || '').replace(/\s/g, '').toLowerCase() === no) hit.push(id); } catch (e) { /* 건너뜀 */ } });
    return hit.length === 1 ? hit[0] : '';
  }
  passRowsIn(rows) { const t = rows && rows.get('passes'); return t ? [...t.values()].map(x => x.j) : []; }   // 수강권은 회원 묶음 안에 있어요
  // 회원 묶음 읽기 (여러 명 한 번에). 묶음이 너무 크거나 기간이 더 필요하면 원본을 기간으로 조회해요
  async loadMembers(cids, mv, today) {
    const need = cids.filter(c => { const x = this.m.get(c); return !x || x.v !== (mv[c] || '0'); });
    const logFrom = addDays(today, -LOG_DAYS);
    for (let i = 0; i < need.length; i += 300) {
      const part = need.slice(i, i + 300), refs = part.map(c => this.root.collection('members').doc(enc(c)));
      const snaps = refs.length ? await this.db.getAll(...refs) : []; this.reads += snaps.length;
      await Promise.all(snaps.map(async (s, k) => {
        const cid = part[k], b = s.exists ? s.data() : null;
        const rows = new Map(); let lf;
        const put = (col, id, j, d) => { if (!rows.has(col)) rows.set(col, new Map()); rows.get(col).set(id, { j, d }); };
        if (b && b.j != null) {
          const o = JSON.parse(b.j); Object.keys(o).forEach(col => Object.keys(o[col]).forEach(id => put(col, id, o[col][id][0], o[col][id][1])));
          lf = this.lessonFrom(cid, this.passRowsIn(rows), today);
          if (lf < b.lf) {   // 더 이른 수강권이 생겨서 수업 기록이 더 필요해요
            const q = await this.recs(cid).where('d', '>=', lf).where('d', '<', b.lf).get(); this.reads += q.size;
            q.forEach(d => { const x = d.data(); if (LESSON_COLS.has(x.col)) put(x.col, x.id, x.j, x.d); });
          }
        } else if (b) {   // 묶음이 커서 원본에서 기간으로 읽어요 (수강권 먼저 → 수업 기간 계산)
          const pq = await this.recs(cid).where('col', '==', 'passes').get(); this.reads += pq.size;
          pq.forEach(d => { const x = d.data(); put(x.col, x.id, x.j, x.d); });
          lf = this.lessonFrom(cid, this.passRowsIn(rows), today);
          const q = await this.recs(cid).where('d', '>=', lf < logFrom ? lf : logFrom).get(); this.reads += q.size;
          q.forEach(d => { const x = d.data(); if (LOG_COLS.has(x.col) && x.d < logFrom) return; if (LESSON_COLS.has(x.col) && x.d < lf) return; put(x.col, x.id, x.j, x.d); });
        }
        if (!lf) lf = this.lessonFrom(cid, [], today);
        const fz = Object.assign({}, (b && b.fz) || {});
        const old = this.oldPasses(rows, lf, today).filter(id => !fz[id]);
        if (old.length) await this.settle(cid, rows, old, fz, mv);
        this.m.set(cid, { v: mv[cid] || '0', lf: b && b.lf && b.lf < lf ? b.lf : lf, rows, fz });
      }));
    }
  }
  recs(cid) { return this.root.collection('members').doc(enc(cid)).collection('recs'); }

  /* ── 요청 범위: 이 요청이 볼 회원 ── */
  scopeOf(req, props) {
    const clients = this.g.get('clients') ? this.g.get('clients').rows : new Map();
    const all = () => [...clients.keys()];
    if (!req || typeof req !== 'object') return [];
    if (req.__all) return all();
    if (req.__push) {   // 앱 푸시를 등록한 회원 (+ 수업 전날 안내 시각이면 내일 예약이 있는 회원)
      const out = new Set(), ps = this.g.get('pushsubs');
      if (ps) ps.rows.forEach(j => { try { const c = JSON.parse(j).clientId; if (c && clients.has(c)) out.add(c); } catch (e) { /* 건너뜀 */ } });
      const bk = req.remind && this.g.get('bookings'), tm = addDays(kstToday(), 1);
      if (bk) bk.rows.forEach(j => { try { const b = JSON.parse(j); if (b && b.clientId && b.date === tm && clients.has(b.clientId)) out.add(b.clientId); } catch (e) { /* 건너뜀 */ } });
      return [...out];
    }
    if (req.as === 'coach') {
      const slot = this.slotOfPass[String(req.pass || '')];
      if (!slot) return [];
      if (slot === 'admin') return all();
      const out = []; clients.forEach((j, id) => { let c; try { c = JSON.parse(j); } catch (e) { return; } if ((c.owner || 'admin') === slot) out.push(id); });
      if (req.clientId && clients.has(String(req.clientId)) && !out.includes(String(req.clientId))) out.push(String(req.clientId));   // 권한 확인은 .gs 가 해요 (FORBIDDEN)
      return out;
    }
    if (req.op === 'pmsg') {   // 회원 폰이 푸시를 받고 알림 문구를 가지러 올 때: 등록된 기기 주소 → 그 회원만
      const ps = this.g.get('pushsubs'), id = crypto.createHash('sha256').update(String(req.ep || ''), 'utf8').digest('hex').slice(0, 40);
      let c = null; try { c = ps && ps.rows.has(id) ? JSON.parse(ps.rows.get(id)).clientId : null; } catch (e) { c = null; }
      return c && clients.has(c) ? [c] : [];
    }
    const cid = this.sessionCid(req.token, props);   // 회원앱: 로그인한 본인만
    return cid ? [cid] : [];
  }
  sessionCid(token, props) {   // Code.gs parseSession_ 과 같은 규칙 (서명만 확인, 나머지 검사는 .gs 가 다시 해요)
    const p = String(token || '').split('.'), sec = props.SECRET;
    if (p.length !== 3 || p[0] !== 's1' || !sec) return '';
    const sig = crypto.createHmac('sha256', Buffer.from(sec, 'utf8')).update(Buffer.from(p[1], 'utf8')).digest('base64url');
    if (sig !== p[2]) return '';
    return Buffer.from(p[1], 'base64url').toString('utf8').split('|')[0] || '';
  }

  /* ── .gs 가 보는 저장소 ── */
  host(run) {
    const self = this;
    const isM = col => MEMBER_SET.has(col);
    const gBase = col => {
      const c = self.g.get(col);
      if (!c) { const p = run.partial && run.partial[col]; if (p) return p; run.missing.add(col); return new Map(); }
      const own = c.rows;
      const pub = col === 'exercises' ? self.common() : null;   // 공통 라이브러리(pub~) + 센터 자체 라이브러리
      if (!pub || !pub.size) return own;
      const m = new Map(pub); own.forEach((j, id) => m.set(id, j)); return m;
    };
    const memberView = col => {   // 범위 안 회원들의 이 탭 (id → JSON)
      const out = new Map();
      run.scope.forEach(cid => { const mm = self.m.get(cid); const t = mm && mm.rows.get(col); if (t) t.forEach((x, id) => out.set(id, x.j)); });
      return out;
    };
    const view = col => {
      run.reads.add(col);
      const base = isM(col) ? memberView(col) : gBase(col);
      const w = run.writes.get(col); if (!w || !w.size) return base;
      const m = new Map(base); w.forEach((x, id) => { if (x === null) m.delete(id); else m.set(id, x.j); }); return m;
    };
    const parse = (id, j) => { let o; try { o = JSON.parse(j) || {}; } catch (e) { o = {}; } o._id = id; return o; };
    return {
      rows(col) { const out = []; view(col).forEach((j, id) => out.push(parse(id, j))); return out; },
      get(col, id) { const j = view(col).get(id); return j == null ? null : parse(id, j); },
      apply(col, ops) {
        const cur = view(col);
        if (!run.writes.has(col)) run.writes.set(col, new Map());
        const w = run.writes.get(col);
        ops.forEach(o => {
          if (col === 'exercises' && String(o.id).startsWith(PUB)) return;   // 공통 라이브러리는 센터에서 바꿀 수 없어요
          const id = String(o.id), hadW = w.has(id), had = hadW ? (w.get(id) && w.get(id).j) : cur.get(id);
          const prevMember = isM(col) && had != null ? memberOf(col, id, JSON.parse(had)) : null;
          let j = null;
          if (o.op === 'patch') { if (had == null) return; const x = JSON.parse(had); delete x._id; Object.keys(o.data || {}).forEach(k => { if (o.data[k] === null) delete x[k]; else x[k] = o.data[k]; }); j = JSON.stringify(x); }
          else if (o.op === 'put') j = JSON.stringify(JSON.parse(JSON.stringify(o.data || {})));
          else { if (had == null && !hadW) return; w.set(id, null); if (prevMember) run.members.add(prevMember), run.delMember.set(col + '\u0001' + id, prevMember); return; }
          const x = JSON.parse(j), mem = isM(col) ? memberOf(col, id, x) : null;
          w.set(id, { j, d: dateOf(col, id, x), m: mem });
          if (mem) run.members.add(mem);
          if (prevMember && prevMember !== mem) { run.members.add(prevMember); run.delMember.set(col + '\u0001' + id, prevMember); }
        });
      },
      bumped(cols) { cols.forEach(c => run.bumped.add(c)); },
      frozen(cid) { const mm = self.m.get(cid); return mm && mm.fz && Object.keys(mm.fz).length ? mm.fz : null; }
    };
  }

  exec(run, body, method, params) {
    const g = makeGlobals(run, this.opts);
    g.__HOST = this.host(run);
    g.__pushLater = reqs => { (run.pushQ = run.pushQ || []).push(...reqs); };   // 알림 푸시: 저장이 끝난 뒤에 보내요 (notify.js)
    const ctx = vm.createContext(g);
    this.src.scripts.forEach(s => s.runInContext(ctx));
    if (method === 'RUN') return ctx[params.fn].apply(null, params.args || []);
    const out = ctx.doPost({ postData: { contents: body, type: 'text/plain' }, parameter: {} });
    return out && out._text != null ? out._text : JSON.stringify(out);
  }

  // 알림 깨우기 신호 보내기 (저장이 끝난 뒤). 같은 기기에 같은 알림은 한 번만. 404·410(앱 삭제·알림 끔)은 등록을 지워요
  async sendPushes(q) {
    const seen = new Set(), list = q.filter(r => { const k = r.url + '|' + r.key; if (seen.has(k)) return false; seen.add(k); return true; });
    let codes;
    try {
      if (this.opts.pushSender) codes = this.opts.pushSender(list.map(r => ({ url: r.url, headers: r.headers, key: r.key })));
      else codes = await Promise.all(list.map(r => postPush(r)));
    } catch (e) { console.error('push', e); return; }
    const gone = list.filter((r, i) => codes[i] && (codes[i].code === 404 || codes[i].code === 410)).map(r => r.sub);
    this.pushStats = (this.pushStats || 0) + list.length;
    if (gone.length) (this.goneQ = this.goneQ || []).push(...gone);   // 저장 차례(잠금)가 끝난 뒤 handle 에서 정리해요
  }

  // 회원의 저장 뒤 내용 (메모리 + 이번 요청의 저장). 공유 메모리는 저장이 끝난 뒤에만 바꿔요
  overlay(cid, run) {
    const mm = this.m.get(cid), rows = new Map();
    if (mm) mm.rows.forEach((t, col) => rows.set(col, new Map(t)));
    run.writes.forEach((m, col) => {
      if (!MEMBER_SET.has(col)) return;
      m.forEach((x, id) => {
        const mem = x ? x.m : run.delMember.get(col + '\u0001' + id), old = run.delMember.get(col + '\u0001' + id);
        if (!rows.has(col)) rows.set(col, new Map());
        if (x && mem === cid) rows.get(col).set(id, { j: x.j, d: x.d });
        else if ((x === null && mem === cid) || (old === cid && mem !== cid)) rows.get(col).delete(id);
      });
    });
    return rows;
  }
  // 회원 묶음 다시 만들기 (기간 안의 것만)
  bundleOf(cid, today, rows) {
    const o = {}, logFrom = addDays(today, -LOG_DAYS), lf = this.lessonFrom(cid, this.passRowsIn(rows), today);
    rows.forEach((t, col) => t.forEach((x, id) => {
      if (LOG_COLS.has(col) && x.d < logFrom) return;
      if (LESSON_COLS.has(col) && x.d < lf) return;
      (o[col] = o[col] || {})[id] = [x.j, x.d];
    }));
    const j = JSON.stringify(o);
    return { j: Buffer.byteLength(j, 'utf8') > BUNDLE_MAX ? null : j, lf };   // Firestore 한도(1MiB)는 바이트 기준이에요 (한글 1자 = 3바이트)
  }

  async handle(body, method = 'POST', params = {}) {
    const r = await this.handle0(body, method, params);
    if (this.goneQ && this.goneQ.length) { const g = this.goneQ.splice(0); await this.handle0(null, 'RUN', { fn: 'notifyGone_', args: [g] }).catch(e => console.error('push gone', e)); }
    return r;
  }
  async handle0(body, method = 'POST', params = {}) {
    const t0 = Date.now(), r0 = this.reads; this.reqs++;
    let dbMs = 0, gasMs = 0, attempts = 0;
    const timed = async p => { const a = Date.now(); try { return await p; } finally { dbMs += Date.now() - a; } };
    let req = null; if (method === 'RUN') req = params.scope === 'push' ? { __push: true, remind: !!params.remind } : { __all: true }; else { try { req = JSON.parse(body); } catch (e) { req = null; } }
    let pre = params.pre || null;   // [12-18] 플랫폼 층이 방금 읽은 props (한 번만 써요. 다시 실행할 땐 새로 읽어요)
    let release = null, waitMs = 0;   // 저장하는 요청은 이 서버 안에서 한 줄로 (조회는 기다리지 않아요)
    try { for (;;) {
      if (++attempts > 12) throw new Error('BUSY');
      let snap; if (pre) { snap = pre; pre = null; } else { snap = await timed(this.propsRef.get()); this.reads++; }
      const pd = snap.exists ? snap.data() : {}, props = pd.p || {}, mv = pd.mv || {}, cvw = Object.assign({}, mv, pd.rv || {});   // cvw = 화면용 회원 버전 (알림함만 바뀐 회원은 강사 화면에 다시 보내지 않아요)
      // 회원앱 요청은 센터 공통 탭을 통째로 읽지 않아요: 본인 회원 문서·로그인 문서만, 그 밖의 탭은 실제로 쓰일 때만
      const memberOnly = method !== 'RUN' && !!req && req.as !== 'coach';
      const pushRun = !!(req && req.__push);   // [12-18] 정기 알림(과제·컨디션·수업 전날): 센터 공통 탭은 필요한 것만, 회원은 알림 대상만
      if (!memberOnly && !pushRun) await timed(this.warmGlobals(props));
      const stale = [...this.g.entries()].filter(([c, v]) => v.ver !== (props['V_' + c] || '0')).map(([c]) => c);
      await timed(Promise.all(stale.map(c => this.loadGlobal(c, props['V_' + c] || '0'))));
      const today = kstToday();
      if (pushRun) { const need = ['pushsubs', 'clients', 'creds'].concat(req.remind ? ['bookings'] : []).filter(c => !this.g.has(c)); await timed(Promise.all(need.map(c => this.loadGlobal(c, props['V_' + c] || '0')))); }
      if (memberOnly && req.op === 'pmsg') { const need = ['pushsubs', 'clients'].filter(c => !this.g.has(c)); await timed(Promise.all(need.map(c => this.loadGlobal(c, props['V_' + c] || '0')))); }
      let scope = this.scopeOf(req, props);
      if (req && req.detail && req.clientId) scope = scope.includes(String(req.clientId)) ? [String(req.clientId)] : [];   // 회원 상세: 그 회원만
      await timed(this.loadMembers(scope, mv, today));
      if (!memberOnly) await timed(this.preloadOld(req, scope));
      let partial = null;
      if (memberOnly && scope.length === 1) partial = await timed(this.partialGlobals(scope[0], props));
      else if (memberOnly && req.op === 'login' && req.memberNo) partial = await timed(this.loginGlobals(String(req.memberNo), props));
      if (memberOnly && req.op === 'login' && req.memberNo && !scope.length) {   // 로그인: 회원앱 이용 상태(수강권) 확인용으로 그 회원 묶음 1문서만
        const lc = this.loginCid(String(req.memberNo), partial);
        if (lc) { scope = [lc]; await timed(this.loadMembers(scope, mv, today)); }
      }
      const run = { props: Object.assign({}, props), propsDirty: {}, reads: new Set(), writes: new Map(), bumped: new Set(), members: new Set(), delMember: new Map(), scope, logs: [], partial, missing: new Set() };
      const a = Date.now();
      let result = this.exec(run, body, method, params);
      gasMs += Date.now() - a;
      if (run.missing.size) {   // 아직 안 읽은 공통 탭이 필요했어요 → 읽고 다시 실행 (서버가 켜진 뒤 탭마다 한 번)
        await timed(Promise.all([...run.missing].map(c => this.loadGlobal(c, props['V_' + c] || '0'))));
        attempts--; continue;
      }
      const hasWrites = [...run.writes.values()].some(m => m.size) || Object.keys(run.propsDirty).length;
      const done = extra => ({ result, t: Object.assign({ total: Date.now() - t0, gas: gasMs, db: dbMs, tries: attempts, reads: this.reads - r0, scope: scope.length }, extra || {}), logs: run.logs });
      if (!hasWrites) { if (req && req.op === 'tall' && req.full && typeof result === 'string') result = this.shapeOut(result, req, props, cvw, false); return done(); }
      if (this.opts.readOnly) return done({ readOnlySkipped: [...run.writes.keys()].filter(c => run.writes.get(c).size).concat(Object.keys(run.propsDirty).length ? ['props'] : []) });   // [12-18] 복구 검증 등 읽기 전용: 저장하지 않고 결과만
      if (!release) { const a = Date.now(); release = await this.writeLock(); waitMs = Date.now() - a; attempts--; continue; }   // 차례가 오면 최신 상태로 한 번 더 실행해서 저장
      // 범위 밖 회원에게 쓴 경우(예: 가상 데이터 넣기) 그 회원 묶음을 먼저 읽어 둬요
      const outside = [...run.members].filter(c => c !== '_none' && !this.m.has(c));
      if (outside.length) await timed(this.loadMembers(outside, mv, today));
      let newPd;
      try {
        await timed(this.db.runTransaction(async tx => {
          const cur = (await tx.get(this.propsRef)).data() || {}, cp = cur.p || {}, cmv = cur.mv || {};
          this.reads++;
          // 읽은 공통 탭이 그 사이 바뀌었거나, 저장할 회원이 그 사이 바뀌었으면 다시 실행
          run.reads.forEach(c => { if (!MEMBER_SET.has(c) && (cp['V_' + c] || '0') !== (props['V_' + c] || '0')) throw new Conflict(); });
          [...run.writes.keys()].forEach(c => { if (!MEMBER_SET.has(c) && (cp['V_' + c] || '0') !== (props['V_' + c] || '0')) throw new Conflict(); });
          run.members.forEach(c => { if ((cmv[c] || '0') !== (mv[c] || '0')) throw new Conflict(); });
          Object.keys(run.propsDirty).forEach(k => { if (!/^(V_|VER$)/.test(k) && (cp[k] || null) !== (props[k] || null)) throw new Conflict(); });
          const stamp = Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
          const seq = String((Number(cp.SEQ) || 0) + 1);   // 센터 저장 순번 (회원별 '언제 바뀌었나'를 시계 대신 순번으로)
          const wrote = c => { const w = run.writes.get(c); return !!(w && w.size); };
          const np = Object.assign({}, cp, { SEQ: seq }); Object.keys(run.propsDirty).forEach(k => {
            if (/^V_/.test(k) && !wrote(k.slice(2))) return;   // 실제로 바꾸지 않은 탭의 버전은 올리지 않아요 (다른 요청이 괜히 다시 실행되지 않게)
            if (k in run.props) np[k] = run.props[k]; else delete np[k];
          });
          let n = 0; const now = new Date().toISOString();
          // [12-18] 지운 문서 표시 (변경분 백업이 '지워진 것'까지 알 수 있게). 같은 ID 를 다시 만들면 저장 시각(u)이 더 늦은 쪽이 이겨요
          const tomb = (col, id) => tx.set(this.root.collection('deleted').doc(enc(col + '~' + id)), { c: this.C, col, id, u: now });
          run.writes.forEach((m, col) => {
            if (!m.size) return;
            if (!run.bumped.has(col)) np['V_' + col] = stamp;
            m.forEach((x, id) => {
              if (MEMBER_SET.has(col)) {
                const mem = x ? x.m : run.delMember.get(col + '\u0001' + id); if (!mem) return;
                const ref = this.recs(mem).doc(enc(col + '~' + id));
                if (x === null) { tx.delete(ref); tomb(col, id); n++; } else { const doc = { c: this.C, col, id, j: x.j, d: x.d, u: now }; if (CALC_COLS.has(col)) doc.cv = this.calcStamp; tx.set(ref, doc); }
                const old = run.delMember.get(col + '\u0001' + id); if (x && old && old !== mem) tx.delete(this.recs(old).doc(enc(col + '~' + id)));
              } else {
                const ref = this.root.collection('g_' + col).doc(enc(id));
                if (x === null) { tx.delete(ref); tomb(col, id); n++; }
                else { const doc = { c: this.C, id, j: x.j, u: now }; if (col === 'creds') { try { doc.no = String(JSON.parse(x.j).memberNo || '').toLowerCase(); } catch (e) { /* 회원번호 없음 */ } } tx.set(ref, doc); }
              }
              n++;
            });
          });
          // 회원 묶음 다시 쓰기 (회원당 문서 1개)
          const nmv = Object.assign({}, cmv), nrv = Object.assign({}, cur.rv || {});
          const real = new Set(); run.writes.forEach((m, col) => { if (col === 'inbox' || !MEMBER_SET.has(col)) return; m.forEach((x, id) => { const mem = x ? x.m : run.delMember.get(col + '\u0001' + id); if (mem) real.add(mem); const old = run.delMember.get(col + '\u0001' + id); if (old) real.add(old); }); });
          run.newRows = new Map();
          run.members.forEach(cid => {
            if (cid === '_none') return;
            const rows = this.overlay(cid, run); run.newRows.set(cid, rows);
            const b = this.bundleOf(cid, today, rows);
            const fz = this.fzAfter(cid, run, rows); (run.newFz = run.newFz || new Map()).set(cid, fz);
            tx.set(this.root.collection('members').doc(enc(cid)), { c: this.C, j: b.j, lf: b.lf, v: seq, u: now, fz }); n++;
            nmv[cid] = seq;
            if (real.has(cid)) delete nrv[cid]; else nrv[cid] = cur.rv && cur.rv[cid] != null ? cur.rv[cid] : (cmv[cid] || '0');   // 알림함만 바뀜 → 화면용 버전은 그대로
          });
          if (n > 480) throw new Error('TOO_MANY_WRITES');
          tx.set(this.propsRef, { p: np, mv: nmv, rv: nrv });
          newPd = { p: np, mv: nmv, rv: nrv };
        }));
      } catch (e) {
        if (e instanceof Conflict) continue;
        if (e && (e.code === 10 || /ABORTED|contention|lock timeout/i.test(String(e.message)))) {   // 같은 센터 저장이 몰려 잠금 대기가 길어지면 잠깐 쉬고 다시
          await new Promise(r => setTimeout(r, 30 + Math.random() * 120 * attempts)); continue;
        }
        throw e;
      }
      this._commitMem(run, newPd);
      if (run.pushQ && run.pushQ.length) await this.sendPushes(run.pushQ);
      // 저장으로 지워진 확정값(오래된 수강권 사용 횟수)은 바로 다시 계산해요
      for (const [cid, fz] of (run.newFz || new Map())) { const rows = run.newRows.get(cid), mm = this.m.get(cid); const old = this.oldPasses(rows, (mm && mm.lf) || kstToday(), kstToday()).filter(id => !fz[id]); if (old.length) await timed(this.settle(cid, rows, old, fz, newPd.mv)); }
      if (typeof result === 'string' && req && req.op === 'tall' && req.full) result = this.shapeOut(result, req, newPd.p, Object.assign({}, newPd.mv, newPd.rv), false);   // 조회 중 서버가 저장한 경우(처음 한 번 정리 등)
      else if (typeof result === 'string' && result.indexOf('"sync"') >= 0) result = this.shapeOut(result, req, newPd.p, Object.assign({}, newPd.mv, newPd.rv), true);
      this.writesN += [...run.writes.values()].reduce((a, m) => a + m.size, 0) + run.members.size + 1;
      return done({ writes: [...run.writes.values()].reduce((a, m) => a + m.size, 0) + run.members.size, wait: waitMs });
    } } finally { if (release) release(); }
  }
  /* 화면으로 보내는 TEAM 데이터 다듬기 (화면이 요청할 때만, 예전 화면·Apps Script 서버와 호환)
     since: 화면이 마지막으로 받은 저장 순번 → 그 뒤 바뀐 회원 것만 (delta). 다른 강사가 저장해도 그 회원 것만 받아요
     lite : 회원 목록용 요약 → 최근 기록만, 검사·리포트 등은 빼요. open 에 적은 회원(열어 본 회원)은 전부 */
  shapeOut(result, req, p, mv, isSync) {
    let o; try { o = JSON.parse(result); } catch (e) { return result; }
    const T = isSync ? o && o.sync : o;
    if (!T || !T.all || !T.all.data) return result;
    if (T.vers) Object.keys(T.vers).forEach(k => { if (k !== 'today') T.vers[k] = p['V_' + k] || '0'; });   // 실제 저장된 버전 도장
    T.seq = Number(p.SEQ) || 0;
    const mOf = r => String(r.clientId || r._id || '');

    const since = req && req.since != null && req.since !== '' ? Number(req.since) : null;
    if (since != null && isFinite(since) && T.partial && !T.all.data.clients) {
      const ch = new Set(Object.keys(mv || {}).filter(c => Number(mv[c]) > since));
      const delta = { members: [...ch], cols: {}, arrays: [], maps: [] };
      Object.keys(T.all.data).forEach(col => { if (MEMBER_SET.has(col) && Array.isArray(T.all.data[col])) { T.all.data[col] = T.all.data[col].filter(r => ch.has(mOf(r))); delta.cols[col] = 'member'; } });
      ['passes', 'lessonDrafts'].forEach(k => { if (Array.isArray(T[k])) { T[k] = T[k].filter(r => ch.has(String(r.clientId))); delta.arrays.push(k); } });
      if (T.passPlan && typeof T.passPlan === 'object') { const x = {}; Object.keys(T.passPlan).forEach(c => { if (ch.has(c)) x[c] = T.passPlan[c]; }); T.passPlan = x; delta.maps.push('passPlan'); }
      if (T.lessonState && typeof T.lessonState === 'object') { const x = {}; Object.keys(T.lessonState).forEach(id => { const e = T.lessonState[id]; if (e && ch.has(String(e.clientId))) x[id] = e; }); T.lessonState = x; delta.maps.push('lessonState'); }
      T.delta = delta;
    }
    if (req && req.lite && !req.detail) {
      const today = kstToday(), keep = new Set((Array.isArray(req.open) ? req.open : []).slice(0, 30).map(String));
      const m1 = today.slice(0, 7) + '-01', prevM = addDays(m1, -1).slice(0, 7) + '-01', lessonFrom = prevM < addDays(today, -30) ? prevM : addDays(today, -30), logFrom = addDays(today, -LITE_LOG_DAYS);
      const D = T.all.data;
      Object.keys(D).forEach(col => {
        if (!Array.isArray(D[col]) || !MEMBER_SET.has(col)) return;
        if (LITE_HEAVY.has(col)) { D[col] = D[col].filter(r => keep.has(mOf(r))); return; }
        const from = LESSON_COLS.has(col) ? lessonFrom : col === 'checkins' || col === 'tlogs' ? logFrom : null;
        if (!from) return;
        const last = {};
        if (col === 'checkins') D[col].forEach(r => { const c = mOf(r); if (!last[c] || String(r.date) > String(last[c].date)) last[c] = r; });   // 회원마다 가장 최근 컨디션 1건은 남겨요 (목록의 '최근 입력')
        D[col] = D[col].filter(r => keep.has(mOf(r)) || dateOf(col, r._id, r) >= from || last[mOf(r)] === r);
      });
      if (T.lessonState) Object.keys(T.lessonState).forEach(id => { const e = T.lessonState[id]; if (!e || keep.has(String(e.clientId))) return; if (String(e.date) < lessonFrom && e.confirm === '확인 완료' && e.inquiry !== '문의 접수') delete T.lessonState[id]; });
      if (Array.isArray(T.passes)) T.passes = T.passes.map(x => { if (keep.has(String(x.clientId)) || !x.usage || !x.usage.ids) return x; const u = Object.assign({}, x.usage); delete u.ids; return Object.assign({}, x, { usage: u }); });
      T.lite = { lessonFrom, logFrom, heavy: [...LITE_HEAVY], open: [...keep] };
    }
    return JSON.stringify(o);
  }
  writeLock() {
    let rel; const mine = new Promise(r => { rel = r; });
    const prev = this._wq || Promise.resolve(); this._wq = prev.then(() => mine);
    return prev.then(() => rel);
  }

  _commitMem(run, pd) {
    run.writes.forEach((m, col) => {
      if (MEMBER_SET.has(col)) return;
      const c = this.g.get(col);
      if (!c) return;   // 이 서버가 아직 통째로 읽지 않은 탭은 다음에 필요할 때 Firestore 에서 읽어요 (회원 한 명 문서만 들고 있는 경우)
      m.forEach((x, id) => { if (x === null) c.rows.delete(id); else c.rows.set(id, x.j); });
      c.ver = pd.p['V_' + col] || '0';
    });
    (run.newRows || new Map()).forEach((rows, cid) => { const mm = this.m.get(cid); this.m.set(cid, { v: pd.mv[cid], lf: mm ? mm.lf : '', rows, fz: (run.newFz && run.newFz.get(cid)) || {} }); });
  }

  // 회원 한 명의 전체 기록 (누적 기록 화면용). 강사는 담당 회원만
  async memberHistory(req) {
    const t0 = Date.now(), r0 = this.reads;
    const snap = await this.propsRef.get(); this.reads++;
    const props = (snap.exists && snap.data().p) || {};
    await this.warmGlobals(props);
    const cid = String(req.clientId || ''), scope = this.scopeOf(Object.assign({}, req, { clientId: '' }), props);
    if (!scope.includes(cid)) return { ok: false, error: 'FORBIDDEN' };
    let q = this.recs(cid); if (req.from) q = q.where('d', '>=', String(req.from));
    const s = await q.get(); this.reads += s.size;
    const data = {}; s.forEach(d => { const x = d.data(); let o; try { o = JSON.parse(x.j); } catch (e) { o = {}; } o._id = x.id; (data[x.col] = data[x.col] || []).push(o); });
    return { ok: true, clientId: cid, data, t: { total: Date.now() - t0, reads: this.reads - r0 } };
  }
}

module.exports = { PUB, Engine2, MEMBER_COLS, LESSON_COLS, LOG_COLS, dateOf, memberOf, enc, addDays, kstToday };
