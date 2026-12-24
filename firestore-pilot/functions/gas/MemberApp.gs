/**
 * 바디오프짐 회원 앱(블랙 앤 옐로우 화면)용 서버 코드
 * Code.gs 의 capi() 가 두 곳에서 불러요.
 *   ① op:'view' 응답에 memberExtra_() 결과를 더해요 (회원 유형 · 발행된 기능검사 · 심폐지구력 기록 · 통증 앞/뒤 부위 · 메모와 코치님 답장 · 행운쪽지 본 날)
 * 기능검사 발행(apub 탭)과 결과 리포트 발행(reports 탭)은 서로 따로예요. 회원에게는 각각 발행된 것만 보내요.
 *   ② MA_OPS_ 에 있는 요청 → memberOp_()
 *      cond     컨디션(수면 시간·식단 포함)·메모·통증을 한 번에 저장
 *      mread    코치님 답장 한 건을 읽었다고 저장 (회원별·답장별)
 *      mcancel  코치님이 확인하기 전의 메모 하나를 취소 (컨디션·통증 기록은 그대로)
 *      mfortune 오늘 행운쪽지 팝업을 자동으로 보여줬다고 저장 / open:true 면 쿠키를 열어 쪽지를 봤다고 저장 (회원별, 날짜별)
 * 읽음·행운쪽지 기록은 'memberstate' 탭에 회원 한 줄씩 저장해요 (코치 화면은 이 탭을 읽거나 쓰지 않아요).
 * 회원 본인 것만 읽고 써요. 회원은 로그인 정보(token)로만 확인되고, 다른 회원의 아이디를 보낼 방법이 없어요.
 * Calc.gs(bogCalc_)가 같은 프로젝트에 있어야 해요.
 * 버전: 이 파일을 바꾸면 MA_VERSION_ 을 올리고 apps-script/VERSIONS.md 에 적어 주세요. 회원앱(CLUB)·강사앱(TEAM) 서버가 같은 최종본을 써요.
 */

// 코치 앱의 영역 이름·순서와 같아요 (coach index.html 의 WLAX · ATAX)
const MA_AX_GENERAL_ = ['하체 가동성', '발목 가동성', '한발 지지력', '좌우 균형', '반사적 코어', '몸통 안정성', '상체 근력', '어깨 가동성', '한 발 균형', '체간 지구력', '심폐지구력'];
const MA_AX_ATHLETE_ = ['발목 가동성', '고관절 가동성', '어깨 가동성', '스쿼트·정렬', '착지 조절', '동적 균형', '코어 지구력', '코어 파워', '종아리 지구력', '점프력', '한 발 순발력', '측방 민첩성', '상체 순발력', '악력', '상체 안정성', '심폐지구력', '좌우 균형'];
const MA_VERSION_ = 'memberapp-2026-12-18.1';   // 12-18 검사 완료 = 회원앱 자동 반영(발행 단계 없음, 저장값 그대로), 임시저장은 강사만
/** 직접 실행용: 이 프로젝트에 들어 있는 Calc.gs·MemberApp.gs 버전을 실행 로그에 보여줘요 (아무것도 바꾸지 않아요) */
function serverFileVersions() {
  Logger.log('Calc.gs: ' + (typeof BOG_CALC_VERSION_ !== 'undefined' ? BOG_CALC_VERSION_ : '버전 표시 없음(2026-12-16 이전 파일)') + ' · MemberApp.gs: ' + MA_VERSION_);
}
// 코치 앱이 '임시 기준'으로 두고 고객 리포트 '한눈에 보기'에서 빼는 영역 (coach index.html 의 isTempAx: WLAX·ATAX 4번째 값이 1이고, 선수의 JUDGED_TMP 는 제외)
// 회원 앱 기능검사 그래프에서도 똑같이 빼요. 코치 앱에서 이 목록이 바뀌면 여기도 같이 바꿔 주세요.
const MA_TMP_GENERAL_ = ['한 발 균형', '체간 지구력', '심폐지구력'];
const MA_TMP_ATHLETE_ = ['고관절 가동성', '어깨 가동성', '코어 지구력', '코어 파워', '악력', '심폐지구력'];
const MA_ISO_ = /^\d{4}-\d{2}-\d{2}$/;

// 코치가 회원 정보에서 고른 구분: 웰니스러버(예전 값 '일반' 포함) = 일반인, 그 밖 = 선수 (코치 앱 isWLType 과 같아요)
function memberType_(c) { return (c && (c.type === '웰니스러버' || c.type === '일반')) ? 'general' : 'athlete'; }

