/* [새 Firebase 서버 전용] 급여 정산 · 월 마감 — 12-17 진우님 결정 (Q1~Q13)
   - 2026-12 = 검증 기간(trial: 계산·확인·시험 확정/마감/해제, 실제 지급은 기존 방식), 2027-01 수업부터 공식. 11월 이전 수업은 다루지 않아요.
   - 수업한 날(training.date) 기준, 결제일 무관. 지급 대상 = 실제 수업 강사: 대표 지정(teacher) → 그날 예약 강사 → 일지 강사(coach = 작성 당시 담당).
   - 금액: 회당 기준 = 결제금액 ÷ 정규 횟수(1원 반올림, 수업마다 저장된 basis.unit), 비율 적용액도 수업마다 1원 반올림, 월 = 수업별 금액 합.
     정규: 수강권 정규 횟수와 정확히 같은 규칙 → 기본값(고정 단가/비율) → 없으면 '정산 기준 미설정'. 서비스·체험 = 별도 고정 단가.
     당일 취소·노쇼는 '급여 인정'일 때만 그 수업 유형의 정상 단가 100% (별도 항목, 중복 없음). 진행 수업은 '제외'가 아니면 인정.
     불분명(강사 없음·수강권 연결 없음·단가 미설정)은 임의로 계산하지 않고 문제로 표시 → 확정·마감 불가.
   - 원본 .gs 는 고치지 않아요. TeamApp 의 schedClosed_ 가 payClosed_ 를 보고 마감된 달 예약 변경을 막아요.
   payroll 탭(센터 공통):
     'ack~ym~slot~gen'  강사 확인 { kind:'ack', ym, slot, gen, count, sig, at, by }
     'close~ym'         월 마감   { kind:'close', ym, closed, trial, at, by, snap, log:[] }
     'rec~ym~slot~gen'  월 급여   { kind:'rec', ym, slot, gen, trial, state:'draft'|'confirmed'|'paid', baseAdj:{amount,why}|null, bonus:[{amount,why}], deduct:[{amount,why}],
                                   snap(확정 때 계산 전체), paidOn, paidAmount, log:[] }
     'set~slot~gen'     급여 설정 이력 { kind:'set', slot, gen, hist:[{ from:ym, pay, at, by, why }] }
     'log~ym'           그 달 처리 이력 { kind:'log', ym, log:[{ at, by, act, slot, gen, before, after, why }] } */

var PAY_OFFICIAL_FROM_ = '2027-01';
var PAY_FROM0_ = '2026-12';       // 이 달 수업부터 다뤄요 (11월 이전 제외). 시험·검증은 payroll 'cfg' 문서 { from } 로 바꿔요 (서버 도구만 쓸 수 있어요)
var PAY_MAX_BACK_DAYS_ = 110;     // 수업 기록을 기간으로 나눠 읽는 서버라, 그보다 오래된 달은 이 화면에서 다루지 않아요
var PAY_SET_OVERRIDE_ = null;     // 미리보기: { id, hist } 를 저장하지 않고 계산에만 써요
function payFrom_() { const c = payRow_('cfg'); return c && /^\d{4}-\d{2}$/.test(String(c.from || '')) ? String(c.from) : PAY_FROM0_; }

function payTrial_(ym) { return String(ym) < PAY_OFFICIAL_FROM_; }
function payYm_(v) { const s = String(v || ''); if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new Error('BAD_MONTH'); return s; }
function payRows_() { try { return crow_('payroll'); } catch (e) { return []; } }
function payRow_(id) { return payRows_().filter(function (r) { return r._id === id; })[0] || null; }
function payClosed_(ym) { const r = payRow_('close~' + ym); return !!(r && r.closed); }
function payAttended_(r) { return !r.status || r.status === '진행'; }
function payPaid_(r) { return payAttended_(r) ? r.salary !== '제외' : r.salary === '인정'; }
function payType_(kind) { return kind === '서비스' ? 'svc' : kind === '체험 PT' ? 'trial' : 'reg'; }
function payKey_(slot, gen) { return slot + '~' + gen; }
function paySig_(logs, missing) {
  const s = logs.map(function (l) { return [l.id, l.date, l.kind, l.status, l.salary, l.slot].join('|'); }).sort().join('\n') + '\nmissing:' + missing.length;
  return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)).slice(0, 16);
}
function payNextYm_(ym) { const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5)); return m === 12 ? (y + 1) + '-01' : y + '-' + ('0' + (m + 1)).slice(-2); }

/* 급여 설정: 그 달에 적용되는 설정 (적용 시작 월 이력 → 없으면 강사 설정의 현재 값) */
function paySettingOf_(slot, gen, ym) {
  const id = 'set~' + payKey_(slot, gen), s = PAY_SET_OVERRIDE_ && PAY_SET_OVERRIDE_.id === id ? PAY_SET_OVERRIDE_ : payRow_(id);
  if (s && s.hist && s.hist.length) {
    const h = s.hist.filter(function (x) { return x.from <= ym; }).sort(function (a, b) { return a.from < b.from ? -1 : a.from > b.from ? 1 : 0; }).pop();
    return h ? { pay: h.pay, from: h.from } : { pay: null, from: '' };
  }
  const st = staffRow_(slot);
  return st.gen === gen && st.pay ? { pay: st.pay, from: '' } : { pay: null, from: '' };
}

/* 수업 1건 금액 */
function payLine_(l, pay) {
  const out = { type: l.cat === 'noshow' ? payType_(l.kind) : l.cat, amount: null, rule: '', issue: '' };
  if (l.cat === 'none') { out.amount = 0; out.rule = l.status === '진행' ? '급여 제외' : '급여 미인정'; return out; }
  if (!pay) { out.issue = '정산 기준 미설정'; return out; }
  if (out.type === 'svc' || out.type === 'trial') {
    const v = out.type === 'svc' ? pay.svcRate : pay.trialRate;
    if (v == null) { out.issue = (out.type === 'svc' ? '서비스' : '체험') + ' 단가 미설정'; return out; }
    out.amount = v; out.rule = (out.type === 'svc' ? '서비스' : '체험') + ' 고정 ' + v + '원'; return out;
  }
  const isPct = pay.mode === 'pct', reg = l.regular, unit = l.unit;
  if (l.ov && l.ov.kind === 'pct') {   // [12-18] 수강권 예외 비율: 횟수별 규칙 대신 이 비율 (회당 기준 × 비율)
    if (unit == null) { out.issue = '수강권 연결 없음'; return out; }
    out.amount = Math.round(unit * l.ov.value / 100); out.rule = '수강권 예외 ' + l.ov.value + '%'; return out;
  }
  const rule = reg != null ? (pay.rules || []).filter(function (r) { return r.count === reg; })[0] : null;
  const val = rule ? (isPct ? rule.pct : rule.rate) : (isPct ? pay.pct : pay.rate);
  if (val == null) { out.issue = reg == null && (pay.rules || []).length ? '수강권 연결 없음' : '정산 기준 미설정'; return out; }
  const label = (rule ? reg + '회권 규칙 ' : '기본 ') + (isPct ? val + '%' : val + '원');
  if (!isPct) { out.amount = val; out.rule = label + (l.ov && l.ov.kind === 'unit' ? ' · 예외 회당 기준은 고정 금액 방식에선 쓰지 않아요' : ''); return out; }
  if (unit == null) { out.issue = '수강권 연결 없음'; return out; }
  out.amount = Math.round(unit * val / 100); out.rule = label + (l.ov && l.ov.kind === 'unit' ? ' · 수강권 예외 회당 기준' : ''); return out;
}
/* [12-18] 수강권 정산 오버라이드: p.payOv = [{ from:ym, kind:'unit'|'pct', value|null, at, by, why }] — 그 달에 적용되는 마지막 값 (null = 해제)
   from 은 저장할 때 '이 수강권 수업이 확정·지급·마감된 마지막 달의 다음 달'로 정해져서, 확정된 달 계산은 바뀌지 않아요 */
