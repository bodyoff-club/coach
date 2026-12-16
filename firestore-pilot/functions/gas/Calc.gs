/**
 * 바디오프짐 회원 앱 — 기능평가·심폐지구력 계산 (서버용)
 * 코치 대시보드(bodyoff-club/coach index.html)의 "// ==CALC==" ~ "// ==/CALC==" 부분과
 * 그 안에서 쓰는 도우미(shLeg, EURO_SLJ, normCdf, fromPct, lerp3)를 그대로 옮겨 왔어요.
 * 코치 화면과 같은 점수가 나오도록 고치지 말고, 코치 앱의 계산이 바뀌면 이 파일도 같은 부분으로 바꿔 주세요.
 * 다른 파일의 이름과 겹치지 않게 함수 하나(bogCalc_) 안에 넣어 두었어요.
 */
// 버전: 이 파일을 바꾸면 날짜·번호를 올리고 apps-script/VERSIONS.md 에 적어 주세요. 회원앱(CLUB)·강사앱(TEAM) 서버가 같은 최종본을 써요.
var BOG_CALC_VERSION_ = 'calc-2026-12-16.1';   // CALC 블록 = coach index.html 9818093 (심폐 점수 30대 기준) · 끝줄에 RUN_LV 내보내기
var BOG_CALC_CACHE_ = null;
function bogCalc_() {
  if (BOG_CALC_CACHE_) return BOG_CALC_CACHE_;
  BOG_CALC_CACHE_ = (function () {
// ==CALC==
const DEFAULT_PARAMS = {
  asym: 0.10, ank: 10, ankd: 2, tho: 2, ohs: 1, sls: 1, slsd: 2, ybant: 4, ybpm: 4, ybcomp: 0.896,   // Y-Balance: 전방 좌우 차 4 cm 초과(Plisky 2006) · 후내측 차 4 cm 이상(Gonell 2015) · Composite 89.6% 미만(Butler 2013, 2021 메타분석에서 부상과 연결된 유일한 Composite 기준)
  dl: 2, less: 6,
  hdasym: 0.15, jlmin: 0.8, jlmax: 1.4, hdmin: 0.5, hdmax: 1.0, gpmin: 0.3, gpmax: 0.7, calfmin: 20, crd: 6, gripasym: 0.20, gripnd: 0.10, repgood: 0.80, repwatch: 0.50,
  fmsmin: 1, fmsd: 1,
  olsfall: 5, olsnoage: 10,   // 한 발 서기(초): 5초 미만은 나이와 상관없이 기준 미달(낙상 위험 선별) · 나이를 모르면 10초 미만만 판정 · 나이대별 기준은 OLS_AGE
  mcasym: 0.30, mcdiff: 15,   // 맥길 사이드 플랭크: 좌우 30% 이상 & 15초 이상 차이일 때만 관찰
  mcsideLo: 15, mcsideHi: 60, proneLo: 30, proneHi: 90,
  mcCap: 0.70,   // 맥길 코어 세트는 정적 검사라 천장에 붙기 쉬워서, 코어 지구력 점수는 70%까지만 반영해요 (양호선 80%보다 낮게 둔 이 앱의 값. 바꾸려면 이 숫자만 고치세요)
  mbLo: 2, mbHi: 6, ckLo: 10, ckHi: 30, ktLo: 2.5, ktHi: 7,   // ktLo·ktHi: 무릎 꿇고 오버헤드 던지기(2kg, m) 임시 환산 범위 — 청소년 규준이 없어 이 앱이 정한 시작값
     // 앉아서 메디신볼 2kg 던지기(m) · 푸시업 자세 손 터치(15초 횟수) 환산 범위 — 임시 시작값
  sslo: 10, sshi: 32,   // 사이드스텝 20초 횟수(100cm 간격, 선마다 1회) 환산 범위 — 임시 시작값 (연령별 규준이 아니에요)
  lowobs: 0.25   // 사이드스텝·메디신볼·푸시업 터치: 환산 점수가 이 값 미만이면 관찰 (또래 규준이 없는 임시 기준)
};
// 한 발 서기 나이대별 관찰 기준: [나이 상한(미만), 관찰 하한(초, 이 미만이면 관찰), 또래 평균 최고기록(초)]
// 평균은 Springer 2007(건강한 성인 549명, 눈 뜬 상태·3회 중 최고·최대 45초)의 나이대별 값을 반올림했고,
// 하한은 그 평균보다 낮게 잡은 이 앱의 보수적 기준이에요(공식 정상 범위나 한국인 기준이 아니에요).
const OLS_AGE = [[40, 35, 45], [50, 30, 42], [60, 30, 41], [70, 15, 32], [80, 10, 21], [999, 5, 10]];
const olsBand = age => age === null || age === undefined ? null : (OLS_AGE.find(x => age < x[0]) || null);
const n = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) ? null : Number(v);
const cnt = (...a) => a.filter(x => x !== null).length;
const sum = (...a) => a.filter(x => x !== null).reduce((p, q) => p + q, 0);
const asym = (L, R) => { if (L === null || R === null) return null; const m = Math.max(L, R); return m === 0 ? null : Math.abs(R - L) / m; };
const dtp = s => { if (!s) return null; const d = new Date(s + 'T00:00:00'); return Number.isNaN(d.getTime()) ? null : d; };
const grade = x => { if (!x) return null; if (x === '같음') return 0; if (x === '양측 제한') return 2; return x.indexOf('약간') >= 0 ? 1 : 2; };
const textFlag = (a, b) => (a && b) ? ((a.indexOf('뚜렷') >= 0 || b.indexOf('뚜렷') >= 0 || a === '양측 제한' || b === '양측 제한') ? 1 : 0) : null;

// ───────── 심폐지구력(달리기 필드 테스트) ─────────
// 5분·12분·2.4km 달리기 기록 → 최대산소섭취량(VO2max, mL/kg/min) 추정 → 같은 성별·연령 기준과 비교 → 운동 강도 구간.
// 성인(만 18세 이상): FRIEND 등록자료 트레드밀 VO2 백분위 — Kaminsky 외 2015, Mayo Clin Proc 90(11):1515-1523, Table 3. 원문 표와 대조했어요.
// 청소년(만 10~17세): FITNESSGRAM 건강 체력 기준(Cooper Institute, Standards for Healthy Fitness Zone v10.x) — 두 가지 공개 자료(ISBE, 캘리포니아 PFT 2011-13)로 대조했어요.
// 달리기 기록에서 VO2max를 구하는 공식은 성인 자료로 만든 것이라 청소년에게는 오차가 커요. 그래서 청소년은 "참고"로만 보여주고 관찰 표시에는 쓰지 않아요.
const RUN_FRIEND_P = [0.05, 0.10, 0.25, 0.50, 0.75, 0.90, 0.95];
const RUN_FRIEND = {
  M: { 20: [29.0, 32.1, 40.1, 48.0, 55.2, 61.8, 66.3], 30: [27.2, 30.2, 35.9, 42.4, 49.2, 56.5, 59.8], 40: [24.2, 26.8, 31.9, 37.8, 45.0, 52.1, 55.6],
    50: [20.9, 22.8, 27.1, 32.6, 39.7, 45.6, 50.7], 60: [17.4, 19.8, 23.7, 28.2, 34.5, 40.3, 43.0], 70: [16.3, 17.1, 20.4, 24.4, 30.4, 36.6, 39.7] },
  F: { 20: [21.7, 23.9, 30.5, 37.6, 44.7, 51.3, 56.0], 30: [19.0, 20.9, 25.3, 30.2, 36.1, 41.4, 45.8], 40: [17.0, 18.8, 22.1, 26.7, 32.4, 38.4, 41.7],
    50: [16.0, 17.3, 19.9, 23.4, 27.6, 32.0, 35.9], 60: [13.4, 14.6, 17.2, 20.0, 23.8, 27.0, 29.4], 70: [13.1, 13.6, 15.6, 18.3, 20.8, 23.1, 24.1] }
};
// FITNESSGRAM 유산소 능력 [건강 체력 구간(HFZ) 하한, "개선 필요 · 건강 위험" 상한]
const RUN_HFZ = {
  M: { 10: [40.2, 37.3], 11: [40.2, 37.3], 12: [40.3, 37.6], 13: [41.1, 38.6], 14: [42.5, 39.6], 15: [43.6, 40.6], 16: [44.1, 41.0], 17: [44.2, 41.2] },
  F: { 10: [40.2, 37.3], 11: [40.2, 37.3], 12: [40.1, 37.0], 13: [39.7, 36.6], 14: [39.4, 36.3], 15: [39.1, 36.0], 16: [38.9, 35.8], 17: [38.8, 35.7] }
};
// 검사 종류별 공식과 입력 허용 범위 (범위를 벗어나면 입력 실수로 보고 계산하지 않아요)
const RUN_TESTS = {
  '5분': { name: '5분 달리기', short: '5분', mode: 'dist', unit: 'm', min: 400, max: 2200 },
  '12분': { name: '12분 달리기 (Cooper)', short: '12분', mode: 'dist', unit: 'm', min: 800, max: 4500 },
  '2.4km': { name: '2.4km 달리기', short: '2.4km', mode: 'time', unit: '분:초', min: 360, max: 2400 }
};
const RUN_OPTS = [['', '-'], ['5분', '5분 달리기 (거리)'], ['12분', '12분 달리기 (거리)'], ['2.4km', '2.4km 달리기 (시간)']];
const YN = [['', '-'], ['1', '예'], ['0', '아니오']];
function runParseTime(s) {   // "11:45" → 705초 · 콜론 없이 숫자만 쓰면 분(소수)으로 봐요 · 초가 60 이상이면 입력 실수
  if (s === null || s === undefined) return null; s = String(s).trim(); if (!s) return null;
  const m = s.match(/^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/); if (m) return (+m[2] >= 60) ? null : (+m[1]) * 60 + (+m[2]);
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s) * 60;
  return null;
}
function runFmtTime(sec) { if (sec === null || sec === undefined || !isFinite(sec)) return '-'; let m = Math.floor(sec / 60), s = Math.round(sec - m * 60); if (s === 60) { m++; s = 0; } return m + ':' + String(s).padStart(2, '0'); }
function runEstimate(test, dist, timeSec) {   // → { vo2, speed(km/h), distance(m), timeSec } 또는 { err }
  const T = RUN_TESTS[test]; if (!T) return null;
  if (T.mode === 'dist') {
    if (dist === null || dist === undefined) return null;
    if (!(dist >= T.min && dist <= T.max)) return { err: `${T.short} 거리는 ${T.min}~${T.max} m 사이로 입력해 주세요 (입력값 ${dist} m)` };
    if (test === '5분') { const v = dist / 1000 * 12; return { vo2: 3.5 * v, speed: v, distance: dist, timeSec: 300 }; }
    return { vo2: (dist - 504.9) / 44.73, speed: dist / 1000 * 5, distance: dist, timeSec: 720 };
  }
  if (timeSec === null || timeSec === undefined) return null;
  if (!(timeSec >= T.min && timeSec <= T.max)) return { err: `2.4km 기록은 ${runFmtTime(T.min)}~${runFmtTime(T.max)} 사이로 입력해 주세요 (입력값 ${runFmtTime(timeSec)})` };
  return { vo2: 3.5 + 483 / (timeSec / 60), speed: 2.4 / (timeSec / 3600), distance: 2400, timeSec };
}
// 백분위 문구: 중앙값 위는 "상위 N%", 아래는 "하위 N%" (예전 "상위 93%" 같은 헷갈리는 표기를 없앴어요)
const runTopTxt = pc => pc.above ? '상위 5% 이내' : pc.below ? '하위 5% 미만' : pc.p >= 0.5 ? '상위 ' + Math.max(1, Math.round((1 - pc.p) * 100)) + '%' : '하위 ' + Math.max(1, Math.round(pc.p * 100)) + '%';
const RUN_SCORE_REF_AGE = 35;   // 점수 기준 연령대 (FRIEND 30대)
const runGroup = age => Math.floor(Math.max(20, Math.min(79, age)) / 10) * 10;
// FRIEND 백분위: 공개된 7개 지점(P5~P95) 사이를 직선으로 이어 추정해요. P5 미만·P95 초과는 정확한 값을 알 수 없어 4% / 96%로 두고 below/above 로 표시해요.
function runPercentile(vo2, sex, age) {
  const row = RUN_FRIEND[sex] && RUN_FRIEND[sex][runGroup(age)]; if (!row || vo2 === null) return null;
  if (vo2 <= row[0]) return { p: vo2 < row[0] ? 0.04 : 0.05, below: vo2 < row[0], group: runGroup(age) };
  if (vo2 >= row[6]) return { p: vo2 > row[6] ? 0.96 : 0.95, above: vo2 > row[6], group: runGroup(age) };
  for (let i = 0; i < 6; i++) if (vo2 <= row[i + 1]) return { p: RUN_FRIEND_P[i] + (vo2 - row[i]) / (row[i + 1] - row[i]) * (RUN_FRIEND_P[i + 1] - RUN_FRIEND_P[i]), group: runGroup(age) };
  return null;
}

// 청소년(만 10~17세) 비교: Tomkinson 등 2017, Br J Sports Med 51:1545 — 50개국 어린이·청소년 1,142,026명의 20 m 셔틀런으로 추정한 상대 VO2peak(mL/kg/min) 백분위 (표 4).
// 일반 청소년 자료예요. 달리기 기록으로 구한 VO2max와는 구하는 방법이 달라 참고로만 써요. [P5, P10, P20, P30, P40, P50, P60, P70, P80, P90, P95]
const RUN_TOMK_P = [0.05, 0.10, 0.20, 0.30, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 0.95];
const RUN_TOMK = {
  M: { 10: [39.7, 41.3, 43.2, 44.6, 45.8, 46.9, 48.0, 49.2, 50.6, 52.5, 54.1], 11: [37.7, 39.5, 41.7, 43.2, 44.6, 45.8, 47.0, 48.4, 49.9, 52.1, 53.9], 12: [36.0, 38.0, 40.5, 42.3, 43.8, 45.2, 46.7, 48.2, 50.0, 52.4, 54.5], 13: [34.6, 36.9, 39.7, 41.7, 43.4, 45.0, 46.6, 48.3, 50.3, 53.1, 55.4],
    14: [33.3, 35.8, 38.8, 41.0, 42.9, 44.6, 46.4, 48.3, 50.5, 53.5, 56.0], 15: [31.8, 34.5, 37.8, 40.1, 42.1, 44.0, 45.9, 47.9, 50.2, 53.4, 56.1], 16: [30.4, 33.2, 36.6, 39.1, 41.3, 43.2, 45.2, 47.3, 49.8, 53.3, 56.1], 17: [28.9, 32.0, 35.6, 38.2, 40.5, 42.6, 44.7, 46.9, 49.5, 53.2, 56.2] },
  F: { 10: [39.0, 40.4, 42.0, 43.2, 44.2, 45.1, 46.0, 47.0, 48.2, 49.8, 51.1], 11: [36.8, 38.3, 40.1, 41.4, 42.5, 43.5, 44.5, 45.7, 47.0, 48.7, 50.2], 12: [34.6, 36.2, 38.2, 39.6, 40.8, 42.0, 43.1, 44.3, 45.7, 47.7, 49.3], 13: [32.6, 34.3, 36.4, 37.9, 39.2, 40.4, 41.6, 42.9, 44.4, 46.5, 48.2],
    14: [30.6, 32.4, 34.6, 36.2, 37.6, 38.8, 40.1, 41.4, 43.0, 45.2, 47.0], 15: [28.7, 30.5, 32.8, 34.5, 35.9, 37.2, 38.5, 39.9, 41.6, 43.9, 45.7], 16: [26.7, 28.7, 31.1, 32.8, 34.2, 35.6, 37.0, 38.4, 40.2, 42.5, 44.5], 17: [24.7, 26.8, 29.3, 31.1, 32.6, 34.1, 35.5, 37.0, 38.8, 41.3, 43.3] }
};
function runYouthPct(vo2, sex, age) {
  const a = Math.floor(age), row = RUN_TOMK[sex] && RUN_TOMK[sex][a]; if (!row || vo2 === null || vo2 === undefined) return null;
  const base = { age: a, med: row[5] };
  if (vo2 <= row[0]) return Object.assign(base, { p: vo2 < row[0] ? 0.04 : 0.05, below: vo2 < row[0] });
  if (vo2 >= row[10]) return Object.assign(base, { p: vo2 > row[10] ? 0.96 : 0.95, above: vo2 > row[10] });
  for (let i = 0; i < 10; i++) if (vo2 <= row[i + 1]) return Object.assign(base, { p: RUN_TOMK_P[i] + (vo2 - row[i]) / (row[i + 1] - row[i]) * (RUN_TOMK_P[i + 1] - RUN_TOMK_P[i]) });
  return null;
}
// 6단계 등급 (백분위 구간): 90 이상 매우 우수 · 75 이상 우수 · 50 이상 보통 이상 · 25 이상 보통 이하 · 10 이상 낮음 · 10 미만 매우 낮음
const RUN_LV = [['E', '매우 낮음', 0], ['D', '낮음', 0.10], ['C', '보통 이하', 0.25], ['B', '보통 이상', 0.50], ['A', '우수', 0.75], ['S', '매우 우수', 0.90]];
const runRate = p => { if (p === null || p === undefined) return null; let o = RUN_LV[0]; RUN_LV.forEach(x => { if (p >= x[2]) o = x; }); return { k: o[0], t: o[1], i: RUN_LV.indexOf(o) }; };
// 심폐 나이(참고): 이 VO2max가 중앙값인 연령 — 각 연령대 중간 나이(25·35…75)에서 직선으로 이어요
function runFitAge(vo2, sex) {
  const T = RUN_FRIEND[sex]; if (!T || vo2 === null) return null;
  const ages = [25, 35, 45, 55, 65, 75], med = [20, 30, 40, 50, 60, 70].map(g => T[g][3]);
  if (vo2 >= med[0]) return { age: 25, edge: 'young' }; if (vo2 <= med[5]) return { age: 75, edge: 'old' };
  for (let i = 0; i < 5; i++) if (vo2 <= med[i] && vo2 >= med[i + 1]) return { age: ages[i] + (med[i] - vo2) / (med[i] - med[i + 1]) * 10 };
  return null;
}
// 심폐 나이 표기: 또래 중앙값 대신 "이 VO2max가 중앙값인 나이"와 실제 나이와의 차이로 보여줘요.
// 기준은 성인 FRIEND 중앙값 하나로 통일해요 (청소년 셔틀런 자료와 성인 트레드밀 자료는 중앙값이 이어지지 않아서, 나이가 바뀔 때 비교 값이 튀어요).
// 25세 미만·75세 초과로는 늘려 잡지 않아요 (자료 밖이라 "25세 이하" "75세 이상"으로만 써요). 청소년은 성인 기준으로 환산한 참고값이에요.
function runFageOf(vo2, sx, age) {
  const fa = runFitAge(vo2, sx); if (!fa) return {};
  const txt = fa.edge === 'young' ? '25세 이하' : fa.edge === 'old' ? '75세 이상' : Math.round(fa.age) + '세';
  let sub = '';
  if (age < 18) sub = fa.edge === 'young' ? '성인 20대 중앙값 이상 · 성인 기준 환산 참고값' : '성인 기준으로 환산한 참고값';
  else if (fa.edge === 'young') sub = age >= 27 ? '실제 나이보다 ' + Math.floor(age - 25) + '세 이상 젊은 수준' : '20대 중앙값 이상';
  else if (fa.edge === 'old') sub = age <= 73 ? '실제 나이보다 ' + Math.floor(75 - age) + '세 이상 많은 수준' : '70대 중앙값 이하';
  else { const d = Math.round(fa.age - age); sub = Math.abs(d) <= 1 ? '실제 나이와 비슷한 수준' : '실제 나이보다 ' + Math.abs(d) + '세 ' + (d < 0 ? '젊은' : '많은') + ' 수준'; }
  return { runFage: fa, runFageTxt: txt, runFageSub: sub, runFageGood: fa.edge === 'young' || (fa.edge !== 'old' && fa.age <= Math.max(age, 25) + 1) };
}
function runHfz(vo2, sex, age) {
  const a = Math.floor(age), row = RUN_HFZ[sex] && RUN_HFZ[sex][a]; if (!row || vo2 === null) return null;
  return { hfz: row[0], ni: row[1], age: a, zone: vo2 >= row[0] ? 'HFZ' : vo2 > row[1] ? 'NI' : 'NIHR', margin: vo2 - row[0] };
}
// 점수 환산(0~1, 이 앱의 자체 환산): 기준 위치 → 점수. 양호선 80%에 "같은 성별 30대 중앙값(성인, 나이 보정 없음) / 건강 기준(청소년)"이 오도록 잡았어요.
const runLerp = (v, pts) => { if (v <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) return pts[i - 1][1] + (v - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]) * (pts[i][1] - pts[i - 1][1]); return pts[pts.length - 1][1]; };
const runScoreAdult = p => runLerp(p, [[0, 0], [0.05, 0.25], [0.10, 0.35], [0.25, 0.50], [0.50, 0.80], [0.75, 0.90], [0.95, 1.0]]);
const runScoreYouth = (vo2, h) => runLerp(vo2, [[h.ni - 8, 0], [h.ni, 0.50], [h.hfz, 0.80], [h.hfz + 8, 1.0]]);
// 최대심박: 입력값이 있으면 그대로, 없으면 성인만 Tanaka 2001(208 − 0.7 × 나이)로 추정해요 (청소년 추정식은 근거가 약해 쓰지 않아요)
const runHrMax = (age, measured) => (measured > 0) ? { v: measured, src: '실측' } : (age !== null && age >= 18 ? { v: Math.round(208 - 0.7 * age), src: '추정 (208 − 0.7 × 나이, Tanaka 2001)' } : null);
// ACSM 상대 강도 구간 (ACSM 운동검사·처방 지침): 여유 산소섭취량(VO2R)·여유 심박(HRR) 비율, 최대심박 %, RPE
const RUN_ZONES = [
  { k: 'light', name: '저강도', lo: 0.30, hi: 0.39, hrmax: [57, 63], rpe: '9–11', use: '워밍업 · 회복' },
  { k: 'moderate', name: '중강도', lo: 0.40, hi: 0.59, hrmax: [64, 76], rpe: '12–13', use: '기초 유산소 · 매일 할 수 있는 강도' },
  { k: 'vigorous', name: '고강도', lo: 0.60, hi: 0.89, hrmax: [77, 95], rpe: '14–17', use: '심폐체력 향상 · 템포 달리기' },
  { k: 'max', name: '최고강도', lo: 0.90, hi: 1.00, hrmax: [96, 100], rpe: '18 이상', use: '인터벌 (짧게, 충분한 휴식)' }
];
// ACSM 대사 방정식(평지): 달리기 VO2 = 3.5 + 0.2·S, 걷기 VO2 = 3.5 + 0.1·S + 1.8·S·G (S: m/분, G: 경사). jog=true 면 80 m/분(시속 4.8 km)부터 달리기로 봐요.
function runSpeedFor(vo2, jog) {
  const run = (vo2 - 3.5) / 0.2; if (run >= 134) return { mode: 'run', kmh: run * 0.06, grade: 0 };
  const walk = (vo2 - 3.5) / 0.1; let w;
  if (walk <= 100) w = { mode: 'walk', kmh: Math.max(0, walk) * 0.06, grade: 0 };
  else w = { mode: 'walk', kmh: 6.0, grade: Math.min(0.15, (vo2 - 3.5 - 0.1 * 100) / (1.8 * 100)) };
  if (jog && run >= 80 && walk > 100) return { mode: 'run', jog: true, kmh: run * 0.06, grade: 0, alt: w };
  return w;
}
function runZones(vo2, hrmax, rest) {
  if (!(vo2 > 3.5)) return [];
  return RUN_ZONES.map(z => {
    const v0 = 3.5 + z.lo * (vo2 - 3.5), v1 = 3.5 + z.hi * (vo2 - 3.5);
    const hrr = (hrmax && rest > 0) ? [Math.round(rest + z.lo * (hrmax - rest)), Math.round(rest + z.hi * (hrmax - rest))] : null;
    const hrm = hrmax ? [Math.round(hrmax * z.hrmax[0] / 100), Math.round(hrmax * z.hrmax[1] / 100)] : null;
    return { k: z.k, name: z.name, pct: [Math.round(z.lo * 100), Math.round(z.hi * 100)], speed: [runSpeedFor(v0, true), runSpeedFor(v1, true)], hr: hrr || hrm, hrBy: hrr ? 'HRR' : (hrm ? 'HRmax' : ''), rpe: z.rpe, use: z.use };
  });
}
// 운동 전 점검 3문항: 1) 최근 3개월 주 3회·30분 이상 규칙적 운동 2) 심혈관·대사·신장 질환 진단 이력 3) 운동 중 가슴 통증·심한 호흡곤란·어지럼·실신. 예=1, 아니오=0, 미입력=null
function runScreen(q1, q2, q3) {
  if (q1 === null && q2 === null && q3 === null) return null;
  if (q3 === 1) return { st: 'bad', b: '의료 확인 필요', t: '운동 중 가슴 통증·심한 호흡곤란·어지럼·실신 증상이 있으면 운동 경력과 상관없이 최대 노력 검사 전에 의료진 확인이 필요해요.' };
  if (q2 === 1 && q1 !== 1) return { st: 'warn', b: '의료 확인 권고', t: '질환 이력이 있고 규칙적인 운동 경험이 없으면 최대 노력 검사 전에 의료진 확인을 권해요.' };
  if (q2 === 1) return { st: 'warn', b: '고강도 전 확인', t: '중강도 운동은 이어갈 수 있지만, 최대 노력 검사·고강도 운동 전에는 의료진 확인을 권해요.' };
  if (q1 === 0) return { st: 'ok', b: '진행 가능', t: '저·중강도부터 시작하고, 최대 노력 검사는 몇 주 적응한 뒤를 권해요.' };
  if (q1 === null || q2 === null || q3 === null) return { st: 'ok', b: '일부만 입력', t: '입력한 문항에서는 막는 항목이 없어요. 나머지 문항도 확인하세요.' };
  return { st: 'ok', b: '진행 가능', t: '검사를 그대로 진행할 수 있어요.' };
}
// 한 번의 기능평가 기록 → 달리기 결과 (calc() 가 c 에 합쳐요). age: 소수 나이 또는 null
function runCalc(r, age, g) {
  const o = { runVo2: null, runMets: null, runSpeed: null, runPaceTxt: '', runRec: '', runTestName: '', runPct: null, runPctTxt: '', runRateK: '', runRateT: '', runLvlTxt: '', runFageTxt: '', runFageSub: '', runFage: null,
    runHfz: null, runHfzTxt: '', runFlag: null, runWhyNull: '', runScore: null, runScr: null, runScrTxt: '', runWarn: '', runGroupTxt: '', runAdult: false, runHr: null, runZones: [], runTimeSec: null, runDist: null, runYPct: null, runYPctTxt: '', runYRateT: '', runYMed: null, runYGroupTxt: '', runScoreRefTxt: '' };
  const test = r.runTest || '', T = RUN_TESTS[test];
  const scr = runScreen(g('runQ1'), g('runQ2'), g('runQ3')); o.runScr = scr; o.runScrTxt = scr ? scr.b : '';
  if (!T) { if (g('runDist') !== null || (r.runTime !== undefined && r.runTime !== null && String(r.runTime).trim() !== '')) o.runWarn = '검사 종류를 선택해 주세요'; return o; }
  o.runTestName = T.name;
  const dist = g('runDist'), tsec = runParseTime(r.runTime);
  if (T.mode === 'time' && r.runTime !== undefined && r.runTime !== null && String(r.runTime).trim() !== '' && tsec === null) { o.runWarn = '시간은 분:초로 입력해 주세요 (예: 11:45). 초는 59 이하예요'; return o; }
  const e = runEstimate(test, dist, tsec); if (!e) return o;
  if (e.err) { o.runWarn = e.err; return o; }
  o.runVo2 = e.vo2; o.runMets = e.vo2 / 3.5; o.runSpeed = e.speed; o.runTimeSec = e.timeSec; o.runDist = e.distance;
  o.runPaceTxt = runFmtTime(3600 / e.speed) + ' /km';
  o.runRec = T.mode === 'time' ? runFmtTime(e.timeSec) + ' (2.4km)' : Math.round(e.distance) + ' m (' + T.short + ')';
  const sx = r.sex === '남' ? 'M' : r.sex === '여' ? 'F' : null;
  if (age === null || age === undefined) o.runWhyNull = '생년월일 필요';
  else if (!sx) o.runWhyNull = '성별 필요';
  else if (age >= 18) {
    o.runAdult = true; const pc = runPercentile(e.vo2, sx, age), rt = pc ? runRate(pc.p) : null;
    if (pc) {
      o.runPct = pc.p; o.runGroupTxt = (sx === 'M' ? '남성 ' : '여성 ') + pc.group + '대' + (age < 20 ? ' (만 18~19세는 20대 기준)' : age >= 80 ? ' (만 80세 이상은 70대 기준)' : '');
      o.runRateK = rt.k; o.runRateT = rt.t;
      const top = runTopTxt(pc);
      o.runPctTxt = top; o.runLvlTxt = rt.t + ' · ' + top;
      // 점수(레이더·영역 점수)는 나이 보정 없이 같은 성별 30대 기준 위치로 매겨요. 또래 비교만 쓰면 기준 자료의 고령층 평균이 낮아서
      // 같은 기록도 나이가 많을수록 점수가 높게 나왔어요(예: 5분 680 m → 55세 여성 92%). 관찰 표시는 같은 성별·연령 기준 그대로예요.
      const ref = runPercentile(e.vo2, sx, RUN_SCORE_REF_AGE); o.runScore = ref ? runScoreAdult(ref.p) : null; o.runScoreRefTxt = ref ? (sx === 'M' ? '남성' : '여성') + ' 30대 기준 ' + runTopTxt(ref) : '';
      o.runFlag = pc.p < 0.25 ? 1 : 0;
    }
  } else if (age >= 10) {
    const h = runHfz(e.vo2, sx, age);
    if (h) { o.runHfz = h; o.runHfzTxt = h.zone === 'HFZ' ? '건강 체력 기준 충족 (참고)' : h.zone === 'NI' ? '건강 체력 기준보다 낮음 (참고)' : '건강 체력 기준보다 많이 낮음 (참고)'; o.runLvlTxt = o.runHfzTxt; o.runScore = runScoreYouth(e.vo2, h); }
    const yp = runYouthPct(e.vo2, sx, age);
    if (yp) { const rt = runRate(yp.p); o.runYPct = yp.p; o.runYRateT = rt.t; o.runYMed = yp.med; o.runYGroupTxt = (sx === 'M' ? '남자 ' : '여자 ') + '만 ' + yp.age + '세 일반 청소년'; o.runYPctTxt = runTopTxt(yp); }
    o.runWhyNull = '청소년은 참고 (판정 안 함)';
  } else o.runWhyNull = '만 10세 미만은 기준 없음';
  if (sx && age !== null && age !== undefined && age >= 10) Object.assign(o, runFageOf(e.vo2, sx, age));
  const hm = runHrMax(age, g('runMax')); o.runHr = hm;
  o.runZones = runZones(e.vo2, hm && hm.v, g('runRest'));
  return o;
}