function memberExtra_(c, today) {
  const out = { type: memberType_(c), assess: null, cardio: null, painDetail: {}, memos: [], fortuneSeen: false, fortuneOpened: false };
  try { apubMigrateOnce_(); } catch (e) { /* 다음 요청 때 다시 해요 */ }
  try { out.assess = assessOf_(c, today); } catch (e) { out.assess = null; }
  try { out.cardio = cardioOf_(c); } catch (e) { out.cardio = null; }
  try { out.result = maResult_(c); } catch (e) { out.result = null; }   // [12-18] 완료한 최신 심폐지구력 (저장값으로 바로 계산)
  try {
    const st = mstateGet_(c._id);
    out.fortuneSeen = st.fortune === today;          // 오늘 팝업을 이미 자동으로 띄웠어요
    out.fortuneOpened = st.opened === today;         // 오늘 쿠키를 열어 쪽지를 봤어요
    out.memos = memosOf_(c._id, today, st.reads || {});
  } catch (e) { out.memos = []; out.fortuneSeen = false; out.fortuneOpened = false; }
  try {   // 오늘 컨디션의 수면 시간·식단, 그리고 강사가 대신 입력했는지 (회원 화면 미리 채우기용)
    const ck = rowById_('checkins', c._id + '_' + today);
    if (ck) out.dailyMore = { sleepH: ck.sleepH == null || ck.sleepH === '' ? null : Number(ck.sleepH), diet: String(ck.diet || ''), dietMemo: String(ck.dietMemo || ''), sore: String(ck.sore || ''), by: String(ck.by || '') };
  } catch (e) { /* 미리 채우기만 빠져요 */ }
  try {
    const p = rowById_('selfpain', c._id + '_' + today);
    (p && p.items || []).forEach(function (x) { if (x && x.d) out.painDetail[String(x.r)] = String(x.d); });
  } catch (e) { /* 앞/뒤 표시만 빠져요 */ }
  return out;
}

// 같은 날 검사가 여러 개면 마지막에 고친 것 하나만 써요 (검사일 기준으로 중복 없이)
function maByDate_(rows) {
  const m = {};
  rows.forEach(function (r) { const d = String(r.date); if (!m[d] || String(r.updatedAt || '') >= String(m[d].updatedAt || '')) m[d] = r; });
  return Object.keys(m).sort().map(function (d) { return m[d]; });
}

/* ───────── 기능검사 발행 (apub 탭) ─────────
   코치가 "기능검사 발행"을 누르면 그 순간의 검사 내용을 apub 탭에 복사해 둬요 (id = 검사 id).
   { clientId, date, snap: 검사 입력값 사본(코치 의견 제외), at: 발행 시각 }
   - 회원은 이 발행본만 봐요. 검사를 고쳐 저장만 하면 회원 화면은 그대로이고, 다시 발행해야 바뀌어요.
   - 발행 취소 = 이 줄을 지워요. 결과 리포트(reports 탭)와는 서로 영향을 주지 않아요. */
const MA_APUB_ = 'apub';
const MA_APUB_DROP_ = ['_id', 'owner', 'coachOpinion', 'coachHome', 'coachNext'];   // 발행본에 넣지 않는 칸 (코치 의견은 리포트로만 공개)
function apubSnap_(a) {
  const o = {};
  Object.keys(a || {}).forEach(function (k) { if (MA_APUB_DROP_.indexOf(k) < 0) o[k] = a[k]; });
  return o;
}

/* 업데이트 호환: 이 코드 전에는 "리포트를 발행한 검사"가 회원 앱 기능평가에 보였어요.
   그 검사들이 사라지지 않도록, 처음 한 번만 리포트가 발행된 검사를 기능검사 발행본으로 옮겨요.
   리포트가 없는(미발행) 검사는 옮기지 않아요. 이미 발행본이 있으면 건드리지 않아요. 기존 탭은 바꾸거나 지우지 않아요. */
