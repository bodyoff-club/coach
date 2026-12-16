/* ───────── BODY OFF TEAM (강사용 모바일 앱) 서버 ─────────
   기존 Code.gs 는 2줄만 고쳐요 (README 참고). 기존 탭·요청·회원앱·고객 링크는 그대로예요.
   새 탭: staff(강사 설정), leads(상담 회원), notices(대표 알림·이관 기록). 기존 COLS 에 넣지 않아서
   PC 코치 화면이 받는 데이터(all)는 바뀌지 않아요.
   요청: { as:'coach', pass, op:'t…' } → teamOp_() — 매 요청마다 auth_() 로 슬롯 비밀번호와 중지 여부를 확인해요. */

const TEAM_OPS_ = { tsales: true, tall: true, tstaff: true, talias: true, tstop: true, tgrant: true, ttransfer: true, tlead: true, tconvert: true, tpass: true, tread: true, tlesson: true };
const TEAM_MOPS_ = { tlessons: true, tlack: true, tlask: true, tpasses: true };   // 회원앱 요청 (Code.gs capi 훅 1줄)
const TEAM_COLS_ = ['staff', 'leads', 'notices', 'passes', 'lessonpub', 'lessonacks', 'lessondrafts'];
const PASS_METHODS_ = ['현금', '카드', '계좌이체'];
const TEAM_PALETTE_ = ['#aa91dd', '#68bc98', '#ee9986', '#77bade', '#bea050', '#d481aa', '#88a668', '#b5916d', '#7d8fbd', '#d79a55'];   // v37 강사 색 10가지 (라벤더·민트·피치·스카이블루·버터 옐로·로즈·세이지·샌드·더스티 블루·살구) — 순서 그대로
const TEAM_RESERVED_ = ['나', '전체', '관리자'];
const LEAD_STAGES_ = ['상담 중', '체험 PT 예정', '체험 PT 완료', '보류'];

function teamOp_(req, who) {
  switch (req.op) {
    case 'tall': return req.full ? teamFull_(who) : teamAll_(who);
    case 'tsales': adminOnly_(who); return salesMonth_(req);   // 대표만 (화면에서 비밀번호를 다시 넣어야 불러요)
    case 'talias': return teamLocked_(function () { return teamAlias_(who.slot, req.alias, who); });
  }
  // 아래는 쓰기 요청이에요. 한 번에 하나씩 처리해서 중복 클릭·동시 저장이 섞이지 않게 해요
  return teamLocked_(function () {
    switch (req.op) {
      case 'tstaff': adminOnly_(who); return teamStaffSave_(req);
      case 'tstop': adminOnly_(who); return teamStop_(req);
      case 'tgrant': adminOnly_(who); return teamGrant_(req);
      case 'ttransfer': adminOnly_(who); return teamTransfer_(req, who);
      case 'tlead': return leadSave_(req, who);
      case 'tconvert': return leadConvert_(req, who);
      case 'tpass': return passOp_(req, who);
      case 'tread': adminOnly_(who); return noticeRead_(req);
      case 'tlesson': return lessonPublish_(req, who);
    }
    throw new Error('BAD_OP');
  });
}
function teamLocked_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function adminOnly_(who) { if (!who || who.role !== 'admin') throw new Error('FORBIDDEN'); }
function teamSave_(col, id, data) { applyOps_(col, [{ op: 'put', id: id, data: data }]); bumpCols_([col]); }
function passPrint_(code) {   // 비밀번호 자체는 저장하지 않고, 바뀌었는지만 알 수 있는 지문(해시)을 남겨요
  const p = (SLOTS[code] && SLOTS[code].pass) || '';
  return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'teamslot|' + code + '|' + p + '|' + secret_(), Utilities.Charset.UTF_8)).slice(0, 24);
}

/* ── 강사(슬롯) ── 슬롯 코드는 그대로 고유 ID. 같은 슬롯을 새 강사가 쓰면 gen(근무 차수)이 올라가요.
   수업기록·정산은 slot + gen 으로 묶어서 이전 강사의 기록과 섞이지 않아요. */