function payOvOf_(p, ym) {
  var cur = null; (Array.isArray(p && p.payOv) ? p.payOv : []).forEach(function (x) { if (x && x.from <= ym) cur = x.value == null ? null : x; });
  return cur ? { kind: cur.kind, value: Number(cur.value), from: cur.from } : null;
}
/* [12-24] 미차감인데 급여는 인정인 정규 수업: 비율·횟수별 단가 방식이면 계산할 수강권(회당 기준)이 있어야 해요 */
function payNeedsPass_(r) {
  if (!r.kind || lessonDebit_(r) || r.passId || r.unlinked || !payPaid_(r) || payType_(r.kind) !== 'reg' || String(r.date) < payFrom_()) return false;
  const slot = String(r.teacher || r.payTo || r.coach || ''); if (!slot) return false;
  const pay = paySettingOf_(slot, Number(r.teacher ? r.teacherGen : r.payTo ? r.payToGen : r.gen) || staffRow_(slot).gen, String(r.date).slice(0, 7)).pay;
  return !!pay && (pay.mode === 'pct' || (pay.rules || []).length > 0);
}
function payLinkPreview_(r, p, bs) {   // 수강권 직접 연결 전후의 이 수업 급여 (저장 안 함)
  var out = null; const ym = String(r.date).slice(0, 7);
  payMonth_(ym).forEach(function (a) { a.logs.forEach(function (l) {
    if (l.id !== r._id) return;
    const ov = payOvOf_(p, ym), l2 = Object.assign({}, l, { regular: Number(bs.regular), unit: ov && ov.kind === 'unit' ? ov.value : Number(bs.unit) }); delete l2.ov; if (ov) l2.ov = ov;
    const y = a.slot === '?' ? { amount: null } : payLine_(l2, a.setting.pay);
    out = { before: l.amount == null ? null : l.amount, after: y.amount == null ? null : y.amount };
  }); });
  return out;
}
function payYmNext_(ym) { const y = +ym.slice(0, 4), m = +ym.slice(5); return m === 12 ? (y + 1) + '-01' : y + '-' + (m < 9 ? '0' : '') + (m + 1); }
function payOvFrom_(pid) {   // 이 수강권 수업이 들어간 달 중 확정·지급·마감된 마지막 달의 다음 달 (없으면 정산 시작 월)
  var from = payFrom_(); const months = {};
  trainingNow_().forEach(function (r) { if (r.passId === pid && r.kind) months[String(r.date || '').slice(0, 7)] = 1; });
  Object.keys(months).sort().forEach(function (ym) {
    if (ym < payFrom_()) return;
    const locked = payClosed_(ym) || payMonth_(ym).some(function (a) { return a.pay.state !== 'draft' && a.logs.some(function (l) { return l.passId === pid; }); });
    if (locked && payYmNext_(ym) > from) from = payYmNext_(ym);
  });
  return from;
}
/* [12-18] 확인필요: 정산 예외 체크 · 오버라이드 적용 · 결제금액 0원 · 수강권 미연결 수업. 대표가 '확인됨' 또는 확정하면 그 항목 키를 rec.reviewed 에 남겨 다음 달에 다시 띄우지 않아요 */
function payReviewOf_(l) {
  if (l.cat === 'none') return [];
  const out = [], reg = l.cat === 'reg' || (l.cat === 'noshow' && payType_(l.kind) === 'reg');
  if (l.flag) out.push({ k: 'F:' + l.passId + ':' + l.flag.memo, t: '정산 예외' + (l.flag.memo ? ' · ' + l.flag.memo : '') });
  if (l.ov && reg) out.push({ k: 'O:' + l.passId + ':' + l.ov.kind + ':' + l.ov.value + ':' + l.ov.from, t: '수강권 예외 ' + (l.ov.kind === 'pct' ? l.ov.value + '%' : '회당 기준 ' + l.ov.value + '원') });
  if (l.zero && reg) out.push({ k: 'Z:' + l.passId + (l.zero === true ? '' : ':' + l.zero), t: '결제금액 0원' });
  if (l.unlinked) out.push({ k: 'U:' + l.id, t: '수강권 미연결' });
  if (l.nopass) out.push({ k: 'N:' + l.id, t: '수강권 연결 오류 (차감 수업에 쓸 수강권 없음)' });   // [12-21] 차감 수업인데 배정된 수강권이 없음 (잔여 없음·만료·홀딩·환불 대기 등)
  return out;
}
function payReviewSeen_() {
  const seen = {}; payRows_().forEach(function (r) { if (r.kind === 'rec' && r.reviewed) (r.reviewed.keys || []).forEach(function (k) { seen[k] = 1; }); });
  return seen;
}

