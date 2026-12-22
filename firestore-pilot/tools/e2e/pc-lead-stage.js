// [12-21 진우님] 상담 진행 단계 단순화: 고르는 단계 = 체험 PT 예정·보류 2가지 · 예전 '상담 중'·'체험 PT 완료' 기록은 그대로 보임(기본 선택만 가까운 단계) ·
//   체험 PT 예정이면 상담일에 앞으로의 날짜(체험 예약일, 1년 안) · 보류는 오늘까지(PC·모바일·서버 같은 규칙) ·
//   최근 단계 = 마지막으로 저장한 기록(미래 날짜 체험 예정 뒤에 적은 보류가 최근) · 보류 뒤 수강 회원 전환 · 모바일 같은 단계·순서
// PLATFORM=1 PROJ=demo-ls<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-stage.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// 서버 정렬 함수(leadHistSort_)만 꺼내서 예전 기록 + 새 기록 섞인 경우 확인
const gas = fs.readFileSync(path.join(__dirname, '..', '..', 'functions', 'gas', 'TeamApp.gs'), 'utf8');
const leadHistSort_ = new Function(gas.match(/function leadHistSort_[\s\S]*?\n}\n/)[0] + 'return leadHistSort_;')();
(async () => {
  const old = [{ date: '2026-12-10', stage: '체험 PT 완료', body: 'b' }, { date: '2026-12-10', stage: '상담 중', body: 'a' }, { date: '2026-12-01', stage: '상담 중', body: 'z' }];
  const s1 = leadHistSort_(old.concat([{ date: '2026-12-05', stage: '보류', body: 'n1', at: '2026-12-21T01:00:00Z' }]));
  T('서버 정렬: 새 기록(at)이 예전 기록보다 위·예전 기록 순서 그대로(내용 그대로)', s1.map(x => x.body).join() === 'n1,b,a,z' && s1[1].stage === '체험 PT 완료', s1);
  const s2 = leadHistSort_([{ date: '2026-12-31', stage: '체험 PT 예정', body: 'p', at: '2026-12-21T01:00:00Z' }, { date: '2026-12-22', stage: '보류', body: 'h', at: '2026-12-22T01:00:00Z' }]);
  T('서버 정렬: 미래 날짜 체험 예정 뒤에 적은 보류가 최근', s2[0].body === 'h', s2);
  const br = await chromium.launch(), errs = [];
  const page = async (w = 1440) => { const pg = await br.newPage({ viewport: { width: w, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  const unpass = async () => { if (await pg.evaluate(() => typeof PF !== 'undefined' && !!PF)) { await pg.click('[data-act=pfCancel]'); await pg.click('[data-act=back]'); await sleep(200); } };   // [12-22] 전환 뒤 열리는 수강권 등록 양식은 닫고 목록으로
  const pg = await page(); await login(pg, 'adminPW1');
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(150);
  const td = await pg.evaluate(() => todayISO()), fut = await pg.evaluate(() => addDays(todayISO(), 3)), far = await pg.evaluate(() => addDays(todayISO(), 400));
  // 1) 새 상담: 단계 2개·기본 체험 PT 예정·미래 날짜
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  const f = await pg.evaluate(() => ({ st: [...document.querySelectorAll('[data-lf=stage] option')].map(o => o.textContent), v: document.querySelector('[data-lf=stage]').value, max: document.querySelector('[data-lf=date]').max, d: document.querySelector('[data-lf=date]').value, hint: document.querySelector('.lform').textContent.includes('체험 예약 날짜'), tmax: document.querySelector('[data-lf=trialDate]').max }));
  T('새 상담: 진행 단계 = 체험 PT 예정·보류만, 기본 체험 PT 예정', f.st.join() === '체험 PT 예정,보류' && f.v === '체험 PT 예정', f);
  T('  상담일 기본 오늘·max 오늘, 체험 예약 날짜 max 1년 뒤·안내 문구', f.d === td && f.max === td && f.tmax > td && f.hint, f);
  await pg.selectOption('[data-lf=stage]', '보류');
  T('  보류 고르면 체험 예약 날짜 꺼짐', await pg.evaluate(() => document.querySelector('[data-lf=trialDate]').disabled));
  await pg.selectOption('[data-lf=stage]', '체험 PT 예정');
  T('  다시 체험 PT 예정 → 체험 예약 날짜 켜짐', await pg.evaluate(() => !document.querySelector('[data-lf=trialDate]').disabled));
  await pg.fill('[data-lf=full]', '전화상담'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=trialDate]', far); await pg.fill('[data-lf=body]', '전화 상담 · 체험 예약');
  await pg.click('[data-act=leadSave]'); await sleep(300);
  T('  1년 넘는 날짜 → 저장 안 함·안내', await pg.evaluate(() => !!LF && !PX.leads.some(l => l.name === '전화상담')) && (await pg.textContent('#toast')).includes('1년'));
  await pg.fill('[data-lf=trialDate]', fut);
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-새-상담-미래날짜.png' });
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const L = await pg.evaluate(() => PX.leads.find(l => l.name === '전화상담'));
  T('체험 예약 날짜 저장 → 서버 기록(상담일 오늘·trialDate·stage·at)', L && L.history.length === 1 && L.history[0].date === td && L.history[0].trialDate === fut && L.history[0].stage === '체험 PT 예정' && !!L.history[0].at, L);
  T('  목록 최근 상담 = 체험 PT 예정 + 예약일', (await pg.textContent('#listTbl tr.click:has-text("전화상담")')).includes('체험 PT 예정'));
  // 2) 서버 직접: 보류 + 미래 날짜 거부, 예전 단계 거부, 1년 넘으면 거부
  const rpc = req => pg.evaluate(r => teamOp(r, '').then(() => 'ok', e => e.message), req);
  T('서버: 보류 + 미래 날짜 → BAD_LEAD_DATE', await rpc({ op: 'tlead', id: L._id, entry: { date: fut, stage: '보류', body: 'x' }, reqId: 'r1' + Date.now() }) === 'BAD_LEAD_DATE');
  T('서버: 체험 PT 예정 + 1년 넘음 → BAD_TRIAL_DATE', await rpc({ op: 'tlead', id: L._id, entry: { date: td, trialDate: far, stage: '체험 PT 예정', body: 'x' }, reqId: 'r2' + Date.now() }) === 'BAD_TRIAL_DATE' && await rpc({ op: 'tlead', id: L._id, entry: { date: far, stage: '체험 PT 예정', body: 'x' }, reqId: 'r2b' + Date.now() }) === 'BAD_TRIAL_DATE');
  T("서버: 새 기록에 '상담 중'·'체험 PT 완료' → BAD_REQ", await rpc({ op: 'tlead', id: L._id, entry: { date: td, stage: '상담 중', body: 'x' }, reqId: 'r3' + Date.now() }) === 'BAD_REQ' && await rpc({ op: 'tlead', id: L._id, entry: { date: td, stage: '체험 PT 완료', body: 'x' }, reqId: 'r4' + Date.now() }) === 'BAD_REQ');
  // 3) 수업 뒤 미등록 → 보류 (오늘 날짜, 체험 예약일보다 앞이어도 최근)
  await pg.evaluate(() => renderAll()); await sleep(100);
  await pg.click(`[data-act=leadEdit][data-id="${L._id}"]`); await sleep(150);
  T('상담 기록: 현재 단계 체험 PT 예정 선택', await pg.evaluate(() => document.querySelector('[data-lf=stage]').value) === '체험 PT 예정');
  await pg.selectOption('[data-lf=stage]', '보류'); await pg.fill('[data-lf=body]', '체험 뒤 미등록 · 다음 달 다시 연락');
  await pg.fill('[data-lf=date]', fut); await pg.click('[data-act=leadSave]'); await sleep(300);
  T('  보류 + 미래 날짜 → 화면에서 막음', await pg.evaluate(() => !!LF) && (await pg.textContent('#toast')).includes('오늘까지'));
  await pg.fill('[data-lf=date]', td); await pg.click('[data-act=leadSave]'); await idle(pg);
  const Lb = await pg.evaluate(id => PX.leads.find(l => l._id === id), L._id);
  T('  보류 저장 → 2건·최근 = 보류(미래 체험 예정보다 위)', Lb.history.length === 2 && await pg.evaluate(id => leadHist(PX.leads.find(l => l._id === id))[0].stage, L._id) === '보류' && Lb.history[0].stage === '보류', Lb.history);
  T('  목록 최근 상담 = 보류', (await pg.textContent('#listTbl tr.click:has-text("전화상담")')).includes('보류'));
  // 4) 보류 → 수강 회원 전환 (기존 버튼 그대로)
  await pg.click(`[data-act=leadConv][data-id="${L._id}"]`); await sleep(150); await pg.click('[data-act=leadConvGo]'); await idle(pg); await unpass();
  const cv = await pg.evaluate(id => { const l = PX.leads.find(x => x._id === id), c = l && D.clients.find(x => x._id === l.clientId); return { cid: l && l.clientId, owner: c && c.owner, mode: listMode }; }, L._id);
  T('보류 상담 회원 → 수강 회원 전환(담당 step1)·수강 회원 목록으로', cv.cid && cv.owner === 'step1' && cv.mode === 'member', cv);
  // 5) 예전 단계 기록 (서버 데이터 그대로): 화면에 그대로 보이고, 다시 기록하면 기본 선택만 가까운 단계
  await pg.click('.modetabs [data-v=lead]'); await pg.click('[data-act=leadAdd]'); await sleep(100);
  await pg.fill('[data-lf=full]', '예전상담'); await pg.selectOption('[data-lf=owner]', 'admin'); await pg.fill('[data-lf=body]', '예전 기록 시험'); await pg.click('[data-act=leadSave]'); await idle(pg);
  const old1 = await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '예전상담'); l.history = [{ date: '2026-12-10', stage: '체험 PT 완료', body: '체험 완료(예전)' }, { date: '2026-12-01', stage: '상담 중', body: '첫 상담(예전)' }]; renderAll(); return l._id; });
  await pg.click('#listTbl tr.click:has-text("예전상담") td:first-child'); await sleep(150);
  const lt = await pg.textContent('#listTbl');
  T('예전 단계 그대로 표시(목록·펼침)', lt.includes('체험 PT 완료') && lt.includes('상담 중') && lt.includes('첫 상담(예전)'));
  await pg.click(`[data-act=leadEdit][data-id="${old1}"]`); await sleep(150);
  const fo = await pg.evaluate(() => ({ v: document.querySelector('[data-lf=stage]').value, st: [...document.querySelectorAll('[data-lf=stage] option')].map(o => o.textContent).join(), h: document.querySelector('.lform .lhist').textContent }));
  T("  체험 PT 완료 → 기본 선택 보류·지난 상담에 예전 단계 그대로", fo.v === '보류' && fo.st === '체험 PT 예정,보류' && fo.h.includes('체험 PT 완료') && fo.h.includes('상담 중'), fo);
  await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '예전상담'); l.history = [{ date: '2026-12-01', stage: '상담 중', body: '첫 상담(예전)' }]; LF = null; renderAll(); });
  await pg.click(`[data-act=leadEdit][data-id="${old1}"]`); await sleep(150);
  T('  상담 중 → 기본 선택 체험 PT 예정', await pg.evaluate(() => document.querySelector('[data-lf=stage]').value) === '체험 PT 예정');
  // 6) 모바일: 단계 2개·미래 날짜·보류 막기·순서 같음
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => { m._last = d.message(); d.accept(); });
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  await m.evaluate(() => leadForm(-1)); await sleep(200);
  const mf = await m.evaluate(() => { const f = document.querySelector('form [name=stage]').form; return { st: [...f.stage.options].map(o => o.textContent).join(), max: f.date.max, d: f.date.value, hint: f.textContent.includes('체험 예약 날짜'), tmax: f.trialDate.max }; });
  T('모바일 새 상담: 단계 2개·상담일 max 오늘·체험 예약 날짜 1년 뒤·안내', mf.st === '체험 PT 예정,보류' && mf.max === mf.d && mf.tmax > mf.d && mf.hint, mf);
  const mSave = async (stage, date, name, body, tdt) => m.evaluate(([s, d, n, b, t]) => { const f = document.querySelector('form [name=stage]').form; if (f.full) f.full.value = n; f.stage.value = s; f.date.value = d; f.date.max = ''; f.trialDate.value = t || ''; f.body.value = b; f.requestSubmit(); }, [stage, date, name, body, tdt]);
  await mSave('보류', fut, '모바일상담', '보류 미래'); await sleep(500);
  T('  보류 + 미래 날짜 → 막고 안내', (m._last || '').includes('오늘까지') && await m.evaluate(() => !people.some(p => p && p.prospect && p.name === '모바일상담')), m._last);
  await mSave('체험 PT 예정', td, '모바일상담', '전화 상담 · 체험 예약', fut); await m.waitForFunction(() => people.some(p => p && p.prospect && p.name === '모바일상담'), null, { timeout: 15000 }).catch(() => {}); await sleep(500);
  const mi = await m.evaluate(() => people.findIndex(p => p && p.prospect && p.name === '모바일상담'));
  T('  체험 PT 예정 + 체험 예약 날짜 저장(상담일 오늘)', mi >= 0 && await m.evaluate(i => people[i].history[0].date + '|' + people[i].history[0].trial, mi) === td + '|' + fut);
  await m.evaluate(i => leadForm(i), mi); await sleep(200);
  T('  기록 열면 현재 단계 체험 PT 예정 선택', await m.evaluate(() => document.querySelector('form [name=stage]').value) === '체험 PT 예정');
  await mSave('보류', td, '', '체험 뒤 미등록'); await m.waitForFunction(i => people[i] && people[i].history.length === 2, mi, { timeout: 15000 }).catch(() => {}); await sleep(400);
  T('  보류 저장 → 모바일 최근(목록 첫 기록) = 보류', await m.evaluate(i => people[i].history[0].stage, mi) === '보류', await m.evaluate(i => people[i].history, mi));
  // 예전 단계 표시·기본 선택 (모바일)
  const oi = await m.evaluate(() => people.findIndex(p => p && p.prospect && p.name === '예전상담'));
  await m.evaluate(i => { people[i].history = [{ date: '2026-12-10', stage: '체험 PT 완료', body: '체험 완료(예전)' }]; leadForm(i); }, oi); await sleep(200);
  const mo = await m.evaluate(() => ({ v: document.querySelector('form [name=stage]').value, t: document.querySelector('.sheet, dialog, body').textContent.includes('체험 PT 완료') }));
  T('  모바일 예전 체험 PT 완료 → 기본 보류·기록은 그대로 보임', mo.v === '보류' && mo.t, mo);
  if (SHOT) await m.screenshot({ path: SHOT + '/3-모바일-상담기록.png' });
  // 7) PC 에서도 모바일이 저장한 순서 그대로
  const p3 = await page(); await login(p3, 'adminPW1');
  T('PC: 모바일에서 적은 보류가 최근', await p3.evaluate(() => { const l = PX.leads.find(x => x.name === '모바일상담'); return l && leadHist(l)[0].stage === '보류'; }));
  if (SHOT) { await p3.click('.slottabs [data-v=all]'); await p3.click('.modetabs [data-v=lead]'); await sleep(200); await p3.screenshot({ path: SHOT + '/2-목록.png' }); }
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