function staffRow_(code) {
  const r = crow_('staff').filter(function (x) { return x._id === code; })[0] || {};
  const gen = Number(r.gen) || 1;
  return {
    code: code, defName: slotName_(code), alias: r.stopped ? slotName_(code) : (r.alias || slotName_(code)), color: r.color || '',
    stopped: !!r.stopped, gen: gen, tenures: Array.isArray(r.tenures) && r.tenures.length ? r.tenures : [{ gen: gen, from: '' }],
    pay: r.pay || null, stopPrint: r.stopPrint || '', stoppedAt: r.stoppedAt || ''
  };
}
function teamStopped_(code) {   // auth_() 에서 매 요청 확인 (대표 슬롯은 중지할 수 없어요)
  if (code === 'admin') return false;
  try { return !!(crow_('staff').filter(function (x) { return x._id === code; })[0] || {}).stopped; } catch (e) { return false; }
}
function teamCodes_() { return SLOT_ORDER.filter(slotListed_); }
function publicStaff_(s, full) {
  const o = { code: s.code, defName: s.defName, alias: s.alias, color: s.color, active: !s.stopped && slotActive_(s.code), stopped: s.stopped, gen: s.gen };
  if (full) { o.tenures = s.tenures; o.pay = s.pay; o.stoppedAt = s.stoppedAt; }
  return o;
}
function teamAll_(who) {
  const isAdmin = who.role === 'admin', mine = staffRow_(who.slot);
  const staff = teamCodes_().map(function (c) { return publicStaff_(staffRow_(c), isAdmin); });   // 강사는 다른 강사의 급여 설정을 받지 않아요
  const mineIds = {}; if (!isAdmin) crow_('clients').forEach(function (c) { if (ownerOf_(c) === who.slot) mineIds[c._id] = true; });
  const leads = crow_('leads').filter(function (l) { return isAdmin || (l.clientId ? !!mineIds[l.clientId] : l.owner === who.slot); });   // 전환된 상담 기록은 지금 그 회원을 맡은 강사가 봐요
  const notices = isAdmin ? crow_('notices').slice(-200) : [];
  const trByC = {}; crow_('training').forEach(function (r) { (trByC[r.clientId] = trByC[r.clientId] || []).push(r); });
  const passes = crow_('passes').filter(function (p) { return isAdmin || !!mineIds[p.clientId]; }).map(function (p) { return Object.assign({}, p, { usage: passUsage_(p, trByC[p.clientId] || []) }); });   // 강사는 본인 담당 회원 수강권만 (결제금액·결제일 포함). 잔여는 서버에서 계산
  const lessonState = lessonStates_(function (cid) { return isAdmin || !!mineIds[cid]; });
  const lessonDrafts = crow_('lessondrafts').filter(function (d) { return isAdmin || !!mineIds[d.clientId]; });   // 임시저장 수업일지: 담당 강사·대표만
  return { ok: true, lessonDrafts: lessonDrafts, me: { slot: who.slot, role: who.role, gen: mine.gen, alias: mine.alias, color: mine.color }, staff: staff, leads: leads, notices: notices, passes: passes, methods: PASS_METHODS_, lessonState: lessonState, palette: TEAM_PALETTE_, stages: LEAD_STAGES_, siteUrl: String(CUSTOMER_SITE || ''), today: today_() };
}
/* 한 번의 요청으로 코치 데이터(all) + TEAM 데이터(tall)를 함께 (모바일: 요청 2번 → 1번, 같은 실행 안에서 캐시를 같이 써요) */
function teamFull_(who) {
  const t0 = Date.now();
  if (typeof apubMigrateOnce_ === 'function') apubMigrateOnce_();
  const all = loadAll_(who), t1 = Date.now();
  all.appUrl = appUrl_(); all.appFixed = !!FIXED_APP_URL; all.siteUrl = String(CUSTOMER_SITE || '');
  all.me = { slot: who.slot, role: who.role, name: who.name };
  all.slots = who.role === 'admin' ? activeSlots_() : [{ code: who.slot, name: who.name }];
  const r = teamAll_(who); r.all = all; r.t = { all: t1 - t0, team: Date.now() - t1, total: Date.now() - t0 };
  return r;
}
function aliasOk_(code, alias) {
  alias = String(alias || '').trim();
  if (!/^[가-힣A-Za-z0-9 ]{1,10}$/.test(alias)) throw new Error('BAD_ALIAS');
  if (TEAM_RESERVED_.indexOf(alias) >= 0) throw new Error('BAD_ALIAS');
  teamCodes_().forEach(function (c) {
    if (c === code) return;
    const s = staffRow_(c);
    if (s.alias.toLowerCase() === alias.toLowerCase() || s.defName.toLowerCase() === alias.toLowerCase()) throw new Error('DUP_ALIAS');
  });
  return alias;
}
function colorOk_(code, color) {
  if (TEAM_PALETTE_.indexOf(color) < 0) throw new Error('BAD_COLOR');
  const used = teamCodes_().filter(function (c) { return c !== code && !staffRow_(c).stopped; }).map(function (c) { return staffRow_(c).color; });
  const free = TEAM_PALETTE_.filter(function (x) { return used.indexOf(x) < 0; });
  if (free.length && used.indexOf(color) >= 0) throw new Error('DUP_COLOR');   // 빈 색이 있는 동안은 겹치지 않게
  return color;
}
function rawStaff_(code) { return crow_('staff').filter(function (x) { return x._id === code; })[0] || {}; }
function writeStaff_(code, patch) {
  const cur = rawStaff_(code), o = {};
  Object.keys(cur).forEach(function (k) { if (k !== '_id') o[k] = cur[k]; });
  Object.keys(patch).forEach(function (k) { o[k] = patch[k]; });
  if (!o.gen) o.gen = 1;
  if (!Array.isArray(o.tenures) || !o.tenures.length) o.tenures = [{ gen: o.gen, from: '' }];
  teamSave_('staff', code, o);
}
function teamAlias_(code, alias, who) {
  if (staffRow_(code).stopped) throw new Error('BAD_PASS');
  writeStaff_(code, { alias: aliasOk_(code, alias) });
  return { ok: true };
}
function payOk_(p) {
  if (p == null) return null;
  const n = function (v) { v = Number(v); if (!Number.isSafeInteger(v) || v < 0) throw new Error('BAD_PAY'); return v; };
  const o = { base: n(p.base || 0), mode: p.mode === 'pct' ? 'pct' : 'fixed' };
  if (o.mode === 'fixed') o.rate = n(p.rate || 0);
  else {
    const seen = {};
    o.rules = (Array.isArray(p.rules) ? p.rules : []).map(function (r) {
      const count = n(r.count), pct = Number(r.pct);
      if (count < 1 || seen[count] || !(pct >= 0 && pct <= 100)) throw new Error('BAD_PAY');
      seen[count] = true; return { count: count, pct: pct };
    });
    if (!o.rules.length) throw new Error('BAD_PAY');
  }
  return o;
}
function teamStaffSave_(req) {
  const code = String(req.code || '');
  if (teamCodes_().indexOf(code) < 0) throw new Error('BAD_SLOT');
  const s = staffRow_(code), patch = {};
  if (s.stopped) throw new Error('STOPPED');
  if (req.alias != null) patch.alias = aliasOk_(code, req.alias);
  if (req.color != null) patch.color = colorOk_(code, req.color);
  if (req.pay != null) patch.pay = payOk_(req.pay);   // 정산 규칙: 이후 확정되는 달부터 적용 (확정된 달은 확정 당시 규칙을 따로 보관할 예정)
  writeStaff_(code, patch);
  return { ok: true };
}
function teamStop_(req) {
  const code = String(req.code || '');
  if (code === 'admin' || teamCodes_().indexOf(code) < 0) throw new Error('BAD_SLOT');
  const s = staffRow_(code);
  if (s.stopped) return { ok: true, already: true };
  const today = today_(), ten = s.tenures.slice();
  ten[ten.length - 1] = Object.assign({}, ten[ten.length - 1], { to: today, alias: s.alias });   // 이전 강사의 닉네임을 근무 기록에 남겨요
  writeStaff_(code, { stopped: true, stoppedAt: today, alias: '', color: '', tenures: ten, stopPrint: passPrint_(code) });   // 닉네임은 기본 이름으로 돌아가요
  notice_('권한 중지', { coach: s.alias, slot: code, gen: s.gen, detail: '담당 회원 ' + ownedIds_(code).length + '명은 그대로 보류돼요' });
  return { ok: true, members: ownedIds_(code).length, leads: openLeads_(code).length };
}
function teamGrant_(req) {
  const code = String(req.code || '');
  if (code === 'admin' || teamCodes_().indexOf(code) < 0) throw new Error('BAD_SLOT');
  const s = staffRow_(code);
  if (!s.stopped) throw new Error('NOT_STOPPED');
  if (s.stopPrint && s.stopPrint === passPrint_(code)) throw new Error('SAME_PASS');   // 이전 강사 비밀번호 그대로면 발급하지 않아요 (Code.gs SLOTS 비밀번호를 바꾸고 재배포 후 다시)
  if (ownedIds_(code).length || openLeads_(code).length) throw new Error('HAS_MEMBERS');   // 이전 강사의 보류 회원·상담 회원을 먼저 이관해야 새 강사와 섞이지 않아요
  const gen = s.gen + 1, ten = s.tenures.concat([{ gen: gen, from: today_() }]);
  const patch = { stopped: false, stoppedAt: '', gen: gen, tenures: ten, pay: null, alias: req.alias != null ? aliasOk_(code, req.alias) : '' };
  if (req.color != null) patch.color = colorOk_(code, req.color);
  writeStaff_(code, patch);
  notice_('권한 발급', { coach: patch.alias || s.defName, slot: code, gen: gen });
  return { ok: true, gen: gen };
}
function openLeads_(code) { return crow_('leads').filter(function (l) { return l.owner === code && !l.clientId; }).map(function (l) { return l._id; }); }
function ownedIds_(code) { return rows_('clients').filter(function (c) { return ownerOf_(c) === code; }).map(function (c) { return c._id; }); }
function teamTransfer_(req, who) {
  const to = String(req.to || ''), ids = Array.isArray(req.ids) ? req.ids.map(String) : [], lids = Array.isArray(req.leadIds) ? req.leadIds.map(String) : [];
  if ((!ids.length && !lids.length) || ids.length + lids.length > 500) throw new Error('BAD_REQ');
  if (to !== 'admin' && (teamCodes_().indexOf(to) < 0 || staffRow_(to).stopped || !slotActive_(to))) throw new Error('BAD_OWNER');
  const all = {}; rows_('clients').forEach(function (c) { all[c._id] = c; });
  const ops = [], moved = [];
  ids.forEach(function (id) {
    const c = all[id]; if (!c) throw new Error('NOT_FOUND');
    const from = ownerOf_(c); if (from === to) return;
    ops.push({ op: 'patch', id: id, data: { owner: to } });   // 회원 ID·기록은 그대로, 담당만 바뀌어요
    moved.push({ id: id, name: c.name || '', from: from, fromGen: staffRow_(from).gen });
  });
  if (ops.length) { applyOps_('clients', ops); bumpCols_(['clients']); }
  if (lids.length) {   // 상담 회원(아직 전환 전)도 같은 방식으로 담당만 바꿔요
    const lops = [];
    crow_('leads').forEach(function (l) {
      if (lids.indexOf(l._id) < 0 || l.clientId || l.owner === to) return;
      const o = {}; Object.keys(l).forEach(function (k) { if (k !== '_id') o[k] = l[k]; }); o.owner = to;
      lops.push({ op: 'put', id: l._id, data: o });
    });
    if (lops.length) { applyOps_('leads', lops); bumpCols_(['leads']); }
  }
  moved.forEach(function (m) { notice_('회원 이관', { member: m.name, clientId: m.id, slot: to, from: m.from, fromGen: m.fromGen, coach: staffRow_(to).alias, detail: staffRow_(m.from).alias + ' → ' + staffRow_(to).alias + (req.note ? ' · ' + String(req.note).slice(0, 200) : '') }); });
  return { ok: true, moved: moved.length };
}
function notice_(kind, o) {
  const id = 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  teamSave_('notices', id, Object.assign({ kind: kind, date: today_(), at: new Date().toISOString(), read: false }, o));
}