/* 한 달 집계: 지급 대상 강사(slot+gen)별 수업·금액·미작성 예약·문제 */
function payMonth_(ym) {
  const today = today_(), by = {}, names = {}, passes = {}, bk = {};
  crow_('clients').forEach(function (c) { names[c._id] = String(c.name || ''); });
  passesNow_().forEach(function (p) { passes[p._id] = p; });
  const books = schedLive_('bookings');
  books.forEach(function (b) { if (b.clientId && b.type !== '개인일정') bk[b.clientId + '|' + b.date] = b; });
  const get = function (slot, gen) { const k = payKey_(slot, gen); return by[k] || (by[k] = { slot: slot, gen: gen, logs: [], missing: [] }); };
  /* [12-21 진우님] 정산 자동 집계 = 수업일 다음 날 00시(KST): 오늘 수업은 내일 0시부터 들어가요(그 전엔 '집계 예정'으로만 셈).
     다음 달 1일 0시가 되면 전월 마지막 날 수업까지 들어가요. 회원 확인 여부와는 상관없어요. 늦게 쓰거나 고친 일지도 실제 수업일 기준.
     따로 돌리는 집계 작업이 없어서(볼 때 계산) 같은 수업이 두 번 들어가는 일이 없어요 — 수업 1건 = 일지 1건(같은 날 두 번 수업이면 일지 2건, 12-23). */
  const pend = {};
  trainingNow_().forEach(function (r) {
    if (!r.kind || String(r.date || '').slice(0, 7) !== ym) return;   // 일반 운동기록(수업 유형 없음)·임시저장은 정산에 넣지 않아요
    const b = (typeof schedBookOf_ === 'function' ? schedBookOf_(r) : null) || (r.bk ? null : bk[r.clientId + '|' + r.date]);   // [12-23] 같은 날 두 번 수업 = 일지마다 짝 예약
    if (String(r.date) >= today) { const ps = String(r.teacher || r.payTo || (b && b.coach) || r.coach || '?'); pend[ps] = (pend[ps] || 0) + 1; return; }
    // 지급 대상 = 대표 지정 → 일지 저장 때 고정한 강사(예약 강사, 예약 없으면 작성 강사) → (예전 기록) 예약 강사 → 담당 강사
    var slot = String(r.teacher || r.payTo || (b && b.coach) || r.coach || ''), gen = Number(r.teacher ? r.teacherGen : r.payTo ? r.payToGen : b && b.coach ? b.gen : r.gen) || 0;
    const src = r.teacher ? '대표 지정' : r.payTo ? (r.paySrc || '예약 강사') : b && b.coach ? '예약 강사' : '담당 강사';
    if (slot && !gen) gen = staffRow_(slot).gen;
    const p = r.passId ? passes[r.passId] : null, bs = r.passId && r.basis ? r.basis : null;
    const l = { id: r._id, date: r.date, clientId: r.clientId, name: names[r.clientId] || String(r.name || ''), kind: r.kind, status: r.status || '진행', use: r.use || '', salary: r.salary || '',
      passId: r.passId || '', passType: bs ? (bs.passType === 'migrate' ? '이관' : '신규') : '', regular: bs && bs.regular != null ? Number(bs.regular) : null, unit: bs && bs.unit != null ? Number(bs.unit) : null,
      unlinked: !!r.unlinked, debit: lessonDebit_(r), linked: r.linkFix ? r.linkFix.mode : '', nopass: lessonDebit_(r) && !r.passId && !r.unlinked, slot: slot, src: src, coach: String(r.coach || ''), writer: String(r.writer || r.doneBy || ''), teacherLog: r.teacherLog || [] };
    l.cat = !payPaid_(r) ? 'none' : !payAttended_(r) ? 'noshow' : payType_(r.kind);
    if (p) {   // [12-18] 정산 예외·오버라이드·0원 (확인필요 배지용, 오버라이드 회당 기준은 계산에 씀)
      const ov = payOvOf_(p, ym); if (ov) { l.ov = ov; if (ov.kind === 'unit' && bs) { l.unitBase = l.unit; l.unit = ov.value; } }
      if (p.payFlag && p.payFlag.on) l.flag = { memo: String(p.payFlag.memo || '') };
      if (p.payState === 'wait') l.unpaid = { reg: String(p.reg || ''), cost: Number(p.cost || 0) };   // [12-20] 미결제 수강권 수업: 예정 금액 기준 계산 그대로, 화면에 '미결제' 배지 (지금 상태 기준)
      if (bs && Number(p.cost || 0) === 0) {   // [12-19] 0원 확인 키에 '마지막으로 0원이 된 결제 수정 시각'을 붙여, 금액을 고쳤다가 다시 0원이 되면 새로 확인필요로 떠요
        var z = ''; (p.log || []).forEach(function (g) { if (g && g.act === 'pay' && g.cost && Number(g.cost[1]) === 0 && Number(g.cost[0]) !== 0) z = String(g.at || ''); });
        l.zero = z || true;
      }
    }
    if (p && bs && Number(p.regular) > 0 && !(l.ov && l.ov.kind === 'unit')) { const nu = Math.round(Number(p.cost || 0) / Number(p.regular)); if (nu !== l.unit) l.newUnit = nu; }   // 결제금액이 바뀐 수강권 (대표 확인 후 재계산)
    get(slot || '?', slot ? gen : 0).logs.push(l);
  });
  const offs = schedLive_('agenda');
  books.forEach(function (b) {
    if (!b.clientId || !b.coach || String(b.date || '').slice(0, 7) !== ym || b.date >= today) return;   // 오늘 예약은 내일 0시부터 '미작성'으로 봐요   // 상담 회원 체험·개인일정·센터 회의는 수업일지 대상이 아니에요
    if (b.type === '개인일정' || schedDone_(b) || schedOff_(b.coach, b.date, offs)) return;
    get(String(b.coach), Number(b.gen) || staffRow_(String(b.coach)).gen).missing.push({ id: b._id, date: b.date, time: b.time || '', clientId: b.clientId, name: names[b.clientId] || String(b.name || '') });
  });
  return Object.keys(by).sort().map(function (k) {
    const a = by[k];
    a.logs.sort(function (p, q) { return p.date < q.date ? -1 : p.date > q.date ? 1 : 0; });
    const act = a.logs.filter(function (l) { return l.status === '진행'; });
    a.total = a.logs.filter(function (l) { return l.cat !== 'none'; }).length; a.reg = act.length; a.service = act.filter(function (l) { return l.kind === '서비스'; }).length; a.abs = a.logs.length - act.length;
    a.sig = paySig_(a.logs, a.missing);
    if (a.slot === '?') { a.alias = '강사 불분명'; a.past = false; a.setting = { pay: null, from: '' }; }
    else { const s = staffRow_(a.slot); a.alias = s.gen === a.gen ? s.alias : s.defName + ' (이전 계정 ' + a.gen + ')'; a.past = s.gen !== a.gen; a.setting = paySettingOf_(a.slot, a.gen, ym); }
    payAmounts_(a, ym);
    a.pending = pend[a.slot] || 0;
    // 확인 뒤 횟수(기록)나 세전 금액이 바뀌면 다시 확인해야 해요 (예전 확인은 금액 없이 횟수만 비교)
    const ack = payRow_('ack~' + ym + '~' + k);
    if (ack) { const cntOk = ack.sig === a.sig, amtOk = ack.amount == null || Number(ack.amount) === Number(a.pay.total); a.ack = { at: ack.at, by: ack.by, count: ack.count, amount: ack.amount == null ? null : Number(ack.amount), valid: cntOk && amtOk, why: !cntOk ? '횟수' : !amtOk ? '금액' : '' }; }
    else a.ack = null;
    return a;
  });
}
/* 금액: 수업별 → 항목별 → 기본급·보너스·차감 → 세전 합계 */
function payAmounts_(a, ym) {
  const seen = payReviewSeen_(), pay = a.setting.pay, cats = { reg: { n: 0, amount: 0 }, svc: { n: 0, amount: 0 }, trial: { n: 0, amount: 0 }, noshow: { n: 0, amount: 0 } }, issues = [];
  a.logs.forEach(function (l) {
    var x = a.slot === '?' ? { type: l.cat, amount: null, rule: '', issue: '수업 강사 불분명' } : payLine_(l, pay);
    if (l.unlinked && x.issue && a.slot !== '?' && pay) x = { type: x.type, amount: 0, rule: '수강권 미연결 · 수기 조정', issue: '' };   // 지운 수강권에서 차감됐던 수업: 회당 기준이 없으면 0원, 필요하면 수기 조정(금액+메모)으로
    if (x.issue === '수강권 연결 없음' && !l.debit) x.issue = '미차감 · 급여 기준 없음';   // [12-24] 연결이 끊긴 게 아니라 '미차감'으로 저장한 수업 (금액은 여전히 임의로 계산하지 않아요)
    if (l.linked === 'nodebit' && x.rule) x.rule += ' · 차감 없이 연결';
    l.amount = x.amount; l.rule = x.rule; l.issue = x.issue; l.type = x.type;
    const rv = payReviewOf_(l); if (rv.length) { l.review = rv.map(function (y) { return { k: y.k, t: y.t, seen: !!seen[y.k] }; }); }
    if (l.newUnit != null && a.slot !== '?') { const y = payLine_(Object.assign({}, l, { unit: l.newUnit }), pay); l.newAmount = y.amount; }   // 결제금액 변경 재계산 때 예상 금액
    if (l.cat === 'none') return;
    cats[l.cat].n++;
    if (x.issue) issues.push({ id: l.id, date: l.date, name: l.name, issue: x.issue }); else cats[l.cat].amount += x.amount;
  });
  const rec = a.slot === '?' ? null : payRow_('rec~' + ym + '~' + payKey_(a.slot, a.gen)) || null;
  const sum = function (xs) { return (xs || []).reduce(function (s, x) { return s + Number(x.amount || 0); }, 0); };
  const base = rec && rec.baseAdj ? Number(rec.baseAdj.amount) : pay ? Number(pay.base || 0) : 0;
  if (!pay && a.slot !== '?') issues.push({ issue: '정산 기준 미설정 (기본급·단가)' });
  const lessons = cats.reg.amount + cats.svc.amount + cats.trial.amount + cats.noshow.amount;
  a.pay = { cats: cats, base: base, baseAdj: rec && rec.baseAdj || null, baseSet: pay ? Number(pay.base || 0) : null, bonus: rec ? rec.bonus || [] : [], deduct: rec ? rec.deduct || [] : [],
    unlinked: a.logs.filter(function (l) { return l.unlinked; }).length, unpaid: a.logs.filter(function (l) { return l.unpaid; }).reduce(function (o, l) { o.n++; if (l.cat !== 'none' && !l.issue) o.amount += Number(l.amount || 0); return o; }, { n: 0, amount: 0 }), lessons: lessons, total: base + lessons + sum(rec && rec.bonus) - sum(rec && rec.deduct), issues: issues, costChanged: a.logs.filter(function (l) { return l.newUnit != null; }).length,
    state: rec ? rec.state || 'draft' : 'draft', paidOn: rec && rec.paidOn || '', paidAmount: rec && rec.paidAmount != null ? rec.paidAmount : null, snap: rec && rec.snap || null, recLog: rec && rec.log || [] };
  // [12-19] 참고 차액 (자동 입력 없음): 수강권 오버라이드가 있는 정규 수업마다
  //   반영분 = 오버라이드로 바뀐 금액 (비율 %, 비율 방식의 회당 기준 — 이미 지급액에 들어 있음) = 지금 금액 − 오버라이드 없을 때 금액
  //   미반영분 = 고정 금액 방식의 회당 기준 오버라이드 (계산에 안 쓰임) = 예외 회당 기준 − 지금 금액 → 수기 조정 참고
  const rdA = { n: 0, amount: 0 }, rdP = { n: 0, amount: 0 };
  if (pay && a.slot !== '?') a.logs.forEach(function (l) {
    if (!l.ov || l.amount == null || l.issue || !(l.cat === 'reg' || (l.cat === 'noshow' && payType_(l.kind) === 'reg'))) return;
    if (l.ov.kind === 'unit' && pay.mode !== 'pct') { rdP.n++; rdP.amount += l.ov.value - l.amount; return; }
    const b = payLine_(Object.assign({}, l, { ov: null, unit: l.unitBase !== undefined ? l.unitBase : l.unit }), pay);
    if (b.amount != null) { rdA.n++; rdA.amount += l.amount - b.amount; }
  });
  a.pay.refDiff = { n: rdA.n + rdP.n, amount: rdA.amount + rdP.amount, applied: rdA, pending: rdP };
  const rk = {}, need = {}; a.logs.forEach(function (l) { (l.review || []).forEach(function (y) { rk[y.k] = 1; if (!y.seen) need[l.id] = 1; }); });
  a.pay.review = { keys: Object.keys(rk), lessons: a.logs.filter(function (l) { return l.review; }).length, need: a.pay.state === 'draft' && !a.pay.snap ? Object.keys(need).length : 0, at: rec && rec.reviewed ? rec.reviewed.at : '' };
  if (a.pay.snap) a.pay.changed = a.pay.snap.total !== a.pay.total || a.pay.snap.sig !== a.sig;   // 확정 뒤 기록·금액이 바뀜 (확정 금액은 그대로)
}
/* [12-24 진우님] 정산 예외 표시·분리 집계 — 보여 주는 응답에만 붙여요 (금액 계산·확정 저장 값·이력은 그대로).
   예외 수업 = 정산 예외 표시가 있는 수강권의 수업. 확정된 달은 확정 때 남긴 표시(확인필요 키 F:)로 봐서, 나중에 표시를 바꿔도 그 달 구분은 안 바뀌어요.
   일반 + 예외 = 수업 금액 합(lessons) — 수업 1건은 늘 한쪽에만 들어가요. */