const MA_APUB_MIG_ = 'APUB_MIG_V1';
function apubMigrateOnce_() {
  if (props_()[MA_APUB_MIG_]) return 0;
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const sp = PropertiesService.getScriptProperties();
    if (sp.getProperty(MA_APUB_MIG_)) return 0;
    const n = apubMigrate_();
    sp.setProperty(MA_APUB_MIG_, new Date().toISOString() + ' · ' + n + '건');
    if (PROPS_) PROPS_[MA_APUB_MIG_] = '1';
    return n;
  } finally { lock.releaseLock(); }
}
function apubMigrate_() {
  const as = {}; rows_('assessments').forEach(function (a) { as[a._id] = a; });
  const have = {}; rows_(MA_APUB_).forEach(function (p) { have[p._id] = true; });
  const ops = [];
  rows_('reports').forEach(function (r) {
    const a = as[r._id];
    if (!a || a.clientId !== r.clientId || have[a._id]) return;
    have[a._id] = true;
    ops.push({ op: 'put', id: a._id, data: { clientId: a.clientId, date: String(a.date || ''), snap: apubSnap_(a), at: String(r.at || new Date().toISOString()), from: 'report' } });
  });
  if (ops.length) { applyOps_(MA_APUB_, ops); bumpCols_([MA_APUB_]); }
  return ops.length;
}
/** 직접 실행용: 예전 공개 기록 옮기기 결과를 확인해요 (이미 했으면 다시 하지 않아요) */
function migrateAssessPublish() {
  const n = apubMigrateOnce_();
  Logger.log('기능검사 발행 분리: ' + (PropertiesService.getScriptProperties().getProperty(MA_APUB_MIG_) || '') + (n ? ' (이번에 ' + n + '건 옮김)' : ' (이미 완료)'));
}

/* ── [12-18 진우님] 검사 상태: 검사지 [검사 완료] = 회원앱에 바로 반영, [임시저장] = 강사만 ──
   기능평가 fSt · 심폐지구력 rSt ('done' 완료 / 'draft' 작성 중). 완료한 검사는 고쳐 저장하면 회원앱도 그 값으로 바로 바뀌어요(사본 없이 저장값 그대로).
   상태 칸이 없는 예전 검사: 기능평가는 발행본(apub)이 있으면 완료, 심폐지구력은 공개한 결과(results) 날짜까지 완료. 그 밖은 작성 중 (공개하지 않은 검사를 새로 공개하지 않아요).
   코치 화면(index.html fState·rState)과 같은 규칙이에요. 계산식·평가 기준(Calc.gs)은 그대로예요. */
const MA_META_ = ['_id', 'clientId', 'date', 'sex', 'dob', 'height', 'weight', 'sit', 'hand', 'hours', 'years', 'painloc', 'vas', 'examiner', 'examinerSlot', 'updatedAt', 'createdAt', 'id', 'name', 'cv', 'coachOpinion', 'coachHome', 'coachNext', 'owner', 'fSt', 'rSt', 'fAt', 'rAt'];
function maHas_(v) { return v !== undefined && v !== null && v !== ''; }
function maIsFunc_(r) { return Object.keys(r || {}).some(function (k) { return MA_META_.indexOf(k) < 0 && !/^run/.test(k) && !/^ob_/.test(k) && maHas_(r[k]); }); }
function maIsRun_(r) { return !!r && (maHas_(r.runDist) || !!r.runTime); }
function maStates_(cid) {   // 예전 검사 판정에 쓰는 발행본 id·공개 날짜
  const pub = {}; crow_(MA_APUB_).forEach(function (p) { if (p && p.clientId === cid) pub[p._id] = true; });
  const res = crow_('results').filter(function (x) { return x._id === cid; })[0];
  return { pub: pub, until: res && res.snap && MA_ISO_.test(String(res.snap.date || '')) ? String(res.snap.date) : '', res: res };
}
function maFState_(r, S) { return r.fSt === 'done' || r.fSt === 'draft' ? r.fSt : S.pub[r._id] ? 'done' : 'draft'; }
function maRState_(r, S) { return r.rSt === 'done' || r.rSt === 'draft' ? r.rSt : S.until && String(r.date) <= S.until ? 'done' : 'draft'; }
function maDoneFunc_(c, today, S) { S = S || maStates_(c._id); return crow_('assessments').filter(function (a) { return a.clientId === c._id && MA_ISO_.test(String(a.date || '')) && a.date <= today && maIsFunc_(a) && maFState_(a, S) === 'done'; }); }
function maDoneRun_(c, S) { S = S || maStates_(c._id); const C = bogCalc_(); return crow_('assessments').filter(function (a) { return a.clientId === c._id && a.runTest && C.RUN_TESTS[a.runTest] && MA_ISO_.test(String(a.date || '')) && maIsRun_(a) && maRState_(a, S) === 'done'; }); }
// 기능평가 점수 (0~100, 측정한 영역만) — 회원앱·강사앱 결과가 같은 함수를 써요
function maScore_(type, r, C) {
  var k; try { k = C.calc(r, C.P); } catch (e) { return null; }
  const axes = type === 'general' ? MA_AX_GENERAL_ : MA_AX_ATHLETE_, src = (type === 'general' ? k.wl : k.at) || {}, s = {};
  var any = false;
  axes.forEach(function (a) { const v = src[a]; if (v !== null && v !== undefined && isFinite(v)) { s[a] = Math.round(Math.max(0, Math.min(1, v)) * 100); any = true; } });
  return any ? s : null;
}
function maCompare_(type, scored) {   // 1회 = 첫 검사, 2회 = 첫 검사·최신, 3회 이상 = 첫 검사·직전·최신
  const n = scored.length, axes = type === 'general' ? MA_AX_GENERAL_ : MA_AX_ATHLETE_;
  if (!n) return { type: type, n: 0, axes: [], recs: [] };
  const pick = n === 1 ? [[0, 'latest']] : n === 2 ? [[0, 'first'], [1, 'latest']] : [[0, 'first'], [n - 2, 'previous'], [n - 1, 'latest']];
  const recs = pick.map(function (p) { const x = scored[p[0]], o = { no: p[0] + 1, kind: p[1], date: x.date, s: x.s }; if (x.id) o.id = x.id; if (x.examiner !== undefined) o.examiner = x.examiner; return o; });
  return { type: type, n: n, axes: axes.filter(function (a) { return recs.some(function (r) { return r.s[a] !== undefined; }); }), recs: recs };   // 보여 주는 검사 중 하나라도 측정한 영역 (PC radarAxes 와 같은 방식)
}

