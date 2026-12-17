/* Firestore 시험 서버 전용: Code.gs 의 '시트 저장소' 함수만 바꿔 끼워요.
   .gs 파일들을 읽은 뒤 맨 마지막에 실행돼서 같은 이름의 함수를 덮어써요.
   나머지 코드(권한·차감·확인·계산)는 Apps Script 와 똑같은 원본 그대로 실행돼요.
   __HOST = Node 쪽 저장소 (이번 요청 동안 메모리에 올려 둔 Firestore 데이터) */

function ss_() { return { getName: function () { return '[테스트] Firestore 시험'; }, getUrl: function () { return 'firestore'; }, getId: function () { return 'firestore'; } }; }
function sheet_(name) { throw new Error('NO_SHEETS'); }
function mirrorTraining_(ops) { /* 시트 보기용 칸은 시험 서버에 없어요 */ }

// 탭 전체 읽기 (매번 새 사본)
function rows_(col) { return __HOST.rows(col); }

// 이번 요청 동안 같은 탭은 한 번만 읽어요 (Apps Script 의 캐시 읽기와 같은 역할)
function crow_(col) {
  if (MEMO_[col]) return MEMO_[col];
  MEMO_[col] = rows_(col);
  MEMV_[col] = props_()['V_' + col] || '0';
  return MEMO_[col];
}
function crowMany_(cols) { cols.forEach(function (c) { crow_(c); }); }

// 탭이 바뀌었다는 표시: 버전 도장을 새로 찍고, 이번 요청에서 읽어 둔 내용은 버려요(다음 읽기 때 저장 후 내용으로)
function bumpCols_(cols) {
  const p = PropertiesService.getScriptProperties(), o = {}, stamp = Date.now() + '-' + Math.floor(Math.random() * 1e6);
  const fresh = p.getProperties() || {};
  cols.forEach(function (c) { o['V_' + c] = stamp; if (!(c in WROTE_)) WROTE_[c] = fresh['V_' + c] || '0'; delete MEMO_[c]; delete MEMV_[c]; delete MEMJ_[c]; delete PEND_[c]; });
  o.VER = stamp; p.setProperties(o); PROPS_ = null;
  __HOST.bumped(cols);
  return stamp;
}
function memApply_(col, ops) { /* applyOps_ 가 PEND_ 를 바로 만들어요 */ }

// 저장: put(통째로) · patch(일부 칸, null 이면 칸 지움) · del
// 원본처럼, 이번 요청에서 이미 읽은 탭이면 PEND_ 에 '저장 후 내용'을 둬요 (trainingNow_·passesNow_ 가 씀)
function applyOps_(col, ops) {
  __HOST.apply(col, ops);
  if (MEMO_[col] || PEND_[col]) PEND_[col] = rows_(col);
}

function rowById_(col, id) {
  const r = __HOST.get(col, String(id));
  if (!r) return null;
  delete r._id;
  return r;
}
function docsById_(col, ids) {
  const out = {};
  (ids || []).forEach(function (id) { const r = __HOST.get(col, String(id)); if (r) { delete r._id; out[id] = r; } });
  return out;
}
// MemberApp.gs: 회원앱 읽음 상태
function mstateGet_(cid) {
  var st = rowById_(MA_STATE_, cid) || {};
  if (!st.reads || typeof st.reads !== 'object') st.reads = {};
  return st;
}

/* [조회 범위 밖 수강권] 끝난 지 오래된 수강권은 그 기간 수업을 매번 읽지 않아요.
   대신 서버가 한 번 계산해 둔 사용 횟수(확정값)를 씁니다. 그 수강권이나 그 기간 수업이 바뀌면 다시 계산해요. */
function __usageOf_(cid) { return planOf_(cid).by; }
if (typeof planOf_ === 'function' && typeof __HOST !== 'undefined' && typeof __HOST.frozen === 'function') {
  planOf_ = (function (orig) {
    return function (cid) {
      const pl = orig(cid), fz = __HOST.frozen(cid);
      if (fz && !pl.__fz) { pl.__fz = true; Object.keys(fz).forEach(function (id) { if (pl.by[id]) pl.by[id] = Object.assign({}, pl.by[id], fz[id], { refundWait: pl.by[id].refundWait }); }); }
      return pl;
    };
  })(planOf_);
}