function payExcOf_(l, live) {
  if (l.flag) return true;
  if ((l.review || []).some(function (y) { return String(y.k).indexOf('F:') === 0; })) return true;
  return l.cat === 'none' && !!live[l.id];   // 급여 미인정 수업은 확인필요 키가 없어서 지금 표시로 (0원이라 금액과 무관)
}
function payExcMark_(a) {   // a.logs·확정 내역에 exc 를 붙인 사본 + split
  const live = {}; a.logs.forEach(function (l) { if (l.flag) live[l.id] = 1; });
  const mark = function (l) { return payExcOf_(l, live) ? Object.assign({}, l, { exc: true }) : l; };
  const o = Object.assign({}, a, { logs: a.logs.map(mark), pay: Object.assign({}, a.pay) });
  if (a.pay.snap) o.pay.snap = Object.assign({}, a.pay.snap, a.pay.snap.lines ? { lines: a.pay.snap.lines.map(mark) } : {});
  const sp = { gen: { n: 0, amount: 0 }, exc: { n: 0, amount: 0 } };
  (o.pay.snap && o.pay.snap.lines || o.logs).forEach(function (l) { if (l.cat === 'none') return; const t = l.exc ? sp.exc : sp.gen; t.n++; if (!l.issue) t.amount += Number(l.amount || 0); });
  o.pay.split = sp; return o;
}
/* 강사 본인 응답: 예외 수업은 표시(exc)만 — 메모·단가/비율·회당 기준·적용 규칙·그 수업 금액은 보내지 않아요 (월 합계에는 그대로 들어 있어요).
   정산 예외 표시 없이 단가/비율만 따로 정한 수강권도 그 값(회당 기준·규칙)은 빼요 */