// 사이드 홉(한 발 좌우 홉): 두 선(40 cm)을 한 발로 옆으로 넘나들며 30초 동안 성공한 횟수. 점수·관찰 표시 없이 기록만 해요.

/* ───────── 헥사곤 민첩성 테스트 (선수용) ─────────
   방법: 한 변 60 cm · 안쪽 각 120°의 정육각형 안에서 두 발을 모아 앞을 본 채 변을 넘어 갔다 돌아오기를 3바퀴(36번), 방향별로 시간을 재요.
   공개된 청소년 연령별·성별 규준표는 찾지 못했어요. 그래서 같은 방법으로 잰 테니스 선수 연구 두 편의 평균·표준편차를 '참고 비교값'으로만 써요(관찰 표시·우선순위에는 넣지 않아요).
   - Fernández-Fernández 외 2023, Biology of Sport 40(3): 주니어 테니스 선수 102명, 3바퀴(시계 방향), 선 닿음 +0.5초 · 순서 틀림 +1.0초, 3번 중 최고. 성장 단계별 평균±SD (남녀 합침).
   - Dobos 외 2021, IJERPH: 헝가리 엘리트 주니어 테니스 선수(전국 상위 40위) 160명, 3바퀴(시계 방향), 같은 벌점, 2번 중 최고. 연령군·성별 평균±SD. (U14 남자의 SD 2.00은 20초대 이상치가 섞여 있어 크게 나온 값이에요)
   - 재측정 오차: Beekhuizen 외 2009 (대학생 26명, 3바퀴, MDC95 1.015초, ICC 0.92~0.94), Fernández-Fernández 2023 (청소년 테니스 선수, MDC 0.97초, ICC 0.824). → 약 1초 미만의 차이는 측정 오차 범위일 수 있어요.
   - Arnot & Gaines 1984(Sports Talent): 16~19세 일반 기준표. 출처마다 여자 기준이 달라서(아래 HEX_ARNOT) 이 앱은 판정에 쓰지 않고 참고로만 보여줘요. */
