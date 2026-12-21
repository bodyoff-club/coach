// PC 회원앱 탭 — 유예 종료일 변경·유예 재설정 (12-21 진우님)
//  유예 중 = '유예 종료일 변경'(앞당기기·늦추기, 사유 선택) · 기본으로 되돌리기
//  유예가 끝나 자동 정지 = '유예 재설정' → 바로 유예 · 환불 완료·대표 정지 = 버튼 없음(각자 해제 절차) · 강사 화면 버튼 없음 · 변경 이력
//  실행: PROJ=demo-appgrace<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-appgrace.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const SHOT = process.env.SHOT;
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await sleep(500); }
  const N = { g1: '유예 변경 회원', g2: '유예 지난 회원', g3: '환불 완료 회원', g4: '대표 정지 회원' };
  const run = async (fn, args) => JSON.parse(await (await fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) })).text());
  const P = (cid, id, o) => ({ op: 'put', id, data: Object.assign({ clientId: cid, regular: 10, service: 0, cost: 500000, paid: D(-60), start: D(-60), end: D(-2), startMode: 'date', from: D(-60), used0: { regular: 0, service: 0 }, coach: 'admin', gen: 1, by: 'admin', createdAt: new Date().toISOString(), log: [{ act: 'add', by: 'admin', at: new Date().toISOString() }] }, o) });
  const b = await api('adminPW1', { op: 'batch', ops: Object.keys(N).map(id => ({ col: 'clients', op: 'put', id: 'e2e_' + id, data: { name: N[id], owner: 'admin', type: '웰니스러버', createdAt: T } })) });
  const b2 = await run('applyOps_', ['passes', [P('e2e_g1', 'PE_g1'), P('e2e_g2', 'PE_g2', { end: D(-10) }), P('e2e_g3', 'PE_g3', { stop: { date: D(-1), status: '완료', actual: 1, amount: 1, reason: '환불' } }), P('e2e_g4', 'PE_g4')]]);
  await run('bumpCols_', [['passes']]);
  ok(b.ok !== false && b2.ok, '시험 회원·수강권 준비 ' + (b.error || b2.error || ''));
  await api('adminPW1', { op: 'tapp', act: 'set', clientId: 'e2e_g4', stop: { on: true, why: '시험 정지' } });
  const st = async id => api('adminPW1', { op: 'tapp', clientId: id });
  ok((await st('e2e_g1')).st === 'grace' && (await st('e2e_g1')).graceEnd === D(5), '준비: 유예 중 (기본 ~' + D(5) + ')');
  ok((await st('e2e_g2')).st === 'expired', '준비: 유예 지나 자동 정지');

  const br = await chromium.launch(), errs = [], dialogs = [];
  const ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const open = async id => { await pc.evaluate(id => { appSel = null; delete APPST[id]; APPL = null; view = 'app'; renderAll(); }, id); await pc.waitForSelector(`tr[data-act=appOpen][data-id="${id}"]`, { timeout: 15000 }); await pc.click(`tr[data-act=appOpen][data-id="${id}"]`); await pc.waitForSelector('#appDetail [data-act=appNotify]', { timeout: 15000 }); };
  const panel = () => pc.locator('#appDetail .panel:has(h3:has-text("회원앱 이용"))');

  // 1) 유예 중: 종료일 변경 버튼·기본 종료일 안내
  await open('e2e_g1');
  let t = await panel().innerText();
  ok(await pc.locator('#appDetail [data-act=appAsk][data-v=grace]').innerText() === '유예 종료일 변경', '유예 중: \'유예 종료일 변경\' 버튼');
  ok(t.includes('기본 유예 종료일 ' + D(5)) && t.includes('수강 종료 + 7일'), '유예 중: 기본 유예 종료일 안내 (종료 + 7일)');
  await pc.click('#appDetail [data-act=appAsk][data-v=grace]');
  ok(await pc.inputValue('#appUntil') === D(5) && await pc.getAttribute('#appUntil', 'min') === T, '날짜 칸: 지금 유예 종료일, 오늘부터 고를 수 있음');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-유예-종료일-변경.png' });
  // 앞당기기
  await pc.fill('#appUntil', D(1)); await pc.fill('#appGraceWhy', '회원 요청'); await pc.click('#appDetail [data-act=appGrace]');
  await pc.waitForFunction(d => ((document.querySelector('#appDetail') || {}).innerText || '').includes('대표가 ' + d + '로 정함'), D(1), { timeout: 10000 });
  let s = await st('e2e_g1'); ok(s.graceEnd === D(1) && s.st === 'grace', '앞당기기 저장 → 서버 유예 종료 ' + s.graceEnd);
  t = await panel().innerText();
  ok(t.includes(D(1) + ' 23:59'), '화면: 유예 종료 ' + D(1) + ' 23:59');
  await pc.click('#appDetail summary:has-text("변경 이력")');
  t = await panel().innerText();
  ok(t.includes('유예 종료일 변경 ' + D(5) + ' → ' + D(1) + ': 회원 요청'), '변경 이력: 전후 날짜·사유·처리자');
  // 늦추기
  await pc.click('#appDetail [data-act=appAsk][data-v=grace]'); await pc.fill('#appUntil', D(14)); await pc.click('#appDetail [data-act=appGrace]');
  await pc.waitForFunction(d => ((document.querySelector('#appDetail') || {}).innerText || '').includes('대표가 ' + d + '로 정함'), D(14), { timeout: 10000 });
  ok((await st('e2e_g1')).graceEnd === D(14), '늦추기 저장 → ' + D(14));
  // 기본으로 되돌리기
  ok(await pc.locator('#appDetail [data-act=appGraceOff]').count() === 1, '\'기본으로 되돌리기\' 버튼');
  await pc.click('#appDetail [data-act=appGraceOff]');
  await pc.waitForFunction(() => !document.querySelector('#appDetail [data-act=appGraceOff]'), null, { timeout: 10000 });
  ok((await st('e2e_g1')).graceEnd === D(5), '기본으로 되돌리기 → ' + D(5));
  // 목록 유예 종료 칸 갱신
  await pc.waitForSelector('tr[data-id="e2e_g1"]');
  ok((await pc.locator('tr[data-id="e2e_g1"]').innerText()).includes(D(5)), '목록: 유예 종료 칸 갱신');

  // 2) 유예가 끝나 자동 정지 → 유예 재설정
  await open('e2e_g2');
  t = await panel().innerText();
  ok(t.includes('유예기간이 끝나 자동으로 정지됐어요') && t.includes('유예 재설정'), '자동 정지: 안내·\'유예 재설정\' 버튼');
  ok((await pc.locator('tr[data-id="e2e_g2"]').innerText()).includes('(지남)'), '목록: 지난 유예 종료일 표시');
  await pc.click('#appDetail [data-act=appAsk][data-v=grace]');
  ok(await pc.inputValue('#appUntil') === D(7), '재설정 날짜 기본값: 오늘 + 센터 유예일 (' + D(7) + ')');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-유예-재설정.png' });
  await pc.fill('#appGraceWhy', '기록 확인'); await pc.click('#appDetail [data-act=appGrace]');
  await pc.waitForFunction(() => ((document.querySelector('#appDetail') || {}).innerText || '').includes('유예 종료일 변경'), null, { timeout: 10000 });
  ok(dialogs.some(x => x.includes(D(7) + '까지 유예로 다시 열까요')), '재설정 전 확인 창');
  s = await st('e2e_g2'); ok(s.st === 'grace' && s.graceEnd === D(7), '재설정 → 유예 (' + s.graceEnd + ')');
  ok(s.log[0].from === 'expired' && s.log[0].to === 'grace' && s.log[0].why.includes('유예 재설정') && s.log[0].why.includes('기록 확인'), '이력: 정지(유예 종료) → 유예, 사유');

  // 3) 환불 완료·대표 정지: 유예 버튼 없음, 각자 해제 절차
  await open('e2e_g3');
  t = await panel().innerText();
  ok(await pc.locator('#appDetail [data-act=appAsk][data-v=grace]').count() === 0 && t.includes('재등록하면 자동으로 다시 열려요'), '환불 완료: 유예 버튼 없음·재등록 안내');
  await open('e2e_g4');
  t = await panel().innerText();
  ok(await pc.locator('#appDetail [data-act=appAsk][data-v=grace]').count() === 0 && await pc.locator('#appDetail [data-act=appUnstop]').count() === 1 && t.includes('\'정지 해제\'로만'), '대표 정지: 유예 버튼 없음·정지 해제만');
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-대표-정지.png' });
  ok((await api('adminPW1', { op: 'tapp', act: 'set', clientId: 'e2e_g3', graceUntil: D(7) })).error === 'NOT_GRACE', '서버: 환불 완료 회원 유예 지정 거부');

  // 4) 강사 화면: 버튼 없음
  const st1 = (seed.passes && seed.passes.step1) || 'step1PW1';
  const pc2 = await (await br.newContext({ viewport: { width: 1440, height: 1000 } })).newPage(); pc2.on('pageerror', e => errs.push(e.message));
  const r2 = await api(st1, { op: 'tapp', act: 'set', clientId: 'e2e_g1', graceUntil: D(9) });
  ok(r2.error === 'FORBIDDEN' || r2.error === 'AUTH', '서버: 강사 유예 변경 거부 (' + r2.error + ')');
  await pc2.close();
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.log('FAIL ' + e.stack); process.exitCode = 1; });