/* 기능평가: 완료한 검사만 날짜별로 쌓아요 (같은 날 여러 건이면 마지막에 고친 것). 결과 리포트 발행과는 따로예요 */
function assessOf_(c, today) {
  const type = memberType_(c), C = bogCalc_(), scored = [];
  maByDate_(maDoneFunc_(c, today)).forEach(function (r) { const s = maScore_(type, r, C); if (s) scored.push({ date: String(r.date), s: s }); });
  return maCompare_(type, scored);
}

/* 심폐지구력 기록: 완료한 기록만 (5분·12분은 달린 거리 m, 2.4km는 완주 시간 초). 회원앱은 최근 4회 그래프 + 전체 기록 */
function cardioOf_(c) {
  const C = bogCalc_(), out = [];
  maByDate_(maDoneRun_(c)).forEach(function (r) {
    var k; try { k = C.calc(r, C.P); } catch (e) { return; }
    const T = C.RUN_TESTS[r.runTest], v = T.mode === 'time' ? k.runTimeSec : k.runDist;
    if (v === null || v === undefined || !isFinite(v) || k.runVo2 === null || k.runVo2 === undefined) return;   // 범위를 벗어난 입력은 코치 화면처럼 빼요
    out.push({ date: String(r.date), t: String(r.runTest), v: Math.round(v) });
  });
  return out.length ? out : null;
}

/* 심폐지구력 결과 카드: 완료한 최신 기록을 코치 화면 runSnap 과 같은 계산으로 (사본 없이 저장값 그대로).
   청소년의 일반 청소년 비교는 참고용이라 빼요(예전에 그 날짜를 비교 포함으로 공개했으면 그대로 포함) */
