/* [새 Firebase 서버 전용] 회원앱 알림: 앱 내부 알림함(inbox) + 앱 푸시
   .gs 파일과 store-override.js 다음에 실행돼요. 원본 .gs 는 고치지 않고 저장 함수(applyOps_)를 감싸서 '무슨 일이 생겼는지'를 알아내요.
   Apps Script(예전 서버)에서는 이 파일을 쓰지 않아요.

   즉시 알림: 수업일지 도착 · 코치님 답장 · 수업 예약 등록/변경/취소 · 수강권 신규 등록/재등록 · 기능평가 발행 · 결과 리포트 발행
   정기 알림 (한국 시각, 매시 정각 서버가 깨어나 설정 시각과 맞으면):
     오늘의 과제 (기본 08시, 오늘 과제가 있는 회원) · 컨디션 (기본 20시, 오늘 컨디션을 안 쓴 회원) · 수업 전날 안내 (기본 18시, 내일 예약이 있는 회원)
   공통: 같은 알림은 한 번만(알림함 문서 ID = 회원~알림 열쇠) · 푸시는 알림을 켠(동의한) 기기에만 · 정기 알림(과제·컨디션)은 수강 종료·환불 회원 제외
         알림을 누르면 그 화면으로(go) · 알림함에 기록·미확인 표시 · 대표가 설정(tnotify)에서 시각·켜기/끄기 변경
   푸시는 '깨우기 신호'만 보내고, 회원 폰이 pmsg 로 알림함의 새 항목을 가져가 보여 줘요. 신호는 저장이 끝난 뒤에 보내요(__pushLater). */

var NOTIFY_DEF_ = {
  task: { on: true, hour: 8 }, cond: { on: true, hour: 20 }, remind: { on: true, hour: 18 },
  lesson: { on: true }, reply: { on: true }, booking: { on: true }, pass: { on: true }, report: { on: true }
};
var NOTIFY_KINDS_ = Object.keys(NOTIFY_DEF_);
var NOTIFY_LIVE_ = typeof __pushLater === 'function';   // 새 서버에서만 켜져요

function notifyCfg_() {
  const s = rows_('settings').filter(function (x) { return x._id === 'notify'; })[0] || {}, out = {};
  NOTIFY_KINDS_.forEach(function (k) {
    const d = NOTIFY_DEF_[k], v = s[k] || {};
    out[k] = { on: v.on == null ? d.on : v.on === true };
    if ('hour' in d) { const h = Number(v.hour); out[k].hour = v.hour != null && h >= 0 && h <= 23 && h === Math.floor(h) ? h : d.hour; }
  });
  out.grace = [0, 3, 7, 14, 30].indexOf(Number(s.grace)) >= 0 ? Number(s.grace) : 7;   // 수강 종료 유예기간(일). 바디오프짐 기본 7일
  return out;
}
function notifyCfgSave_(req) {
  const cur = notifyCfg_(), next = {}, inp = req.cfg || {};
  NOTIFY_KINDS_.forEach(function (k) {
    const v = inp[k] || {}, c = cur[k];
    next[k] = { on: v.on == null ? c.on : v.on === true };
    if ('hour' in c) {
      const h = v.hour == null ? c.hour : Number(v.hour);
      if (!(h >= 0 && h <= 23 && h === Math.floor(h))) throw new Error('BAD_VALUE');
      next[k].hour = h;
    }
  });
  next.grace = inp.grace == null ? cur.grace : Number(inp.grace);
  if ([0, 3, 7, 14, 30].indexOf(next.grace) < 0) throw new Error('BAD_VALUE');
  NOTIFY_APPLY0_('settings', [{ op: 'put', id: 'notify', data: Object.assign({ at: new Date().toISOString() }, next) }]); bumpCols_(['settings']);
  return { ok: true, cfg: next };
}