function payCoachLine_(l) {
  const rv = l.review || [], ov = !!l.ov || rv.some(function (y) { return String(y.k).indexOf('O:') === 0; });
  if (!l.exc && !ov) return l;
  const o = Object.assign({}, l); ['flag', 'ov', 'unitBase', 'newUnit', 'newAmount', 'review'].forEach(function (k) { delete o[k]; });
  o.unit = null; o.rule = '';
  if (l.exc) o.amount = l.cat === 'none' ? 0 : null;
  else { const r = rv.filter(function (y) { return !/^[FO]:/.test(String(y.k)); }); if (r.length) o.review = r; }
  return o;
}
function payCoachView_(a) {
  const p = a.pay, o = Object.assign({}, a, { logs: a.logs.map(payCoachLine_) }), need = {};
  o.logs.forEach(function (l) { (l.review || []).forEach(function (y) { if (!y.seen) need[l.id] = 1; }); });
  o.pay = Object.assign({}, p, { split: { exc: { n: p.split.exc.n } }, review: Object.assign({}, p.review, { keys: [], lessons: o.logs.filter(function (l) { return l.review; }).length, need: p.review.need ? Object.keys(need).length : 0 }) });
  delete o.pay.recLog; delete o.pay.refDiff;
  o.pay.costChanged = o.logs.filter(function (l) { return l.newUnit != null; }).length;
  const un = { n: p.unpaid.n, amount: 0 }; o.logs.forEach(function (l) { if (l.unpaid && l.cat !== 'none' && !l.issue) un.amount += Number(l.amount || 0); }); o.pay.unpaid = un;
  if (p.snap) o.pay.snap = Object.assign({}, p.snap, p.snap.lines ? { lines: p.snap.lines.map(payCoachLine_) } : {});
  return o;
}
function payView_(ym, who, rows) {
  const isAdmin = who.role === 'admin', me = staffRow_(who.slot);
  const all = rows || payMonth_(ym);
  const list = isAdmin ? all : all.filter(function (a) { return a.slot === who.slot && a.gen === me.gen; });   // 강사는 본인 것만
  const close = payRow_('close~' + ym), cur = today_().slice(0, 7), lg = payRow_('log~' + ym);
  const live = all.filter(function (a) { return a.logs.length; });
  const ready = live.every(function (a) { return a.slot !== '?' && a.ack && a.ack.valid && !a.pay.issues.length; }) && all.every(function (a) { return !a.missing.length; }) && live.length > 0 && ym < cur;
  const td = today_(), asOf = ym < cur ? '' : addDays_(td, -1);   // [12-21] 이번 달은 어제 수업까지 집계 (지난달은 끝까지)
  return { ok: true, ym: ym, asOf: asOf, today: td, trial: payTrial_(ym), officialFrom: PAY_OFFICIAL_FROM_, from: payFrom_(), closed: !!(close && close.closed), close: close ? { at: close.at, by: close.by, trial: !!close.trial, log: isAdmin ? (close.log || []) : [] } : null,
    ready: isAdmin ? ready : undefined, coaches: list.map(function (a) { const o = payExcMark_(a); return isAdmin ? o : payCoachView_(o); }),
    total: isAdmin ? all.reduce(function (s, a) { return s + (a.pay.snap ? a.pay.snap.total : a.pay.total); }, 0) : undefined, log: isAdmin && lg ? lg.log || [] : [] };
}
function payOldCheck_(ym) {
  if (ym < payFrom_()) throw new Error('TOO_OLD');
  const lim = new Date(Date.parse(today_() + 'T00:00:00Z') - PAY_MAX_BACK_DAYS_ * 864e5).toISOString().slice(0, 7);
  if (ym < lim) throw new Error('TOO_OLD');
}
function payLog_(ym, e) {
  const id = 'log~' + ym, row = payRow_(id) || { log: [] };
  teamSave_('payroll', id, { kind: 'log', ym: ym, log: (row.log || []).concat([e]).slice(-300) });
}
function payMoneyList_(xs) {
  return (Array.isArray(xs) ? xs : []).slice(0, 20).map(function (x) {
    const amount = Number(x && x.amount), why = String(x && x.why || '').trim().slice(0, 100);
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('BAD_PAY');
    if (amount > 0 && !why) throw new Error('NEED_WHY');
    return x && x.adj ? { amount: amount, why: why, adj: true } : { amount: amount, why: why };   // adj = 수기 조정 (보너스·기타 차감과 구분해서 보여요, 합계는 같은 칸)
  }).filter(function (x) { return x.amount > 0; });
}
function payCoachOf_(ym, slot, gen) {
  const a = payMonth_(ym).filter(function (x) { return x.slot === slot && x.gen === Number(gen); })[0];
  if (a) return a;
  const st = staffRow_(slot); if (!slot || teamCodes_().indexOf(slot) < 0) throw new Error('NOT_FOUND');
  const e = { slot: slot, gen: Number(gen), logs: [], missing: [], total: 0, reg: 0, service: 0, abs: 0, alias: st.alias, past: st.gen !== Number(gen), setting: paySettingOf_(slot, Number(gen), ym), ack: null };
  e.sig = paySig_([], []); payAmounts_(e, ym); return e;   // 수업이 없어도 기본급만 있는 달
}
function paySnap_(a) { return { total: a.pay.total, base: a.pay.base, lessons: a.pay.lessons, cats: a.pay.cats, bonus: a.pay.bonus, deduct: a.pay.deduct, sig: a.sig, setting: a.setting,
  lines: a.logs.map(function (l) { return { id: l.id, date: l.date, name: l.name, kind: l.kind, status: l.status, salary: l.salary, cat: l.cat, passType: l.passType, regular: l.regular, unit: l.unit, rule: l.rule, amount: l.amount, src: l.src, slot: l.slot, writer: l.writer, review: l.review || null }; }) }; }

