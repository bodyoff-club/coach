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
  bumpCols_(['clients', 'checkins', 'staff', 'leads']);
  Logger.log('TEAM 테스트 데이터 준비 완료: ' + ss_().getUrl());
}
/** 테스트 데이터 지우기 (tm·Ltest 로 시작하는 것과 staff·notices 탭 전체). */
function clearTeamTest() {
  teamTestGuard_();
  ['clients', 'checkins'].forEach(function (col) { const ops = rows_(col).filter(function (r) { return /^tm\d\d/.test(r._id); }).map(function (r) { return { op: 'del', id: r._id }; }); if (ops.length) applyOps_(col, ops); });
  ['staff', 'leads', 'notices'].forEach(function (col) { const ops = rows_(col).map(function (r) { return { op: 'del', id: r._id }; }); if (ops.length) applyOps_(col, ops); });
  bumpCols_(['clients', 'checkins', 'staff', 'leads', 'notices']);
  Logger.log('지웠어요');
}
