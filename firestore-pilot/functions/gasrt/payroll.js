/* [새 Firebase 서버 전용] 급여 정산 · 월 마감 — 12-17 진우님: 1차 출시에 포함
   - 2026년 12월은 검증 기간: 계산·확인·시험 마감/해제만 하고 공식 기록으로 쓰지 않아요 (trial 표시, 공식 정산은 2027-01 수업부터)
   - 금액(기본급·수업료·추가 금액) 계산은 진우님이 기준을 정한 뒤 연결해요. 지금은 횟수·내역·강사 확인·마감·잠금만.
   - 결제일과 상관없이 수업한 날(training.date) 기준, 수업일지의 강사(coach)·계정 차수(gen) 기준으로 묶어요.
   - 원본 .gs 는 고치지 않아요. TeamApp 의 schedClosed_ 가 이 파일의 payClosed_ 를 보고 마감된 달 예약 변경을 막아요.
   payroll 탭(센터 공통):
     id 'ack~<ym>~<slot>~<gen>' 강사 확인 { kind:'ack', ym, slot, gen, count, sig, at, by }
     id 'close~<ym>'             월 마감   { kind:'close', ym, closed, trial, at, by, snap:{ '<slot>~<gen>': {total,reg,service,abs,sig} }, log:[{at,by,act,why}] } */

var PAY_OFFICIAL_FROM_ = '2027-01';
var PAY_MAX_BACK_DAYS_ = 110;   // 수업 기록을 기간으로 나눠 읽는 서버라, 그보다 오래된 달은 이 화면에서 다루지 않아요

function payTrial_(ym) { return String(ym) < PAY_OFFICIAL_FROM_; }
function payYm_(v) { const s = String(v || ''); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new Error('BAD_MONTH'); return s; }
function payRows_() { try { return crow_('payroll'); } catch (e) { return []; } }
function payRow_(id) { return payRows_().filter(function (r) { return r._id === id; })[0] || null; }
function payClosed_(ym) { const r = payRow_('close~' + ym); return !!(r && r.closed); }
function payAttended_(r) { return !r.status || r.status === '진행'; }
function payPaid_(r) { return r.salary ? r.salary === '인정' : payAttended_(r) && r.kind !== '서비스'; }   // v37 시안 기준 (급여 인정 표시가 있으면 그것, 없으면 진행 + 서비스 아님)
function paySig_(logs, missing) {
  const s = logs.map(function (l) { return [l.id, l.date, l.kind, l.status, l.salary].join('|'); }).sort().join('\n') + '\nmissing:' + missing.length;
  return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 16);
}