function payReviewed_(row, a, now, who) {
  const ks = {}; ((row.reviewed && row.reviewed.keys) || []).concat(a.pay.review.keys).forEach(function (k) { ks[k] = 1; });
  return { keys: Object.keys(ks).slice(-500), at: now, by: who.slot };
}
function teamPay_(req, who) {
  const act = String(req.act || 'month');
  if (act === 'setHist') {   // 급여 설정 이력 (대표): 적용 시작 월별 기준
    adminOnly_(who); const slot = String(req.slot || ''); if (teamCodes_().indexOf(slot) < 0) throw new Error('BAD_SLOT');
    const st = staffRow_(slot), row = payRow_('set~' + payKey_(slot, st.gen));
    return { ok: true, slot: slot, gen: st.gen, hist: row && row.hist ? row.hist : st.pay ? [{ from: payFrom_(), pay: st.pay, at: '', by: '', why: '이전 설정' }] : [] };
  }
  if (act === 'setPreview' || act === 'setting') { adminOnly_(who); return act === 'setting' ? teamLocked_(function () { return paySetting_(req, who, act); }) : paySetting_(req, who, act); }
  const ym = payYm_(req.ym);
  payOldCheck_(ym);
  if (act === 'month') return payView_(ym, who);
  return teamLocked_(function () {
    const now = new Date().toISOString();
    if (act === 'ack') {   // 강사 본인 월 횟수 확인 (일지가 있고 미작성 예약이 없고 마감 전)
      if (ym > today_().slice(0, 7)) throw new Error('BAD_MONTH');
      if (payClosed_(ym)) throw new Error('CLOSED');
      const me = staffRow_(who.slot), a = payMonth_(ym).filter(function (x) { return x.slot === who.slot && x.gen === me.gen; })[0];
      if (!a || !a.logs.length) throw new Error('NO_LOGS');
      if (a.missing.length) throw new Error('MISSING_LOGS');
      const was = payRow_('ack~' + ym + '~' + payKey_(a.slot, a.gen));
      if (was && was.sig === a.sig && Number(was.amount) === Number(a.pay.total)) return payView_(ym, who);   // 이미 같은 내용으로 확인함 (두 번 눌러도 한 번)
      teamSave_('payroll', 'ack~' + ym + '~' + payKey_(a.slot, a.gen), { kind: 'ack', ym: ym, slot: a.slot, gen: a.gen, count: a.total, amount: a.pay.total, sig: a.sig, at: now, by: who.slot });
      // [12-21] 대표에게 '확인 완료' 전달 (대표 알림)
      if (typeof notice_ === 'function') notice_('급여 확인 완료', { slot: a.slot, coach: a.alias, ym: ym, by: who.slot, detail: ym + ' · 인정 ' + a.total + '회 · 세전 ' + String(a.pay.total).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원' + (was ? ' (재확인)' : '') });
      return payView_(ym, who);
    }
    adminOnly_(who);
    if (act === 'teacher') {   // 실제 수업 강사 지정 (대표가 대신 작성한 일지 등)
      if (payClosed_(ym)) throw new Error('CLOSED');
      const id = String(req.id || ''), r = trainingNow_().filter(function (x) { return x._id === id; })[0];
      if (!r || String(r.date).slice(0, 7) !== ym) throw new Error('NOT_FOUND');
      const slot = String(req.slot || ''); if (teamCodes_().indexOf(slot) < 0) throw new Error('BAD_SLOT');
      const st = staffRow_(slot), before = payMonth_(ym).filter(function (a) { return a.logs.some(function (l) { return l.id === id; }); })[0];
      [[before && before.slot, before && before.gen], [slot, st.gen]].forEach(function (x) { if (!x[0] || x[0] === '?') return; const rr = payRow_('rec~' + ym + '~' + payKey_(x[0], x[1])); if (rr && rr.state && rr.state !== 'draft') throw new Error('CONFIRMED'); });
      const why = String(req.why || '').slice(0, 100);
      applyOps_('training', [{ op: 'patch', id: id, data: { teacher: slot, teacherGen: st.gen, teacherLog: (r.teacherLog || []).concat([{ at: now, by: who.slot, from: before ? before.slot : '', to: slot, why: why }]).slice(-20) } }]); bumpCols_(['training']);
      payLog_(ym, { at: now, by: who.slot, act: '수업 강사 지정', id: id, before: before ? before.alias : '', after: st.alias, why: why });
      return payView_(ym, who);
    }
    if (act === 'rebase') {   // 결제금액 수정 → 미확정 정산의 회당 기준 다시 계산 (대표 확인 뒤, 전후 기록)
      const pid = String(req.passId || ''), p = passesNow_().filter(function (x) { return x._id === pid; })[0]; if (!p) throw new Error('NOT_FOUND');
      const why = String(req.why || '').trim().slice(0, 100); if (!why) throw new Error('NEED_WHY');
      if (payClosed_(ym)) throw new Error('CLOSED');
      const nu = Math.round(Number(p.cost || 0) / Number(p.regular)), rows = payMonth_(ym), ops = [], hit = {}, trs = {};
      trainingNow_().forEach(function (r) { trs[r._id] = r; });
      rows.forEach(function (a) { a.logs.forEach(function (l) { if (l.passId === pid && l.newUnit != null) { if (a.pay.state !== 'draft') throw new Error('CONFIRMED'); hit[payKey_(a.slot, a.gen)] = a; ops.push({ op: 'patch', id: l.id, data: { basis: Object.assign({}, trs[l.id].basis, { unit: nu, cost: Number(p.cost || 0), rebasedAt: now, rebasedBy: who.slot, unitBefore: l.unit }) } }); } }); });
      if (!ops.length) throw new Error('NO_CHANGE');
      applyOps_('training', ops); bumpCols_(['training']);
      const after = payMonth_(ym);
      Object.keys(hit).forEach(function (k) { const b = after.filter(function (a) { return payKey_(a.slot, a.gen) === k; })[0]; payLog_(ym, { at: now, by: who.slot, act: '결제금액 변경 재계산', slot: hit[k].slot, gen: hit[k].gen, passId: pid, before: hit[k].pay.total, after: b ? b.pay.total : null, why: why }); });
      return payView_(ym, who, after);
    }
    const slot = String(req.slot || ''), gen = Number(req.gen) || 0;
    if (act === 'adj' || act === 'review' || act === 'confirm' || act === 'unconfirm' || act === 'paid') {
      const a = payCoachOf_(ym, slot, gen), id = 'rec~' + ym + '~' + payKey_(slot, gen), row = payRow_(id) || { kind: 'rec', ym: ym, slot: slot, gen: gen, trial: payTrial_(ym), state: 'draft', bonus: [], deduct: [], log: [] };
      const next = Object.assign({}, row); delete next._id; const st = row.state || 'draft';
      const logIt = function (what, before, after, why, items) {   // items = [12-18] 확인필요 항목 (회원·날짜·사유) — 이력 줄을 펼치면 보여요
        const x = items && items.length ? { items: items } : {};
        next.log = (next.log || []).concat([Object.assign({ at: now, by: who.slot, act: what, before: before, after: after, why: why || '' }, x)]).slice(-100); payLog_(ym, Object.assign({ at: now, by: who.slot, act: what, slot: slot, gen: gen, before: before, after: after, why: why || '' }, x)); };
      const reviewItems = function (a) { return a.logs.filter(function (l) { return l.review; }).slice(0, 60).map(function (l) { return { date: l.date, name: l.name, t: l.review.map(function (y) { return y.t; }).join(', '), amount: l.amount }; }); };
      const moneyItems = function (r) {   // [12-19] 기본급 조정·보너스·기타 차감 (수기 조정 구분) — 이력 줄을 펼치면 사유·금액
        const out = []; if (r.baseAdj) out.push({ name: '기본급 조정', t: r.baseAdj.why, amount: r.baseAdj.amount });
        (r.bonus || []).forEach(function (x) { out.push({ name: x.adj ? '수기 조정(+)' : '보너스', t: x.why, amount: x.amount }); });
        (r.deduct || []).forEach(function (x) { out.push({ name: x.adj ? '수기 조정(−)' : '기타 차감', t: x.why, amount: -x.amount }); });
        return out;
      };
      if (act === 'adj') {   // 그 달 기본급 조정·보너스·기타 차감 (확정 전만, 강사 설정은 바뀌지 않아요)
        if (st !== 'draft') throw new Error('CONFIRMED');
        if (payClosed_(ym)) throw new Error('CLOSED');
        if (req.baseAdj !== undefined) {
          if (req.baseAdj === null) next.baseAdj = null;
          else { const v = Number(req.baseAdj.amount), w = String(req.baseAdj.why || '').trim().slice(0, 100); if (!Number.isSafeInteger(v) || v < 0) throw new Error('BAD_PAY'); if (!w) throw new Error('NEED_WHY'); next.baseAdj = { amount: v, why: w }; }
        }
        if (req.bonus !== undefined) next.bonus = payMoneyList_(req.bonus);
        if (req.deduct !== undefined) next.deduct = payMoneyList_(req.deduct);
        teamSave_('payroll', id, next);
        const b = payCoachOf_(ym, slot, gen);
        logIt('기본급·보너스·차감 변경', a.pay.total, b.pay.total, '', moneyItems(next));
      } else if (act === 'review') {   // [12-18] 확인필요 항목 '확인됨' (대표, 확정 전)
        if (st !== 'draft') throw new Error('CONFIRMED');
        if (!a.pay.review.keys.length) throw new Error('NO_CHANGE');
        next.reviewed = payReviewed_(row, a, now, who);
        logIt('확인필요 확인됨', null, null, a.pay.review.lessons + '건', reviewItems(a));
      } else if (act === 'confirm') {
        if (st !== 'draft') throw new Error('CONFIRMED');
        if (a.pay.issues.length) throw new Error('HAS_ISSUES');
        next.state = 'confirmed'; next.snap = paySnap_(a); next.trial = payTrial_(ym);
        if (a.pay.review.keys.length) next.reviewed = payReviewed_(row, a, now, who);   // 확정 = 그 달 확인필요 항목도 확인한 것으로
        logIt(payTrial_(ym) ? '검증용 확정' : '확정', null, a.pay.total, a.pay.review.lessons ? '확인필요 ' + a.pay.review.lessons + '건 포함' : '', reviewItems(a).concat(moneyItems(row)));
      } else if (act === 'unconfirm') {
        if (st === 'paid') throw new Error('PAID');
        if (st !== 'confirmed') throw new Error('NOT_CONFIRMED');
        if (payClosed_(ym)) throw new Error('CLOSED');
        const why = String(req.why || '').trim().slice(0, 100); if (!why) throw new Error('NEED_WHY');
        const old = row.snap ? row.snap.total : null; next.state = 'draft'; next.snap = null;
        logIt('확정 취소', old, null, why);
      } else {   // 지급 완료
        if (st !== 'confirmed') throw new Error('NOT_CONFIRMED');
        const on = String(req.paidOn || ''); if (!isDate_(on)) throw new Error('BAD_DATE');
        const amt = Number(req.paidAmount); if (!Number.isSafeInteger(amt) || amt < 0) throw new Error('BAD_PAY');
        next.state = 'paid'; next.paidOn = on; next.paidAmount = amt;
        logIt(payTrial_(ym) ? '검증용 지급 완료 기록' : '지급 완료', row.snap ? row.snap.total : null, amt, String(req.why || ''));
      }
      teamSave_('payroll', id, next);
      return payView_(ym, who);
    }
    const id = 'close~' + ym, row = payRow_(id) || { kind: 'close', ym: ym, closed: false, log: [] }, next = Object.assign({}, row); delete next._id;
    if (act === 'close') {
      if (row.closed) throw new Error('CLOSED');
      const v = payView_(ym, who);
      if (!v.ready) throw new Error('NOT_READY');
      const snap = {}; v.coaches.forEach(function (a) { snap[payKey_(a.slot, a.gen)] = { alias: a.alias, total: a.total, reg: a.reg, service: a.service, abs: a.abs, sig: a.sig, amount: a.pay.snap ? a.pay.snap.total : a.pay.total, state: a.pay.state, cats: a.pay.cats }; });
      Object.assign(next, { closed: true, trial: payTrial_(ym), at: now, by: who.slot, snap: snap, log: (row.log || []).concat([{ at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감' : '마감' }]).slice(-50) });
      payLog_(ym, { at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감' : '마감' });
    } else if (act === 'reopen') {
      if (!row.closed) throw new Error('NOT_CLOSED');
      if (payRows_().some(function (r) { return r.kind === 'rec' && r.ym === ym && r.state === 'paid'; })) throw new Error('PAID');   // 지급 완료된 달은 풀 수 없어요
      const why = String(req.why || '').trim().slice(0, 100); if (!why) throw new Error('BAD_REQ');
      Object.assign(next, { closed: false, log: (row.log || []).concat([{ at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감 해제' : '마감 해제', why: why }]).slice(-50) });
      payLog_(ym, { at: now, by: who.slot, act: payTrial_(ym) ? '검증용 마감 해제' : '마감 해제', why: why });
      const acks = payRows_().filter(function (r) { return r.kind === 'ack' && r.ym === ym; });   // 마감 해제 뒤에는 강사 재확인이 필요해요
      if (acks.length) { applyOps_('payroll', acks.map(function (r) { return { op: 'del', id: r._id }; })); bumpCols_(['payroll']); }
    } else throw new Error('BAD_OP');
    teamSave_('payroll', id, next);
    return payView_(ym, who);
  });
}

/* 급여 설정 저장(적용 시작 월) · 미리보기(미확정 달의 바뀌는 금액, 저장 안 함). 확정·지급된 달은 확정 때 금액 그대로. */
function paySetting_(req, who, act) {
  const slot = String(req.slot || ''); if (teamCodes_().indexOf(slot) < 0) throw new Error('BAD_SLOT');
  const st = staffRow_(slot); if (st.stopped) throw new Error('STOPPED');
  const from = payYm_(req.from), pay = payOk_(req.pay), cur = today_().slice(0, 7);
  if (from < payFrom_()) throw new Error('BAD_MONTH');
  const months = []; for (var m = from; m <= cur; m = payNextYm_(m)) months.push(m);
  const id = 'set~' + payKey_(slot, st.gen), row = payRow_(id);
  const hist0 = row && row.hist && row.hist.length ? row.hist : (st.pay ? [{ from: payFrom_(), pay: st.pay, at: '', by: '', why: '이전 설정' }] : []);
  const now = new Date().toISOString(), hist = hist0.filter(function (h) { return h.from !== from; }).concat([{ from: from, pay: pay, at: now, by: who.slot, why: String(req.why || '').slice(0, 100) }]);
  const one = function (ym) { const a = payMonth_(ym).filter(function (x) { return x.slot === slot && x.gen === st.gen; })[0] || payCoachOf_(ym, slot, st.gen); return { total: a.pay.total, state: a.pay.state, issues: a.pay.issues.length }; };
  const before = months.map(one);
  PAY_SET_OVERRIDE_ = { id: id, hist: hist };
  var after; try { after = months.map(one); } finally { PAY_SET_OVERRIDE_ = null; }
  const diff = months.map(function (ym, i) { return { ym: ym, before: before[i].total, after: after[i].total, state: before[i].state, kept: before[i].state !== 'draft', closed: payClosed_(ym), issuesAfter: after[i].issues }; });
  if (act === 'setPreview') return { ok: true, preview: diff };
  teamSave_('payroll', id, { kind: 'set', slot: slot, gen: st.gen, hist: hist });
  writeStaff_(slot, { pay: pay });   // 강사 설정 화면에 보이는 현재 값
  diff.forEach(function (d) { if (d.before !== d.after && !d.kept) payLog_(d.ym, { at: now, by: who.slot, act: '급여 설정 변경 (' + from + '부터 적용)', slot: slot, gen: st.gen, before: d.before, after: d.after, why: String(req.why || '') }); });
  return { ok: true, changed: diff, hist: hist };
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
  if (req.op === 'tlesson' && req.act === 'complete') {   // 작성자 기록 · 대표가 쓰면 실제 진행 강사 지정 가능
    PAY_WHO_ = who;
    try {
      const out = PAY_TOP0_(req, who);
      if (who.role === 'admin' && req.teacher) { const d = String((req.rec && req.rec.date) || ''), id = out && (out.id || (out.rec && out.rec._id)) || String(req.id || '') || String(req.clientId || '') + '_' + d; payTeachOps_([{ col: 'training', op: 'patch', id: id, data: { teacher: String(req.teacher) } }], who, true); }
      return out;
    } finally { PAY_WHO_ = null; }
  }
  if (req.op === 'tstaff' && req.pay != null) throw new Error('USE_PAY_SETTING');   // 급여 설정은 적용 시작 월과 함께 tpay setting 으로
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
  payTeachOps_(tr, who);
  PAY_WHO_ = who;
  try { return PAY_GUARD0_(ops, who); } finally { if (!tr.length) PAY_WHO_ = null; }   // 저장(applyOps_)까지 작성자를 알아야 해요 → applyOps_ 뒤 비워요
};

/* 실제 진행 강사 (12-17 진우님): 저장 때 지급 대상을 고정해요 (예약 강사, 예약 없으면 작성 강사). 회원 담당이 바뀌어도 지난 수업은 그대로.
   작성자(writer)는 따로 기록. 대표만 실제 진행 강사(teacher)를 지정·변경하고, 바꿀 때마다 이력(teacherLog·정산 이력)을 남겨요. */
var PAY_WHO_ = null;
const PAY_KEEP_ = ['writer', 'writerGen', 'payTo', 'payToGen', 'paySrc', 'teacher', 'teacherGen', 'teacherLog'];
function payTeachOps_(tr, who, apply) {
  if (!tr.length) return;
  const ex = docsById_('training', tr.map(function (o) { return o.id; })), now = new Date().toISOString(), isAdmin = who.role === 'admin';
  tr.forEach(function (o) {
    if (!o.data || typeof o.data !== 'object') return;
    const old = ex[o.id] || {}, want = o.data.teacher;
    delete o.data.teacherGen; delete o.data.teacherLog;
    if (want === undefined || String(want || '') === String(old.teacher || '')) { delete o.data.teacher; return; }   // 그대로 (저장 때 예전 값 유지)
    if (!isAdmin) throw new Error('FORBIDDEN');
    const slot = String(want || '');
    if (slot && teamCodes_().indexOf(slot) < 0) throw new Error('BAD_SLOT');
    const ym = String(o.data.date || old.date || '').slice(0, 7), st = slot ? staffRow_(slot) : null;
    if (ym && payClosed_(ym)) throw new Error('CLOSED');
    const before = ym ? payMonth_(ym).filter(function (a) { return a.logs.some(function (l) { return l.id === o.id; }); })[0] : null;
    [[before && before.slot, before && before.gen], [slot, st && st.gen]].forEach(function (x) { if (!ym || !x[0] || x[0] === '?') return; const rr = payRow_('rec~' + ym + '~' + payKey_(x[0], x[1])); if (rr && rr.state && rr.state !== 'draft') throw new Error('CONFIRMED'); });
    o.data.teacher = slot || null; o.data.teacherGen = st ? st.gen : null;
    o.data.teacherLog = (old.teacherLog || []).concat([{ at: now, by: who.slot, from: before ? before.slot : '', to: slot, why: '일지 저장 때 지정' }]).slice(-20);
    if (ym && old._id) payLog_(ym, { at: now, by: who.slot, act: '수업 강사 지정', id: o.id, before: before ? before.alias : '', after: st ? st.alias : '자동', why: '일지 저장 때 지정' });
  });
  if (apply) { applyOps_('training', tr.filter(function (o) { return o.data && o.data.teacherLog; })); bumpCols_(['training']); }
}
function payStamp_(ops) {
  const W = ops.filter(function (o) { return o.op === 'put' && o.data && typeof o.data === 'object'; });   // 사람이 저장하는 put 만 (시스템 patch 는 그대로)
  if (!W.length) return;
  const ex = docsById_('training', W.map(function (o) { return o.id; }));
  var bk = null;
  W.forEach(function (o) {
    const old = ex[o.id] || null, d = o.data;
    if (old) PAY_KEEP_.forEach(function (k) { if (d[k] === undefined && old[k] != null) d[k] = old[k]; });   // 화면이 모르는 칸도 다시 저장할 때 지우지 않아요
    const kind = d.kind !== undefined ? d.kind : old && old.kind, date = String(d.date || (old && old.date) || ''), cid = String(d.clientId || (old && old.clientId) || '');
    if (PAY_WHO_ && !(old && old.writer) && d.writer === undefined && kind) { d.writer = PAY_WHO_.slot; d.writerGen = staffRow_(PAY_WHO_.slot).gen; }
    const moved = old && old.date && d.date && old.date !== d.date;
    if (kind && cid && date && (!(old && old.payTo) || moved) && (d.payTo === undefined || moved)) {
      if (!bk) { bk = {}; schedLive_('bookings').forEach(function (b) { if (b.clientId && b.coach && b.type !== '개인일정') bk[b.clientId + '|' + b.date] = b; }); }
      const bid = d.bk !== undefined ? d.bk : old && old.bk;   // [12-23] 같은 날 두 번 수업: 일지의 예약(bk)이 있으면 그 예약 강사
      const b = (bid ? schedLive_('bookings').filter(function (x) { return x._id === bid; })[0] : null) || (bid ? null : bk[cid + '|' + date]), w = d.writer || (old && old.writer);
      if (b) { d.payTo = b.coach; d.payToGen = Number(b.gen) || staffRow_(b.coach).gen; d.paySrc = '예약 강사'; }
      else if (w) { d.payTo = w; d.payToGen = d.writerGen || (old && old.writerGen) || staffRow_(w).gen; d.paySrc = '작성 강사'; }
    }
  });
}
var PAY_APPLY0_ = applyOps_;
applyOps_ = function (col, ops) {
  if (col === 'training' && Array.isArray(ops) && ops.length) { try { payStamp_(ops); } catch (e) { if (e && /CLOSED|FORBIDDEN|BAD_SLOT|CONFIRMED/.test(e.message)) throw e; } }
  const out = PAY_APPLY0_.apply(this, arguments);
  if (col === 'training') PAY_WHO_ = null;
  return out;
};

/* 강사 급여 설정 검사 (12-17 진우님 Q1·Q3·Q4) — 원본 payOk_ 대신
   { base, mode:'fixed'|'pct', rate|pct: 기본값(null = 미설정), rules:[{count, rate}|{count, pct}] (방식과 같은 단위, 0개 가능),
     svcRate, trialRate: 서비스·체험 회당 고정(null = 미설정, 0원 가능) } */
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
