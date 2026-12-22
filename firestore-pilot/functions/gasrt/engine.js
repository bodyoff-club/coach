'use strict';
// Apps Script 코드(.gs)를 고치지 않고 Node 에서 실행하는 엔진.
//  1) 요청마다 Firestore 의 meta/props(탭 버전 도장) 문서 하나만 읽어서, 바뀐 탭만 다시 받아요 (나머지는 서버 메모리)
//  2) .gs 코드를 새 실행 공간에서 그대로 실행해요 (Apps Script 처럼 요청마다 전역 변수가 새로 시작)
//  3) 저장한 내용이 있으면 Firestore 트랜잭션으로 한 번에 써요. 그 사이 다른 저장이 같은 탭을 바꿨으면 처음부터 다시 실행해요
//     (Apps Script 의 스크립트 잠금 대신. 서로 다른 탭끼리는 기다리지 않아요)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { makeGlobals } = require('./shims');

const PROPS_DOC = 'meta/props';
const colName = c => 't_' + c;
const docId = id => (id === '.' || id === '..' || id.startsWith('__') || id.includes('/') || Buffer.byteLength(id) > 700)
  ? 'b64.' + Buffer.from(id).toString('base64url') : id;

class NeedCol extends Error { constructor(col) { super('NEED_COL'); this.col = col; } }
class Conflict extends Error { constructor() { super('CONFLICT'); } }

