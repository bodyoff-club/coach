// [12-22] 모바일 회원 추가 → 수강권 등록 잇기: '추가 후 수강권 등록'(그 회원 등록 화면 바로) · 닫아도 회원 유지·'수강권 미등록' ·
//   등록하면 바로 잔여 표시 · 상담 회원 전환 → 같은 등록 화면 · '회원 추가'만 누르면 예전 그대로
// PLATFORM=1 PROJ=demo-mpl<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/m-pass-link.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 }); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  const byName = n => m.evaluate(n => { const i = people.findIndex(p => p && p.name === n && !p.prospect); return i < 0 ? null : { i, cid: people[i]._id, owner: people[i].coach, st: memberPassState(i), n: (TEAM.raw.passes || []).filter(p => p.clientId === people[i]._id).length }; }, n);
  // 1) 회원 추가 폼 버튼
  await m.evaluate(() => { go(1); editInfo(-1); }); await sleep(300);
  const bt = await m.$$eval('#sheet form button.btn', b => b.map(x => x.textContent.trim()));
  T('회원 추가 폼 버튼 = 회원 추가 · 추가 후 수강권 등록', bt.join('|') === '회원 추가|추가 후 수강권 등록', bt);
  const dl = await m.evaluate(() => { const i = sheet.querySelector('input[name=dob]'); return { lab: i.closest('label').textContent.trim(), hint: (sheet.querySelector('#dobAge') || {}).textContent }; });
  T("생년월일 라벨 '생년월일 (선택)'·아래 설명 없음", dl.lab === '생년월일 (선택)' && dl.hint === '', dl);
  await m.fill('#sheet input[name=dob]', '1990-05-01'); await sleep(100);
  T('  생년월일 넣어도 아래 줄 없음', (await m.textContent('#dobAge')) === '');
  await m.fill('#sheet input[name=dob]', ''); await sleep(100);
  if (SHOT) await m.screenshot({ path: SHOT + '/m1-회원추가-버튼.png' });
  // 2) 추가 후 수강권 등록 → 닫기
  await m.fill('#sheet input[name=name]', '모바일연결'); await m.click('#sheet button[value=pass]');
  await m.waitForFunction(() => sheet.open && /수강권 등록/.test(sheet.textContent) && /모바일연결/.test(sheet.textContent), null, { timeout: 15000 }); await sleep(300);
  const a1 = await byName('모바일연결');
  T('회원 먼저 저장 → 그 회원 수강권 등록 화면', a1 && a1.st === 'unregistered', a1);
  if (SHOT) await m.screenshot({ path: SHOT + '/m2-추가후-등록화면.png' });
  await m.evaluate(() => sheet.close()); await sleep(900);
  const a2 = await m.evaluate(() => document.getElementById('toast').textContent);
  T('등록 없이 닫기 → 회원 유지·"수강권 미등록" 안내', (await byName('모바일연결')) && a2.includes('수강권 미등록'), a2);
  await m.evaluate(() => { go(1); selectPassMembers('', false); }); await sleep(300);
  const a3 = await m.evaluate(() => { const el = [...document.querySelectorAll('#results *')].find(x => x.children.length < 8 && x.textContent.includes('모바일연결') && x.textContent.includes('수강권 미등록')); return !!el; });
  T('전체 탭 목록에 "수강권 미등록"으로 보임', a3);
  if (SHOT) await m.screenshot({ path: SHOT + '/m3-전체-수강권미등록.png' });
  // 3) 추가 후 수강권 등록 → 등록
  await m.evaluate(() => { go(1); editInfo(-1); }); await sleep(300);
  await m.fill('#sheet input[name=name]', '모바일등록'); await m.click('#sheet button[value=pass]');
  await m.waitForFunction(() => sheet.open && /모바일등록/.test(sheet.textContent) && sheet.querySelector('form [name=regular]'), null, { timeout: 15000 }); await sleep(300);
  await m.fill('#sheet [name=regular]', '10'); await m.fill('#sheet [name=cost]', '600000'); await m.click('#sheet [name=pm0][value=카드] + span'); await sleep(150);
  T('결제수단 고르면 금액 자동(결제금액)', await m.inputValue('#sheet [name=pa0]') === '600000');
  await m.fill('#sheet [name=pa0]', '400000'); await m.evaluate(() => payAdd()); await sleep(100);
  await m.click('#sheet [name=pm1][value=현금] + span'); await sleep(150);
  T('  고친 금액 그대로·추가 수단 = 남은 금액', await m.inputValue('#sheet [name=pa0]') === '400000' && await m.inputValue('#sheet [name=pa1]') === '200000');
  await m.fill('#sheet [name=cost]', '700000'); await sleep(100);
  T('  결제금액 바꾸면 자동 칸만 다시 맞춤', await m.inputValue('#sheet [name=pa0]') === '400000' && await m.inputValue('#sheet [name=pa1]') === '300000');
  await m.fill('#sheet [name=cost]', '600000'); await sleep(100);
  if (SHOT) await m.screenshot({ path: SHOT + '/m5-결제수단-자동.png' });
  await m.click('#sheet form button.btn'); await m.waitForFunction(() => /수강권을 등록했어요/.test(document.getElementById('toast').textContent), null, { timeout: 15000 }); await sleep(2500);
  const b1 = await byName('모바일등록');
  T('등록 → 진행 중(잔여 표시)', b1 && b1.st === 'active' && await m.evaluate(i => !!lastPass(i), b1.i), b1);
  T('  등록 뒤 "미등록" 안내 안 뜸', !(await m.evaluate(() => document.getElementById('toast').textContent)).includes('미등록'));
  // 4) '회원 추가'만 → 예전 그대로(등록 화면 안 열림)
  await m.evaluate(() => { go(1); editInfo(-1); }); await sleep(300);
  await m.fill('#sheet input[name=name]', '모바일그냥'); await m.click('#sheet form button.btn:not([value=pass])'); await sleep(2000);
  T("'회원 추가'만 → 저장만·등록 화면 없음", (await byName('모바일그냥')) && await m.evaluate(() => !sheet.open));
  // 5) 상담 회원 전환 → 같은 등록 화면
  await m.evaluate(() => { go(1); setConsult(1); leadForm(); }); await sleep(300);
  await m.fill('#sheet input[name=full]', '모바일전환'); await m.fill('#sheet textarea[name=body]', '체험 후 등록'); await m.click('#sheet form button.btn'); await sleep(2000);
  const li = await m.evaluate(() => people.findIndex(p => p && p.prospect && p.name === '모바일전환'));
  await m.evaluate(i => convertForm(i), li); await sleep(300);
  await m.click('#sheet form button.btn'); await m.waitForFunction(() => sheet.open && /수강권 등록/.test(sheet.textContent) && /모바일전환/.test(sheet.textContent), null, { timeout: 15000 }); await sleep(300);
  T('전환 → 그 회원 수강권 등록 화면', !!(await byName('모바일전환')));
  if (SHOT) await m.screenshot({ path: SHOT + '/m4-전환후-등록화면.png' });
  await m.evaluate(() => sheet.close()); await sleep(900);
  T('  닫아도 수강 회원·수강권 미등록', ((await byName('모바일전환')) || {}).st === 'unregistered');
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
