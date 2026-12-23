// [12-21] 일정 등록 간소화·반복 예약 (잔여 횟수 전체/직접 입력) — PC·모바일
//  실행: GAS=1 PROJ=demo-sc<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-count.js  (SHOT=폴더 면 화면 저장)
//  가상 회원: p01(step1, 수강권 1개 20회·1회 차감), p08(step1, 지정일 30회·2회 차감 + 소진 후 자동 시작 10회, 서비스 1회), p10(step1? 수강권 없음), p12(대표, 10회 + 자동 시작 10회)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const SHOT = process.env.SHOT;
const shot = (pg, n, full) => SHOT ? pg.screenshot({ path: SHOT + '/' + n + '.png', fullPage: !!full }) : null;
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(); const errs = [];
  const pc = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => { pc._dlg = (pc._dlg || []).concat(d.message()); d.accept(); });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'step1PW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('h2:has-text("스케줄")');
  const td = await pc.evaluate(() => todayISO()), add = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
  const start = add(7), wd = await pc.evaluate(d => (new Date(d + 'T00:00:00').getDay() + 6) % 7, start);
  const sum = () => pc.locator('#sfSum').innerText();
  const settle = async () => { await wait(450); await pc.waitForFunction(() => SF && !SF.loading, null, { timeout: 8000 }); };
  const usage = cid => pc.evaluate(c => PX.passes.filter(p => p.clientId === c).map(p => p.usage.leftRegular + '/' + p.usage.leftService).join(','), cid);
  const open = async () => { await pc.click('[data-act=schedNew]'); await pc.waitForSelector('#sfSum'); };
  const member = async cid => { await pc.selectOption('#sfMember', cid); await settle(); };
  const setDate = async (d, t) => { await pc.fill('#sfDate', d); await pc.dispatchEvent('#sfDate', 'change'); if (t) { await pc.fill('#sfTime', t); await pc.dispatchEvent('#sfTime', 'change'); } await settle(); };
  const goBtn = () => pc.locator('#sfSum .go');

  // 1) 기본 구성 · 1회 등록 (수강권 1개 회원)
  await open();
  const labels = await pc.locator('.sfx .fl').allInnerTexts();
  ok(labels.slice(0, 4).join('|') === '일정 유형|회원|등록 방식|날짜', '순서: ' + labels.join(' › '));
  ok(await pc.locator('#sfUntilAuto, #sfUntil').count() === 0, '종료일 입력칸 없음');
  ok(await pc.locator('.sfx .btn.primary').count() === 0 && await pc.locator('.sfx .seg button.on').count() >= 2, '초록 버튼 없음 · 선택 버튼 표시');
  await member('p01');
  ok(/정규 잔여 19회 · 서비스 잔여 1회/.test(await pc.locator('.sfx .pl').innerText()), '회원 아래 잔여: ' + await pc.locator('.sfx .pl').innerText());
  await setDate(add(2), '09:00');
  ok(/생성 예정\s*1회/.test(await sum()) && (await goBtn().innerText()).trim() === '1회 일정 등록', '1회 요약·버튼');
  const u0 = await usage('p01');
  await goBtn().click(); await wait(1500);
  ok(await pc.evaluate(() => sAll().filter(b => b.clientId === 'p01' && b.time === '09:00').length) === 1 && await usage('p01') === u0, '1회 등록 · 수강권 차감 없음 (' + u0 + ')');

  // 2) 반복 · 잔여 횟수 전체 (수강권 2개 · 이용 예정 · 만료일 초과)
  await open(); await member('p08'); await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await settle();
  ok(await pc.locator('.sfx .days button.on').count() === 1 && await pc.locator(`.sfx .days button[data-v="${wd}"]`).count() === 1, '반복 요일 버튼 · 시작일 요일 기본');
  await setDate(start, '07:00');
  await pc.click(`.sfx .days button[data-v="${(wd + 3) % 7}"]`); await settle();
  ok(await pc.locator('.sfx .days button.on').count() === 2, '요일 2개 선택(버터옐로우)');
  ok(await pc.locator('[data-act=schedPickF][data-k=cntMode][data-v=all].on').count() === 1, '반복 횟수 기본 = 잔여 횟수 전체');
  let S = await sum(), P = await pc.evaluate(() => SF.prev.count);
  ok(/생성 예정\s*38회/.test(S) && P.dates.length === 38, '생성 예정 38회 (정규 28 + 자동 시작 10)');
  ok(S.includes('마지막 수업') && S.includes(P.until.replace(/-/g, '.')) && /매주 (월|화|수|목|금|토|일)·/.test(S) && /오전 7:00 · 50분/.test(S), '요약: 반복 요일·수업 시간·첫/마지막 수업');
  ok(/만료일 이후 수업이 \d+회/.test(S) && /만료 · 마지막 예약/.test(S), '만료일 초과 경고 항상 보임');
  ok(!(await pc.locator('#sfO1').getAttribute('open')) && !(await pc.locator('#sfO2').getAttribute('open')) && !(await pc.locator('#sfAdv').getAttribute('open')), '상세·고급 설정 기본 접힘');
  ok(await pc.locator('#sfSum table').count() === 1, '수강권 표 하나로');
  ok((await goBtn().innerText()).trim() === '38회 일정 등록', '버튼 = 38회 일정 등록');
  await shot(pc, '1-PC-반복-요약', false);
  await pc.click('#sfO1 summary'); await pc.click('#sfO2 summary'); await wait(100);
  const det = await pc.locator('#sfO1').innerText();
  ok(/1\. PT 30회/.test(det) && /소진 후 자동 시작/.test(det) && /이용 예정/.test(det) && /28회/.test(det) && /10회/.test(det), '수강권별 배정 상세');
  ok(await pc.locator('#sfO2 .dl .late').count() > 0, '전체 날짜: 만료일 이후 구분');
  await shot(pc, '2-PC-상세-펼침', true);
  // 휴무·중복 → 건너뛰기 안내
  const P0 = P;
  await pc.evaluate(d => rpc({ op: 'tsched', act: 'offAdd', start: d, end: d, label: '교육' }), P0.dates[1]);
  await pc.evaluate(d => rpc({ op: 'tsched', act: 'add', clientId: 'p01', date: d, time: '07:00', len: 50 }), P0.dates[2]);
  await pc.evaluate(() => { SF.prevKey = ''; }); await pc.dispatchEvent('#sfTime', 'change'); await settle();
  S = await sum(); P = await pc.evaluate(() => SF.prev.count);
  ok(/휴무 1회 · 중복 1회 건너뛰기 적용/.test(S) && P.dates.length === 38 && P.until > P0.until, '휴무·중복 건너뛰기: ' + (S.match(/휴무[^\n]*/) || [''])[0]);
  await pc.click('#sfAdv summary'); await pc.click('[data-act=schedPickF][data-k=fill][data-v=drop]'); await settle();
  P = await pc.evaluate(() => SF.prev.count);
  ok(P.dates.length === 36 && /제외 적용/.test(await sum()), '해당 회차 제외 → 36회');
  await pc.click('[data-act=schedPickF][data-k=fill][data-v=skip]'); await settle();
  // 저장 (만료일 이후 확인 창)
  pc._dlg = [];
  const u8 = await usage('p08');
  await goBtn().click(); await wait(2000);
  ok((pc._dlg || []).some(m => /만료일 이후 수업/.test(m)), '만료일 이후 포함 → 저장 전 확인');
  const saved = await pc.evaluate(async d => { const o = []; for (let k = 0; k < 4; k++) { const f = new Date(Date.parse(d) + k * 91 * 864e5).toISOString().slice(0, 10), t = new Date(Date.parse(f) + 90 * 864e5).toISOString().slice(0, 10); o.push(...(await rpc({ op: 'tsched', act: 'range', from: f, to: t })).bookings); } return o.filter(b => b.clientId === 'p08' && b.time === '07:00'); }, start);
  ok(saved.length === 38 && new Set(saved.map(b => b.series)).size === 1, '38회 한 묶음 저장');
  ok(await usage('p08') === u8, '반복 등록 뒤 수강권 차감 없음 (' + u8 + ')');

  // 3) 기존 예약 반영 · 수정/취소 후 재등록
  await open(); await member('p08'); await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await setDate(add(3), '06:00');
  ok(/새로 만들 횟수가 없어요/.test(await sum()) && await goBtn().isDisabled(), '기존 예약이 잔여를 다 씀 → 0회, 버튼 비활성');
  await pc.click('[data-act=schedCancel]');
  await pc.evaluate(id => rpc({ op: 'tsched', act: 'cancel', id, scope: 'one', code: '회원 개인 사정' }), saved.sort((a, b) => a.date.localeCompare(b.date))[0]._id);
  await pc.evaluate(() => teamFull && teamFull());
  await open(); await member('p08'); await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await setDate(add(3), '06:00');
  ok(/생성 예정\s*1회/.test(await sum()), '하나 취소 → 다시 1회 만들 수 있음');
  // 서비스 = 서비스 잔여
  await pc.click('[data-act=schedType][data-v="서비스"]'); await settle();
  ok(/생성 예정\s*1회/.test(await sum()) && await pc.evaluate(() => SF.prev.count.type === '서비스' && SF.prev.count.left === 1), '서비스 = 서비스 잔여 1회');
  // 직접 입력
  await pc.click('[data-act=schedType][data-v="정규"]'); await settle();
  await pc.click('[data-act=schedPickF][data-k=cntMode][data-v=num]'); await pc.fill('#sfNum', '5'); await pc.dispatchEvent('#sfNum', 'change'); await settle();
  S = await sum();
  ok(/생성 예정\s*5회/.test(S) && /잔여 횟수가 부족해요/.test(S), '직접 입력 5회 · 잔여 부족 경고');
  // 체험·개인일정 = 직접 입력만
  await pc.click('[data-act=schedType][data-v="체험"]'); await settle();
  ok(await pc.locator('[data-act=schedPickF][data-k=cntMode][data-v=all]').isDisabled() && /연동하지 않아 직접 입력/.test(await pc.locator('.sfx').innerText()), '체험: 잔여 횟수 전체 막힘·안내');
  await pc.click('[data-act=schedCancel]');
  // 수강권 없는 회원
  await open(); const noPass = await pc.evaluate(() => D.clients.find(c => ownerCode(c) === ME.slot && !PX.passes.some(p => p.clientId === c._id)));
  if (noPass) { await member(noPass._id); await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await settle();
    // [12-23 진우님] 수강권 없는 회원도 다음 시간 결제하려고 예약 → 반복 횟수는 직접 입력, 안내만 (막지 않음)
    ok(/사용 가능한 수강권 없음/.test(await pc.locator('.sfx .pl').innerText()) && await pc.locator('[data-act=schedPickF][data-k=cntMode][data-v=all]').isDisabled() && /잔여가 없어 횟수를 직접 입력/.test(await pc.locator('.sfx').innerText()), '수강권 0 → 잔여 전체 막힘·직접 입력 안내');
    await pc.fill('#sfNum', '2'); await pc.dispatchEvent('#sfNum', 'change'); await settle();
    ok(/생성 예정\s*2회/.test(await sum()) && /사용 가능한 수강권이 없어요/.test(await sum()) && !(await goBtn().isDisabled()), '수강권 0 → 직접 2회 · 안내 · 등록 버튼 켜짐'); }
  else ok(true, '(수강권 없는 담당 회원 없음 — 건너뜀)');
  await pc.click('[data-act=schedCancel]');
  // 좁은 화면 → 위아래
  await pc.setViewportSize({ width: 820, height: 1000 }); await open(); await member('p01');
  const bx = await pc.locator('.sfx > div').first().boundingBox(), sx = await pc.locator('#sfSum').boundingBox();
  ok(sx.y > bx.y + bx.height - 5, '좁은 화면: 요약이 아래로');
  await pc.click('[data-act=schedCancel]'); await pc.setViewportSize({ width: 1440, height: 1000 });

  // 4) 모바일 (대표 · p12) — 같은 계산·하단 고정 버튼·PC 와 동기화
  const m = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1, isMobile: true, hasTouch: true });
  m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(d => { go(4); chosen = d; draw(); }, add(9)); await wait(300);
  await m.click('button.svAdd'); await m.waitForSelector('#nbF');
  const msettle = async () => { await wait(450); await m.waitForFunction(() => TEAM.nb && !TEAM.nb.loading, null, { timeout: 8000 }); };
  const legends = await m.locator('#nbF legend').allInnerTexts();
  ok(legends[0] === '일정 유형' && legends[1] === '등록 방식', '모바일 순서: ' + legends.join(' › '));
  await m.selectOption('#nbF select[name=member]', String(await m.evaluate(() => names.indexOf('가상 회원 12')))); await msettle();
  ok(/정규 잔여 20회 · 서비스 잔여 1회/.test(await m.locator('#nbF [data-pl]').innerText()), '모바일 잔여 한 줄');
  await m.click('#nbF label:has(input[name=rep][value="1"])'); await m.fill('#nbF input[name=time]', '21:00'); await m.dispatchEvent('#nbF input[name=time]', 'change'); await msettle();
  const ms = await m.locator('#nbSum').innerText();
  ok(/생성 예정\s*20회/.test(ms) && (await m.locator('#nbGo').innerText()).trim() === '20회 일정 등록', '모바일 요약 20회 · 버튼');
  ok(!(await m.locator('#nbSum [data-o1]').getAttribute('open')) && !(await m.locator('#nbF [data-adv]').getAttribute('open')), '모바일 상세·고급 접힘');
  const gb = await m.locator('#nbGo').boundingBox();
  ok(gb && gb.y + gb.height <= 844 && gb.y > 600, '모바일 등록 버튼 하단 고정 (y=' + Math.round(gb.y) + ')');
  const pair = await m.evaluate(() => { const a = document.querySelector('#nbF input[name=time]').getBoundingClientRect(), b = document.querySelector('#nbF input[name=len]').getBoundingClientRect(); return Math.abs(a.y - b.y) < 2 && Math.abs(a.height - b.height) < 2; });
  ok(pair, '시작 시간·수업 시간 한 줄·같은 높이');
  const oneRow = await m.evaluate(() => new Set([...document.querySelectorAll('#nbF [data-wd]')].map(b => Math.round(b.getBoundingClientRect().y))).size === 1);
  ok(oneRow, '반복 요일 한 줄');
  await shot(m, '3-모바일-반복-요약');
  await m.evaluate(() => { const s = document.getElementById('sheet'); s.scrollTop = s.scrollHeight; }); await wait(200);
  const lastVisible = await m.evaluate(() => { const s = document.getElementById('sheet').getBoundingClientRect(), f = document.querySelector('.nbFoot').getBoundingClientRect(), l = [...document.querySelectorAll('#nbSum > *')].pop().getBoundingClientRect(); return l.bottom <= f.top + 1 && f.bottom <= s.bottom + 1; });
  ok(lastVisible, '스크롤 끝: 마지막 항목이 버튼에 가리지 않음');
  await shot(m, '4-모바일-스크롤-끝');
  // 두 번 눌러도 한 번만
  await m.evaluate(() => { TEAM.nbSave(); TEAM.nbSave(); }); await wait(2500);
  ok(await m.evaluate(() => !document.querySelector('#sheet[open] #nbF')), '모바일 등록 완료·닫힘');
  // PC 에서 같은 일정 보임 (대표 PC)
  const pc2 = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pc2.on('pageerror', e => errs.push('pc2 ' + e.message));
  await pc2.goto(B + '/pc/index.html'); await pc2.fill('#pw', 'adminPW1'); await pc2.click('[data-act=login]'); await pc2.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const n12 = await pc2.evaluate(async d => { const o = []; for (let k = 0; k < 3; k++) { const f = new Date(Date.parse(d) + k * 91 * 864e5).toISOString().slice(0, 10), t = new Date(Date.parse(f) + 90 * 864e5).toISOString().slice(0, 10); o.push(...(await rpc({ op: 'tsched', act: 'range', from: f, to: t })).bookings); } return o.filter(b => b.clientId === 'p12' && b.time === '21:00').length; }, add(9));
  ok(n12 === 20, '모바일 등록 20회 = PC 에서 20회 (두 번 눌러도 한 번)');
  const u12 = await pc2.evaluate(() => PX.passes.filter(p => p.clientId === 'p12').map(p => p.usage.leftRegular).join(','));
  ok(u12 === '10,10', '모바일 반복 등록 뒤에도 차감 없음 (' + u12 + ')');
  // 모바일 체험 = 직접 입력만
  await m.click('button.svAdd'); await m.click('#nbF label:has(input[name=type][value="체험"])'); await m.click('#nbF label:has(input[name=rep][value="1"])'); await wait(200);
  ok(await m.locator('#nbF input[name=cnt][value=all]').isDisabled() && await m.locator('#nbF input[name=num]').isVisible(), '모바일 체험: 직접 입력만');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  await br.close();
})();
