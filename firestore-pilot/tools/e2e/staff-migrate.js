// [12-22 진우님] 조정기간: 12-31 까지는 강사도 담당 회원에게 '기존 수강권 이관' 등록 (2027-01-01 부터 대표만, 화면·서버 같은 날짜)
// PLATFORM=1 PROJ=demo-sm<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/staff-migrate.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'step1PW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500);
  const open = await pg.evaluate(() => ({ till: MIG_STAFF_UNTIL, today: todayISO(), can: canPass(D.clients.find(x => ownerCode(x) === ME.slot), 'migrate'), other: canPass(D.clients.find(x => ownerCode(x) !== ME.slot), 'migrate') }));
  T('강사: 담당 회원만 이관 가능(12월)', open.today <= open.till ? open.can && !open.other : !open.can, open);
  const cid = await pg.evaluate(() => { const c = D.clients.find(x => ownerCode(x) === ME.slot); openClient(c._id, 'pass'); passAction('passNew', { dataset: {} }, c); renderAll(); return c._id; }); await sleep(500);
  T('등록 방식 줄이 보임', await pg.isVisible('[data-pf=type][value=migrate]'));
  await pg.click('[data-pf=type][value=migrate]'); await sleep(200);
  T('이관 고르면 이관 정보 칸', await pg.isVisible('[data-pf=leftRegular]'));
  T('안내: 대표 알림', (await pg.textContent('.panel:has([data-pf=type])')).includes('대표에게 바로 알림'));
  await pg.fill('[data-pf=regular]', '20'); await pg.fill('[data-pf=cost]', '1,200,000'); await pg.fill('[data-pf=leftRegular]', '7'); await sleep(100);
  const before = await pg.evaluate(id => PX.passes.filter(p => p.clientId === id).length, cid);
  await pg.click('[data-act=pfSave]'); await pg.waitForFunction(() => !PF, null, { timeout: 15000 }).catch(() => {}); await sleep(800);
  const r = await pg.evaluate(id => { const l = PX.passes.filter(p => p.clientId === id); const p = l.find(x => x.type === 'migrate'); return { n: l.length, mig: !!p, toast: (document.querySelector('.toast') || {}).textContent || '' }; }, cid);
  T('강사 이관 저장됨', r.n === before + 1 && r.mig, r);
  // 모바일 강사 화면도 등록 방식
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  await m.evaluate(() => { for (let i = 0; i < people.length; i++) { const p = people[i]; if (!p || p.prospect) continue; window.alert = () => {}; passForm(i); if (document.querySelector('#sheet form.passF')) return; } }).catch(e => errs.push('m ' + e.message)); await sleep(500);
  T('모바일 강사: 등록 방식(이관) 보임', await m.isVisible('#sheet [name=type][value=migrate] + span'));
  await m.click('#sheet [name=type][value=migrate] + span'); await sleep(200);
  T('모바일: 이관 정보 칸 열림·대표 알림 안내', await m.isVisible('#sheet [name=leftRegular]') && (await m.textContent('#passTypeNote')).includes('대표에게'));
  const h = await m.evaluate(() => [...document.querySelectorAll('#sheet [name=modeBox] span, #sheet .payRow span')].map(s => s.getBoundingClientRect().height).filter(x => x));
  T('모바일: 고르는 버튼 높이 같음', new Set(h.map(Math.round)).size <= 1, h);
  T('화면 오류 없음', !errs.length, errs);
  console.log(`passed ${ok} failed ${bad}`); await br.close(); process.exit(bad ? 1 : 0);
})();