/* ── 문구 ── */
var WD_ = ['일', '월', '화', '수', '목', '금', '토'];
function nDate_(d) { const x = new Date(d + 'T00:00:00Z'); return (x.getUTCMonth() + 1) + '월 ' + x.getUTCDate() + '일(' + WD_[x.getUTCDay()] + ')'; }
function nTime_(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); if (!m) return String(t || '');
  const h = Number(m[1]), mm = m[2], ap = h < 12 ? '오전' : '오후', h12 = h % 12 === 0 ? 12 : h % 12;
  return ap + ' ' + h12 + '시' + (mm !== '00' ? ' ' + Number(mm) + '분' : '');
}
function nCoach_(slot) { try { const s = staffRow_(slot); return String(s.alias || s.defName || slotName_(slot) || ''); } catch (e) { return ''; } }
function nClip_(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

/* ── 알림함에 넣기 (+ 푸시 예약) ── key 가 같으면 다시 넣지 않아요 */
var NOTIFY_SEEN_ = {};
function inboxAdd_(cid, kind, key, title, body, go) {
  if (!NOTIFY_LIVE_ || !cid || cid === '_none') return false;
  if (typeof accessOf_ === 'function') {   // 발송 직전 이용 상태 다시 확인
    if (kind === 'pass') PLANS_ = null;      // 재등록 직후엔 새 수강권 기준으로
    const ac = accessOf_(cid);
    if (ac.blocked) return false;            // 정지·상담 회원: 알림함·푸시 모두 멈춰요
    if (ac.st === 'grace' && kind !== 'lesson' && kind !== 'reply') return false;   // 유예 중: 수업일지·답장 알림만
  }
  const id = cid + '~' + key;
  if (NOTIFY_SEEN_[id]) return false;
  if (rows_('inbox').some(function (r) { return r._id === id; })) { NOTIFY_SEEN_[id] = 1; return false; }
  NOTIFY_SEEN_[id] = 1;
  const now = new Date().toISOString();
  NOTIFY_APPLY0_('inbox', [{ op: 'put', id: id, data: { clientId: cid, kind: kind, title: nClip_(title, 80), body: nClip_(body, 160), go: go || null, at: now, date: today_(), read: '' } }]);
  bumpCols_(['inbox']);
  notifyPush_(cid, id);
  return true;
}
// 알림을 켠 기기에만 깨우기 신호 (저장이 끝난 뒤 서버가 보내요)
var NOTIFY_AUTH_ = {};
function notifyPush_(cid, inboxId) {
  if (!pushReady_() || /example\.com/.test(PUSH.subject) || !PUSH.subject) return 0;
  const v = credV_(cid);
  const subs = rows_('pushsubs').filter(function (r) { return r.clientId === cid && Number(r.v) === v; });
  if (!subs.length) return 0;
  const k = vapidKeys_();
  const reqs = subs.map(function (r) {
    const aud = /^(https:\/\/[^\/]+)\//.exec(r.ep)[1];
    if (!NOTIFY_AUTH_[aud]) NOTIFY_AUTH_[aud] = vapidAuth_(r.ep, k);
    return { url: r.ep, sub: r._id, key: inboxId, headers: { Authorization: NOTIFY_AUTH_[aud], TTL: String(PUSH.ttl), Urgency: 'normal' } };
  });
  __pushLater(reqs);
  return reqs.length;
}
function hasPushSub_(cid) { const v = credV_(cid); return rows_('pushsubs').some(function (r) { return r.clientId === cid && Number(r.v) === v; }); }
// 앱을 지웠거나 알림을 끈 기기(404·410)는 등록을 지워요 (서버가 발송 결과를 보고 불러요)
function notifyGone_(ids) {
  const set = {}; (ids || []).forEach(function (i) { set[i] = 1; });
  const ops = rows_('pushsubs').filter(function (r) { return set[r._id]; }).map(function (r) { return { op: 'del', id: r._id }; });
  if (ops.length) { NOTIFY_APPLY0_('pushsubs', ops); bumpCols_(['pushsubs']); }
  return ops.length;
}

/* ── 저장을 지켜보다가 즉시 알림 ── */
var NOTIFY_APPLY0_ = applyOps_;
var NOTIFY_WATCH_ = { lessonpub: 1, msgs: 1, bookings: 1, passes: 1, apub: 1, reports: 1 };
applyOps_ = function (col, ops) {
  var before = null;
  if (NOTIFY_LIVE_ && NOTIFY_WATCH_[col] && ops && ops.length) {
    const want = {}; ops.forEach(function (o) { want[o.id] = 1; });
    before = {}; rows_(col).forEach(function (r) { if (want[r._id]) before[r._id] = r; });
  }
  const res = NOTIFY_APPLY0_(col, ops);
  if (before) {
    try { notifyScan_(col, ops, before); } catch (e) { Logger.log('notify ' + col + ' ' + (e && e.message)); }
  }
  return res;
};
function nAfter_(o, b) {
  if (o.op === 'del') return null;
  if (o.op === 'put') return Object.assign({ _id: o.id }, o.data || {});
  if (!b) return null;
  const x = Object.assign({}, b); Object.keys(o.data || {}).forEach(function (k) { if (o.data[k] === null) delete x[k]; else x[k] = o.data[k]; });
  return x;
}
function notifyScan_(col, ops, before) {
  const cfg = notifyCfg_(), bk = {};   // 예약은 회원·종류별로 모아서 한 번에 (반복 예약 20건 → 알림 1개)
  ops.forEach(function (o) {
    const b = before[o.id] || null, a = nAfter_(o, b);
    if (col === 'lessonpub' && cfg.lesson.on && !b && a && a.clientId) {
      const tr = rows_('training').filter(function (r) { return r._id === o.id; })[0];
      inboxAdd_(a.clientId, 'lesson', 'lesson~' + o.id, '📒 수업일지가 도착했어요', (tr && tr.date ? nDate_(tr.date) + ' ' : '') + '수업일지를 확인해 주세요.', { v: 'lesson', id: o.id });
    }
    if (col === 'msgs' && cfg.reply.on && a && a.clientId && String(a.reply || '').trim() && String(a.reply || '') !== String((b && b.reply) || '')) {
      inboxAdd_(a.clientId, 'reply', 'reply~' + o.id + '~' + (a.replyAt || ''), '💬 코치님 답장이 도착했어요', a.reply, { v: 'msg', id: o.id, date: a.date || '' });
    }
    if (col === 'passes' && cfg.pass.on && !b && a && a.clientId && !((a.log || [])[0] && a.log[0].act === 'migrate')) {   // 기존 수강권 이관 등록은 알리지 않아요
      const again = rows_('passes').some(function (p) { return p.clientId === a.clientId && p._id !== o.id; });
      inboxAdd_(a.clientId, 'pass', 'pass~' + o.id, again ? '🎫 수강권이 재등록됐어요' : '🎫 수강권이 등록됐어요', 'PT ' + Number(a.regular || 0) + '회' + (Number(a.service) ? ' + 서비스 ' + Number(a.service) + '회' : '') + (a.start ? ' · ' + nDate_(a.start) + ' 시작' : '') + ' 수강권을 확인해 주세요.', { v: 'pass', id: o.id });
    }
    if ((col === 'apub' || col === 'reports') && cfg.report.on && a && a.clientId && (!b || String(a.at || '') !== String(b.at || ''))) {
      const isA = col === 'apub';
      inboxAdd_(a.clientId, 'report', col + '~' + o.id + '~' + String(a.at || ''), isA ? '📊 기능평가 결과가 나왔어요' : '📄 결과 리포트가 도착했어요', isA ? '기능평가 결과를 확인해 주세요.' : (nClip_(a.title, 40) || '결과 리포트') + '를 확인해 주세요.', { v: isA ? 'assess' : 'report', id: o.id, title: isA ? '' : nClip_(a.title, 40) });
    }
    if (col === 'bookings' && cfg.booking.on) {
      const x = a || b; if (!x || !x.clientId) return;
      var kind = '';
      if (!b && a && !a.del) kind = 'add';
      else if (b && !b.del && (!a || a.del)) kind = 'cancel';
      else if (b && a && !a.del && (b.date !== a.date || b.time !== a.time)) kind = 'move';
      if (!kind) return;
      const g = x.clientId + '|' + kind; (bk[g] = bk[g] || []).push({ b: b, a: a });
    }
  });
  Object.keys(bk).forEach(function (g) {
    const cid = g.split('|')[0], kind = g.split('|')[1], list = bk[g].sort(function (p, q) { const x = p.a || p.b, y = q.a || q.b; return (x.date + x.time).localeCompare(y.date + y.time); });
    const f = list[0].a || list[0].b, when = nDate_(f.date) + ' ' + nTime_(f.time), coach = nCoach_(f.coach), more = list.length > 1 ? ' 외 ' + (list.length - 1) + '건' : '';
    if (kind === 'add') inboxAdd_(cid, 'booking', 'bk~' + f._id + '~add', '📅 수업 예약이 등록됐어요', when + (coach ? ', ' + coach + ' 강사님' : '') + more + ' 수업이 예약됐어요.', { v: 'booking', id: f._id });
    if (kind === 'cancel') inboxAdd_(cid, 'booking', 'bk~' + f._id + '~cancel', '📅 수업 예약이 취소됐어요', when + more + ' 수업이 취소됐어요.', { v: 'booking', id: f._id });
    if (kind === 'move') inboxAdd_(cid, 'booking', 'bk~' + f._id + '~' + f.date + f.time, '📅 수업 일정이 바뀌었어요', nDate_(list[0].b.date) + ' ' + nTime_(list[0].b.time) + ' → ' + when + (coach ? ', ' + coach + ' 강사님' : '') + ' 수업으로 바뀌었어요.', { v: 'booking', id: f._id });
  });
}

/* ── 정기 알림 (매시 정각, hour = 한국 시각) ── */
function notifyActive_(cid, kind) {
  if (typeof accessRegularOk_ === 'function') return accessRegularOk_(cid, kind || 'task');   // 회원앱 이용 상태와 연동 (access.js)   // 수강 종료·환불 회원 제외: 수강권이 있는데 이용 중·홀딩 중·예정이 하나도 없으면 제외 (수강권이 없는 회원은 받아요)
  const mine = rows_('passes').filter(function (p) { return p.clientId === cid; });
  if (!mine.length) return true;
  const pl = planOf_(cid);
  return mine.some(function (p) { const u = pl.by[p._id]; return u && ['이용 중', '홀딩 중', '예정'].indexOf(u.state) >= 0; });
}
function notifyHourly_(hour) {
  const cfg = notifyCfg_(), t = today_(), out = { task: 0, cond: 0, remind: 0 };
  if (!NOTIFY_LIVE_) return out;
  if (hour === 0 && typeof accessSweep_ === 'function') out.access = accessSweep_();   // 0시: 유예 종료 등 자동 변경 기록
  if (!pushReady_()) return out;
  const clients = crow_('clients').filter(function (c) { return !c.heldAsLead || typeof accessRegularOk_ === 'function'; });   // 상담 회원은 이용 승인 때 과제 알림만 (access.js 가 판단)
  if (cfg.task.on && cfg.task.hour === hour) clients.forEach(function (c) {
    if (!hasPushSub_(c._id) || !notifyActive_(c._id, 'task')) return;
    const m = pushMsg_(c._id); if (!m || !m.count) return;
    if (inboxAdd_(c._id, 'task', 'task~' + t, '🏃 ' + m.title, m.body, { v: 'tasks' })) out.task++;
  });
  if (cfg.cond.on && cfg.cond.hour === hour) {
    const wrote = {}; rows_('checkins').forEach(function (r) { if (r.date === t) wrote[r.clientId] = 1; });
    clients.forEach(function (c) {
      if (wrote[c._id] || !hasPushSub_(c._id) || !notifyActive_(c._id, 'cond')) return;
      if (inboxAdd_(c._id, 'cond', 'cond~' + t, '🌙 오늘 컨디션을 기록해 주세요', String(c.name || '').slice(0, 20) + '님, 오늘 컨디션을 아직 남기지 않았어요. 잠들기 전에 기록해 주세요.', { v: 'cond' })) out.cond++;
    });
  }
  if (cfg.remind.on && cfg.remind.hour === hour) {
    const tm = addDays_(t, 1), ag = schedLive_('agenda'), ok = {}; clients.forEach(function (c) { ok[c._id] = 1; });
    schedLive_('bookings').filter(function (b) { return b.clientId && ok[b.clientId] && b.date === tm && !b.adjust && b.state !== '노쇼' && !schedOff_(b.coach, b.date, ag) && notifyActive_(b.clientId, 'remind'); })
      .sort(function (a, b) { return String(a.time).localeCompare(String(b.time)); })
      .forEach(function (b) {
        const coach = nCoach_(b.coach);
        if (inboxAdd_(b.clientId, 'remind', 'remind~' + b._id + '~' + b.date + b.time, '📅 내일 수업이 예정되어 있어요!', '내일 ' + nTime_(b.time) + (coach ? ', ' + coach + ' 강사님과의' : '') + ' 수업이 예정되어 있어요. 내일도 건강한 움직임으로 만나요 💛', { v: 'booking', id: b._id })) out.remind++;
      });
  }
  return out;
}

/* ── 회원 폰이 푸시를 받고 알림 문구를 가져가요 (등록된 기기 주소로만). 최근 15분 안의 안 읽은 알림 최대 3개 ── */
var NOTIFY_PMSG0_ = pushMsgFor_;
pushMsgFor_ = function (req) {
  if (!NOTIFY_LIVE_) return NOTIFY_PMSG0_(req);
  const ep = cleanEndpoint_(req.ep), row = rows_('pushsubs').filter(function (r) { return r._id === subId_(ep); })[0];
  if (!row || credV_(row.clientId) !== Number(row.v)) return { ok: true, none: true };
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const items = rows_('inbox').filter(function (r) { return r.clientId === row.clientId && !r.read && String(r.at) >= since; })
    .sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }).slice(0, 3)
    .map(function (r) { return { id: r._id, title: r.title, body: r.body, go: r.go || null }; });
  if (!items.length) return NOTIFY_PMSG0_(req);
  return { ok: true, title: items[0].title, body: items[0].body, items: items };
};

