/* [새 Firebase 서버 전용] 회원앱 이용 권한 (수강권 상태와 연동) — 12-17 진우님 정책
   notify.js 다음에 실행돼요. 원본 .gs 는 고치지 않아요. 판단은 모두 서버에서 하고, TEAM PC·모바일·회원앱이 같은 결과를 받아요.

   상태(st)            회원앱            정기 알림
   active  수강 중       정상              전부
   upcoming 예정 수강권  정상              전부
   nopass  수강권 없음   정상(과제 관리)    전부      ← 기존 회원(수강권 이관 전)도 여기라서 일괄 정지되지 않아요
   allowed 대표 허용     정상              전부
   lead    상담·체험     이용 안 함         없음      (12-17 진우님: 정식 회원만 회원앱. 회원번호 발급도 막아요. 정식 전환하면 같은 기록으로 발급·이용)
   hold    홀딩          정상              과제만
   grace   종료 유예     조회만(새 입력 X)   없음 (즉시 알림은 수업일지·답장만)
   expired 유예 지남     정지              없음
   refunded 환불 완료    정지              없음
   manual  대표 정지     정지              없음  (재등록해도 대표가 풀 때까지)
   기록: 회원별 appstate 문서 { clientId, stop:{on,why,by,at}, allow, graceUntil, graceFor, notify, st, log:[{at,from,to,why,by}] } (회원 데이터·회원번호는 지우지 않아요)
   유예 종료일 직접 지정 (12-21 진우님): 대표가 정한 graceUntil 은 그때의 수강 종료일(graceFor)에 묶여요.
     같은 종료일이면 기본(종료 + 센터 유예일)보다 앞당기거나 늦출 수 있고, 유예가 끝나 자동 정지된 회원도 다시 유예로 열 수 있어요.
     재등록 뒤 다시 끝나면(종료일이 바뀌면) 예전 지정은 쓰지 않고 기본 유예가 새로 적용돼요.
     graceFor 없는 예전 기록은 예전처럼 '기본보다 늦을 때만' 연장으로 써요. 환불 완료·대표 정지는 이 기능으로 풀지 않아요(각자 해제 절차). */

var ACC_LIVE_ = NOTIFY_LIVE_;
var ACC_GRACE_OPTS_ = [0, 3, 7, 14, 30];
var ACC_LABEL_ = { active: '이용 중', upcoming: '이용 예정', nopass: '이용 중 (수강권 없음)', allowed: '이용 중 (대표 허용)', lead: '상담 회원', hold: '홀딩 중', grace: '종료 유예', expired: '정지 (유예 종료)', refunded: '정지 (환불 완료)', manual: '정지 (대표)' };
var ACC_BLOCKED_ = { expired: 1, refunded: 1, manual: 1, lead: 1 };
var ACC_FULL_ = { active: 1, upcoming: 1, nopass: 1, allowed: 1 };   // 정기 알림 전부
var ACC_TASKONLY_ = { hold: 1 };                                     // 과제 알림만

function appRow_(cid) { return rows_('appstate').filter(function (r) { return r._id === cid; })[0] || null; }
function graceDays_() { const g = Number((notifyCfg_() || {}).grace); return ACC_GRACE_OPTS_.indexOf(g) >= 0 ? g : 7; }

// 수강권이 끝난 날 (소진 = 마지막 차감 수업일, 만료 = 만료일, 중단·환불 = 중단일)
function passEndDate_(p, u, trById) {
  if (p.stop) return String(p.stop.date || '');
  if (u.state === '소진') { var last = ''; (u.ids || []).forEach(function (id) { const t = trById[id]; if (t && t.date > last) last = t.date; }); return last || String(u.aEnd || ''); }
  return String(u.aEnd || p.end || '');
}