function noticeRead_(req) {   // 대표 알림 확인 표시
  const want = {}; (Array.isArray(req.ids) ? req.ids : []).slice(0, 200).forEach(function (i) { want[String(i)] = 1; });
  const ops = crow_('notices').filter(function (n) { return want[n._id] && !n.read; }).map(function (n) { return { op: 'patch', id: n._id, data: { read: true, readAt: new Date().toISOString() } }; });
  if (ops.length) { applyOps_('notices', ops); bumpCols_(['notices']); }
  return { ok: true, n: ops.length };
}

/* ── 상담 회원 (leads) ── 정식 회원(clients)과 따로 보관. 전환하면 clients 에 새 회원을 만들고 서로 연결해요. */
function leadSave_(req, who) {
  const isAdmin = who.role === 'admin', id = req.id ? String(req.id) : '';
  if (req.reqId) { const done = crow_('leads').filter(function (l) { return l.lastReq === String(req.reqId); })[0]; if (done) return { ok: true, id: done._id, dup: true }; }   // 같은 저장 버튼을 두 번 눌러도 한 번만
  const cur = id ? crow_('leads').filter(function (l) { return l._id === id; })[0] : null;
  if (id && !cur) throw new Error('NOT_FOUND');
  if (cur && !isAdmin && cur.owner !== who.slot) throw new Error('FORBIDDEN');
  if (cur && cur.clientId) throw new Error('CONVERTED');
  const e = req.entry || {}, body = String(e.body || '').trim().slice(0, 1000), date = String(e.date || '');
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today_() || LEAD_STAGES_.indexOf(e.stage) < 0) throw new Error('BAD_REQ');
  var owner = cur ? cur.owner : who.slot;
  if (isAdmin && req.owner != null) { owner = String(req.owner); if (teamCodes_().indexOf(owner) < 0 || staffRow_(owner).stopped) throw new Error('BAD_OWNER'); }
  const name = cur ? cur.name : String(req.name || '').trim().slice(0, 30);
  if (!name) throw new Error('BAD_REQ');
  const hist = (cur && Array.isArray(cur.history) ? cur.history : []).concat([{ date: date, stage: e.stage, body: body, by: who.slot, gen: staffRow_(who.slot).gen }])
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  const nid = id || ('L' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36));
  const o = { name: name, owner: owner, kind: req.kind === '선수' ? '선수' : (cur && cur.kind) || '웰니스러버', history: hist, createdAt: (cur && cur.createdAt) || today_() };
  if (req.reqId) o.lastReq = String(req.reqId).slice(0, 40);
  teamSave_('leads', nid, o);
  return { ok: true, id: nid };
}
function normName_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
function leadConvert_(req, who) {
  const isAdmin = who.role === 'admin', id = String(req.id || '');
  const l = crow_('leads').filter(function (x) { return x._id === id; })[0];
  if (!l) throw new Error('NOT_FOUND');
  if (!isAdmin && l.owner !== who.slot) throw new Error('FORBIDDEN');
  if (l.clientId) return { ok: true, clientId: l.clientId, already: true };   // 두 번 눌러도 회원은 한 명만
  const owner = String(req.owner || l.owner);   // 전환할 때 담당 강사 선택 (강사가 다른 강사에게 넘길 수도 있어요)
  if (owner !== 'admin' && (teamCodes_().indexOf(owner) < 0 || staffRow_(owner).stopped || !slotActive_(owner))) throw new Error('BAD_OWNER');
  const same = rows_('clients').filter(function (c) { return normName_(c.name) === normName_(l.name); });
  if (same.length && req.force !== true) return { ok: false, error: 'DUP_NAME', count: same.length };   // 같은 이름 회원이 있으면 한 번 더 확인받아요
  const cid = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);   // PC 화면과 같은 회원 ID 형식
  applyOps_('clients', [{ op: 'put', id: cid, data: { name: l.name, type: l.kind || '웰니스러버', sport: '', sex: '', age: null, note: '', createdAt: today_(), owner: owner, leadId: id } }]);
  const o = {}; Object.keys(l).forEach(function (k) { if (k !== '_id') o[k] = l[k]; });
  o.clientId = cid; o.convertedAt = today_(); o.convertedBy = who.slot;
  applyOps_('leads', [{ op: 'put', id: id, data: o }]);
  bumpCols_(['clients', 'leads']);
  notice_('상담 회원 전환', { member: l.name, clientId: cid, slot: owner, coach: staffRow_(owner).alias, detail: '상담 ' + (l.history || []).length + '건 연결' });
  return { ok: true, clientId: cid };
}


/* ── 수강권 (passes) ──────────────────────────────────────────────
   type 'new'     = 신규 결제: 결제일 기준 매출, 시작일부터 수업일지로 자동 차감. 대표·담당 강사 등록 (강사 등록 시 대표 알림)
   type 'migrate' = 기존 수강권 이관(대표만): 매출에 넣지 않음. 기준일(from) 당일 수업부터 차감·급여 집계,
                    그 전 사용분은 used0 { regular, service } 로 고정 (최초 횟수 − 기준일 수업 차감 전 남은 횟수)
   차감 횟수는 저장하지 않고 수업일지(training)에서 매번 계산해요 → 같은 일지가 두 번 차감되지 않아요.
   결제: payments [{ method: 현금|카드|계좌이체, amount }] 합계 = cost (복합결제). 결제금액 수정은 대표만.
   급여 회당 기준 = cost ÷ regular (이관도 같음). 모든 변경은 log [{ at, by, act, ... }] 에 남겨요.
   강사 간 회원 이관(ttransfer)과는 별개 기능이에요. */
function isDate_(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !isNaN(Date.parse(d)); }
function intIn_(v, lo, hi) { const n = Number(v); if (!Number.isSafeInteger(n) || n < lo || n > hi) throw new Error('BAD_PASS_VALUE'); return n; }
function addDay_(d, n) { return new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10); }
function payments_(list, cost, required) {
  const ps = (Array.isArray(list) ? list : []).map(function (x) { return { method: String(x && x.method || ''), amount: intIn_(x && x.amount, 0, 1e9) }; }).filter(function (x) { return x.amount > 0 || PASS_METHODS_.indexOf(x.method) >= 0; });
  if (!ps.length) { if (required) throw new Error('BAD_METHOD'); return []; }
  ps.forEach(function (x) { if (PASS_METHODS_.indexOf(x.method) < 0 || x.amount <= 0) throw new Error('BAD_METHOD'); });
  if (ps.reduce(function (a, x) { return a + x.amount; }, 0) !== cost) throw new Error('PAY_SUM');
  return ps;
}
function methodText_(ps) { return ps.map(function (x) { return x.method; }).filter(function (m, i, a) { return a.indexOf(m) === i; }).join('+'); }
function passLog_(who, act, o) { return Object.assign({ at: new Date().toISOString(), by: who.slot, gen: staffRow_(who.slot).gen, act: act }, o || {}); }
/* 차감 규칙 (PC·모바일 공통, 여기서만 계산):
   수업 유형(kind)이 없는 일지 = 일반 운동기록 → 차감 안 함
   use 가 있으면 use === '차감' 일 때만, 없으면 체험 PT 를 뺀 수업은 차감
   서비스 수업은 서비스 횟수에서, 나머지는 유료 횟수에서
   범위: 이용기간(start~end) 안, 이관 기준일(from) 당일부터, 중단일(stop.date)까지 */
