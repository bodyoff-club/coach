// 강사 계정 권한 교차 검증 (12-21 진우님: 운영 PC 에서 강사로 들어갔는데 회원앱 탭에 전체 회원·정산 탭에 대표 정산이 보임)
//  원인: 같은 창에서 계정을 바꾸면 이전 계정이 받아 둔 화면 기억(회원앱 목록 APPL·정산 PAYX·수강권·스케줄 등)이 남아 있었음 (서버는 원래 담당 회원만 보냄)
//  고침: 로그아웃 = 화면 새로 열기(PC·모바일). 서버 권한 확인은 그대로 + 이 시험으로 요청마다 다시 확인
//  실행: PLATFORM=1 PROJ=demo-perm<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/perm.js
//  계정: 대표 adminPW1 · 강사 A step1PW1 · 강사 B staff2PW1
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
const ACC = { admin: 'adminPW1', A: 'step1PW1', B: 'staff2PW1' };
const SLOT = { admin: 'admin', A: 'step1', B: 'staff2' };
const YM = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
const forbidden = r => r && r.ok === false && /FORBIDDEN|NOT_FOUND|NO_CLIENT/.test(String(r.error));

(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await sleep(500); }
  const T = await api(ACC.admin, { op: 'tall', full: true });
  const all = T.all.data.clients, own = c => (c.owner || 'admin');
  const mine = k => all.filter(c => own(c) === SLOT[k]);
  const app = k => all.filter(c => own(c) === SLOT[k] && !c.heldAsLead);
  const cA = mine('A')[0], cB = mine('B')[0], cAd = mine('admin')[0];
  ok(mine('A').length > 0 && mine('B').length > 0 && mine('admin').length > 0, `시험 데이터: 대표 ${mine('admin').length}·강사 A ${mine('A').length}·강사 B ${mine('B').length}명 (전체 ${all.length})`);

  /* ── 1. 서버 API: 요청마다 비밀번호 → 계정(자리)·권한을 서버가 정하고, 다른 강사 회원은 막아요 ── */
  for (const k of ['A', 'B']) {
    const other = k === 'A' ? cB : cA, me = k === 'A' ? cA : cB, P = ACC[k];
    const t = await api(P, { op: 'tall', full: true });
    const ids = new Set(t.all.data.clients.map(c => c._id));
    ok(t.all.me.slot === SLOT[k] && t.all.me.role === 'staff', `API ${k}: 서버가 정한 계정 = ${t.all.me.slot}/${t.all.me.role} (화면이 보낸 값 아님)`);
    ok(ids.size === mine(k).length && [...ids].every(id => own(all.find(c => c._id === id)) === SLOT[k]), `API ${k}: 회원 ${ids.size}명 = 본인 담당만`);
    ok(['checkins', 'training', 'tasks', 'assessments', 'notes', 'pains'].every(col => (t.all.data[col] || []).every(r => ids.has(r.clientId))), `API ${k}: 컨디션·일지·과제·검사·메모·통증 기록도 담당 회원 것만`);
    ok((t.passes || []).every(p => ids.has(p.clientId)) && Object.keys(t.passPlan || {}).every(id => ids.has(id)), `API ${k}: 수강권 ${(t.passes || []).length}건 = 담당 회원 것만`);
    ok((t.notices || []).length === 0, `API ${k}: 대표 알림 받지 않음`);
    ok((t.staff || []).every(s => s.pay === undefined), `API ${k}: 다른 강사 급여 설정 받지 않음`);
    const L = await api(P, { op: 'tapp', act: 'list' });
    ok(L.ok && L.list.length === app(k).length && L.list.every(x => ids.has(x.clientId)), `API ${k}: 회원앱 목록 ${L.list.length}명 = 본인 담당만`);
    const pay = await api(P, { op: 'tpay', act: 'month', ym: YM });
    ok(pay.ok && pay.coaches.every(a => a.slot === SLOT[k]) && pay.total === undefined, `API ${k}: 정산 = 본인 것만 (${pay.coaches.map(a => a.slot).join(',') || '없음'}), 전체 합계 없음`);
    ok(pay.coaches.every(a => a.logs.every(l => !l.slot || l.slot === SLOT[k])), `API ${k}: 정산 수업 줄 = 본인 지급 대상만`);
    // 조회 막기
    ok(forbidden(await api(P, { op: 'tapp', clientId: other._id })), `API ${k}: 다른 강사 회원 회원앱 상태 조회 → 거절`);
    ok(forbidden(await api(P, { op: 'tmember', clientId: other._id })), `API ${k}: 다른 강사 회원 누적 기록 조회 → 거절`);
    ok(forbidden(await api(P, { op: 'tmember', clientId: cAd._id })), `API ${k}: 대표 회원 누적 기록 조회 → 거절`);
    ok(forbidden(await api(P, { op: 'texam', cid: other._id, id: 'x' })), `API ${k}: 다른 강사 회원 검사 결과 조회 → 거절`);
    ok((await api(P, { op: 'tsales', ym: YM })).error === 'FORBIDDEN', `API ${k}: 매출현황 → 거절`);
    ok((await api(P, { op: 'tread', act: 'list' })).error === 'FORBIDDEN', `API ${k}: 대표 알림 전체 → 거절`);
    ok((await api(P, { op: 'tpay', act: 'setHist', slot: SLOT[k === 'A' ? 'B' : 'A'] })).error === 'FORBIDDEN', `API ${k}: 다른 강사 급여 설정 이력 → 거절`);
    ok((await api(P, { op: 'tnotify' })).error === 'FORBIDDEN', `API ${k}: 정기 알림 설정 → 거절`);
    ok((await api(P, { op: 'tslots' })).error === 'FORBIDDEN', `API ${k}: 강사 설정 → 거절`);
    // 수정 막기
    ok(forbidden(await api(P, { op: 'tapp', act: 'set', clientId: other._id, notify: false })), `API ${k}: 다른 강사 회원 회원앱 알림 끄기 → 거절`);
    ok(forbidden(await api(P, { op: 'cred', act: 'issue', clientId: other._id })), `API ${k}: 다른 강사 회원 회원번호 발급 → 거절`);
    ok(forbidden(await api(P, { op: 'tpass', act: 'add', clientId: other._id, count: 10, price: 100000 })), `API ${k}: 다른 강사 회원 수강권 등록 → 거절`);
    ok(forbidden(await api(P, { op: 'tpass', act: 'hold', clientId: other._id, id: 'x', until: '2099-01-01', reason: 'x' })), `API ${k}: 다른 강사 회원 수강권 홀딩 → 거절`);
    ok(forbidden(await api(P, { op: 'batch', ops: [{ op: 'put', col: 'checkins', id: other._id + '_2026-01-01', data: { clientId: other._id, date: '2026-01-01', sleep: 3 } }] })), `API ${k}: 다른 강사 회원 컨디션 저장 → 거절`);
    ok(forbidden(await api(P, { op: 'batch', ops: [{ op: 'patch', col: 'clients', id: other._id, data: { name: '바꿈' } }] })), `API ${k}: 다른 강사 회원 정보 수정 → 거절`);
    ok(forbidden(await api(P, { op: 'tlesson', act: 'complete', clientId: other._id, rec: { date: '2026-01-01' } })), `API ${k}: 다른 강사 회원 수업일지 → 거절`);
    ok((await api(P, { op: 'push', ids: [other._id] })).error === 'FORBIDDEN', `API ${k}: 다른 강사 회원 앱 푸시 → 거절`);
    // 본인 회원은 그대로
    ok((await api(P, { op: 'tapp', clientId: me._id })).ok, `API ${k}: 본인 회원 회원앱 상태 조회 → 됨`);
    ok((await api(P, { op: 'tmember', clientId: me._id })).ok, `API ${k}: 본인 회원 누적 기록 → 됨`);
  }
  // 스케줄: 다른 강사 일정은 보이고(시간표), 수정은 막혀요
  const dNext = new Date(Date.now() + 9 * 3600e3 + 3 * 864e5).toISOString().slice(0, 10);
  const addB = await api(ACC.B, { op: 'tsched', act: 'add', type: '정규', clientId: cB._id, date: dNext, time: '07:00', len: 50, note: 'B 메모' });
  ok(addB.ok || addB.error === 'CONFLICT', '스케줄: 강사 B 가 본인 회원 예약 등록 → 됨' + (addB.ok ? '' : ' (다시 실행: ' + addB.error + ')'));
  const tA = await api(ACC.A, { op: 'tall', full: true }), bB = (tA.sched.bookings || []).find(b => b.coach === 'staff2' && b.clientId === cB._id);
  ok(!!bB, '스케줄: 강사 A 화면에 강사 B 일정도 보임 (전체 시간표)');
  if (bB) {
    ok(bB.note === undefined, '스케줄: 다른 강사 일정은 시간표에 필요한 것만 (메모 없음)');
    ok(forbidden(await api(ACC.A, { op: 'tsched', act: 'edit', id: bB._id, date: bB.date, time: '06:00', len: 50 })), '스케줄: 강사 A 가 강사 B 일정 수정 → 거절');
    ok(forbidden(await api(ACC.A, { op: 'tsched', act: 'cancel', id: bB._id })), '스케줄: 강사 A 가 강사 B 일정 취소 → 거절');
    ok(forbidden(await api(ACC.A, { op: 'tsched', act: 'del', id: bB._id })), '스케줄: 강사 A 가 강사 B 일정 삭제 → 거절');
    const tAd = await api(ACC.admin, { op: 'tall', full: true });
    ok((tAd.sched.bookings || []).some(b => b._id === bB._id && b.note === 'B 메모'), '스케줄: 대표는 강사 B 일정 전체(메모 포함) 봄');
  }
  ok(forbidden(await api(ACC.A, { op: 'tsched', act: 'add', type: '정규', clientId: cB._id, date: '2099-01-05', time: '10:00', len: 50 })), '스케줄: 강사 A 가 강사 B 회원 예약 등록 → 거절');
  // 대표는 그대로
  const LA = await api(ACC.admin, { op: 'tapp', act: 'list' }), PA = await api(ACC.admin, { op: 'tpay', act: 'month', ym: YM });
  ok(LA.list.length === all.filter(c => !c.heldAsLead).length, `대표: 회원앱 목록 전체 ${LA.list.length}명`);
  ok(new Set(PA.coaches.map(a => a.slot)).size >= 2 && PA.total !== undefined, `대표: 정산 전체 강사(${PA.coaches.map(a => a.slot).join(',')})·합계`);
  ok((await api(ACC.admin, { op: 'tmember', clientId: cB._id })).ok && (await api(ACC.admin, { op: 'tapp', clientId: cA._id })).ok, '대표: 강사 A·B 회원 조회 됨');

  /* ── 2. PC 화면: 같은 창에서 대표 → 강사 A → 강사 B 로 바꿔도 이전 계정 화면이 남지 않아요 ── */
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html');
  const login = async k => { await pc.waitForSelector('#pw'); await pc.fill('#pw', ACC[k]); await pc.click('[data-act=login]'); await pc.waitForSelector('[data-act=nav][data-v=app]', { timeout: 20000 }); await sleep(800); };
  const rows = async v => { await pc.click(`[data-act=nav][data-v=${v}]`); await sleep(2500); return pc.locator('#main table tbody tr').count(); };
  const appRows = async () => { await pc.click('[data-act=nav][data-v=app]'); await pc.waitForSelector('#main table tbody tr', { timeout: 15000 }); await sleep(600); return pc.locator('#main table tbody tr[data-id]').count(); };
  const payText = async () => { await pc.click('[data-act=nav][data-v=pay]'); await pc.evaluate(() => { payOpenOk = true; renderAll(); }); await sleep(2500); return pc.locator('#main').innerText(); };
  const names = n => (n || '').split('\n');
  const aliasOf = s => (T.staff.find(x => x.code === s) || {}).alias || s;
  const seen = {};
  for (const k of ['admin', 'A', 'B', 'admin']) {
    await login(k);
    const me = await pc.evaluate(() => ME && ME.slot);
    ok(me === SLOT[k], `PC ${k}: 로그인 계정 ${me}`);
    const listN = await pc.evaluate(() => D.clients.length);
    ok(listN === mine(k).length || (k === 'admin' && listN === all.length), `PC ${k}: 회원관리 회원 ${listN}명`);
    // 회원 선택 상태: 이전 계정에서 고른 회원이 남지 않아요
    ok(await pc.evaluate(() => selId === null && view === 'list'), `PC ${k}: 처음 화면 = 회원관리, 선택된 회원 없음`);
    const n = await appRows();
    const want = k === 'admin' ? all.filter(c => !c.heldAsLead).length : app(k).length;
    ok(n === want, `PC ${k}: 회원앱 탭 ${n}명 (기대 ${want})`);
    const pt = await payText();
    const others = ['admin', 'step1', 'staff2'].filter(s => s !== SLOT[k]).map(aliasOf);
    if (k === 'admin') ok(/세전 급여 합계/.test(pt), 'PC 대표: 정산 합계·전체 강사 표');
    else ok(!/세전 급여 합계/.test(pt) && !others.some(a => new RegExp('^\\s*' + a + '(\\s|$)', 'm').test(pt)), `PC ${k}: 정산에 다른 강사(${others.join('·')}) 줄·전체 합계 없음`);
    const passIds = await pc.evaluate(() => PX.passes.map(p => p.clientId));
    ok(k === 'admin' || passIds.every(id => mine(k).some(c => c._id === id)), `PC ${k}: 수강권 ${passIds.length}건 = 담당 회원 것만`);
    seen[k] = (seen[k] || 0) + 1;
    // 다음 계정으로 바꾸기 전에 회원 하나 열어 두기 (선택 상태가 남는지 보려고)
    const first = await pc.evaluate(() => D.clients[0] && D.clients[0]._id);
    if (first) { await pc.evaluate(id => openClient(id), first); await sleep(1500); }
    await log();
    await pc.evaluate(() => doLogout(''));
    await pc.waitForLoadState('load'); await sleep(600);
    const after = await log();
    ok(after.length === 0, `PC ${k}: 로그아웃 → 화면 새로 열기, 서버 요청 ${after.length}건 (Firestore 읽기 없음)` + (after.length ? JSON.stringify(after) : ""));
    ok(await pc.evaluate(() => authState === 'login' && D.clients.length === 0 && !APPL && !Object.keys(PAYX.data || {}).length && PX.passes.length === 0), `PC ${k}: 로그아웃 뒤 이전 계정 회원·회원앱·정산·수강권 기억 없음`);
  }
  // 비밀번호가 바뀐 경우(서버 BAD_PASS)도 안내 문구와 함께 새로 열어요
  await login('A');
  await pc.evaluate(() => doLogout('비밀번호가 바뀌었어요. 다시 입력해 주세요.')); await pc.waitForLoadState('load'); await sleep(600);
  ok(/비밀번호가 바뀌었어요/.test(await pc.locator('body').innerText()), 'PC: 강제 로그아웃 안내 문구가 새로 연 화면에 보임');

  /* ── 3. 모바일: 대표 → 강사 A → 강사 B 로 바꿔도 이전 계정 회원 목록이 남지 않아요 ── */
  const mctx = await br.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m: ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html');
  for (const k of ['admin', 'A', 'B']) {
    await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', ACC[k]); await m.click('#loginForm .btn');
    await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
    const ids = await m.evaluate(() => (typeof people !== 'undefined' ? people : []).map(p => p._id).filter(Boolean));
    const want = k === 'admin' ? null : new Set(mine(k).map(c => c._id));
    ok(ids.length > 0 && (want ? ids.every(id => want.has(id)) : true), `모바일 ${k}: 회원 ${ids.length}명${want ? ' = 본인 담당만' : ''}`);
    await log();
    await m.evaluate(() => TEAM.logout()); await m.waitForLoadState('load'); await sleep(600);
    ok((await log()).length === 0, `모바일 ${k}: 로그아웃 → 새로 열기, 서버 요청 0건`);
  }
  ok(errs.length === 0, '화면 오류 없음' + (errs.length ? ': ' + errs.slice(0, 3).join(' / ') : ''));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