function accessOf_(cid, today) {
  today = today || today_();
  const c = rows_('clients').filter(function (r) { return r._id === cid; })[0];
  const a = appRow_(cid) || {}, out = function (st, x) { return Object.assign({ st: st, label: ACC_LABEL_[st], blocked: !!ACC_BLOCKED_[st], notify: a.notify !== false }, x || {}); };
  if (!c) return out('expired', { why: 'NO_CLIENT' });
  if (a.stop && a.stop.on) return out('manual', { why: a.stop.why || '' });
  if (c.heldAsLead) return out('lead');
  const mine = rows_('passes').filter(function (p) { return p.clientId === cid; });
  if (!mine.length) return out('nopass');
  const pl = planOf_(cid), st = function (p) { return (pl.by[p._id] || {}).state; };
  if (mine.some(function (p) { return st(p) === '이용 중'; })) return out('active');
  if (mine.some(function (p) { return st(p) === '홀딩 중'; })) return out('hold');
  if (mine.some(function (p) { return st(p) === '예정'; })) return out('upcoming');
  // 모두 끝남: 가장 늦게 끝난 수강권 기준
  const tr = {}; rows_('training').forEach(function (r) { if (r.clientId === cid) tr[r._id] = r; });
  var lastP = null, end = '';
  mine.forEach(function (p) { const d = passEndDate_(p, pl.by[p._id] || {}, tr); if (d >= end) { end = d; lastP = p; } });
  const refunded = lastP && st(lastP) === '환불', wait = mine.some(function (p) { return p.stop && p.stop.status === '대기'; });
  if (a.allow) return out('allowed', { end: end });
  if (refunded && !wait) return out('refunded', { end: end });
  const graceAuto = addDays_(end || today, graceDays_());
  var graceEnd = graceAuto, graceSet = false;
  if (a.graceUntil && isDate_(a.graceUntil)) {
    if (a.graceFor) { if (a.graceFor === end) { graceEnd = a.graceUntil; graceSet = true; } }   // 대표 지정 (같은 수강 종료일에만)
    else if (a.graceUntil > graceEnd) { graceEnd = a.graceUntil; graceSet = true; }               // 예전 연장 기록
  }
  if (wait) return out('grace', { end: end, graceEnd: '', graceAuto: graceAuto, refundWait: true });   // 환불 요청 중: 대표가 완료할 때까지 정지하지 않아요 (조회만)
  if (today <= graceEnd) return out('grace', { end: end, graceEnd: graceEnd, graceAuto: graceAuto, graceSet: graceSet });
  return out('expired', { end: end, graceEnd: graceEnd, graceAuto: graceAuto, graceSet: graceSet });
}
// 정기 알림 허용: kind = task | cond | remind
function accessRegularOk_(cid, kind) {
  const a = accessOf_(cid);
  if (a.blocked || !a.notify) return false;
  if (ACC_FULL_[a.st]) return true;
  if (ACC_TASKONLY_[a.st]) return kind === 'task';
  return false;
}
function accessEventOk_(cid) { return !accessOf_(cid).blocked; }

// 상태가 바뀌었으면 이력에 남겨요 (자동 정지·재활성화·수동 변경). by = 'auto' 또는 강사 자리
function accessTrack_(cid, why, by) {
  if (!ACC_LIVE_ || !cid || cid === '_none') return null;
  const cur = accessOf_(cid), row = appRow_(cid);
  const prev = row ? String(row.st || '') : '';
  if (prev === cur.st) return cur;
  if (!row && ACC_FULL_[cur.st]) return cur;   // 처음 보는 정상 회원은 문서를 만들지 않아요 (이전 직후 쓰기 폭주 방지)
  const log = ((row && row.log) || []).concat([{ at: new Date().toISOString(), from: prev, to: cur.st, why: String(why || '').slice(0, 100), by: by || 'auto' }]).slice(-50);
  NOTIFY_APPLY0_('appstate', [{ op: 'put', id: cid, data: Object.assign({}, row || {}, { clientId: cid, st: cur.st, log: log }, row ? {} : { notify: true }) }].map(function (o) { delete o.data._id; return o; }));
  bumpCols_(['appstate']);
  return cur;
}
// 매일 0시: 유예가 끝난 회원 등 자동 변경을 이력에 남겨요
function accessSweep_() {
  const out = { changed: 0 };
  rows_('clients').forEach(function (c) {
    const row = appRow_(c._id); if (!row && !rows_('passes').some(function (p) { return p.clientId === c._id; })) return;
    const before = row ? row.st : '', a = accessTrack_(c._id, '자동 (날짜 변경)', 'auto');
    if (a && a.st !== before) out.changed++;
  });
  return out;
}

/* ── 수강권·수업 저장 뒤 상태 다시 보기 (재등록 → 즉시 재활성화, 환불 완료 → 즉시 정지, 마지막 수업 → 유예 시작) ── */
var ACC_APPLY0_ = applyOps_;
applyOps_ = function (col, ops) {
  const res = ACC_APPLY0_(col, ops);
  if (ACC_LIVE_ && (col === 'passes' || col === 'training') && ops && ops.length) {
    const cids = {};
    ops.forEach(function (o) { const d = (o.data && o.data.clientId) || ''; if (d) cids[d] = 1; else { const r = rows_(col).filter(function (x) { return x._id === o.id; })[0]; if (r && r.clientId) cids[r.clientId] = 1; } });
    Object.keys(cids).forEach(function (cid) {
      try { PLANS_ = null; accessTrack_(cid, col === 'passes' ? '수강권 변경' : '수업 기록', 'auto'); } catch (e) { Logger.log('access ' + (e && e.message)); }
    });
  }
  return res;
};