const HEX_MDC = 1.0;
const HEX_FF = [
  { key: 'pre', lbl: '성장 전 단계 (평균 11.9세)', ages: [10, 12], m: 10.74, sd: 1.17, n: 26 },
  { key: 'circa', lbl: '성장 급등기 (평균 13.3세)', ages: [13, 14], m: 10.18, sd: 0.61, n: 33 },
  { key: 'post', lbl: '성장 후 단계 (평균 15.6세)', ages: [15, 17], m: 9.70, sd: 0.50, n: 43 }];
const HEX_HU = [
  { key: 'U14', lbl: '만 13세 이하 군 (U14)', ages: [10, 13], M: { m: 12.18, sd: 2.00 }, F: { m: 12.01, sd: 1.12 }, n: 40 },
  { key: 'U18', lbl: '만 14~17세 군 (U18)', ages: [14, 17], M: { m: 10.76, sd: 1.18 }, F: { m: 10.90, sd: 0.84 }, n: 40 }];
const HEX_ARNOT_M = [[11.2, '우수'], [13.35, '평균 이상'], [15.55, '평균'], [17.85, '평균 이하']];   // 이 값 미만이면 해당 단계, 넘으면 '낮음'
const hexArnot = (sx, t) => t === null || t === undefined ? null : sx === 'M' ? (HEX_ARNOT_M.find(x => t < x[0]) || [0, '낮음'])[1] : sx === 'F' ? (t < 12.2 ? '우수' : '') : null;
const HEX_TIER = z => z <= -1 ? { i: 0, t: '매우 빠름', cls: 'ok' } : z <= -0.5 ? { i: 1, t: '빠른 편', cls: 'ok' } : z < 0.5 ? { i: 2, t: '평균 범위', cls: 'none' } : z < 1 ? { i: 3, t: '느린 편', cls: 'warn' } : { i: 4, t: '많이 느림', cls: 'warn' };
function hexRef(age, sx) {
  if (age === null || age === undefined) return null;
  const a = Math.floor(age); if (a < 10 || a > 17) return null;
  const ff = HEX_FF.find(x => a >= x.ages[0] && a <= x.ages[1]), hg = HEX_HU.find(x => a >= x.ages[0] && a <= x.ages[1]);
  return { a, ff, hu: hg && sx ? Object.assign({ key: hg.key, lbl: hg.lbl, n: hg.n }, hg[sx]) : null };
}
function hexCalc(r, g, age) {
  const L = g('hexL'), R = g('hexR'), have = [L, R].filter(x => x !== null), sx = r.sex === '남' ? 'M' : r.sex === '여' ? 'F' : null;
  const o = { hexL: L, hexR: R, hexState: have.length === 2 ? 'both' : have.length === 1 ? 'one' : null, hexMean: have.length ? have.reduce((a, b) => a + b, 0) / have.length : null,
    hexDiff: have.length === 2 ? Math.abs(L - R) : null, hexDiffBig: have.length === 2 ? Math.abs(L - R) >= HEX_MDC : false, hexRefA: null, hexZ: null, hexTier: null, hexScore: null, hexArnotT: null };
  o.hexTxt = have.length === 0 ? '' : '왼쪽 ' + (L === null ? '-' : L.toFixed(2)) + ' · 오른쪽 ' + (R === null ? '-' : R.toFixed(2)) + '초';
  o.hexWarn = have.some(x => x < 6 || x > 30) ? '6~30초를 벗어난 값이 있어요. 3바퀴(36번) 기록이 맞는지, 초 단위로 입력했는지 확인해 주세요' : '';
  const ref = hexRef(age, sx);
  if (ref && ref.ff && o.hexMean !== null) { o.hexRefA = ref; o.hexZ = (o.hexMean - ref.ff.m) / ref.ff.sd; o.hexTier = HEX_TIER(o.hexZ); o.hexScore = Math.max(0, Math.min(1, 0.6 - 0.2 * o.hexZ)); }
  if (age !== null && age !== undefined && age >= 16 && age < 20 && o.hexMean !== null) o.hexArnotT = hexArnot(sx, o.hexMean);
  return o;
}
// 근거: 건강한 대학 운동선수 22명 재측정 연구에서 한 다리 횟수는 ICC 0.90~0.92(재측정 오차 SRD 약 8.8~12.3회)로 믿을 만했지만, 좌우 비율(LSI)은 ICC 0.41로 낮았어요.
// 그래서 같은 다리의 횟수 변화만 SHP_SRD 기준으로 보고, 좌우 차이는 참고 숫자로만 보여줘요. 청소년·테니스 선수 규준은 찾지 못했어요.
const SHP_SRD = 12;
const SHP_WHY = ['발목 제한·통증', '다른 이유'];
function shpCalc(r, g) {
  const L = g('shpL'), R = g('shpR'), why = SHP_WHY.indexOf(r.shpWhy) >= 0 ? r.shpWhy : '', have = [L, R].filter(x => x !== null);
  const o = { shpL: L, shpR: R, shpWhy: why, shpState: have.length === 2 ? 'both' : have.length === 1 ? 'one' : (why ? 'skip' : null) };
  o.shpMean = have.length === 2 ? (L + R) / 2 : null;
  o.shpAsym = asym(L, R);   // (큰 값 − 작은 값) ÷ 큰 값
  o.shpTxt = have.length === 0 ? '' : '좌 ' + (L === null ? '-' : L) + ' · 우 ' + (R === null ? '-' : R) + '회 / 30초';
  o.shpWarn = have.some(x => x > 90) ? '30초에 90회가 넘는 값이 있어요. 입력을 확인해 주세요' : '';
  return o;
}