function maRunTime_(sec) { if (sec === null || sec === undefined || !isFinite(sec)) return '-'; var m = Math.floor(sec / 60), s = Math.round(sec - m * 60); if (s === 60) { m++; s = 0; } return m + ':' + String(s).padStart(2, '0'); }
function maAddDays_(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function maMd_(iso) { return iso ? String(iso).slice(5).replace('-', '/') : ''; }
// coach index.html runSnap (runPrevOf·runChange·runGoal·runPos·rPace 포함)과 같아요. prevRows = 비교할 이전 기록 후보
function maRunSnap_(r, k, cmp, C, prevRows) {
  if (k.runVo2 === null || k.runVo2 === undefined) return null;
  const T = C.RUN_TESTS[r.runTest], isT = T.mode === 'time', rec = isT ? k.runTimeSec : k.runDist, f = maRunTime_;
  const adult = k.runAdult && k.runPct !== null, youth = !k.runAdult && k.runYPct !== null && k.runYPct !== undefined, kind = adult ? 'adult' : youth ? 'youth' : 'none', useCmp = cmp !== false && kind !== 'none';
  var pv = null;
  (prevRows || []).filter(function (x) { return String(x.date) < String(r.date) && x.runTest === r.runTest; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
    .some(function (x) { const kk = C.calc(x, C.P); if (kk.runVo2 !== null && kk.runVo2 !== undefined) { pv = { r: x, k: kk }; return true; } return false; });
  var ch = null;
  if (pv) {
    const prev = isT ? pv.k.runTimeSec : pv.k.runDist, rel = isT ? -(rec - prev) / prev : (rec - prev) / prev, a = Math.abs(rel), lvl = a < 0.02 ? 0 : a < 0.04 ? 1 : 2, up = rel > 0, d = rec - prev;
    ch = { txt: lvl === 0 ? '변화 없음 (측정 오차 범위)' : up ? (lvl === 2 ? '뚜렷한 향상' : '향상 중') : (lvl === 2 ? '뚜렷한 감소' : '소폭 감소'),
      dTxt: isT ? (d <= 0 ? '−' : '+') + f(Math.abs(d)) : (d >= 0 ? '+' : '−') + Math.round(Math.abs(d)) + ' m', cls: lvl === 0 ? 'none' : up ? 'ok' : (lvl === 2 ? 'danger' : 'warn'), prevDate: pv.r.date };
  }
  const goal = isT ? Math.floor(rec * 0.96 / 5) * 5 : Math.ceil(rec * 1.04 / 10) * 10, r1 = function (v) { return Math.round(v * 10) / 10; };
  const s = { date: r.date, test: T.name.replace(' (Cooper)', ''), short: T.short, recTxt: isT ? f(k.runTimeSec) : Math.round(k.runDist) + ' m', paceTxt: f(3600 / k.runSpeed) + ' /km', kmh: r1(k.runSpeed), vo2: r1(k.runVo2), mets: r1(k.runMets), kind: kind,
    cmp: useCmp, lvIdx: -1, lvTxt: '', pos: 0, pctTxt: '', group: '', med: null, diff: null, fitAge: k.runFageTxt || '', fitAgeSub: k.runFageSub || '', hfzTxt: '',
    change: ch, goalTxt: isT ? f(goal) : goal + ' m', goalNote: '지금 기록보다 4% ' + (isT ? '빠르게' : '더 멀리'), retest: maMd_(maAddDays_(r.date, 56)) + ' ~ ' + maMd_(maAddDays_(r.date, 84)), zones: [] };
  if (useCmp) {
    const p = adult ? k.runPct : k.runYPct, LV = C.RUN_LV, idx = LV.map(function (x) { return x[2]; }).reduce(function (acc, lo, i) { return p >= lo ? i : acc; }, 0), hi = (LV[idx + 1] || [0, 0, 1])[2];
    const pos = Math.max(2, Math.min(98, (idx + (Math.min(p, hi) - LV[idx][2]) / (hi - LV[idx][2])) / 6 * 100));
    s.lvIdx = idx; s.lvTxt = C.runRate(p).t; s.pos = Math.round(pos * 10) / 10;
    if (adult) { s.pctTxt = k.runPctTxt; s.group = k.runGroupTxt; } else { s.pctTxt = k.runYPctTxt; s.group = k.runYGroupTxt; if (k.runHfz) s.hfzTxt = k.runHfzTxt; }
  }
  const pace = function (a, b) { return b.mode !== 'run' ? '걷기' : a.mode !== 'run' ? '걷기 ~ ' + f(3600 / b.kmh) + ' /km' : f(3600 / a.kmh) + '–' + f(3600 / b.kmh) + ' /km'; };
  if (adult) s.zones = k.runZones.slice(0, 3).map(function (z) { return { name: z.name, pace: pace(z.speed[0], z.speed[1]), hr: z.hr ? z.hr[0] + '–' + z.hr[1] : '', rpe: String(z.rpe) }; });
  return s;
}
function maYouthCmp_(S, r) { const ps = S.res && S.res.snap; return !!(ps && String(ps.date) === String(r.date) && ps.cmp); }
function maResult_(c) {
  const S = maStates_(c._id), C = bogCalc_(), done = maDoneRun_(c, S);
  const rows = maByDate_(done).filter(function (r) { const k = C.calc(r, C.P); return k.runVo2 !== null && k.runVo2 !== undefined; });
  if (!rows.length) return null;
  const r = rows[rows.length - 1], k = C.calc(r, C.P);
  return maRunSnap_(r, k, k.runAdult ? true : maYouthCmp_(S, r), C, done);   // 변화 비교도 완료한 기록끼리
}

/* 공개한 심폐지구력 결과의 비교 문구(백분위·등급·막대 위치·심폐 나이)를 지금 코치 화면과 같은 계산으로 보여줘요. 화면에 보일 때만 계산하고, 시트는 바꾸지 않아요.
   공개본(results 탭)은 공개한 순간의 문구를 저장해 두어서 예전 문구(예: '상위 93%')가 남아 있을 수 있어요.
   - 계산식·평가 기준은 Calc.gs(코치 앱과 같은 것) 그대로예요. 새 기준을 만들지 않아요.
   - 같은 날짜·같은 검사의 기록이 공개 때와 같은 값(VO₂max)일 때만 다시 계산해요. 기록을 고친 뒤 다시 공개하지 않았으면 공개본 그대로예요.
   - 코치가 고른 공개 범위(또래 비교 포함 여부)는 그대로 지켜요. 결과 리포트(reports 탭)·기능검사 발행본(apub 탭)은 건드리지 않아요.
   돌려주는 값: 새 result / undefined(손대지 않음) */
function resultNow_(c) {
  if (typeof resultOf_ !== 'function') return undefined;
  const base = resultOf_(c._id);
  if (!base || !base.cmp || !MA_ISO_.test(String(base.date || ''))) return undefined;
  const C = bogCalc_();
  if (!C.RUN_LV) return undefined;   // 예전 Calc.gs 면 손대지 않아요
  const rows = maByDate_(crow_('assessments').filter(function (a) { return a.clientId === c._id && String(a.date) === base.date && C.RUN_TESTS[a.runTest] && C.RUN_TESTS[a.runTest].short === base.short; }));
  if (!rows.length) return undefined;
  const k = C.calc(rows[rows.length - 1], C.P);
  if (k.runVo2 === null || k.runVo2 === undefined || Math.round(k.runVo2 * 10) / 10 !== base.vo2) return undefined;
  const adult = base.kind === 'adult' && k.runAdult && k.runPct !== null, youth = base.kind === 'youth' && !k.runAdult && k.runYPct !== null && k.runYPct !== undefined;
  if (!adult && !youth) return undefined;
  const p = adult ? k.runPct : k.runYPct, rt = C.runRate(p), LV = C.RUN_LV;
  // 등급 막대 위치 (coach index.html 의 runPos 와 같아요)
  const idx = LV.map(function (x) { return x[2]; }).reduce(function (a, lo, i) { return p >= lo ? i : a; }, 0), hi = (LV[idx + 1] || [0, 0, 1])[2];
  const pos = Math.max(2, Math.min(98, (idx + (Math.min(p, hi) - LV[idx][2]) / (hi - LV[idx][2])) / 6 * 100));
  const out = Object.assign({}, base, {
    lvIdx: idx, lvTxt: rt.t, pos: Math.round(pos * 10) / 10,
    pctTxt: adult ? k.runPctTxt : k.runYPctTxt, group: adult ? k.runGroupTxt : k.runYGroupTxt,
    fitAge: String(k.runFageTxt || ''), fitAgeSub: String(k.runFageSub || '')
  });
  if (youth) out.hfzTxt = k.runHfz ? String(k.runHfzTxt || '') : '';
  return out;
}

/* 컨디션(수면·피로·스트레스) + 코치님께 전할 말 + 오늘 통증을 한 번에 저장해요.
   한 번의 잠금 안에서 함께 저장되므로, 저장이 끝나야만 "제출 완료"가 돼요. 같은 내용을 다시 보내도 결과는 같아요. */
// d: 몸 그림에서 고른 부위(앞/뒤·좌우)와 부위별 강도. 예) 'knee-front-right:6,knee-back-right:4'
const MA_PAIN_D_ = /^[a-z]+(?:-[a-z]+){0,2}(?::(?:10|[1-9]))?(?:,[a-z]+(?:-[a-z]+){0,2}(?::(?:10|[1-9]))?){0,3}$/;
const MA_DIET_ = ['o', 'p', 'x'];   // o 관리하고 있어요 · p 신경 쓰며 노력 중 · x 관리 안 하고 있어요
function condMore_(req) {
  var h = req.sleepH;
  if (h == null || h === '') h = null;
  else { h = Number(h); if (!(h >= 0 && h <= 24) || Math.round(h * 2) !== h * 2) throw new Error('BAD_VALUE'); }
  const diet = req.diet == null ? '' : String(req.diet);
  if (diet && MA_DIET_.indexOf(diet) < 0) throw new Error('BAD_VALUE');
  const memo = String(req.dietMemo == null ? '' : req.dietMemo).replace(/\r/g, '').trim();
  if (memo.length > 300) throw new Error('TOO_LONG');
  // 근육통 있음(y)/없음(n): 통증(selfpain)과 따로 저장해요. 예전 화면은 보내지 않아서 '' 로 둬요
  const sore = req.sore == null ? '' : String(req.sore);
  if (sore && sore !== 'y' && sore !== 'n') throw new Error('BAD_VALUE');
  return { sleepH: h, diet: diet, dietMemo: memo, sore: sore };
}
function condSave_(c, req, today) {
  const date = String(req.date || '');
  if (!MA_ISO_.test(date)) throw new Error('BAD_DATE');
  if (date > today || date < addDays_(today, -CUSTOMER_BACKFILL)) throw new Error('DATE_RANGE');
  const id = c._id + '_' + date, ops = [], now = new Date().toISOString();
  const v = ['sleep', 'fatigue', 'stress'].map(function (k) { const x = Number(req[k]); if (req[k] == null || !(x >= 1 && x <= 10) || Math.floor(x) !== x) throw new Error('BAD_VALUE'); return x; });
  // 수면 시간·식단 (선택, 12-16.2): 수업일지가 아니라 컨디션에 함께 저장해요. 차감·급여와는 상관없어요
  const more = condMore_(req);
  ops.push({ op: 'put', col: 'checkins', id: id, data: { clientId: c._id, date: date, sleep: v[0], fatigue: v[1], stress: v[2], sleepH: more.sleepH, diet: more.diet, dietMemo: more.dietMemo, sore: more.sore, by: 'client', updatedAt: now } });
  const text = String(req.memo == null ? '' : req.memo).replace(/\r/g, '').trim();
  if (text.length > 500) throw new Error('TOO_LONG');
  const prev = rowById_('msgs', id), hasReply = !!(prev && prev.reply);
  if (text || hasReply) {
    if (!prev || text !== String(prev.text || '')) {   // 메모가 그대로면 코치의 '읽음' 표시를 건드리지 않아요
      const d = { clientId: c._id, date: date, text: text, at: now, read: !text };
      if (hasReply) { d.reply = prev.reply; d.replyAt = prev.replyAt || ''; }
      ops.push({ op: 'put', col: 'msgs', id: id, data: memoEdit_(prev, d) });
    }
  } else if (prev && (String(prev.text || '') || !(prev.log || []).length)) ops.push(memoErase_(prev, c._id, date, id));
  var items = [];
  if (req.none !== true) {
    if (!Array.isArray(req.items) || req.items.length < 1 || req.items.length > 12) throw new Error('BAD_VALUE');
    const seen = {};
    items = req.items.map(function (x) {
      const r = String(x && x.r), pv = Number(x && x.v), d = String((x && x.d) || '');
      if (PAIN_IDS.indexOf(r) < 0 || seen[r] || !(pv >= 1 && pv <= 10) || Math.floor(pv) !== pv) throw new Error('BAD_VALUE');
      if (d && (d.length > 120 || !MA_PAIN_D_.test(d))) throw new Error('BAD_VALUE');
      seen[r] = true; return d ? { r: r, v: pv, d: d } : { r: r, v: pv };
    });
  }
  ops.push({ op: 'put', col: 'selfpain', id: id, data: { clientId: c._id, date: date, none: req.none === true, items: items, seen: false, by: 'client', at: now } });
  return batch_(ops);
}

/* ───────── 메모와 코치님 답장 · 읽음 · 행운쪽지 ───────── */
const MA_OPS_ = { cond: true, mread: true, mcancel: true, mfortune: true };
const MA_MEMO_DAYS_ = 180;     // 답장 탭에 보이는 기간(일)
const MA_MEMO_MAX_ = 60;       // 답장 탭에 보내는 최대 개수
const MA_UNREAD_DAYS_ = 30;    // 이 기간 안의 답장만 '새 답장' 알림 대상 (오래된 답장은 목록에만 보여요)
const MA_STATE_ = 'memberstate';

function memberOp_(c, req, today) {
  if (req.op === 'cond') return condSave_(c, req, today);
  if (req.op === 'mread') return markReplyRead_(c, req, today);
  if (req.op === 'mcancel') return cancelMemo_(c, req);
  if (req.op === 'mfortune') return markFortune_(c, today, req.open === true);
  throw new Error('BAD_OP');
}

// 답장 내용과 보낸 시각으로 만든 짧은 표시. 코치가 답장을 고치면 값이 바뀌어서 다시 '새 답장'이 돼요
function replyKey_(m) {
  const s = String(m.reply || '') + '|' + String(m.replyAt || '');
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + s.length.toString(36);
}

// 회원이 컨디션과 함께 보낸 메모(최신순)와 코치님 답장. 본인 것만
function memosOf_(cid, today, reads) {
  const from = addDays_(today, -MA_MEMO_DAYS_), unreadFrom = addDays_(today, -MA_UNREAD_DAYS_);
  return crow_('msgs').filter(function (m) { return m.clientId === cid && MA_ISO_.test(String(m.date || '')) && m.date >= from && m.date <= today && String(m.text || '').trim(); })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, MA_MEMO_MAX_)
    .map(function (m) {
      const o = { date: String(m.date), text: String(m.text).slice(0, 1000), sent: String(m.at || ''), st: memoSeen_(m) ? 'seen' : 'wait' };   // st: wait 면 회원이 취소할 수 있어요
      if (m.reply) {
        o.reply = String(m.reply).slice(0, 2000); o.at = String(m.replyAt || ''); o.key = replyKey_(m);
        o.unread = m.date >= unreadFrom && reads[o.date] !== o.key;
      }
      return o;
    });
}

function mstateGet_(cid) {
  const sh = sheet_(MA_STATE_), last = sh.getLastRow();
  var st = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 2).getValues().forEach(function (r) {
    if (String(r[0]) === cid) { try { st = JSON.parse(String(r[1])) || {}; } catch (e) { st = {}; } }
  });
  if (!st.reads || typeof st.reads !== 'object') st.reads = {};
  return st;
}
function mstatePut_(cid, today, fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const st = mstateGet_(cid);
    fn(st);
    const keep = addDays_(today, -MA_MEMO_DAYS_ - 30), r = {};   // 오래된 읽음 기록은 정리해요
    Object.keys(st.reads).forEach(function (d) { if (MA_ISO_.test(d) && d >= keep) r[d] = String(st.reads[d]).slice(0, 40); });
    st.reads = r; st.updatedAt = new Date().toISOString();
    applyOps_(MA_STATE_, [{ op: 'put', id: cid, data: st }]);
  } finally { lock.releaseLock(); }
}