/* ── 회원앱 요청 문지기 ── */
var ACC_GRACE_BLOCK_ = { check: 1, daily: 1, pain: 1, cond: 1 };   // 유예 중 막는 것: 새 컨디션·과제 수행·통증·코치에게 메시지
var ACC_CAPI0_ = capi;
capi = function (req) {
  if (!ACC_LIVE_ || !req || typeof req !== 'object') return ACC_CAPI0_(req);
  const op = String(req.op || '');
  if (op === 'login') {
    const r = ACC_CAPI0_(req);
    if (r && r.ok && r.session) { try { const s = parseSession_(r.session), a = accessOf_(s.cid); if (a.blocked) return { ok: false, error: 'APP_STOPPED' }; } catch (e) { /* 아래 요청에서 다시 확인해요 */ } }
    return r;
  }
  if (op === 'logout' || op === 'pmsg') return ACC_CAPI0_(req);
  var c = null; try { c = clientByToken_(req.token); } catch (e) { return ACC_CAPI0_(req); }   // 로그인 문제는 원래 처리대로
  const a = accessOf_(c._id);
  if (a.blocked) return { ok: false, error: 'APP_STOPPED' };   // 정지: 기존 로그인 정보로도 아무것도 열리지 않아요
  if (a.st === 'grace' && ACC_GRACE_BLOCK_[op]) return { ok: false, error: 'APP_GRACE', until: a.graceEnd || '' };
  const r = ACC_CAPI0_(req);
  if (op === 'view' && r && r.ok) r.app = { st: a.st, label: a.label, end: a.end || '', graceEnd: a.graceEnd || '', limited: a.st === 'grace' };
  return r;
};
// 정지된 회원 기기는 알림 문구도 받지 않아요
var ACC_PMSG0_ = pushMsgFor_;
pushMsgFor_ = function (req) {
  if (!ACC_LIVE_) return ACC_PMSG0_(req);
  try { const ep = cleanEndpoint_(req.ep), row = rows_('pushsubs').filter(function (r) { return r._id === subId_(ep); })[0]; if (row && accessOf_(row.clientId).blocked) return { ok: true, none: true }; } catch (e) { /* 원래 처리 */ }
  return ACC_PMSG0_(req);
};

/* ── TEAM: 회원앱 관리 (tapp) ──
   get {clientId} · list (PC 현황) · set {clientId, stop:{on,why}, allow, graceUntil, notify}
   조회·정기 알림 켜기/끄기 = 담당 강사·대표 / 정지·해제·유예 연장·수강권 없이 허용 = 대표만 */