// .gs 파일 읽기 + 테스트 값 끼워 넣기 (비밀번호는 저장소가 아니라 비밀값에서)
function loadSources(dir, opts) {
  const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
  let code = read('Code.gs');
  const slots = opts.slotPasses || {};
  code = code.replace(/const SLOTS = \{[\s\S]*?\n\};/, block => block.replace(/^(\s*)(\w+)(:\s*\{[^\n]*?pass:\s*)'[^']*'/mg,
    (m, sp, key, mid) => sp + key + mid + JSON.stringify(slots[key] || '여기에-비밀번호-입력')));
  if (opts.slotDefs) {   // [멀티센터] 센터 설정의 강사 자리로 SLOTS 를 통째로 바꿔요 (센터마다 이름·개수가 달라도 코드 배포 없이)
    const keys = Object.keys(opts.slotDefs).filter(k => /^[a-z][a-z0-9]{0,15}$/.test(k));
    if (keys.indexOf('admin') < 0) throw new Error('SLOT_ADMIN');
    keys.sort((a, b) => (a === 'admin' ? -1 : b === 'admin' ? 1 : 0));
    const body = keys.map(k => '  ' + k + ': { name: ' + JSON.stringify(String(opts.slotDefs[k].name || k).slice(0, 20)) + ', pass: ' + JSON.stringify(slots[k] || '여기에-비밀번호-입력') + ', on: ' + (opts.slotDefs[k].on !== false) + (opts.slotDefs[k].old ? ', old: ' + JSON.stringify(String(opts.slotDefs[k].old).slice(0, 20)) : '') + ' }').join(',\n');
    code = code.replace(/const SLOTS = \{[\s\S]*?\n\};/, () => 'const SLOTS = {\n' + body + '\n};');
    code = code.replace(/const SLOT_ORDER = \[[^\]]*\];/, () => 'const SLOT_ORDER = ' + JSON.stringify(keys) + ';');
    // [12-22 진우님] 화면에 보이는 강사 순서 = 강사 설정 순서(대표 먼저, 그다음 강사 번호 no). 로그인 확인 순서(SLOT_ORDER)는 그대로 둬요
    const noOf = k => { const d = opts.slotDefs[k] || {}; if (Number.isInteger(d.no) && d.no > 0) return d.no; const m = /^강사\s*(\d{1,3})$/.exec(String(d.name || '')); return m ? Number(m[1]) : 999; };
    const view = keys.slice().sort((a, b) => (a === 'admin' ? -1 : b === 'admin' ? 1 : noOf(a) - noOf(b) || keys.indexOf(a) - keys.indexOf(b)));
    code += '\nvar SLOT_VIEW_ = ' + JSON.stringify(view) + ';\n';
  }
  const setConst = (name, val) => { code = code.replace(new RegExp('const ' + name + " = '[^']*'"), 'const ' + name + ' = ' + JSON.stringify(val)); };
  if (opts.customerSite != null) setConst('CUSTOMER_SITE', opts.customerSite);
  if (opts.coachSite != null) setConst('COACH_SITE', opts.coachSite);
  setConst('BUILD_', opts.build || '[Firestore 시험]');
  if (opts.push) {   // [운영] 앱 푸시 켜기·발신 연락처는 센터 설정에서 (코드에 이메일을 넣지 않아요)
    code = code.replace(/(const PUSH = \{[\s\S]*?\n\s*on:\s*)(true|false)/, (m, a) => a + (opts.push.on === true));
    if (opts.push.subject && /^(mailto:[^\s'"\\]+@[^\s'"\\]+|https:\/\/[^\s'"\\]+)$/.test(opts.push.subject)) code = code.replace(/(const PUSH = \{[\s\S]*?\n\s*subject:\s*)'[^']*'/, (m, a) => a + JSON.stringify(opts.push.subject));
  }
  const files = [['Calc.gs', read('Calc.gs')], ['Code.gs', code], ['MemberApp.gs', read('MemberApp.gs')], ['TeamApp.gs', read('TeamApp.gs')]];
  if (opts.extra) opts.extra.forEach(f => files.push([path.basename(f), fs.readFileSync(f, 'utf8')]));
  files.push(['store-override.js', fs.readFileSync(path.join(__dirname, 'store-override.js'), 'utf8')]);
  files.push(['notify.js', fs.readFileSync(path.join(__dirname, 'notify.js'), 'utf8')]);
  files.push(['access.js', fs.readFileSync(path.join(__dirname, 'access.js'), 'utf8')]);   // 회원앱 이용 권한 (수강권 상태 연동, 새 서버 전용)   // 회원앱 알림함·푸시 (저장 함수를 감싸요, 새 서버 전용)
  files.push(['payroll.js', fs.readFileSync(path.join(__dirname, 'payroll.js'), 'utf8')]);   // 급여 정산·월 마감 (새 서버 전용)
  const calcHash = crypto.createHash('sha256').update(read('Calc.gs')).digest('hex').slice(0, 12);
  const calcVer = (read('Calc.gs').match(/BOG_CALC_VERSION_\s*=\s*'([^']*)'/) || [])[1] || '';
  return { scripts: files.map(([name, src]) => new vm.Script(src, { filename: name })), calcHash, calcVer };
}

class Engine {
  constructor(db, opts) {
    this.db = db;
    this.opts = opts;
    this.src = loadSources(opts.gasDir, opts);
    this.cols = new Map();   // 탭 → { ver, rows: Map(id → JSON 글자) }
    this.propsRef = db.doc(PROPS_DOC);
    this.stats = { loads: 0, docsRead: 0 };
  }

  async loadCol(col, ver) {
    const snap = await this.db.collection(colName(col)).get();
    const rows = new Map();
    snap.forEach(d => { const x = d.data(); rows.set(x.id, x.j); });
    this.cols.set(col, { ver, rows });
    this.stats.loads++; this.stats.docsRead += snap.size; this.reads = (this.reads || 0) + Math.max(1, snap.size);
  }

  // 서버가 새로 켜질 때 모든 탭을 한 번에 받아 둬요 (첫 요청이 탭마다 다시 실행되지 않게)
  warm() {
    if (!this._warm) this._warm = (async () => {
      const snap = await this.propsRef.get(), props = (snap.exists && snap.data().p) || {};
      const cols = (await this.db.listCollections()).map(c => c.id).filter(id => id.startsWith('t_')).map(id => id.slice(2));
      await Promise.all(cols.filter(c => !this.cols.has(c)).map(c => this.loadCol(c, props['V_' + c] || '0')));
    })().catch(e => { this._warm = null; console.error('warm', e); });
    return this._warm;
  }

  // 버전 도장이 바뀐 탭만 다시 받아요
  async refresh(props) {
    const stale = [...this.cols.entries()].filter(([c, v]) => v.ver !== (props['V_' + c] || '0')).map(([c]) => c);
    await Promise.all(stale.map(c => this.loadCol(c, props['V_' + c] || '0')));
    return stale.length;
  }

  host(run) {
    const self = this;
    const base = col => { const c = self.cols.get(col); if (!c) { run.missing.add(col); throw new NeedCol(col); } return c.rows; };
    const view = col => {   // 이번 요청에서 저장한 내용을 반영한 탭 (id → JSON 글자)
      run.reads.add(col);
      const w = run.writes.get(col), b = base(col);
      if (!w) return b;
      const m = new Map(b);
      w.forEach((j, id) => { if (j === null) m.delete(id); else m.set(id, j); });
      return m;
    };
    const parse = (id, j) => { let o; try { o = JSON.parse(j) || {}; } catch (e) { o = {}; } o._id = id; return o; };
    return {
      rows(col) { const out = []; view(col).forEach((j, id) => out.push(parse(id, j))); return out; },
      get(col, id) { const j = view(col).get(id); return j == null ? null : parse(id, j); },
      apply(col, ops) {
        const cur = view(col);
        if (!run.writes.has(col)) run.writes.set(col, new Map());
        const w = run.writes.get(col);
        const now = new Date().toISOString();
        ops.forEach(o => {
          const id = String(o.id);
          const had = w.has(id) ? w.get(id) : cur.get(id);
          if (o.op === 'patch') {
            if (had == null) return;
            const x = JSON.parse(had); delete x._id;
            Object.keys(o.data || {}).forEach(k => { if (o.data[k] === null) delete x[k]; else x[k] = o.data[k]; });
            w.set(id, JSON.stringify(x));
          } else if (o.op === 'put') {
            const x = JSON.parse(JSON.stringify(o.data || {}));
            w.set(id, JSON.stringify(x));
          } else if (had != null) w.set(id, null);
          else w.delete(id);
        });
        run.writeAt = now;
      },
      bumped(cols) { cols.forEach(c => run.bumped.add(c)); }
    };
  }

  exec(run, body, method, params) {
    const g = makeGlobals(run, this.opts);
    g.__HOST = this.host(run);
    const ctx = vm.createContext(g);
    this.src.scripts.forEach(s => s.runInContext(ctx));
    if (method === 'RUN') return ctx[params.fn].apply(null, params.args || []);
    const out = ctx.doPost({ postData: { contents: body, type: 'text/plain' }, parameter: {} });
    return out && out._text != null ? out._text : JSON.stringify(out);
  }

  // 요청 하나 처리. 반환: { text, t }
  async handle(body, method = 'POST', params = {}) {
    const t0 = Date.now(), r0 = this.reads || 0;
    let dbMs = 0, gasMs = 0, attempts = 0;
    const timed = async p => { const a = Date.now(); try { return await p; } finally { dbMs += Date.now() - a; } };
    if (!this.cols.size) await timed(this.warm());
    for (;;) {
      attempts++;
      if (attempts > 8) throw new Error('BUSY');
      const snap = await timed(this.propsRef.get()); this.reads = (this.reads || 0) + 1;
      const props = (snap.exists && snap.data().p) || {};
      await timed(this.refresh(props));
      const run = { props: Object.assign({}, props), propsDirty: {}, reads: new Set(), writes: new Map(), bumped: new Set(), missing: new Set(), logs: [] };
      let result;
      const a = Date.now();
      try { result = this.exec(run, body, method, params); }
      catch (e) { if (!run.missing.size) throw e; }
      gasMs += Date.now() - a;
      // 처음 쓰는 탭이 있었으면 받아 온 뒤 처음부터 다시 실행해요 (.gs 코드가 오류를 잡아 { ok:false } 로 바꿔도 마찬가지)
      if (run.missing.size) { await timed(Promise.all([...run.missing].map(c => this.loadCol(c, props['V_' + c] || '0')))); attempts--; continue; }
      const hasWrites = [...run.writes.values()].some(m => m.size) || Object.keys(run.propsDirty).length;
      if (!hasWrites) return { result, t: { total: Date.now() - t0, gas: gasMs, db: dbMs, tries: attempts, reads: (this.reads || 0) - r0 }, logs: run.logs };
      let newProps;
      try {
        await timed(this.db.runTransaction(async tx => {
          const cur = ((await tx.get(this.propsRef)).data() || {}).p || {}; this.reads++;
          const touched = new Set([...run.reads, ...run.writes.keys()]);
          touched.forEach(c => { if ((cur['V_' + c] || '0') !== (props['V_' + c] || '0')) throw new Conflict(); });
          Object.keys(run.propsDirty).forEach(k => { if (!/^(V_|VER$)/.test(k) && (cur[k] || null) !== (props[k] || null)) throw new Conflict(); });
          const stamp = Date.now() + '-' + Math.floor(Math.random() * 1e6);
          newProps = Object.assign({}, cur);
          Object.keys(run.propsDirty).forEach(k => { if (k in run.props) newProps[k] = run.props[k]; else delete newProps[k]; });
          let n = 0;
          run.writes.forEach((m, col) => {
            if (!m.size) return;
            if (!run.bumped.has(col)) newProps['V_' + col] = stamp;   // 버전 표시 없이 저장한 탭도 다른 서버 인스턴스가 다시 읽게
            m.forEach((j, id) => {
              const ref = this.db.collection(colName(col)).doc(docId(id));
              if (j === null) tx.delete(ref); else tx.set(ref, { id, j, u: run.writeAt });
              n++;
            });
          });
          if (n > 480) throw new Error('TOO_MANY_WRITES');
          tx.set(this.propsRef, { p: newProps });
        }));
      } catch (e) {
        if (e instanceof Conflict) continue;   // 다른 저장이 먼저 끝났어요 → 최신 내용으로 다시 실행
        throw e;
      }
      // 이 인스턴스의 메모리도 저장 후 내용으로 맞춰요 (다음 요청에서 다시 읽지 않게)
      run.writes.forEach((m, col) => {
        const c = this.cols.get(col);
        if (!c) return;
        m.forEach((j, id) => { if (j === null) c.rows.delete(id); else c.rows.set(id, j); });
        c.ver = newProps['V_' + col] || '0';
      });
      return { result, t: { total: Date.now() - t0, gas: gasMs, db: dbMs, tries: attempts, reads: (this.reads || 0) - r0 }, logs: run.logs };
    }
  }
}

module.exports = { Engine, loadSources, colName, docId, PROPS_DOC };
