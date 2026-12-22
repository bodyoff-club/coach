// [12-22 진우님] 회원관리 처음 화면 = 진행 중 (PC·모바일 같은 규칙): 진행 중 = 이용 중·홀딩·예정 수강권, 종료·미등록은 '전체'에서, 이름 검색은 처음 값일 때 전체 회원에서, 지우면 다시 진행 중
// PROJ=demo-ld<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/list-default.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = process.env.BASE || 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const same = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
(async () => {
  const br = await chromium.launch(), errs = [];
  /* ── PC ── */
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }); pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl', { timeout: 20000 }); await pg.waitForTimeout(1500);
  T('PC 처음 구분 = 진행중', await pg.inputValue('#listType') === '진행중');
  // 화면 메모리만: 종료·예정·미등록 회원 만들기
  const x = await pg.evaluate(() => {
    const v = visClients().filter(c => liveOf(c._id).length), [e, u, n] = v, td = todayISO();
    const set = (c, st) => PX.passes.filter(p => p.clientId === c._id).forEach(p => { p.usage = Object.assign({}, p.usage, { state: st }); });
    set(e, '만료'); set(u, '예정'); PX.passes = PX.passes.filter(p => p.clientId !== n._id);
    e.name = '종료회원'; u.name = '예정회원'; n.name = '미등록회원';
    D.checkins = D.checkins.filter(k => k.clientId !== n._id); D.checkins.push({ _id: 'ld1', clientId: n._id, date: td, sleep: 3, fatigue: 10, stress: 5 });
    renderAll();
    return { all: visClients().map(c => c.name), live: visClients().filter(c => liveOf(c._id).length || upOf(c._id).length).map(c => c.name) };
  });
  const names = () => pg.$$eval('#listTbl tbody tr.click td.cname b', a => a.map(e => e.textContent)), sel = () => pg.inputValue('#listType');
  let n = await names(); T('PC 처음 목록 = 진행중 회원만', same(n, x.live) && n.length < x.all.length, [n.length, x.all.length]);
  T('PC 예정 회원은 처음부터 보임', n.includes('예정회원')); T('PC 종료·미등록은 처음에 안 보임', !n.some(z => /^(종료|미등록)회원$/.test(z)));
  T('PC 표시 인원 안내', (await pg.textContent('#listCap')).includes(`${x.live.length}명 / ${x.all.length}명`), await pg.textContent('#listCap'));
  T('PC 미등록 회원의 컨디션 주의가 확인할 사항에 보임', !!(await pg.$('.ckrow[data-v=danger]')));
  T('PC 확인할 사항은 진행중이 아닌 회원도 포함', await pg.evaluate(() => { const c = visClients(); return listChecks(c.map(c => ({ c, s: stat(c._id) })), c).filter(k => k.on || k.n).every(k => { const b = document.querySelector(`.ckrow[data-v="${k.k}"] .ckn`); return b && parseInt(b.textContent) === k.n; }); }));
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-PC-처음.png' });
  await pg.click('#listQ');
  for (const w of ['종료회원', '예정회원', '미등록회원']) { await pg.fill('#listQ', w); await pg.waitForTimeout(120); n = await names(); T(`PC 검색 '${w}' → 찾음 · 구분 칸 = 전체`, same(n, [w]) && await sel() === '', n); if (SHOT && w === '종료회원') await pg.screenshot({ path: SHOT + '/2-PC-검색.png' }); }
  T('PC 검색 중 포커스 유지', await pg.evaluate(() => document.activeElement.id) === 'listQ');
  await pg.click('#listQx'); await pg.waitForTimeout(120); T('PC 검색 지우면 다시 진행중', await sel() === '진행중' && same(await names(), x.live));
  await pg.selectOption('#listType', ''); await pg.waitForTimeout(120); T('PC 전체 고르면 모두', same(await names(), x.all));
  await pg.click('#listTbl tr.click >> nth=0'); await pg.waitForTimeout(400); await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(300); T('PC 회원 열고 돌아와도 고른 전체 유지', await sel() === '');
  await pg.selectOption('#listType', '선수'); await pg.fill('#listQ', '종료회원'); await pg.waitForTimeout(120); T('PC 직접 고른 구분은 검색 중에도 그대로', await sel() === '선수');
  await pg.fill('#listQ', ''); await pg.selectOption('#listType', '진행중'); await pg.waitForTimeout(120); await pg.fill('#listQ', '종료회원'); await pg.waitForTimeout(120); T('PC 진행중으로 되돌린 뒤 검색도 전체에서', same(await names(), ['종료회원']));
  await pg.evaluate(() => { TEAMX.off = true; listQ = ''; renderAll(); }); T('PC 수강권 정보를 못 받으면 전체', await sel() === '' && same(await names(), x.all));
  await pg.close();
  /* ── 모바일 ── */
  for (const [pw, who] of [['adminPW1', '대표'], ['step1PW1', '강사']]) {
    const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 2 : 1 }); m.on('pageerror', e => errs.push(e.message));
    await m.goto(B + '/m/index.html'); await m.fill('#teamPw', pw); await m.click('#loginForm button');
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
    const tab = () => m.$eval('#results .passMemberTabs [aria-pressed=true]', e => e.dataset.passTab), mn = () => m.$$eval('.roster .memberNameLine>span:first-child', a => a.map(e => e.textContent));
    await m.click('nav button:has-text("회원")'); await m.waitForTimeout(150);
    // 화면 메모리만: 한 명은 종료(기간 지남), 한 명은 수강권 없음
    const y = await m.evaluate(() => { const l = allIds().filter(i => own(i) === me() && passOn(i) && !retired(i)); const [a, b, s] = l; passes.get(a).forEach(p => { p.end = '2020-01-01'; p.state = '만료'; }); passes.delete(b); passes.get(s).forEach(p => { p.state = '예정'; }); names[a] = '종료회원'; names[b] = '미등록회원'; names[s] = '예정회원'; draw(); const base = allIds().filter(i => own(i) === me()); return { all: base.map(i => names[i]), live: base.filter(i => i !== a && i !== b && lastPass(i) && !retired(i)).map(i => names[i]) }; });
    n = await mn(); T(`모바일 ${who} 처음 = 진행 중`, await tab() === 'active' && same(n, y.live) && n.length < y.all.length, [n.length, y.all.length]);
    T(`모바일 ${who} 예정 회원 포함 · 탭 인원수 = 목록`, n.includes('예정회원') && +(await m.textContent('#results [data-pass-tab=active] small')) === n.length);
    if (SHOT) await m.screenshot({ path: `${SHOT}/3-모바일-${who}-처음.png` });
    for (const w of ['종료회원', '미등록회원']) { await m.fill('#query', w); await m.waitForTimeout(150); T(`모바일 ${who} 검색 '${w}' → 찾음 · 전체 탭`, same(await mn(), [w]) && await tab() === ''); }
    if (SHOT && who === '대표') await m.screenshot({ path: SHOT + '/4-모바일-검색.png' });
    await m.fill('#query', ''); await m.waitForTimeout(150); T(`모바일 ${who} 지우면 다시 진행 중`, await tab() === 'active' && same(await mn(), y.live));
    await m.click('#results [data-pass-tab=""]'); await m.waitForTimeout(100); T(`모바일 ${who} 전체 누르면 모두`, await tab() === '' && same(await mn(), y.all));
    await m.click('#results [data-pass-tab=ended]'); await m.waitForTimeout(100); T(`모바일 ${who} 종료 누르면 종료만`, await tab() === 'ended' && (await mn()).includes('종료회원'));
    await m.click('nav button:has-text("홈")'); await m.click('.homePassTotals [data-pass-tab=""]'); await m.waitForTimeout(150); T(`모바일 ${who} 홈의 '전체' → 전체`, await tab() === '');
    await m.click('nav button:has-text("홈")'); await m.click('nav button:has-text("회원")'); await m.waitForTimeout(100); T(`모바일 ${who} 탭을 다시 열면 진행 중`, await tab() === 'active');
    if (who === '대표') { await m.selectOption('#ownerChoice', '-1'); await m.waitForTimeout(100); T('모바일 담당 코치를 바꿔도 진행 중', await tab() === 'active'); }
    await m.close();
  }
  T('화면 오류 없음', !errs.length, errs);
  await br.close(); console.log(`\n${ok} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
