'use strict';
// 규모별 가상 데이터 (회원 1명당 1년치 기록, years 를 주면 그 햇수만큼). 실제 회원 정보는 없어요.
//   회원 1명 1년: 수업 104(주 2회)·발행 104·확인 ~90·컨디션 156·과제 기록 100·메시지 24·메모 12·통증 12·과제 8·검사 4·발행 4·리포트 2·처방 2·결과 1·회원앱 상태 1 ≈ 620건
//   수강권 24회권을 순서대로 4~5개 (마지막 것만 사용 중)
const OWNERS = ['step1', 'staff2', 'step3', 'admin'];
const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const pad = (n, w) => String(n).padStart(w, '0');

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// 반환: { global: { col: [[id, obj]] }, members: Map(cid → { col: [[id, obj]] }) }
function generate(N, today, years) {
  const Y = Math.max(1, Number(years) || 1), span = 365 * Y - 1;
  const global = { clients: [], passes: [], staff: [] }, members = new Map();
  const now = today + 'T09:00:00.000Z';
  for (let i = 1; i <= N; i++) {
    const r = rng(i * 7919), cid = 'b' + pad(i, 4), owner = OWNERS[i % OWNERS.length], name = '가상 회원 ' + pad(i, 4);
    const M = {}; const put = (col, id, o) => (M[col] = M[col] || []).push([id, o]);
    global.clients.push([cid, { name, type: i % 5 ? '웰니스러버' : '선수', sex: i % 2 ? '여' : '남', age: 25 + (i % 30), note: '규모 시험용 가상 회원', createdAt: addDays(today, -span - 36), owner }]);
    // 수업 날짜: 1년 전부터 주 2회
    const days = []; for (let d = -span; d <= -1; d++) { const wd = (d + span + i) % 7; if (wd === 1 || wd === 4) days.push(addDays(today, d)); }
    // 수강권: 24회씩
    let pk = 0, left = 0, pid = '';
    days.forEach((date, k) => {
      if (left === 0) {
        pk++; left = 24; pid = 'BP' + cid + '_' + pk;
        const last = Math.ceil(days.length / 24) === pk;
        global.passes.push([pid, { clientId: cid, type: 'new', regular: 24, service: 0, cost: 24 * 66000, payments: [{ method: '카드', amount: 24 * 66000 }], method: '카드', paid: date, start: date, end: last ? addDays(date, 150) : addDays(date, 85), from: date, used0: { regular: 0, service: 0 }, coach: owner, gen: 1, by: 'admin', createdAt: date + 'T09:00:00.000Z' }]);
      }
      left--;
      const id = cid + '_' + date;
      put('training', id, { clientId: cid, name, date, ex: '스쿼트 3×10, 데드리프트 3×8, 런지 3×12, 플랭크 3×40초', sets: '3×10', rpe: 6 + (k % 3), mins: 50, coachMemo: '하체 위주, 무릎 정렬 확인', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', coach: owner, gen: 1, passId: pid, lessonId: 'L' + id });
      put('lessonpub', id, { clientId: cid, at: date + 'T11:00:00.000Z', by: owner, reqAt: date + 'T11:00:00.000Z', log: [{ at: date + 'T11:00:00.000Z', by: owner, act: '발행' }] });
      if (r() < 0.87) put('lessonacks', id, { clientId: cid, date, at: date + 'T20:00:00.000Z', confirm: '확인 완료' });
    });
    for (let d = -span; d <= 0; d++) { const date = addDays(today, d);
      if (r() < 0.43) put('checkins', cid + '_' + date, { clientId: cid, date, sleep: 3 + Math.floor(r() * 6), fatigue: 2 + Math.floor(r() * 5), stress: 4, sleepH: 7, diet: 'o', by: 'client' });
      if (r() < 0.27) put('tlogs', cid + '_' + date + '_t', { clientId: cid, date, taskId: 'T' + cid + '_1', done: true });
      if (r() < 0.066) put('msgs', cid + '_' + date + '_m', { clientId: cid, date, from: 'client', text: '오늘 운동 후 허벅지가 조금 뻐근해요', at: date + 'T21:00:00.000Z' });
      if (r() < 0.033) put('notes', cid + '_' + date + '_n', { clientId: cid, date, text: '자세 교정 진행 중', by: owner, scope: 'internal' });
      if (r() < 0.016) put('pains', cid + '_' + date + '_p', { clientId: cid, date, part: '무릎', level: 3 });
      if (r() < 0.016) put('selfpain', cid + '_' + date + '_s', { clientId: cid, date, part: '허리', level: 2 });
    }
    for (let k = 1; k <= 8 * Y; k++) put('tasks', 'T' + cid + '_' + k, { clientId: cid, title: '홈 과제 ' + k, items: [{ name: '브릿지', sets: '3×15' }], createdAt: addDays(today, -45 * k) });
    for (let k = 1; k <= 4 * Y; k++) { const date = addDays(today, -90 * k + 10);
      put('assessments', 'A' + cid + '_' + date, { clientId: cid, date, items: { squat: 2, lunge: 2, pushup: 15, plank: 60 } });
      put('apub', 'A' + cid + '_' + date, { clientId: cid, at: date + 'T12:00:00.000Z' }); }
    for (let k = 1; k <= 2 * Y; k++) { put('reports', 'R' + cid + '_' + k, { clientId: cid, date: addDays(today, -180 * k), title: '분기 리포트' }); put('rx', 'X' + cid + '_' + k, { clientId: cid, title: '처방 ' + k, items: [] }); }
    put('results', cid, { clientId: cid, at: now, scores: { mobility: 70, strength: 65 } });
    put('memberstate', cid, { clientId: cid, seen: now });
    members.set(cid, M);
  }
  global.staff.push(['step1', { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '민지', color: '#F5C400', pay: { base: 1000000, mode: 'pct', rules: [{ count: 12, pct: 50 }] } }]);
  global.staff.push(['staff2', { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '준호', color: '#3B82F6', pay: { base: 0, mode: 'fixed', rate: 30000 } }]);
  global.staff.push(['step3', { gen: 1, tenures: [{ gen: 1, from: '2026-01-01' }], alias: '서연', color: '#10B981', pay: { base: 0, mode: 'fixed', rate: 30000 } }]);
  return { global, members };
}

// 개선 전(한 탭 = 한 컬렉션, 전체 로드) 모양으로 쓰기
async function writeOld(db, data) {
  const bw = db.bulkWriter({ throttling: false }); let n = 0; const u = new Date().toISOString();
  const docId = id => id;   // 시험 데이터 ID 는 안전한 글자만 써요
  const w = (col, id, o) => { bw.set(db.collection('t_' + col).doc(docId(id)), { id, j: JSON.stringify(o), u }); n++; };
  Object.entries(data.global).forEach(([col, rows]) => rows.forEach(([id, o]) => w(col, id, o)));
  data.members.forEach(M => Object.entries(M).forEach(([col, rows]) => rows.forEach(([id, o]) => w(col, id, o))));
  bw.set(db.doc('meta/props'), { p: {} });
  await bw.close(); return n;
}

// 개선 후(센터 → 회원 → 기록 + 회원 묶음 1문서) 모양으로 쓰기
async function writeNew(db, data, center, eng, today) {
  const { dateOf } = require('../gasrt/engine2');
  const root = db.collection('centers').doc(center), bw = db.bulkWriter({ throttling: false }); let n = 0; const u = new Date().toISOString();
  // 개선 후: 수강권은 회원별 기록 (회원 묶음에 같이 들어가요)
  Object.entries(data.global).forEach(([col, rows]) => { if (col !== 'passes') rows.forEach(([id, o]) => { bw.set(root.collection('g_' + col).doc(id), { c: center, id, j: JSON.stringify(o), u }); n++; }); });
  const mv = {};
  data.global.passes.forEach(([id, o]) => { const M = data.members.get(o.clientId); (M.passes = M.passes || []).push([id, o]); });
  data.members.forEach((M, cid) => {
    const rows = new Map();
    Object.entries(M).forEach(([col, list]) => list.forEach(([id, o]) => {
      const j = JSON.stringify(o), d = dateOf(col, id, o);
      bw.set(root.collection('members').doc(cid).collection('recs').doc(col + '~' + id), { c: center, col, id, j, d, u }); n++;
      if (!rows.has(col)) rows.set(col, new Map()); rows.get(col).set(id, { j, d });
    }));
    const b = eng.bundleOf(cid, today, rows);
    bw.set(root.collection('members').doc(cid), { c: center, j: b.j, lf: b.lf, v: '0', u }); n++;
  });
  bw.set(root.collection('meta').doc('props'), { p: {}, mv }); n++;
  await bw.close(); return n;
}

module.exports = { generate, writeOld, writeNew, OWNERS };