function lessonDebit_(r) { if (!r || !r.kind) return false; return r.use ? r.use === '차감' : r.kind !== '체험 PT'; }
function passUsage_(p, logs) {
  const from = p.from || p.start, u0 = p.used0 || { regular: 0, service: 0 }, stop = p.stop && p.stop.date;
  const recs = logs.filter(function (r) { const d = String(r.date || ''); return d >= p.start && d >= from && d <= p.end && (!stop || d <= stop); });
  const used = recs.filter(lessonDebit_), sv = used.filter(function (r) { return r.kind === '서비스'; }).length;
  const regular = used.length - sv + Number(u0.regular || 0), service = sv + Number(u0.service || 0);
  return { regular: regular, service: service, used: regular + service, left: Number(p.regular) + Number(p.service) - regular - service, leftRegular: Number(p.regular) - regular, leftService: Number(p.service) - service, ids: used.map(function (r) { return r._id; }) };
}
function passOp_(req, who) {
  const isAdmin = who.role === 'admin';
  const cid = String(req.clientId || ''), cl = crow_('clients').filter(function (c) { return c._id === cid; })[0];
  if (!cl) throw new Error('NO_CLIENT');
  if (!isAdmin && ownerOf_(cl) !== who.slot) throw new Error('FORBIDDEN');   // 강사는 본인 담당 회원만
  const mine = crow_('passes').filter(function (p) { return p.clientId === cid; }).sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });
  const today = today_();
  if (req.act === 'add') {
    if (req.reqId) { const done = mine.filter(function (p) { return p.lastReq === String(req.reqId); })[0]; if (done) return { ok: true, id: done._id, dup: true }; }
    const q = req.data || {}, type = q.type === 'migrate' ? 'migrate' : 'new';
    if (type === 'migrate' && !isAdmin) throw new Error('FORBIDDEN');   // 기존 수강권 최초 이관은 대표만
    const o = { clientId: cid, type: type, regular: intIn_(q.regular, 1, 1000), service: intIn_(q.service, 0, 1000), cost: intIn_(q.cost, 0, 1e9), paid: String(q.paid || ''), start: String(q.start || ''), end: String(q.end || '') };
    o.payments = payments_(q.payments, o.cost, type === 'new' && o.cost > 0); o.method = methodText_(o.payments);
    if (![o.paid, o.start, o.end].every(isDate_) || o.paid > today || o.start > o.end || o.end < today) throw new Error('BAD_PASS_DATE');
    if (type === 'new') {
      if (o.start > today) throw new Error('BAD_PASS_DATE');
      o.from = o.start; o.used0 = { regular: 0, service: 0 };
    } else {
      o.from = String(q.from || today);   // 기본값 = 등록일, 수정 가능
      if (!isDate_(o.from) || o.from < o.start || o.from > o.end || o.from > today) throw new Error('BAD_PASS_DATE');
      const lr = intIn_(q.leftRegular, 0, o.regular), ls = intIn_(q.leftService, 0, o.service);   // 기준일 수업 차감 전 남은 횟수
      o.used0 = { regular: o.regular - lr, service: o.service - ls };
    }
    const prev = mine[mine.length - 1];
    if (prev && !prev.stop && prev.end >= o.start) {   // v37 과 같이: 새 수강권 시작 전날 기존 수강권 종료 (잔여 이월 없음, 이용내역은 보관)
      if (prev.start >= o.start) throw new Error('BAD_PASS_DATE');
      if (prev.hold && prev.hold[0] <= today && today <= prev.hold[1]) throw new Error('ON_HOLD');
      applyOps_('passes', [{ op: 'patch', id: prev._id, data: { end: addDay_(o.start, -1), closedBy: 'next', log: (prev.log || []).concat([passLog_(who, 'close', { end: [prev.end, addDay_(o.start, -1)] })]) } }]);
    }
    Object.assign(o, { coach: ownerOf_(cl), gen: staffRow_(ownerOf_(cl)).gen, by: who.slot, createdAt: new Date().toISOString(), lastReq: req.reqId ? String(req.reqId).slice(0, 40) : '', log: [passLog_(who, type === 'new' ? 'add' : 'migrate')] });
    const id = 'P' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    teamSave_('passes', id, o);
    notice_(type === 'new' ? (isAdmin ? '수강권 등록' : '강사 수강권 등록') : '수강권 이관 등록', { member: cl.name, clientId: cid, slot: o.coach, coach: staffRow_(o.coach).alias, by: who.slot, read: isAdmin, detail: o.regular + '회권' + (o.service ? '+서비스 ' + o.service + '회' : '') + ' · ' + String(o.cost).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원' + (o.method ? ' · ' + o.method : '') + (type === 'new' ? '' : ' · 매출 제외 · 기준일 ' + o.from) });
    return { ok: true, id: id };
  }
  const p = mine.filter(function (x) { return x._id === String(req.id || ''); })[0];
  if (!p) throw new Error('NOT_FOUND');
  var data;
  if (req.act === 'hold') {   // v37 홀딩: 오늘부터 마지막 날까지, 그 일수만큼 만료일 연장 (담당 강사도 가능)
    const until = String(req.until || ''), reason = String(req.reason || '').trim().slice(0, 200);
    if (!isDate_(until) || until < today || !reason || p.end < today || p.start > today || p.stop) throw new Error('BAD_REQ');
    if (p.hold && p.hold[0] <= today && today <= p.hold[1]) throw new Error('ON_HOLD');
    const days = 1 + (Date.parse(until) - Date.parse(today)) / 86400000;
    data = { hold: [today, until], holdReason: reason, end: addDay_(p.end, days), log: (p.log || []).concat([passLog_(who, 'hold', { hold: [today, until], reason: reason, end: [p.end, addDay_(p.end, days)] })]) };
  } else if (req.act === 'unhold') {   // 오늘부터 해제: 쓰지 않은 홀딩 일수만큼 만료일을 당겨요
    if (!p.hold || !(p.hold[0] <= today && today <= p.hold[1])) throw new Error('BAD_REQ');
    const back = 1 + (Date.parse(p.hold[1]) - Date.parse(today)) / 86400000;
    data = { end: addDay_(p.end, -back), hold: p.hold[0] === today ? null : [p.hold[0], addDay_(today, -1)] };
    data.log = (p.log || []).concat([passLog_(who, 'unhold', { end: [p.end, data.end] })]);
  } else if (req.act === 'pay') {   // 결제금액·결제수단·결제일 수정은 대표만
    if (!isAdmin) throw new Error('FORBIDDEN');
    const cost = intIn_(req.cost, 0, 1e9), paid = String(req.paid || p.paid), reason = String(req.reason || '').trim().slice(0, 200);
    if (!isDate_(paid) || paid > today || !reason) throw new Error('BAD_REQ');
    const ps = payments_(req.payments, cost, p.type === 'new' && cost > 0);
    data = { cost: cost, payments: ps, method: methodText_(ps), paid: paid, log: (p.log || []).concat([passLog_(who, 'pay', { cost: [p.cost, cost], method: [p.method || '', methodText_(ps)], paid: [p.paid, paid], reason: reason })]) };
  } else if (req.act === 'stop') {   // 수강 중단 (+ 환불 요청). 담당 강사·대표. 중단일 다음 날부터 차감되지 않아요. 환불 요청액 0 = 환불 없이 중단
    if (p.stop) throw new Error('ALREADY');
    const date = String(req.date || today), reason = String(req.reason || '').trim().slice(0, 200), amount = intIn_(req.amount, 0, Number(p.cost) || 0);
    if (!isDate_(date) || date > today || date < p.start || !reason) throw new Error('BAD_REQ');
    const st = { date: date, reason: reason, amount: amount, status: amount > 0 ? '대기' : '중단', by: who.slot, at: new Date().toISOString(), coach: ownerOf_(cl) };
    data = { stop: st, log: (p.log || []).concat([passLog_(who, 'stop', { date: date, amount: amount, reason: reason })]) };
    if (p.hold && p.hold[1] > date) data.hold = p.hold[0] > date ? null : [p.hold[0], date];
    notice_(amount > 0 ? '환불 요청' : '수강 중단', { member: cl.name, clientId: cid, passId: p._id, slot: st.coach, coach: staffRow_(st.coach).alias, by: who.slot, read: isAdmin && amount === 0, detail: (amount > 0 ? '환불 요청 ' + amount + '원 · ' : '') + date + ' 중단 · ' + reason });
  } else if (req.act === 'refund') {   // 실제 환불 완료 기록은 대표만 (환불액·환불일·환불수단). 매출현황에 환불일 기준으로 빠져요
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (!p.stop || p.stop.status === '완료') throw new Error('BAD_REQ');
    const actual = intIn_(req.actual, 0, Number(p.cost) || 0), on = String(req.refundedOn || today), method = String(req.method || '');
    if (!isDate_(on) || on > today || on < p.paid || PASS_METHODS_.indexOf(method) < 0) throw new Error('BAD_REQ');
    data = { stop: Object.assign({}, p.stop, { status: '완료', actual: actual, completed: on, method: method, doneBy: who.slot, doneAt: new Date().toISOString() }), log: (p.log || []).concat([passLog_(who, 'refund', { actual: actual, completed: on, method: method })]) };
    notice_('수강권 환불 완료', { member: cl.name, clientId: cid, passId: p._id, slot: p.stop.coach || ownerOf_(cl), coach: staffRow_(p.stop.coach || ownerOf_(cl)).alias, by: who.slot, read: true, detail: method + ' ' + actual + '원 · ' + on });
  } else if (req.act === 'unstop') {   // 잘못 누른 중단 취소 (환불 완료 전, 대표만). 기록은 남겨요
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (!p.stop || p.stop.status === '완료') throw new Error('BAD_REQ');
    data = { stop: null, stops: (p.stops || []).concat([Object.assign({}, p.stop, { canceled: new Date().toISOString(), canceledBy: who.slot })]), log: (p.log || []).concat([passLog_(who, 'unstop', { date: p.stop.date })]) };
  } else throw new Error('BAD_OP');
  applyOps_('passes', [{ op: 'patch', id: p._id, data: data }]);
  bumpCols_(['passes']);
  return { ok: true };
}
/* 매출현황 (대표만): 신규 결제는 결제일, 환불은 실제 환불일 기준. 이관 수강권 결제는 매출에서 빼요(환불은 실제로 나간 돈이라 넣어요) */
function salesMonth_(req) {
  const key = String(req.month || today_().slice(0, 7)); if (!/^\d{4}-\d{2}$/.test(key)) throw new Error('BAD_REQ');
  const names = {}; crow_('clients').forEach(function (c) { names[c._id] = c.name; });
  const pays = [], refunds = [], by = {}; PASS_METHODS_.forEach(function (m) { by[m] = { paid: 0, refund: 0 }; });
  crow_('passes').forEach(function (p) {
    const coach = staffRow_(p.coach || 'admin').alias;
    if (p.type !== 'migrate' && String(p.paid || '').slice(0, 7) === key && Number(p.cost) > 0) {
      const list = p.payments && p.payments.length ? p.payments : [{ method: p.method || '미기록', amount: Number(p.cost) }];
      list.forEach(function (x) { (by[x.method] = by[x.method] || { paid: 0, refund: 0 }).paid += Number(x.amount) || 0; });
      pays.push({ id: p._id, date: p.paid, member: names[p.clientId] || '', coach: coach, amount: Number(p.cost), methods: list, regular: p.regular, service: p.service });
    }
    const st = p.stop;
    if (st && st.status === '완료' && String(st.completed || '').slice(0, 7) === key) {
      (by[st.method] = by[st.method] || { paid: 0, refund: 0 }).refund += Number(st.actual) || 0;
      refunds.push({ id: p._id, date: st.completed, member: names[p.clientId] || '', coach: coach, amount: Number(st.actual) || 0, method: st.method || '', migrate: p.type === 'migrate' });
    }
  });
  const gross = pays.reduce(function (a, x) { return a + x.amount; }, 0), returned = refunds.reduce(function (a, x) { return a + x.amount; }, 0);
  const pending = crow_('passes').filter(function (p) { return p.stop && p.stop.status === '대기'; }).map(function (p) { return { id: p._id, clientId: p.clientId, member: names[p.clientId] || '', date: p.stop.date, amount: p.stop.amount, reason: p.stop.reason, cost: p.cost, paid: p.paid, coach: staffRow_(p.stop.coach || p.coach || 'admin').alias }; });
  return { ok: true, month: key, gross: gross, returned: returned, net: gross - returned, byMethod: by, payments: pays.sort(function (a, b) { return b.date.localeCompare(a.date); }), refunds: refunds.sort(function (a, b) { return b.date.localeCompare(a.date); }), pending: pending };
}

/* ── 수업 확인 (자필서명 대체) ──────────────────────────────────────
   강사가 수업일지를 회원에게 발행(lessonpub) → 회원앱에서 [수업 내용 확인했어요] 를 눌러야 확인 완료.
   확인 상태와 문의 상태는 따로 관리해요.
     확인 상태: 확인 대기 / 확인 완료 / 재확인 필요   (마지막 확인 뒤 주요 정보가 바뀌면 재확인 필요)
     문의 상태: 없음 / 문의 접수 / 답변 완료          (문의·답변은 확인 상태와 확인 기록을 바꾸지 않아요)
   주요 정보 = 수업 날짜, 수업 유형(노쇼 포함), 차감 횟수·차감 구분, 담당 강사. 운동 내용·시간만 고치면 재확인하지 않아요.
   기록(lessonacks)은 지우거나 고치지 않고 쌓기만 해요: 확인(state '확인', snap=그때 내용, changes=직전 확인과 달라진 점),
   문의(state '문의', cat '일반'|'차감', text), 답변(state '답변', qid=문의 기록 ID, text, by).
   차감·급여는 확인과 상관없이 기존 기준으로 처리해요. 수업일지 문서(training)는 건드리지 않아요. */
const LESSON_KEYS_ = ['date', 'kind', 'status', 'use', 'ex', 'sets', 'mins', 'coach'];   // 화면을 연 뒤 내용이 바뀌었는지 확인하는 용도(모든 항목)
const LESSON_MAJOR_ = [['date', '수업 날짜'], ['kind', '수업 유형'], ['debit', '차감 횟수'], ['debitFrom', '차감 구분'], ['coachSlot', '담당 강사']];
const LESSON_QCATS_ = ['일반', '차감'];
function lessonKey_(r) { return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, LESSON_KEYS_.map(function (k) { return String(r[k] == null ? '' : r[k]); }).join('|'), Utilities.Charset.UTF_8)).slice(0, 16); }
var LIX_ = null;   // 한 번의 요청 안에서 회원별 수강권·일지 묶음을 한 번만 만들어요 (수업이 많아도 시트·캐시를 반복해서 훑지 않게)
function lessonIx_() {
  const P = crow_('passes'), R = crow_('training');
  if (LIX_ && LIX_.P === P && LIX_.R === R) return LIX_;
  const pc = {}, rc = {}; P.forEach(function (p) { (pc[p.clientId] = pc[p.clientId] || []).push(p); }); R.forEach(function (x) { (rc[x.clientId] = rc[x.clientId] || []).push(x); });
  LIX_ = { P: P, R: R, pc: pc, rc: rc }; return LIX_;
}
function lessonDetail_(r) {   // 회원에게 보여 주고, 확인할 때 그대로 남기는 내용
  const ix = lessonIx_();
  const passes = (ix.pc[r.clientId] || []).filter(function (p) { return p.start <= r.date && r.date <= p.end && (!p.stop || r.date <= p.stop.date); });
  const p = passes[passes.length - 1], debit = lessonDebit_(r);
  var leftAfter = null;
  if (p) {
    const logs = (ix.rc[r.clientId] || []).filter(function (x) { return x.date <= r.date; });
    leftAfter = passUsage_(Object.assign({}, p, { end: r.date < p.end ? r.date : p.end }), logs).left;
  }
  const coach = String(r.coach || '');
  return { lessonId: r._id, date: r.date, coach: coach ? staffRow_(coach).alias : '', coachSlot: coach, kind: r.status === '당일 취소·노쇼' ? '당일 취소 (노쇼)' : r.kind === '서비스' ? '서비스 수업' : r.kind === '정규 PT' ? '정규 수업' : String(r.kind || ''),
    ex: String(r.ex || ''), sets: String(r.sets || ''), mins: r.mins == null ? null : Number(r.mins), noShow: r.status === '당일 취소·노쇼',
    debit: debit ? 1 : 0, debitFrom: debit ? (r.kind === '서비스' ? '서비스' : '유료') : '', leftAfter: leftAfter, key: lessonKey_(r) };
}
function lessonChanges_(before, after) {   // 주요 정보에서 달라진 항목 (변경 전 → 후)
  if (!before) return [];
  return LESSON_MAJOR_.filter(function (f) { return String(before[f[0]] == null ? '' : before[f[0]]) !== String(after[f[0]] == null ? '' : after[f[0]]); }).map(function (f) {
    const show = function (d) { return f[0] === 'coachSlot' ? String(d.coach || d.coachSlot || '') : f[0] === 'debit' ? (Number(d.debit) || 0) + '회' : String(d[f[0]] == null ? '' : d[f[0]]); };
    return { field: f[0] === 'coachSlot' ? 'coach' : f[0], label: f[1], before: show(before), after: show(after) };
  });
}
function lessonStatus_(d, pub, acks) {   // d = lessonDetail_(r), acks = 이 수업의 기록(시간순)
  const oks = acks.filter(function (a) { return a.state === '확인'; }), last = oks[oks.length - 1];
  const changes = last ? lessonChanges_(last.snap, d) : [];
  const confirm = !last ? '확인 대기' : changes.length ? '재확인 필요' : '확인 완료';
  const answers = {}; acks.forEach(function (a) { if (a.state === '답변' && a.qid) answers[a.qid] = { text: a.text || '', at: a.at, by: a.byName || '' }; });
  const inquiries = acks.filter(function (a) { return a.state === '문의'; }).map(function (a) { return { id: a._id, at: a.at, cat: a.cat === '차감' ? '차감' : '일반', text: a.text || '', answer: answers[a._id] || null }; });
  const inquiry = !inquiries.length ? '없음' : inquiries.some(function (q) { return !q.answer; }) ? '문의 접수' : '답변 완료';
  return {
    confirm: confirm, state: confirm,   // state 는 예전 화면 호환용(= confirm)
    firstAt: oks.length ? oks[0].at : '', confirmAt: last ? last.at : '',
    confirms: oks.map(function (a) { return { at: a.at, changes: a.changes || [] }; }),
    changes: changes, inquiry: inquiry, inquiries: inquiries,
    debitQ: inquiries.some(function (q) { return q.cat === '차감' && !q.answer; }),
    pubAt: pub.at, reqAt: pub.reqAt || pub.at
  };
}
function lessonAcks_(filter) {
  const acks = {}; crow_('lessonacks').forEach(function (a) { if (!filter || filter(a)) (acks[a.lessonId] = acks[a.lessonId] || []).push(a); });
  Object.keys(acks).forEach(function (k) { acks[k].sort(function (x, y) { return String(x.at).localeCompare(String(y.at)); }); });
  return acks;
}
function lessonStates_(visible) {
  const tr = {}; crow_('training').forEach(function (r) { tr[r._id] = r; });
  const acks = lessonAcks_(), out = {};
  crow_('lessonpub').forEach(function (p) {
    const r = tr[p._id]; if (!r || !visible(r.clientId)) return;
    const d = lessonDetail_(r);
    out[p._id] = Object.assign({ clientId: r.clientId, date: r.date, kind: d.kind, debit: d.debit, coach: d.coach }, lessonStatus_(d, p, acks[p._id] || []));
  });
  return out;
}
function lessonPublish_(req, who) {   // act: 'publish' (발행·다시 알림) | 'unpublish' | 'answer' (문의 답변) | 'draft' · 'undraft' (임시저장) | 'complete' (수업 완료 및 전송)
  if (req.act === 'answer') return lessonAnswer_(req, who);
  if (req.act === 'draft' || req.act === 'undraft') return lessonDraft_(req, who);
  if (req.act === 'complete') return lessonComplete_(req, who);
  const ids = (Array.isArray(req.ids) ? req.ids : []).map(String).slice(0, 200); if (!ids.length) throw new Error('BAD_REQ');
  const tr = {}; crow_('training').forEach(function (r) { tr[r._id] = r; });
  const owned = {}; crow_('clients').forEach(function (c) { if (who.role === 'admin' || ownerOf_(c) === who.slot) owned[c._id] = true; });
  const pubs = {}; crow_('lessonpub').forEach(function (p) { pubs[p._id] = p; });
  const now = new Date().toISOString(), ops = [];
  ids.forEach(function (id) {
    const r = tr[id]; if (!r) throw new Error('NOT_FOUND');
    if (!owned[r.clientId]) throw new Error('FORBIDDEN');
    if (!r.kind) throw new Error('NOT_LESSON');   // 일반 운동기록은 확인 대상이 아니에요
    const cur = pubs[id];
    if (req.act === 'unpublish') { if (cur) ops.push({ op: 'del', id: id }); return; }
    const log = (cur && cur.log || []).concat([{ at: now, by: who.slot, act: cur ? '다시 알림' : '발행' }]).slice(-30);
    ops.push({ op: 'put', id: id, data: { clientId: r.clientId, at: cur ? cur.at : now, by: cur ? cur.by : who.slot, reqAt: now, log: log } });
  });
  if (ops.length) { applyOps_('lessonpub', ops); bumpCols_(['lessonpub']); }
  return { ok: true, n: ops.length };
}
function lessonAnswer_(req, who) {   // 담당 강사·대표가 문의에 답변 (확인 기록은 그대로)
  const id = String(req.id || ''), qid = String(req.qid || ''), text = String(req.text || '').trim().slice(0, 500);
  if (!id || !qid || !text) throw new Error('BAD_REQ');
  const r = crow_('training').filter(function (x) { return x._id === id; })[0]; if (!r) throw new Error('NOT_FOUND');
  const c = crow_('clients').filter(function (x) { return x._id === r.clientId; })[0];
  if (!c || (who.role !== 'admin' && ownerOf_(c) !== who.slot)) throw new Error('FORBIDDEN');
  const list = lessonAcks_(function (a) { return a.lessonId === id; })[id] || [];
  if (!list.some(function (a) { return a._id === qid && a.state === '문의'; })) throw new Error('NOT_FOUND');
  if (list.some(function (a) { return a.state === '답변' && a.qid === qid; })) throw new Error('ANSWERED');
  const at = new Date().toISOString(), aid = 'A' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  teamSave_('lessonacks', aid, { clientId: r.clientId, lessonId: id, state: '답변', qid: qid, at: at, text: text, by: who.slot, byName: staffRow_(who.slot).alias });
  return { ok: true, inquiry: lessonStatus_(lessonDetail_(r), {}, list.concat([{ _id: aid, state: '답변', qid: qid, at: at, text: text }])).inquiry, at: at };
}
/* ── 수업일지 임시저장 · 수업 완료 및 전송 ───────────────────────────
   임시저장(lessondrafts 탭)은 training 에 들어가지 않아서 회원앱·수강권 차감·급여·수업 횟수에 전혀 반영되지 않아요.
   '수업 완료 및 전송'은 서버가 한 번의 잠금 안에서 ① 수업일지 저장(training) ② 회원앱 발행(lessonpub) ③ 임시저장 삭제를 해요.
   차감·급여는 training 에서 매번 계산하므로(저장하지 않음) 같은 요청이 두 번 와도 같은 결과예요(중복 클릭·재전송 안전).
   수정할 때는 같은 수업 ID 를 유지해요(날짜를 바꿔도). 같은 회원·같은 날짜에 다른 일지가 있으면 DUP_DATE.
   수면·식단은 컨디션(checkins)에서 받아요. 예전 수업일지의 수면·식단 값은 그대로 보존해요. */