/* ── 요청 연결: 대표 설정(tnotify) · 회원 알림함(tinbox, tinboxRead) ── */
TEAM_OPS_.tnotify = 1;
TEAM_MOPS_.tinbox = 1; TEAM_MOPS_.tinboxRead = 1;
var NOTIFY_TOP0_ = teamOp_;
teamOp_ = function (req, who) {
  if (req.op === 'tnotify') {
    adminOnly_(who);
    if (req.act === 'set') return teamLocked_(function () { return notifyCfgSave_(req); });
    return { ok: true, cfg: notifyCfg_(), live: NOTIFY_LIVE_, push: { ready: pushReady_(), why: pushReady_() ? (PUSH.subject && !/example\.com/.test(PUSH.subject) ? '' : 'SUBJECT') : pushWhy_() } };
  }
  return NOTIFY_TOP0_(req, who);
};
var NOTIFY_MOP0_ = teamMemberOp_;
teamMemberOp_ = function (c, req, today) {
  if ((req.op === 'tinbox' || req.op === 'tinboxRead') && !NOTIFY_LIVE_) throw new Error('BAD_OP');   // 알림함은 새 서버에서만
  if (req.op === 'tinbox') {
    const from = addDays_(today, -60);
    const all = rows_('inbox').filter(function (r) { return r.clientId === c._id && String(r.date || '') >= from; }).sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    return { ok: true, unread: all.filter(function (r) { return !r.read; }).length, items: all.slice(0, 50).map(function (r) { return { id: r._id, kind: r.kind, title: r.title, body: r.body, go: r.go || null, at: r.at, read: !!r.read }; }) };
  }
  if (req.op === 'tinboxRead') {
    const want = {}; (Array.isArray(req.ids) ? req.ids : []).slice(0, 100).forEach(function (i) { want[String(i)] = 1; });
    const now = new Date().toISOString();
    const ops = rows_('inbox').filter(function (r) { return r.clientId === c._id && !r.read && (req.all === true || want[r._id]); }).map(function (r) { return { op: 'patch', id: r._id, data: { read: now } }; });
    if (ops.length) { NOTIFY_APPLY0_('inbox', ops); bumpCols_(['inbox']); }
    return { ok: true, n: ops.length };
  }
  return NOTIFY_MOP0_(c, req, today);
};
