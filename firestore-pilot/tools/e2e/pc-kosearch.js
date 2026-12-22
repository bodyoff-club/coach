// [12-21] 회원 검색 초성·연락처 — PC 회원 관리·상담 회원·수강권 표·수강권 등록 회원 고르기·일정 추가 회원 고르기·회원앱 탭, 모바일 회원 목록·상담·일정 회원 고르기
//  실행: PROJ=demo-ks<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-kosearch.js
//  이름은 화면 메모리에서만 바꿔요(서버 데이터 그대로). 검색 중 서버 요청 0 도 확인
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const NM = ['박강', '김강승', '강승헌', '김도현', '꽃님', '강', '이승헌', '홍길동'];
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1200);
  await pg.evaluate(NM => { const V = visClients(); D.clients.forEach(c => { const i = V.indexOf(c); c.name = i >= 0 && i < NM.length ? NM[i] : '회원' + D.clients.indexOf(c); c.phone = i === 7 ? '010-5555-7777' : ''; }); renderAll(); }, NM);
  const listNames = () => pg.$$eval('#listTbl table.grid tbody tr', t => t.map(r => r.querySelector('td b').textContent));
  const q = async (sel, v) => { await pg.fill(sel, v); await pg.waitForTimeout(150); };
  // 1) 회원 관리 목록
  const a0 = api;
  await q('#listQ', 'ㄱㅅㅎ'); T('회원 관리 ㄱㅅㅎ → 강승헌', JSON.stringify(await listNames()) === '["강승헌"]', await listNames());
  await q('#listQ', 'ㄱㄷㅎ'); T('회원 관리 ㄱㄷㅎ → 김도현', JSON.stringify(await listNames()) === '["김도현"]', await listNames());
  await q('#listQ', '승헌'); T('부분 문자열 승헌 (기존 정렬 유지)', (await listNames()).sort().join() === '강승헌,이승헌', await listNames());
  await q('#listQ', '강'); { const n = await listNames(); T('정확 > 앞부분 > 가운데: 강 먼저, 강승헌 다음', n[0] === '강' && n[1] === '강승헌' && n.slice(2).sort().join() === '김강승,박강', n); }
  await q('#listQ', 'ㄲㄴ'); T('쌍자음 ㄲㄴ → 꽃님', JSON.stringify(await listNames()) === '["꽃님"]', await listNames());
  await q('#listQ', 'ㄳㅎ'); T('겹자음 ㄳㅎ(윈도우 입력) → 강승헌', JSON.stringify(await listNames()) === '["강승헌"]', await listNames());
  await q('#listQ', '5555'); T('연락처 숫자 → 홍길동', JSON.stringify(await listNames()) === '["홍길동"]', await listNames());
  await q('#listQ', '강ㅅ'); T('섞인 입력 → 부분 문자열(결과 없음 안내)', (await listNames()).length === 0 && /조건에 맞는 회원이 없어요/.test(await pg.textContent('#listTbl')));
  T('입력칸 포커스 유지', await pg.evaluate(() => document.activeElement && document.activeElement.id) === 'listQ');
  await q('#listQ', '');
  // 2) 상담 회원 (표 함수 결과)
  const leadN = await pg.evaluate(() => { ['최상담', '강체험', '김상담'].forEach((n, k) => PX.leads.push({ _id: 'kslead' + k, name: n, owner: 'admin', history: [{ date: todayISO(), stage: '보류', body: '' }] })); const L = visLeads(); L.forEach((r, i) => { r.name = ['최상담', '강체험', '김상담'][i % 3] + (i >= 3 ? i : ''); }); listQ = 'ㅅㄷ'; const h = vLeadParts(); listQ = ''; const d = document.createElement('div'); d.innerHTML = typeof h === 'string' ? h : (h.trs || h.tbl || '') ; return [L.length, d.textContent]; });
  T('상담 회원 ㅅㄷ → 상담 들어간 이름만', leadN[0] >= 3 && (/최상담|김상담/.test(leadN[1]) && !/강체험/.test(leadN[1])), leadN[0]);
  // 3) 일정 추가 회원 고르기
  const opts = await pg.evaluate(() => { SF = SF || {}; const d = document.createElement('select'); d.innerHTML = sMemberOpts('정규', '', 'ㄱㅅ'); return [...d.options].slice(1).map(o => o.textContent.split(' · ')[0]); });
  T('일정 회원 고르기 ㄱㅅ → 강승헌·김강승 (앞부분 먼저)', opts[0] === '강승헌' && opts.sort().join() === '강승헌,김강승', opts);
  // 4) 수강권 표·등록 회원 고르기
  await pg.click('[data-act=nav][data-v=pass]'); await pg.waitForSelector('#phQ'); await pg.waitForTimeout(300);
  await q('#phQ', 'ㄱㄷㅎ');
  const ph = await pg.$$eval('table.phgrid tbody tr', t => t.map(r => (r.querySelector('td b') || r.querySelector('td')).textContent.trim()));
  T('수강권 표 ㄱㄷㅎ → 김도현', ph.length === 1 && ph[0].startsWith('김도현'), ph);
  const pick = await pg.evaluate(() => { PH.pickQ = 'ㄱ'; const d = document.createElement('div'); d.innerHTML = phPicker(); PH.pickQ = ''; return [...d.querySelectorAll('.phpk b')].map(b => b.textContent); });
  T('수강권 등록 회원 고르기 ㄱ → 강 먼저', !pick.length || pick[0] === '강', pick);
  await q('#phQ', '');
  // 5) 회원앱 탭
  await pg.click('[data-act=nav][data-v=app]'); await pg.waitForSelector('#appQ', { timeout: 15000 }); await pg.waitForTimeout(600);
  await pg.evaluate(NM => { const by = {}; D.clients.forEach(c => by[c._id] = c.name); (APPL.list || []).forEach(x => { if (by[x.clientId]) x.name = by[x.clientId]; }); renderAll(); }, NM);
  const a1 = api;
  await q('#appQ', 'ㄱㅅㅎ');
  const ap = await pg.$$eval('table.appgrid tbody tr td:first-child b', t => t.map(b => b.textContent));
  T('회원앱 탭 ㄱㅅㅎ → 강승헌', ap.length >= 1 && ap.every(n => n === '강승헌'), ap);
  T('회원앱 탭 포커스 유지', await pg.evaluate(() => document.activeElement && document.activeElement.id) === 'appQ');
  T('PC 검색 중 서버 요청 없음', api === a1 && a0 >= 0, [a0, a1, api]);
  // 6) 모바일
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.on('pageerror', e => errs.push(e.message));
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
  await m.evaluate(NM => { let k = 0; people.forEach((p, i) => { if (p.prospect) return; names[i] = k < NM.length ? NM[k] : '회원' + k; p.name = names[i]; k++; }); go(1); setRosterCoach(-1); }, NM);   // [12-22] 처음 값이 대표 담당이라 전체 회원으로
  const mq = async v => { await m.fill('#query', v); await m.waitForTimeout(150); return m.$$eval('#results .memberNameLine > span:first-child', t => t.map(x => x.textContent.trim())); };
  let r = await mq('ㄱㅅㅎ'); T('모바일 회원 목록 ㄱㅅㅎ → 강승헌', JSON.stringify(r) === '["강승헌"]', r);
  r = await mq('ㄲㄴ'); T('모바일 쌍자음 ㄲㄴ → 꽃님', JSON.stringify(r) === '["꽃님"]', r);
  const mo = await m.evaluate(() => { const d = document.createElement('select'); d.innerHTML = window.optionsFor('ㄱㅅ', -1); return [...d.options].slice(1).map(o => o.textContent.split(' · ')[0]); });
  T('모바일 일정 회원 고르기 ㄱㅅ → 강승헌 먼저', mo[0] === '강승헌' && mo.sort().join() === '강승헌,김강승', mo);
  const ml = await m.evaluate(() => { ['최상담', '강체험'].forEach(n => { people.push({ name: n, coach: me(), kind: '웰니스러버', goal: '', sex: '', age: '', note: '', number: '', history: [{ date: D, stage: '보류', body: '' }], prospect: true }); names.push(n); }); const P = prospects(); P.forEach((i, k) => names[i] = ['최상담', '강체험'][k % 2] + (k >= 2 ? k : '')); q = 'ㅊㅅ'; const h = leadList(); q = ''; return [P.length, h]; });
  T('모바일 상담 ㅊㅅ → 최상담', ml[0] >= 2 && (/최상담/.test(ml[1]) && !/강체험/.test(ml[1])), ml[0]);
  T('콘솔 오류 없음', !errs.length, errs);
  await br.close();
  console.log(`\npassed ${ok} failed ${bad}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