function calc(r, P) {
  const g = k => n(r[k]);
  const c = {};
  const d1 = dtp(r.date), d0 = dtp(r.dob);
  c.age = (d1 && d0) ? (d1 - d0) / (365.25 * 864e5) : null;
  const h = g('height'), w = g('weight'), s = g('sit'), a = c.age;
  c.mo = null;
  if (a !== null && h !== null && w !== null && s !== null && h !== 0) {
    let v = null;
    if (r.sex === '남') v = -9.236 + 0.0002708 * ((h - s) * s) - 0.001663 * (a * (h - s)) + 0.007216 * (a * s) + 0.02292 * (w / h * 100);
    if (r.sex === '여') v = -9.376 + 0.0001882 * ((h - s) * s) + 0.0022 * (a * (h - s)) + 0.005841 * (a * s) - 0.002658 * (a * w) + 0.07693 * (w / h * 100);
    if (v !== null) c.mo = Math.round(v * 10) / 10;
  }
  c.mstage = c.mo === null ? null : (c.mo < -1 ? 'PHV 이전' : (c.mo <= 1 ? 'PHV 전후' : 'PHV 이후'));

  // 1 앵클 런지
  const aL = g('ankL'), aR = g('ankR');
  c.ankAsym = asym(aL, aR);
  c.ankD = cnt(aL, aR) < 2 ? null : Math.abs(aL - aR);   // 좌우 차이(cm): 2 cm 이상이면 관찰
  c.ankFlag = cnt(aL, aR) < 2 ? null : ((Math.min(aL, aR) < P.ank || c.ankD >= P.ankd) ? 1 : 0);
  // 2 토마스
  const tho = ['thoIL', 'thoIR', 'thoQL', 'thoQR', 'thoSL', 'thoSR'].map(g).filter(x => x !== null);
  c.thoFlag = tho.length === 0 ? null : (Math.max(...tho) >= P.tho ? 1 : 0);
  // 3 고관절 4 어깨
  c.hipIRg = grade(r.hipIR); c.hipERg = grade(r.hipER); c.hipFlag = textFlag(r.hipIR, r.hipER);
  c.shIRg = grade(r.shIR); c.shERg = grade(r.shER); c.shFlag = textFlag(r.shIR, r.shER);
  // 5 OH 스쿼트
  c.ohsFlag = g('ohs') === null ? null : (g('ohs') <= P.ohs ? 1 : 0);
  // 6 싱글레그 스쿼트
  const sL = g('slsL'), sR = g('slsR');
  c.slsFlag = cnt(sL, sR) < 2 ? null : ((Math.min(sL, sR) <= P.sls || Math.abs(sL - sR) >= P.slsd) ? 1 : 0);
  // 7 Y-Balance (하지): 방향별 %다리길이 = 최대 리치 ÷ 다리 길이 · Composite = 세 방향 합 ÷ (3 × 다리 길이) · 좌우 차는 정규화하지 않은 cm
  // 좌/우는 지지한 다리 기준. 한쪽 다리 길이만 입력하면 반대쪽에도 같은 값을 써요.
  const ybLen = sd => { const a = g('ybLeg' + sd), b = g('ybLeg' + (sd === 'L' ? 'R' : 'L')); return (a !== null && a > 0) ? a : ((b !== null && b > 0) ? b : null); };
  for (const sd of ['L', 'R']) {
    const leg = ybLen(sd), A = g('ybA' + sd), PM = g('ybPM' + sd), PL = g('ybPL' + sd);
    c['ybAp' + sd] = (leg === null || A === null) ? null : A / leg;
    c['ybPMp' + sd] = (leg === null || PM === null) ? null : PM / leg;
    c['ybPLp' + sd] = (leg === null || PL === null) ? null : PL / leg;
    c['ybC' + sd] = (leg === null || cnt(A, PM, PL) < 3) ? null : (A + PM + PL) / (3 * leg);
  }
  const ybD = k0 => cnt(g(k0 + 'L'), g(k0 + 'R')) < 2 ? null : Math.abs(g(k0 + 'L') - g(k0 + 'R'));
  c.ybAd = ybD('ybA'); c.ybPMd = ybD('ybPM'); c.ybPLd = ybD('ybPL');
  c.ybCd = (c.ybCL === null || c.ybCR === null) ? null : Math.abs(c.ybCL - c.ybCR);
  c.ybCond = r.ybHand === '허리' ? '손 허리 고정' : r.ybHand === '자유' ? '손 자유' : '';
  // 관찰: 판정 가능한 기준 중 하나라도 넘으면 1 · 전부 판정 가능하고 모두 이내일 때만 0 · 그 밖에는 판정하지 않아요
  const ybEps = 1e-9, ybR1 = v => String(Math.round(v * 10) / 10), ybWhy = [];
  if (c.ybAd !== null && c.ybAd > P.ybant + ybEps) ybWhy.push('전방 좌우 차 ' + ybR1(c.ybAd) + ' cm (' + P.ybant + ' cm 초과)');
  if (c.ybPMd !== null && c.ybPMd >= (P.ybpm || 4) - ybEps) ybWhy.push('후내측 좌우 차 ' + ybR1(c.ybPMd) + ' cm (' + (P.ybpm || 4) + ' cm 이상)');
  const ybLow = ['L', 'R'].filter(sd => c['ybC' + sd] !== null && c['ybC' + sd] < P.ybcomp - ybEps);
  if (ybLow.length) ybWhy.push('Composite ' + ybLow.map(sd => (sd === 'L' ? '좌 ' : '우 ') + ybR1(c['ybC' + sd] * 100) + '%').join(' · ') + ' (' + ybR1(P.ybcomp * 100) + '% 미만)');
  c.ybWhy = ybWhy.join(' / ');
  c.ybFlag = ybWhy.length ? 1 : ((c.ybCL !== null && c.ybCR !== null && c.ybAd !== null && c.ybPMd !== null) ? 0 : null);
  // 8 드롭 랜딩
  const five = ['dlKvL', 'dlKvR', 'dlArL', 'dlArR', 'dlAs'].map(g);
  c.dlSum = cnt(...five) < 5 ? null : sum(...five);
  c.dlFlag = c.dlSum === null ? null : ((c.dlSum >= P.dl || (g('dlLESS') !== null && g('dlLESS') >= P.less)) ? 1 : 0);
  // 9 카프레이즈 (싱글레그 홉 착지 검사는 근거가 약해 뺐어요)
  const kL = g('crL'), kR = g('crR');
  c.crAsym = asym(kL, kR);
  c.crD = cnt(kL, kR) < 2 ? null : Math.abs(kL - kR);   // 좌우 차이(회): 6회 이상이면 관찰
  c.crFlag = cnt(kL, kR) < 2 ? null : ((Math.min(kL, kR) < P.calfmin || c.crD >= P.crd) ? 1 : 0);
  // 11 맥길
  const pL = g('spL'), pR = g('spR'), pr = g('prone');
  c.spAsym = asym(pL, pR);
  c.spD = cnt(pL, pR) < 2 ? null : Math.abs(pL - pR);
  c.mcFlag = c.spAsym === null ? null : ((c.spAsym >= P.mcasym && c.spD >= P.mcdiff) ? 1 : 0);
  c.plkFlag = c.mcFlag;   // 웰니스러버 플랭크 판정 (선수의 맥길 코어 세트는 참고값이라 관찰 합계에 넣지 않아요)
  // 12 악력
  const gL = g('gpL'), gR = g('gpR');
  c.gpAsym = asym(gL, gR);
  c.gpRel = (cnt(gL, gR) === 0 || !w) ? null : Math.max(...[gL, gR].filter(x => x !== null)) / w;
  // 테니스는 라켓 든 손이 더 센 게 보통이에요. 주력 손을 입력했을 때 "반대 손이 10% 이상 더 센 경우"만 관찰로 봐요.
  const gDom = r.hand === '오른손' ? gR : r.hand === '왼손' ? gL : null, gNon = r.hand === '오른손' ? gL : r.hand === '왼손' ? gR : null;
  c.gpND = (gDom !== null && gNon !== null && gDom > 0) ? (gNon - gDom) / gDom : null;
  c.gpFlag = c.gpND === null ? null : (c.gpND >= P.gripnd ? 1 : 0);
  // 13 제자리 멀리뛰기 (참고값, 판정 없음) / 14 한 발 점프 거리
  const jl = g('jlj');
  const ss = g('ssc'); c.ssRate = ss === null ? null : ss / 20;   // 사이드스텝 초당 횟수 (참고 표시)
  c.jlRel = (jl !== null && h) ? jl / h : null;
  const dL = g('hdL'), dR = g('hdR');
  c.hdAsym = asym(dL, dR);
  c.hdFlag = cnt(dL, dR) < 2 ? null : ((c.hdAsym || 0) >= P.hdasym ? 1 : 0);
  c.hdRel = (cnt(dL, dR) === 0 || !h) ? null : (sum(dL, dR) / cnt(dL, dR)) / h;

  // 웰니스러버: FMS 7동작(0~3점, 통증=0) + 앵클 런지(위 1번과 같은 값 ankL/ankR) + 선택 검사(한 발 서기·플랭크). 두발 카프레이즈는 참고 기록만 해요.
  const fs1 = k => { const v = g(k); return v === null ? null : (v <= P.fmsmin ? 1 : 0); };
  const fs2 = (kl, kr) => { const l = g(kl), q = g(kr); return (l === null || q === null) ? null : ((Math.min(l, q) <= P.fmsmin || Math.abs(l - q) >= P.fmsd) ? 1 : 0); };
  const fm = (kl, kr) => { const l = g(kl), q = g(kr); return (l === null || q === null) ? null : Math.min(l, q); };
  c.fmsSqFlag = fs1('fmsSq'); c.fmsPuFlag = fs1('fmsPu');
  c.fmsHsFlag = fs2('fmsHsL', 'fmsHsR'); c.fmsLuFlag = fs2('fmsLuL', 'fmsLuR'); c.fmsShFlag = fs2('fmsShL', 'fmsShR');
  c.fmsAsFlag = fs2('fmsAsL', 'fmsAsR'); c.fmsRsFlag = fs2('fmsRsL', 'fmsRsR');
  const fparts = [g('fmsSq'), fm('fmsHsL', 'fmsHsR'), fm('fmsLuL', 'fmsLuR'), fm('fmsShL', 'fmsShR'), fm('fmsAsL', 'fmsAsR'), g('fmsPu'), fm('fmsRsL', 'fmsRsR')];
  c.fmsTotal = fparts.some(x => x === null) ? null : sum(...fparts);
  // 두발 카프레이즈: 재측정 신뢰도 근거가 없어 점수·관찰 표시 없이 기록만 남겨요 (횟수·허리 보상·발목 회외 좌/우)
  const k2 = g('cr2'), cLum = g('cr2Lum'), cUL = g('cr2SupL'), cUR = g('cr2SupR'), yn = v => v === null ? '-' : (v ? '있음' : '없음'), cob = [];
  if (k2 !== null) cob.push(k2 + '회');
  if (cLum !== null) cob.push('허리 보상 ' + yn(cLum));
  if (cUL !== null || cUR !== null) cob.push('발목 회외 좌 ' + yn(cUL) + ' · 우 ' + yn(cUR));
  c.cr2Note = cob.join(' · ');
  // 한 발 서기: 좌우 중 짧은 쪽을 나이대 기준과 비교해요. 5초 미만은 나이와 상관없이 관찰.
  // 나이를 모르면 10초 미만만 관찰로 판정하고, 그 이상은 판정하지 않아요(정상이라고 하지 않아요).
  const oV = [g('olsL'), g('olsR')].filter(x => x !== null), ob = olsBand(c.age);
  c.olsMin = oV.length ? Math.min(...oV) : null;
  c.olsT = ob ? ob[1] : null;
  c.olsFlag = c.olsMin === null ? null : (c.olsMin < P.olsfall ? 1 : (ob ? (c.olsMin < ob[1] ? 1 : 0) : (c.olsMin < P.olsnoage ? 1 : null)));
  // 15 심폐지구력(달리기): 기록 → VO2max 추정·또래 비교는 runCalc, 점수와 관찰 표시는 여기서 함께 써요
  Object.assign(c, runCalc(r, c.age, g));
  Object.assign(c, shpCalc(r, g));
  Object.assign(c, hexCalc(r, g, c.age));
  const runTxt = c.runVo2 === null ? '' : c.runRec + ' → VO₂max ' + (Math.round(c.runVo2 * 10) / 10) + (c.runLvlTxt ? ' · ' + c.runLvlTxt : '') + (c.runScoreRefTxt ? ' · 점수는 ' + c.runScoreRefTxt : ''), runNm = '달리기' + (c.runTestName ? ' (' + c.runTestName.replace(' (Cooper)', '') + ')' : '');
  // ── 레이더 영역(0~1)과 점수 근거 ──
  // 웰니스러버 8영역(+선택 2영역): FMS 0~3점 · 앵클 런지(cm)에서 추정, 한 발 서기·플랭크는 임시 범위로 환산. 선수 15영역: 상세 검사 기록을 환산.
  // 좌우가 있는 검사는 약한 쪽을 쓰고, 점프·악력·코어 시간은 임시 범위(자체 시작값)로 환산해요. 기준값에 닿으면 대략 80~85% 가 돼요.
  const cl01 = v => Math.max(0, Math.min(1, v));
  const rmp = (v, lo, hi) => v === null || v === undefined ? null : cl01((v - lo) / (hi - lo));
  const avg = (...a) => { const v = a.filter(x => x !== null); return v.length ? sum(...v) / v.length : null; };
  const f3 = v => v === null ? null : cl01(v / 3);
  const gr1 = (...ks) => { const v = ks.filter(x => x !== null && x !== undefined); return v.length ? cl01(1 - Math.max(...v) / 2) : null; };
  const bal = (d, th) => (d === null || d === undefined) ? null : 1 - Math.min(d / (2 * th), 1);
  const cp = (n, t, v) => ({ n, t, v: v === undefined ? null : v });
  const axis = (...cs) => { const ok = cs.filter(x => x.v !== null); return { v: ok.length ? sum(...ok.map(x => x.v)) / ok.length : null, cs }; };
  const lrT = (kl, kr, u) => (g(kl) === null && g(kr) === null) ? '' : '좌 ' + (g(kl) === null ? '-' : g(kl)) + ' · 우 ' + (g(kr) === null ? '-' : g(kr)) + (u || '');
  const dT = v => (v === null || v === undefined) ? '' : '좌우 차이 ' + Math.round(v * 100) + '%';
  const nT = (v, u) => v === null ? '' : v + (u || '');
  const mn = (kl, kr) => cnt(g(kl), g(kr)) < 2 ? null : Math.min(g(kl), g(kr));
  // 프론 ÷ 사이드(약한 쪽): 참고 기록 (검증된 기준이 없어 관찰 표시·점수에 쓰지 않아요)
  c.prSp = (mn('spL', 'spR') > 0 && g('prone') !== null) ? g('prone') / mn('spL', 'spR') : null;
  // 좌우 균형(보수적 환산): 좌우 차이만 평균하면 차이가 없는 검사가 많아 점수가 쉽게 100%에 붙어요. 그래서
  //  ① 좌우 대칭 = 가장 큰 차이를 보인 검사 60% + 전체 검사 평균 40% (각 검사는 기준 차이에서 50%, 기준의 2배에서 0%)
  //  ② 전체 가동성 = 가동성 영역 점수 평균 (양쪽이 똑같이 막혀 있으면 차이가 없어도 균형이 좋다고 보지 않아요)
  //  → 둘을 반씩 섞고, 둘 중 낮은 쪽보다 10%p 넘게 높아지지 않게 해요. 가동성 기록이 없으면 양호선(80%)까지만 반영해요. 이 앱이 정한 환산이에요.
  const lrAxis = (items, mobAx) => {
    const sv = items.map(x => x.v).filter(x => x !== null), mv = mobAx.map(a => a[1]).filter(x => x !== null && x !== undefined);
    const sym = sv.length ? 0.6 * Math.min(...sv) + 0.4 * sum(...sv) / sv.length : null, mob = mv.length ? sum(...mv) / mv.length : null;
    const v = sym === null ? null : mob === null ? Math.min(sym, 0.8) : Math.min(0.5 * mob + 0.5 * sym, Math.min(mob, sym) + 0.1);
    const pc = x => x === null ? '-' : Math.round(x * 100) + '%';
    return { v, cs: items.concat([cp('→ 좌우 대칭 (가장 큰 차이 60% + 평균 40%)', sym === null ? '' : pc(sym), null), cp('→ 전체 가동성 (' + mobAx.map(a => a[0]).join('·') + ' 평균)', mob === null ? '' : pc(mob), null)]) };
  };
  const finish = (o) => { const v = {}, p = {}; Object.keys(o).forEach(k0 => { v[k0] = o[k0].v; p[k0] = o[k0].cs; }); return [v, p]; };

  const W = {}, sq = g('fmsSq'), pu = g('fmsPu');
  W['하체 가동성'] = axis(cp('딥 스쿼트', nT(sq, '점'), f3(sq)), cp('능동 직립 다리 올리기', lrT('fmsAsL', 'fmsAsR', '점'), f3(fm('fmsAsL', 'fmsAsR'))));
  W['발목 가동성'] = axis(cp('앵클 런지', lrT('ankL', 'ankR', ' cm'), mn('ankL', 'ankR') === null ? null : cl01(mn('ankL', 'ankR') / (P.ank * 1.2))));
  W['한발 지지력'] = axis(cp('허들 스텝', lrT('fmsHsL', 'fmsHsR', '점'), f3(fm('fmsHsL', 'fmsHsR'))), cp('인라인 런지', lrT('fmsLuL', 'fmsLuR', '점'), f3(fm('fmsLuL', 'fmsLuR'))));
  W['좌우 균형'] = lrAxis([['허들 스텝', 'fmsHsL', 'fmsHsR'], ['인라인 런지', 'fmsLuL', 'fmsLuR'], ['어깨 가동성', 'fmsShL', 'fmsShR'], ['능동 직립 다리 올리기', 'fmsAsL', 'fmsAsR'], ['회전 안정성', 'fmsRsL', 'fmsRsR']].map(q => {
    const l = g(q[1]), r2 = g(q[2]); return cp(q[0], lrT(q[1], q[2], '점'), (l === null || r2 === null) ? null : bal(Math.abs(l - r2), P.fmsd));
  }).concat([cp('앵클 런지', nT(c.ankD, ' cm 차이'), bal(c.ankD, P.ankd))]), [['하체', W['하체 가동성'].v], ['발목', W['발목 가동성'].v], ['어깨', f3(fm('fmsShL', 'fmsShR'))]]);   // 어깨 가동성 영역과 같은 값 (영역이 아래에서 만들어져 직접 계산)
  W['반사적 코어'] = axis(cp('회전 안정성', lrT('fmsRsL', 'fmsRsR', '점'), f3(fm('fmsRsL', 'fmsRsR'))));
  W['몸통 안정성'] = axis(cp('몸통 안정성 푸시업', nT(pu, '점'), f3(pu)), cp('인라인 런지', lrT('fmsLuL', 'fmsLuR', '점'), f3(fm('fmsLuL', 'fmsLuR'))));
  W['상체 근력'] = axis(cp('몸통 안정성 푸시업 (추정)', nT(pu, '점'), f3(pu)));
  W['어깨 가동성'] = axis(cp('어깨 가동성', lrT('fmsShL', 'fmsShR', '점'), f3(fm('fmsShL', 'fmsShR'))));
  W['한 발 균형'] = axis(cp('한 발 서기 (짧은 쪽)', lrT('olsL', 'olsR', ' 초'), (c.olsMin === null || !ob) ? null : rmp(c.olsMin, P.olsfall, ob[2])));
  W['체간 지구력'] = axis(cp('사이드 플랭크 (약한 쪽)', lrT('spL', 'spR', '초'), rmp(mn('spL', 'spR'), P.mcsideLo, P.mcsideHi)), cp('프론 플랭크', nT(pr, '초'), rmp(pr, P.proneLo, P.proneHi)));
  W['심폐지구력'] = axis(cp(runNm, runTxt, c.runScore));
  [c.wl, c.wlP] = finish(W);

  const ybPct = (k0, nm) => (c[k0 + 'L'] === null && c[k0 + 'R'] === null) ? '' : nm + ' ' + (c[k0 + 'L'] === null ? '-' : Math.round(c[k0 + 'L'] * 100)) + '/' + (c[k0 + 'R'] === null ? '-' : Math.round(c[k0 + 'R'] * 100)), ybDirT = [ybPct('ybAp', '전방'), ybPct('ybPMp', '후내측'), ybPct('ybPLp', '후외측')].filter(Boolean).join(' · '), ybMm = v => v === null ? null : Math.round(v * 10) / 10;
  const A = {}, thoMax = tho.length ? Math.min(2, Math.max(...tho)) : null, slsMin = mn('slsL', 'slsR'), ybOk = c.ybCL !== null && c.ybCR !== null;
  const dlT = g('dlLESS');
  A['발목 가동성'] = W['발목 가동성'];
  A['고관절 가동성'] = axis(cp('토마스 테스트', thoMax === null ? '' : '가장 심한 항목: ' + ['없음', '약간', '뚜렷'][thoMax], thoMax === null ? null : gr1(thoMax)), cp('고관절 내·외회전', [r.hipIR, r.hipER].filter(Boolean).join(' / '), gr1(c.hipIRg, c.hipERg)));
  A['어깨 가동성'] = axis(cp('어깨 내·외회전', [shLeg(r.shIR, r.hand), shLeg(r.shER, r.hand)].filter(Boolean).join(' / '), gr1(c.shIRg, c.shERg)));
  A['스쿼트·정렬'] = axis(cp('OH 스쿼트 · 베어 자세', nT(g('ohs'), '점'), f3(g('ohs'))), cp('싱글레그 스쿼트', lrT('slsL', 'slsR', '점'), slsMin === null ? null : f3(slsMin)));
  A['착지 조절'] = axis(cp('드롭 랜딩', c.dlSum === null ? '' : '관찰 ' + c.dlSum + '개', c.dlSum === null ? null : 1 - Math.min(c.dlSum / (2 * P.dl), 1)), cp('LESS 총점', nT(dlT, '점'), dlT === null ? null : 1 - Math.min(dlT / (2 * P.less), 1)));
  A['동적 균형'] = axis(cp('Y-Balance Composite', ybOk ? '좌 ' + Math.round(c.ybCL * 100) + '% · 우 ' + Math.round(c.ybCR * 100) + '%' : '', ybOk ? rmp(Math.min(c.ybCL, c.ybCR), 0.6, 1.0) : null),
    cp('Y-Balance 방향별 리치 (%다리길이, 좌/우)', ybDirT + (c.ybCond && ybDirT ? ' · ' + c.ybCond : ''), null));
  const mcCap = v => v === null || v === undefined ? v : Math.min(v, P.mcCap);   // 정적 검사: 만점에 붙어도 "강점"으로 보이지 않게 상한을 둬요
  A['코어 지구력'] = axis(cp('사이드 플랭크 (약한 쪽)', lrT('spL', 'spR', '초'), mcCap(rmp(mn('spL', 'spR'), P.mcsideLo, P.mcsideHi))), cp('프론 플랭크', nT(pr, '초'), mcCap(rmp(pr, P.proneLo, P.proneHi))));
  A['종아리 지구력'] = axis(cp('한 발 카프레이즈', lrT('crL', 'crR', '회'), mn('crL', 'crR') === null ? null : cl01(mn('crL', 'crR') / (P.calfmin * 1.2))));
  A['점프력'] = axis(cp('제자리 멀리뛰기', jl === null ? '' : jl + ' cm' + (c.jlRel === null ? '' : ' (키의 ' + Math.round(c.jlRel * 100) + '%)'), rmp(c.jlRel, P.jlmin, P.jlmax)));
  A['한 발 순발력'] = axis(cp('한 발 점프 거리', (lrT('hdL', 'hdR', ' cm') && (lrT('hdL', 'hdR', ' cm') + (c.hdRel === null ? '' : ' (키의 ' + Math.round(c.hdRel * 100) + '%)'))), rmp(c.hdRel, P.hdmin, P.hdmax)));
  const mbT = g('mbt'), ckN = g('ckN'), ckKnee = r.ckPos === '무릎';
  const ktT = g('kot'); c.ktT = ktT; c.ktWhy = ['무릎 통증으로 못 함', '다른 이유'].indexOf(r.ktWhy) >= 0 ? r.ktWhy : ''; c.ktSc = rmp(ktT, P.ktLo, P.ktHi);
  A['코어 파워'] = axis(cp('무릎 꿇고 오버헤드 던지기 (2kg)', ktT === null ? '' : ktT + ' m', rmp(ktT, P.ktLo, P.ktHi)));
  A['상체 순발력'] = axis(cp('앉아서 메디신볼 던지기 (2kg)', mbT === null ? '' : mbT + ' m', rmp(mbT, P.mbLo, P.mbHi)));
  A['상체 안정성'] = axis(cp('푸시업 자세 손 터치 (15초)', ckN === null ? '' : ckN + '회' + (ckKnee ? ' (무릎 자세, 점수 제외)' : ''), (ckN === null || ckKnee) ? null : rmp(ckN, P.ckLo, P.ckHi)));
  A['측방 민첩성'] = axis(...[cp('좌우 왕복 사이드스텝', ss === null ? '' : ss + '회 / 20초', rmp(ss, P.sslo, P.sshi))].concat(c.shpTxt ? [cp('한 발 사이드 홉 (기록만, 점수 제외)', c.shpTxt, null)] : []).concat(c.hexTxt ? [cp('헥사곤 3바퀴 (두 방향 평균 · 테니스 선수 참고값 기준 임시 환산)', c.hexTxt, c.hexScore)] : []));
  A['악력'] = axis(cp('악력', (lrT('gpL', 'gpR', ' kg') && (lrT('gpL', 'gpR', ' kg') + (c.gpRel === null ? '' : ' (체중의 ' + Math.round(c.gpRel * 100) + '%)'))), rmp(c.gpRel, P.gpmin, P.gpmax)));
  A['심폐지구력'] = axis(cp(runNm, runTxt, c.runScore));
  A['좌우 균형'] = lrAxis([cp('앵클 런지', nT(c.ankD, ' cm 차이'), bal(c.ankD, P.ankd)), cp('싱글레그 스쿼트', slsMin === null ? '' : '좌우 차이 ' + Math.abs(sL - sR) + '점', slsMin === null ? null : bal(Math.abs(sL - sR), P.slsd)),
    cp('Y-Balance 전방', nT(ybMm(c.ybAd), ' cm 차이'), bal(c.ybAd, P.ybant)), cp('Y-Balance 후내측', nT(ybMm(c.ybPMd), ' cm 차이'), bal(c.ybPMd, P.ybpm || 4)), cp('Y-Balance 후외측 (검증된 기준 없음, 기록만)', nT(ybMm(c.ybPLd), ' cm 차이'), null), cp('한 발 카프레이즈', nT(c.crD, '회 차이'), bal(c.crD, P.crd)),
    cp('사이드 플랭크', dT(c.spAsym), bal(c.spAsym, P.mcasym)), cp('한 발 점프 거리', dT(c.hdAsym), bal(c.hdAsym, P.hdasym))], [['발목', A['발목 가동성'].v], ['고관절', A['고관절 가동성'].v], ['어깨', A['어깨 가동성'].v]]);
  // 선수 반영값: 제자리 멀리뛰기는 같은 성별·나이 또래 하위 10% 미만(Ortega 2023, 9~18세), 나머지 셋은 또래 규준이 없어서 임시 환산 범위의 아래 lowobs 미만일 때만 관찰
  const sxj = r.sex === '남' ? 'M' : r.sex === '여' ? 'F' : null;
  c.jlPct = (jl !== null && sxj && c.age !== null && c.age >= 9 && c.age < 18) ? fromPct(jl, ...lerp3(EURO_SLJ[sxj], c.age)).p : null;
  c.jlFlag = c.jlPct === null ? null : (c.jlPct < 0.10 ? 1 : 0);
  const lowf = v => (v === null || v === undefined) ? null : (v < P.lowobs ? 1 : 0);
  c.ssFlag = lowf(rmp(ss, P.sslo, P.sshi));
  c.mbFlag = lowf(rmp(mbT, P.mbLo, P.mbHi));
  c.ckFlag = ckKnee ? null : lowf(rmp(ckN, P.ckLo, P.ckHi));
  [c.at, c.atP] = finish(A);

  const ax = keys => { const v = keys.map(k => c[k]).filter(x => x !== null); return v.length === 0 ? null : 1 - sum(...v) / v.length; };
  c.axMob = ax(['ankFlag', 'ohsFlag', 'fmsSqFlag', 'fmsShFlag', 'fmsAsFlag']);
  c.axConn = ax(['slsFlag', 'ybFlag', 'dlFlag', 'ckFlag', 'fmsHsFlag', 'fmsLuFlag', 'fmsRsFlag']);
  c.axEnd = ax(['crFlag']);                                  // 근지구력 (코어·악력은 참고값이라 관찰 없음)
  c.axPow = ax(['hdFlag', 'jlFlag', 'mbFlag', 'ssFlag']);    // 파워·민첩성
  c.axHold = ax(['hdFlag', 'crFlag', 'jlFlag', 'ssFlag', 'mbFlag', 'fmsPuFlag']);
  const all = FLAG_KEYS.map(k => c[k]).filter(x => x !== null);
  c.flagTotal = all.length === 0 ? null : sum(...all);
  c.flagCount = all.length;
  return c;
}
// 토마스·고관절 회전·어깨 회전(눈으로 보는 검사, 일치도 낮음)은 관찰 표시에서 빼고 참고 기록으로만 남겨요
const FLAG_KEYS = ['ankFlag', 'ohsFlag', 'slsFlag', 'ybFlag', 'dlFlag', 'hdFlag', 'crFlag', 'jlFlag', 'ssFlag', 'mbFlag', 'ckFlag', 'olsFlag', 'fmsSqFlag', 'fmsHsFlag', 'fmsLuFlag', 'fmsShFlag', 'fmsAsFlag', 'fmsPuFlag', 'fmsRsFlag', 'runFlag'];
// ==/CALC==
const shLeg = (v, hand) => { if (!v || typeof v !== 'string' || v.indexOf('주력') < 0) return v; const mine = hand === '오른손' ? '우' : hand === '왼손' ? '좌' : null; if (!mine) return v; const oth = mine === '우' ? '좌' : '우'; return v.replace(/^비주력/, oth).replace(/^주력/, mine); };
const EURO_SLJ = { F: [[95.1, 122.7, 150.8], [102.3, 130.8, 160.0], [109.6, 139.9, 170.9], [115.7, 147.8, 180.7], [120.1, 153.7, 187.9], [122.3, 156.8, 191.6], [122.5, 157.2, 191.8], [121.9, 156.5, 190.5], [122.4, 156.8, 190.3]],
  M: [[103.9, 133.4, 162.0], [110.7, 141.1, 170.7], [117.6, 149.5, 180.5], [125.9, 159.8, 192.5], [136.8, 173.3, 208.2], [148.0, 186.9, 223.4], [156.9, 197.0, 234.4], [162.8, 203.4, 240.7], [167.2, 207.8, 244.5]] };
const normCdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
function fromPct(v, p10, p50, p90) {
  const sl = (p50 - p10) / 1.2816, su = (p90 - p50) / 1.2816, z = (v - p50) / (v < p50 ? sl : su);
  return { p: normCdf(z), z, med: p50, p75: p50 + 0.6745 * su, sd: (sl + su) / 2 };
}
const lerp3 = (tab, age) => { const x = Math.min(17.5, Math.max(9.5, age)) - 9.5, i = Math.min(7, Math.floor(x)), f = x - i; return tab[i].map((v, j) => v + (tab[i + 1][j] - v) * f); };
    return { calc: calc, P: DEFAULT_PARAMS, RUN_TESTS: RUN_TESTS, RUN_LV: RUN_LV, runRate: runRate, runFmtTime: runFmtTime };
  })();
  return BOG_CALC_CACHE_;
}