const LESSON_KINDS_ = ['정규 PT', '서비스', '체험 PT'], LESSON_STATUS_ = ['진행', '당일 취소·노쇼'], LESSON_USE_ = ['차감', '미차감'], LESSON_PAY_ = ['인정', '제외'];
const LESSON_KEEP_ = ['sleepH', 'sleepQ', 'diet', 'dietMemo', 'hours', 'sleep', 'food'];   // 예전 수면·식단 값 (수업일지에서 입력하지 않지만 지우지 않아요)
function lessonOwned_(cid, who) {
  const c = crow_('clients').filter(function (x) { return x._id === cid; })[0];
  if (!c) throw new Error('NOT_FOUND');
  if (who.role !== 'admin' && ownerOf_(c) !== who.slot) throw new Error('FORBIDDEN');
  return c;
}
function lessonClean_(rec, lesson) {   // 화면에서 온 값 → 저장 값 (범위 밖이면 BAD_VALUE)
  rec = rec || {};
  const t = function (k, n) { return String(rec[k] == null ? '' : rec[k]).replace(/\r/g, '').trim().slice(0, n || 300); };
  const num = function (k, lo, hi) { const v = rec[k]; if (v === '' || v == null) return null; const n = Number(v); if (!isFinite(n) || n < lo || n > hi) throw new Error('BAD_VALUE'); return n; };
  const o = { date: String(rec.date || ''), ex: t('ex', 1000), sets: t('sets'), rpe: num('rpe', 1, 10), mins: num('mins', 0, 600), painNote: t('painNote'), vas: num('vas', 0, 10), coachMemo: t('coachMemo') };
  if (!isDate_(o.date) || o.date > today_()) throw new Error('BAD_DATE');
  if (lesson) {
    o.kind = String(rec.kind || ''); o.status = String(rec.status || '진행'); o.use = String(rec.use || ''); o.salary = String(rec.salary || ''); o.reason = t('reason', 200);
    if (LESSON_KINDS_.indexOf(o.kind) < 0 || LESSON_STATUS_.indexOf(o.status) < 0 || LESSON_USE_.indexOf(o.use) < 0 || LESSON_PAY_.indexOf(o.salary) < 0) throw new Error('BAD_VALUE');
    if (o.status === '진행' && !o.ex) throw new Error('NO_CONTENT');
    if (o.status !== '진행') { o.ex = ''; o.sets = ''; o.rpe = null; o.mins = null; o.painNote = ''; o.vas = null; }
  } else { ['kind', 'status', 'use', 'salary', 'reason'].forEach(function (k) { if (rec[k] != null) o[k] = String(rec[k]).slice(0, 200); }); }
  return o;
}
function lessonDraft_(req, who) {
  const cid = String(req.clientId || (req.rec && req.rec.clientId) || ''), c = lessonOwned_(cid, who);
  const given = String(req.id || ''), id = req.act === 'undraft' ? given : cid + '_' + String((req.rec || {}).date || '');   // 임시저장 ID = 회원ID_날짜 (날짜를 바꾸면 예전 임시저장은 지워요)
  if (id.indexOf(cid + '_') !== 0 || (given && given.indexOf(cid + '_') !== 0)) throw new Error('BAD_REQ');
  if (req.act === 'undraft') { if (crow_('lessondrafts').some(function (d) { return d._id === id; })) { applyOps_('lessondrafts', [{ op: 'del', id: id }]); bumpCols_(['lessondrafts']); } return { ok: true }; }
  const done = crow_('training').filter(function (r) { return r._id === id; })[0];
  if (done && done.kind) throw new Error('DONE');   // 이미 완료된 수업은 임시저장하지 않아요 (수정은 '수업 완료 및 전송')
  const rec = lessonClean_(Object.assign({}, req.rec, { kind: '', status: '' }), false);
  ['kind', 'status', 'use', 'salary', 'reason'].forEach(function (k) { rec[k] = String((req.rec || {})[k] == null ? '' : req.rec[k]).slice(0, 200); });
  if (given && given !== id && crow_('lessondrafts').some(function (d) { return d._id === given; })) applyOps_('lessondrafts', [{ op: 'del', id: given }]);
  teamSave_('lessondrafts', id, { clientId: cid, name: c.name, date: rec.date, rec: rec, by: who.slot, byName: staffRow_(who.slot).alias, at: new Date().toISOString() });
  return { ok: true, id: id };
}
function lessonComplete_(req, who) {
  const rec0 = req.rec || {}, cid = String(req.clientId || rec0.clientId || ''), c = lessonOwned_(cid, who);
  const rec = lessonClean_(rec0, true), all = crow_('training'), now = new Date().toISOString();
  const given = String(req.id || ''), cur = given ? all.filter(function (r) { return r._id === given && r.clientId === cid; })[0] : null;
  const same = all.filter(function (r) { return r.clientId === cid && r.date === rec.date; })[0];
  if (cur && same && same._id !== cur._id) throw new Error('DUP_DATE');
  if (given && !cur) throw new Error('NOT_FOUND');
  const reqId = String(req.reqId || '').slice(0, 40);
  if (!cur && same && !(reqId && same.reqId === reqId)) throw new Error('DUP_DATE');   // 새 수업인데 같은 날짜에 기록이 있으면 덮어쓰지 않아요 (같은 요청을 다시 보낸 경우만 그대로 성공)
  const old = cur || same || null, id = old ? old._id : cid + '_' + rec.date;
  const coach = (old && old.coach) || ownerOf_(c) || who.slot;
  const doc = Object.assign({ clientId: cid, name: c.name }, rec, { coach: coach, gen: (old && old.gen) || staffRow_(coach).gen, by: 'coach', doneBy: who.slot, reqId: reqId || (old && old.reqId) || '', updatedAt: now, doneAt: (old && old.doneAt) || now });
  if (old) LESSON_KEEP_.forEach(function (k) { if (old[k] != null && old[k] !== '') doc[k] = old[k]; });
  applyOps_('training', [{ op: 'put', id: id, data: doc }]);
  if (typeof mirrorTraining_ === 'function') mirrorTraining_();   // 코치 화면 batch 저장과 같이 트레이닝 시트 보기용 칸도 맞춰요
  const pub = crow_('lessonpub').filter(function (p) { return p._id === id; })[0];
  const major = function (r) { return [r.date, r.kind, r.status, r.use, r.coach].join('|'); };
  if (!pub) applyOps_('lessonpub', [{ op: 'put', id: id, data: { clientId: cid, at: now, by: who.slot, reqAt: now, log: [{ at: now, by: who.slot, act: '수업 완료 · 자동 발행' }] } }]);
  else if (old && major(old) !== major(doc)) applyOps_('lessonpub', [{ op: 'patch', id: id, data: { reqAt: now, log: (pub.log || []).concat([{ at: now, by: who.slot, act: '주요 정보 수정 · 재확인 요청' }]).slice(-30) } }]);
  const dids = [id, given, cid + '_' + rec.date, String(req.draftId || '')].filter(Boolean), drafts = crow_('lessondrafts').filter(function (d) { return dids.indexOf(d._id) >= 0; });
  if (drafts.length) applyOps_('lessondrafts', drafts.map(function (d) { return { op: 'del', id: d._id }; }));
  bumpCols_(['training', 'lessonpub', 'lessondrafts']);
  return { ok: true, id: id, published: true, edited: !!old };
}
/* 회원앱 수강권 조회 (본인 것만). 결제금액·결제수단·환불금액·급여는 보내지 않아요. left = 지금 실제 잔여, usage[].leftAfter = 그 수업 직후 잔여 */
function memberPasses_(c, today) {
  const mine = crow_('passes').filter(function (p) { return p.clientId === c._id; }).sort(function (a, b) { return String(b.start).localeCompare(String(a.start)); });
  const logs = crow_('training').filter(function (r) { return r.clientId === c._id; });
  const kindOf = function (r) { return r.status === '당일 취소·노쇼' ? '당일 취소 (노쇼)' : r.kind === '서비스' ? '서비스 수업' : r.kind === '정규 PT' ? '정규 수업' : String(r.kind || ''); };
  const list = mine.map(function (p) {
    const u = passUsage_(p, logs), from = p.from || p.start, stop = p.stop && p.stop.date, total = Number(p.regular) + Number(p.service);
    const recs = logs.filter(function (r) { const d = String(r.date || ''); return r.kind && d >= p.start && d >= from && d <= p.end && (!stop || d <= stop); }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    var run = Number((p.used0 || {}).regular || 0) + Number((p.used0 || {}).service || 0);
    const usage = recs.map(function (r) { const deb = lessonDebit_(r); if (deb) run++; return { date: r.date, lessonId: r._id, kind: kindOf(r), debit: deb, from: deb ? (r.kind === '서비스' ? '서비스' : '유료') : '', leftAfter: total - run }; }).reverse();
    const holding = p.hold && p.hold[0] <= today && today <= p.hold[1];
    const state = p.stop ? (p.stop.status === '완료' ? '환불' : '중단') : p.start > today ? '예정' : u.left <= 0 ? '소진' : p.end < today ? '만료' : holding ? '홀딩 중' : '이용 중';
    const holds = (p.holds || []).concat(p.hold ? [p.hold] : []).filter(function (h, i, a) { return h && a.findIndex(function (x) { return x && x[0] === h[0]; }) === i; }).map(function (h) { return { from: h[0], to: h[1], state: h[0] > today ? '예정' : h[1] < today ? '종료' : '홀딩 중', reason: h === p.hold ? String(p.holdReason || '') : '' }; });
    return { id: p._id, name: 'PT ' + p.regular + '회', state: state, payDate: p.paid || '', start: p.start, end: p.end, total: Number(p.regular), service: Number(p.service), used: u.regular, usedService: u.service, left: u.leftRegular, leftService: u.leftService, holds: holds, usage: usage, endedAt: p.stop ? p.stop.date : p.closedBy === 'next' ? p.end : '', endReason: p.stop ? (state === '환불' ? '환불' : '수강 중단') : p.closedBy === 'next' ? '새 수강권으로 변경' : '' };
  });
  const live = list.filter(function (x) { return x.state === '이용 중' || x.state === '홀딩 중'; }).sort(function (a, b) { return a.end.localeCompare(b.end); });
  return { ok: true, current: live.length ? live[0].id : list.length ? list[0].id : null, passes: list };
}
/* 회원앱 요청 (Code.gs capi 에서 로그인 확인 뒤 들어와요) */
function teamMemberOp_(c, req, today) {
  if (req.op === 'tpasses') return memberPasses_(c, today);
  if (req.op === 'tlessons') {   // 발행된 수업일지 + 확인 상태 + 문의 (최근 180일)
    const from = addDays_(today, -180), tr = {}; crow_('training').forEach(function (r) { if (r.clientId === c._id) tr[r._id] = r; });
    const acks = lessonAcks_(function (a) { return a.clientId === c._id; });
    const list = crow_('lessonpub').filter(function (p) { return p.clientId === c._id && tr[p._id] && tr[p._id].date >= from; }).map(function (p) {
      const d = lessonDetail_(tr[p._id]); return Object.assign(d, lessonStatus_(d, p, acks[p._id] || []));
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    return { ok: true, lessons: list, waiting: list.filter(function (x) { return x.confirm !== '확인 완료'; }).length, qcats: LESSON_QCATS_ };
  }
  const id = String(req.id || ''), r = crow_('training').filter(function (x) { return x._id === id && x.clientId === c._id; })[0];
  const pub = crow_('lessonpub').filter(function (p) { return p._id === id; })[0];
  if (!r || !pub) throw new Error('NOT_FOUND');
  const d = lessonDetail_(r);
  if (String(req.key || '') !== d.key) throw new Error('CHANGED');   // 화면을 연 뒤 수업 내용이 바뀌었으면 다시 보여 줘요
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const list = lessonAcks_(function (a) { return a.lessonId === id && a.clientId === c._id; })[id] || [];
    const st = lessonStatus_(d, pub, list);
    const at = new Date().toISOString(), aid = 'A' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    if (req.op === 'tlack') {
      if (st.confirm === '확인 완료') return { ok: true, confirm: '확인 완료', state: '확인 완료', at: st.confirmAt, firstAt: st.firstAt, already: true };
      teamSave_('lessonacks', aid, { clientId: c._id, lessonId: id, state: '확인', at: at, key: d.key, snap: d, changes: st.changes, re: st.confirm === '재확인 필요' });
      return { ok: true, confirm: '확인 완료', state: '확인 완료', at: at, firstAt: st.firstAt || at };
    }
    // tlask: 문의는 확인 상태를 바꾸지 않아요
    const text = String(req.text || '').trim().slice(0, 500); if (!text) throw new Error('BAD_REQ');
    const cat = req.cat === '차감' ? '차감' : '일반';
    teamSave_('lessonacks', aid, { clientId: c._id, lessonId: id, state: '문의', cat: cat, at: at, key: d.key, text: text, snap: d });
    notice_(cat === '차감' ? '차감 문의' : '수업 문의', { member: c.name, clientId: c._id, lessonId: id, slot: ownerOf_(c), coach: staffRow_(ownerOf_(c)).alias, by: 'member', detail: r.date + ' · ' + text.slice(0, 80) });
    return { ok: true, confirm: st.confirm, state: st.confirm, inquiry: '문의 접수', id: aid, at: at };
  } finally { lock.releaseLock(); }
}
