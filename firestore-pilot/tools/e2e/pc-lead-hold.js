// [12-21 진우님] 기존 상담 회원 '체험 PT 완료' → '보류' 일괄·목록/상담 기록에서 진행 단계 바로 바꾸기(보류 ↔ 체험 PT 예정) · '기존 체험PT' 배지 숨김 ·
//   기존 상담 기록(내용·날짜)은 그대로, 이관 표시(fromClient)도 그대로 → 전환하면 같은 회원 ID · 강사 = 본인 상담만·한 명씩
// PLATFORM=1 PROJ=demo-lh<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-hold.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (fn, args) => fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json());
(async () => {
  const br = await chromium.launch(), errs = [];
  const page = async () => { const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  const unpass = async () => { if (await pg.evaluate(() => typeof PF !== 'undefined' && !!PF)) { await pg.click('[data-act=pfCancel]'); await pg.click('[data-act=back]'); await sleep(200); } };   // [12-22] 전환 뒤 열리는 수강권 등록 양식은 닫고 목록으로
  let pg = await page(); await login(pg, 'adminPW1');
  // 운영과 같은 모양의 예전 데이터: 기존 체험PT 회원(heldAsLead) + 이관 상담 기록(fromClient, '체험 PT 완료') 3명, 이관 표시 빠진 1명, '상담 중' 1명(step1)
  const cs = await pg.evaluate(() => D.clients.filter(c => !c.heldAsLead).slice(0, 4).map(c => ({ id: c._id, name: c.name })));
  const H = n => [{ date: '2026-12-02', stage: '체험 PT 완료', body: '기존 체험PT 회원 이관 · ' + n + ' 메모', by: 'admin', gen: 1 }, { date: '2026-11-20', stage: '상담 중', body: n + ' 첫 상담', by: 'admin', gen: 1 }];
  const names = ['김영도', '김재범', '김현지', '박이관'];
  const leads = cs.map((c, i) => ({ op: 'put', id: 'LT' + c.id, data: Object.assign({ name: names[i], owner: 'admin', kind: '웰니스러버', history: H(names[i]), createdAt: '2026-11-20', migratedFrom: 'staff1' }, i < 3 ? { fromClient: c.id } : {}) }));
  leads.push({ op: 'put', id: 'LOLD', data: { name: '상담중이', owner: 'step1', kind: '웰니스러버', history: [{ date: '2026-12-01', stage: '상담 중', body: '예전 상담 중', by: 'step1', gen: 1 }], createdAt: '2026-12-01' } });
  await run('applyOps_', ['clients', cs.map((c, i) => ({ op: 'patch', id: c.id, data: { name: names[i], owner: 'admin', heldAsLead: 'LT' + c.id, trialFrom: 'staff1' } }))]);
  await run('applyOps_', ['leads', leads]); await run('bumpCols_', [['clients', 'leads']]);
  await pg.close(); pg = await page(); await login(pg, 'adminPW1');
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(200);
  const before = await pg.evaluate(() => JSON.parse(JSON.stringify(PX.leads.filter(l => l._id.startsWith('LT')))));
  T('예전 데이터 준비: 이관 상담 4명 보임', before.length === 4 && await pg.evaluate(() => ['김영도', '김재범', '김현지', '박이관'].every(n => document.querySelector('#listTbl').textContent.includes(n))), before.length);
  T("'기존 체험PT' 배지 안 보임", !(await pg.textContent('main')).includes('기존 체험PT'));
  const bar = await pg.evaluate(() => { const b = document.querySelector('.lbulk'); return b && { t: b.textContent, ids: b.querySelector('[data-act=leadBulkHold]').dataset.ids.split(',').length }; });
  T("일괄 안내: '체험 PT 완료' 4명·모두 보류로 바꾸기", bar && bar.ids === 4 && bar.t.includes('4명') && bar.t.includes('김영도'), bar);
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-일괄-안내.png' });
  await pg.click('[data-act=leadBulkHold]'); await idle(pg);
  const after = await pg.evaluate(() => JSON.parse(JSON.stringify(PX.leads.filter(l => l._id.startsWith('LT')))));
  T('일괄 → 4명 모두 최근 단계 보류', await pg.evaluate(() => PX.leads.filter(l => l._id.startsWith('LT')).every(l => leadHist(l)[0].stage === '보류')));
  const kept = before.every(b => { const a = after.find(x => x._id === b._id); return a && a.history.length === b.history.length + 1 && JSON.stringify(a.history.slice(1)) === JSON.stringify(b.history) && a.history[0].body.includes('체험 PT 완료 → 보류') && a.fromClient === b.fromClient && a.migratedFrom === b.migratedFrom && a.createdAt === b.createdAt; });
  T('  기존 기록 내용·날짜·순서 그대로 + 변경 기록 1건·이관 표시 그대로', kept, after.map(a => a.history));
  T('  예전 상담 중(강사 담당)은 안 바뀜', await pg.evaluate(() => leadHist(PX.leads.find(l => l._id === 'LOLD'))[0].stage === '상담 중'));
  T('  일괄 안내 사라짐·목록 단계 = 보류', await pg.evaluate(() => !document.querySelector('.lbulk') && [...document.querySelectorAll('#listTbl tr.click')].filter(tr => tr.textContent.includes('김영도')).every(tr => tr.querySelector('select.lstsel').value === '보류')));
  // 목록에서 바로 바꾸기
  const sel = `#listTbl select[data-id="${cs[0] && 'LT' + cs[0].id}"]`;
  await pg.click(sel); await sleep(150);
  T('드롭다운 눌러도 행 안 펼침', await pg.evaluate(() => leadOpenId === null));
  await pg.selectOption(sel, '체험 PT 예정'); await idle(pg);
  T('목록에서 보류 → 체험 PT 예정 바로 저장', await pg.evaluate(id => leadHist(PX.leads.find(l => l._id === id))[0].stage === '체험 PT 예정', 'LT' + cs[0].id));
  await pg.selectOption(sel, '보류'); await idle(pg);
  T('  다시 보류', await pg.evaluate(id => { const h = leadHist(PX.leads.find(l => l._id === id)); return h[0].stage === '보류' && h.length === 5; }, 'LT' + cs[0].id));
  T('  예전 단계는 드롭다운에서 고를 수 없음(지금 값으로만 보임)', await pg.evaluate(() => { const s = document.querySelector('#listTbl select.lstsel'); return [...s.options].filter(o => !o.disabled).map(o => o.textContent).join() === '체험 PT 예정,보류'; }));
  // 상담 기록 화면에서 바로 바꾸기
  const L2 = 'LT' + cs[1].id;
  await pg.click(`[data-act=leadEdit][data-id="${L2}"]`); await sleep(150);
  T('상담 기록: 지금 진행 단계 드롭다운 = 보류', await pg.evaluate(() => document.querySelector('.lform select.lstsel').value) === '보류');
  await pg.selectOption('.lform select.lstsel', '체험 PT 예정'); await idle(pg);
  const f = await pg.evaluate(id => ({ now: leadHist(PX.leads.find(l => l._id === id))[0].stage, open: !!LF, st: document.querySelector('.lform [data-lf=stage]').value, top: document.querySelector('.lform .lstsel').value }), L2);
  T('  바로 저장·양식 그대로·아래 진행 단계도 체험 PT 예정', f.now === '체험 PT 예정' && f.open && f.st === '체험 PT 예정' && f.top === '체험 PT 예정', f);
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-상담기록-바로변경.png' });
  // 상담 기록 더해도 이관 표시 그대로 → 전환하면 같은 회원 ID
  await pg.fill('[data-lf=body]', '체험 다시 예약'); await pg.click('[data-act=leadSave]'); await idle(pg);
  T('상담 기록 더해도 fromClient 그대로', await pg.evaluate(id => PX.leads.find(l => l._id === id).fromClient, L2) === cs[1].id);
  await pg.click(`[data-act=leadConv][data-id="${L2}"]`); await sleep(150); await pg.click('[data-act=leadConvGo]'); await idle(pg); await unpass();
  T('  전환 → 같은 회원 ID(예전 측정·메모 이어짐)', await pg.evaluate(id => PX.leads.find(l => l._id === id).clientId, L2) === cs[1].id);
  const L4 = 'LT' + cs[3].id;
  await pg.click('.modetabs [data-v=lead]'); await pg.click(`[data-act=leadConv][data-id="${L4}"]`); await sleep(150); await pg.click('[data-act=leadConvGo]'); await idle(pg); await unpass();
  T('이관 표시 빠진 예전 기록도 연결된 회원 ID 로 전환', await pg.evaluate(id => PX.leads.find(l => l._id === id).clientId, L4) === cs[3].id);
  // 강사
  const p2 = await page(); await login(p2, 'step1PW1'); await p2.click('.modetabs [data-v=lead]'); await sleep(200);
  T('강사: 본인 상담만·일괄 안내 없음·드롭다운 있음', await p2.evaluate(() => !document.querySelector('.lbulk') && !!document.querySelector('#listTbl select[data-id=LOLD]') && !document.querySelector('#listTbl').textContent.includes('김영도')));
  const rpc2 = req => p2.evaluate(r => rpc(r).then(() => 'ok', e => e.message), req);
  T('  여러 명 한 번에 → BAD_REQ', await rpc2({ op: 'tleadstage', ids: ['LOLD', 'LT' + cs[2].id], stage: '보류' }) === 'BAD_REQ');
  T('  대표 담당 상담 → FORBIDDEN', await rpc2({ op: 'tleadstage', ids: ['LT' + cs[2].id], stage: '체험 PT 예정' }) === 'FORBIDDEN');
  T('  예전 단계로 바꾸기 → BAD_REQ', await rpc2({ op: 'tleadstage', ids: ['LOLD'], stage: '체험 PT 완료' }) === 'BAD_REQ');
  await p2.selectOption('#listTbl select[data-id=LOLD]', '보류'); await idle(p2);
  T('  본인 상담 중 → 보류', await p2.evaluate(() => leadHist(PX.leads.find(l => l._id === 'LOLD'))[0].stage === '보류'));
  // [12-22] 상담 회원 삭제 (대표만, 서버에 보관)
  T('강사: 삭제 버튼 없음', await p2.evaluate(async () => { leadStart('LOLD', false); renderAll(); await new Promise(r => setTimeout(r, 100)); const x = !document.querySelector('[data-act=leadDel]'); LF = null; renderAll(); return x; }));
  T('  강사가 삭제 요청 → FORBIDDEN', await rpc2({ op: 'tleaddel', id: 'LOLD' }) === 'FORBIDDEN');
  const L1 = 'LT' + cs[0].id, L3 = 'LT' + cs[2].id;
  await pg.close(); pg = await page(); await login(pg, 'adminPW1'); await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(200);
  const td = await pg.evaluate(() => addDays(todayISO(), 3));
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'BT1', data: { type: '체험', clientId: '', leadId: L3, title: '', name: '김현지', coach: 'admin', date: td, time: '23:30', len: 50 } }]]); await run('bumpCols_', [['bookings']]);
  const n0 = await pg.evaluate(() => +document.querySelectorAll('.modetabs b')[1].textContent);
  await pg.click(`[data-act=leadEdit][data-id="${L1}"]`); await sleep(150);
  T('대표: 상담 기록 화면에 상담 회원 삭제 버튼', await pg.locator('[data-act=leadDel]').count() === 1);
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-삭제-버튼.png' });
  await pg.click('[data-act=leadDel]'); await idle(pg);
  const d1 = await pg.evaluate(id => ({ inPX: PX.leads.some(l => l._id === id), list: document.querySelector('#listTbl').textContent.includes('김영도'), n: +document.querySelectorAll('.modetabs b')[1].textContent, form: !!LF }), L1);
  T('  삭제 → 목록·카운트에서 빠짐·기존 체험PT 회원 줄도 안 남음', !d1.inPX && !d1.list && d1.n === n0 - 1 && !d1.form, d1);
  const raw = (await run('crow_', ['leads'])).result || [];
  const kept1 = Array.isArray(raw) ? raw.find(l => l._id === L1) : null;
  T('  서버에는 상담 기록 그대로 보관(deleted 표시만)', kept1 && kept1.deleted && kept1.deleted.by === 'admin' && kept1.history.length === 5 && kept1.fromClient === cs[0].id, kept1 || raw);
  T('  지운 상담 회원에 기록 추가 → NOT_FOUND', await pg.evaluate(id => rpc({ op: 'tlead', id, entry: { date: todayISO(), stage: '보류', body: 'x' } }).then(() => 'ok', e => e.message), L1) === 'NOT_FOUND');
  T('  수강 회원 목록에도 안 나옴', await pg.evaluate(n => { listMode = 'member'; renderAll(); const x = !document.querySelector('#listTbl').textContent.includes(n); listMode = 'lead'; renderAll(); return x; }, '김영도'));
  await pg.click(`[data-act=leadEdit][data-id="${L3}"]`); await sleep(150); await pg.click('[data-act=leadDel]'); await idle(pg);
  T('앞으로의 체험 예약 있으면 막고 안내', await pg.evaluate(id => PX.leads.some(l => l._id === id), L3) && (await pg.textContent('#toast')).includes('체험 예약'));
  // 모바일
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  T('모바일: 일괄 바꾼 상담 회원 최근 = 보류', await m.evaluate(() => { const p = people.find(x => x && x.prospect && x.name === '김현지'); return p && p.history[0].stage === '보류' && p.history.length === 3; }));
  T('모바일: 삭제한 상담 회원 안 보임', await m.evaluate(() => !people.some(x => x && x.name === '김영도')));
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