/* 한 달 집계: 강사(slot+gen)별 수업 내역·미작성 예약·횟수 */
function payMonth_(ym) {
  const today = today_(), by = {}, names = {};
  crow_('clients').forEach(function (c) { names[c._id] = String(c.name || ''); });
  const get = function (slot, gen) { const k = slot + '~' + gen; return by[k] || (by[k] = { slot: slot, gen: gen, logs: [], missing: [] }); };
  trainingNow_().forEach(function (r) {
    if (!r.kind || String(r.date || '').slice(0, 7) !== ym) return;   // 일반 운동기록(수업 유형 없음)은 정산에 넣지 않아요
    const slot = String(r.coach || ''); if (!slot) return;
    get(slot, Number(r.gen) || staffRow_(slot).gen).logs.push({ id: r._id, date: r.date, clientId: r.clientId, name: names[r.clientId] || String(r.name || ''), kind: r.kind, status: r.status || '진행', use: r.use || '', salary: r.salary || '', paid: payPaid_(r), passId: r.passId || '', unit: r.basis ? r.basis.unit : null, regular: r.basis ? r.basis.regular : null });
  });
  const offs = schedLive_('agenda');
  schedLive_('bookings').forEach(function (b) {
    if (!b.clientId || !b.coach || String(b.date || '').slice(0, 7) !== ym || b.date > today) return;   // 상담 회원 체험·개인일정은 수업일지 대상이 아니에요
    if (b.type === '개인일정' || schedDone_(b) || schedOff_(b.coach, b.date, offs)) return;
    get(String(b.coach), Number(b.gen) || staffRow_(String(b.coach)).gen).missing.push({ id: b._id, date: b.date, time: b.time || '', clientId: b.clientId, name: names[b.clientId] || String(b.name || '') });
  });
  return Object.keys(by).sort().map(function (k) {
    const a = by[k], act = a.logs.filter(function (l) { return l.status === '진행'; });
    a.logs.sort(function (p, q) { return p.date < q.date ? -1 : p.date > q.date ? 1 : 0; });
    a.total = a.logs.filter(function (l) { return l.paid; }).length; a.reg = act.length; a.service = act.filter(function (l) { return l.kind === '서비스'; }).length; a.abs = a.logs.length - act.length;
    a.sig = paySig_(a.logs, a.missing);
    const s = staffRow_(a.slot); a.alias = s.gen === a.gen ? s.alias : s.defName + ' (이전 계정 ' + a.gen + ')'; a.past = s.gen !== a.gen;
    const ack = payRow_('ack~' + ym + '~' + a.slot + '~' + a.gen);
    a.ack = ack ? { at: ack.at, by: ack.by, count: ack.count, valid: ack.sig === a.sig } : null;   // 확인 뒤 기록이 바뀌면 다시 확인해야 해요
    return a;
  });
}
function payView_(ym, who) {
  const isAdmin = who.role === 'admin', me = staffRow_(who.slot);
  var list = payMonth_(ym);
  if (!isAdmin) list = list.filter(function (a) { return a.slot === who.slot && a.gen === me.gen; });   // 강사는 본인 것만
  const close = payRow_('close~' + ym), cur = today_().slice(0, 7);
  const all = payMonth_(ym), anyLogs = all.some(function (a) { return a.logs.length; });
  const ready = all.every(function (a) { return !a.missing.length && (!a.logs.length || (a.ack && a.ack.valid)); }) && anyLogs && ym < cur;
  return { ok: true, ym: ym, trial: payTrial_(ym), officialFrom: PAY_OFFICIAL_FROM_, closed: !!(close && close.closed), close: close ? { at: close.at, by: close.by, trial: !!close.trial, log: isAdmin ? (close.log || []) : [] } : null,
    ready: isAdmin ? ready : undefined, coaches: list, amounts: null, amountNote: '금액 계산 기준(진우님 결정) 확정 전이에요. 지금은 횟수와 내역만 확인해요.' };
}
function payOldCheck_(ym) {
  const first = ym + '-01', lim = new Date(Date.parse(today_() + 'T00:00:00Z') - PAY_MAX_BACK_DAYS_ * 864e5).toISOString().slice(0, 10);
  if (first < lim.slice(0, 8) + '01') throw new Error('TOO_OLD');
}
function teamPay_(req, who) {
  const act = String(req.act || 'month'), ym = payYm_(req.ym);
  payOldCheck_(ym);
  if (act === 'month') return payView_(ym, who);
  return teamLocked_(function () {
    const now = new Date().toISOString();
    if (act === 'ack') {   // 강사 본인 월 횟수 확인 (v37: 일지가 있고 미작성 예약이 없고 마감 전)
      if (ym > today_().slice(0, 7)) throw new Error('BAD_MONTH');
      if (payClosed_(ym)) throw new Error('CLOSED');
      const me = staffRow_(who.slot), a = payMonth_(ym).filter(function (x) { return x.slot === who.slot && x.gen === me.gen; })[0];
      if (!a || !a.logs.length) throw new Error('NO_LOGS');
      if (a.missing.length) throw new Error('MISSING_LOGS');
      teamSave_('payroll', 'ack~' + ym + '~' + a.slot + '~' + a.gen, { kind: 'ack', ym: ym, slot: a.slot, gen: a.gen, count: a.total, sig: a.sig, at: now, by: who.slot });
      return payView_(ym, who);
    }
    adminOnly_(who);
    const id = 'close~' + ym, row = payRow_(id) || { kind: 'close', ym: ym, closed: false, log: [] }, next = Object.assign({}, row); delete next._id;
    if (act === 'close') {
      if (row.closed) throw new Error('CLOSED');
      const v = payView_(ym, who);
      if (!v.ready) throw new Error('NOT_READY');
      const snap = {}; v.coaches.forEach(function (a) { snap[a.slot + '~' + a.gen] = { alias: a.alias, total: a.total, reg: a.reg, service: a.service, abs: a.abs, sig: a.sig }; });
      Object.assign(next, { closed: true, trial: payTrial_(ym), at: now, by: who.slot, snap: snap, log: (row.log || []).concat([{ at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감' : '마감' }]).slice(-50) });
    } else if (act === 'reopen') {
      if (!row.closed) throw new Error('NOT_CLOSED');
      if (row.paid) throw new Error('PAID');   // 지급 완료된 달은 풀 수 없어요 (지급 기록은 금액 단계에서 연결)
      const why = String(req.why || '').trim().slice(0, 100); if (!why) throw new Error('BAD_REQ');
      Object.assign(next, { closed: false, log: (row.log || []).concat([{ at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감 해제' : '마감 해제', why: why }]).slice(-50) });
    } else throw new Error('BAD_OP');
    teamSave_('payroll', id, next);
    return payView_(ym, who);
  });
}

/* 요청 연결 */
TEAM_OPS_.tpay = 1;
var PAY_TOP0_ = teamOp_;
teamOp_ = function (req, who) {
  if (req.op === 'tpay') return teamPay_(req, who);
  if (req.op === 'tlesson' && req.act === 'complete') {   // 마감된 달의 수업 완료·수정 막기
    const d = String((req.rec && req.rec.date) || ''); if (d && payClosed_(d.slice(0, 7))) throw new Error('CLOSED');
    const id = String(req.id || ''); if (id) { const old = trainingNow_().filter(function (r) { return r._id === id; })[0]; if (old && payClosed_(String(old.date).slice(0, 7))) throw new Error('CLOSED'); }
  }
  return PAY_TOP0_(req, who);
};
/* 화면 저장(batch)으로 마감된 달 수업일지를 쓰거나 지우거나 그 달로 옮기는 것 막기 (대표 포함, 마감 해제 뒤 수정) */
var PAY_GUARD0_ = guardOps_;
guardOps_ = function (ops, who) {
  const tr = ops.filter(function (o) { return o && o.col === 'training'; });
  if (tr.length && payRows_().some(function (r) { return r.kind === 'close' && r.closed; })) {
    const ex = docsById_('training', tr.map(function (o) { return o.id; }));
    tr.forEach(function (o) {
      const old = ex[o.id], nd = o.data && o.data.date;
      if ((old && old.date && payClosed_(String(old.date).slice(0, 7))) || (nd && payClosed_(String(nd).slice(0, 7)))) throw new Error('CLOSED');
    });
  }
  return PAY_GUARD0_(ops, who);
};

/* 강사 급여 설정 (12-17 진우님 Q1·Q3·Q4) — 원본 payOk_ 대신 이 검사를 써요 (tstaff 는 대표만)
   { base, mode:'fixed'|'pct', rate|pct: 기본값(null = 미설정), rules:[{count, rate}|{count, pct}] (방식과 같은 단위, 0개 가능),
     svcRate, trialRate: 서비스·체험 회당 고정(null = 미설정, 0원 가능) }
   적용 순서(금액 단계): 수강권 정규 횟수와 정확히 같은 규칙 → 기본값 → 둘 다 없으면 '정산 기준 미설정'. 확정된 달은 확정 때 기준을 따로 보관해요. */
payOk_ = function (p) {
  if (p == null) return null;
  if (typeof p !== 'object') throw new Error('BAD_PAY');
  const int = function (v) { v = Number(v); if (!Number.isSafeInteger(v) || v < 0) throw new Error('BAD_PAY'); return v; };
  const pct = function (v) { v = Number(v); if (!(v >= 0 && v <= 100) || Math.round(v * 10) !== v * 10) throw new Error('BAD_PAY'); return v; };
  const opt = function (v, f) { return v === null || v === undefined || v === '' ? null : f(v); };
  const o = { base: int(p.base || 0), mode: p.mode === 'pct' ? 'pct' : 'fixed' }, isPct = o.mode === 'pct', seen = {};
  if (isPct) o.pct = opt(p.pct, pct); else o.rate = opt(p.rate, int);
  o.rules = (Array.isArray(p.rules) ? p.rules : []).slice(0, 30).map(function (r) {
    const count = int(r && r.count); if (count < 1 || seen[count]) throw new Error('BAD_PAY'); seen[count] = true;
    return isPct ? { count: count, pct: pct(r.pct) } : { count: count, rate: int(r.rate) };
  });
  o.svcRate = opt(p.svcRate, int); o.trialRate = opt(p.trialRate, int);
  return o;
};