function appView_(cid, withLog) {
  const a = accessOf_(cid), row = appRow_(cid) || {}, cr = rows_('creds').filter(function (r) { return r._id === cid; })[0];
  const v = cr ? Number(cr.v) : null, subs = rows_('pushsubs').filter(function (r) { return r.clientId === cid && Number(r.v) === v; }).length;
  const o = { clientId: cid, st: a.st, label: a.label, blocked: a.blocked, end: a.end || '', graceEnd: a.graceEnd || '', graceAuto: a.graceAuto || '', graceSet: !!a.graceSet,
    graceEditable: (a.st === 'grace' && !a.refundWait) || a.st === 'expired', refundWait: !!a.refundWait,
    memberNo: cr ? String(cr.memberNo || '') : '', lastLogin: cr ? String(cr.last || '') : '', pushDevices: subs, notify: row.notify !== false,
    stop: row.stop && row.stop.on ? { why: row.stop.why || '', at: row.stop.at || '', by: row.stop.by || '' } : null, allow: !!row.allow, graceUntil: row.graceUntil || '' };
  if (withLog) o.log = (row.log || []).slice().reverse();
  return o;
}
function appCan_(who, cid) {
  if (who.role === 'admin') return true;
  const ok = allowedIds_(who); return !ok || !!ok[cid];
}
function teamApp_(req, who) {
  const act = String(req.act || 'get');
  if (act === 'list') {
    const ok = who.role === 'admin' ? null : allowedIds_(who);
    return { ok: true, grace: graceDays_(), list: rows_('clients').filter(function (c) { return (!ok || ok[c._id]) && !c.heldAsLead; }).map(function (c) { return Object.assign({ name: String(c.name || '') }, appView_(c._id, req.log === true)); }) };
  }
  const cid = String(req.clientId || '');
  if (!rows_('clients').some(function (c) { return c._id === cid; })) throw new Error('NOT_FOUND');
  if (!appCan_(who, cid)) throw new Error('FORBIDDEN');
  if (act === 'get') return Object.assign({ ok: true, grace: graceDays_(), admin: who.role === 'admin' }, appView_(cid, true));
  if (act !== 'set') throw new Error('BAD_OP');
  return teamLocked_(function () {
    const row = appRow_(cid) || { clientId: cid, notify: true, log: [] }, now = new Date().toISOString(), notes = [];
    const adminKeys = ['stop', 'allow', 'graceUntil'].filter(function (k) { return req[k] !== undefined; });
    if (adminKeys.length && who.role !== 'admin') throw new Error('FORBIDDEN');
    if (rows_('clients').some(function (c) { return c._id === cid && c.heldAsLead; })) throw new Error('LEAD_NO_APP');   // 상담 회원은 회원앱 관리 대상이 아니에요
    const next = Object.assign({}, row); delete next._id;
    if (req.stop !== undefined) {
      const on = !!(req.stop && req.stop.on), why = String((req.stop && req.stop.why) || '').trim().slice(0, 100);
      if (on && !why) throw new Error('BAD_REQ');
      next.stop = on ? { on: true, why: why, by: who.slot, at: now } : null; notes.push(on ? '대표 정지: ' + why : '대표 정지 해제' + (why ? ': ' + why : ''));
    }
    if (req.allow !== undefined) { next.allow = req.allow === true; notes.push(next.allow ? '수강권 없이 이용 허용' : '수강권 없이 이용 허용 해제'); }
    if (req.graceUntil !== undefined) {
      // 유예 종료일 지정: 유예 중(환불 요청 중 제외)·유예가 끝나 자동 정지된 회원만. 환불 완료·대표 정지는 각자 해제 절차로
      const g = String(req.graceUntil || ''), cur = accessOf_(cid), gwhy = String(req.graceWhy || '').trim().slice(0, 60);
      if (g) {
        if (!isDate_(g) || g < today_()) throw new Error('BAD_DATE');
        if (!((cur.st === 'grace' && !cur.refundWait) || cur.st === 'expired')) throw new Error('NOT_GRACE');
        if (g === cur.graceEnd && cur.st === 'grace') throw new Error('NO_CHANGE');
        next.graceUntil = g; next.graceFor = cur.end || '';
        notes.push((cur.st === 'expired' ? '유예 재설정 (자동 정지 해제) ~' + g : '유예 종료일 변경 ' + (cur.graceEnd || '-') + ' → ' + g) + (gwhy ? ': ' + gwhy : ''));
      } else {
        if (!row.graceUntil) throw new Error('NO_CHANGE');
        next.graceUntil = ''; next.graceFor = '';
        notes.push('유예 종료일 기본으로 (수강 종료 + ' + graceDays_() + '일)' + (gwhy ? ': ' + gwhy : ''));
      }
    }
    if (req.notify !== undefined) { next.notify = req.notify !== false; notes.push(next.notify ? '정기 알림 켬' : '정기 알림 끔'); }
    if (!notes.length) throw new Error('BAD_REQ');
    const before = accessOf_(cid).st;
    NOTIFY_APPLY0_('appstate', [{ op: 'put', id: cid, data: Object.assign(next, { clientId: cid }) }]); bumpCols_(['appstate']);
    const after = accessOf_(cid);
    next.st = after.st;
    next.log = (row.log || []).concat([{ at: now, from: before, to: after.st, why: notes.join(' · '), by: who.slot }]).slice(-50);
    NOTIFY_APPLY0_('appstate', [{ op: 'put', id: cid, data: next }]); bumpCols_(['appstate']);
    return Object.assign({ ok: true, grace: graceDays_(), admin: who.role === 'admin' }, appView_(cid, true));
  });
}
TEAM_OPS_.tapp = 1;
var ACC_TOP0_ = teamOp_;
teamOp_ = function (req, who) {
  if (req.op === 'tapp') { if (!ACC_LIVE_) throw new Error('BAD_OP'); return teamApp_(req, who); }
  return ACC_TOP0_(req, who);
};

/* 상담 회원(체험)은 회원번호를 발급하지 않아요 (정식 회원으로 전환한 뒤 발급) */
var ACC_CRED0_ = cred_;
cred_ = function (req, who) {
  if (ACC_LIVE_ && /^(issue|reset)$/.test(String(req && req.act || ''))) {
    const c = rows_('clients').filter(function (r) { return r._id === String(req.clientId || ''); })[0];
    if (c && c.heldAsLead) throw new Error('LEAD_NO_APP');
  }
  return ACC_CRED0_(req, who);
};
