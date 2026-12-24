/* ───────── BODY OFF TEAM (강사용 모바일 앱) 서버 ─────────
   기존 Code.gs 는 2줄만 고쳐요 (README 참고). 기존 탭·요청·회원앱·고객 링크는 그대로예요.
   새 탭: staff(강사 설정), leads(상담 회원), notices(대표 알림·이관 기록). 기존 COLS 에 넣지 않아서
   PC 코치 화면이 받는 데이터(all)는 바뀌지 않아요.
   요청: { as:'coach', pass, op:'t…' } → teamOp_() — 매 요청마다 auth_() 로 슬롯 비밀번호와 중지 여부를 확인해요. */

const TEAM_OPS_ = { tsales: true, tall: true, tstaff: true, talias: true, tstop: true, tgrant: true, ttransfer: true, tlead: true, tleadstage: true, tleaddel: true, tleadentry: true, tleadpay: true, tconvert: true, tpass: true, tread: true, tlesson: true, tsched: true, tresume: true, texam: true, tmemo: true, tcomp: true };
const TEAM_MOPS_ = { tlessons: true, tlack: true, tlask: true, tpasses: true, tnext: true };   // 회원앱 요청 (Code.gs capi 훅 1줄)
const TEAM_COLS_ = ['staff', 'leads', 'notices', 'passes', 'lessonpub', 'lessonacks', 'lessondrafts', 'bookings', 'agenda'];
const PASS_METHODS_ = ['현금', '카드', '계좌이체'];
// [12-22] 새로 고를 수 있는 강사 색 = 7색 (버터 옐로·샌드·살구 빼고 — 노랑은 다음 수업·선택 강조 전용). 예전 색이 저장된 강사는 화면이 남는 색으로 보여 줘요
const TEAM_PICK_ = ['#aa91dd', '#68bc98', '#ee9986', '#77bade', '#d481aa', '#88a668', '#7d8fbd'];
const TEAM_PALETTE_ = ['#aa91dd', '#68bc98', '#ee9986', '#77bade', '#bea050', '#d481aa', '#88a668', '#b5916d', '#7d8fbd', '#d79a55'];   // v37 강사 색 10가지 (라벤더·민트·피치·스카이블루·버터 옐로·로즈·세이지·샌드·더스티 블루·살구) — 순서 그대로
const TEAM_RESERVED_ = ['나', '전체', '관리자'];
// [12-21 진우님] 새 상담 기록의 진행 단계는 2가지만. 예전에 저장된 '상담 중'·'체험 PT 완료' 기록은 그대로 두고 보여 주기만 해요
const LEAD_STAGES_ = ['체험 PT 예정', '보류'];
// 상담 기록 최근 순 = 저장한 순서(at 이 있는 새 기록이 예전 기록보다 최근). 상담일은 미래(체험 예약일)일 수 있어서 날짜로만 정렬하지 않아요
function leadHistSort_(h) {
  return h.map(function (x, k) { return [x, k]; }).sort(function (a, b) {
    const A = a[0], B = b[0];
    if (!!A.at !== !!B.at) return A.at ? -1 : 1;
    if (A.at && B.at && A.at !== B.at) return String(B.at).localeCompare(String(A.at));
    return String(B.date).localeCompare(String(A.date)) || a[1] - b[1];   // 예전 기록끼리는 예전처럼(같은 날이면 들어온 순서 그대로 → 다시 저장해도 순서 안 바뀜)
  }).map(function (x) { return x[0]; });
}
function leadMaxDate_() { const d = new Date(today_() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 365); return d.toISOString().slice(0, 10); }

function teamOp_(req, who) {
  switch (req.op) {
    case 'tall': return req.full ? teamFull_(who, req.vers) : teamAll_(who);
    case 'tsales': adminOnly_(who); return salesMonth_(req);   // 대표만 (화면에서 비밀번호를 다시 넣어야 불러요)
    case 'talias': return teamLocked_(function () { return teamAlias_(who.slot, req.alias, who); });
    case 'tsched': if (req.act === 'range') return schedRange_(req, who); break;   // 기간 조회는 잠그지 않아요
    case 'texam': return teamExamOne_(req, who);   // [12-18] 검사일별 결과 (작성 중이어도, 회원앱과 같은 계산·그래프 값)
    case 'tread': if (req.act === 'list') { adminOnly_(who); return { ok: true, notices: crow_('notices') }; } break;   // [12-20] '종료·확인 포함 전체 보기' — 지우지 않고 보관한 대표 알림 전부 (평소엔 최근 200건만 받아요)
  }
  // 아래는 쓰기 요청이에요. 한 번에 하나씩 처리해서 중복 클릭·동시 저장이 섞이지 않게 해요
  return teamLocked_(function () {
    switch (req.op) {
      case 'tstaff': adminOnly_(who); return teamStaffSave_(req);
      case 'tstop': adminOnly_(who); return teamStop_(req);
      case 'tgrant': adminOnly_(who); return teamGrant_(req);
      case 'tresume': adminOnly_(who); return teamResume_(req);
      case 'ttransfer': adminOnly_(who); return teamTransfer_(req, who);
      case 'tlead': return leadSave_(req, who);
      case 'tconvert': return leadConvert_(req, who);
      case 'tleadstage': return leadStage_(req, who);
      case 'tleaddel': adminOnly_(who); return leadDelete_(req, who);
      case 'tleadentry': return leadEntry_(req, who);
      case 'tleadpay': return leadPay_(req, who);
      case 'tpass': return passOp_(req, who);
      case 'tread': adminOnly_(who); return noticeRead_(req, who);
      case 'tlesson': return lessonPublish_(req, who);
      case 'tmemo': return memoOp_(req, who);
      case 'tcomp': return compOp_(req, who);
      case 'tsched': return schedOp_(req, who);
    }
    throw new Error('BAD_OP');
  });
}
function teamLocked_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  PROPS_ = null; MEMO_ = {}; MEMV_ = {}; MEMJ_ = {}; LIX_ = null; PLANS_ = null; SOWN_ = null;   // 잠금을 얻은 뒤에는 그 사이 다른 저장까지 포함한 최신 값으로 확인해요
  crowMany_(['clients', 'staff', 'passes', 'training', 'lessonpub', 'lessonacks', 'lessondrafts', 'leads', 'notices', 'bookings', 'agenda']);   // 자주 쓰는 탭을 캐시에서 한 번에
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
    code: code, defName: slotDefName_(code), alias: r.alias || slotDefName_(code), color: r.color || '',   // [12-18] 중지돼도 이름은 그대로 (지난 수업·정산에 그 강사 이름이 남아요)
    stopped: !!r.stopped, gen: gen, tenures: Array.isArray(r.tenures) && r.tenures.length ? r.tenures : [{ gen: gen, from: '' }],
    pay: r.pay || null, stopPrint: r.stopPrint || '', stoppedAt: r.stoppedAt || ''
  };
}
function teamStopped_(code) {   // auth_() 에서 매 요청 확인 (대표 슬롯은 중지할 수 없어요)
  if (code === 'admin') return false;
  try { return !!(crow_('staff').filter(function (x) { return x._id === code; })[0] || {}).stopped; } catch (e) { return false; }
}
function teamCodes_() { return slotView_().filter(slotListed_); }   // [12-22] 강사 설정 순서 (스케줄·목록이 모두 이 순서)
function publicStaff_(s, full) {
  const o = { code: s.code, defName: s.defName, alias: s.alias, color: s.color, active: !s.stopped && slotActive_(s.code), stopped: s.stopped, gen: s.gen };
  if (full) { o.tenures = s.tenures; o.pay = s.pay; o.stoppedAt = s.stoppedAt; }
  return o;
}
/* 부분 갱신: 화면이 가진 탭 버전(vers)과 비교해서 바뀐 탭만 보내요. today 가 바뀌면(날짜가 넘어가면) 전부 */
function teamVers_() {
  const p = props_(), o = { today: today_() };
  COLS.concat(TEAM_COLS_).forEach(function (c) { o[c] = p['V_' + c] || '0'; });
  return o;
}
function teamChanged_(who, vers, cur) {
  if (!vers || typeof vers !== 'object' || vers.today !== cur.today) return null;   // null = 전부
  const scope = who.role !== 'admin' && vers.clients !== cur.clients;              // 강사: 담당 회원이 바뀌었을 수 있으면 회원별 탭은 다시
  return function (c) { return vers[c] !== cur[c] || (scope && c !== 'exercises' && c !== 'settings' && c !== 'staff' && c !== 'notices'); };
}
function teamAll_(who, chg) {
  const want = function () { if (!chg) return true; for (var i = 0; i < arguments.length; i++) if (chg(arguments[i])) return true; return false; };
  const isAdmin = who.role === 'admin', mine = staffRow_(who.slot);
  const staff = teamCodes_().map(function (c) { return publicStaff_(staffRow_(c), isAdmin); });   // 강사는 다른 강사의 급여 설정을 받지 않아요
  const mineIds = {}; if (!isAdmin) crow_('clients').forEach(function (c) { if (ownerOf_(c) === who.slot) mineIds[c._id] = true; });
  const r = { ok: true, me: { slot: who.slot, role: who.role, gen: mine.gen, alias: mine.alias, color: mine.color, lsSeen: String(rawStaff_(who.slot).lsSeen || LS_INTRO_) },   // lsSeen = [12-21] 회원 수업 확인 알림을 마지막으로 본 시각 (PC·모바일 같은 값)
    staff: staff, methods: PASS_METHODS_, palette: TEAM_PICK_, stages: LEAD_STAGES_, siteUrl: String(CUSTOMER_SITE || ''), today: today_() };
  if (want('leads', 'clients')) r.leads = crow_('leads').filter(function (l) { return !l.deleted && (isAdmin || (l.clientId ? !!mineIds[l.clientId] : l.owner === who.slot)); });   // [12-22] 삭제한 상담 회원은 안 보내요. 전환된 상담 기록은 지금 그 회원을 맡은 강사가 봐요
  if (want('notices')) r.notices = isAdmin ? crow_('notices').slice(-200) : [];
  if (want('passes', 'training', 'clients')) { const tp = teamPasses_(function (cid) { return isAdmin || !!mineIds[cid]; }, !isAdmin); r.passes = tp.passes; r.passPlan = tp.plan; }   // 강사는 본인 담당 회원 수강권만 (결제금액·결제일 포함). 잔여는 서버에서 계산
  if (want('training', 'lessonpub', 'lessonacks', 'clients')) r.lessonState = lessonStates_(function (cid) { return isAdmin || !!mineIds[cid]; });
  if (want('lessondrafts', 'clients')) r.lessonDrafts = crow_('lessondrafts').filter(function (d) { return isAdmin || !!mineIds[d.clientId]; });   // 임시저장 수업일지: 담당 강사·대표만
  if (want('bookings', 'agenda', 'clients', 'staff')) r.sched = schedView_(who);   // 스케줄: 전체 시간표가 있어서 강사도 다른 강사 예약(시간·회원 이름)을 받아요
  return r;
}
/* 강사앱 수강권: 수강권마다 사용·잔여·상태·실제 시작/종료일(usage), 회원마다 다음 수업 차감 수강권·만료 안내(plan) */
function teamPasses_(visible, coachView) {
  const plan = {}, out = [];
  passesNow_().filter(function (p) { return visible(p.clientId); }).forEach(function (p) {
    const pl = planOf_(p.clientId);
    if (!plan[p.clientId]) plan[p.clientId] = Object.assign({ next: pl.next, alert: pl.alert, miss: pl.miss }, passLinks_(p.clientId));
    out.push(Object.assign({}, coachView ? passCoachView_(p) : p, { usage: pl.by[p._id] }));
  });
  return { passes: out, plan: plan };
}
/* [12-24 진우님] 강사에게 보내는 수강권: '정산 예외' 표시(payFlag.on)만 보내고 메모·단가/비율(payOv)·그 변경 이력과 사유는 빼요 (저장된 값은 그대로, 응답 사본만).
   한 번의 수정(grp)에서 나온 이력은 사유가 같아서, 정산 설정이 함께 바뀐 묶음은 사유를 모두 비워요 */
function passCoachView_(p) {
  const on = !!(p.payFlag && p.payFlag.on), log = Array.isArray(p.log) ? p.log : [];
  const key = function (l) { return String(l.grp || l.at || ''); }, hide = {};
  log.forEach(function (l) { if (l && (l.payFlag || l.payOv || (on && l.act === 'pay'))) hide[key(l)] = 1; });
  const o = Object.assign({}, p); delete o.payFlag; delete o.payOv; if (on) o.payFlag = { on: true };
  if (Array.isArray(p.log)) o.log = log.map(function (l) {
    if (!l || !hide[key(l)]) return l;
    const x = Object.assign({}, l); delete x.payFlag; delete x.payOv; delete x.reason; return x;
  });
  return o;
}
/* 코치 화면 데이터(all) 중 바뀐 탭만 (loadAll_ 과 같은 규칙으로 거르기) */
function loadSome_(who, chg) {
  const data = {}, ver = getVer_();
  var ids = null;
  if (who.role !== 'admin') { ids = {}; crow_('clients').forEach(function (c) { if (ownerOf_(c) === who.slot) ids[c._id] = true; }); }
  crowMany_(COLS.filter(function (c) { return c !== 'pushsubs' && c !== 'creds' && chg(c); }).concat(TEAM_COLS_));
  COLS.forEach(function (col) {
    if (col === 'pushsubs' || col === 'creds' || !chg(col)) return;
    var rows = crow_(col);
    if (ids) rows = col === 'clients' ? rows.filter(function (c) { return !!ids[c._id]; }) : (col === 'exercises' || col === 'settings') ? rows : rows.filter(function (r) { return !!ids[r.clientId]; });
    data[col] = rows;
  });
  if (chg('creds') || chg('clients')) data.creds = credsForCoach_(ids);
  if (data.reports) data.reports = data.reports.map(function (r) { return { _id: r._id, clientId: r.clientId, date: r.date, title: r.title, at: r.at || '' }; });
  return { ok: true, ver: ver, data: data, partial: true };
}
/* 저장 요청 응답에 붙이는 동기화 (api() 에서 호출): 저장 뒤 바뀐 탭만 */
/* batch 저장은 화면이 보낸 내용을 이미 그대로 반영해 두었으니, 그 탭은 (그 사이 다른 저장이 없었다면) 다시 보내지 않아요. 회원(clients)은 서버가 담당 값을 채우니 보내요 */
function teamSync_(req) {
  if (!API_WHO_) return null;
  const skip = {};
  if (req.op === 'batch') Object.keys(WROTE_).forEach(function (c) { if (c !== 'clients' && req.vers && req.vers[c] === WROTE_[c]) skip[c] = true; });
  return teamFull_(API_WHO_, req.vers, skip);
}
/* 한 번의 요청으로 코치 데이터(all) + TEAM 데이터(tall)를 함께 (모바일: 요청 2번 → 1번, 같은 실행 안에서 캐시를 같이 써요) */
function teamFull_(who, vers, skip) {
  const t0 = Date.now();
  if (typeof apubMigrateOnce_ === 'function') apubMigrateOnce_();
  const cur = teamVers_(), chg = teamChanged_(who, vers, cur);
  const all = chg ? loadSome_(who, function (c) { return chg(c) && !(skip && skip[c]); }) : loadAll_(who), t1 = Date.now();
  all.appUrl = appUrl_(); all.appFixed = !!FIXED_APP_URL; all.siteUrl = String(CUSTOMER_SITE || '');
  all.me = { slot: who.slot, role: who.role, name: who.name };
  all.slots = who.role === 'admin' ? activeSlots_() : [slotInfo_(who.slot)];
  const r = teamAll_(who, chg); r.all = all; r.vers = cur; r.partial = !!chg; r.t = { all: t1 - t0, team: Date.now() - t1, total: Date.now() - t0 };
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
  if (TEAM_PICK_.indexOf(color) < 0) throw new Error('BAD_COLOR');
  const used = teamCodes_().filter(function (c) { return c !== code && !staffRow_(c).stopped; }).map(function (c) { return staffRow_(c).color; });
  const free = TEAM_PICK_.filter(function (x) { return used.indexOf(x) < 0; });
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
  writeStaff_(code, { stopped: true, stoppedAt: today, color: '', tenures: ten, stopPrint: passPrint_(code) });   // [12-18] 이름은 남겨요 (퇴사 강사의 지난 기록에 이름이 보이게). 색은 다른 강사가 쓸 수 있게 비워요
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
// [12-18] 중지한 강사를 같은 사람으로 다시 사용 (근무 차수 gen 그대로 → 기록·급여도 이어져요). 새 사람은 '＋ 강사 추가'로 새 자리를 만들어요
function teamResume_(req) {
  const code = String(req.code || '');
  if (code === 'admin' || teamCodes_().indexOf(code) < 0) throw new Error('BAD_SLOT');
  const s = staffRow_(code);
  if (!s.stopped) return { ok: true, already: true };
  const ten = s.tenures.slice(), last = Object.assign({}, ten[ten.length - 1]); delete last.to; ten[ten.length - 1] = last;
  const used = teamCodes_().filter(function (c) { return c !== code && !staffRow_(c).stopped; }).map(function (c) { return staffRow_(c).color; });
  const free = TEAM_PICK_.filter(function (x) { return used.indexOf(x) < 0; });
  writeStaff_(code, { stopped: false, stoppedAt: '', stopPrint: '', tenures: ten, color: free[0] || TEAM_PICK_[0] });
  notice_('권한 재개', { coach: s.alias, slot: code, gen: s.gen, detail: '같은 강사로 다시 사용' });
  return { ok: true, gen: s.gen };
}
// [12-18] 대표 강사 설정 화면용 (플랫폼 tslots 가 불러요): 자리마다 이름·중지 여부·담당 회원/상담 수. 비밀번호는 다루지 않아요
function teamSlotInfo_() {
  const out = {};
  SLOT_ORDER.forEach(function (c) {
    const r = rawStaff_(c), s = staffRow_(c);
    out[c] = { alias: r.alias || '', label: s.defName, stopped: !!r.stopped, gen: s.gen, color: r.color || '', members: ownedIds_(c).length, leads: openLeads_(c).length, row: !!r._id };
  });
  return out;
}
function openLeads_(code) { return crow_('leads').filter(function (l) { return l.owner === code && !l.clientId && !l.deleted; }).map(function (l) { return l._id; }); }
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
      if (lids.indexOf(l._id) < 0 || l.clientId || l.deleted || l.owner === to) return;
      const o = {}; Object.keys(l).forEach(function (k) { if (k !== '_id') o[k] = l[k]; }); o.owner = to;
      lops.push({ op: 'put', id: l._id, data: o });
    });
    if (lops.length) { applyOps_('leads', lops); bumpCols_(['leads']); }
  }
  const bmode = ['move', 'keep', 'adjust'].indexOf(req.bookings) >= 0 ? req.bookings : 'move';   // 앞으로의 예약: 함께 이관 / 기존 유지 / 일정 조정 필요
  var bk = 0; moved.forEach(function (m) { bk += schedTransfer_(m.id, to, who, bmode); });
  moved.forEach(function (m) { notice_('회원 이관', { member: m.name, clientId: m.id, slot: to, from: m.from, fromGen: m.fromGen, coach: staffRow_(to).alias, detail: staffRow_(m.from).alias + ' → ' + staffRow_(to).alias + (req.note ? ' · ' + String(req.note).slice(0, 200) : '') }); });
  return { ok: true, moved: moved.length, bookings: bk };
}
function notice_(kind, o) {
  const id = 'n' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  teamSave_('notices', id, Object.assign({ kind: kind, date: today_(), at: new Date().toISOString(), read: false }, o));
}

/* [12-20 진우님] 대표 알림 '확인' 체크(검토 완료). 알림 원본은 지우지 않고 checked {at, by} 칸만 더해요.
   확인 취소는 checked 를 지우고 unchecked {at, by} 를 남겨요. act 없이 보내면 예전처럼 '읽음'만 (모바일). */
function noticeRead_(req, who) {
  const want = {}; (Array.isArray(req.ids) ? req.ids : []).slice(0, 500).forEach(function (i) { want[String(i)] = 1; });
  const now = new Date().toISOString(), by = who && who.slot || 'admin';
  if (req.act === 'check' || req.act === 'uncheck') {
    const on = req.act === 'check';
    const ops2 = crow_('notices').filter(function (n) { return want[n._id] && (on ? !n.checked : !!n.checked); }).map(function (n) {
      return { op: 'patch', id: n._id, data: on ? { read: true, readAt: n.readAt || now, checked: { at: now, by: by } } : { checked: null, unchecked: { at: now, by: by } } };
    });
    if (ops2.length) { applyOps_('notices', ops2); bumpCols_(['notices']); }
    return { ok: true, n: ops2.length };
  }
  const ops = crow_('notices').filter(function (n) { return want[n._id] && !n.read; }).map(function (n) { return { op: 'patch', id: n._id, data: { read: true, readAt: new Date().toISOString() } }; });
  if (ops.length) { applyOps_('notices', ops); bumpCols_(['notices']); }
  return { ok: true, n: ops.length };
}

/* ── 상담 회원 (leads) ── 정식 회원(clients)과 따로 보관. 전환하면 clients 에 새 회원을 만들고 서로 연결해요. */
function leadSave_(req, who) {
  const isAdmin = who.role === 'admin', id = req.id ? String(req.id) : '';
  if (req.reqId) { const done = crow_('leads').filter(function (l) { return l.lastReq === String(req.reqId); })[0]; if (done) return { ok: true, id: done._id, dup: true }; }   // 같은 저장 버튼을 두 번 눌러도 한 번만
  const cur = id ? crow_('leads').filter(function (l) { return l._id === id && !l.deleted; })[0] : null;
  if (id && !cur) throw new Error('NOT_FOUND');
  if (cur && !isAdmin && cur.owner !== who.slot) throw new Error('FORBIDDEN');
  if (cur && cur.clientId) throw new Error('CONVERTED');
  const e = req.entry || {}, body = String(e.body || '').trim().slice(0, 1000);
  var date = String(e.date || ''), trialDate = e.stage === '체험 PT 예정' ? String(e.trialDate || '') : '';
  if (!body || !/^\d{4}-\d{2}-\d{2}$/.test(date) || LEAD_STAGES_.indexOf(e.stage) < 0) throw new Error('BAD_REQ');
  // [12-22 진우님] 상담일(오늘까지)과 체험 예약 날짜(체험 PT 예정, 1년 안)를 따로. 예전 화면이 상담일에 미래 날짜를 보내면 체험 예약 날짜로 읽어요
  if (!trialDate && e.stage === '체험 PT 예정' && date > today_()) { trialDate = date; date = today_(); }
  if (date > today_()) throw new Error('BAD_LEAD_DATE');
  if (trialDate && (!isDate_(trialDate) || trialDate > leadMaxDate_())) throw new Error('BAD_TRIAL_DATE');
  var owner = cur ? cur.owner : who.slot;
  if (isAdmin && req.owner != null) { owner = String(req.owner); if (teamCodes_().indexOf(owner) < 0 || staffRow_(owner).stopped) throw new Error('BAD_OWNER'); }
  const name = cur ? cur.name : String(req.name || '').trim().slice(0, 30);
  if (!name) throw new Error('BAD_REQ');
  const ne = { eid: leadEid_(), date: date, stage: e.stage, body: body, by: who.slot, gen: staffRow_(who.slot).gen, at: new Date().toISOString() };   // eid = [12-22] 기록별 수정·삭제용
  const hist = leadHistSort_((cur && Array.isArray(cur.history) ? cur.history : []).concat([ne]));
  const nid = id || ('L' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36));
  // [12-22 진우님] 체험 PT 예정 + 시간 → 그 날짜·시간에 체험 예약도 같이 (담당 강사 일정). 겹치면 상담도 저장하지 않고 이유를 알려요
  var book = null;
  if (req.book && req.book.time) {
    if (e.stage !== '체험 PT 예정') throw new Error('BAD_REQ');
    if (!trialDate) throw new Error('NEED_TRIAL_DATE');
    const bt = String(req.book.time); if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(bt)) throw new Error('BAD_TIME');
    book = { type: '체험', clientId: '', leadId: nid, title: '', coach: owner, time: bt, len: intIn_(req.book.len == null ? 50 : req.book.len, 10, 600), note: '' };
    if (schedMin_(bt) + book.len > 1440) throw new Error('BAD_TIME');
    const why = schedConflict_(Object.assign({ date: trialDate }, book), {}, { bookings: schedLive_('bookings'), agenda: schedLive_('agenda') });
    if (why) return { ok: false, error: 'BOOK_CONFLICT', why: why };
  }
  if (trialDate) ne.trialDate = trialDate;
  var pay = null;   // [12-23 진우님] 상담 추가하면서 체험 수업 결제도 같이 (선택, 검사는 tleadpay 와 같음)
  if (req.pay && req.pay.amount) {
    const amt = intIn_(req.pay.amount, 1, 10000000), pm = String(req.pay.method || ''), pd = String(req.pay.date || '');
    if (PASS_METHODS_.indexOf(pm) < 0) throw new Error('BAD_METHOD');
    if (!isDate_(pd) || pd > today_()) throw new Error('BAD_PAY_DATE');
    pay = { id: 'P' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), date: pd, amount: amt, method: pm, note: String(req.pay.note || '').trim().slice(0, 100), by: who.slot, at: new Date().toISOString() };
  }
  const o = {}; if (cur) Object.keys(cur).forEach(function (k) { if (k !== '_id') o[k] = cur[k]; });   // [12-21] 기존 체험PT 이관 표시(fromClient 등)를 지우지 않게 그대로 두고 바뀐 값만 덮어요
  Object.assign(o, { name: name, owner: owner, kind: req.kind === '선수' ? '선수' : (cur && cur.kind) || '웰니스러버', history: hist, createdAt: (cur && cur.createdAt) || today_() });
  if (req.reqId) o.lastReq = String(req.reqId).slice(0, 40);
  if (pay) o.pays = (Array.isArray(o.pays) ? o.pays : []).concat([pay]);
  teamSave_('leads', nid, o);
  if (book) {
    const r = schedOp_({ act: 'add', type: '체험', leadId: nid, date: trialDate, time: book.time, len: book.len, reqId: req.reqId ? 'L' + String(req.reqId).slice(0, 38) : '' }, who);
    if (r && r.ids && r.ids[0]) { ne.time = book.time; ne.bookingId = r.ids[0]; teamSave_('leads', nid, o); }   // [12-22] 기록 ↔ 예약 연결 (수정 때 같이 옮기거나 해제)
    return { ok: true, id: nid, booking: (r && r.ids) || [] };
  }
  return { ok: true, id: nid };
}
/* [12-21 진우님] 진행 단계만 바꾸기 (상담 내용 없이): 목록·상담 기록에서 바로 '보류' ↔ '체험 PT 예정', 대표는 여러 명 한 번에.
   기존 기록은 그대로 두고 맨 위에 '진행 단계 변경 (전 → 후)' 기록을 하나 더해요(오늘 날짜). from 을 주면 지금 단계가 그것인 사람만 바꿔요 */
