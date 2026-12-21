// [12-21] 수강권 잔여 횟수만큼 반복 일정 자동 생성 — PC·모바일 일정 추가 화면
//  실행: GAS=1 PROJ=demo-sc<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-count.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const SHOT = process.env.SHOT;
const shot = (pg, n, full) => SHOT ? pg.screenshot({ path: SHOT + '/' + n + '.png', fullPage: !!full }) : null;
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(); const errs = [];
  // ── PC (강사 step1 · 가상 회원 08: 지정일 수강권 30회 중 2회 차감 + 소진 후 자동 시작 10회)
  const pc = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'step1PW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('h2:has-text("스케줄")');
  const td = await pc.evaluate(() => todayISO()), add = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
  const start = add(7);
  await pc.click('[data-act=schedNew]');
  const modes = await pc.locator('#sfMode option').allTextContents();
  ok(modes.length === 3 && /잔여 횟수만큼/.test(modes[2]) && /종료일 지정/.test(modes[1]), '등록 방식 3가지: ' + modes.join(' / '));
  await pc.selectOption('#sfMember', 'p08'); await pc.selectOption('#sfMode', 'count'); await pc.waitForTimeout(150);
  await pc.fill('#sfDate', start); await pc.dispatchEvent('#sfDate', 'change'); await pc.fill('#sfTime', '07:00'); await pc.waitForTimeout(150);
  const wd = await pc.evaluate(d => (new Date(d + 'T00:00:00').getDay() + 6) % 7, start);
  await pc.check(`.sfDay[value="${(wd + 3) % 7}"]`); await pc.waitForTimeout(150);
  const ban = await pc.locator('.panel .banner').first().innerText();
  ok(/정규 잔여 38회/.test(ban), '잔여 표시: ' + ban.split('\n')[0]);
  ok(/수강권이 2개/.test(ban) && /시작일 빠른 수강권부터/.test(ban), '다중 수강권 차감 순서 안내');
  const order = await pc.locator('.panel:has(#sfMode) table.grid').first().locator('tbody tr').allInnerTexts();
  ok(order.length === 2 && /PT 30회/.test(order[0]) && /소진 후 자동 시작/.test(order[1]), '차감 순서 표: ' + order.map(x => x.replace(/\s+/g, ' ')).join(' | '));
  ok((await pc.locator('[data-act=schedSave]').innerText()).trim() === '미리 보기', '저장 전 버튼 = 미리 보기');
  await pc.click('[data-act=schedSave]'); await pc.waitForSelector('h3:has-text("미리 보기 · 생성 예정")');
  const h = await pc.locator('h3:has-text("미리 보기")').innerText(), P = await pc.evaluate(() => SF.prev);
  ok(/생성 예정 38회/.test(h) && P.dates.length === 38, '미리 보기 ' + h);
  ok(await pc.inputValue('#sfUntilAuto') === P.until && h.includes(P.until), '종료일 자동 = ' + P.until);
  ok(P.passes[0].take === 28 && P.passes[1].take === 10 && P.passes[1].start === P.dates[28], '수강권별 배정 28 + 10, 자동 시작 ' + P.passes[1].start);
  ok((await pc.locator('[data-act=schedSave]').innerText()).trim() === '38회 저장', '버튼 = 38회 저장');
  await shot(pc, '1-PC-미리보기', true);
  // 휴무 처리 방식 바꾸면 미리 보기 다시
  await pc.click('[data-act=schedPickF][data-v=drop]'); await pc.waitForTimeout(150);
  ok(await pc.locator('h3:has-text("미리 보기 · 생성 예정")').count() === 0, '처리 방식 바꾸면 미리 보기 지움');
  await pc.click('[data-act=schedPickF][data-v=skip]'); await pc.click('[data-act=schedSave]'); await pc.waitForSelector('h3:has-text("미리 보기 · 생성 예정")');
  // 미리 본 뒤 휴무가 생기면 → 저장 때 CHANGED, 새 미리 보기(건너뛰고 이어서 38회, 종료일 늦어짐)
  const P0 = await pc.evaluate(() => SF.prev);
  await pc.evaluate(d => rpc({ op: 'tsched', act: 'offAdd', start: d, end: d, label: '교육' }), P0.dates[1]);
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const msg = await pc.locator('.panel .msg').first().innerText().catch(() => ''), P1 = await pc.evaluate(() => SF && SF.prev);
  ok(/바뀌었어요/.test(msg) && P1 && P1.dates.length === 38 && P1.until > P0.until && P1.conflicts.length === 1, '중간 변경 → 다시 확인: ' + (P1 && P1.until));
  ok(await pc.locator('.chip.warn:has-text("건너뜀")').count() === 1, '건너뛴 날 표시');
  await shot(pc, '2-PC-휴무-건너뜀', true);
  await pc.click('[data-act=schedPickF][data-v=drop]'); await pc.click('[data-act=schedSave]'); await pc.waitForSelector('h3:has-text("미리 보기 · 생성 예정")');
  const P2 = await pc.evaluate(() => SF.prev);
  ok(P2.dates.length === 37 && P2.until === P0.until, '그 회차 빼기 → 37회, 종료일 그대로');
  await pc.click('[data-act=schedPickF][data-v=skip]'); await pc.click('[data-act=schedSave]'); await pc.waitForSelector('h3:has-text("생성 예정 38회")');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(2000);
  const saved = await pc.evaluate(async d => { const o = []; for (let k = 0; k < 3; k++) { const f = new Date(Date.parse(d) + k * 91 * 864e5).toISOString().slice(0, 10), t = new Date(Date.parse(f) + 90 * 864e5).toISOString().slice(0, 10); o.push(...(await rpc({ op: 'tsched', act: 'range', from: f, to: t })).bookings); } return o.filter(b => b.clientId === 'p08' && b.time === '07:00'); }, start);
  ok(saved.length === 38 && new Set(saved.map(b => b.series)).size === 1 && !(await pc.evaluate(() => SF)), '저장 38회 · 한 반복 묶음 (120일 밖 포함, ' + saved.length + ')');
  // 다시 열면 새로 만들 횟수 0
  await pc.click('[data-act=schedNew]'); await pc.selectOption('#sfMember', 'p08'); await pc.selectOption('#sfMode', 'count'); await pc.waitForTimeout(150);
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1200);
  ok(/새로 만들 횟수가 없어요/.test(await pc.locator('.panel:has(#sfMode)').innerText()), '저장 뒤 미리 보기 = 새로 만들 횟수 없음');
  // 서비스·체험·개인일정: 자동 연동 제외 안내
  await pc.click('[data-act=schedType][data-v="서비스"]'); await pc.waitForTimeout(150);
  ok(await pc.inputValue('#sfMode') === 'weekly' && /서비스 일정은 수강권 정규 횟수와 연동하지 않아서/.test(await pc.locator('.panel').first().innerText()), '서비스로 바꾸면 종료일 지정으로 + 안내');
  ok(await pc.locator('#sfMode option[value=count]').evaluate(x => x.disabled) && /(정규만)/.test(await pc.locator('#sfMode option[value=count]').innerText()), '서비스: 자동 생성 선택 막힘');
  for (const t of ['체험', '개인일정']) { await pc.click(`[data-act=schedType][data-v="${t}"]`); await pc.waitForTimeout(100); ok(await pc.locator('#sfMode option[value=count]').evaluate(x => x.disabled), t + ': 자동 생성 선택 막힘'); }
  await shot(pc, '3-PC-서비스-안내');
  await pc.click('[data-act=schedCancel]');

  // ── 모바일 (대표 · 가상 회원 12: 10회 + 소진 후 자동 시작 10회)
  const m = await br.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOT ? 2 : 1 });
  m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
  await m.evaluate(d => { go(4); chosen = d; draw(); }, add(9)); await m.waitForTimeout(300);
  await m.click('button:has-text("＋ 일정 추가")');
  const mi = await m.evaluate(() => names.indexOf('가상 회원 12'));
  await m.selectOption('select[name=member]', String(mi));
  const mo = await m.locator('select[name=mode] option').allTextContents();
  ok(mo.length === 3 && /잔여 횟수만큼/.test(mo[2]), '모바일 등록 방식 3가지');
  await m.selectOption('select[name=mode]', 'count'); await m.fill('input[name=time]', '21:00'); await m.dispatchEvent('input[name=time]', 'change');
  ok(await m.locator('[data-count]').isVisible() && (await m.locator('#sheet button.btn').first().innerText()).trim() === '미리 보기', '모바일: 처리 방식·미리 보기 버튼');
  ok(await m.locator('input[name=until]').evaluate(x => x.readOnly) && /자동/.test(await m.locator('input[name=until]').evaluate(x => x.closest('label').innerText)), '모바일 종료일 (자동)');
  await m.click('#sheet button.btn:has-text("미리 보기")'); await m.waitForSelector('.cprev .cpHead');
  const mh = await m.locator('.cprev').innerText(), MP = await m.evaluate(() => TEAM.cprev);
  ok(/생성 예정 20회/.test(mh) && /수강권 2개/.test(mh) && MP.passes.map(p => p.take).join() === '10,10', '모바일 미리 보기: ' + mh.split('\n')[0]);
  ok(await m.inputValue('input[name=until]') === MP.until, '모바일 종료일 자동 = ' + MP.until);
  await shot(m, '4-모바일-미리보기', true);
  await m.click('#sheet button.btn:has-text("20회 저장")'); await m.waitForTimeout(800);
  const toastT = await m.evaluate(() => document.body.innerText.match(/수업 \d+회를 등록했어요[^\n]*/));
  await m.waitForTimeout(1200);
  const mn = await m.evaluate(() => slots.filter(b => b.time === '21:00' && names[b.i] === '가상 회원 12').length);
  ok(toastT && /수업 20회를 등록했어요/.test(toastT[0]) && mn >= 15 && !(await m.evaluate(() => !!document.querySelector('#sheet[open] [data-count]'))), '모바일 저장: ' + (toastT && toastT[0]) + ' (120일 안 ' + mn + '건)');
  await m.click('button:has-text("＋ 일정 추가")'); await m.click('#sheet .pick label:has-text("체험")'); await m.waitForTimeout(150);
  ok(await m.locator('select[name=mode] option[value=count]').evaluate(x => x.disabled), '모바일 체험: 자동 생성 선택 막힘');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' / '));
  await br.close();
})();
