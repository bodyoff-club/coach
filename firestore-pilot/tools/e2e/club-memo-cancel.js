// [12-24 진우님] 회원앱 메모 '보내기 취소': 확인 전 = 버튼(확인 창 한 번) → 메모만 삭제, 확인·답장 뒤 = '코치님이 확인했어요'
//  실행: club-cond.js 와 같아요 (server.js 8090 + out/club 8091). 캡처 = SHOT
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', CLUB = process.env.CLUB || 'http://127.0.0.1:8091', SHOT = process.env.SHOT || '/tmp/e2e';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins.find(l => l.clientId === 'p02') || seed.logins[0], cid = mem.clientId, br = await chromium.launch(), errs = [];
  const page = async (vp, s) => { const pg = await br.newPage({ viewport: vp, deviceScaleFactor: s || 1 }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };
  const c = await page({ width: 390, height: 844 }, 2);
  await c.goto(CLUB + '/index.html'); await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
  const today = await c.evaluate(() => S.today), id = cid + '_' + today, row = '[data-thread="' + today + '"]';
  const shot = async n => { await c.waitForFunction(() => document.getElementById('toast').hidden); await c.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const open = () => c.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); showPage('condition', true); selectConditionTab(true); window.scrollTo(0, 0); });
  const reload = async () => { await c.evaluate(() => load(false)); await open(); };
  const send = async (memo) => {
    await c.evaluate(t => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); showPage('condition', true); selectConditionTab(false); if (!$('conditionResult').hidden) $('conditionEdit').click();
      for (const [n, v] of [['sleep', 7], ['fatigue', 6], ['stress', 3]]) { const i = document.querySelector('input[type=range][name=' + n + ']'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } }, memo);
    await c.click('label:has(input[name=pain][value=no])'); await c.fill('textarea[name=note]', memo);
    await c.click('#conditionSend'); await c.waitForSelector('#conditionResult:not([hidden])', { timeout: 15000 });
    await c.waitForFunction(t => (S.memos || []).some(m => m.date === S.today && m.text === t && m.st), memo); await open();
  };
  const pc = await page({ width: 1400, height: 1000 });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]'); await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const coach = o => pc.evaluate(async o => { const r = await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ as: 'coach', pass: 'adminPW1' }, o)) })).json(); return r; }, o);
  const all = async () => (await coach({ op: 'all' })).data, find = (l, k) => l.find(x => x._id === k);

  await send('오늘 수업 시간을 30분 늦출 수 있을까요?');
  ok(await c.isVisible(row + ' [data-memo-cancel]') && /답장 대기 중/.test(await c.innerText(row)), '확인 전: 답장 대기 중 + 보내기 취소');
  const bb = await c.locator(row + ' [data-memo-cancel]').boundingBox(); ok(bb.height >= 44, '버튼 누르는 높이 44 이상');
  await shot('1-보내기취소-버튼');
  const D0 = await all(); ok(!!find(D0.msgs, id), '강사 쪽에 메모 있음');
  await c.click(row + ' [data-memo-cancel]'); ok(/메모를 취소할까요\?/.test(await c.innerText('#memoCancel')), '확인 창');
  await shot('2-확인창');
  await c.click('#memoCancelNo'); ok(await c.isVisible(row) && !!find((await all()).msgs, id), '그대로 두기: 메모 그대로');
  await c.click(row + ' [data-memo-cancel]'); await c.click('#memoCancelYes'); await c.waitForSelector(row, { state: 'detached' });
  ok(/메모를 취소했어요/.test(await c.innerText('#toast')), '취소 안내'); await shot('3-취소한-뒤');
  const D1 = await all(); ok(!find(D1.msgs, id), '강사 쪽에서도 메모 사라짐');
  ok(JSON.stringify([find(D0.checkins, id), find(D0.selfpain, id)]) === JSON.stringify([find(D1.checkins, id), find(D1.selfpain, id)]) && !!find(D1.checkins, id), '컨디션·통증 그대로');
  ok(await c.evaluate(() => { selectConditionTab(false); return !$('conditionResult').hidden && conditionForm.elements.note.value === ''; }), '컨디션은 제출 완료 그대로, 입력칸 메모 비워짐');
  await pc.reload(); if (await pc.isVisible('#pw')) { await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]'); } await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  ok(await pc.evaluate(i => !D.msgs.some(m => m._id === i && m.text), id), 'PC 화면에서도 없음');
  const m = await page({ width: 420, height: 900 }); await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); ok(await m.evaluate(i => !TEAM.raw.msgs.some(x => x._id === i && x.text), id), '모바일 화면에서도 없음');

  await send('어제 스쿼트 뒤에 허벅지가 많이 당겨요.');
  let g = find((await all()).msgs, id); await c.click(row + ' [data-memo-cancel]');   // 창을 연 사이 코치가 확인
  ok((await coach({ op: 'tmemo', act: 'confirm', id, at: g.at })).ok, '코치 확인'); await c.click('#memoCancelYes');
  await c.waitForFunction(() => /이미 확인/.test($('toast').textContent)); ok(!!find((await all()).msgs, id).text, '그 사이 확인했으면 지우지 않음');
  await reload(); ok(await c.locator(row + ' [data-memo-cancel]').count() === 0 && /코치님이 확인했어요/.test(await c.innerText(row)) && !/대기/.test(await c.innerText(row)), '확인 뒤: 버튼 없이 코치님이 확인했어요');
  await shot('4-코치가-확인한-뒤');
  g = find((await all()).msgs, id); await coach({ op: 'tmemo', act: 'reply', id, at: g.at, was: '', text: '오늘은 하체 강도를 낮춰서 진행할게요.' });
  await reload(); ok(/코치님이 확인했어요/.test(await c.innerText(row)), '답장 뒤에도 문구'); await c.click(row + ' [data-reply-open]'); await shot('5-답장-뒤');
  ok(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '가로 넘침 없음');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | ')); await br.close();
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
