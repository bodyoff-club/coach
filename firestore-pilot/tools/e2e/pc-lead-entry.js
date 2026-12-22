// [12-22 진우님] 상담 기록 화면 '지난 상담' 기록별 [수정]·[삭제] · 시간 넣으면 스케줄 체험 예약 연결/생성 · 연결된 예약 바꿀 때 옮기기/연결 해제/취소 확인 ·
//   '지금 진행 단계' 바로 바꾸기 전 확인 창 · 바꾸기 전 내용(edits)·삭제 기록(deleted) 보관 · 목록 다음 체험 예약·건수 동기화 · 모바일 삭제 기록 숨김
// PLATFORM=1 PROJ=demo-le<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-entry.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (fn, args) => fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json());
(async () => {
  const br = await chromium.launch(), errs = []; let dlg = 'accept';
  const page = async () => { const pg = await br.newPage({ viewport: { width: 1440, height: 1100 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => (dlg === 'accept' ? d.accept() : d.dismiss())); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  let pg = await page(); await login(pg, 'adminPW1');
  const d = await pg.evaluate(() => ({ fut: addDays(todayISO(), 5), fut2: addDays(todayISO(), 6), past: addDays(todayISO(), -3) }));
  // 예전 모양 상담 기록(eid·시간·연결 없음) + 같은 날 연결 안 된 체험 예약 18:00
  await run('applyOps_', ['leads', [{ op: 'put', id: 'LE1', data: { name: '시간누락', owner: 'step1', kind: '웰니스러버', createdAt: d.past, history: [{ date: d.fut, stage: '체험 PT 예정', body: '전화 상담 · 체험 예정(시간 없음)', by: 'step1', gen: 1 }, { date: d.past, stage: '상담 중', body: '첫 문의', by: 'step1', gen: 1 }] } }]]);
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'BE1', data: { type: '체험', clientId: '', leadId: 'LE1', title: '', name: '시간누락', coach: 'step1', gen: 1, date: d.fut, time: '18:00', len: 50, note: '', by: 'step1', at: new Date().toISOString(), log: [] } }]]);
  await run('bumpCols_', [['leads', 'bookings']]);
  await pg.close(); pg = await page(); await login(pg, 'adminPW1');
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(200);
  const bks = () => pg.evaluate(() => sAll().filter(b => b.leadId === 'LE1').map(b => ({ id: b._id, d: b.date, t: b.time })));
  const H = () => pg.evaluate(() => JSON.parse(JSON.stringify(PX.leads.find(l => l._id === 'LE1').history)));
  await pg.click('[data-act=leadEdit][data-id=LE1]'); await sleep(200);
  T('지난 상담 기록마다 [수정]·[삭제]', await pg.evaluate(() => document.querySelectorAll('.lhist .lent [data-act=leadEntEdit]').length === 2 && document.querySelectorAll('.lhist .lent [data-act=leadEntDel]').length === 2));
  // 1) 시간 누락 기록에 시간 → 같은 날 연결 안 된 예약을 연결하고 시간 옮김 (새로 만들지 않음)
  const k1 = await pg.evaluate(() => PX.leads.find(l => l._id === 'LE1').history.findIndex(x => x.body.includes('시간 없음')));
  await pg.click(`.lent[data-k="${k1}"] [data-act=leadEntEdit]`); await sleep(150);
  const ed = await pg.evaluate(() => ({ keys: [...document.querySelectorAll('.lent-ed [data-le]')].map(x => x.dataset.le).join(), st: document.querySelector('.lent-ed [data-le=stage]').value }));
  T('  수정 양식 = 상담일·진행 단계·체험 예약 날짜·시간·상담 내용', ed.keys === 'date,stage,trialDate,time,body' && ed.st === '체험 PT 예정', ed);
  const ev = await pg.evaluate(() => ({ d: document.querySelector('.lent-ed [data-le=date]').value, t: document.querySelector('.lent-ed [data-le=trialDate]').value }));
  T('  예전 기록(상담일에 미래 날짜) → 체험 예약 날짜로 읽음·상담일 오늘', ev.t === d.fut && ev.d === await pg.evaluate(() => todayISO()), ev);
  await pg.fill('.lent-ed [data-le=time]', '19:00');
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-기록-수정.png' });
  await pg.click('[data-act=leadEntSave]'); await idle(pg);
  let b = await bks(), h = await H();
  const e1 = h.find(x => x.body.includes('시간 없음'));
  T('  저장 뒤 상담일·체험 예약 날짜 따로(원래 값은 edits 에)', e1.trialDate === d.fut && e1.date <= d.fut && e1.edits[0].before.date === d.fut, e1);
  T('시간 저장 → 같은 날 예약 연결·19:00 으로 옮김(새 예약 없음)', b.length === 1 && b[0].id === 'BE1' && b[0].t === '19:00' && e1.bookingId === 'BE1' && e1.time === '19:00' && !!e1.eid, { b, e1 });
  T('  바꾸기 전 값 보관(edits.before)', e1.edits && e1.edits.length === 1 && e1.edits[0].before.body.includes('시간 없음') && e1.edits[0].before.time === '');
  T('  목록 다음 체험 예약 = 19:00·건수 2건', await pg.evaluate(() => { const tr = [...document.querySelectorAll('#listTbl tr.click')].find(x => x.textContent.includes('시간누락')); return tr && tr.textContent.includes('19:00') && tr.textContent.includes('2건'); }));
  T('  기록에 체험 예약 연결 표시', (await pg.textContent('.lhist .lent .chip.ok') || '').includes('체험'));
  // 2) 연결된 예약 시간 바꾸기 → 옮길지 묻고 옮김
  const kE = () => pg.evaluate(() => PX.leads.find(l => l._id === 'LE1').history.findIndex(x => x.bookingId === 'BE1'));
  await pg.click(`.lent[data-k="${await kE()}"] [data-act=leadEntEdit]`); await sleep(150);
  await pg.fill('.lent-ed [data-le=time]', '20:00'); await pg.click('[data-act=leadEntSave]'); await idle(pg);
  T('연결된 예약 바꾸면 확인(예약도 옮기기/연결만 해제/돌아가기)', await pg.evaluate(() => !!document.querySelector('[data-act=leadEntMode][data-v=move]') && !!document.querySelector('[data-act=leadEntMode][data-v=unlink]')) && (await bks())[0].t === '19:00');
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-예약-옮기기-확인.png' });
  await pg.click('[data-act=leadEntMode][data-v=move]'); await idle(pg);
  T('  예약도 옮기기 → 20:00', (await bks())[0].t === '20:00' && (await H()).find(x => x.bookingId === 'BE1').time === '20:00');
  // 3) 다른 일정과 겹침 → 아무것도 안 바뀜
  await run('applyOps_', ['bookings', [{ op: 'put', id: 'BX', data: { type: '개인일정', clientId: '', leadId: '', title: '회의', coach: 'step1', gen: 1, date: d.fut, time: '09:00', len: 60, note: '', by: 'step1', at: new Date().toISOString(), log: [] } }]]); await run('bumpCols_', [['bookings']]);
  await pg.evaluate(() => teamFull().then(renderAll)); await sleep(800);
  await pg.click(`.lent[data-k="${await kE()}"] [data-act=leadEntEdit]`); await sleep(150);
  await pg.fill('.lent-ed [data-le=time]', '09:20'); await pg.click('[data-act=leadEntSave]'); await idle(pg);
  await pg.click('[data-act=leadEntMode][data-v=move]'); await idle(pg);
  T('겹치는 시간 → 안내·예약·기록 그대로', (await pg.textContent('#toast')).includes('잡을 수 없어요') && (await bks())[0].t === '20:00' && (await H()).find(x => x.bookingId === 'BE1').time === '20:00', await pg.textContent('#toast'));
  await pg.click('[data-act=leadEntCancel]'); await sleep(100);
  // 4) 보류로 바꾸면(시간 없음) → 예약은 그대로 두고 연결만 해제
  await pg.click(`.lent[data-k="${await kE()}"] [data-act=leadEntEdit]`); await sleep(150);
  await pg.selectOption('.lent-ed [data-le=stage]', '보류');
  T('  보류 고르면 체험 날짜·시간 칸 꺼짐', await pg.evaluate(() => document.querySelector('.lent-ed [data-le=time]').disabled && document.querySelector('.lent-ed [data-le=trialDate]').disabled));
  await pg.click('[data-act=leadEntSave]'); await idle(pg);
  T('보류로 바꾸면 예약 처리 물음(예약 취소/연결만 해제)', await pg.evaluate(() => !!document.querySelector('[data-act=leadEntMode][data-v=cancel]')));
  await pg.click('[data-act=leadEntMode][data-v=unlink]'); await idle(pg);
  h = await H(); b = await bks();
  T('  연결만 해제 → 예약 그대로·기록 보류·연결 없음·수정 2건 더', b.length === 1 && b[0].t === '20:00' && h.some(x => x.stage === '보류' && !x.bookingId && x.edits && x.edits.length === 3 && !x.time && !x.trialDate), h);
  // 5) 새 상담 + 시간(연결) → 삭제하면서 예약 취소
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  await pg.fill('[data-lf=full]', '삭제시험'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=trialDate]', d.fut2); await pg.fill('[data-lf=time]', '11:00'); await pg.fill('[data-lf=body]', '첫 기록');
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const L2 = await pg.evaluate(() => PX.leads.find(l => l.name === '삭제시험'));
  T('새 상담 + 체험 날짜·시간 → 상담일 오늘·체험 날짜·예약 연결(bookingId·time·eid)', L2.history[0].bookingId && L2.history[0].time === '11:00' && L2.history[0].eid && L2.history[0].trialDate === d.fut2 && L2.history[0].date === await pg.evaluate(() => todayISO()), L2.history[0]);
  await pg.click(`[data-act=leadEdit][data-id="${L2._id}"]`); await sleep(150);
  await pg.click(`.lent[data-k="0"] [data-act=leadEntDel]`); await idle(pg);
  T('마지막 기록은 삭제 막음', (await pg.textContent('#toast')).includes('마지막'));
  await pg.fill('[data-lf=body]', '두 번째 기록'); await pg.click('[data-act=leadSave]'); await idle(pg);
  await pg.click(`[data-act=leadEdit][data-id="${L2._id}"]`); await sleep(150);
  const kD = await pg.evaluate(id => PX.leads.find(l => l._id === id).history.findIndex(x => x.body === '첫 기록'), L2._id);
  dlg = 'dismiss'; await pg.click(`.lent[data-k="${kD}"] [data-act=leadEntDel]`); await sleep(300); dlg = 'accept';
  T('  삭제 확인 창에서 취소 → 그대로', await pg.evaluate(id => PX.leads.find(l => l._id === id).history.every(x => !x.deleted), L2._id));
  await pg.click(`.lent[data-k="${kD}"] [data-act=leadEntDel]`); await idle(pg);
  T('  연결된 예약 있으면 처리 물음', await pg.evaluate(() => !!document.querySelector('[data-act=leadEntMode][data-v=cancel]')));
  await pg.click('[data-act=leadEntMode][data-v=cancel]'); await idle(pg);
  const L2b = await pg.evaluate(id => JSON.parse(JSON.stringify(PX.leads.find(l => l._id === id))), L2._id);
  const del = L2b.history.find(x => x.body === '첫 기록');
  T('  삭제 → 보관(deleted·본문 그대로)·목록 1건·예약 취소', del && del.deleted && del.body === '첫 기록' && await pg.evaluate(id => leadHist(PX.leads.find(l => l._id === id)).length === 1 && !sAll().some(b => b.leadId === id && !b.del), L2._id), L2b.history);
  T('  지난 상담 1건 표시', (await pg.textContent('.lhist h4')).includes('1건'));
  // 6) 지금 진행 단계 바로 바꾸기 확인 창
  await pg.click('[data-act=leadCancel]'); await sleep(100);
  const sel = `#listTbl select[data-id="${L2._id}"]`, n0 = await pg.evaluate(id => PX.leads.find(l => l._id === id).history.length, L2._id);
  dlg = 'dismiss'; await pg.selectOption(sel, '보류'); await sleep(400); dlg = 'accept';
  T('지금 진행 단계: 확인 창 취소 → 저장 안 함·원래 값', await pg.evaluate(([id, n]) => PX.leads.find(l => l._id === id).history.length === n, [L2._id, n0]) && await pg.$eval(sel, s => s.value) === '체험 PT 예정');
  await pg.selectOption(sel, '보류'); await idle(pg);
  T('  확인 → 보류·변경 기록 1건 더', await pg.evaluate(([id, n]) => { const l = PX.leads.find(x => x._id === id); return l.history.length === n + 1 && leadHist(l)[0].stage === '보류'; }, [L2._id, n0]));
  // 7) 강사·모바일
  await pg.evaluate(([id, t]) => teamOp({ op: 'tlead', id, entry: { date: todayISO(), stage: '체험 PT 예정', body: '세 번째 · 체험 날짜만', trialDate: t }, reqId: 'x' + Date.now() }, ''), [L2._id, d.fut2]);
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message));
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  T('모바일: 삭제한 기록 안 보임·수정 내용 보임', await m.evaluate(() => { const p = people.find(x => x && x.prospect && x.name === '삭제시험'), q = people.find(x => x && x.prospect && x.name === '시간누락'); return p && !p.history.some(x => x.body === '첫 기록') && q && q.history.some(x => x.stage === '보류'); }));
  const mf = await m.evaluate(() => { const i = people.findIndex(x => x && x.prospect && x.name === '삭제시험'); return { t: timeline(i), keys: (() => { leadForm(i); return [...document.querySelectorAll('form [name]')].map(x => x.name).join(); })() }; });
  T('모바일: 지난 상담에 체험 날짜 표시·양식에 체험 예약 날짜·시간', /체험 \d{4}-\d{2}-\d{2}/.test(mf.t) && mf.keys.includes('trialDate') && mf.keys.includes('time'), mf);
  const p2 = await page(); await login(p2, 'staff2PW1');
  T('다른 강사: 남의 상담 기록 수정 → FORBIDDEN', await p2.evaluate(() => rpc({ op: 'tleadentry', id: 'LE1', act: 'del', idx: 1, fp: {} }).then(() => 'ok', e => e.message)) === 'FORBIDDEN');
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
