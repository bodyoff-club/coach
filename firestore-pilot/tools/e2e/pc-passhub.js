// 수강권 페이지 개편 (12-21 진우님 시안): 제목·[수강권 현황 | 🔒 매출현황] 탭·＋ 수강권 등록(회원 고르기 → 기존 등록 화면)
//   · 차콜 현황 카드 5개(누르면 그 회원만, 다시 누르면 전체, 선택만 버터옐로우) · 대표 알림 한 줄(미확인 건수·종류, 펼치면 예전 알림 표)
//   · 이름 검색·담당 강사·상태·재등록 확인 필요·정렬(만료일·잔여·이름) — 서버 요청 0 · 표 8칸 · 줄 누르면 오른쪽 상세 패널(전체 수강권·관리 버튼·변경 이력)
//   · 매출현황: 대표만, 열 때마다 비밀번호(인증 전 tsales 요청 0), 떠나면 잠김 · 강사 화면: 매출 탭·대표 알림 없음, 본인 회원만
// 사용: PROJ=demo-ph<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-passhub.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const A = r => api('adminPW1', r);
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } });
  pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('dialog', d => d.accept());
  const reqs = []; pg.on('request', r => { if (r.url().includes('/api')) reqs.push(r.postData() || ''); });
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const td = await pg.evaluate(() => todayISO());
  // 준비: 만료 임박(3일 뒤) · 잔여 3회 이하(다음 없음 → 재등록 확인 필요 / 다음 있음) · 홀딩 · 이용 예정만
  const np = (cid, rid, d) => A({ op: 'tpass', act: 'add', clientId: cid, reqId: rid, data: Object.assign({ type: 'new', regular: 10, service: 0, cost: 500000, paid: td, payments: [{ method: '카드', amount: 500000 }], startMode: 'date' }, d) });
  const all0 = await A({ op: 'tall', full: true }), old = id => all0.passes.filter(p => p.clientId === id).map(p => p._id);
  const wipe = async id => { for (const pid of old(id)) { const q = { op: 'tpass', act: 'del', clientId: id, id: pid, reason: '시험 준비' }, x = await A(q); if (x.error === 'HAS_LESSONS') await A(Object.assign(q, { confirm: x.lessons.length })); } };
  for (const id of ['p02', 'p03', 'p05', 'p06', 'p07']) await wipe(id);
  const r = [
    await np('p02', 'ph-1', { start: add(td, -60), end: add(td, 3) }),                        // 만료 임박 D-3, 잔여 10
    await np('p03', 'ph-2', { regular: 3, cost: 150000, payments: [{ method: '카드', amount: 150000 }], start: add(td, -10), end: add(td, 50) }),   // 잔여 3 · 다음 없음
    await np('p05', 'ph-3', { regular: 2, service: 1, cost: 100000, payments: [{ method: '카드', amount: 100000 }], start: add(td, -10), end: add(td, 50) }),
    await np('p05', 'ph-4', { regular: 20, cost: 1000000, payments: [{ method: '카드', amount: 1000000 }], startMode: 'after', days: 120, start: '', end: '' }),   // 잔여 3(유료2·서비스1) + 다음 PT 20회
    await np('p06', 'ph-5', { start: add(td, -5), end: add(td, 80) }),
    await np('p07', 'ph-6', { start: add(td, 4), end: add(td, 70) })                              // 이용 예정만
  ];
  const h = await A({ op: 'tpass', act: 'hold', clientId: 'p06', id: r[4].id, until: add(td, 6), reason: '여행' });
  t('준비: 수강권 6개·홀딩', r.every(x => x.ok) && h.ok, [r, h]);
  await pg.evaluate(async () => { await teamLoad(); renderAll(); });
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  // 1. 상단
  const head = await pg.evaluate(() => { const h2 = document.querySelector('.dsh h2'); const cs = getComputedStyle(h2); return { txt: h2.textContent, fs: cs.fontSize, fw: cs.fontWeight, tabs: document.querySelectorAll('[data-act=phTab]').length, reg: (document.querySelector('[data-act=phPickOpen]') || {}).textContent, lead: !!document.querySelector('#main p.lead') }; });
  await pg.click('#tabs [data-v=list]'); const lh = await pg.evaluate(() => { const cs = getComputedStyle(document.querySelector('.dsh h2')); return [cs.fontSize, cs.fontWeight]; }); await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  t('제목 = 회원관리와 같은 크기·굵기', head.txt === '수강권' && head.fs === lh[0] && head.fw === lh[1], [head, lh]);
  t('수강권 페이지: 전환 탭 없음 · ＋ 수강권 등록 · 설명 문구 없음', head.tabs === 0 && /수강권 등록/.test(head.reg) && !head.lead && !(await pg.$('#salesPin')), head);
  await pg.click('[data-act=phHelp]'); t('도움말(?)에 예전 설명', (await pg.textContent('#phHelp')).includes('소진 후 자동 시작')); await pg.click('[data-act=phHelp]');
  // 2. 카드 = 화면 밖에서 따로 센 값
  const exp = await pg.evaluate(() => { const td = todayISO(), L = D.clients.filter(c => !c.heldAsLead), o = { use: 0, soon: 0, low: 0, hold: 0, up: 0, re: [] };
    L.forEach(c => { const ps = PX.passes.filter(p => p.clientId === c._id), st = p => p.usage.state, live = ps.filter(p => ['이용 중', '홀딩 중'].includes(st(p))).sort((a, b) => a.usage.aEnd.localeCompare(b.usage.aEnd)), up = ps.filter(p => st(p) === '예정');
      const cur = live[0]; if (cur) { if (st(cur) === '이용 중') o.use++; else o.hold++; const dd = Math.round((Date.parse(cur.usage.aEnd) - Date.parse(td)) / 864e5); if (dd >= 0 && dd <= 7) o.soon++; if (cur.usage.left <= 3) { o.low++; if (!up.length) o.re.push(c._id); } } else if (up.length) o.up++; });
    return o; });
  const cards = async () => pg.$$eval('.phcards button', bs => bs.map(b => ({ v: b.dataset.v, l: b.querySelector('span').textContent, n: parseInt(b.querySelector('b').textContent), on: b.getAttribute('aria-pressed') === 'true', bg: getComputedStyle(b).backgroundColor, color: getComputedStyle(b.querySelector('b')).color, lc: getComputedStyle(b.querySelector('span')).color, w: Math.round(b.getBoundingClientRect().width) })));
  let C = await cards();
  t('카드 6개 순서·이름·같은 너비', C.map(c => c.l).join(',') === '이용 중,만료 임박,잔여 3회 이하,재등록 확인 필요,홀딩,이용 예정' && Math.max(...C.map(c => c.w)) - Math.min(...C.map(c => c.w)) <= 1, C.map(c => [c.l, c.w]));
  t('카드 숫자 = 기준대로 센 값', C[0].n === exp.use && C[1].n === exp.soon && C[2].n === exp.low && C[3].n === exp.re.length && C[4].n === exp.hold && C[5].n === exp.up && exp.soon >= 1 && exp.low >= 2 && exp.hold >= 1 && exp.up >= 1, { C: C.map(c => c.n), exp });
  const box = await pg.$eval('.phcards', e => { const cs = getComputedStyle(e); return { bg: cs.backgroundColor, bd: cs.borderTopWidth + ' ' + cs.borderTopColor, h: Math.round(e.getBoundingClientRect().height), sep: getComputedStyle(e.children[1], '::before').width }; });
  t('카드 밝게: 흰 배경·얇은 연회색 테두리·세로 구분선·높이 ≤ 예전 106px의 85%', box.bg === 'rgb(255, 255, 255)' && box.bd.startsWith('1px') && box.sep === '1px' && box.h <= 90 && box.h >= 70, box);
  t('카드 기본: 항목명 중간 회색·숫자 차콜, 장식 점 없음', C.every(c => !c.on && c.lc === 'rgb(119, 115, 107)' && (c.n ? c.color === 'rgb(33, 33, 36)' : true)) && !(await pg.$('.phcards .dot, .phcards svg')), C);
  const rowIds = () => pg.$$eval('#phTbl tbody tr', trs => trs.map(r => r.dataset.id));
  const n0 = (await rowIds()).length, api0 = reqs.length;
  await pg.click('.phcards [data-v=low]'); C = await cards(); let ids = await rowIds();
  t('잔여 3회 이하 누르면 그 회원만 · 연한 버터옐로우', ids.length === exp.low && ids.includes('p03') && ids.includes('p05') && C[2].on && C[2].bg === 'rgb(255, 246, 213)' && C.filter(c => c.on).length === 1, { ids, C: C[2] });
  const lowCell = await pg.$eval('#phTbl tr[data-id=p03] .phl', e => [e.textContent, getComputedStyle(e).color]);
  t('잔여 3회 이하 = 오렌지 글씨', lowCell[0] === '3회' && lowCell[1] === 'rgb(240, 138, 0)', lowCell);
  const p05 = await pg.$eval('#phTbl tr[data-id=p05]', e => e.innerText.replace(/\s+/g, ' '));
  t('잔여 = 합계 + 유료·서비스, 다음 수강권 따로 (PT 20회 · 소진 후 시작)', /3회 유료 2 · 서비스 1/.test(p05) && /PT 20회/.test(p05) && /소진 후 시작/.test(p05) && /잔여 20회/.test(p05), p05);
  t('다음 수강권 없으면 재등록 확인 필요 표시', (await pg.$eval('#phTbl tr[data-id=p03]', e => e.innerText)).includes('재등록 확인 필요'));
  await pg.click('.phcards [data-v=low]'); t('다시 누르면 전체', (await rowIds()).length === n0 && !(await cards()).some(c => c.on));
  await pg.click('.phcards [data-v=soon]'); ids = await rowIds();
  const dd = await pg.$eval('#phTbl tr[data-id=p02] .phdd', e => [e.textContent, getComputedStyle(e).backgroundColor]);
  t('만료 임박: 그 회원만 + D-3 연한 오렌지 배지', ids.includes('p02') && ids.length === exp.soon && dd[0] === 'D-3' && dd[1] === 'rgb(255, 240, 220)', { ids, dd });
  await pg.click('.phcards [data-v=hold]'); ids = await rowIds();
  const hb = await pg.$eval('#phTbl tr[data-id=p06] .phb', e => [e.textContent, getComputedStyle(e).backgroundColor]);
  t('카드 바꾸면 그 상태만(홀딩) · 연한 그레이 배지', ids.includes('p06') && ids.length === exp.hold && hb[0] === '홀딩' && hb[1] === 'rgb(239, 238, 234)', { ids, hb });
  await pg.click('.phcards [data-v=up]'); ids = await rowIds();
  t('이용 예정: p07', ids.includes('p07') && ids.length === exp.up && (await pg.$eval('#phTbl tr[data-id=p07] .phb', e => e.textContent)) === '이용 예정', ids);
  await pg.click('.phcards [data-v=up]');
  const ub = await pg.$eval('#phTbl tr[data-id=p06]', () => getComputedStyle(document.querySelector('#phTbl .phb.ok')).backgroundColor);
  t('이용 중 = 연한 그린', ub === 'rgb(227, 245, 233)', ub);
  // 4. 검색·필터·정렬
  await pg.click('.phcards [data-v=re]'); ids = await rowIds();
  t('재등록 확인 필요 카드 = 잔여 3회 이하 + 다음 없음 · 툴바엔 버튼 없음', ids.slice().sort().join() === exp.re.slice().sort().join() && ids.includes('p03') && !ids.includes('p05') && !(await pg.$('[data-act=phRe]')), { ids, re: exp.re });
  await pg.click('.phcards [data-v=re]'); t('다시 누르면 해제', (await rowIds()).length === n0);
  const z = await pg.evaluate(() => { const b = [...document.querySelectorAll('.phcards button')].find(x => parseInt(x.querySelector('b').textContent) === 0); return b ? getComputedStyle(b.querySelector('b')).color : 'none'; });
  t('0명 숫자 = 연한 회색', z === 'none' || z === 'rgb(201, 198, 191)', z);
  await pg.fill('#phQ', '회원 0 3'); ids = await rowIds(); const foc = await pg.evaluate(() => document.activeElement.id);
  await pg.fill('#phQ', '03'); const ids2 = await rowIds();
  t('이름 실시간 검색·포커스 유지', ids2.length === 1 && ids2[0] === 'p03' && foc === 'phQ', { ids, ids2, foc });
  await pg.click('#phQx');
  await pg.selectOption('#phSt', 'hold'); ids = await rowIds(); t('상태 필터: 홀딩', ids.length === exp.hold && ids.includes('p06'), ids);
  await pg.selectOption('#phSt', '');
  const step1 = await pg.evaluate(() => D.clients.filter(c => !c.heldAsLead && c.owner === 'step1').map(c => c._id).sort().join());
  await pg.selectOption('#phCoach', 'step1'); ids = await rowIds(); const C1 = await cards();
  t('담당 강사 필터 = 그 강사 회원만, 카드도 같은 범위', ids.slice().sort().join() === step1 && C1.reduce((a, c) => a + (['use', 'hold', 'up'].includes(c.v) ? c.n : 0), 0) <= ids.length, { ids, step1 });
  await pg.selectOption('#phCoach', 'all');
  const ends = await pg.evaluate(() => phRows(todayISO()).rows.filter(x => x.cur && x.end).map(x => x.end));
  t('기본 정렬 = 만료일 빠른 순', ends.join() === ends.slice().sort().join() && (await rowIds())[0] === 'p02', ends.slice(0, 5));
  await pg.selectOption('#phSort', 'left'); const lefts = await pg.evaluate(() => phRows(todayISO()).rows.filter(x => x.cur).map(x => x.u.left));
  t('잔여 횟수 적은 순', lefts.join() === lefts.slice().sort((a, b) => a - b).join() && lefts[0] <= 3, lefts.slice(0, 6));
  await pg.selectOption('#phSort', 'name'); const nm = await pg.$$eval('#phTbl tbody tr td:first-child', tds => tds.map(x => x.textContent));
  t('이름순', nm.join() === nm.slice().sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).join(), nm.slice(0, 4));
  await pg.selectOption('#phSort', 'end');
  // 머리글 클릭 정렬 (회원관리와 같은 방식)
  const hsrt = () => pg.evaluate(() => ({ sort: PH.sort, sel: document.getElementById('phSort').value, on: [...document.querySelectorAll('#phTbl th.sortth')].map(th => [th.querySelector('button').dataset.v, th.getAttribute('aria-sort'), th.querySelector('.sorti').textContent]) }));
  let H = await hsrt();
  t('정렬 머리글 = 회원명·담당 강사·상태·잔여 횟수·만료일, 지금 칸만 ▲', H.on.map(x => x[0]).join() === 'name,coach,st,left,end' && H.on.filter(x => x[1] !== 'none').length === 1 && H.on[4][2] === '▲' && H.on[0][2] === '↕', H);
  const fid = async () => pg.$$eval('#phTbl tbody tr', trs => trs.map(r => r.dataset.id));
  await pg.click('#phTbl th.sortth [data-v=end]'); H = await hsrt(); let rows = await pg.evaluate(() => phRows(todayISO()).rows.map(x => ({ e: x.cur ? x.end : null, l: x.cur ? x.u.left : null, n: x.c.name, s: x.st, co: staffName(ownerCode(x.c)) })));
  const withE = rows.filter(r => r.e).map(r => r.e), tailNull = rows.findIndex(r => !r.e) === -1 || rows.slice(rows.findIndex(r => !r.e)).every(r => !r.e);
  t('만료일 다시 누르면 늦은 순 ▼ · 드롭다운 같은 값 · 값 없는 줄 끝', H.sort === 'end_d' && H.sel === 'end_d' && H.on[4][2] === '▼' && withE.join() === withE.slice().sort().reverse().join() && tailNull, { H, withE: withE.slice(0, 5) });
  await pg.click('#phTbl th.sortth [data-v=left]'); H = await hsrt(); rows = await pg.evaluate(() => phRows(todayISO()).rows.map(x => x.cur ? x.u.left : null));
  const L1 = rows.filter(x => x !== null);
  t('잔여 횟수: 처음 누르면 적은 순 ▲, 값 없는 줄 끝', H.sort === 'left' && H.sel === 'left' && L1.join() === L1.slice().sort((a, b) => a - b).join() && rows.slice(rows.indexOf(null) < 0 ? rows.length : rows.indexOf(null)).every(x => x === null), { H, rows: rows.slice(0, 8) });
  await pg.click('#phTbl th.sortth [data-v=left]'); rows = await pg.evaluate(() => phRows(todayISO()).rows.map(x => x.cur ? x.u.left : null)); const L2 = rows.filter(x => x !== null);
  t('잔여 횟수 다시 = 많은 순, 값 없는 줄 그래도 끝', L2.join() === L2.slice().sort((a, b) => b - a).join() && rows.slice(rows.indexOf(null) < 0 ? rows.length : rows.indexOf(null)).every(x => x === null), rows.slice(0, 8));
  await pg.click('#phTbl th.sortth [data-v=name]'); let N = await pg.$$eval('#phTbl tbody tr td:first-child', x => x.map(e => e.textContent));
  await pg.click('#phTbl th.sortth [data-v=name]'); let N2 = await pg.$$eval('#phTbl tbody tr td:first-child', x => x.map(e => e.textContent));
  t('회원명 가나다 ↔ 역순', N.join() === N.slice().sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).join() && N2.join() === N.slice().reverse().join(), [N.slice(0, 3), N2.slice(0, 3)]);
  await pg.click('#phTbl th.sortth [data-v=coach]'); rows = await pg.evaluate(() => phRows(todayISO()).rows.map(x => staffName(ownerCode(x.c))));
  t('담당 강사순', rows.join() === rows.slice().sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).join() && (await hsrt()).sel === 'coach', rows.slice(0, 6));
  await pg.click('#phTbl th.sortth [data-v=st]'); rows = await pg.evaluate(() => phRows(todayISO()).rows.map(x => PH_ST_ORD[x.st]));
  t('상태순 (이용 중 → 홀딩 → 이용 예정 → 만료·종료 → 미등록)', rows.join() === rows.slice().sort((a, b) => a - b).join() && rows[0] === 0, rows);
  await pg.click('.phcards [data-v=low]'); await pg.click('#phTbl th.sortth [data-v=left]'); const keepF = await pg.evaluate(() => ({ card: PH.card, n: document.querySelectorAll('#phTbl tbody tr').length }));
  t('정렬해도 카드 필터 유지', keepF.card === 'low' && keepF.n === exp.low, keepF); await pg.click('.phcards [data-v=low]');
  await pg.selectOption('#phSort', 'end');
  t('검색·필터·정렬·카드 중 서버 요청 0', reqs.length === api0, reqs.slice(api0));
  const th = await pg.$$eval('#phTbl thead th', x => x.map(e => e.textContent.replace(/[↕▲▼]/g, '').trim()));
  t('표 머리글 순서', th.join('|') === '회원명|담당 강사|상태|수강권|잔여 횟수|만료일|다음 수강권|상세', th);
  // 3. 대표 알림 한 줄
  const nb = await pg.evaluate(() => { const b = document.querySelector('.phnbar'); return { txt: b.innerText.replace(/\s+/g, ' '), exp: b.getAttribute('aria-expanded'), panel: !!document.getElementById('noticePanel'), h: b.getBoundingClientRect().height }; });
  t('대표 알림 기본 = 한 줄(미확인 N건 · 종류) · 펼쳐보기', nb.exp === 'false' && !nb.panel && /미확인 \d+건/.test(nb.txt) && /수강권 등록 \d+건/.test(nb.txt) && nb.txt.includes('펼쳐보기') && nb.h < 70, nb);
  await pg.click('[data-act=phNote]'); await pg.waitForSelector('#noticePanel');
  t('펼쳐보기 → 예전 알림 표(확인·모두 확인·전체 보기)', await pg.locator('#noticePanel [data-act=noticeCheck]').count() > 0 && await pg.locator('[data-act=noticeCheckAll]').count() === 1 && await pg.locator('[data-act=noticeAll]').count() === 1);
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-대표-알림-펼침.png', fullPage: false });
  await pg.click('#noticePanel [data-act=noticeCheck] >> nth=0'); await pg.waitForSelector('text=확인했어요');
  t('개별 확인 뒤 건수 줄어듦', /미확인 \d+건|확인할 알림이 없어요/.test(await pg.textContent('.phnbar')));
  await pg.click('[data-act=phNote]');
  // 5. 상세 패널
  await pg.click('#phTbl tr[data-id=p05]'); await pg.waitForSelector('#phDetail');
  const det = await pg.evaluate(() => { const d = document.getElementById('phDetail'), r = d.getBoundingClientRect(), tb = document.getElementById('phTbl').getBoundingClientRect(); return { txt: d.innerText.replace(/\s+/g, ' '), right: r.left > tb.right - 2, cards: d.querySelectorAll('.phpc').length, btns: [...d.querySelectorAll('.phpc button')].map(b => b.dataset.act) }; });
  t('줄 누르면 오른쪽 상세 패널', det.right && det.txt.includes('가상 회원 05'), det.txt.slice(0, 100));
  t('상세: 전체 수강권·이용기간·총 잔여', det.cards === 2 && /총 잔여 23회/.test(det.txt) && det.txt.includes('유료 22 · 서비스 1') && det.txt.includes('이용기간'), det.txt.slice(0, 300));
  t('상세: 이용기간 일수(시작·만료일 포함) 표시', /~ \d{4}-\d{2}-\d{2} · 61일/.test(det.txt) && /현재 이용기간 \S+ ~ \S+ · 61일/.test(det.txt), det.txt.slice(0, 400));
  t('상세: 관리 버튼(이용내역·변경 이력·홀딩·중단·수정·삭제)', ['passHist', 'passLog', 'passHold', 'passStop', 'passEdit', 'passDel'].every(a => det.btns.includes(a)), det.btns);
  if (SHOT) await pg.screenshot({ path: SHOT + '/3-상세-패널.png' });
  await pg.click('#phDetail .phpc >> nth=0 >> [data-act=passLog]'); await pg.waitForSelector('#phDetail h3:has-text("변경 이력")');
  t('변경 이력 패널 안에서', (await pg.textContent('#phDetail')).includes('신규 등록'));
  await pg.click('#phDetail [data-act=passSelClose]');
  await pg.click('#phDetail .phpc >> nth=0 >> [data-act=passHold]'); await pg.fill('[data-pf=reason]', '출장');
  await pg.click('#phDetail [data-act=pfSave]'); await pg.waitForSelector('text=홀딩을 적용했어요');
  const hs = await pg.evaluate(() => pState(liveOf('p05')[0]));
  t('패널에서 홀딩 저장 → 표·카드 갱신', hs === '홀딩 중' && (await pg.$eval('#phTbl tr[data-id=p05] .phb', e => e.textContent)) === '홀딩', hs);
  await pg.click('#phDetail .phpc >> nth=0 >> [data-act=passHold]'); await pg.waitForSelector('text=홀딩을 해제했어요');
  await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
  t('회원 상세 버튼 → 예전 회원 수강권 탭', await pg.evaluate(() => view === 'detail' && dtab === 'pass'));
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  // 1-2. ＋ 수강권 등록
  await pg.click('[data-act=phPickOpen]'); await pg.fill('#phPickQ', '0 6');
  const pk = await pg.$$eval('#phPickL [data-act=phPick]', b => b.map(x => x.dataset.id));
  t('수강권 등록: 회원 검색', pk.length === 1 && pk[0] === 'p06' && await pg.evaluate(() => document.activeElement.id) === 'phPickQ', pk);
  await pg.click('#phPickL [data-act=phPick]'); await pg.waitForSelector('#phDetail h3:has-text("수강권 등록")');
  await pg.fill('[data-pf=regular]', '10'); await pg.fill('[data-pf=cost]', '600000'); await pg.check('[data-pp="0.method"][value="카드"]'); await pg.fill('[data-pp="0.amount"]', '600000');
  await pg.click('#phDetail [data-act=pfSave]'); await pg.waitForSelector('text=수강권을 등록했어요');
  t('회원 선택 → 기존 등록 화면 → 저장 → 다음 수강권에 표시', (await pg.$eval('#phTbl tr[data-id=p06]', e => e.innerText)).includes('PT 10회'));
  // 8. 매출현황
  const s0 = reqs.length;
  await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('.dsh h2:has-text("정산")');
  const pt = await pg.evaluate(() => ({ h2: document.querySelector('.dsh h2').textContent, tabs: [...document.querySelectorAll('.dsh .modetabs [role=tab]')].map(b => [b.textContent.trim(), b.getAttribute('aria-selected')]), lock: !!document.querySelector('[data-act=payTab][data-v=sales] svg'), cls: document.querySelector('.dsh .modetabs').className }));
  t('정산 페이지: 제목 정산 · [급여 정산 | 🔒 매출현황] 회원관리와 같은 탭 · 기본 급여 정산', pt.h2 === '정산' && pt.tabs.map(x => x.join(':')).join('|') === '급여 정산:true|매출현황:false' && pt.lock && pt.cls === 'modetabs', pt);
  await pg.click('[data-act=payTab][data-v=sales]'); await pg.waitForSelector('#salesPin');
  t('매출현황: 비밀번호 전 tsales 요청 0 · 매출 숫자 없음', !reqs.slice(s0).some(x => x.includes('tsales')) && !(await pg.textContent('#main')).includes('환불 반영 매출'));
  await pg.fill('#salesPin', 'wrong'); await pg.click('[data-act=salesOpen]'); await pg.waitForTimeout(500);
  t('틀린 비밀번호 = 안 열림', await pg.evaluate(() => !salesKey && !SALES));
  await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  t('맞으면 매출현황(이관·미결제 제외 안내 그대로)', (await pg.textContent('#main')).includes('기존 수강권 이관과 미결제'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/4-정산-매출현황.png' });
  await pg.click('[data-act=payTab][data-v=pay]'); await pg.click('[data-act=payTab][data-v=sales]');
  t('탭을 다시 열면 비밀번호 다시', await pg.locator('#salesPin').count() === 1 && await pg.evaluate(() => !SALES));
  await pg.fill('#salesPin', 'adminPW1'); await pg.click('[data-act=salesOpen]'); await pg.waitForSelector('text=환불 반영 매출');
  await pg.click('#tabs [data-v=list]'); await pg.click('#tabs [data-v=pay]');
  t('다른 메뉴 다녀오면 급여 정산 + 잠김', await pg.evaluate(() => PAYX.tab === 'pay' && !salesKey && !SALES));
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  // 4. 담당 강사 이름: 내부 계정 이름(staff1·step2) 대신 설정 이름 / 강사 N
  const nm2 = await pg.evaluate(() => { const codes = [...new Set(D.clients.map(c => ownerCode(c)).concat(PX.passes.map(p => p.coach)))].filter(Boolean); const out = codes.map(c => [c, staffName(c)]); const fake = staffName('staff9'); const txt = document.body.innerText; return { out, fake, raw: /\b(staff|step)\d\b/.test(document.querySelector('#main').innerText) }; });
  t('강사 이름: 코드가 화면에 안 나옴 · 이름 없는 계정은 강사 N', nm2.out.every(([c, n]) => n && n !== c && !/^(staff|step)\d/.test(n)) && nm2.fake === '강사 9' && !nm2.raw, nm2);
  const rawIn = [];
  for (const v of ['list', 'pass', 'sched', 'pay', 'app', 'set']) { await pg.click(`#tabs [data-v=${v}]`); await pg.waitForTimeout(700); const m = (await pg.textContent('#main')).match(/\b(staff|step)\d\b|스탭\s?\d/g); if (m) rawIn.push([v, m]); }
  t('PC 모든 페이지: 내부 계정 이름(staff1·step2·스탭2) 표시 없음', !rawIn.length, rawIn);
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  // 화면 크기
  if (SHOT) { await pg.click('[data-act=phClose]').catch(() => {}); await pg.screenshot({ path: SHOT + '/1-수강권-1440.png' }); }
  for (const w of [1180, 1024, 820, 390]) {
    await pg.setViewportSize({ width: w, height: 900 }); await pg.waitForTimeout(200);
    const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    t(`${w}px 가로 넘침 없음`, ov <= 0, ov);
    if (SHOT && (w === 1024 || w === 390)) await pg.screenshot({ path: SHOT + `/5-${w}.png` });
  }
  await pg.setViewportSize({ width: 1440, height: 1000 });
  // 강사 화면
  const p2 = await br.newPage({ viewport: { width: 1440, height: 1000 } }); p2.errs = []; p2.on('pageerror', e => p2.errs.push(e.message));
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'step1PW1'); await p2.click('[data-act=login]'); await p2.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await p2.click('#tabs [data-v=pass]'); await p2.waitForSelector('#phTbl');
  await p2.click('#tabs [data-v=pay]'); await p2.waitForSelector('.dsh h2:has-text("정산")'); const ps2 = await p2.evaluate(() => document.querySelectorAll('[data-act=payTab][data-v=sales], #salesPin').length); await p2.click('#tabs [data-v=pass]'); await p2.waitForSelector('#phTbl');
  const cv = await p2.evaluate(() => ({ sales: document.querySelectorAll('[data-act=payTab][data-v=sales]').length, note: document.querySelectorAll('.phnbar').length, coach: document.querySelectorAll('#phCoach').length, rows: [...document.querySelectorAll('#phTbl tbody tr')].map(r => r.dataset.id), mine: D.clients.filter(c => !c.heldAsLead).map(c => c._id) }));
  t('강사: 정산에 매출 탭 없음 · 대표 알림·담당 강사 필터 없음, 본인 회원만', !ps2 && !cv.sales && !cv.note && !cv.coach && cv.rows.length === cv.mine.length, cv);
  await p2.click('#phTbl tbody tr >> nth=0'); await p2.waitForSelector('#phDetail');
  const cb = await p2.$$eval('#phDetail button', b => b.map(x => x.dataset.act));
  t('강사 상세: 수정·삭제 없음(권한 그대로)', !cb.includes('passEdit') && !cb.includes('passDel') && cb.includes('passHist'), cb);
  t('오류 없음', !pg.errs.length && !p2.errs.length, [pg.errs, p2.errs]);
  console.log(`passed ${ok} failed ${bad}`);
  await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL', e); process.exit(1); });
