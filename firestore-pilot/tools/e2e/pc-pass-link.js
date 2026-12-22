// [12-22] 회원 추가 → 수강권 등록 잇기: '추가 후 수강권 등록'(새 회원 자동 선택) · 취소해도 회원 유지·'수강권 미등록' 표시(상세 칩·구분 필터) ·
//   등록 뒤 회원 목록(잔여·만료일)·수강권 메뉴 바로 반영 · 상담 회원 전환 → 같은 등록 화면 · 수강권 메뉴 ＋ 수강권 등록도 같은 양식
// PLATFORM=1 PROJ=demo-pl<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-pass-link.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  let reqs = []; pg.on('request', r => { if (r.url().includes('/api')) { try { reqs.push(JSON.parse(r.postData() || '{}').op); } catch (e) { reqs.push('?'); } } });
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500);
  await pg.click('.slottabs [data-v=all]'); await sleep(150);
  const formSig = () => pg.evaluate(() => PF && { kind: PF.kind, keys: [...document.querySelectorAll('[data-pf]')].map(x => x.dataset.pf).filter((x, i, a) => a.indexOf(x) === i).sort().join(',') });
  // 1) 새 회원 폼 버튼
  await pg.click('[data-act=toggleAdd].big'); await sleep(150);
  const btns = await pg.$$eval('.panel:has([data-d="newC.name"]) .bar button', b => b.map(x => x.textContent.trim()));
  T('새 회원 폼 버튼 = 추가 · 추가 후 수강권 등록 · 취소', btns.join('|') === '추가|추가 후 수강권 등록|취소', btns);
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-새회원-버튼.png' });
  // 2) 추가 후 수강권 등록 → 취소
  await pg.fill('[data-d="newC.name"]', '연결취소'); await pg.selectOption('[data-d="newC.owner"]', 'step1');
  reqs = []; await pg.click('[data-act=addClientPass]');
  await pg.waitForFunction(() => PF && PF.kind === 'add', null, { timeout: 15000 }); await sleep(300);
  const a1 = await pg.evaluate(() => { const c = D.clients.find(x => x.name === '연결취소'); return { saved: !!c, owner: c && c.owner, sel: selId === (c && c._id), view, dtab, pfc: PF && PF.cid === (c && c._id), h3: [...document.querySelectorAll('h3')].map(h => h.textContent).find(t => t.includes('수강권 등록')) || '' }; });
  T('회원 먼저 저장(담당 step1) → 그 회원 상세 수강권 탭·등록 양식 자동 선택', a1.saved && a1.owner === 'step1' && a1.sel && a1.view === 'detail' && a1.dtab === 'pass' && a1.pfc && !!a1.h3, a1);
  const sigNew = await formSig();
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-추가후-등록양식.png' });
  await pg.click('[data-act=pfCancel]'); await sleep(300);
  const a2 = await pg.evaluate(() => ({ pf: PF, exists: D.clients.some(x => x.name === '연결취소'), chip: (document.querySelector('.dnopass') || {}).textContent || '', empty: document.body.innerText.includes('등록된 수강권이 없어요'), toast: document.getElementById('toast').textContent }));
  T('등록 취소 → 회원 유지·상세에 "수강권 미등록"·안내', !a2.pf && a2.exists && a2.chip === '수강권 미등록' && a2.empty && a2.toast.includes('수강권 미등록'), a2);
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-취소-수강권미등록.png' });
  await pg.click('[data-act=back]'); await sleep(300);
  T('목록 처음(진행중)에는 안 보임', !(await pg.textContent('#listTbl')).includes('연결취소'));
  await pg.selectOption('#listType', '미등록'); await sleep(200);
  const a3 = await pg.evaluate(() => { const tr = [...document.querySelectorAll('#listTbl tr.click')].find(r => r.textContent.includes('연결취소')); return { row: !!tr, chip: tr ? tr.textContent.includes('미등록') : false, all: [...document.querySelectorAll('#listTbl tr.click')].every(r => r.textContent.includes('미등록')), opt: [...document.querySelectorAll('#listType option')].map(o => o.textContent) }; });
  T('구분 "수강권 미등록" → 그 회원(미등록 칩)·미등록 회원만', a3.row && a3.chip && a3.all && a3.opt.includes('수강권 미등록'), a3);
  if (SHOT) await pg.screenshot({ path: SHOT + '/4-구분-수강권미등록.png' });
  await pg.selectOption('#listType', '진행중'); await sleep(100);
  // 3) 추가 후 수강권 등록 → 저장 → 목록·수강권 메뉴 반영
  await pg.click('[data-act=toggleAdd].big'); await sleep(100);
  await pg.fill('[data-d="newC.name"]', '연결등록'); await pg.click('[data-act=addClientPass]');
  await pg.waitForFunction(() => PF && PF.kind === 'add', null, { timeout: 15000 }); await sleep(300);
  await pg.fill('[data-pf=regular]', '10'); await pg.fill('[data-pf=cost]', '600000'); await pg.check('[data-pp="0.method"][value="카드"]'); await sleep(150);
  T('결제수단 고르면 금액 자동(결제금액)', await pg.evaluate(() => PF.pays[0].amount === '600000'), await pg.evaluate(() => PF.pays[0]));
  await pg.fill('[data-pp="0.amount"]', '400,000'); await pg.click('[data-act=pfPayAdd]'); await sleep(100); await pg.check('[data-pp="1.method"][value="현금"]'); await sleep(150);
  T('  고친 금액 그대로·추가 수단 = 남은 금액', await pg.evaluate(() => PF.pays[0].amount === '400000' && PF.pays[1].amount === '200000'), await pg.evaluate(() => PF.pays));
  await pg.check('[data-pp="0.method"][value="계좌이체"]'); await sleep(100);
  T('  이미 적은 줄은 수단 바꿔도 금액 그대로', await pg.evaluate(() => PF.pays[0].amount === '400000'));
  await pg.fill('[data-pf=cost]', '700,000'); await sleep(150);
  T('  결제금액 바꾸면 자동 줄만 다시 맞춤(화면 칸도)', await pg.evaluate(() => PF.pays[0].amount === '400000' && PF.pays[1].amount === '300000' && document.querySelector('[data-pp="1.amount"]').value === '300,000'));
  await pg.click('[data-act=pfPayDel][data-n="1"]'); await sleep(150);
  T('  자동 줄 지우면 직접 적은 줄은 그대로', await pg.evaluate(() => PF.pays.length === 1 && PF.pays[0].amount === '400000'), await pg.evaluate(() => PF.pays));
  await pg.fill('[data-pf=cost]', '600,000'); await sleep(100);
  await pg.fill('[data-pp="0.amount"]', '600,000'); await sleep(100);
  reqs = []; await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=수강권을 등록했어요', { timeout: 15000 }); await sleep(400);
  const b1 = await pg.evaluate(() => { const c = D.clients.find(x => x.name === '연결등록'), p = PX.passes.filter(x => x.clientId === c._id); return { n: p.length, reg: p[0] && p[0].regular, st: memberState(c), end: p[0] && pEnd(p[0]) }; });
  T('저장 → 수강권 1개(10회)·회원 상태 진행중', b1.n === 1 && b1.reg === 10 && b1.st === '진행중', b1);
  T('  서버 요청 = 수강권 등록 1번(부분 동기화)', reqs.filter(x => x === 'tpass').length === 1, reqs);
  await pg.click('[data-act=back]'); await sleep(300);
  const b2 = await pg.evaluate(e => { const tr = [...document.querySelectorAll('#listTbl tr.click')].find(r => r.textContent.includes('연결등록')); return tr ? tr.innerText : ''; }, b1.end);
  T('회원 목록(진행중)에 바로 보임 · 잔여 10회 · 만료일', b2.includes('잔여 10회') && b2.includes(b1.end.slice(5).replace('-', '/')), b2);
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl'); await sleep(200);
  const b3 = await pg.evaluate(() => { const id = D.clients.find(x => x.name === '연결등록')._id, tr = document.querySelector(`#phTbl tr[data-id="${id}"]`); return tr ? tr.innerText : ''; });
  T('수강권 메뉴 목록에도 바로 보임(PT 10회)', b3.includes('10회'), b3);
  // 4) 수강권 메뉴 ＋ 수강권 등록 = 같은 양식
  await pg.click('[data-act=phPickOpen]'); await pg.fill('#phPickQ', '연결취소'); await sleep(150);
  await pg.click('#phPickL [data-act=phPick]'); await pg.waitForFunction(() => PF && PF.kind === 'add', null, { timeout: 10000 }); await sleep(200);
  const sigMenu = await formSig();
  T('수강권 메뉴 ＋ 수강권 등록 = 같은 등록 양식(항목 같음)', sigMenu.keys === sigNew.keys, { menu: sigMenu.keys, add: sigNew.keys });
  await pg.click('[data-act=pfCancel]'); await sleep(150);
  // 5) 상담 회원 전환 → 같은 등록 양식
  await pg.click('#tabs [data-v=list]'); await sleep(200); await pg.click('.modetabs [data-v=lead]'); await sleep(100);
  await pg.click('[data-act=leadAdd]'); await sleep(100);
  await pg.fill('[data-lf=full]', '전환등록'); await pg.selectOption('[data-lf=owner]', 'staff2'); await pg.fill('[data-lf=body]', '체험 후 등록 희망');
  await pg.click('[data-act=leadSave]'); await pg.waitForFunction(() => !leadBusy && PX.leads.some(l => l.name === '전환등록'), null, { timeout: 15000 }); await sleep(300);
  const lid = await pg.evaluate(() => PX.leads.find(l => l.name === '전환등록')._id);
  await pg.click(`[data-act=leadConv][data-id="${lid}"]`); await sleep(150);
  T('전환 안내: 바로 수강권 등록 화면', (await pg.textContent('.lform')).includes('바로 수강권 등록 화면이 열려요'));
  await pg.click('[data-act=leadConvGo]'); await pg.waitForFunction(() => PF && PF.kind === 'add', null, { timeout: 15000 }); await sleep(300);
  const c1 = await pg.evaluate(id => { const l = PX.leads.find(x => x._id === id), c = D.clients.find(x => x._id === l.clientId); return { cid: !!l.clientId, owner: c && c.owner, sel: selId === l.clientId, pfc: PF.cid === l.clientId, dtab, from: PF.fromNew }; }, lid);
  T('전환 → 그 회원 수강권 등록 양식 자동 선택(담당 staff2)', c1.cid && c1.owner === 'staff2' && c1.sel && c1.pfc && c1.dtab === 'pass' && c1.from === 'convert', c1);
  T('  같은 등록 양식', (await formSig()).keys === sigNew.keys);
  if (SHOT) await pg.screenshot({ path: SHOT + '/5-전환후-등록양식.png' });
  await pg.click('[data-act=pfCancel]'); await sleep(200);
  T('  취소해도 수강 회원 유지·수강권 미등록', await pg.evaluate(() => { const c = D.clients.find(x => x.name === '전환등록'); return !!c && memberState(c) === '미등록' && !!document.querySelector('.dnopass'); }));
  // 6) 강사: 본인 회원으로 추가 → 등록 양식 / 다른 강사에게 전환 → 예전처럼 목록
  const p2 = await br.newPage({ viewport: { width: 1440, height: 1000 } }); p2.on('pageerror', e => errs.push(e.message)); p2.on('dialog', d => d.accept());
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'step1PW1'); await p2.click('[data-act=login]'); await p2.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1200);
  await p2.click('[data-act=toggleAdd].big'); await p2.fill('[data-d="newC.name"]', '강사연결'); await p2.click('[data-act=addClientPass]');
  await p2.waitForFunction(() => PF && PF.kind === 'add', null, { timeout: 15000 });
  T('강사: 추가 후 수강권 등록 → 본인 회원 등록 양식', await p2.evaluate(() => { const c = D.clients.find(x => x.name === '강사연결'); return c && c.owner === ME.slot && PF.cid === c._id; }));
  await p2.click('[data-act=pfCancel]'); await sleep(150);
  await p2.click('[data-act=back]'); await sleep(200); await p2.click('.modetabs [data-v=lead]'); await p2.click('[data-act=leadAdd]'); await sleep(100);
  await p2.fill('[data-lf=full]', '넘김상담'); await p2.fill('[data-lf=body]', '다른 강사 담당'); await p2.click('[data-act=leadSave]');
  await p2.waitForFunction(() => !leadBusy && PX.leads.some(l => l.name === '넘김상담'), null, { timeout: 15000 }); await sleep(300);
  const l2 = await p2.evaluate(() => PX.leads.find(l => l.name === '넘김상담')._id);
  await p2.click(`[data-act=leadConv][data-id="${l2}"]`); await sleep(100); await p2.selectOption('[data-lf=owner]', 'staff2');
  await p2.click('[data-act=leadConvGo]'); await p2.waitForFunction(() => !leadBusy && listMode === 'member', null, { timeout: 15000 }); await sleep(300);
  T('강사: 다른 강사에게 전환 → 등록 양식 없이 목록(권한 그대로)', await p2.evaluate(() => !PF && view === 'list'));
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
