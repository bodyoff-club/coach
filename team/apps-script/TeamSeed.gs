/* [TEAM 테스트 전용] 가상 데이터 만들기. 운영 프로젝트에는 넣지 마세요.
   스프레드시트 이름이 '[테스트]' 로 시작할 때만 동작해요. 실제 회원 정보는 넣지 않아요. */
function teamTestGuard_() {
  const name = ss_().getName();
  if (name.indexOf('[테스트]') !== 0) throw new Error('테스트 시트가 아니에요: ' + name);
}
/** 함수 선택 → seedTeam → 실행. 가상 회원 6명, 상담 회원 2명, 강사 닉네임·색을 만들어요. 여러 번 실행해도 같은 ID 로 덮어써요. */
function seedTeam() {
  teamTestGuard_();
  if (typeof setup === 'function') setup();
  const today = today_();
  const ppl = [
    ['tm01', '가상 회원 하나', '웰니스러버', 'admin'], ['tm02', '가상 회원 둘', '선수', 'admin'],
    ['tm03', '가상 회원 셋', '웰니스러버', 'step1'], ['tm04', '가상 회원 넷', '선수', 'step1'],
    ['tm05', '가상 회원 다섯', '웰니스러버', 'staff2'], ['tm06', '가상 체험 회원', '웰니스러버', 'staff1']
  ];
  applyOps_('clients', ppl.map(function (p) { return { op: 'put', id: p[0], data: { name: p[1], type: p[2], sport: p[2] === '선수' ? '테니스' : '', sex: '여', age: 30, note: '테스트용', createdAt: today, owner: p[3] } }; }));
  applyOps_('checkins', ppl.map(function (p, i) { return { op: 'put', id: p[0] + '_' + today, data: { clientId: p[0], date: today, sleep: 3 + i, fatigue: 2 + i, stress: 4, by: 'client' } }; }));
  applyOps_('staff', [
    { op: 'put', id: 'step1', data: { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '민지', color: TEAM_PALETTE_[0], pay: { base: 1000000, mode: 'pct', rules: [{ count: 12, pct: 50 }, { count: 20, pct: 45 }] } } },
    { op: 'put', id: 'staff2', data: { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '준호', color: TEAM_PALETTE_[5], pay: { base: 0, mode: 'fixed', rate: 30000 } } }
  ]);
  applyOps_('leads', [
    { op: 'put', id: 'Ltest1', data: { name: '가상 상담 하나', owner: 'step1', kind: '웰니스러버', createdAt: today, history: [{ date: today, stage: '상담 중', body: '평일 저녁 주 2회 희망', by: 'step1', gen: 1 }] } },
    { op: 'put', id: 'Ltest2', data: { name: '가상 회원 셋', owner: 'staff2', kind: '웰니스러버', createdAt: today, history: [{ date: today, stage: '체험 PT 예정', body: '이름이 기존 회원과 같은 경우 확인용', by: 'staff2', gen: 1 }] } }
  ]);
  // 수강권 확인용: tm03 = 기존 수강권 이관(기준일 3일 전, 이전 사용 8회) + 기준일 전·후 수업일지 1건씩 → 잔여 13회
  const dd = function (n) { return new Date(Date.parse(today) + 86400000 * n).toISOString().slice(0, 10); };
  applyOps_('training', [
    { op: 'put', id: 'tm03_' + dd(-5), data: { clientId: 'tm03', name: '가상 회원 셋', date: dd(-5), ex: '이관 전 수업 (차감 안 됨)', sets: '', rpe: 6, mins: 50, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', coach: 'step1', gen: 1 } },
    { op: 'put', id: 'tm03_' + dd(-2), data: { clientId: 'tm03', name: '가상 회원 셋', date: dd(-2), ex: '이관 후 수업 (1회 차감)', sets: '', rpe: 7, mins: 50, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', coach: 'step1', gen: 1 } }
  ]);
  applyOps_('passes', [
    { op: 'put', id: 'Ptest1', data: { clientId: 'tm03', type: 'migrate', regular: 20, service: 2, cost: 1600000, payments: [{ method: '카드', amount: 1600000 }], method: '카드', paid: dd(-40), start: dd(-40), end: dd(50), from: dd(-3), used0: { regular: 8, service: 0 }, coach: 'step1', gen: 1, by: 'admin', createdAt: new Date().toISOString() } },
    { op: 'put', id: 'Ptest2', data: { clientId: 'tm02', type: 'new', regular: 10, service: 1, cost: 900000, payments: [{ method: '현금', amount: 400000 }, { method: '계좌이체', amount: 500000 }], method: '현금+계좌이체', paid: dd(-1), start: dd(-1), end: dd(60), from: dd(-1), used0: { regular: 0, service: 0 }, coach: 'admin', gen: 1, by: 'admin', createdAt: new Date().toISOString() } }
  ]);
  bumpCols_(['clients', 'checkins', 'staff', 'leads', 'training', 'passes']);
  // 회원앱 수업 확인 검수용: tm03 회원번호 발급(없을 때만) + 기준일 뒤 수업 발행. 비밀번호는 이 실행 로그에만 보여요
  if (!rows_('creds').some(function (r) { return r._id === 'tm03'; })) { const cr = cred_({ clientId: 'tm03', act: 'issue' }, null); Logger.log('회원앱 테스트 로그인 (가상 회원 셋) 회원번호 ' + cr.memberNo + ' · 비밀번호 ' + cr.pin); }
  else Logger.log('가상 회원 셋(tm03)은 이미 회원번호가 있어요. 비밀번호를 잊었으면 TEAM 회원 정보에서 재발급하세요.');
  applyOps_('lessonpub', [{ op: 'put', id: 'tm03_' + dd(-2), data: { clientId: 'tm03', at: new Date().toISOString(), by: 'step1', reqAt: new Date().toISOString(), log: [{ at: new Date().toISOString(), by: 'step1', act: '발행' }] } }]);
  bumpCols_(['lessonpub']);
  Logger.log('TEAM 테스트 데이터 준비 완료: ' + ss_().getUrl());
}
/** 테스트 데이터 지우기 (tm·Ltest 로 시작하는 것과 staff·leads·notices·passes 탭 전체). */
function clearTeamTest() {
  teamTestGuard_();
  ['clients', 'checkins', 'training'].forEach(function (col) { const ops = rows_(col).filter(function (r) { return /^tm\d\d/.test(r._id); }).map(function (r) { return { op: 'del', id: r._id }; }); if (ops.length) applyOps_(col, ops); });
  ['staff', 'leads', 'notices', 'passes', 'lessonpub', 'lessonacks', 'lessondrafts'].forEach(function (col) { const ops = rows_(col).map(function (r) { return { op: 'del', id: r._id }; }); if (ops.length) applyOps_(col, ops); });
  bumpCols_(['clients', 'checkins', 'training', 'staff', 'leads', 'notices', 'passes']);
  Logger.log('지웠어요');
}