// 코치님이 '확인'했거나 답장한 메모인지 (답장을 지워도 확인한 것은 그대로예요)
function memoSeen_(m) { return !!(m.read || m.reply); }
// [12-24 진우님] 보내기 취소: 코치님이 확인하기 전의 메모만 지워요. 컨디션(checkins)·통증(selfpain)은 건드리지 않아요
//  - 두 번 눌러도 결과는 같아요. 화면에서 본 메모(sent)와 다르면 다른 기기에서 고친 것이라 지우지 않아요
function cancelMemo_(c, req) {
  const date = String(req.date || ''), id = c._id + '_' + date;
  if (!MA_ISO_.test(date)) throw new Error('BAD_DATE');
  const m = rowById_('msgs', id);
  if (!m || m.clientId !== c._id || !String(m.text || '').trim()) return { ok: true, date: date, gone: true };
  if (memoSeen_(m)) throw new Error('MEMO_SEEN');
  if (String(req.sent || '') !== String(m.at || '')) throw new Error('CHANGED');
  batch_([memoErase_(m, c._id, date, id)]);
  return { ok: true, date: date };
}

// 답장 한 건 읽음: 지금 서버에 있는 답장과 같은 것을 읽었을 때만 저장해요 (그 사이 코치가 고쳤으면 stale)
function markReplyRead_(c, req, today) {
  const date = String(req.date || ''), key = String(req.key || '');
  if (!MA_ISO_.test(date) || !key || key.length > 40) throw new Error('BAD_VALUE');
  const m = rowById_('msgs', c._id + '_' + date);
  if (!m || m.clientId !== c._id || !m.reply) throw new Error('NO_REPLY');
  const cur = replyKey_(m);
  if (cur !== key) return { ok: true, stale: true, key: cur };
  mstatePut_(c._id, today, function (st) { st.reads[date] = key; });
  return { ok: true, date: date, key: key };
}

// 행운쪽지 기록 (날짜는 서버의 한국 시간 오늘). 팝업을 띄운 것(fortune)과 쿠키를 연 것(opened)을 따로 저장해요
//  - 팝업: 같은 날 다른 기기에서도 다시 자동으로 뜨지 않아요
//  - 개봉: 홈의 쿠키 아이콘이 그날은 숨겨져요. 다음 날 새 쿠키
function markFortune_(c, today, opened) {
  mstatePut_(c._id, today, function (st) { st.fortune = today; if (opened) st.opened = today; });
  return { ok: true, date: today, opened: !!opened };
}