function leadStage_(req, who) {
  const isAdmin = who.role === 'admin', stage = String(req.stage || ''), from = req.from == null ? '' : String(req.from);
  if (LEAD_STAGES_.indexOf(stage) < 0) throw new Error('BAD_REQ');
  const ids = (Array.isArray(req.ids) ? req.ids : [req.id]).map(String).filter(Boolean);
  if (!ids.length || ids.length > 200 || (ids.length > 1 && !isAdmin)) throw new Error('BAD_REQ');
  const all = crow_('leads'), ops = [], at = new Date().toISOString(), skip = [];
  ids.forEach(function (id) {
    const cur = all.filter(function (l) { return l._id === id && !l.deleted; })[0];
    if (!cur) throw new Error('NOT_FOUND');
    if (!isAdmin && cur.owner !== who.slot) throw new Error('FORBIDDEN');
    if (cur.clientId) throw new Error('CONVERTED');
    const h = leadHistSort_(Array.isArray(cur.history) ? cur.history : []), lv = h.filter(function (x) { return !x.deleted; }), now = lv[0] ? String(lv[0].stage || '') : '';
    if ((from && now !== from) || now === stage) { skip.push(id); return; }
    const o = {}; Object.keys(cur).forEach(function (k) { if (k !== '_id') o[k] = cur[k]; });
    o.history = leadHistSort_(h.concat([{ date: today_(), stage: stage, body: '진행 단계 변경' + (now ? ' (' + now + ' → ' + stage + ')' : ''), by: who.slot, gen: staffRow_(who.slot).gen, at: at, auto: 'stage' }]));
    ops.push({ op: 'put', id: id, data: o });
  });
  if (ops.length) { applyOps_('leads', ops); bumpCols_(['leads']); }
  return { ok: true, n: ops.length, skipped: skip.length };
}
/* [12-22 진우님] 상담 회원 삭제 (대표만): 지우지 않고 deleted {at, by, why} 표시만 해서 화면·목록에서 빼요(상담 기록은 서버에 그대로).
   전환한 상담 회원은 지울 수 없어요(회원 쪽에서). 앞으로의 체험 예약이 남아 있으면 먼저 취소하게 해요.
   기존 체험PT 회원(heldAsLead) 문서는 그대로 두고 heldDeleted 표시만 → 수강 회원 목록에도 안 나와요 */
function leadDelete_(req, who) {
  const id = String(req.id || ''), why = String(req.why || '').trim().slice(0, 100);
  const l = crow_('leads').filter(function (x) { return x._id === id; })[0];
  if (!l || l.deleted) throw new Error('NOT_FOUND');
  if (l.clientId) throw new Error('CONVERTED');
  const td = today_(), trial = crow_('bookings').filter(function (b) { return b.leadId === id && !b.clientId && !b.del && String(b.date) >= td; });
  if (trial.length) throw new Error('HAS_TRIAL');
  const o = {}; Object.keys(l).forEach(function (k) { if (k !== '_id') o[k] = l[k]; });
  o.deleted = { at: new Date().toISOString(), by: who.slot, why: why };
  applyOps_('leads', [{ op: 'put', id: id, data: o }]);
  const held = crow_('clients').filter(function (c) { return c.heldAsLead === id || (l.fromClient && c._id === l.fromClient && c.heldAsLead); });
  if (held.length) applyOps_('clients', held.map(function (c) { return { op: 'patch', id: c._id, data: { heldDeleted: id } }; }));
  bumpCols_(held.length ? ['leads', 'clients'] : ['leads']);
  notice_('상담 회원 삭제', { member: l.name, slot: l.owner, coach: staffRow_(l.owner).alias, detail: '상담 ' + (l.history || []).length + '건 보관' + (why ? ' · ' + why : '') });
  return { ok: true };
}
function leadEid_() { return 'E' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
/* [12-22 진우님] 지난 상담 기록 하나씩 수정·삭제 (상담 기록 화면).
   찾기: eid(새 기록) 또는 저장된 순서 idx + 내용 fp(예전 기록, 그 사이 바뀌었으면 CHANGED).
   수정: 바꾸기 전 값은 그 기록의 edits [{at, by, before}] 에 남겨요(본문 포함, 지우지 않음). 삭제: deleted {at, by} 표시만(목록·건수에서 빠짐, 보관).
   체험 예약: 체험 PT 예정 + 시간 → 연결된 예약이 없으면 같은 날 이 상담 회원의 연결 안 된 체험 예약을 연결(시간 다르면 옮김), 그것도 없으면 새로 잡아요.
     연결된 예약이 있는데 날짜·시간이 바뀌거나 시간을 지우거나(보류 포함) 기록을 지우면 bookMode 가 필요해요:
     move = 예약도 옮김 · unlink = 예약은 그대로 두고 연결만 해제 · cancel = 예약 취소(스케줄 사전 취소, 이력 남음). 없으면 NEED_BOOK_MODE 로 물어요.
     겹치면 BOOK_CONFLICT (아무것도 저장 안 함) */
function leadEntry_(req, who) {
  const isAdmin = who.role === 'admin', id = String(req.id || ''), act = String(req.act || '');
  const cur = crow_('leads').filter(function (l) { return l._id === id && !l.deleted; })[0];
  if (!cur) throw new Error('NOT_FOUND');
  if (!isAdmin && cur.owner !== who.slot) throw new Error('FORBIDDEN');
  if (cur.clientId) throw new Error('CONVERTED');
  const hist = (Array.isArray(cur.history) ? cur.history : []).map(function (x) { return Object.assign({}, x); });
  var k = -1;
  if (req.eid) hist.forEach(function (x, i) { if (x.eid === String(req.eid)) k = i; });
  else { const i = Number(req.idx), fp = req.fp || {}, x = hist[i]; if (x && !x.eid && String(x.date) === String(fp.date) && String(x.stage) === String(fp.stage) && String(x.body) === String(fp.body)) k = i; }
  if (k < 0 || hist[k].deleted) throw new Error('CHANGED');
  const x = hist[k], now = new Date().toISOString(), mode = String(req.bookMode || '');
  const live = function (bid) { return bid ? schedLive_('bookings').filter(function (b) { return b._id === bid; })[0] || null : null; };
  const lb = live(x.bookingId);
  const before = { date: x.date, trialDate: x.trialDate || '', stage: x.stage, body: x.body, time: x.time || '', bookingId: x.bookingId || '' };
  const unhook = function () {   // 연결된 예약: 취소하거나 연결만 해제
    if (!lb) { delete x.bookingId; return; }
    if (mode === 'cancel') { schedOp_({ act: 'cancel', id: lb._id, reason: '상담 기록 ' + (act === 'del' ? '삭제' : '수정') }, who); delete x.bookingId; }
    else if (mode === 'unlink') delete x.bookingId;
    else throw { needMode: true };
  };
  try {
    if (act === 'del') {
      if (hist.filter(function (y) { return !y.deleted; }).length <= 1) throw new Error('LAST_ENTRY');   // 마지막 기록은 상담 회원 삭제로
      unhook();
      x.deleted = { at: now, by: who.slot };
    } else if (act === 'edit') {
      // [12-22 진우님] 상담일(date, 오늘까지) · 체험 예약 날짜(trialDate) · 시간(time) 따로. 체험 날짜·시간은 '체험 PT 예정'만
      const e = req.entry || {}, body = String(e.body || '').trim().slice(0, 1000), date = String(e.date || ''), stage = String(e.stage || '');
      const trialDate = stage === '체험 PT 예정' ? String(e.trialDate || '') : '', time = trialDate ? String(e.time || '') : '';
      if (!body || !isDate_(date) || LEAD_STAGES_.indexOf(stage) < 0) throw new Error('BAD_REQ');
      if (date > today_()) throw new Error('BAD_LEAD_DATE');
      if (trialDate && (!isDate_(trialDate) || trialDate > leadMaxDate_())) throw new Error('BAD_TRIAL_DATE');
      if (e.time && !trialDate) throw new Error('NEED_TRIAL_DATE');
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('BAD_TIME');
      if (time) {
        if (lb) {
          if (lb.date !== trialDate || lb.time !== time) {
            if (mode === 'move') { const r = schedOp_({ act: 'edit', id: lb._id, date: trialDate, time: time, len: lb.len }, who); if (r && r.ok === false) return { ok: false, error: 'BOOK_CONFLICT', why: (r.conflicts || []).join(', ') }; }
            else if (mode === 'unlink') delete x.bookingId;
            else throw { needMode: true };
          }
        } else {
          const used = {}; hist.forEach(function (y) { if (y.bookingId) used[y.bookingId] = 1; });
          const same = schedLive_('bookings').filter(function (b) { return b.leadId === id && !b.clientId && b.date === trialDate && schedType_(b) === '체험' && !used[b._id]; })[0];
          if (same) {
            if (same.time !== time) { const r = schedOp_({ act: 'edit', id: same._id, date: trialDate, time: time, len: same.len }, who); if (r && r.ok === false) return { ok: false, error: 'BOOK_CONFLICT', why: (r.conflicts || []).join(', ') }; }
            x.bookingId = same._id;
          } else {
            const len = 50, base = { type: '체험', clientId: '', leadId: id, title: '', coach: cur.owner || 'admin', time: time, len: len, note: '' };
            if (schedMin_(time) + len > 1440) throw new Error('BAD_TIME');
            const why = schedConflict_(Object.assign({ date: trialDate }, base), {}, { bookings: schedLive_('bookings'), agenda: schedLive_('agenda') });
            if (why) return { ok: false, error: 'BOOK_CONFLICT', why: why };
            const r = schedOp_({ act: 'add', type: '체험', leadId: id, date: trialDate, time: time, len: len }, who);
            if (r && r.ok === false) return { ok: false, error: 'BOOK_CONFLICT', why: (r.conflicts || []).join(', ') };
            x.bookingId = r.ids[0];
          }
        }
      } else unhook();
      x.date = date; x.stage = stage; x.body = body; if (time) x.time = time; else delete x.time; if (trialDate) x.trialDate = trialDate; else delete x.trialDate;
      x.edits = (x.edits || []).concat([{ at: now, by: who.slot, before: before }]);
    } else throw new Error('BAD_OP');
  } catch (err) {
    if (err && err.needMode) return { ok: false, error: 'NEED_BOOK_MODE', booking: { date: lb.date, time: lb.time } };
    throw err;
  }
  if (!x.eid) x.eid = leadEid_();
  const o = {}; Object.keys(cur).forEach(function (q) { if (q !== '_id') o[q] = cur[q]; });
  o.history = leadHistSort_(hist);
  teamSave_('leads', id, o);
  return { ok: true, eid: x.eid };
}
/* [12-23 진우님] 상담 회원 체험(상담) 수업 결제 → 매출현황에 같이 잡혀요. 수강권과 따로 상담 회원 문서의 pays 에 쌓아요(차감·급여와 상관없음).
   add = 담당 강사·대표 (금액·결제수단·결제일 오늘까지, 같은 reqId 는 한 번만) · cancel = 대표만, 지우지 않고 canceled {at,by,why} 표시 (매출에서 빠짐) */
function leadPay_(req, who) {
  const isAdmin = who.role === 'admin', id = String(req.id || ''), act = String(req.act || '');
  const cur = crow_('leads').filter(function (l) { return l._id === id && !l.deleted; })[0];
  if (!cur) throw new Error('NOT_FOUND');
  if (!isAdmin && cur.owner !== who.slot) throw new Error('FORBIDDEN');
  const pays = (Array.isArray(cur.pays) ? cur.pays : []).map(function (x) { return Object.assign({}, x); }), now = new Date().toISOString();
  var pid = '';
  if (act === 'add') {
    if (req.reqId && pays.some(function (x) { return x.req === String(req.reqId); })) return { ok: true, dup: true };
    const amount = intIn_(req.amount, 1, 10000000), method = String(req.method || ''), date = String(req.date || '');
    if (PASS_METHODS_.indexOf(method) < 0) throw new Error('BAD_METHOD');
    if (!isDate_(date) || date > today_()) throw new Error('BAD_PAY_DATE');
    pid = 'P' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const x = { id: pid, date: date, amount: amount, method: method, note: String(req.note || '').trim().slice(0, 100), by: who.slot, at: now };
    if (req.reqId) x.req = String(req.reqId).slice(0, 40);
    pays.push(x);
  } else if (act === 'cancel') {
    adminOnly_(who);
    const why = String(req.why || '').trim(); if (why.length < 2) throw new Error('NEED_REASON');
    const x = pays.filter(function (y) { return y.id === String(req.pid || ''); })[0];
    if (!x) throw new Error('NOT_FOUND'); if (x.canceled) throw new Error('ALREADY');
    x.canceled = { at: now, by: who.slot, why: why.slice(0, 100) }; pid = x.id;
  } else throw new Error('BAD_OP');
  const o = {}; Object.keys(cur).forEach(function (k) { if (k !== '_id') o[k] = cur[k]; });
  o.pays = pays;
  teamSave_('leads', id, o);
  return { ok: true, pid: pid };
}
function normName_(s) { return String(s || '').replace(/\s+/g, '').toLowerCase(); }
function leadConvert_(req, who) {
  const isAdmin = who.role === 'admin', id = String(req.id || '');
  const l = crow_('leads').filter(function (x) { return x._id === id && !x.deleted; })[0];
  if (!l) throw new Error('NOT_FOUND');
  if (!isAdmin && l.owner !== who.slot) throw new Error('FORBIDDEN');
  if (l.clientId) return { ok: true, clientId: l.clientId, already: true };   // 두 번 눌러도 회원은 한 명만
  const owner = String(req.owner || l.owner);   // 전환할 때 담당 강사 선택 (강사가 다른 강사에게 넘길 수도 있어요)
  if (owner !== 'admin' && (teamCodes_().indexOf(owner) < 0 || staffRow_(owner).stopped || !slotActive_(owner))) throw new Error('BAD_OWNER');
  // 기존 체험PT 회원에서 옮겨 온 상담 회원(fromClient): 같은 회원 ID 를 되살려서 예전 측정·메모·기록을 그대로 이어요
  const held = rows_('clients').filter(function (c) { return l.fromClient ? c._id === l.fromClient : c.heldAsLead === id; })[0] || null;   // 이관 표시가 빠진 예전 기록도 연결된 회원(heldAsLead)으로 찾아요
  const same = rows_('clients').filter(function (c) { return !c.heldAsLead && normName_(c.name) === normName_(l.name); });
  if (same.length && req.force !== true) return { ok: false, error: 'DUP_NAME', count: same.length };   // 같은 이름 회원이 있으면 한 번 더 확인받아요
  const cid = held ? held._id : 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);   // PC 화면과 같은 회원 ID 형식
  if (held) applyOps_('clients', [{ op: 'patch', id: cid, data: { owner: owner, leadId: id, heldAsLead: null, convertedAt: today_() } }]);
  else applyOps_('clients', [{ op: 'put', id: cid, data: { name: l.name, type: l.kind || '웰니스러버', sport: '', sex: '', age: null, note: '', createdAt: today_(), owner: owner, leadId: id } }]);
  const o = {}; Object.keys(l).forEach(function (k) { if (k !== '_id') o[k] = l[k]; });
  o.clientId = cid; o.convertedAt = today_(); o.convertedBy = who.slot;
  applyOps_('leads', [{ op: 'put', id: id, data: o }]);
  bumpCols_(['clients', 'leads']);
  schedLeadConverted_(id, cid);
  notice_('상담 회원 전환', { member: l.name, clientId: cid, slot: owner, coach: staffRow_(owner).alias, detail: '상담 ' + (l.history || []).length + '건 연결' });
  return { ok: true, clientId: cid };
}


// [12-22 진우님] 조정기간이라 12월까지는 강사도 담당 회원에게 기존 수강권 이관 등록 가능, 2027-01-01(한국 시간)부터 다시 대표만. 화면(PC·모바일)도 같은 날짜.
const MIG_STAFF_UNTIL_ = '2026-12-31';

/* ── 수강권 (passes) ──────────────────────────────────────────────
   type 'new'     = 신규 결제: 결제일 기준 매출, 시작일부터 수업일지로 자동 차감. 대표·담당 강사 등록 (강사 등록 시 대표 알림)
   type 'migrate' = 기존 수강권 이관(대표만): 매출에 넣지 않음. 기준일(from) 당일 수업부터 차감·급여 집계,
                    그 전 사용분은 used0 { regular, service } 로 고정 (최초 횟수 − 기준일 수업 차감 전 남은 횟수)
   차감 횟수는 저장하지 않고 수업일지(training)에서 매번 계산해요 → 같은 일지가 두 번 차감되지 않아요.
   결제: payments [{ method: 현금|카드|계좌이체, amount }] 합계 = cost (복합결제). 결제금액 수정은 대표만.
   급여 회당 기준 = cost ÷ regular (이관도 같음). 모든 변경은 log [{ at, by, act, ... }] 에 남겨요.
   강사 간 회원 이관(ttransfer)과는 별개 기능이에요.
   [12-20 진우님] 미결제(결제대기): payState 'wait' — 신규·이관 모두 가능. 결제일(paid)·결제수단 없이 등록하고 cost = 예정 금액.
     회차 등록·수업 차감은 그대로, 매출에서는 빠져요(salesMonth_). 등록일은 reg 에 남겨 차감 순서·자동 시작 기준으로 써요(결제일이 나중에 들어와도 배정이 바뀌지 않게).
     act 'paydone'(대표만) = 결제일·결제수단·결제금액을 넣어 결제 완료로 → 그 결제일 달 매출 (이관은 그대로 매출 제외).
     act 'unpay'(대표만, 사유) = 잘못 누른 결제 완료를 다시 미결제로. 모두 log 에 상태·금액·결제일 전후와 처리자·시각이 남아요.
     금액이 바뀌어도 이미 저장된 수업의 회당 기준(basis)은 그대로라, 확정·지급·마감된 달은 바뀌지 않아요(미확정 달만 급여 '재계산' 흐름). */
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
function pPassName_(p) { return Number(p.regular) + '회권' + (Number(p.service) ? '+서비스 ' + p.service + '회' : ''); }
function passLog_(who, act, o) { return Object.assign({ at: new Date().toISOString(), by: who.slot, gen: staffRow_(who.slot).gen, act: act }, o || {}); }
/* 차감 규칙 (PC·모바일 공통, 여기서만 계산):
   수업 유형(kind)이 없는 일지 = 일반 운동기록 → 차감 안 함
   use 가 있으면 use === '차감' 일 때만, 없으면 체험 PT 를 뺀 수업은 차감
   서비스 수업은 서비스 횟수에서, 나머지는 유료 횟수에서
   범위: 이용기간(start~end) 안, 이관 기준일(from) 당일부터, 중단일(stop.date)까지 */
function lessonDebit_(r) { if (!r || !r.kind) return false; return r.use ? r.use === '차감' : r.kind !== '체험 PT'; }
/* ── 수강권 여러 장: 차감 배정 (PC·모바일·회원앱 공통, 여기서만 계산) ──
   진우님 확정 기준(12-16): ① 시작일 빠른 수강권부터, 같으면 먼저 결제한 것 ② 정규는 유료 횟수, 서비스는 서비스 횟수 (이전 수강권의 서비스부터)
   ③ '기존 수강권 소진 후 시작'(startMode 'after') 수강권은 앞 수강권이 유료 소진·기간 만료·중단(환불은 대표 완료 뒤)이 되면 이어받고, 실제 시작일 = 처음 차감된 수업 날짜, 이용기간도 그날부터
   ④ 지정일 수강권은 그날부터 ⑤ 만료된 수강권의 남은 횟수는 넘어가지 않음 ⑥ 중단일 당일 수업까지 차감
   홀딩 중인 날은 다음 수강권으로 넘어가지 않아요(차감 수업 저장을 막아요). 환불 요청(대기) 중에는 넘어가지 않고 '차감 대기'로 두었다가 대표가 환불을 완료하면 다음 수강권에서 차감해요.
   수업 완료 때 배정된 수강권 ID·정산 기준(basis)을 수업기록에 저장하고, 저장된 배정은 그대로 써요(나중에 결제금액·담당이 바뀌어도 지난 수업은 그대로). */
function passMode_(p) { return p.startMode === 'after' ? 'after' : 'date'; }
function passOrder_(a, b) {
  const ka = passMode_(a) === 'date' ? String(a.start || '') : '9999-12-31', kb = passMode_(b) === 'date' ? String(b.start || '') : '9999-12-31';
  return ka.localeCompare(kb) || String(a.reg || a.paid || '').localeCompare(String(b.reg || b.paid || '')) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a._id).localeCompare(String(b._id));
}
function lessonOrder_(a, b) { return String(a.date).localeCompare(String(b.date)) || String(a.doneAt || a.updatedAt || '').localeCompare(String(b.doneAt || b.updatedAt || '')) || String(a._id).localeCompare(String(b._id)); }
function passPlan_(passes, logs, today) {
  const Q = passes.slice().sort(passOrder_), byId = {}, S = {};
  Q.forEach(function (p) { byId[p._id] = p; const u0 = p.used0 || {}; S[p._id] = { r: Number(u0.regular || 0), s: Number(u0.service || 0), aStart: '', ids: [], list: [] }; });
  const endOf = function (p) { if (passMode_(p) === 'date') return String(p.end || ''); const a = S[p._id].aStart; return a ? addDay_(a, Math.max(1, Number(p.days) || 1) - 1 + (Number(p.ext) || 0)) : ''; };
  const holdAt = function (p, d) { return !!(p.hold && p.hold[0] <= d && d <= p.hold[1]); };
  const left = function (p, t) { return t === 's' ? Number(p.service) - S[p._id].s : Number(p.regular) - S[p._id].r; };
  const open = function (p, d) {   // d 에 이 수강권 기간 안인가 (시작 전·만료·중단일 이후 제외)
    if (p.stop && d > p.stop.date) return false;
    if (passMode_(p) === 'date') return d >= p.start && d >= (p.from || p.start) && d <= p.end;
    const a = S[p._id].aStart; return !!a && d >= a && d <= endOf(p);
  };
  const done = function (p, d) {   // 뒤에 기다리는 수강권이 이어받아도 되는가
    if (p.stop && d > p.stop.date) return p.stop.status !== '대기';
    if (passMode_(p) === 'date' && d < p.start) return true;            // 아직 시작 전인 지정일 수강권은 막지 않아요
    if (passMode_(p) === 'after' && !S[p._id].aStart) return false;     // 앞에서 기다리는 수강권
    if (left(p, 'r') <= 0) return true;
    if (d > endOf(p)) return true;
    return false;                                                         // 이용 중·홀딩 중
  };
  const pick = function (d, t, dry) {
    for (var i = 0; i < Q.length; i++) {
      const p = Q[i];
      if (passMode_(p) === 'after' && !S[p._id].aStart) {
        if (left(p, t) <= 0 || d < String(p.reg || p.paid || p.start || '')) continue;   // reg = 미결제로 등록한 날 (결제일이 나중이어도 등록일부터)
        var ok = true; for (var j = 0; j < i; j++) if (!done(Q[j], d)) { ok = false; break; }
        if (!ok) continue;
        if (!dry) S[p._id].aStart = d;
        return p;
      }
      if (open(p, d) && !holdAt(p, d) && left(p, t) > 0) return p;
    }
    return null;
  };
  const why = function (d) {
    if (Q.some(function (p) { return open(p, d) && holdAt(p, d); })) return 'hold';
    if (Q.some(function (p) { return p.stop && p.stop.status === '대기' && d > p.stop.date; })) return 'refund';
    return 'none';
  };
  const assign = {}, miss = {}, after = {};
  logs.slice().sort(lessonOrder_).forEach(function (r) {
    if (!lessonDebit_(r) || r.unlinked) { const c = pick(r.date, 'r', true);   // unlinked = 지운 수강권에서 차감됐던 수업 (다른 수강권에서 자동으로 다시 차감하지 않아요)
      after[r._id] = c ? left(c, 'r') + left(c, 's') : null; return; }
    if (linkOnly_(r) && byId[r.passId]) { const q = byId[r.passId]; after[r._id] = left(q, 'r') + left(q, 's'); return; }   // [12-24] 차감 없이 연결(이관 전 사용에 이미 들어 있는 수업): 잔여를 다시 줄이지 않아요
    const t = r.kind === '서비스' ? 's' : 'r';
    var p = r.passId && byId[r.passId] ? byId[r.passId] : null;
    if (p && passMode_(p) === 'after' && (!S[p._id].aStart || r.date < S[p._id].aStart)) S[p._id].aStart = r.date;
    if (!p) p = pick(r.date, t, false);
    if (!p) { miss[r._id] = why(r.date); after[r._id] = null; return; }
    S[p._id][t]++; S[p._id].ids.push(r._id);
    assign[r._id] = { passId: p._id, from: t === 's' ? 'service' : 'regular', fixed: !!r.passId };
    after[r._id] = left(p, 'r') + left(p, 's');
  });
  const by = {};
  Q.forEach(function (p) {
    const st = S[p._id], lr = left(p, 'r'), ls = left(p, 's'), e = endOf(p), a = passMode_(p) === 'date' ? String(p.start || '') : st.aStart;
    const state = p.stop ? (p.stop.status === '완료' && Number(p.stop.actual) > 0 ? '환불' : '중단') : !a || a > today ? '예정' : lr + ls <= 0 ? '소진' : e < today ? '만료' : holdAt(p, today) ? '홀딩 중' : '이용 중';
    by[p._id] = { regular: st.r, service: st.s, used: st.r + st.s, left: lr + ls, leftRegular: lr, leftService: ls, ids: st.ids, aStart: a, aEnd: e, state: state, refundWait: !!(p.stop && p.stop.status === '대기') };
  });
  const nr = pick(today, 'r', true), ns = pick(today, 's', true);
  const next = { regular: nr ? nr._id : null, service: ns ? ns._id : null, block: nr ? null : why(today) };
  next.suggestService = !!ns && left(ns, 'r') <= 0 && (!nr || nr._id !== ns._id);   // 지금 수강권의 유료가 다 떨어지고 서비스만 남으면 서비스 수업을 먼저 골라 드려요 (바꿀 수 있어요)
  // 만료 안내: 지금 쓰는 수강권 기준 (다음 수강권을 이미 등록했으면 안내하지 않아요)
  var alert = null;
  const cur = Q.filter(function (p) { return by[p._id].state === '이용 중' || by[p._id].state === '홀딩 중'; }).sort(function (x, y) { return String(by[x._id].aEnd).localeCompare(String(by[y._id].aEnd)); })[0];
  if (cur && !Q.some(function (p) { return by[p._id].state === '예정'; })) {
    const b = by[cur._id], dd = Math.round((Date.parse(b.aEnd) - Date.parse(today)) / 864e5);
    if (dd === 0) alert = { kind: 'today', passId: cur._id, days: 0, left: b.left };
    else if (dd > 0 && dd <= 7) alert = { kind: 'soon', passId: cur._id, days: dd, left: b.left };
    else if (b.left >= 1 && b.left <= 3) alert = { kind: 'left', passId: cur._id, days: dd, left: b.left };
  }
  return { by: by, assign: assign, miss: miss, after: after, next: next, alert: alert };
}
/* [12-24 진우님] 수강권 연결 누락: 까닭 보여 주기 + 대표가 직접 연결 (수강권·지난 차감·이력은 고치지 않고 그 수업에만 표시)
   training.linkFix { mode:'debit'|'nodebit', at, by, reason }  대표가 직접 연결한 수업. nodebit = 차감 없이 정산 기준만 연결
   training.linkLog [{ at, by, act:'miss'|'auto'|'link'|'unlink', passId, mode, why }]  저장할 때 연결되지 않은 까닭·연결 이력 (최근 20) */
