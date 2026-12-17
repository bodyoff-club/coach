/* [Firestore 시험 전용] 가상 회원 30명 + 수강권 + 수업일지 + 강사 설정 + 회원앱 로그인 3명.
   실제 회원 정보는 없어요. 여러 번 실행해도 같은 ID(p01~p30) 로 덮어써요.
   요청: { op:'pilotSeed', pass:<대표 비밀번호> } → 대표만. 회원앱 테스트 로그인(회원번호·비밀번호)을 응답으로 돌려줘요. */
function pilotSeedHttp_(req) {
  const who = auth_(req && req.pass);
  if (who.role !== 'admin') throw new Error('FORBIDDEN');
  // 실제 회원이 있는 센터에는 가상 회원을 넣지 않아요 (가상 회원 p01~p30 만 있거나 빈 센터일 때만)
  if (rows_('clients').some(function (c) { return !/^p\d{2}$/.test(String(c._id)); })) throw new Error('HAS_REAL_DATA');
  return pilotSeed_();
}
function pilotSeed_() {
  const today = today_();
  const dd = function (n) { return addDays_(today, n); };
  const owners = ['admin', 'step1', 'staff2', 'step1', 'admin', 'staff2', 'staff1'];
  const coachOf = {};
  const clients = [], checkins = [], passes = [], training = [], pubs = [];
  const now = new Date().toISOString();
  for (var i = 1; i <= 30; i++) {
    const id = 'p' + ('0' + i).slice(-2), name = '가상 회원 ' + ('0' + i).slice(-2), owner = owners[i % owners.length];
    const athlete = i % 5 === 0;
    coachOf[id] = owner;
    clients.push({ op: 'put', id: id, data: { name: name, type: athlete ? '선수' : '웰니스러버', sport: athlete ? '테니스' : '', sex: i % 2 ? '여' : '남', age: 25 + (i % 30), note: 'Firestore 시험용 가상 회원', createdAt: dd(-60), owner: owner } });
    checkins.push({ op: 'put', id: id + '_' + today, data: { clientId: id, date: today, sleep: 3 + (i % 5), fatigue: 2 + (i % 4), stress: 4, by: 'client' } });
    if (i % 10 === 0) continue;   // 10·20·30번은 수강권 없음 (수강권 등록 검수용)
    const reg = [10, 20, 30][i % 3], paid = dd(-30 - i);
    passes.push({ op: 'put', id: 'PP' + id + 'a', data: { clientId: id, type: 'new', regular: reg, service: 1, cost: reg * 70000, payments: [{ method: '카드', amount: reg * 70000 }], method: '카드', paid: paid, start: paid, end: dd(90), from: paid, used0: { regular: 0, service: 0 }, coach: owner, gen: 1, by: 'admin', createdAt: now } });
    if (i % 4 === 0) passes.push({ op: 'put', id: 'PP' + id + 'b', data: { clientId: id, type: 'new', regular: 10, service: 0, cost: 700000, payments: [{ method: '계좌이체', amount: 700000 }], method: '계좌이체', paid: dd(-2), startMode: 'after', days: 60, start: '', end: '', from: '', used0: { regular: 0, service: 0 }, coach: owner, gen: 1, by: 'admin', createdAt: now } });
    const n = i % 6;   // 지난 수업 0~5회 (차감)
    for (var k = 0; k < n; k++) {
      const date = dd(-3 * (k + 1));
      training.push({ op: 'put', id: id + '_' + date, data: { clientId: id, name: name, date: date, ex: '가상 수업 ' + (k + 1) + ': 스쿼트·데드리프트', sets: '3×10', rpe: 6 + (k % 3), mins: 50, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', coach: owner, gen: 1, passId: 'PP' + id + 'a' } });
      if (k === 0) pubs.push({ op: 'put', id: id + '_' + date, data: { clientId: id, at: now, by: owner, reqAt: now, log: [{ at: now, by: owner, act: '발행' }] } });
    }
  }
  applyOps_('clients', clients);
  applyOps_('checkins', checkins);
  applyOps_('passes', passes);
  applyOps_('training', training);
  applyOps_('lessonpub', pubs);
  applyOps_('staff', [
    { op: 'put', id: 'step1', data: { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '민지', color: TEAM_PALETTE_[0], pay: { base: 1000000, mode: 'pct', rules: [{ count: 12, pct: 50 }, { count: 20, pct: 45 }] } } },
    { op: 'put', id: 'staff2', data: { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '준호', color: TEAM_PALETTE_[5], pay: { base: 0, mode: 'fixed', rate: 30000 } } }
  ]);
  bumpCols_(['clients', 'checkins', 'passes', 'training', 'lessonpub', 'staff']);
  // 회원앱 테스트 로그인 3명 (비밀번호는 이 응답에만 보여요)
  const logins = [];
  ['p01', 'p02', 'p03'].forEach(function (cid) {
    const has = rows_('creds').some(function (r) { return r._id === cid; });
    const cr = cred_({ clientId: cid, act: has ? 'reset' : 'issue' }, null);
    logins.push({ clientId: cid, name: '가상 회원 ' + cid.slice(1), memberNo: cr.memberNo, pw: cr.pin });
  });
  return { ok: true, members: clients.length, passes: passes.length, training: training.length, published: pubs.length, logins: logins };
}
