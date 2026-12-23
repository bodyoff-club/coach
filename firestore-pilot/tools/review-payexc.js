'use strict';
// [검수 전용] 검수 센터(review)에 '정산 예외' 확인용 가상 회원 5명을 만들어요 (12-24)
//   검수 예외회원   PT 20회 200만원 · 정산 예외(사유) + 비율 30% · 지난 수업 3건 · 예약 1건
//   검수 일반회원   PT 20회 200만원 · 표시 없음 · 지난 수업 2건 · 예약 1건
//   검수 이어쓰기   앞 수강권 1회 남음(일반) + 다음 수강권(정산 예외) · 예약 2건 → 두 번째 예약부터 칩
//   검수 미결제예외 미결제 + 정산 예외 → 칩 두 개 비교
//   검수 등록연습   수강권 없음 → 직접 등록해 보는 회원
//   다시 실행하면 이 5명의 기록만 지우고 처음 상태로 돌아가요. 다른 회원·다른 센터·강사 비밀번호는 건드리지 않아요. 급여 설정은 비어 있을 때만 넣어요.
//   에뮬레이터: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node tools/review-payexc.js <프로젝트ID> [look|make] [강사코드]
//   실제(검수 센터만): node tools/review-payexc.js bodyoff-team look --real   (읽기만) → … make <강사코드> --real
const path = require('path');
const F = path.join(__dirname, '..', 'functions');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { Platform } = require(path.join(F, 'gasrt', 'platform'));
const argv = process.argv.slice(2), REAL = argv.includes('--real'), [project, mode, slotArg] = argv.filter(a => !a.startsWith('--'));
if (!project || !['look', 'make'].includes(mode) || project === 'bodyoff-club' || (project === 'bodyoff-team' && !REAL && !process.env.FIRESTORE_EMULATOR_HOST)) { console.error('사용: node tools/review-payexc.js <프로젝트ID> look|make [강사코드] (bodyoff-team 은 --real, 검수 센터 review 만 바꿔요)'); process.exit(1); }
const CENTER = 'review', MEMO = '가족 할인 · 강사와 30%로 협의';
const db = getFirestore(initializeApp({ projectId: project }));
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), YM = T.slice(0, 7);
const D = n => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const M = { exc: ['rv_exc1', '검수 예외회원'], gen: ['rv_exc2', '검수 일반회원'], next: ['rv_exc3', '검수 이어쓰기'], wait: ['rv_exc4', '검수 미결제예외'], blank: ['rv_exc5', '검수 등록연습'] };
const IDS = Object.values(M).map(x => x[0]);
(async () => {
  if (!(await db.collection('centers').doc(CENTER).get()).exists) throw new Error('검수 센터(review)가 없어요');
  const P = new Platform(db, { gasDir: path.join(F, 'gas') }); await P.config();
  const c = await P.center(CENTER); if (!c || !c.eng) throw new Error('검수 센터 엔진을 열지 못했어요');
  const run = async (fn, args) => (await c.eng.handle(null, 'RUN', { fn, args })).result;
  const as = async (slot, o) => { const r = (await c.eng.handle(JSON.stringify(Object.assign({ as: 'coach', pass: c.eng.internal[slot] }, o)))).result, x = typeof r === 'string' ? JSON.parse(r) : r; if (!x || !x.ok) throw new Error(o.op + ':' + (o.act || '') + ' ' + (x && x.error)); return x; };
  const month = slot => as(slot, { op: 'tpay', act: 'month', ym: YM });
  const slots = Object.keys(c.eng.internal).filter(s => s !== 'admin' && c.eng.internal[s]);
  const all = await as('admin', { op: 'tall', full: true }), staff = all.staff || [], nameOf = s => { const x = staff.find(y => (y.code || y.slot || y._id) === s) || {}; return x.alias || x.name || s; };
  const m0 = await month('admin');
  console.log('오늘 ' + T + ' · 정산 시작 월 ' + m0.from);
  slots.forEach(s => { const a = m0.coaches.find(x => x.slot === s); console.log([s, nameOf(s), YM + ' 수업 ' + (a ? a.logs.length : 0) + '건', '세전 ' + (a ? a.pay.total : 0) + '원', a ? '상태 ' + a.pay.state : '', '급여 설정 ' + (a && a.setting && a.setting.pay ? JSON.stringify(a.setting.pay) : '정산 줄 없음/미설정')].join(' | ')); });
  if (mode === 'look') process.exit(0);
  const S = slotArg; if (!slots.includes(S)) throw new Error('강사코드를 적어 주세요: ' + slots.join(', '));
  if (D(-3).slice(0, 7) !== YM) throw new Error('달이 바뀐 직후라 지난 수업 3건을 이번 달에 둘 수 없어요. 4일 이후에 실행해 주세요');
  const cur = m0.coaches.find(x => x.slot === S); if (m0.closed || (cur && cur.pay.state !== 'draft')) throw new Error('이 강사의 이번 달이 이미 확정·마감됐어요. 다른 강사를 골라 주세요');
  // 처음 상태로: 이 5명의 기록만
  for (const col of ['passes', 'training', 'bookings', 'lessonpub', 'lessonacks', 'lessondrafts', 'notices']) {
    const rows = (await run('rows_', [col])).filter(r => IDS.includes(String(r.clientId || '')));
    if (rows.length) await run('applyOps_', [col, rows.map(r => ({ op: 'del', id: r._id }))]);
  }
  await run('applyOps_', ['clients', Object.values(M).map(([id, name]) => ({ op: 'put', id, data: { name, owner: S, type: '웰니스러버', createdAt: T, memo: '정산 예외 검수용 가상 회원' } }))]);
  await run('bumpCols_', [['clients', 'passes', 'training', 'bookings', 'lessonpub', 'lessonacks', 'lessondrafts', 'notices']]);
  let base = (await month('admin')).coaches.find(x => x.slot === S);
  if (!(base && base.setting && base.setting.pay && base.setting.pay.mode)) { await as('admin', { op: 'tpay', act: 'setting', slot: S, from: YM, why: '정산 예외 검수 준비', pay: { base: 0, mode: 'pct', pct: 50, rules: [], svcRate: 10000, trialRate: 20000 } }); console.log('급여 설정이 비어 있어 정규 50%로 넣었어요'); base = (await month('admin')).coaches.find(x => x.slot === S); }
  const before = base ? { total: base.pay.total, n: base.logs.length } : { total: 0, n: 0 };
  let k = 0; const rq = () => 'rvexc' + Date.now().toString(36) + (k++);
  const pass = (who, m, data) => as(who, { op: 'tpass', act: 'add', clientId: m[0], reqId: rq(), data: Object.assign({ type: 'new', regular: 20, service: 0, cost: 2000000, payments: [{ method: '카드', amount: 2000000 }], paid: D(-10), startMode: 'date', start: D(-10), end: D(80), days: 91 }, data) });
  await pass('admin', M.exc, { payFlag: { on: true, memo: MEMO }, payOv: { kind: 'pct', value: 30 } });
  await pass('admin', M.gen, {});
  await pass('admin', M.next, { type: 'migrate', regular: 10, cost: 1000000, payments: [{ method: '카드', amount: 1000000 }], from: T, leftRegular: 1, leftService: 0 });
  await pass(S, M.next, { regular: 10, cost: 1000000, payments: [{ method: '카드', amount: 1000000 }], paid: T, startMode: 'after', days: 90, payFlag: { on: true, memo: '강사가 적은 사유: 재등록 할인' } });
  await pass('admin', M.wait, { payments: [], paid: '', payState: 'wait', reg: T, payFlag: { on: true, memo: '미결제 + 예외 비교용' } });
  const lesson = (m, d) => as(S, { op: 'tlesson', act: 'complete', clientId: m[0], id: '', draftId: '', reqId: rq(), rec: { clientId: m[0], date: d, ex: '검수용 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정' } });
  for (const n of [-3, -2, -1]) await lesson(M.exc, D(n));
  for (const n of [-2, -1]) await lesson(M.gen, D(n));
  const books = [];
  for (const [m, n, h0] of [[M.exc, 1, 9], [M.gen, 1, 10], [M.next, 1, 11], [M.next, 2, 11]]) {   // 이미 있는 일정과 겹치면 다음 시간으로
    let done = false, err = ''; for (let i = 0; i < 12 && !done; i++) { const time = String(8 + (h0 - 8 + i) % 13).padStart(2, '0') + ':00'; try { await as(S, { op: 'tsched', act: 'add', type: '정규', clientId: m[0], date: D(n), time, len: 50, mode: 'single' }); books.push(m[1] + ' ' + D(n) + ' ' + time); done = true; } catch (e) { err = e.message; } }
    if (!done) throw new Error('예약을 넣지 못했어요: ' + m[1] + ' ' + err);
  }
  // 점검: 대표 = 나눠 보기, 강사 = 표시만
  const a = (await month('admin')).coaches.find(x => x.slot === S), sv = await month(S), s = sv.coaches[0], sp = (await as(S, { op: 'tall', full: true })).passes;
  const mine = a.logs.filter(l => IDS.includes(l.clientId)), sum = f => mine.filter(f).reduce((n, l) => n + (l.amount || 0), 0), hidden = JSON.stringify([sp.filter(p => IDS.includes(p.clientId)), s.logs.filter(l => IDS.includes(l.clientId))]);
  const ok = { '일반+예외=수업 합계': a.pay.split.gen.amount + a.pay.split.exc.amount === a.pay.lessons, '강사 총액=대표 총액': s.pay.total === a.pay.total, '늘어난 총액=수업 5건 합': a.pay.total - before.total === sum(() => true), '강사 응답에 사유·비율 없음': !/협의|재등록 할인|비교용|payOv|수강권 예외/.test(hidden), '강사는 본인 정산만': sv.coaches.length === 1 };
  console.log('\n강사 ' + S + ' (' + nameOf(S) + ')'); console.log('예약: ' + books.join(' / '));
  mine.forEach(l => console.log([l.date, l.name, l.exc ? '정산 예외' : '일반', l.rule, l.amount + '원', l.issue || ''].join(' | ')));
  console.log('검수 회원 몫: 일반 ' + sum(l => !l.exc) + '원 + 정산 예외 ' + sum(l => l.exc) + '원');
  console.log('강사 전체: 일반 ' + a.pay.split.gen.n + '회 ' + a.pay.split.gen.amount + '원 / 정산 예외 ' + a.pay.split.exc.n + '회 ' + a.pay.split.exc.amount + '원 / 기본급 ' + a.pay.base + '원 / 세전 합계 ' + a.pay.total + '원 (만들기 전 ' + before.total + '원, ' + before.n + '건)');
  Object.keys(ok).forEach(x => console.log((ok[x] ? '확인 ' : '✗ 실패 ') + x)); process.exit(Object.values(ok).every(Boolean) ? 0 : 1);
})().catch(e => { console.error('실패: ' + e.message); process.exit(1); });
