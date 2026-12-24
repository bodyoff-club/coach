'use strict';
// [12-24] 수강권 연결 점검 (읽기만, 저장 없음): 백업 파일(전체 + 변경분)만 읽어서
//   차감 수업인데 연결된 수강권이 없거나(passId 없음), 연결이 어긋난 수업(없는 수강권·다른 회원 수강권·정산 기준 없음)을 찾고 까닭을 보여 줘요.
//   Firestore·운영 서버에는 접속하지 않아요.
//   사용: node tools/migrate/passlink-audit.js --state ~/bodyoff-backup/state/chain-bodyoff.json [--name 최미선]
//     또는 --full <전체.xlsx> [--incr <변경분.xlsx…>]      (--today YYYY-MM-DD 로 기준일 바꾸기)
const fs = require('fs'), path = require('path'), vm = require('vm');
const chain = require('./chain');
const a = process.argv.slice(2), get = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };

function loadPlan() {   // 서버와 같은 차감 계산(TeamApp.gs)을 그대로 써요
  const ctx = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', '..', 'functions', 'gas', 'TeamApp.gs'), 'utf8') + '\n;this.X={plan:passPlan_,debit:lessonDebit_,mode:passMode_};', ctx);
  return ctx.X;
}
function reasons(p, u, r) {   // 이 수강권이 이 수업을 받지 못한 까닭 (전부)
  const d = r.date, svc = r.kind === '서비스', out = [];
  if (p.startMode === 'after') {
    if (!u.aStart) { if (d < String(p.reg || p.paid || '')) out.push('등록일 ' + (p.reg || p.paid) + ' 전 수업'); else out.push('소진 후 자동 시작 · 앞 수강권 대기 중'); }
    else if (d < u.aStart) out.push('시작일 ' + u.aStart + ' 전 수업');
  } else {
    if (d < p.start) out.push('시작일 ' + p.start + ' 전 수업');
    else if (p.from && d < p.from) out.push((p.type === 'migrate' ? '이관 기준일 ' : '차감 시작일 ') + p.from + ' 전 수업');
  }
  if (u.aEnd && d > u.aEnd) out.push('만료일 ' + u.aEnd + ' 뒤 수업');
  if (p.stop && d > p.stop.date) out.push('중단일 ' + p.stop.date + ' 뒤 수업');
  if (p.hold && p.hold[0] <= d && d <= p.hold[1]) out.push('홀딩 ' + p.hold.join('~'));
  if ((svc ? u.leftService : u.leftRegular) <= 0) out.push((svc ? '서비스' : '유료') + ' 잔여 없음');
  return out.length ? out : ['조건은 맞음 (저장 때 배정이 빠짐)'];
}
(async () => {
  let st;
  if (get('state')) { const s = JSON.parse(fs.readFileSync(get('state'), 'utf8')); console.log('백업 기준 시각', s.last); st = await chain.mergeFiles(s.full, s.incrs || []); }
  else { const i = a.indexOf('--incr'), inc = []; if (i >= 0) for (let k = i + 1; k < a.length && !a[k].startsWith('--'); k++) inc.push(a[k]); st = await chain.mergeFiles(get('full'), inc.sort()); }
  const rows = col => [...(st[col] || new Map())].map(([id, x]) => Object.assign(JSON.parse(x.j), { _id: id }));
  const X = loadPlan(), today = get('today') || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), only = get('name');
  const C = rows('clients'), P = rows('passes'), T = rows('training'), B = rows('bookings'), PR = rows('payroll'), byP = {}; P.forEach(p => { byP[p._id] = p; });
  const sum = {};
  C.forEach(c => {
    const ps = P.filter(p => p.clientId === c._id), tr = T.filter(r => r.clientId === c._id), pl = X.plan(ps, tr, today), hit = [];
    tr.filter(r => r.kind).sort((x, y) => x.date < y.date ? -1 : 1).forEach(r => {
      const p = r.passId && byP[r.passId]; let k = '';
      if (r.unlinked) k = '삭제된 수강권(미연결 표시)';
      else if (!X.debit(r)) { if (!r.passId && r.kind === '정규 PT' && r.salary !== '제외' && (!r.status || r.status === '진행' || r.salary === '인정')) k = '미차감 정규 · 급여 기준 없음'; }
      else if (!r.passId && !ps.length) k = '수강권 등록 없음';
      else if (!r.passId) k = pl.assign[r._id] ? '배정 가능한데 저장 안 됨' : '참조 없음(배정 조건 밖)';
      else if (!p) k = '없는 수강권을 가리킴';
      else if (p.clientId !== c._id) k = '다른 회원 수강권을 가리킴';
      else if (!r.basis) k = '연결은 있는데 정산 기준 없음';
      if (!k) return;
      sum[k] = (sum[k] || 0) + 1; hit.push([r, k]);
    });
    const show = only ? c.name === only : hit.some(h => h[1] !== '수강권 등록 없음' && h[0].date >= '2026-12-01');
    if (!show) return;
    console.log('\n■', c.name, c._id, '담당', c.owner);
    ps.forEach(p => { const u = pl.by[p._id]; console.log('  수강권', p._id, JSON.stringify({ type: p.type, regular: p.regular, service: p.service, used0: p.used0, mode: X.mode(p), start: p.start, from: p.from, end: p.end, paid: p.paid, reg: p.reg, stop: p.stop, hold: p.hold, coach: p.coach, createdAt: p.createdAt, state: u.state, left: u.left, usedLessons: u.ids.length, log: (p.log || []).map(l => ({ at: l.at, act: l.act, used0: l.used0, period: l.act === 'period' ? [l.start, l.end] : undefined })) })); });
    (only ? tr.filter(r => r.date >= '2026-12-01').map(r => [r, (hit.find(h => h[0] === r) || [])[1] || '정상']) : hit).forEach(([r, k]) => {
      console.log('  수업', r.date, r.kind || '-', r.status || '', r.use || '', '|', k, '|', JSON.stringify({ id: r._id, passId: r.passId || null, basis: !!r.basis, coach: r.coach, doneAt: r.doneAt, updatedAt: r.updatedAt, bk: r.bk }));
      if (!r.passId && !r.unlinked && X.debit(r)) ps.forEach(p => console.log('      ', p._id, '→', reasons(p, pl.by[p._id], r).join(', ')));
    });
    if (only) B.filter(b => b.clientId === c._id && b.date >= '2026-12-01').forEach(b => console.log('  예약', b.date, b.time, b.type, b.coach, b.status || ''));
  });
  console.log('\n전체 요약', JSON.stringify(sum));
  console.log('급여 상태', JSON.stringify(PR.filter(x => x.kind === 'rec' || x.kind === 'close').map(x => [x._id, x.state || '', !!x.closed])));
})().catch(e => { console.error('멈췄어요:', e.message || e); process.exit(1); });