function linkOnly_(r) { return !!(r && r.linkFix && r.linkFix.mode === 'nodebit' && r.passId); }
function linkLogAdd_(r, e) { return (Array.isArray(r.linkLog) ? r.linkLog : []).concat([Object.assign({ at: new Date().toISOString() }, e)]).slice(-20); }
function passMissWhy_(p, u, r) {   // 이 수강권이 이 차감 수업을 받지 못한 까닭
  const d = String(r.date), svc = r.kind === '서비스', out = [];
  if (passMode_(p) === 'after') {
    if (d < String(p.reg || p.paid || p.start || '')) out.push('등록일(' + (p.reg || p.paid) + ') 전 수업');
    else if (!u.aStart) out.push('앞 수강권 소진 대기 중');
    else if (d < u.aStart) out.push('이용 시작일(' + u.aStart + ') 전 수업');
  } else if (d < p.start) out.push('이용 시작일(' + p.start + ') 전 수업');
  else if (p.from && d < p.from) out.push((p.type === 'migrate' ? '이관 기준일(' : '차감 시작일(') + p.from + ') 전 수업');
  if (u.aEnd && d > u.aEnd) out.push('만료일(' + u.aEnd + ') 뒤 수업');
  if (p.stop && d > p.stop.date) out.push(p.stop.status === '대기' ? '환불 대기 중' : '중단일(' + p.stop.date + ') 뒤 수업');
  if (p.hold && p.hold[0] <= d && d <= p.hold[1]) out.push('홀딩 중');
  if ((svc ? u.leftService : u.leftRegular) <= 0) out.push(svc ? (Number(p.service) ? '서비스 잔여 없음' : '서비스 횟수 없음') : '유료 잔여 없음');
  return out.join(', ') || '저장할 때 배정되지 않음';
}
/* 연결된 수강권이 없는 수업이면 까닭, 문제가 없으면 '' */
function lessonLinkWhy_(r, PS, pl) {
  if (!r || !r.kind || r.unlinked || r.passId) return '';
  if (lessonDebit_(r)) {
    if (pl.assign[r._id]) return '';
    const live = PS.filter(function (p) { return !(p.stop && p.stop.status === '완료'); });
    return live.length ? live.map(function (p) { return pPassName_(p) + ': ' + passMissWhy_(p, pl.by[p._id] || {}, r); }).join(' / ') : '등록된 수강권 없음';
  }
  return typeof payNeedsPass_ === 'function' && payNeedsPass_(r) ? "'미차감' 수업이라 수강권에 연결하지 않아요. 급여는 '인정'이라 계산 기준이 필요해요" : '';
}
function passLinks_(cid) {   // 화면용: 확인할 수업(chk) · 대표가 직접 연결한 수업(links)
  const PS = passesNow_().filter(function (p) { return p.clientId === cid; }), pl = planOf_(cid), chk = [], links = [];
  (PLANS_.rc[cid] || []).forEach(function (r) {
    if (r.linkFix && r.passId) { links.push({ id: r._id, date: r.date, kind: r.kind, passId: r.passId, mode: r.linkFix.mode, at: r.linkFix.at, by: r.linkFix.by, reason: r.linkFix.reason }); return; }
    var why = lessonLinkWhy_(r, PS, pl); if (!why) return;
    const b = typeof schedBookOf_ === 'function' ? schedBookOf_(r) : null;
    if (b && (b.type === '서비스') !== (r.kind === '서비스') && (b.type === '서비스' || r.kind === '서비스')) why += " · 예약은 '" + b.type + "'인데 일지는 '" + r.kind + "'예요";
    chk.push({ id: r._id, date: r.date, kind: r.kind, status: r.status || '진행', debit: lessonDebit_(r), why: why });
  });
  const o = function (a, b) { return String(b.date).localeCompare(String(a.date)); };
  return { chk: chk.sort(o), links: links.sort(o) };
}
/* 대표: 연결 안 된 수업 1건을 수강권에 직접 연결. 이미 연결·차감된 수업은 건드리지 않아요(ALREADY_LINKED). 급여 확정·지급·마감 달은 막아요(PAY_LOCKED).
   먼저 잔여·급여가 어떻게 바뀌는지 돌려주고(NEED_CONFIRM, key), 같은 key 로 다시 보내야 저장해요. */
function passLink_(req, who, cl, p) {
  adminOnly_(who);
  const cid = cl._id, reason = String(req.reason || '').trim().slice(0, 200), un = req.act === 'unlink';
  const r = trainingNow_().filter(function (x) { return x.clientId === cid && x._id === String(req.lessonId || ''); })[0];
  if (!r || !r.kind) throw new Error('NO_LESSON');
  if (reason.length < 2) throw new Error('NEED_REASON');
  const ym = String(r.date).slice(0, 7), mk = {}; mk[ym] = 1;
  if (payLockedMonths_(mk).length) return { ok: false, error: 'PAY_LOCKED', months: [ym] };
  const now = new Date().toISOString();
  if (un) {
    if (!r.linkFix || r.passId !== p._id) throw new Error('NOT_MANUAL');   // 직접 연결한 것만 되돌려요 (자동 차감은 그대로)
    applyOps_('training', [{ op: 'patch', id: r._id, data: { passId: null, basis: null, linkFix: null, linkLog: linkLogAdd_(r, { by: who.slot, act: 'unlink', passId: p._id, mode: r.linkFix.mode, why: reason }) } }]);
    PLANS_ = null; passSettle_(cid); bumpCols_(['passes', 'training']);
    return { ok: true, id: r._id };
  }
  if (r.passId || r.unlinked) throw new Error('ALREADY_LINKED');
  const debit = lessonDebit_(r), mode = req.mode === 'debit' ? 'debit' : req.mode === 'nodebit' ? 'nodebit' : '';
  if (!mode || (mode === 'debit' && !debit)) throw new Error('BAD_REQ');   // '미차감' 수업을 차감하려면 수업일지에서 차감으로 고쳐요
  const plan0 = planOf_(cid), U = plan0.by[p._id], from = r.kind === '서비스' ? 'service' : 'regular';
  if (mode === 'debit') {
    if ((from === 'service' ? U.leftService : U.leftRegular) <= 0) throw new Error('NO_LEFT');
    if (p.stop && r.date > p.stop.date) throw new Error('STOPPED');
    if (passMode_(p) === 'after' && (!U.aStart || r.date < U.aStart)) throw new Error('NOT_STARTED');   // 자동 시작일이 당겨지지 않게
  } else if (debit && !(p.type === 'migrate' && p.from && r.date < p.from)) throw new Error('NOT_BEFORE_MIG');   // 차감 수업을 차감 없이 연결 = 이관 기준일 전 수업(이관 전 사용에 포함)만
  if (mode === 'nodebit' && debit) {   // 이관 전 사용 횟수보다 많이 묶을 수 없어요
    const n = trainingNow_().filter(function (x) { return x.passId === p._id && linkOnly_(x) && lessonDebit_(x) && (x.kind === '서비스') === (r.kind === '서비스'); }).length;
    if (n >= Number((p.used0 || {})[from] || 0)) throw new Error('NO_MIG_USED');
  }
  const basis = Object.assign(passBasis_(p, from, r), { linked: mode });
  const data = { passId: p._id, basis: basis, linkFix: { mode: mode, at: now, by: who.slot, reason: reason } };
  const sim = passPlan_(passesNow_().filter(function (x) { return x.clientId === cid; }), trainingNow_().filter(function (x) { return x.clientId === cid; }).map(function (x) { return x._id === r._id ? Object.assign({}, x, data) : x; }), today_());
  const eff = { left: [U.left, sim.by[p._id].left], pay: typeof payLinkPreview_ === 'function' ? payLinkPreview_(r, p, basis) : null };
  const key = hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([r._id, p._id, mode, eff]), Utilities.Charset.UTF_8)).slice(0, 16);
  if (String(req.confirm || '') !== key) return Object.assign({ ok: false, error: 'NEED_CONFIRM', key: key }, eff);
  data.linkLog = linkLogAdd_(r, { by: who.slot, act: 'link', passId: p._id, mode: mode, why: reason });
  applyOps_('training', [{ op: 'patch', id: r._id, data: data }]);
  PLANS_ = null; bumpCols_(['passes', 'training']);
  return Object.assign({ ok: true, id: r._id }, eff);
}
var PLANS_ = null;
function trainingNow_() { return (typeof PEND_ !== 'undefined' && PEND_.training) || crow_('training'); }
function passesNow_() { return (typeof PEND_ !== 'undefined' && PEND_.passes) || crow_('passes'); }
function planOf_(cid) {   // 한 번의 요청 안에서 회원별로 한 번만 계산 (저장 뒤에는 새로)
  const P = passesNow_(), R = trainingNow_();
  if (!PLANS_ || PLANS_.P !== P || PLANS_.R !== R) {
    const pc = {}, rc = {}; P.forEach(function (p) { (pc[p.clientId] = pc[p.clientId] || []).push(p); }); R.forEach(function (x) { (rc[x.clientId] = rc[x.clientId] || []).push(x); });
    PLANS_ = { P: P, R: R, pc: pc, rc: rc, m: {} };
  }
  if (!PLANS_.m[cid]) PLANS_.m[cid] = passPlan_(PLANS_.pc[cid] || [], PLANS_.rc[cid] || [], today_());
  return PLANS_.m[cid];
}
/* 아직 수강권 ID 가 저장되지 않은 차감 수업에 배정 결과와 정산 기준을 저장해요 (수업 완료·수강권 등록·환불 완료·홀딩 해제 뒤) */
/* [12-18] 결제 수정 안쪽의 정산 예외 체크·메모, 수강권 오버라이드 (비우면 기존 계산). 오버라이드는 확정·지급·마감된 달 다음 달 수업부터 적용 (payOvFrom_) */
function passPayExtra_(req, p, who, reason) {
  const out = { data: {}, log: {} }, now = new Date().toISOString();
  if (req.payFlag !== undefined) {
    const on = !!(req.payFlag && req.payFlag.on), memo = on ? String(req.payFlag.memo || '').trim().slice(0, 100) : '';
    const was = p.payFlag && p.payFlag.on ? String(p.payFlag.memo || '') : null;
    if ((on ? memo : null) !== was) { out.data.payFlag = on ? { on: true, memo: memo, at: now, by: who.slot } : null; out.log.payFlag = [was, on ? memo : null]; }
  }
  if (req.payOv !== undefined) {
    var v = null;
    if (req.payOv) {
      const kind = req.payOv.kind === 'unit' ? 'unit' : req.payOv.kind === 'pct' ? 'pct' : '', n = Number(req.payOv.value);
      if (!kind || !isFinite(n) || n < 0 || (kind === 'pct' ? n > 100 || Math.round(n * 10) !== n * 10 : !Number.isSafeInteger(n) || n > 1e8)) throw new Error('BAD_PAY');
      v = { kind: kind, value: n };
    }
    const hist = Array.isArray(p.payOv) ? p.payOv : [], last = hist.length ? hist[hist.length - 1] : null;
    const same = last ? (v ? last.value != null && last.kind === v.kind && Number(last.value) === v.value : last.value == null) : !v;
    if (!same) {
      if (typeof payOvFrom_ !== 'function') throw new Error('BAD_REQ');
      const from = payOvFrom_(p._id);
      out.data.payOv = hist.concat([{ from: from, kind: v ? v.kind : (last ? last.kind : ''), value: v ? v.value : null, at: now, by: who.slot, why: reason }]).slice(-20);
      out.log.payOv = [last && last.value != null ? last.kind + ':' + last.value : null, v ? v.kind + ':' + v.value : null, from];
    }
  }
  return out;
}
function passBasis_(p, from, r) {
  const coach = String(r.coach || p.coach || '');
  return { passId: p._id, from: from, unit: Number(p.regular) > 0 ? Math.round(Number(p.cost || 0) / Number(p.regular)) : 0, cost: Number(p.cost || 0), regular: Number(p.regular), passType: p.type || 'new',
    coach: coach, gen: r.gen || staffRow_(coach).gen, pay: staffRow_(coach).pay || null, salary: String(r.salary || ''), kind: String(r.kind || ''), status: String(r.status || ''), at: new Date().toISOString() };
}
function passSettle_(cid, clearFrom, clearPass) {
  const R = trainingNow_().filter(function (r) { return r.clientId === cid; }), ops = [];
  if (clearFrom) R.forEach(function (r) { if (r.passId && !linkOnly_(r) && r.date >= clearFrom && (!clearPass || r.passId === clearPass || clearPass === '*')) ops.push({ op: 'patch', id: r._id, data: { passId: null, basis: null, linkFix: null } }); });
  if (ops.length) { applyOps_('training', ops); PLANS_ = null; }
  const plan = planOf_(cid), P = {}; passesNow_().forEach(function (p) { if (p.clientId === cid) P[p._id] = p; });
  const ops2 = [];
  trainingNow_().filter(function (r) { return r.clientId === cid; }).forEach(function (r) {
    const a = plan.assign[r._id];
    if (a && !r.passId && P[a.passId]) ops2.push({ op: 'patch', id: r._id, data: Object.assign({ passId: a.passId, basis: passBasis_(P[a.passId], a.from, r) }, r.linkLog ? { linkLog: linkLogAdd_(r, { by: 'auto', act: 'auto', passId: a.passId }) } : {}) });
    else if (!a && r.passId && !(linkOnly_(r) && P[r.passId])) ops2.push({ op: 'patch', id: r._id, data: { passId: null, basis: null, linkFix: null } });   // 차감되지 않는 수업으로 바뀐 경우
  });
  if (ops2.length) { applyOps_('training', ops2); PLANS_ = null; }
  return ops.length + ops2.length;
}
function passOp_(req, who) {
  const isAdmin = who.role === 'admin';
  const cid = String(req.clientId || ''), cl = crow_('clients').filter(function (c) { return c._id === cid; })[0];
  if (!cl) throw new Error('NO_CLIENT');
  if (!isAdmin && ownerOf_(cl) !== who.slot) throw new Error('FORBIDDEN');   // 강사는 본인 담당 회원만
  crow_('training');   // 저장 뒤 배정 계산이 이번 저장 내용을 바로 보도록 먼저 읽어 둬요
  const mine = crow_('passes').filter(function (p) { return p.clientId === cid; }).sort(passOrder_);
  const today = today_();
  if (req.act === 'add') {
    if (req.reqId) { const done = mine.filter(function (p) { return p.lastReq === String(req.reqId); })[0]; if (done) return { ok: true, id: done._id, dup: true }; }
    const q = req.data || {}, type = q.type === 'migrate' ? 'migrate' : 'new';
    if (type === 'migrate' && !isAdmin && today > MIG_STAFF_UNTIL_) throw new Error('FORBIDDEN');   // 기존 수강권 이관: 12-31 까지는 담당 강사도(조정기간), 2027-01-01 부터 대표만
    const wait = q.payState === 'wait';   // [12-20] 미결제(결제대기): 결제일·결제수단 없이, cost = 예정 금액
    const o = { clientId: cid, type: type, regular: intIn_(q.regular, 1, 1000), service: intIn_(q.service, 0, 1000), cost: intIn_(q.cost, 0, 1e9), paid: wait ? today : String(q.paid || ''), start: String(q.start || ''), end: String(q.end || '') };
    o.payments = wait ? [] : payments_(q.payments, o.cost, type === 'new' && o.cost > 0); o.method = methodText_(o.payments);
    if (type === 'new' && q.startMode === 'after') {   // 기존 수강권 소진 후 자동 시작: 시작·만료일은 실제 첫 차감 수업 날짜부터 이용기간(일)으로 계산해요
      o.startMode = 'after'; o.days = intIn_(q.days, 1, 1000); o.start = ''; o.end = '';
      if (!isDate_(o.paid) || o.paid > today) throw new Error('BAD_PASS_DATE');
      o.from = ''; o.used0 = { regular: 0, service: 0 };
    } else if (![o.paid, o.start, o.end].every(isDate_) || o.paid > today || o.start > o.end || o.end < today) throw new Error('BAD_PASS_DATE');
    else if (type === 'new') {
      o.startMode = 'date';
      if (o.start > addDay_(today, 366)) throw new Error('BAD_PASS_DATE');   // 지정한 날짜부터 시작 (미래 날짜 가능, 결제일 매출은 그대로)
      o.from = o.start; o.used0 = { regular: 0, service: 0 };
    } else {
      o.from = String(q.from || today);   // 기본값 = 등록일, 수정 가능
      if (!isDate_(o.from) || o.from < o.start || o.from > o.end || o.from > today) throw new Error('BAD_PASS_DATE');
      const lr = intIn_(q.leftRegular, 0, o.regular), ls = intIn_(q.leftService, 0, o.service);   // 기준일 수업 차감 전 남은 횟수
      o.used0 = { regular: o.regular - lr, service: o.service - ls };
    }
    if (wait) {   // [12-20] 기준일(reg): 기본 오늘, 지난 날짜 선택 가능 (어제 수업도 이 수강권에서 차감되게). 소진 후 자동 시작은 이 날부터 시작할 수 있어요
      const reg = q.reg ? String(q.reg) : today;
      if (!isDate_(reg) || reg > today || reg < addDay_(today, -366)) throw new Error('BAD_REG_DATE');
      o.payState = 'wait'; o.reg = reg; o.paid = '';
    }   // 날짜 검사는 오늘(등록일)로 통과시키고 결제일은 비워요
    // 재등록: 기존 수강권은 그대로 두고 결제 건마다 따로 만들어요 (횟수 합산·기존 수강권 자동 종료 없음)
    if (q.payFlag && q.payFlag.on) o.payFlag = { on: true, memo: String(q.payFlag.memo || '').trim().slice(0, 100), at: new Date().toISOString(), by: who.slot };   // [12-18] 정산 예외 (확인필요 배지용, 계산은 그대로)
    const id = 'P' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    var logX = wait ? { state: [null, 'wait'], cost: [null, o.cost] } : null;
    if (q.payOv) {   // [12-20] 등록 때 수강권 단가/비율 (직전 수강권 조건 불러오기 등) — 결제 수정과 같은 규칙, 대표만
      if (!isAdmin) throw new Error('FORBIDDEN');
      const ext = passPayExtra_({ payOv: q.payOv }, { _id: id, payOv: [] }, who, '등록');
      if (ext.data.payOv) { o.payOv = ext.data.payOv; logX = Object.assign(logX || {}, { payOv: ext.log.payOv }); }
    }
    Object.assign(o, { coach: ownerOf_(cl), gen: staffRow_(ownerOf_(cl)).gen, by: who.slot, createdAt: new Date().toISOString(), lastReq: req.reqId ? String(req.reqId).slice(0, 40) : '', log: [passLog_(who, type === 'new' ? 'add' : 'migrate', logX)] });
    applyOps_('passes', [{ op: 'put', id: id, data: o }]);
    const moved = passSettle_(cid);   // 수강권이 없어 차감 대기였던 수업이 있으면 이 수강권에 배정
    bumpCols_(moved ? ['passes', 'training'] : ['passes']);
    notice_(type === 'new' ? (isAdmin ? '수강권 등록' : '강사 수강권 등록') : '수강권 이관 등록', { member: cl.name, clientId: cid, passId: id, slot: o.coach, coach: staffRow_(o.coach).alias, by: who.slot, read: isAdmin, detail: o.regular + '회권' + (o.service ? '+서비스 ' + o.service + '회' : '') + ' · ' + String(o.cost).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원' + (o.method ? ' · ' + o.method : '') + (wait ? ' · 미결제(결제대기)' : '') + (type === 'new' ? (o.startMode === 'after' ? ' · 기존 수강권 소진 후 시작(' + o.days + '일)' : o.start > today ? ' · ' + o.start + ' 시작' : '') : ' · 매출 제외 · 기준일 ' + o.from) });
    return { ok: true, id: id };
  }
  const p = mine.filter(function (x) { return x._id === String(req.id || ''); })[0];
  if (!p) throw new Error('NOT_FOUND');
  if (req.act === 'link' || req.act === 'unlink') return passLink_(req, who, cl, p);   // [12-24] 연결 안 된 수업 직접 연결·되돌리기 (대표만)
  if (req.act === 'del') return passDel_(req, who, cl, p);   // [12-18] 잘못 입력한 수강권 삭제 (대표만)
  const U = planOf_(cid).by[p._id] || {}, isAfter = passMode_(p) === 'after';
  var data, settle = null;
  if (req.act === 'hold') {   // v37 홀딩: 오늘부터 마지막 날까지, 그 일수만큼 만료일 연장 (담당 강사도 가능)
    const until = String(req.until || ''), reason = String(req.reason || '').trim().slice(0, 200);
    if (!isDate_(until) || until < today || !reason || !U.aStart || U.aEnd < today || U.aStart > today || p.stop) throw new Error('BAD_REQ');   // 이용 중인 수강권만 (이용 예정은 홀딩할 필요 없어요)
    if (p.hold && p.hold[0] <= today && today <= p.hold[1]) throw new Error('ON_HOLD');
    if (trainingNow_().some(function (r) { return r.clientId === cid && r.passId === p._id && r.date >= today && r.date <= until; })) throw new Error('HOLD_HAS_LESSON');   // [12-20] 홀딩 기간에 이미 차감된 수업이 있으면 막아요 (PC 화면만 막던 것을 서버에서도)
    const days = 1 + (Date.parse(until) - Date.parse(today)) / 86400000;
    data = { hold: [today, until], holdReason: reason, holds: (p.holds || []).concat(p.hold ? [p.hold] : []).slice(-20), log: (p.log || []).concat([passLog_(who, 'hold', { hold: [today, until], reason: reason, end: [U.aEnd, addDay_(U.aEnd, days)] })]) };
    if (isAfter) data.ext = (Number(p.ext) || 0) + days; else data.end = addDay_(p.end, days);
  } else if (req.act === 'unhold') {   // 오늘부터 해제: 쓰지 않은 홀딩 일수만큼 만료일을 당겨요
    if (!p.hold || !(p.hold[0] <= today && today <= p.hold[1])) throw new Error('BAD_REQ');
    const back = 1 + (Date.parse(p.hold[1]) - Date.parse(today)) / 86400000;
    data = { hold: p.hold[0] === today ? null : [p.hold[0], addDay_(today, -1)] };
    if (isAfter) data.ext = Math.max(0, (Number(p.ext) || 0) - back); else data.end = addDay_(p.end, -back);
    data.log = (p.log || []).concat([passLog_(who, 'unhold', { held: data.hold || null, was: p.hold, back: back, end: [U.aEnd, addDay_(U.aEnd, -back)] })]);   // [12-20] 실제 홀딩 기간·당긴 일수도 남겨요
    settle = {};
  } else if (req.act === 'edit') {   // [12-20] 수강권 수정: 결제·이용기간·횟수 한 번에 (대표만, 사유, 바뀐 부분별 이력)
    if (!isAdmin) throw new Error('FORBIDDEN');
    return passEdit_(req, who, cl, p, U);
  } else if (req.act === 'period') {   // [12-20] 이용기간(시작일·만료일) 수정 — 대표만, 사유 필수, 변경 이력
    if (!isAdmin) throw new Error('FORBIDDEN');
    return passPeriod_(req, who, cl, p, U);
  } else if (req.act === 'pay' && p.payState === 'wait') {   // [12-20] 미결제 수강권은 예정 금액만 고쳐요 (결제일·수단은 '결제 완료'에서)
    if (!isAdmin) throw new Error('FORBIDDEN');
    const cost = intIn_(req.cost, 0, 1e9), reason = String(req.reason || '').trim().slice(0, 200);
    if (!reason) throw new Error('BAD_REQ');
    data = { cost: cost };
    const ext = passPayExtra_(req, p, who, reason); Object.assign(data, ext.data);
    data.log = (p.log || []).concat([passLog_(who, 'pay', Object.assign({ cost: [p.cost, cost], state: ['wait', 'wait'], reason: reason }, ext.log))]);
  } else if (req.act === 'paydone') {   // [12-20] 미결제 → 결제 완료 (대표만): 결제일·결제수단·결제금액. 그 결제일 달 매출에 들어가요 (이관은 매출 제외 그대로)
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (p.payState !== 'wait') throw new Error('NOT_WAIT');
    const cost = intIn_(req.cost, 0, 1e9), paid = String(req.paid || ''), memo = String(req.reason || '').trim().slice(0, 200);
    if (!isDate_(paid) || paid > today) throw new Error('BAD_PAY_DATE');
    const ps = payments_(req.payments, cost, p.type === 'new' && cost > 0);
    data = { payState: null, cost: cost, payments: ps, method: methodText_(ps), paid: paid, payDone: { at: new Date().toISOString(), by: who.slot } };
    data.log = (p.log || []).concat([passLog_(who, 'paydone', { state: ['wait', 'done'], cost: [p.cost, cost], method: ['', methodText_(ps)], paid: ['', paid], reason: memo })]);
    notice_('수강권 결제 완료', { member: cl.name, clientId: cid, passId: p._id, slot: p.coach || ownerOf_(cl), coach: staffRow_(p.coach || ownerOf_(cl)).alias, by: who.slot, read: true, detail: pPassName_(p) + ' · ' + paid + ' ' + methodText_(ps) + ' ' + String(cost).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원' + (p.type === 'migrate' ? ' · 이관(매출 제외)' : '') });
  } else if (req.act === 'unpay') {   // [12-20] 잘못 누른 결제 완료를 미결제로 되돌려요 (대표만, 사유). 그 결제 달 매출에서 빠져요
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (p.payState === 'wait') throw new Error('ALREADY_WAIT');
    if (p.stop && (p.stop.status === '대기' || p.stop.status === '완료')) throw new Error(p.stop.status === '완료' ? 'REFUNDED' : 'REFUND_WAIT');
    const reason = String(req.reason || '').trim().slice(0, 200);
    if (reason.length < 2) throw new Error('NEED_REASON');
    data = { payState: 'wait', reg: p.reg || p.paid || today, paid: '', payments: [], method: '', payDone: null };
    data.log = (p.log || []).concat([passLog_(who, 'unpay', { state: ['done', 'wait'], paid: [p.paid, ''], method: [p.method || '', ''], cost: [p.cost, p.cost], reason: reason })]);
  } else if (req.act === 'pay') {   // 결제금액·결제수단·결제일 수정은 대표만
    if (!isAdmin) throw new Error('FORBIDDEN');
    const cost = intIn_(req.cost, 0, 1e9), paid = String(req.paid || p.paid), reason = String(req.reason || '').trim().slice(0, 200);
    if (!isDate_(paid) || paid > today || !reason) throw new Error('BAD_REQ');
    const ps = payments_(req.payments, cost, p.type === 'new' && cost > 0);
    data = { cost: cost, payments: ps, method: methodText_(ps), paid: paid };
    const ext = passPayExtra_(req, p, who, reason); Object.assign(data, ext.data);   // [12-18] 정산 예외 · 수강권 단가/비율 오버라이드 (대표만, 결제 수정 안쪽)
    data.log = (p.log || []).concat([passLog_(who, 'pay', Object.assign({ cost: [p.cost, cost], method: [p.method || '', methodText_(ps)], paid: [p.paid, paid], reason: reason }, ext.log))]);
  } else if (req.act === 'stop') {   // 수강 중단 (+ 환불 요청). 담당 강사·대표. 중단일 다음 날부터 차감되지 않아요. 환불 요청액 0 = 환불 없이 중단
    if (p.stop) throw new Error('ALREADY');
    const date = String(req.date || today), reason = String(req.reason || '').trim().slice(0, 200), amount = intIn_(req.amount, 0, Number(p.cost) || 0);
    if (amount > 0 && p.payState === 'wait') throw new Error('UNPAID_REFUND');   // [12-20] 미결제 수강권은 받은 돈이 없어 환불 요청 없이 중단만
    if (!isDate_(date) || date > today || (U.aStart && date < U.aStart) || !reason) throw new Error('BAD_REQ');
    const st = { date: date, reason: reason, amount: amount, status: amount > 0 ? '대기' : '중단', by: who.slot, at: new Date().toISOString(), coach: ownerOf_(cl) };
    data = { stop: st, log: (p.log || []).concat([passLog_(who, 'stop', { date: date, amount: amount, reason: reason })]) };
    if (p.hold && p.hold[1] > date) { data.hold = p.hold[0] > date ? null : [p.hold[0], date]; st.hold = p.hold; }   // [12-20] 잘린 홀딩은 중단 기록에 남겨 '중단 취소' 때 되살려요
    settle = { from: addDay_(date, 1), pass: p._id };   // 중단일 다음 날부터 이 수강권에 배정된 수업은 다시 배정 (환불 대기 중이면 차감 대기)
    notice_(amount > 0 ? '환불 요청' : '수강 중단', { member: cl.name, clientId: cid, passId: p._id, slot: st.coach, coach: staffRow_(st.coach).alias, by: who.slot, read: isAdmin && amount === 0, detail: (amount > 0 ? '환불 요청 ' + amount + '원 · ' : '') + date + ' 중단 · ' + reason });
  } else if (req.act === 'refund') {   // 실제 환불 완료 기록은 대표만 (환불액·환불일·환불수단). 매출현황에 환불일 기준으로 빠져요
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (!p.stop || p.stop.status === '완료') throw new Error('BAD_REQ');
    const actual = intIn_(req.actual, 0, Number(p.cost) || 0), on = String(req.refundedOn || today), method = String(req.method || '');
    if (!isDate_(on) || on > today || on < p.paid || PASS_METHODS_.indexOf(method) < 0) throw new Error('BAD_REQ');
    data = { stop: Object.assign({}, p.stop, { status: '완료', actual: actual, completed: on, method: method, doneBy: who.slot, doneAt: new Date().toISOString() }), log: (p.log || []).concat([passLog_(who, 'refund', { actual: actual, completed: on, method: method })]) };
    settle = {};   // 환불 완료 → 차감 대기였던 수업을 다음 수강권으로
    notice_('수강권 환불 완료', { member: cl.name, clientId: cid, passId: p._id, slot: p.stop.coach || ownerOf_(cl), coach: staffRow_(p.stop.coach || ownerOf_(cl)).alias, by: who.slot, read: true, detail: method + ' ' + actual + '원 · ' + on });
  } else if (req.act === 'unstop') {   // 잘못 누른 중단 취소 (환불 완료 전, 대표만). 기록은 남겨요
    if (!isAdmin) throw new Error('FORBIDDEN');
    if (!p.stop || p.stop.status === '완료') throw new Error('BAD_REQ');
    data = { stop: null, stops: (p.stops || []).concat([Object.assign({}, p.stop, { canceled: new Date().toISOString(), canceledBy: who.slot })]), log: (p.log || []).concat([passLog_(who, 'unstop', { date: p.stop.date })]) };
    if (p.stop.hold) data.hold = p.stop.hold;   // [12-20] 중단 때 잘린 홀딩을 되살려요 (만료일은 홀딩 때 이미 늘어나 있어서 그대로)
    settle = { from: addDay_(p.stop.date, 1), pass: '*' };   // 중단 취소 → 그 뒤 수업을 처음 순서대로 다시 배정
  } else throw new Error('BAD_OP');
  applyOps_('passes', [{ op: 'patch', id: p._id, data: data }]);
  const moved = settle ? passSettle_(cid, settle.from, settle.pass) : 0;
  bumpCols_(moved ? ['passes', 'training'] : ['passes']);
  return { ok: true, moved: moved };
}
/* [12-18 진우님] 잘못 입력한 수강권 삭제 — 대표만, 사유 필수, 이력은 notices(kind '수강권 삭제')에 수강권 원본째 남겨요.
   - 환불 요청·환불 완료가 있는 수강권은 지우지 않아요 (실제 돈이 오간 기록이라 '중단 취소'·환불 기록부터)
   - 이 수강권에서 차감된 수업이 있으면 먼저 목록만 돌려주고(HAS_LESSONS), 대표가 건수를 확인해 다시 보내야(confirm = 건수) 지워요.
   - 차감 이력이 있는 수강권의 처리 방식은 passDelPolicy_() 한곳에서 정해요 (나중에 센터별 설정으로 옮길 자리):
       lessons 'unlink'  (기본) 수업 연결만 풀고 '미연결'(unlinked) 표시. 다른 수강권에서 자동으로 다시 차감하지 않아요.
                                 급여는 정산 화면의 기존 수기 조정(금액+메모)으로 맞춰요. 수업 기록 자체는 지우지 않아요.
               'reassign'  연결을 풀고 남은 수강권에 처음 순서대로 다시 차감 (없으면 차감 대기)
               'block'     차감 이력이 있으면 삭제 불가
       payLock  true = 급여 정산이 확정·지급·마감된 달 수업이 걸려 있으면 막아요(PAY_LOCKED)
   - 매출현황은 수강권에서 바로 계산해서, 지운 수강권의 결제는 그 결제 달 매출에서 빠져요. */
var PASS_DEL_POLICY_ = { lessons: 'unlink', payLock: true };
function passDelPolicy_() { return PASS_DEL_POLICY_; }
function passDel_(req, who, cl, p) {
  adminOnly_(who);
  const pol = passDelPolicy_(), reason = String(req.reason || '').trim().slice(0, 200);
  if (reason.length < 2) throw new Error('NEED_REASON');
  if (p.stop && (p.stop.status === '대기' || p.stop.status === '완료')) throw new Error(p.stop.status === '완료' ? 'REFUNDED' : 'REFUND_WAIT');
  const cid = cl._id, U = planOf_(cid).by[p._id] || {}, tr = trainingNow_().filter(function (r) { return r.clientId === cid; });
  const ids = {}; (U.ids || []).forEach(function (i) { ids[i] = 1; }); tr.forEach(function (r) { if (r.passId === p._id) ids[r._id] = 1; });
  const linked = tr.filter(function (r) { return ids[r._id]; }).sort(lessonOrder_);
  if (Object.keys(ids).length > linked.length) throw new Error('OLD_LESSONS');   // 조회 기간 밖 예전 수업이 연결돼 있어요 (안전하게 막아요)
  const list = linked.map(function (r) { return { id: r._id, date: r.date, kind: r.kind || '', status: r.status || '진행', from: r.kind === '서비스' ? '서비스' : '유료', coach: String((r.basis && r.basis.coach) || r.coach || '') }; });
  if (linked.length && pol.lessons === 'block') return { ok: false, error: 'HAS_LESSONS_BLOCKED', lessons: list };
  if (pol.payLock) {
    const months = {}; linked.forEach(function (r) { months[String(r.date).slice(0, 7)] = 1; });
    const locked = payLockedMonths_(months);
    if (locked.length) return { ok: false, error: 'PAY_LOCKED', months: locked, lessons: list };
  }
  if (linked.length && Number(req.confirm) !== linked.length) return { ok: false, error: 'HAS_LESSONS', policy: pol.lessons, lessons: list };
  const copy = JSON.parse(JSON.stringify(p)); delete copy._id;
  const now = new Date().toISOString(), mark = { from: p._id, at: now, by: who.slot };
  applyOps_('passes', [{ op: 'del', id: p._id }]);
  if (linked.length) applyOps_('training', linked.map(function (r) { return { op: 'patch', id: r._id, data: pol.lessons === 'reassign' ? { passId: null, basis: null, linkFix: null } : { passId: null, basis: null, linkFix: null, unlinked: mark } }; }));
  PLANS_ = null;
  var moved;
  if (pol.lessons === 'reassign') {
    passSettle_(cid);
    const plan = planOf_(cid); moved = linked.map(function (r) { const a = plan.assign[r._id]; return { id: r._id, date: r.date, to: a ? a.passId : '', wait: a ? '' : (plan.miss[r._id] || 'none') }; });
  } else moved = linked.map(function (r) { return { id: r._id, date: r.date, unlinked: true }; });
  bumpCols_(linked.length ? ['passes', 'training'] : ['passes']);
  const slot = p.coach || ownerOf_(cl);
  notice_('수강권 삭제', { member: cl.name, clientId: cid, passId: p._id, slot: slot, coach: staffRow_(slot).alias, by: who.slot, read: true, reason: reason, pass: copy, lessons: moved, policy: pol.lessons,
    detail: Number(p.regular) + '회권' + (Number(p.service) ? '+서비스 ' + p.service + '회' : '') + ' · ' + (p.paid || '') + ' 결제 ' + Number(p.cost || 0) + '원 · 사유: ' + reason + (linked.length ? ' · 연결 수업 ' + linked.length + '건 ' + (pol.lessons === 'reassign' ? '다시 배정' : '미연결') : '') });
  return { ok: true, deleted: p._id, policy: pol.lessons, lessons: moved };
}
/* [12-20 진우님] 수강권 이용기간(시작일·만료일) 수정 — 대표만, 사유 필수, 변경 이력(log act 'period')
   - 지정일 수강권: 시작일·만료일을 바꿔요. 신규 결제는 차감 시작일(from)도 시작일과 같이, 이관 수강권은 이관 기준일이 새 기간 안이어야 해요.
   - 소진 후 자동 시작 수강권: 시작 전이면 수정할 수 없어요(NOT_STARTED). 시작 뒤 만료일만 바꾸면 연장 일수(ext)로, 시작일까지 바꾸면 지정일 수강권으로 바꿔요.
   - 홀딩 기간은 새 이용기간 안이어야 해요(HOLD_RANGE). 홀딩으로 늘어난 일수는 지금 만료일에 이미 들어 있어요.
   - 새 기간 밖으로 나가는 이 수강권의 차감 수업은 연결을 풀고 처음 순서대로 다시 배정해요(다른 수강권·없으면 차감 대기). 새로 기간 안에 들어온 차감 대기 수업은 이 수강권에서 차감해요.
     배정이 바뀌는 수업이 있으면 먼저 목록만 돌려주고(HAS_LESSONS), 대표가 건수를 확인해 다시 보내야(confirm = 건수) 바꿔요.
   - 급여 정산이 확정·지급·마감된 달의 수업 배정이 바뀌면 막아요(PAY_LOCKED, 소급 반영 없음). */
function payLockedMonths_(months) {
  return Object.keys(months).filter(function (ym) {
    if (typeof payClosed_ === 'function' && payClosed_(ym)) return true;
    return typeof payRows_ === 'function' && payRows_().some(function (x) { return x.kind === 'rec' && x.ym === ym && x.state && x.state !== 'draft'; });
  }).sort();
}
function passPeriod_(req, who, cl, p, U) {
  const today = today_(), reason = String(req.reason || '').trim().slice(0, 200);
  if (reason.length < 2) throw new Error('NEED_REASON');
  const pd = passPeriodData_(p, U, req.start, req.end, today);
  if (!pd) throw new Error('NO_CHANGE');
  const sim = passSim_(cl._id, p, pd.data, pd.range);
  if (sim.locked.length) return { ok: false, error: 'PAY_LOCKED', months: sim.locked, lessons: sim.lessons };
  if (sim.lessons.length && Number(req.confirm) !== sim.lessons.length) return { ok: false, error: 'HAS_LESSONS', lessons: sim.lessons };
  pd.data.log = (p.log || []).concat([passLog_(who, 'period', { start: [pd.oldS, pd.start], end: [pd.oldE, pd.end], reason: reason, lessons: sim.lessons.length })]);
  passSimApply_(cl._id, p, pd.data, sim);
  return { ok: true, start: pd.start, end: pd.end, lessons: sim.lessons };
}
/* 이용기간 바꿀 때 수강권에 넣을 값 (바뀐 게 없으면 null). passPeriod_·passEdit_ 공용 */
function passPeriodData_(p, U, reqStart, reqEnd, today) {
  const isAfter = passMode_(p) === 'after';
  const oldS = isAfter ? String(U.aStart || '') : String(p.start || ''), oldE = isAfter ? String(U.aEnd || '') : String(p.end || '');
  const start = String(reqStart || oldS), end = String(reqEnd || oldE);
  if (start === oldS && end === oldE) return null;
  if (p.stop) throw new Error('STOPPED');
  if (isAfter && !U.aStart) throw new Error('NOT_STARTED');
  if (!isDate_(start) || !isDate_(end) || start > end || start > addDay_(today, 366) || end > addDay_(today, 3660)) throw new Error('BAD_PASS_DATE');
  const hold = p.hold && p.hold[1] >= today ? p.hold : null;   // 지금·앞으로의 홀딩
  if (hold && (hold[0] < start || hold[1] > end)) throw new Error('HOLD_RANGE');
  const data = {};
  if (isAfter && start === oldS) data.ext = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1 - Math.max(1, Number(p.days) || 1);   // 자동 시작 그대로, 만료일만
  else {
    if (isAfter) { data.startMode = 'date'; data.ext = null; data.converted = { from: 'after', at: new Date().toISOString(), days: Number(p.days) || 0, ext: Number(p.ext) || 0, aStart: U.aStart }; }
    data.start = start; data.end = end;
    if (p.type === 'migrate') { if (!(p.from >= start && p.from <= end)) throw new Error('BAD_FROM'); }
    else data.from = start;
  }
  const dateMode = data.startMode === 'date' || (!isAfter);
  return { data: data, oldS: oldS, oldE: oldE, start: start, end: end, range: { from: dateMode && p.type === 'migrate' ? String(p.from || start) : start, end: end } };
}
/* 저장 전에 배정이 어떻게 바뀌는지 미리 계산 (이용기간·횟수·결제일 공통).
   range {from,end} = 이용기간이 바뀌어서 새 기간 밖으로 나간 이 수강권의 수업 연결을 풀어 봐야 할 때.
   돌려줌: lessons = 차감 수강권이 바뀌는 수업, locked = 그 수업 중 급여 확정·지급·마감 달, impact = 잔여·시작·만료·상태가 바뀌는 수강권 */
function passSim_(cid, p, data, range) {
  const today = today_();
  const np = Object.assign({}, p, data); Object.keys(data).forEach(function (k) { if (data[k] === null) delete np[k]; });
  const tr = trainingNow_().filter(function (r) { return r.clientId === cid; });
  const out = {};
  if (range) tr.forEach(function (r) { if (r.passId === p._id && !r.linkFix && (r.date < range.from || r.date > range.end)) out[r._id] = 1; });
  const sim = tr.map(function (r) { return out[r._id] ? Object.assign({}, r, { passId: null, basis: null }) : r; });
  const mine = passesNow_().filter(function (x) { return x.clientId === cid; });
  const P2 = mine.map(function (x) { return x._id === p._id ? np : x; });
  const plan0 = planOf_(cid), plan1 = passPlan_(P2, sim, today);
  const ch = [];
  tr.forEach(function (r) {
    if (!lessonDebit_(r) || r.unlinked || linkOnly_(r)) return;
    const a0 = r.passId || (plan0.assign[r._id] && plan0.assign[r._id].passId) || '', a1 = (plan1.assign[r._id] && plan1.assign[r._id].passId) || '';
    if (a0 !== a1) ch.push({ id: r._id, date: r.date, kind: r.kind || '', status: r.status || '진행', from: a0, to: a1, wait: a1 ? '' : (plan1.miss[r._id] || 'none') });
  });
  ch.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  const months = {}; ch.forEach(function (x) { months[String(x.date).slice(0, 7)] = 1; });
  const pick = function (b) { return b ? { left: b.left, leftRegular: b.leftRegular, leftService: b.leftService, used: b.used, aStart: b.aStart || '', aEnd: b.aEnd || '', state: b.state } : null; };
  const impact = [];
  P2.slice().sort(passOrder_).forEach(function (x) {
    const b0 = pick(plan0.by[x._id]), b1 = pick(plan1.by[x._id]);
    if (x._id === p._id || JSON.stringify(b0) !== JSON.stringify(b1)) impact.push({ id: x._id, name: pPassName_(x._id === p._id ? p : x), self: x._id === p._id, before: b0, after: b1 });
  });
  return { lessons: ch, locked: payLockedMonths_(months), out: out, impact: impact };
}
function passSimApply_(cid, p, data, sim) {
  applyOps_('passes', [{ op: 'patch', id: p._id, data: data }]);
  PLANS_ = null;
  const outIds = Object.keys(sim.out || {});
  if (outIds.length) { applyOps_('training', outIds.map(function (id) { return { op: 'patch', id: id, data: { passId: null, basis: null } }; })); PLANS_ = null; }
  const moved = passSettle_(cid);
  bumpCols_(moved || outIds.length ? ['passes', 'training'] : ['passes']);
}
/* [12-20 진우님] 수강권 수정 — 결제(결제일·금액·수단·정산 예외/단가) · 이용기간 · 횟수(유료/서비스)를 한 화면에서. 대표만, 사유 2자+.
   - 결제금액 수정과 이용기간 수정을 나눠 둔 건 화면 흐름 때문이었고, 권한(대표만)·사유·이력 규칙은 같아서 하나로 합쳤어요.
   - 이력은 예전처럼 바뀐 부분마다 따로 남겨요(act 'pay'·'period'·'count', 같은 시각·처리자·사유, via 'edit').
     급여 정산(payroll.js)이 act 'pay' 의 금액 전후를 읽어서 그대로 둬요.
   - 횟수: 이미 차감된 횟수(이관 전 사용 포함)보다 적게 줄일 수 없어요(BELOW_USED). 중단·환불된 수강권은 못 바꿔요(STOPPED).
     이미 저장된 수업의 급여 회당 기준(basis)은 그대로 두고, 앞으로 차감되는 수업부터 새 횟수로 계산해요(미확정 달은 급여 정산에서 다시 계산 가능).
   - 차감 수강권이 바뀌는 수업이 급여 확정·지급·마감 달에 있으면 막아요(PAY_LOCKED, 소급 없음).
   - 차감이 바뀌는 수업이 있거나, 이미 사용한 수강권의 횟수를 바꾸면 먼저 영향(수업 목록·잔여·시작·만료)을 돌려주고(NEED_CONFIRM, key),
     대표가 확인해 같은 key 로 다시 보내야 저장해요. */
function passEdit_(req, who, cl, p, U) {
  const cid = cl._id, today = today_(), reason = String(req.reason || '').trim().slice(0, 200);
  if (reason.length < 2) throw new Error('NEED_REASON');
  const data = {}, wait = p.payState === 'wait';
  var payLog = null, perLog = null, cntLog = null;
  // 1) 결제
  if (req.cost !== undefined || req.paid !== undefined || req.payments !== undefined) {
    const cost = req.cost === undefined ? Number(p.cost) || 0 : intIn_(req.cost, 0, 1e9);
    if (wait) {   // 미결제는 예정 금액만 (결제일·수단은 '결제 완료'에서)
      if (cost !== Number(p.cost)) { data.cost = cost; payLog = { cost: [p.cost, cost], state: ['wait', 'wait'] }; }
    } else {
      const paid = String(req.paid || p.paid);
      if (!isDate_(paid) || paid > today) throw new Error('BAD_PAY_DATE');
      const ps = payments_(req.payments !== undefined ? req.payments : (p.payments || []), cost, p.type === 'new' && cost > 0), mt = methodText_(ps);
      if (cost !== Number(p.cost) || paid !== String(p.paid || '') || JSON.stringify(ps) !== JSON.stringify(p.payments || [])) {
        Object.assign(data, { cost: cost, payments: ps, method: mt, paid: paid });
        payLog = { cost: [p.cost, cost], method: [p.method || '', mt], paid: [p.paid, paid] };
      }
    }
  }
  const ext = passPayExtra_(req, p, who, reason);
  if (Object.keys(ext.data).length) { Object.assign(data, ext.data); payLog = Object.assign(payLog || { cost: [p.cost, data.cost != null ? data.cost : p.cost] }, wait ? { state: ['wait', 'wait'] } : {}, ext.log); }
  // 2) 이용기간
  const pd = (req.start !== undefined || req.end !== undefined) ? passPeriodData_(p, U, req.start, req.end, today) : null;
  if (pd) { Object.assign(data, pd.data); perLog = { start: [pd.oldS, pd.start], end: [pd.oldE, pd.end] }; }
  // 3) 횟수 (유료/서비스)
  if (req.regular !== undefined || req.service !== undefined) {
    const r = req.regular === undefined ? Number(p.regular) : intIn_(req.regular, 1, 1000), sv = req.service === undefined ? Number(p.service) || 0 : intIn_(req.service, 0, 1000);
    if (r !== Number(p.regular) || sv !== (Number(p.service) || 0)) {
      if (p.stop) throw new Error('STOPPED');
      const usedR = Number(U.regular) || 0, usedS = Number(U.service) || 0;
      if (r < usedR || sv < usedS) return { ok: false, error: 'BELOW_USED', used: { regular: usedR, service: usedS } };
      data.regular = r; data.service = sv;
      cntLog = { regular: [Number(p.regular), r], service: [Number(p.service) || 0, sv] };
    }
  }
  // 4) [12-23 진우님] 이관 수강권: 이관 때 적은 '기준일 수업 차감 전 남은 횟수'를 고쳐요 = 이관 전 사용(used0)만 바뀌어요.
  //    총 횟수·결제금액·회당 기준(결제금액 ÷ 유료 횟수)·지난 수업 차감은 그대로라 급여에 영향이 없어요.
  var migLog = null;
  if (p.type === 'migrate' && (req.migLeftRegular !== undefined || req.migLeftService !== undefined)) {
    const r = data.regular != null ? data.regular : Number(p.regular), sv = data.service != null ? data.service : Number(p.service) || 0, u0 = p.used0 || {};
    const o0 = { regular: Number(u0.regular) || 0, service: Number(u0.service) || 0 };
    const lr = req.migLeftRegular === undefined ? r - o0.regular : intIn_(req.migLeftRegular, 0, r), ls = req.migLeftService === undefined ? sv - o0.service : intIn_(req.migLeftService, 0, sv);
    const nu = { regular: r - lr, service: sv - ls };
    const ro = trainingNow_().filter(function (x) { return x.passId === p._id && linkOnly_(x) && lessonDebit_(x); }), roS = ro.filter(function (x) { return x.kind === '서비스'; }).length;
    if (nu.regular < ro.length - roS || nu.service < roS) return { ok: false, error: 'BELOW_USED', used: { regular: ro.length - roS, service: roS } };
    if (nu.regular < 0 || nu.service < 0) throw new Error('BAD_PASS_VALUE');
    if (nu.regular !== o0.regular || nu.service !== o0.service) {
      if (p.stop) throw new Error('STOPPED');
      data.used0 = nu;
      migLog = { used0: [o0, nu], left0: [(Number(p.regular) - o0.regular) + (Number(p.service || 0) - o0.service), lr + ls] };
    }
  }
  if (!Object.keys(data).length) throw new Error('NO_CHANGE');
  const sim = passSim_(cid, p, data, pd ? pd.range : null);
  if (sim.locked.length) return { ok: false, error: 'PAY_LOCKED', months: sim.locked, lessons: sim.lessons, impact: sim.impact };
  const self = sim.impact.filter(function (x) { return x.self; })[0] || {};
  if (cntLog) cntLog.left = [U.left == null ? null : U.left, self.after ? self.after.left : null];
  if (migLog) migLog.left = [U.left == null ? null : U.left, self.after ? self.after.left : null];
  const warnCount = (!!cntLog && (Number(U.used) || 0) > 0) || !!migLog;   // 이관 전 사용을 고치면 늘 바뀐 잔여를 먼저 보여 줘요
  const others = sim.impact.filter(function (x) { return !x.self; });
  if (sim.lessons.length || warnCount || others.length) {
    const key = hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([sim.lessons.map(function (l) { return l.id + '>' + l.to; }), sim.impact.map(function (x) { return [x.id, x.after]; }), cntLog, migLog]), Utilities.Charset.UTF_8)).slice(0, 16);
    if (String(req.confirm || '') !== key) return { ok: false, error: 'NEED_CONFIRM', key: key, lessons: sim.lessons, impact: sim.impact, used: { regular: Number(U.regular) || 0, service: Number(U.service) || 0 } };
  }
  const at = new Date().toISOString(), base = { reason: reason, via: 'edit', grp: 'E' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36) }, logs = [];   // grp = 한 번의 수정 묶음 ID (화면에서 한 칸으로 묶어 보여 줘요)   // 바뀐 부분마다 따로, 같은 시각
  if (payLog) logs.push(Object.assign(passLog_(who, 'pay', Object.assign({}, payLog, base)), { at: at }));
  if (perLog) logs.push(Object.assign(passLog_(who, 'period', Object.assign({}, perLog, base, { lessons: sim.lessons.length })), { at: at }));
  if (cntLog) logs.push(Object.assign(passLog_(who, 'count', Object.assign({}, cntLog, base, { lessons: sim.lessons.length })), { at: at }));
  if (migLog) logs.push(Object.assign(passLog_(who, 'mig', Object.assign({}, migLog, base, { lessons: sim.lessons.length })), { at: at }));
  data.log = (p.log || []).concat(logs);
  passSimApply_(cid, p, data, sim);
  return { ok: true, lessons: sim.lessons, impact: sim.impact, parts: logs.map(function (l) { return l.act; }) };
}
/* 매출현황 (대표만): 신규 결제는 결제일, 환불은 실제 환불일 기준. 이관 수강권 결제는 매출에서 빼요(환불은 실제로 나간 돈이라 넣어요) */
function salesMonth_(req) {
  const key = String(req.month || today_().slice(0, 7)); if (!/^\d{4}-\d{2}$/.test(key)) throw new Error('BAD_REQ');
  const names = {}; crow_('clients').forEach(function (c) { names[c._id] = c.name; });
  const pays = [], refunds = [], by = {}; PASS_METHODS_.forEach(function (m) { by[m] = { paid: 0, refund: 0 }; });
  crow_('passes').forEach(function (p) {
    const coach = staffRow_(p.coach || 'admin').alias;
    if (p.type !== 'migrate' && p.payState !== 'wait' && String(p.paid || '').slice(0, 7) === key && Number(p.cost) > 0) {   // [12-20] 미결제(결제대기)는 매출에서 빼요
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
  crow_('leads').forEach(function (l) {   // [12-23] 상담 회원 체험 수업 결제 (취소 표시한 건 빼요, 삭제·전환된 상담 회원도 결제는 그대로 매출)
    (Array.isArray(l.pays) ? l.pays : []).forEach(function (x) {
      if (x.canceled || String(x.date || '').slice(0, 7) !== key || !(Number(x.amount) > 0)) return;
      (by[x.method] = by[x.method] || { paid: 0, refund: 0 }).paid += Number(x.amount);
      pays.push({ id: l._id + ':' + x.id, date: x.date, member: l.name || '', coach: staffRow_(l.owner || 'admin').alias, amount: Number(x.amount), methods: [{ method: x.method, amount: Number(x.amount) }], trial: true, note: x.note || '' });
    });
  });
  const gross = pays.reduce(function (a, x) { return a + x.amount; }, 0), returned = refunds.reduce(function (a, x) { return a + x.amount; }, 0);
  const pending = crow_('passes').filter(function (p) { return p.stop && p.stop.status === '대기'; }).map(function (p) { return { id: p._id, clientId: p.clientId, member: names[p.clientId] || '', date: p.stop.date, amount: p.stop.amount, reason: p.stop.reason, cost: p.cost, paid: p.paid, coach: staffRow_(p.stop.coach || p.coach || 'admin').alias }; });
  const unpaid = crow_('passes').filter(function (p) { return p.payState === 'wait'; }).map(function (p) { return { id: p._id, clientId: p.clientId, member: names[p.clientId] || '', reg: p.reg || '', amount: Number(p.cost) || 0, migrate: p.type === 'migrate', regular: p.regular, service: p.service, coach: staffRow_(p.coach || 'admin').alias }; }).sort(function (a, b) { return String(a.reg).localeCompare(String(b.reg)); });   // [12-20] 미결제 목록 (매출 제외, 달과 상관없이 전부)
  return { ok: true, month: key, unpaid: unpaid, gross: gross, returned: returned, net: gross - returned, byMethod: by, payments: pays.sort(function (a, b) { return b.date.localeCompare(a.date); }), refunds: refunds.sort(function (a, b) { return b.date.localeCompare(a.date); }), pending: pending };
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
var LIX_ = null;   // (예전 이름, 지금은 PLANS_ 를 써요)
function lessonDetail_(r) {   // 회원에게 보여 주고, 확인할 때 그대로 남기는 내용
  const pl = planOf_(r.clientId), debit = lessonDebit_(r);
  const leftAfter = pl.after[r._id] == null ? null : pl.after[r._id];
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
  const acks = lessonAcks_(), out = {}, owners = {};
  crow_('clients').forEach(function (c) { owners[c._id] = ownerOf_(c); });
  crow_('lessonpub').forEach(function (p) {
    const r = tr[p._id]; if (!r || !visible(r.clientId)) return;
    const d = lessonDetail_(r);
    out[p._id] = Object.assign({ clientId: r.clientId, date: r.date, kind: d.kind, debit: d.debit, coach: d.coach }, lessonStatus_(d, p, acks[p._id] || []));
    // [12-21 진우님 검토] 대체 수업: 알림·문의는 회원 담당 강사(강사 권한 = 담당 회원만)에게 가고, 실제 진행 강사를 같이 보여 줘요
    const own = owners[r.clientId] || '', tch = String(r.teacher || r.payTo || r.coach || '');
    if (tch && own && tch !== own) { out[p._id].sub = true; out[p._id].teach = staffRow_(tch).alias; }
    if (Array.isArray(r.editLog) && r.editLog.length) out[p._id].edits = r.editLog.slice(-10).map(function (e) { return { at: e.at, by: e.byName || e.by, ch: (e.ch || []).map(function (c) { return { label: c.label, b: String(c.b).slice(0, 80), a: String(c.a).slice(0, 80) }; }), why: e.why || '' }; });
  });
  return out;
}
function lessonPublish_(req, who) {   // act: 'publish' (발행·다시 알림) | 'unpublish' | 'answer' (문의 답변) | 'draft' · 'undraft' (임시저장) | 'complete' (수업 완료 및 전송) | 'seen' (회원 확인 알림 읽음)
  if (req.act === 'answer') return lessonAnswer_(req, who);
  if (req.act === 'seen') {   // [12-21] 담당 강사가 '회원 수업 확인' 알림을 읽음 — 강사(자리)마다 시각 하나만 남겨요 (PC·모바일 같은 값)
    const at = new Date().toISOString(); writeStaff_(who.slot, { lsSeen: at }); return { ok: true, lsSeen: at };
  }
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
  /* [12-21 진우님] 미확인 수업의 반복 알림은 자동으로 보내지 않아요. 강사가 직접 '다시 알림'을 누른 경우만 회원 알림함에 한 번 더 (같은 수업은 하루 1번까지) */
  var sent = 0;
  if (req.act !== 'unpublish' && typeof inboxAdd_ === 'function') ids.forEach(function (id) {
    if (!pubs[id]) return;   // 처음 발행은 알림 기능이 '수업일지 도착'으로 보내요
    if (inboxAdd_(tr[id].clientId, 'lesson', 'lesson~' + id + '~re~' + today_(), '📒 수업 내용을 확인해 주세요', nDate_(tr[id].date) + ' 수업일지를 확인해 주세요.', { v: 'lesson', id: id })) sent++;
  });
  return { ok: true, n: ops.length, sent: sent };
}
/* ── [12-22 진우님] 회원 메모(msgs): 확인 · 답장 ── PC·모바일이 같은 요청(tmemo)을 써요. 수업 문의(lessonacks)와는 따로예요.
   처리 끝 = read(true): '확인'이나 '답장' 중 하나를 하면 미확인에서 빠져요. 회원이 메모를 고치면 read 가 풀려 다시 미확인이 돼요.
   log [{ at, by, byName, act, memo?, text?, before? }] = 누가 언제 무엇(확인·답장·답장 수정·답장 삭제·회원 수정)을 했는지. 지우지 않고 쌓아요(최근 50개).
   at·was = 화면이 보고 있던 메모·답장 시각. 그 사이 회원이 메모를 고쳤거나 다른 기기에서 답장했으면 CHANGED (못 본 내용을 확인 처리하지 않게).
   수강권·차감·정산과는 관계없는 기록이에요. */
const MEMO_ACTS_ = ['confirm', 'reply', 'replyDel'];
function memoLog_(m, e) { return (Array.isArray(m && m.log) ? m.log : []).concat([e]).slice(-50); }
function memoOp_(req, who) {
  const act = String(req.act || ''); if (MEMO_ACTS_.indexOf(act) < 0) throw new Error('BAD_OP');
  const items = act === 'confirm' && Array.isArray(req.items) ? req.items.slice(0, 100) : [{ id: req.id, at: req.at, was: req.was }], many = items.length > 1;
  if (!items.length) throw new Error('BAD_REQ');
  const text = String(req.text || '').replace(/\r/g, '').trim();
  if (act === 'reply' && !text) throw new Error('BAD_REQ');
  if (text.length > 500) throw new Error('TOO_LONG');
  const byId = {}, owner = {}, now = new Date().toISOString(), ops = [];
  crow_('msgs').forEach(function (m) { byId[m._id] = m; });
  crow_('clients').forEach(function (c) { owner[c._id] = ownerOf_(c); });
  var skipped = 0;
  items.forEach(function (x) {
    const id = String((x && x.id) || ''), m = byId[id];
    if (!m || !(m.clientId in owner)) { if (many) { skipped++; return; } throw new Error('NOT_FOUND'); }
    if (who.role !== 'admin' && owner[m.clientId] !== who.slot) throw new Error('FORBIDDEN');
    const e = { at: now, by: who.slot, byName: staffRow_(who.slot).alias };
    if (act === 'confirm' ? !!m.read : act === 'reply' ? !!m.read && String(m.reply || '') === text : !m.reply) return;   // 이미 된 일 (두 번 누름·다른 기기에서 먼저) → 기록을 또 남기지 않아요
    if (String(x.at || '') !== String(m.at || '') || (act !== 'confirm' && String(x.was || '') !== String(m.replyAt || ''))) { if (many) { skipped++; return; } throw new Error('CHANGED'); }
    if (act === 'confirm') { e.act = '확인'; e.memo = String(m.text || ''); ops.push({ op: 'patch', id: id, data: { read: true, log: memoLog_(m, e) } }); }
    else if (act === 'reply') {
      e.act = m.reply ? '답장 수정' : '답장'; e.memo = String(m.text || ''); e.text = text; if (m.reply) e.before = String(m.reply);
      ops.push({ op: 'patch', id: id, data: { reply: text, replyAt: now, read: true, log: memoLog_(m, e) } });
    } else { e.act = '답장 삭제'; e.before = String(m.reply); ops.push({ op: 'patch', id: id, data: { reply: null, replyAt: null, log: memoLog_(m, e) } }); }
  });
  if (ops.length) { applyOps_('msgs', ops); bumpCols_(['msgs']); }
  return { ok: true, n: ops.length, skipped: skipped, at: now };
}
/* 회원이 메모를 고치거나 지울 때 (Code.gs daily · MemberApp.gs cond): 처리 이력을 이어서 남겨요. d = 새로 저장할 메모 문서 */
function memoMemberEdit_(prev, d) {
  if (!prev || !(prev.read || prev.reply || (prev.log && prev.log.length))) return d;   // 아직 아무도 처리하지 않은 메모는 예전 그대로
  if (String(prev.text || '') === String(d.text || '')) { if (prev.log) d.log = prev.log; return d; }
  d.log = memoLog_(prev, { at: d.at, by: 'member', byName: '회원', act: d.text ? '회원 수정' : '회원 삭제', before: String(prev.text || '') });
  return d;
}
/* 예전 화면(저장된 옛 버전)이 batch 로 읽음·답장을 저장해도 처리자·시각이 남게 해요. 화면이 보낸 log 는 믿지 않아요 */
function memoStamp_(ops, who) {
  const mine = ops.filter(function (o) { return o && o.col === 'msgs' && o.op !== 'del' && o.data; }); if (!mine.length) return;
  const ex = docsById_('msgs', mine.map(function (o) { return o.id; }));
  mine.forEach(function (o) {
    const m = ex[o.id] || {}, d = o.data, now = new Date().toISOString(), e = { at: now, by: who.slot, byName: staffRow_(who.slot).alias };
    delete d.log; if (o.op === 'put' && m.log) d.log = m.log;
    const re = d.reply === undefined ? null : String(d.reply || '');
    if (re !== null && re !== String(m.reply || '')) { e.act = !re ? '답장 삭제' : m.reply ? '답장 수정' : '답장'; if (re) { e.text = re.slice(0, 500); e.memo = String(m.text || ''); } if (m.reply) e.before = String(m.reply); }
    else if (d.read === true && !m.read) { e.act = '확인'; e.memo = String(m.text || ''); }
    if (e.act) d.log = memoLog_(m, e);
  });
}
/* ── [12-22 진우님] 선수 시합 (comps 탭, 회원 기록) ───────────────────────────
   시합 하나 = 문서 하나 { clientId, name, start, end, event, rival, place, level, prep, noteId, status, result, rev, createdAt/createdBy, updatedAt/updatedBy, log[] }.
   · 저장은 tcomp 로만 (batch 로는 못 써요). 대표 = 전체, 강사 = 본인 담당 선수만 (lessonOwned_). 회원앱 응답에는 나가지 않아요
   · 상태는 예정·완료·취소만 저장. '결과 미기록'·'시합 진행 중'·D-day 는 화면이 날짜로 계산하고, 날짜가 지나도 서버가 상태를 바꾸지 않아요
   · 컨디션·통증은 복사하지 않고 연결(기록 날짜·부위)만 저장. 특이사항(notes)·예약·수강권·수업일지·정산 데이터는 읽지도 쓰지도 않아요 */
const COMP_LEVELS_ = ['일반 시합', '주요 시합'], COMP_STATUS_ = ['예정', '완료', '취소'], COMP_MAX_DAYS_ = 60;
const COMP_KEYS_ = [['name', '대회명', 80], ['start', '시작일', 10], ['end', '종료일', 10], ['event', '종목·부문', 80], ['rival', '상대', 80], ['place', '장소', 80], ['level', '중요도', 10], ['prep', '시합 전 관리 메모', 1000]];
const COMP_RESULT_ = [['outcome', '경기 결과', 200], ['memo', '경기 복기', 2000], ['plan', '이후 트레이닝 방향', 1000]];
function compText_(v, n) { const t = String(v == null ? '' : v).replace(/\r/g, '').trim(); if (t.length > n) throw new Error('TOO_LONG'); return t; }
function compClean_(rec) {
  rec = rec || {}; const o = {};
  COMP_KEYS_.forEach(function (k) { o[k[0]] = compText_(rec[k[0]], k[2]); });
  if (!o.name) throw new Error('NO_NAME');
  if (!o.end) o.end = o.start;   // 종료일을 비우면 하루 일정
  const real = function (d) { return isDate_(d) && addDay_(d, 0) === d; };   // 2월 31일 같은 없는 날짜 막기
  if (!real(o.start) || !real(o.end) || o.end < o.start || o.end > addDay_(o.start, COMP_MAX_DAYS_)) throw new Error('BAD_DATE');
  if (!o.level) o.level = COMP_LEVELS_[0];
  if (COMP_LEVELS_.indexOf(o.level) < 0) throw new Error('BAD_VALUE');
  return o;
}
function compResult_(r, start) {
  r = r || {}; const o = {};
  COMP_RESULT_.forEach(function (k) { o[k[0]] = compText_(r[k[0]], k[2]); });
  const day = function (d) { if (!isDate_(d) || d < start || d > today_()) throw new Error('BAD_LINK'); return String(d); };   // 연결 = 시합 시작일부터 오늘까지의 기록
  o.cond = r.cond ? day(r.cond) : '';
  if (r.pains != null && !Array.isArray(r.pains)) throw new Error('BAD_LINK');
  const seen = {}; o.pains = [];
  (r.pains || []).slice(0, 20).forEach(function (x) { const p = { r: String((x && x.r) || ''), d: day(x && x.d) }; if (PAIN_IDS.indexOf(p.r) < 0) throw new Error('BAD_LINK'); if (!seen[p.r + p.d]) { seen[p.r + p.d] = 1; o.pains.push(p); } });
  return o;
}
function compShow_(v) { return Array.isArray(v) ? v.map(function (x) { return x.d + ' ' + x.r; }).join(', ') : String(v == null ? '' : v); }
const COMP_LINKS_ = [['cond', '경기 후 컨디션 연결'], ['pains', '통증 연결']];
function compDiff_(a, b, keys) { const out = []; keys.forEach(function (k) { const x = compShow_(a && a[k[0]]), y = compShow_(b && b[k[0]]); if (x !== y) out.push([k[1], x, y]); }); return out; }
function compOp_(req, who) {
  const act = String(req.act || ''), id = String(req.id || ''), cid = String(req.clientId || '');
  if (['save', 'result', 'status'].indexOf(act) < 0) throw new Error('BAD_OP');
  if (!/^cp[A-Za-z0-9]{6,40}$/.test(id)) throw new Error('BAD_REQ');   // 화면이 만든 고유 ID → 두 번 눌러도 한 건
  const c = lessonOwned_(cid, who), prev = crow_('comps').filter(function (x) { return x._id === id; })[0] || null;
  if (prev && prev.clientId !== cid) throw new Error('FORBIDDEN');
  if (!prev && act !== 'save') throw new Error('NOT_FOUND');
  if (['웰니스러버', '일반'].indexOf(String(c.type || '')) >= 0) throw new Error('NOT_ATHLETE');
  if (!prev && Number(req.rev)) throw new Error('NOT_FOUND');
  if (prev && act === 'save' && !Number(req.rev)) return { ok: true, id: id, rev: prev.rev, dup: true };   // 같은 등록이 두 번 온 것 (재전송)
  if (prev && Number(req.rev) !== Number(prev.rev)) throw new Error('CHANGED');          // 다른 기기에서 먼저 바꿈 → 덮어쓰지 않아요
  const now = new Date().toISOString(), by = who.slot, byName = staffRow_(who.slot).alias, e = { at: now, by: by, byName: byName }, extra = {};
  const o = prev ? Object.assign({}, prev) : { clientId: cid, status: COMP_STATUS_[0], createdAt: now, createdBy: by, createdByName: byName, log: [] }; delete o._id;
  if (act === 'save') {
    const n = compClean_(req.rec); e.act = prev ? '수정' : '등록';
    if (prev) {
      e.changes = compDiff_(prev, n, COMP_KEYS_); if (!e.changes.length) return { ok: true, id: id, rev: prev.rev, same: true };
      if (o.result) {   // 날짜를 뒤로 옮기면 새 시작일보다 앞선 컨디션·통증 '연결'만 풀어요 (원래 기록·적어 둔 결과는 그대로, 이력에 남김)
        const k = Object.assign({}, o.result, { cond: o.result.cond && o.result.cond < n.start ? '' : o.result.cond, pains: (o.result.pains || []).filter(function (x) { return x.d >= n.start; }) });
        const d = compDiff_(o.result, k, COMP_LINKS_); if (d.length) { o.result = k; e.changes = e.changes.concat(d); extra.unlinked = true; }
      }
      if (o.status === '완료' && n.start > today_()) { o.status = '예정'; e.changes.push(['상태', '완료', '예정']); extra.reopened = true; }   // 아직 시작 전 날짜로 옮기면 다시 예정 (결과 내용은 남아요)
    }
    else if (/^[^\s]{1,120}$/.test(String(req.noteId || ''))) o.noteId = String(req.noteId);   // 예전 특이사항 기록에서 등록했을 때 (원문은 그대로)
    Object.assign(o, n);
  } else if (act === 'result') {
    if (o.status === '취소') throw new Error('CANCELED');
    if (o.start > today_()) throw new Error('NOT_STARTED');
    const n = compResult_(req.result, o.start); e.act = o.status === '완료' ? '결과 수정' : '완료';
    e.changes = compDiff_(o.result, n, COMP_RESULT_.concat(COMP_LINKS_));
    if (o.status === '완료' && !e.changes.length) return { ok: true, id: id, rev: prev.rev, same: true };
    o.result = n; o.status = '완료';
  } else {
    const to = String(req.status || ''); if (to !== '예정' && to !== '취소') throw new Error('BAD_VALUE');   // 완료는 결과 기록(result)으로만
    if (to === o.status) return { ok: true, id: id, rev: prev.rev, same: true };
    e.act = to === '취소' ? '취소' : '예정으로 되돌림'; e.changes = [['상태', o.status, to]]; const why = compText_(req.why, 200); if (why) e.why = why;
    o.status = to; if (to === '취소') o.cancelWhy = why; else delete o.cancelWhy;   // 결과·복기는 지우지 않아요
  }
  o.rev = (Number(prev && prev.rev) || 0) + 1; o.updatedAt = now; o.updatedBy = by; o.updatedByName = byName;
  o.log = (Array.isArray(o.log) ? o.log : []).concat([e]);
  if (JSON.stringify(o).length > MAX_JSON * 4) throw new Error('TOO_BIG');
  teamSave_('comps', id, o);
  return Object.assign({ ok: true, id: id, rev: o.rev }, extra);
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
const LESSON_KEEP_ = ['sleepH', 'sleepQ', 'diet', 'dietMemo', 'hours', 'sleep', 'food', 'unlinked', 'linkLog'];   // unlinked: 수강권 삭제로 연결이 풀린 표시 (일지를 고쳐도 유지)   // 예전 수면·식단 값 (수업일지에서 입력하지 않지만 지우지 않아요)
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
  const given = String(req.id || ''), base = cid + '_' + String((req.rec || {}).date || '');
  /* 임시저장 ID = 회원ID_날짜 (날짜를 바꾸면 예전 임시저장은 지워요). [12-23] 같은 날짜 수업일지가 이미 완료됐으면 회원ID_날짜_2 … (같은 날 두 번째 수업) */
  const doneIds = {}; crow_('training').forEach(function (r) { if (r.kind) doneIds[r._id] = 1; });
  const freeD = function () { if (!doneIds[base]) return base; for (var n = 2; n < 50; n++) if (!doneIds[base + '_' + n]) return base + '_' + n; return base; };
  const id = req.act === 'undraft' ? given : given && (given === base || given.indexOf(base + '_') === 0) && !doneIds[given] ? given : freeD();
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
/* [12-21 진우님] 회원 확인 알림은 처음 도입할 때만 최근 7일(운영 반영일 기준 고정 시각)부터 보여 주고, 그 뒤로는 마지막으로 읽은 시각부터 모두.
   답변하지 않은 수업 문의는 기간 제한 없이 남아요. */
var LS_INTRO_ = '2026-12-14T15:00:00.000Z';   // = 2026-12-15 00:00 KST
const LESSON_EDIT_KEYS_ = [['date', '수업 날짜'], ['kind', '수업 유형'], ['status', '진행 여부'], ['use', '차감'], ['salary', '급여 인정'], ['reason', '사유'], ['ex', '운동 내용'], ['sets', '세트'], ['rpe', '운동 강도'], ['mins', '수업 시간'], ['painNote', '통증 메모'], ['vas', '통증'], ['coachMemo', '강사 메모']];
function lessonEditDiff_(a, b) {
  const v = function (x) { return x == null ? '' : String(x); };
  return LESSON_EDIT_KEYS_.filter(function (k) { return v(a[k[0]]) !== v(b[k[0]]); }).map(function (k) { return { k: k[0], label: k[1], b: v(a[k[0]]).slice(0, 300), a: v(b[k[0]]).slice(0, 300) }; });
}
function lessonComplete_(req, who) {
  const rec0 = req.rec || {}, cid = String(req.clientId || rec0.clientId || ''), c = lessonOwned_(cid, who);
  const rec = lessonClean_(rec0, true), all = crow_('training'), now = new Date().toISOString();
  const given = String(req.id || ''), cur = given ? all.filter(function (r) { return r._id === given && r.clientId === cid; })[0] : null;
  if (given && !cur) throw new Error('NOT_FOUND');
  const reqId = String(req.reqId || '').slice(0, 40);
  const again = !cur && reqId ? all.filter(function (r) { return r.clientId === cid && r.date === rec.date && r.reqId === reqId; })[0] : null;   // 같은 요청을 다시 보낸 경우만 그대로 성공
  /* 새 수업이거나 날짜를 옮기면: 그 날짜에 자리가 있어야 해요 (예약 1건 이하 = 예전처럼 기록이 있으면 DUP_DATE, [12-23] 예약 2건 이상 = 예약 수만큼) */
  const room = (!cur && !again) || (cur && cur.date !== rec.date) ? lessonRoom_(cid, rec.date, cur ? cur._id : '', String(req.bk || '')) : null;
  if (room && !room.ok) throw new Error('DUP_DATE');
  const old = cur || again || null, id = old ? old._id : lessonNewId_(cid, rec.date);
  const coach = (old && old.coach) || ownerOf_(c) || who.slot;
  const doc = Object.assign({ clientId: cid, name: c.name }, rec, { coach: coach, gen: (old && old.gen) || staffRow_(coach).gen, by: 'coach', doneBy: who.slot, reqId: reqId || (old && old.reqId) || '', updatedAt: now, doneAt: (old && old.doneAt) || now });
  if (old) LESSON_KEEP_.forEach(function (k) { if (old[k] != null && old[k] !== '') doc[k] = old[k]; });
  const bkTo = room ? room.bk || '' : String((old && old.bk) || '');   // 이 일지의 예약 (같은 날 두 번째 수업 구분용, 예전 일지는 없음)
  if (bkTo || (old && old.bk)) doc.bk = bkTo;
  if (old) {   // [12-21 진우님] 수정 이력 보존: 바뀐 항목의 전후 값을 일지에 쌓아요 (지우지 않음, 최근 50개). 같은 내용 재전송은 남기지 않아요
    const ch = lessonEditDiff_(old, doc), hist = Array.isArray(old.editLog) ? old.editLog.slice() : [];
    if (ch.length) hist.push({ at: now, by: who.slot, byName: staffRow_(who.slot).alias, ch: ch, why: String(req.why || '').trim().slice(0, 200), qid: String(req.qid || '').slice(0, 40) });
    if (hist.length) doc.editLog = hist.slice(-50);
  }
  const mkey = function (r) { return [r.date, r.kind, r.status, r.use].join('|'); };
  if (old && old.passId && mkey(old) === mkey(doc)) { doc.passId = old.passId; if (old.basis) doc.basis = old.basis; }   // 차감에 관계없는 수정은 배정·정산 기준 그대로
  if (old && old.passId && old.linkFix && [old.date, old.kind, old.use].join('|') === [doc.date, doc.kind, doc.use].join('|')) { doc.passId = old.passId; doc.linkFix = old.linkFix; if (old.basis) doc.basis = Object.assign({}, old.basis, { status: doc.status, salary: doc.salary }); }   // [12-24] 대표가 직접 연결한 수업은 날짜·유형·차감을 바꾸지 않는 한 그대로
  crow_('passes');
  /* [12-20 진우님] 지난 날짜로 소급 작성하거나 날짜·유형·차감 여부를 고치면, 그 날짜 이후 차감 수업의 수강권 배정을 처음 순서대로 다시 계산해요.
     (앞 수강권이 넘치지 않고, 넘친 수업은 다음·자동 시작 수강권으로 넘어가 시작·만료일도 따라와요)
     배정이 바뀌는 수업이 급여 정산 확정·지급·마감된 달에 있으면 저장을 막아요(LESSON_PAY_LOCKED, 소급 없음). 배정이 그대로인 수업의 정산 기준(basis)은 건드리지 않아요. */
  const others = trainingNow_().filter(function (r) { return r.clientId === cid && r._id !== id; });
  const touched = old ? mkey(old) !== mkey(doc) && (lessonDebit_(old) || lessonDebit_(doc)) : lessonDebit_(doc);
  const reFrom = touched ? (old && old.date < doc.date ? old.date : doc.date) : '';
  const redo = reFrom ? others.filter(function (r) { return r.passId && !r.linkFix && r.date >= reFrom && lessonDebit_(r) && !r.unlinked; }) : [];
  const needSelf = lessonDebit_(doc) && !doc.passId && !doc.unlinked, moves = [];
  if (needSelf || redo.length) {
    const redoIds = {}; redo.forEach(function (r) { redoIds[r._id] = 1; });
    const sim = others.map(function (r) { return redoIds[r._id] ? Object.assign({}, r, { passId: null, basis: null }) : r; }).concat([Object.assign({}, doc, { _id: id })]);
    const PS = passesNow_().filter(function (p) { return p.clientId === cid; }), byP = {}; PS.forEach(function (p) { byP[p._id] = p; });
    const pl = passPlan_(PS, sim, today_());
    if (needSelf) {   // 홀딩 중인 날에는 다음 수강권으로 넘어가지 않고 저장을 막아요
      if (!pl.assign[id] && pl.miss[id] === 'hold') throw new Error('ON_HOLD_LESSON');
      const as0 = pl.assign[id], pp = as0 && byP[as0.passId];
      if (pp) { doc.passId = pp._id; doc.basis = passBasis_(pp, as0.from, doc); }   // 저장할 때 한 번에 (따로 고쳐 쓰지 않게)
    }
    redo.forEach(function (r) {
      const a = pl.assign[r._id], to = a && byP[a.passId] ? a.passId : '';
      if (to !== r.passId) moves.push({ r: r, a: a, to: to });
    });
    const months = {}; moves.forEach(function (x) { months[String(x.r.date).slice(0, 7)] = 1; });
    if (payLockedMonths_(months).length) throw new Error('LESSON_PAY_LOCKED');
  }
  // [12-24] 저장할 때 활성 수강권 검증: 연결되지 않으면 까닭을 일지에 남기고(같은 까닭은 한 번만) 화면에도 알려요. 저장은 막지 않아요
  const PSw = passesNow_().filter(function (p) { return p.clientId === cid; }), me = Object.assign({}, doc, { _id: id });
  const linkWhy = doc.passId ? '' : lessonLinkWhy_(me, PSw, passPlan_(PSw, others.concat([me]), today_())), lastL = (doc.linkLog || []).slice(-1)[0];
  if (linkWhy && !(lastL && lastL.act === 'miss' && lastL.why === linkWhy)) doc.linkLog = linkLogAdd_(doc, { by: who.slot, act: 'miss', why: linkWhy });
  applyOps_('training', [{ op: 'put', id: id, data: doc }]);
  if (moves.length) { applyOps_('training', moves.map(function (x) { return { op: 'patch', id: x.r._id, data: x.to ? { passId: x.to, basis: passBasis_(passesNow_().filter(function (p) { return p._id === x.to; })[0], x.a.from, x.r) } : { passId: null, basis: null } }; })); PLANS_ = null; }
  if (typeof mirrorTraining_ === 'function') mirrorTraining_([{ op: 'put', id: id }]);   // 코치 화면 batch 저장과 같이 트레이닝 시트 보기용 칸도 맞춰요
  const pub = crow_('lessonpub').filter(function (p) { return p._id === id; })[0];
  const major = function (r) { return [r.date, r.kind, r.status, r.use, r.coach].join('|'); };
  if (!pub) applyOps_('lessonpub', [{ op: 'put', id: id, data: { clientId: cid, at: now, by: who.slot, reqAt: now, log: [{ at: now, by: who.slot, act: '수업 완료 · 자동 발행' }] } }]);
  else if (old && major(old) !== major(doc)) applyOps_('lessonpub', [{ op: 'patch', id: id, data: { reqAt: now, log: (pub.log || []).concat([{ at: now, by: who.slot, act: '주요 정보 수정 · 재확인 요청' }]).slice(-30) } }]);
  const dids = [id, given, req.draftId ? '' : cid + '_' + rec.date, String(req.draftId || '')].filter(Boolean), drafts = crow_('lessondrafts').filter(function (d) { return dids.indexOf(d._id) >= 0; });
  if (drafts.length) applyOps_('lessondrafts', drafts.map(function (d) { return { op: 'del', id: d._id }; }));
  PLANS_ = null; passSettle_(cid);   // 이 수업(과 차감 대기였던 수업)에 수강권 배정·정산 기준 저장
  const pl2 = planOf_(cid), as = pl2.assign[id];
  bumpCols_(['training', 'lessonpub', 'lessondrafts']);
  return { ok: true, id: id, published: true, edited: !!old, moved: moves.map(function (x) { return { id: x.r._id, date: x.r.date, from: x.r.passId, to: x.to }; }), debit: lessonDebit_(doc) ? (as ? { passId: as.passId, from: as.from, leftAfter: pl2.after[id] } : { passId: '', miss: pl2.miss[id] || 'none' }) : null, linkWhy: as ? '' : linkWhy };
}
/* 회원앱 수강권 조회 (본인 것만). 결제금액·결제수단·환불금액·급여는 보내지 않아요. left = 지금 실제 잔여, usage[].leftAfter = 그 수업 직후 잔여 */
function memberPasses_(c, today) {
  const mine = passesNow_().filter(function (p) { return p.clientId === c._id; }).sort(passOrder_).reverse();
  const logs = trainingNow_().filter(function (r) { return r.clientId === c._id; }), pl = planOf_(c._id);
  const kindOf = function (r) { return r.status === '당일 취소·노쇼' ? '당일 취소 (노쇼)' : r.kind === '서비스' ? '서비스 수업' : r.kind === '정규 PT' ? '정규 수업' : String(r.kind || ''); };
  const list = mine.map(function (p) {
    const u = pl.by[p._id], ids = {}; u.ids.forEach(function (x) { ids[x] = true; });
    const usage = logs.filter(function (r) { return ids[r._id]; }).sort(lessonOrder_).map(function (r) { const a = pl.assign[r._id]; return { date: r.date, lessonId: r._id, kind: kindOf(r), debit: true, from: a.from === 'service' ? '서비스' : '유료', leftAfter: pl.after[r._id] }; }).reverse();
    const holds = (p.holds || []).concat(p.hold ? [p.hold] : []).filter(function (h, i, a) { return h && a.findIndex(function (x) { return x && x[0] === h[0]; }) === i; }).map(function (h) { return { from: h[0], to: h[1], state: h[0] > today ? '예정' : h[1] < today ? '종료' : '홀딩 중', reason: h === p.hold ? String(p.holdReason || '') : '' }; });
    return { id: p._id, name: 'PT ' + p.regular + '회', state: u.state, startMode: passMode_(p) === 'after' ? 'auto' : 'date', days: passMode_(p) === 'after' ? Number(p.days) || null : null, next: pl.next.regular === p._id,
      payDate: p.paid || '', start: u.aStart || '', end: u.aEnd || '', total: Number(p.regular), service: Number(p.service), used: u.regular, usedService: u.service, left: u.leftRegular, leftService: u.leftService, holds: holds, usage: usage,
      endedAt: p.stop ? p.stop.date : p.closedBy === 'next' ? p.end : '', endReason: p.stop ? (u.state === '환불' ? '환불' : '수강 중단') : p.closedBy === 'next' ? '새 수강권으로 변경' : u.state === '소진' ? '모두 사용' : u.state === '만료' ? '기간 만료' : '' };
  });
  const live = list.filter(function (x) { return x.state === '이용 중' || x.state === '홀딩 중'; }).sort(function (a, b) { return a.end.localeCompare(b.end); });
  const upcoming = list.filter(function (x) { return x.state === '예정'; });
  return { ok: true, current: live.length ? live[0].id : upcoming.length ? upcoming[upcoming.length - 1].id : list.length ? list[0].id : null, passes: list, alert: pl.alert ? { kind: pl.alert.kind, passId: pl.alert.passId, days: pl.alert.days, left: pl.alert.left } : null, today: today };
}
/* 회원앱 요청 (Code.gs capi 에서 로그인 확인 뒤 들어와요) */
function teamMemberOp_(c, req, today) {
  if (req.op === 'tpasses') return Object.assign(memberPasses_(c, today), { nextLesson: schedNext_(c._id) });
  if (req.op === 'tnext') return Object.assign({ ok: true }, schedMember_(c._id));   // 홈 '다음 수업' + 앞으로의 예약 + 변경·취소 알림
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

/* ───────── 스케줄 (v37 기준 + 12-17 운영 정책) ─────────
   bookings : 일정 1건 = 1행 { type, clientId, leadId, title, coach(슬롯), gen, date, time 'HH:MM', len(분), note, series(반복 묶음 ID), by, at, log[], del, state, lessonId, adjust }
     type = 정규 · 서비스 · 체험 · 개인일정 (센터회의는 agenda). 예전 행(type 없음)은 정규로 읽어요.
     체험 = 정식 회원(clientId) 또는 상담 회원(leadId). 개인일정 = 회원 없음, 다른 강사에게는 시간만 보여요.
     당일 취소·노쇼 = state '노쇼' + 수업일지(status '당일 취소·노쇼', 차감·급여 개별 선택)를 함께 저장 → 차감·급여는 수업일지 기준 그대로.
     사전 취소·삭제 = del { at, by, kind:'cancel'|'del', why } 로 남겨서 이력·회원 알림이 보존돼요.
     개인일정만 [12-24]: allDay(종일 → time '00:00'·len 1440) · span(여러 날 기간 묶음 ID, 날짜마다 1행. 매주 반복 series 와 따로)
   agenda   : 휴무 { kind:'off', c:슬롯|'all', start, end, label } · 센터 회의 { kind:'meet', date, time, len, label } · 운영 시간 { _id:'hours', kind:'hours', wk, we }
   권한: 강사 = 본인 담당 회원·상담 회원·본인 개인일정, 대표 = 모든 강사 일정(처리자 기록)·센터 휴무·회의·운영 시간. 2:1·그룹 수업은 없음(같은 강사 시간 겹침 불가). */
const SCHED_COLS_ = ['bookings', 'agenda'];
const SCHED_TYPES_ = ['정규', '서비스', '체험', '개인일정'];
const SCHED_KIND_ = { '정규': '정규 PT', '서비스': '서비스', '체험': '체험 PT' };   // 당일 취소·노쇼 수업일지의 수업 유형
const SCHED_HOURS_ = { wk: ['08:00', '22:00'], we: ['08:00', '22:00'] };
const SCHED_REASONS_ = ['회원 개인 사정', '건강·부상', '업무·학업', '강사 사정', '센터 사정', '기타'];   // [12-20] 취소·불참·변경 사유 코드 (선택)
/* [12-20] 취소·불참·변경 사유: 코드(선택) + 메모 + 참조(수강권 홀딩·중단, 수업일지 — 같은 회원 기록만, 원문은 복사하지 않고 그 기록을 가리켜요) + 보강 필요 */
function schedReason_(req, b) {
  const code = SCHED_REASONS_.indexOf(req.code) >= 0 ? req.code : '', why = String(req.reason || '').trim().slice(0, 200);
  var ref = null;
  const r = req.ref && typeof req.ref === 'object' ? req.ref : null, k = r ? String(r.kind || '') : '', id = r ? String(r.id || '').slice(0, 80) : '';
  if (b.clientId && (k === 'hold' || k === 'stop')) {
    const p = crow_('passes').filter(function (x) { return x._id === id; })[0];
    if (p && p.clientId === b.clientId && (k === 'stop' ? !!p.stop : !!(p.hold || (p.log || []).some(function (l) { return l.act === 'hold'; })))) ref = k === 'hold' ? { kind: k, id: id, at: String(r.at || '').slice(0, 40) } : { kind: k, id: id };
  } else if (b.clientId && k === 'lesson') {
    const t = trainingNow_().filter(function (x) { return x._id === id; })[0];
    if (t && t.clientId === b.clientId) ref = { kind: k, id: id };
  }
  return { code: code, why: why, ref: ref, makeup: req.makeup ? true : false };
}
function schedRefText_(ref) {   // 참조한 기록의 지금 사유 (수업일지 '사유' 칸에 적을 때만)
  if (!ref) return '';
  if (ref.kind === 'lesson') { const t = trainingNow_().filter(function (x) { return x._id === ref.id; })[0]; return t ? String(t.reason || t.note || '') : ''; }
  const p = crow_('passes').filter(function (x) { return x._id === ref.id; })[0]; if (!p) return '';
  if (ref.kind === 'stop') return p.stop ? '수강 중단: ' + String(p.stop.reason || '') : '';
  const l = (p.log || []).filter(function (x) { return x.act === 'hold' && (!ref.at || x.at === ref.at); }).pop();
  return '홀딩: ' + String((l && l.reason) || p.holdReason || '');
}
const SCHED_PAST_ = 42, SCHED_AHEAD_ = 120, SCHED_SERIES_MAX_ = 200;
function schedMin_(t) { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); if (!m) throw new Error('BAD_TIME'); return Number(m[1]) * 60 + Number(m[2]); }
function schedClock_(v) { return ('0' + Math.floor(v / 60)).slice(-2) + ':' + ('0' + (v % 60)).slice(-2); }
function schedType_(b) { return SCHED_TYPES_.indexOf(b && b.type) >= 0 ? b.type : '정규'; }
function schedHours_() {
  const h = crow_('agenda').filter(function (x) { return x._id === 'hours'; })[0];
  return { wk: (h && h.wk) || SCHED_HOURS_.wk, we: (h && h.we) || SCHED_HOURS_.we };
}
function schedHoursOf_(date) { const h = schedHours_(), wd = new Date(date + 'T00:00:00Z').getUTCDay(); return wd === 0 || wd === 6 ? h.we : h.wk; }
function schedLive_(col) { return crow_(col).filter(function (x) { return !x.del && x._id !== 'hours'; }); }
function schedOff_(slot, date, offs) { return (offs || schedLive_('agenda')).filter(function (x) { return x.kind === 'off' && (x.c === 'all' || x.c === slot) && x.start <= date && date <= x.end; })[0] || null; }
/* [12-23 진우님] 같은 회원이 하루에 두 번 수업할 수 있어요 (두 번째 수업도 따로 수업일지·차감·정산).
   예약 ↔ 수업일지 짝 (회원·날짜마다): ① 일지의 bk(예약 ID) 또는 예약의 lessonId(노쇼) ② bk 가 없는 예전 일지는 남은 예약에 시간 순서대로.
   예전 데이터(하루 1건)는 지금과 똑같이 그날 예약과 짝이 돼요. 일지·예약 데이터는 바꾸지 않아요. */
var SPAIR_ = null;
function schedPairs_() {
  const BA = crow_('bookings'), R = trainingNow_();
  if (SPAIR_ && SPAIR_.BA === BA && SPAIR_.R === R) return SPAIR_;
  const g = {}, bk = {}, lg = {};
  BA.forEach(function (b) { if (b.del || b._id === 'hours' || !b.clientId || schedType_(b) === '개인일정') return; const k = b.clientId + '|' + b.date; (g[k] = g[k] || { b: [], r: [] }).b.push(b); });
  R.forEach(function (r) { if (!r.kind || !r.clientId) return; const k = r.clientId + '|' + r.date; if (g[k]) g[k].r.push(r); });
  Object.keys(g).forEach(function (k) {
    const bs = g[k].b.slice().sort(function (x, y) { return String(x.time).localeCompare(String(y.time)) || String(x._id).localeCompare(String(y._id)); }), rs = g[k].r.slice().sort(lessonOrder_);
    const pair = function (b, r) { bk[b._id] = r; lg[r._id] = b; };
    rs.forEach(function (r) { const b = bs.filter(function (x) { return !bk[x._id] && (r.bk ? x._id === r.bk : x.lessonId === r._id); })[0]; if (b) pair(b, r); });
    rs.forEach(function (r) { if (lg[r._id] || r.bk) return; const b = bs.filter(function (x) { return !bk[x._id] && !x.lessonId; })[0]; if (b) pair(b, r); });
    if (bs.length === 1 && !bk[bs[0]._id] && rs.length) pair(bs[0], rs[0]);   // 그날 예약이 1건이면 예전 그대로 (그날 수업일지가 있으면 완료)
  });
  SPAIR_ = { BA: BA, R: R, bk: bk, lg: lg, g: g };
  return SPAIR_;
}
function schedLogOf_(b) { return (b && b._id && schedPairs_().bk[b._id]) || null; }   // 이 예약의 수업일지
function schedBookOf_(r) { return (r && r._id && schedPairs_().lg[r._id]) || null; }   // 이 수업일지의 예약
/* 새 수업일지를 그 날짜에 더 쓸 수 있는가: 그날 이 회원 예약이 1건 이하면 예전 그대로(기록이 있으면 DUP_DATE),
   2건 이상이면 수업일지(수업 유형 있는 것)가 예약 수보다 적을 때 → 짝이 없는 예약(bkId 우선)과 이어요 */
function lessonRoom_(cid, date, skipId, bkId) {
  const P = schedPairs_(), G = P.g[cid + '|' + date] || { b: [], r: [] }, bs = G.b;
  const rows = trainingNow_().filter(function (r) { return r.clientId === cid && r.date === date && r._id !== skipId; });
  const free = bs.filter(function (b) { const r = P.bk[b._id]; return !r || r._id === skipId; }).sort(function (x, y) { return String(x.time).localeCompare(String(y.time)); });
  const pick = (bkId && free.filter(function (b) { return b._id === bkId; })[0]) || free[0] || null;
  if (bs.length <= 1) return rows.length ? { ok: false } : { ok: true, bk: pick ? pick._id : '' };
  if (rows.filter(function (r) { return !!r.kind; }).length >= bs.length || !pick) return { ok: false };
  return { ok: true, bk: pick._id };
}
function lessonNewId_(cid, date) {   // 첫 수업 = 회원ID_날짜 (예전과 같음), 같은 날 두 번째부터 회원ID_날짜_2 …
  const used = {}; crow_('training').concat(crow_('lessonpub')).forEach(function (r) { used[r._id] = 1; });
  const base = cid + '_' + date; if (!used[base]) return base;
  for (var n = 2; n < 50; n++) if (!used[base + '_' + n]) return base + '_' + n;
  throw new Error('DUP_DATE');
}
function schedLogged_(cid, date) { return !!cid && trainingNow_().some(function (r) { return r.clientId === cid && r.date === date && !!r.kind; }); }   // (예전) 그날 수업일지가 하나라도 있는가
function schedDone_(b) { return b.state === '노쇼' || !!schedLogOf_(b); }
function schedClosed_(date) { return typeof payClosed_ === 'function' ? !!payClosed_(String(date).slice(0, 7)) : false; }   // 급여 정산 마감(다음 단계)과 연결
function schedPastB_(date, b) { return schedPast_(date, b.allDay ? '24:00' : b.time); }   // 종일은 그 날이 지나야 지난 일정
/* [12-21] 지난 시간대 일정 (오늘 이미 지난 시각·지난 날짜): 막지 않고 이력에 past 표시만 남겨요 (처리자·시각은 이력 by·at). 정산 마감 달은 schedConflict_ 가 그대로 막아요 */
function schedPast_(date, time) { const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'); return String(date) + ' ' + String(time) < now; }
function schedWho_(b) { return b.clientId ? 'C' + b.clientId : b.leadId ? 'L' + b.leadId : ''; }
/* 일정 1건 검사: 문제가 있으면 이유 글자, 없으면 '' */
function schedConflict_(b, ignore, ctx) {
  if (schedOff_(b.coach, b.date, ctx.agenda)) return '휴무일이에요';
  if (schedClosed_(b.date)) return '정산 마감된 달이에요';
  const a = schedMin_(b.time), e = a + b.len, who = schedWho_(b);
  if (ctx.agenda.some(function (m) { return m.kind === 'meet' && m.date === b.date && a < schedMin_(m.time) + m.len && e > schedMin_(m.time); })) return '센터 회의 시간과 겹쳐요';
  const same = ctx.bookings.filter(function (x) { return x.date === b.date && !ignore[x._id]; });
  if (who && same.some(function (x) { return schedWho_(x) === who && a < schedMin_(x.time) + Number(x.len) && e > schedMin_(x.time); })) return '이 회원의 예약이 같은 시간에 있어요';   // [12-23 진우님] 같은 날 두 번은 되고, 시간이 겹치면 막아요
  if (same.some(function (x) { return x.coach === b.coach && a < schedMin_(x.time) + Number(x.len) && e > schedMin_(x.time); })) return '다른 일정과 시간이 겹쳐요';
  return '';
}
/* 수강권 안내 (저장은 막지 않아요): 홀딩·환불 대기·수강권 없음 + 앞으로의 예약이 잔여보다 많은지 */
function schedPassInfo_(cid, type, date, adding) {
  if (!cid || (type !== '정규' && type !== '서비스')) return { warn: '' };
  const P = passesNow_().filter(function (p) { return p.clientId === cid; });
  if (!P.length) return { warn: '등록된 수강권이 없어요' };
  if (P.some(function (p) { return p.hold && p.hold[0] <= date && date <= p.hold[1]; })) return { warn: '홀딩 기간이에요' };
  if (P.some(function (p) { return p.stop && p.stop.status === '대기'; })) return { warn: '환불 요청 중인 수강권이 있어요' };
  const pl = planOf_(cid), key = type === '서비스' ? 'leftService' : 'leftRegular';
  var left = 0; P.forEach(function (p) { const u = pl.by[p._id]; if (u && ['이용 중', '홀딩 중', '예정'].indexOf(u.state) >= 0) left += Number(u[key]) || 0; });
  const t = today_(), booked = schedLive_('bookings').filter(function (b) { return b.clientId === cid && schedType_(b) === type && b.date >= t && !schedDone_(b); }).length;
  const over = booked + adding > left ? { left: left, booked: booked, adding: adding, type: type } : null;
  if (over) return { warn: '남은 ' + (type === '서비스' ? '서비스' : '정규') + ' 횟수 ' + left + '회보다 예약이 많아요 (기존 예약 ' + booked + '회 + 이번 ' + adding + '회)', over: over };
  const n = pl.next; if (!n.regular && !n.service) return { warn: n.block === 'hold' ? '홀딩 기간이에요' : n.block === 'refund' ? '환불 대기 중이에요' : '남은 수강권이 없어요' };
  return { warn: '' };
}
function schedDates_(start, until, days) {   // 매주 반복: days = 0(월)~6(일)
  if (!isDate_(start) || !isDate_(until) || until < start) throw new Error('BAD_DATE');
  const want = {}; (Array.isArray(days) ? days : []).forEach(function (d) { const n = Number(d); if (n >= 0 && n <= 6) want[n] = 1; });
  if (!Object.keys(want).length) throw new Error('BAD_DAYS');
  const out = []; for (var d = start; d <= until; d = addDay_(d, 1)) { if (want[(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7]) out.push(d); if (out.length > SCHED_SERIES_MAX_) throw new Error('TOO_MANY'); }
  return out;
}
/* [12-21] 반복 등록 = 횟수 기준 (mode 'count'). 진우님 12-21 2차: '잔여 횟수 전체'(기본) 또는 '직접 입력'(count)
   정규 = 정규 잔여, 서비스 = 서비스 잔여 (이용 중·홀딩 중·예정 수강권, 환불 대기 제외, 차감 순서 passOrder_). 체험·개인일정 = 수강권과 연동 안 함 → 직접 입력만
   잔여 전체 = 잔여 − 이미 잡힌 앞으로의 같은 유형 예약(기록 전). 시작일부터 고른 요일을 차례로 세며 휴무·회의·겹침·정산 마감 달·홀딩 기간 날짜는
   fill 'skip' = 건너뛰고 뒤로 이어서 채워요(기본) / 'drop' = 그 회차를 빼요. 예약은 차감하지 않아요 (차감은 수업일지 기준, 만료일·정책 그대로) */
const SCHED_PASS_TYPES_ = { '정규': 'leftRegular', '서비스': 'leftService' };
function schedCountPlan_(base, req, ctx) {
  const key = SCHED_PASS_TYPES_[base.type], linked = !!(key && base.clientId);
  const direct = req.count != null && req.count !== '';
  if (!linked && !direct) throw new Error('COUNT_TYPE');
  const start = String(req.date || ''); if (!isDate_(start)) throw new Error('BAD_DATE');
  const want = {}; (Array.isArray(req.days) ? req.days : []).forEach(function (d) { const n = Number(d); if (n >= 0 && n <= 6) want[n] = 1; });
  if (!Object.keys(want).length) throw new Error('BAD_DAYS');
  var P = [], live = [], left = 0, booked = 0, pl = null;
  if (linked) {
    const cid = base.clientId, t = today_(); pl = planOf_(cid);
    P = passesNow_().filter(function (p) { return p.clientId === cid; }).sort(passOrder_);
    live = P.filter(function (p) { const u = pl.by[p._id]; return u && ['이용 중', '홀딩 중', '예정'].indexOf(u.state) >= 0 && Number(u[key]) > 0 && !(p.stop && p.stop.status === '대기'); });
    left = live.reduce(function (a, p) { return a + Number(pl.by[p._id][key]); }, 0);
    booked = ctx.bookings.filter(function (b) { return b.clientId === cid && schedType_(b) === base.type && b.date >= t && !schedDone_(b); }).length;
  }
  const full = Math.max(0, left - booked);
  var need = direct ? Number(req.count) : Math.min(full, SCHED_SERIES_MAX_);
  if (direct && !(Number.isSafeInteger(need) && need >= 1 && need <= SCHED_SERIES_MAX_)) throw new Error('BAD_COUNT');
  const fill = req.fill === 'drop' ? 'drop' : 'skip', ok = [], conflicts = [];
  const holdAt = function (d) { return P.some(function (p) { return p.hold && p.hold[0] <= d && d <= p.hold[1] && !(p.stop && d > p.stop.date); }); };
  const kindOf = function (why) { return /휴무/.test(why) ? 'off' : /홀딩/.test(why) ? 'hold' : /마감/.test(why) ? 'closed' : /회의/.test(why) ? 'meet' : 'dup'; };
  var d = start, seen = 0;
  for (var g = 0; g < 731 && ok.length < need; g++, d = addDay_(d, 1)) {   // 최대 2년 안에서 찾아요
    if (!want[(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7]) continue;
    if (fill === 'drop' && seen >= need) break;
    seen++;
    const why = schedConflict_(Object.assign({ date: d }, base), {}, ctx) || (linked && holdAt(d) ? '수강권 홀딩 기간이에요' : '');
    if (why) conflicts.push({ date: d, why: why, kind: kindOf(why) }); else ok.push(d);
  }
  // 수강권별 배정 미리 보기: 이미 잡힌 예약이 앞 수강권부터 쓰고, 새 일정이 그다음을 이어 써요
  var skipN = booked, k = 0;
  const passes = live.map(function (p) {
    const u = pl.by[p._id], lr = Number(u[key]), useB = Math.min(lr, skipN); skipN -= useB;
    const take = Math.min(lr - useB, ok.length - k), got = ok.slice(k, k + take); k += take;
    const auto = passMode_(p) === 'after' && !u.aStart, s = auto ? (got[0] || '') : String(u.aStart || p.start || '');
    const e = auto ? (got[0] ? addDay_(got[0], Math.max(1, Number(p.days) || 1) - 1 + (Number(p.ext) || 0)) : '') : String(u.aEnd || '');
    return { id: p._id, regular: Number(p.regular) || 0, service: Number(p.service) || 0, state: u.state, mode: passMode_(p), leftRegular: Number(u.leftRegular) || 0, leftService: Number(u.leftService) || 0, booked: useB, take: take, first: got[0] || '', last: got[got.length - 1] || '', start: s, end: e, days: Number(p.days) || 0, auto: auto,
      late: e ? got.filter(function (x) { return x > e; }).length : 0, lateDates: e ? got.filter(function (x) { return x > e; }) : [], early: s && !auto ? got.filter(function (x) { return x < s; }).length : 0 };
  });
  const kinds = {}; conflicts.forEach(function (c) { kinds[c.kind] = (kinds[c.kind] || 0) + 1; });
  return { type: base.type, linked: linked, direct: direct, dates: ok, conflicts: conflicts, kinds: kinds, total: seen, need: need, full: full, left: left, booked: booked, fill: fill, until: ok[ok.length - 1] || '', passes: passes,
    unassigned: linked ? ok.slice(k) : [], over: linked && direct && need > full ? need - full : 0, short: ok.length < need };
}
function schedLead_(id, who) {
  const l = crow_('leads').filter(function (x) { return x._id === id && !x.deleted; })[0];
  if (!l) throw new Error('NOT_FOUND');
  if (l.clientId) return { client: l.clientId };   // 이미 전환된 상담 회원 → 정식 회원으로 예약
  if (who.role !== 'admin' && l.owner !== who.slot) throw new Error('FORBIDDEN');
  return { lead: l };
}
function schedBase_(req, who, prev) {   // 화면 값 → 일정 칸 (회원·담당·유형 확인 포함)
  const type = SCHED_TYPES_.indexOf(req.type) >= 0 ? req.type : prev ? schedType_(prev) : '정규';
  if (prev && (type === '개인일정') !== (schedType_(prev) === '개인일정')) throw new Error('BAD_TYPE');   // 개인일정 ↔ 수업은 지우고 새로 만들어요
  const allDay = type === '개인일정' && (req.allDay == null ? !!(prev && prev.allDay) : !!req.allDay);   // [12-24] 종일 = 그 날 전체 (겹침 검사도 같은 규칙으로 하루를 막아요)
  const len = allDay ? 1440 : intIn_(req.len == null ? (prev ? prev.len : 50) : req.len, 10, 600);
  const time = allDay ? '00:00' : String(req.time || (prev && prev.time) || ''), a = schedMin_(time);
  if (a + len > 1440) throw new Error('BAD_TIME');
  const note = String(req.note == null ? (prev && prev.note) || '' : req.note).trim().slice(0, 200);
  var o;
  if (type === '개인일정') {
    var coach = String(req.coach || (prev && prev.coach) || who.slot);
    if (who.role !== 'admin' && coach !== who.slot) throw new Error('FORBIDDEN');
    if (coach !== 'admin' && teamCodes_().indexOf(coach) < 0) throw new Error('BAD_OWNER');
    const title = String(req.title == null ? (prev && prev.title) || '' : req.title).trim().slice(0, 40);
    if (!title) throw new Error('NO_TITLE');
    o = { type: type, clientId: '', leadId: '', title: title, coach: coach, allDay: allDay };
  } else {
    var cid = String(req.clientId || ''), lid = String(req.leadId || '');
    if (!cid && !lid && prev) { cid = prev.clientId || ''; lid = prev.leadId || ''; }
    if (lid && !cid) { const L = schedLead_(lid, who); if (L.client) cid = L.client; else { if (type !== '체험') throw new Error('LEAD_TRIAL'); o = { type: type, clientId: '', leadId: lid, title: '', coach: L.lead.owner || 'admin' }; } }
    if (!o) { const c = lessonOwned_(cid, who); o = { type: type, clientId: cid, leadId: c.leadId || '', title: '', coach: ownerOf_(c) }; }
  }
  o.gen = staffRow_(o.coach).gen; o.time = time; o.len = len; o.note = note;
  return o;
}
var SOWN_ = null;
/* [12-24 진우님] 개인일정 기간(여러 날): 날짜마다 일정 1건 + 같은 span 묶음. 일간·주간·겹침 검사·빈 시간은 하루짜리 일정과 똑같이 계산돼요 */
function schedSpanDates_(from, to) {
  if (!isDate_(from) || !isDate_(to) || to < from) throw new Error('BAD_DATE');
  if (Date.parse(to) - Date.parse(from) >= SCHED_SERIES_MAX_ * 86400000) throw new Error('TOO_LONG');
  const out = []; for (var d = from; d <= to; d = addDay_(d, 1)) out.push(d);
  return out;
}
var SSPAN_ = null;
function schedSpans_() {   // 묶음별 첫날·마지막 날·일수 (화면이 받은 기간 밖 날짜까지 세요)
  const B = crow_('bookings');
  if (!SSPAN_ || SSPAN_.B !== B) { const m = {}; B.forEach(function (b) { if (b.del || !b.span) return; const x = m[b.span] = m[b.span] || { from: b.date, to: b.date, n: 0 }; if (b.date < x.from) x.from = b.date; if (b.date > x.to) x.to = b.date; x.n++; }); SSPAN_ = { B: B, m: m }; }
  return SSPAN_.m;
}
function schedWhen_(x) { return x.date + (x.allDay ? ' 종일' : ' ' + x.time + ' ' + x.len + '분'); }   // 이력 글자
function schedOwners_() {   // 회원·상담 회원 → 담당 강사 (한 요청 안에서 한 번만 만들어요)
  const C = crow_('clients'), L = crow_('leads');
  if (!SOWN_ || SOWN_.C !== C || SOWN_.L !== L) { const m = {}, n = {}, l = {}; C.forEach(function (c) { m[c._id] = ownerOf_(c); n[c._id] = c.name || ''; }); L.forEach(function (x) { l[x._id] = x; }); SOWN_ = { C: C, L: L, m: m, n: n, l: l }; }
  return SOWN_;
}
function schedCanEdit_(b, who) {   // 대표 · 일정 강사 · 지금 그 회원(상담 회원)의 담당 강사
  if (who.role === 'admin' || b.coach === who.slot) return true;
  const o = schedOwners_();
  if (b.clientId) return o.m[b.clientId] === who.slot;
  if (b.leadId) return !!o.l[b.leadId] && o.l[b.leadId].owner === who.slot;
  return false;
}
function schedOp_(req, who) {
  const act = String(req.act || '');
  if (act === 'range') return schedRange_(req, who);
  const ctx = { bookings: schedLive_('bookings'), agenda: schedLive_('agenda') }, now = new Date().toISOString();
  const log = function (a, o) { return passLog_(who, a, o); };
  const mineB = function (id) {
    const b = ctx.bookings.filter(function (x) { return x._id === id; })[0]; if (!b) throw new Error('NOT_FOUND');
    if (!schedCanEdit_(b, who)) throw new Error('FORBIDDEN');
    return b;
  };
  const seriesOf = function (b) { return ctx.bookings.filter(function (x) { return x._id === b._id || (b.series && x.series === b.series && x.date >= b.date && x.coach === b.coach); }); };
  const spanOf = function (b) { return b.span ? ctx.bookings.filter(function (x) { return x.span === b.span; }) : [b]; };   // [12-24] 개인일정 기간 전체
  const rowsOf = function (b) { return req.scope === 'span' ? spanOf(b) : req.scope === 'future' && b.series ? seriesOf(b) : [b]; };
  if (act === 'add') {
    const base = schedBase_(req, who, null), period = req.mode === 'span';
    if (period && base.type !== '개인일정') throw new Error('BAD_TYPE');
    const rid = String(req.reqId || '').slice(0, 40);
    if (rid && !req.dry) { const same = ctx.bookings.filter(function (x) { return x.reqId === rid; }); if (same.length) return { ok: true, dup: true, ids: same.map(function (x) { return x._id; }), dates: same.map(function (x) { return x.date; }).sort(), skipped: [] }; }   // 같은 등록을 두 번 보내도 한 번만
    const cnt = req.mode === 'count', weekly = req.mode === 'weekly' || cnt;
    var conflicts = [], ok = [], all, cp = null;
    if (cnt) { cp = schedCountPlan_(base, req, ctx); ok = cp.dates; conflicts = cp.conflicts; all = [String(req.date || '')]; }
    else {
      all = period ? schedSpanDates_(String(req.date || ''), String(req.until || '')) : weekly ? schedDates_(String(req.date || ''), String(req.until || ''), req.days) : [String(req.date || '')];
      if (!all.every(isDate_)) throw new Error('BAD_DATE');
      all.forEach(function (d) { const why = schedConflict_(Object.assign({ date: d }, base), {}, ctx); if (why) conflicts.push({ date: d, why: why }); else ok.push(d); });
    }
    const info = cnt ? { warn: '' } : schedPassInfo_(base.clientId, base.type, ok[0] || all[0], ok.length);
    const res = Object.assign({ ok: true, dates: ok, conflicts: conflicts, total: cnt ? cp.total : all.length, warn: info.warn, over: info.over || null }, cnt ? { count: cp } : {});
    if (req.dry) return Object.assign(res, { dry: true });   // 저장 전 미리 보기: 충돌 날짜·잔여 초과 안내 (잔여 횟수 자동 생성은 횟수·종료일·수강권별 배정까지)
    if (cnt) {   // 미리 본 뒤 그 사이 예약·수강권이 바뀌었으면 다시 확인하게 해요
      if (!ok.length) throw new Error(cp.need ? 'ALL_CONFLICT' : 'NO_LEFT');
      if (Number(req.expect) !== ok.length || String(req.until || '') !== cp.until) return { ok: false, error: 'CHANGED', count: cp };
    }
    if (period && req.expect != null && Number(req.expect) !== ok.length) return { ok: false, error: 'CHANGED' };
    if (conflicts.length && !((weekly || period) && req.skipConflicts)) return { ok: false, error: 'CONFLICT', conflicts: conflicts.map(function (c) { return c.date + ' · ' + c.why; }).slice(0, 20), n: conflicts.length };
    if (!ok.length) throw new Error('ALL_CONFLICT');
    const gid = ok.length > 1 ? Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) : '', series = gid && !period ? 'S' + gid : '';
    const ops = ok.map(function (d, i) { return { op: 'put', id: 'B' + Date.now().toString(36) + i.toString(36) + Math.floor(Math.random() * 1e5).toString(36), data: Object.assign({ date: d, series: series, by: who.slot, at: now, log: [log('등록', schedPastB_(d, base) ? { past: true } : {})] }, rid ? { reqId: rid } : {}, period && gid ? { span: 'P' + gid } : {}, base) }; });
    applyOps_('bookings', ops); bumpCols_(['bookings']);
    return Object.assign(res, { ids: ops.map(function (o) { return o.id; }), skipped: conflicts.map(function (c) { return c.date + ' · ' + c.why; }) });
  }
  if (act === 'edit') {
    const b = mineB(String(req.id || '')), base = schedBase_(req, who, b), to = String(req.date || b.date), rs = schedReason_(req, b);
    if (!isDate_(to)) throw new Error('BAD_DATE');
    if (schedClosed_(b.date)) throw new Error('CLOSED');
    if (b.state === '노쇼') throw new Error('DONE_BOOKING');
    const rows = rowsOf(b), shift = Math.round((Date.parse(to) - Date.parse(b.date)) / 86400000), ignore = {};
    rows.forEach(function (x) { ignore[x._id] = 1; });
    if (rows.length > 1 && rows.some(function (x) { return schedDone_(x) || schedClosed_(x.date); })) throw new Error('LOGGED_IN_SERIES');
    const items = rows.map(function (x) { return Object.assign({}, base, { date: addDay_(x.date, shift) }); });
    const bad = []; items.forEach(function (x) { const why = schedConflict_(x, ignore, ctx); if (why) bad.push(x.date + ' · ' + why); });
    if (bad.length) return { ok: false, error: 'CONFLICT', conflicts: bad.slice(0, 20), n: bad.length };
    const ops = rows.map(function (x, i) {
      const moved = x.date !== items[i].date || x.time !== items[i].time || Number(x.len) !== items[i].len;
      const d = Object.assign({}, items[i], { adjust: null, log: (x.log || []).concat([log('변경', Object.assign({ from: schedWhen_(x) + (x.coach !== items[i].coach ? ' ' + x.coach : ''), to: schedWhen_(items[i]), moved: moved }, rs.code ? { code: rs.code } : {}, rs.why ? { why: rs.why } : {}, moved && schedPastB_(items[i].date, items[i]) ? { past: true } : {}))]) });
      if (rows.length === 1 && x.series) d.series = '';   // '이번만' 바꾸면 반복 묶음에서 빠져요 (v37)
      if (rows.length === 1 && x.span) d.span = '';   // 기간 일정도 '이 날짜만' 바꾸면 묶음에서 빠져요
      return { op: 'patch', id: x._id, data: d };
    });
    applyOps_('bookings', ops); bumpCols_(['bookings']);
    // [12-21] 드래그 이동 '되돌리기'용: 바꾸기 전 값 (act 'undo' 로 그대로 돌려보내요)
    return { ok: true, n: ops.length, warn: schedPassInfo_(base.clientId, base.type, items[0].date, 0).warn, undo: rows.map(function (x) { return Object.assign({ id: x._id, date: x.date, time: x.time, len: Number(x.len), coach: x.coach, series: x.series || '' }, x.span ? { span: x.span } : {}); }) };
  }
  /* [12-21] 드래그 이동 되돌리기: edit 응답의 undo 목록(바꾸기 전 날짜·시간·강사·반복 묶음)으로 되돌려요.
     수강권 차감·급여·수업일지는 건드리지 않아요 (예약 칸만). 변경 이력은 지우지 않고 '변경(되돌리기)' 한 줄을 더 남겨요.
     그 사이 당일 취소·노쇼·취소·삭제·정산 마감이 되었거나 다른 일정과 겹치면 되돌리지 않아요 */
  if (act === 'undo') {
    const list = Array.isArray(req.rows) ? req.rows.slice(0, SCHED_SERIES_MAX_) : [];
    if (!list.length) throw new Error('BAD_OP');
    const ignore = {}, rows = list.map(function (u) { const b = mineB(String(u && u.id || '')); ignore[b._id] = 1; return { b: b, u: u }; });
    const items = rows.map(function (o) {
      const b = o.b, u = o.u, priv = schedType_(b) === '개인일정', len = b.allDay ? 1440 : intIn_(u.len == null ? b.len : u.len, 10, 600), time = String(u.time || b.time), date = String(u.date || b.date);
      if (!isDate_(date)) throw new Error('BAD_DATE');
      if (schedMin_(time) + len > 1440) throw new Error('BAD_TIME');
      if (b.state === '노쇼') throw new Error('DONE_BOOKING');
      if (schedClosed_(b.date) || schedClosed_(date)) throw new Error('CLOSED');
      var coach = b.coach;
      if (priv && u.coach && u.coach !== b.coach) {   // 개인일정만 강사가 바뀌어요 (수업은 회원 담당 강사 그대로)
        coach = String(u.coach);
        if (who.role !== 'admin' && coach !== who.slot) throw new Error('FORBIDDEN');
        if (coach !== 'admin' && teamCodes_().indexOf(coach) < 0) throw new Error('BAD_OWNER');
      }
      // 반복 묶음: '이 일정만' 옮기며 빠졌던 묶음으로만 돌아가요 (지금 묶음 그대로이거나, 같은 묶음이 아직 있을 때)
      const ser = String(u.series || ''), series = ser === (b.series || '') ? ser : !b.series && ser && ctx.bookings.some(function (x) { return x.series === ser; }) ? ser : (b.series || '');
      const sp = String(u.span || ''), span = !b.span && sp && ctx.bookings.some(function (x) { return x.span === sp && x.coach === coach; }) ? sp : (b.span || '');   // 기간 묶음도 같은 규칙
      return Object.assign({}, b, { date: date, time: time, len: len, coach: coach, gen: coach !== b.coach ? staffRow_(coach).gen : b.gen, series: series }, span ? { span: span } : {});
    });
    const bad = []; items.forEach(function (x) { const why = schedConflict_(x, ignore, ctx); if (why) bad.push(x.date + ' · ' + why); });
    if (bad.length) return { ok: false, error: 'CONFLICT', conflicts: bad.slice(0, 20), n: bad.length };
    const ops = rows.map(function (o, i) {
      const x = o.b, y = items[i];
      // 되돌린 이동 기록에는 undone 표시만 더해요 (기록 내용은 그대로). 회원 알림은 실제로 바뀐 대로 나가요 (이동 → 되돌리기 각각)
      var k = -1; (x.log || []).forEach(function (l, j) { if (l.act === '변경' && !l.undo) k = j; });
      const L = (x.log || []).map(function (l, j) { return j === k && !l.undone ? Object.assign({}, l, { undone: now }) : l; });
      const d = { date: y.date, time: y.time, len: y.len, coach: y.coach, gen: y.gen, series: y.series, adjust: null,
        log: L.concat([log('변경', Object.assign({ from: x.date + ' ' + x.time + ' ' + x.len + '분' + (x.coach !== y.coach ? ' ' + x.coach : ''), to: y.date + ' ' + y.time + ' ' + y.len + '분', moved: x.date !== y.date || x.time !== y.time || Number(x.len) !== y.len, undo: true }, schedPast_(y.date, y.time) ? { past: true } : {}))]) };
      if (x.span || y.span) d.span = y.span || '';
      return { op: 'patch', id: x._id, data: d };
    });
    applyOps_('bookings', ops); bumpCols_(['bookings']);
    return { ok: true, n: ops.length };
  }
  /* [12-24 진우님] 개인일정 '전체 기간' 수정: 시작~종료 날짜·종일/시간·제목·메모를 한 번에. 하루짜리 일정을 여러 날로 늘릴 때도 써요.
     그대로 남는 날짜는 같은 일정(ID·이력)을 고치고, 남는 일정은 새 날짜로 옮기고, 모자라면 추가, 줄면 삭제 표시(del).
     새로 늘어난 날짜가 휴무·겹침이면 그 날짜만 빼요. 이미 있던 날짜가 겹치면(시간을 늘린 경우 등) 아무것도 바꾸지 않고 알려요. 전에 따로 지우거나 뺀 날짜는 되살리지 않아요 */
  if (act === 'respan') {
    const b = mineB(String(req.id || '')), base = schedBase_(req, who, b);
    if (base.type !== '개인일정' || b.series) throw new Error('BAD_TYPE');
    const rows = spanOf(b).sort(function (x, y) { return x.date.localeCompare(y.date); }), from = rows[0].date, to = rows[rows.length - 1].date;
    if (rows.some(function (x) { return schedClosed_(x.date); })) throw new Error('CLOSED');
    const had = {}, ignore = {}; rows.forEach(function (x) { had[x.date] = 1; ignore[x._id] = 1; });
    const ok = [], conflicts = [], bad = [];
    schedSpanDates_(String(req.date || from), String(req.until || to)).forEach(function (d) {
      if (!had[d] && d > from && d < to) return;   // 전에 뺀 날짜
      const why = schedConflict_(Object.assign({ date: d }, base), ignore, ctx);
      if (!why) ok.push(d); else (had[d] ? bad : conflicts).push({ date: d, why: why });
    });
    if (bad.length) return { ok: false, error: 'CONFLICT', conflicts: bad.map(function (c) { return c.date + ' · ' + c.why; }).slice(0, 20), n: bad.length };
    const inOk = {}; ok.forEach(function (d) { inOk[d] = 1; });
    const stay = rows.filter(function (x) { return inOk[x.date]; }), free = rows.filter(function (x) { return !inOk[x.date]; }), fresh = ok.filter(function (d) { return !had[d]; });
    const res = { ok: true, dates: ok, conflicts: conflicts, add: Math.max(0, fresh.length - free.length), drop: Math.max(0, free.length - fresh.length), past: fresh.filter(function (d) { return schedPastB_(d, base); }).length };
    if (req.dry) return Object.assign(res, { dry: true });
    if (!ok.length) throw new Error('ALL_CONFLICT');
    if (req.expect != null && Number(req.expect) !== ok.length) return { ok: false, error: 'CHANGED' };
    const span = ok.length > 1 ? b.span || 'P' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36) : '';
    const put = function (x, d) {
      const y = Object.assign({}, base, { date: d }), moved = x.date !== d || x.time !== y.time || Number(x.len) !== y.len;
      return { op: 'patch', id: x._id, data: Object.assign(y, { span: span, adjust: null, log: (x.log || []).concat([log('변경', Object.assign({ from: schedWhen_(x), to: schedWhen_(y), moved: moved, span: true }, moved && schedPastB_(d, y) ? { past: true } : {}))]) }) };
    };
    const ops = stay.map(function (x) { return put(x, x.date); });
    free.forEach(function (x, i) {
      if (i < fresh.length) ops.push(put(x, fresh[i]));
      else ops.push({ op: 'patch', id: x._id, data: { del: { at: now, by: who.slot, kind: 'del', why: '기간 변경' }, log: (x.log || []).concat([log('삭제', { why: '기간 변경 (날짜 줄임)', span: true })]) } });
    });
    fresh.slice(free.length).forEach(function (d, i) {
      ops.push({ op: 'put', id: 'B' + Date.now().toString(36) + 'p' + i.toString(36) + Math.floor(Math.random() * 1e5).toString(36), data: Object.assign({ date: d, series: '', span: span, by: who.slot, at: now, log: [log('등록', Object.assign({ span: true }, schedPastB_(d, base) ? { past: true } : {}))] }, base) });
    });
    applyOps_('bookings', ops); bumpCols_(['bookings']);
    return Object.assign(res, { n: ok.length });
  }
  /* [12-22] 반복 일정 '이번 포함 이후 전체' 다시 짜기 (진우님): 반복 요일(여러 개)·시작 시간·수업 시간·끝(회차 수 / 종료일 / 수강권 잔여 횟수).
     이미 끝난 회차(수업일지 작성·당일 취소/노쇼)와 정산 마감 달 회차는 그대로 두고(제외), 남은 회차를 순서대로 새 날짜·시간으로 옮겨요(예약 ID·이력 이어짐).
     새 날짜가 더 많으면 같은 반복 묶음으로 추가하고, 적으면 남는 회차는 삭제 표시(del, 사유 '반복 일정 변경')만 해요. 수강권 차감·급여·수업일지는 건드리지 않아요.
     휴무·겹침·홀딩 날짜는 건너뛰고 이어서 채워요. dry = 미리 보기, 저장 땐 expect(미리 본 회차 수)가 달라졌으면 CHANGED */
  if (act === 'reseries') {
    const b = mineB(String(req.id || ''));
    if (!b.series) throw new Error('NOT_SERIES');
    if (b.state === '노쇼') throw new Error('DONE_BOOKING');
    const base = schedBase_(req, who, b), rs = schedReason_(req, b);
    const want = {}; (Array.isArray(req.days) ? req.days : []).forEach(function (d) { const n = Number(d); if (n >= 0 && n <= 6) want[n] = 1; });
    if (!Object.keys(want).length) throw new Error('BAD_DAYS');
    const start = String(req.date || b.date); if (!isDate_(start)) throw new Error('BAD_DATE');
    const rows = seriesOf(b).sort(function (x, y) { return (x.date + x.time).localeCompare(y.date + y.time); });
    const keepWhy = function (x) { return x.state === '노쇼' ? '당일 취소·노쇼 처리' : schedLogOf_(x) ? '수업일지 작성(차감·정산 반영)' : schedClosed_(x.date) ? '정산 마감된 달' : ''; };
    const keep = rows.filter(function (x) { return !!keepWhy(x); }), move = rows.filter(function (x) { return !keepWhy(x); });
    if (!move.length) throw new Error('LOGGED_IN_SERIES');
    const ignore = {}; move.forEach(function (x) { ignore[x._id] = 1; });
    const end = req.end === 'until' || req.end === 'left' ? req.end : 'count', key = SCHED_PASS_TYPES_[base.type], linked = !!(key && base.clientId);
    var need = SCHED_SERIES_MAX_, until = '', left = 0, booked = 0, P = [];
    if (linked) P = passesNow_().filter(function (p) { return p.clientId === base.clientId; });
    if (end === 'until') { until = String(req.until || ''); if (!isDate_(until) || until < start) throw new Error('BAD_DATE'); if (Date.parse(until) - Date.parse(start) > 731 * 86400000) throw new Error('BAD_DATE'); }
    else if (end === 'count') { need = Number(req.count); if (!(Number.isSafeInteger(need) && need >= 1 && need <= SCHED_SERIES_MAX_)) throw new Error('BAD_COUNT'); }
    else {
      if (!linked) throw new Error('COUNT_TYPE');
      const pl = planOf_(base.clientId), t = today_();
      left = P.filter(function (p) { const u = pl.by[p._id]; return u && ['이용 중', '홀딩 중', '예정'].indexOf(u.state) >= 0 && Number(u[key]) > 0 && !(p.stop && p.stop.status === '대기'); }).reduce(function (a, p) { return a + Number(pl.by[p._id][key]); }, 0);
      booked = ctx.bookings.filter(function (x) { return !ignore[x._id] && x.clientId === base.clientId && schedType_(x) === base.type && x.date >= t && !schedDone_(x); }).length;
      need = Math.min(SCHED_SERIES_MAX_, Math.max(0, left - booked));
      if (!need) throw new Error('NO_LEFT');
    }
    const holdAt = function (d) { return P.some(function (p) { return p.hold && p.hold[0] <= d && d <= p.hold[1] && !(p.stop && d > p.stop.date); }); };
    const kindOf = function (why) { return /휴무/.test(why) ? 'off' : /홀딩/.test(why) ? 'hold' : /마감/.test(why) ? 'closed' : /회의/.test(why) ? 'meet' : 'dup'; };
    const ok = [], conflicts = [];
    for (var g = 0, d = start; g < 731 && ok.length < need; g++, d = addDay_(d, 1)) {
      if (until && d > until) break;
      if (!want[(new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7]) continue;
      const why = schedConflict_(Object.assign({ date: d }, base), ignore, ctx) || (linked && holdAt(d) ? '수강권 홀딩 기간이에요' : '');
      if (why) conflicts.push({ date: d, why: why, kind: kindOf(why) }); else ok.push(d);
    }
    const kinds = {}; conflicts.forEach(function (c) { kinds[c.kind] = (kinds[c.kind] || 0) + 1; });
    const res = { ok: true, dates: ok, conflicts: conflicts.slice(0, 60), nConflicts: conflicts.length, kinds: kinds, keep: keep.map(function (x) { return { id: x._id, date: x.date, time: x.time, why: keepWhy(x) }; }),
      move: Math.min(move.length, ok.length), add: Math.max(0, ok.length - move.length), drop: Math.max(0, move.length - ok.length), rows: move.length, need: end === 'until' ? 0 : need, left: left, booked: booked, end: end, short: end !== 'until' && ok.length < need,
      first: ok[0] || '', last: ok[ok.length - 1] || '', time: base.time, len: base.len, past: ok.filter(function (x) { return schedPastB_(x, base); }).length, allDay: !!base.allDay };
    if (req.dry) return Object.assign(res, { dry: true });
    if (!ok.length) throw new Error('ALL_CONFLICT');
    if (req.expect != null && Number(req.expect) !== ok.length) return { ok: false, error: 'CHANGED', plan: res };
    const tag = { series: true }, extra = Object.assign({}, rs.code ? { code: rs.code } : {}, rs.why ? { why: rs.why } : {});
    const ops = [];
    move.forEach(function (x, i) {
      if (i < ok.length) {
        const y = Object.assign({}, base, { date: ok[i] }), moved = x.date !== y.date || x.time !== y.time || Number(x.len) !== y.len;
        ops.push({ op: 'patch', id: x._id, data: Object.assign({}, y, { adjust: null, log: (x.log || []).concat([log('변경', Object.assign({ from: schedWhen_(x), to: schedWhen_(y), moved: moved }, tag, extra, moved && schedPastB_(y.date, y) ? { past: true } : {}))]) }) });
      } else ops.push({ op: 'patch', id: x._id, data: { del: { at: now, by: who.slot, kind: 'del', why: '반복 일정 변경' }, log: (x.log || []).concat([log('삭제', Object.assign({ why: '반복 일정 변경 (회차 줄임)' }, tag))]) } });
    });
    ok.slice(move.length).forEach(function (d2, i) {
      ops.push({ op: 'put', id: 'B' + Date.now().toString(36) + 'r' + i.toString(36) + Math.floor(Math.random() * 1e5).toString(36), data: Object.assign({ date: d2, series: b.series, by: who.slot, at: now, log: [log('등록', Object.assign({}, tag, schedPastB_(d2, base) ? { past: true } : {}))] }, base) });
    });
    applyOps_('bookings', ops); bumpCols_(['bookings']);
    return Object.assign(res, { n: ops.length });
  }
  if (act === 'del' || (act === 'cancel' && req.how !== 'noshow')) {   // 삭제(잘못 넣은 일정) · 사전 취소 (회원앱에 '취소' 알림)
    const b = mineB(String(req.id || '')), rows = rowsOf(b);
    if (rows.some(function (x) { return schedClosed_(x.date); })) throw new Error('CLOSED');
    if (rows.length > 1 && rows.some(function (x) { return schedDone_(x); })) throw new Error('LOGGED_IN_SERIES');
    const kind = act === 'cancel' ? 'cancel' : 'del', rs = schedReason_(req, b), why = rs.why;
    const extra = kind === 'cancel' ? Object.assign({}, rs.code ? { code: rs.code } : {}, rs.ref ? { ref: rs.ref } : {}, rs.makeup ? { makeup: true } : {}) : {};   // [12-20] 사유 코드·참조·보강 필요
    applyOps_('bookings', rows.map(function (x) { return { op: 'patch', id: x._id, data: { del: Object.assign({ at: now, by: who.slot, kind: kind, why: why }, extra), log: (x.log || []).concat([log(kind === 'cancel' ? '취소' : '삭제', Object.assign(why ? { why: why } : {}, extra.code ? { code: extra.code } : {}))]) } }; })); bumpCols_(['bookings']);
    return { ok: true, n: rows.length };   // 저장한 수업일지는 그대로예요
  }
  if (act === 'cancel') {   // 당일 취소·노쇼 (하나로): 수강권 차감·급여 인정을 각각 골라서 수업일지로 남겨요
    const b = mineB(String(req.id || ''));
    if (b.state === '노쇼') return { ok: true, already: true, lessonId: b.lessonId || '' };
    if (schedType_(b) === '개인일정') throw new Error('BAD_TYPE');
    if (b.date > today_()) throw new Error('NOT_YET');
    const use = req.use === '차감' ? '차감' : '미차감', salary = req.salary === '인정' ? '인정' : '제외', rs = schedReason_(req, b), why = rs.why, text = [rs.code, why].filter(String).join(' · ') || schedRefText_(rs.ref);
    var lessonId = '';
    if (b.clientId) {
      if (schedLogOf_(b)) throw new Error('DUP_DATE');
      const r = lessonComplete_({ clientId: b.clientId, reqId: 'bk' + b._id, bk: b._id, rec: { date: b.date, kind: SCHED_KIND_[schedType_(b)] || '정규 PT', status: '당일 취소·노쇼', use: use, salary: salary, reason: text } }, who);
      lessonId = r.id;
    }
    applyOps_('bookings', [{ op: 'patch', id: b._id, data: { state: '노쇼', lessonId: lessonId, use: use, salary: salary, reason: Object.assign({ at: now, by: who.slot, code: rs.code, why: why }, rs.ref ? { ref: rs.ref } : {}, rs.makeup ? { makeup: true } : {}), log: (b.log || []).concat([log('당일 취소·노쇼', Object.assign({ use: use, salary: salary, why: why }, rs.code ? { code: rs.code } : {}))]) } }]); bumpCols_(['bookings']);
    return { ok: true, lessonId: lessonId, use: use, salary: salary };
  }
  if (act === 'offAdd') {
    const c = req.c === 'all' ? 'all' : who.slot; if (c === 'all') adminOnly_(who);
    const start = String(req.start || ''), end = String(req.end || '');
    if (!isDate_(start) || !isDate_(end) || end < start || start < today_()) throw new Error('BAD_DATE');
    if (ctx.agenda.some(function (x) { return x.kind === 'off' && x.c === c && x.start <= end && start <= x.end; })) throw new Error('OFF_OVERLAP');
    const hit = ctx.bookings.filter(function (b) { return (c === 'all' || b.coach === c) && start <= b.date && b.date <= end && !schedDone_(b); }).length;
    const id = 'O' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    teamSave_('agenda', id, { kind: 'off', c: c, start: start, end: end, label: String(req.label || '').trim().slice(0, 24), by: who.slot, at: now });
    return { ok: true, id: id, adjust: hit };   // 이미 잡힌 예약은 지우지 않고 '일정 조정 필요'로 보여요
  }
  if (act === 'meetAdd') {
    adminOnly_(who);
    const date = String(req.date || ''), len = intIn_(req.len, 15, 840), a = schedMin_(req.time), e = a + len, h = schedHoursOf_(date);
    if (!isDate_(date) || date < today_()) throw new Error('BAD_DATE');
    if (a < schedMin_(h[0]) || e > schedMin_(h[1])) throw new Error('OUT_OF_HOURS');
    const busy = teamCodes_().filter(function (c) { return !staffRow_(c).stopped && slotActive_(c); }).filter(function (c) {
      return !!schedOff_(c, date, ctx.agenda) || ctx.bookings.some(function (b) { return b.coach === c && b.date === date && a < schedMin_(b.time) + Number(b.len) && e > schedMin_(b.time); });
    }).concat(ctx.agenda.some(function (m) { return m.kind === 'meet' && m.date === date && a < schedMin_(m.time) + m.len && e > schedMin_(m.time); }) ? ['meet'] : []);
    if (busy.length) return { ok: false, error: 'CONFLICT', busy: busy.map(function (c) { return c === 'meet' ? '다른 회의' : staffRow_(c).alias; }) };
    const id = 'M' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    teamSave_('agenda', id, { kind: 'meet', date: date, time: String(req.time), len: len, label: String(req.label || '센터 회의').trim().slice(0, 40), by: who.slot, at: now });
    return { ok: true, id: id };
  }
  if (act === 'agendaDel') {   // 휴무 해제·회의 삭제
    const x = ctx.agenda.filter(function (r) { return r._id === String(req.id || ''); })[0]; if (!x) throw new Error('NOT_FOUND');
    if (who.role !== 'admin' && !(x.kind === 'off' && x.c === who.slot)) throw new Error('FORBIDDEN');
    applyOps_('agenda', [{ op: 'patch', id: x._id, data: { del: { at: now, by: who.slot } } }]); bumpCols_(['agenda']);
    return { ok: true };
  }
  if (act === 'hours') {
    adminOnly_(who);
    const pair = function (v) { if (!Array.isArray(v) || v.length !== 2 || schedMin_(v[0]) >= schedMin_(v[1])) throw new Error('BAD_TIME'); return [String(v[0]), String(v[1])]; };
    teamSave_('agenda', 'hours', { kind: 'hours', wk: pair(req.wk), we: pair(req.we), by: who.slot, at: now });
    return { ok: true };
  }
  throw new Error('BAD_OP');
}
/* 화면에 보내는 스케줄: 예약은 최근 6주 ~ 앞으로 120일 (그 밖은 act:'range' 로). 노쇼 처리한 일정도 기록으로 보여요 */
function schedView_(who) {
  const t = today_(), from = addDay_(t, -SCHED_PAST_), to = addDay_(t, SCHED_AHEAD_);
  return { from: from, to: to, hours: schedHours_(), types: SCHED_TYPES_, reasons: SCHED_REASONS_, cancels: schedCancels_(from, to, who), bookings: schedLive_('bookings').filter(function (b) { return b.date >= from && b.date <= to; }).map(function (b) { return schedOut_(b, who); }), agenda: schedLive_('agenda').filter(function (x) { return (x.kind === 'off' ? x.end : x.date) >= from; }) };
}
function schedOut_(b, who) {   // 대표·일정 강사·담당 강사 = 전체, 다른 강사 = 시간표에 필요한 것만 (개인일정은 제목·메모 없이)
  const type = schedType_(b);
  const sp = b.span && schedSpans_()[b.span];
  if (schedCanEdit_(b, who)) return Object.assign({}, b, { type: type, name: b.leadId && !b.clientId ? schedLeadName_(b.leadId) : undefined }, sp ? { spanFrom: sp.from, spanTo: sp.to, spanN: sp.n } : {});
  const base = { _id: b._id, type: type, coach: b.coach, gen: b.gen, date: b.date, time: b.time, len: b.len, series: b.series ? 1 : '', state: b.state || '' };
  if (type === '개인일정') return b.allDay ? Object.assign(base, { allDay: true }) : base;
  const n = schedOwners_().n[b.clientId];
  return Object.assign(base, { clientId: b.clientId, leadId: b.leadId || '', name: n != null ? n : b.leadId ? schedLeadName_(b.leadId) : '' });
}
/* [12-20] 사전 취소한 예약 (사유 보기용, 시간표·겹침·정산 계산에는 안 들어가요). 대표·일정 강사·담당 강사만 */
function schedCancels_(from, to, who) {
  return crow_('bookings').filter(function (b) { return b.del && b.del.kind === 'cancel' && b.date >= from && b.date <= to && schedCanEdit_(b, who); }).map(function (b) { return schedOut_(b, who); });
}
function schedLeadName_(id) { const l = schedOwners_().l[id]; return l ? l.name : ''; }
function schedRange_(req, who) {
  const from = String(req.from || ''), to = String(req.to || '');
  if (!isDate_(from) || !isDate_(to) || to < from || Date.parse(to) - Date.parse(from) > 93 * 86400000) throw new Error('BAD_DATE');
  return { ok: true, from: from, to: to, cancels: schedCancels_(from, to, who), bookings: schedLive_('bookings').filter(function (b) { return b.date >= from && b.date <= to; }).map(function (b) { return schedOut_(b, who); }) };
}
/* 회원앱: 다음 수업 1건 + 앞으로의 예약 전체 + 최근 30일 예약 변경·취소 알림 (휴무일·기록 완료·노쇼 처리된 예약은 빼요) */
function schedMember_(cid) {
  const t = today_(), ag = schedLive_('agenda'), out = function (b) { return { id: b._id, date: b.date, time: b.time, end: schedClock_(schedMin_(b.time) + Number(b.len)), len: Number(b.len), type: schedType_(b), coach: staffRow_(b.coach).alias }; };
  const list = schedLive_('bookings').filter(function (x) { return x.clientId === cid && x.date >= t && !schedOff_(x.coach, x.date, ag) && !schedDone_(x); }).sort(function (a, b) { return (a.date + a.time).localeCompare(b.date + b.time); }).map(out);
  const since = new Date(Date.now() - 30 * 86400000).toISOString(), events = [];
  crow_('bookings').filter(function (x) { return x.clientId === cid; }).forEach(function (b) {
    if (b.del && b.del.kind === 'cancel' && b.del.at >= since) events.push({ at: b.del.at, kind: '취소', id: b._id, date: b.date, time: b.time, text: b.date + ' ' + b.time + ' 수업이 취소됐어요' });
    (b.log || []).forEach(function (l) { if (l.act === '변경' && l.moved && l.at >= since && !b.del) events.push({ at: l.at, kind: '변경', id: b._id, date: b.date, time: b.time, text: String(l.from || '').split(' ').slice(0, 2).join(' ') + ' 수업이 ' + b.date + ' ' + b.time + '로 바뀌었어요' }); });
  });
  events.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return { next: list[0] || null, list: list.slice(0, 60), events: events.slice(0, 20) };
}
function schedNext_(cid) { return schedMember_(cid).next; }
/* 담당 강사 이관: mode 'move' = 오늘 이후 예약도 새 담당 강사에게 (겹치면 adjust 표시) · 'keep' = 기존 강사 일정 그대로 · 'adjust' = 그대로 두고 '일정 조정 필요' 표시. 지난 수업·정산 기록은 바꾸지 않아요 */
function schedTransfer_(cid, to, who, mode) {
  if (mode === 'keep') return 0;
  const t = today_(), ctx = { bookings: schedLive_('bookings'), agenda: schedLive_('agenda') }, ops = [];
  ctx.bookings.filter(function (b) { return b.clientId === cid && b.date >= t && b.coach !== to && !schedDone_(b); }).forEach(function (b) {
    if (mode === 'adjust') { ops.push({ op: 'patch', id: b._id, data: { adjust: '담당 이관 · 일정 조정 필요', log: (b.log || []).concat([passLog_(who, '담당 이관 · 조정 필요', { to: to })]) } }); return; }
    const nb = Object.assign({}, b, { coach: to, gen: staffRow_(to).gen }), ig = {}; ig[b._id] = 1;
    const why = schedConflict_(nb, ig, ctx);
    ops.push({ op: 'patch', id: b._id, data: { coach: to, gen: nb.gen, adjust: why ? '담당 이관 · ' + why : null, log: (b.log || []).concat([passLog_(who, '담당 이관', { from: b.coach, to: to })]) } });
    ctx.bookings = ctx.bookings.map(function (x) { return x._id === b._id ? nb : x; });
  });
  if (ops.length) { applyOps_('bookings', ops); bumpCols_(['bookings']); }
  return ops.length;
}
/* 상담 회원 → 정식 회원 전환: 그 상담 회원의 체험 일정도 새 회원으로 이어져요 */
function schedLeadConverted_(leadId, cid) {
  const ops = crow_('bookings').filter(function (b) { return b.leadId === leadId && !b.clientId; }).map(function (b) { return { op: 'patch', id: b._id, data: { clientId: cid } }; });
  if (ops.length) { applyOps_('bookings', ops); bumpCols_(['bookings']); }
  return ops.length;
}

/* ── [12-18 진우님] 강사 모바일: 검사일별 [결과] — 작성 중(임시저장)이어도 강사는 결과를 봐요 ──
   계산은 회원앱과 같은 함수(MemberApp.gs maScore_·maCompare_·maRunSnap_)예요. 비교 대상 = 회원앱에 보이는 완료한 검사 + 이 검사.
   회원앱 반영은 검사지의 [검사 완료]로만 해요(발행 버튼 없음). 담당 강사·대표만 볼 수 있어요. */
function texName_(r) { if (!r) return ''; if (r.examinerSlot && SLOTS[r.examinerSlot]) return slotName_(r.examinerSlot); return String(r.examiner || ''); }
function teamExamOne_(req, who) {
  const c = lessonOwned_(String(req.cid || ''), who), id = String(req.id || '');
  const r = crow_('assessments').filter(function (a) { return a._id === id && a.clientId === c._id; })[0];
  if (!r || !MA_ISO_.test(String(r.date || ''))) throw new Error('NOT_FOUND');
  const C = bogCalc_(), type = memberType_(c), S = maStates_(c._id);
  const base = { ok: true, cid: c._id, id: r._id, date: String(r.date), today: today_(), type: type, examiner: texName_(r) };
  if (req.kind === 'cardio') {
    const done = maDoneRun_(c, S).filter(function (a) { return a._id !== r._id; }), k = C.calc(r, C.P);
    const snap = r.runTest && C.RUN_TESTS[r.runTest] ? maRunSnap_(r, k, k.runAdult ? true : maYouthCmp_(S, r), C, done) : null;
    if (snap) snap.examiner = base.examiner;
    const trend = [];
    maByDate_(done.filter(function (a) { return a.date < r.date; }).concat([r])).forEach(function (a) { var kk; try { kk = C.calc(a, C.P); } catch (e) { return; } const T = C.RUN_TESTS[a.runTest]; if (!T) return; const v = T.mode === 'time' ? kk.runTimeSec : kk.runDist; if (v === null || v === undefined || !isFinite(v) || kk.runVo2 === null || kk.runVo2 === undefined) return; trend.push({ date: String(a.date), t: String(a.runTest), v: Math.round(v) }); });
    const last = maByDate_(maDoneRun_(c, S)).pop();
    return Object.assign(base, { kind: 'cardio', result: snap, why: snap ? '' : String(k.runWhyNull || '기록이 범위를 벗어났어요'), cardio: trend, st: maRState_(r, S), memberDate: last ? String(last.date) : '' });
  }
  const scored = [];
  maByDate_(maDoneFunc_(c, '9999-12-31', S).filter(function (a) { return a._id !== r._id && a.date < r.date; })).forEach(function (a) { const sc = maScore_(type, a, C); if (sc) scored.push({ id: a._id, date: String(a.date), s: sc, examiner: texName_(a) }); });
  scored.push({ id: r._id, date: String(r.date), s: maScore_(type, r, C) || {}, examiner: base.examiner });
  return Object.assign(base, { kind: 'assess', assess: maCompare_(type, scored), st: maFState_(r, S) });
}
