// [12-22 진우님] 회원 상세 컨디션·통증: 위에서 월 넘겨 보기 · 미확인 맨 위 고정 · 추이 그래프 기간 (PC·모바일 같은 코드·같은 숫자)
// PROJ=demo-cm<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/cond-month.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const B = process.env.BASE || 'http://127.0.0.1:8090', SHOT = process.env.SHOT, R = path.join(__dirname, '../../..');
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); };
const eq = (n, a, b) => T(n, JSON.stringify(a) === JSON.stringify(b), [a, b]);
/* ① 공통 코드 */
const block = f => { const m = fs.readFileSync(path.join(R, f), 'utf8').match(/\/\* MONTHLOG BEGIN[\s\S]*?\/\* MONTHLOG END \*\//); return m ? m[0].split('\n').map(l => l.trim()).join('\n') : null; };
const src = block('team/shared/monthlog.js'); for (const f of ['team/public/pc/index.html', 'team/m-src/team.js', 'team/public/m/team.js']) T('같은 코드: ' + f, block(f) === src);
const M = new Function(src + '\nreturn MLOG;')(), id = x => x, add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), days = (d, n) => Array.from({ length: n }, (_, i) => add(d, -i));
{ const l = days('2027-01-05', 400);
  eq('최근 14회 = 월·연도 경계를 넘어 14개', M.pick(l, id, '14', '2027-01-05'), days('2027-01-05', 14).reverse());
  eq('이번 달', M.pick(l, id, 'm', '2027-01-05').length, 5); eq('3개월 시작일', M.pick(l, id, '3m', '2027-01-05')[0], '2026-10-05');
  eq('3개월: 말일 보정 (5/31 → 2/28)', M.pick(days('2027-05-31', 200), id, '3m', '2027-05-31')[0], '2027-02-28'); eq('전체', M.pick(l, id, 'all', '2027-01-05').length, 400);
  const a = M.axis(M.pick(l, id, 'all', '2027-01-05'), 'all'); T('전체 축: 0~1·글자 8개 이하·연도 표시', a.pos[0] === 0 && a.pos[399] === 1 && a.ticks.length <= 8 && a.ticks.some(t => /^\d\d\.\d+월$/.test(t.t)), a.ticks);
  const H = n => days('2027-01-05', n).map((d, i) => ({ d, v: 4, s: ['뻐근함'], m: '계단에서 불편', by: 'coach', pt: 'knee-front-right' })), k3 = M.keep(H(300)), k9 = M.keep(H(1000));
  eq('통증 이력 300건 = 모두 보관(오래된 순)', [k3.length, k3[0].d, k3[299].d], [300, add('2027-01-05', -299), '2027-01-05']);
  T('통증 이력 1000건: 서버 크기 안쪽 · 처음·최근 기록 보관', JSON.stringify(k9).length < 44000 && k9.length > 300 && k9[0].d === add('2027-01-05', -999) && k9[k9.length - 1].d === '2027-01-05', [k9.length]);
  { const p = [[0, 50], [10, 20], [20, 20], [35, 80], [40, 80], [60, 10]], seg = M.smooth(p).split('C').slice(1).map(q => q.trim().split(/\s+/).map(Number)); T('곡선: 실제 점을 지나고 값 밖으로 튀지 않음', seg.length === 5 && seg.every((q, i) => q[4] === p[i + 1][0] && q[5] === p[i + 1][1] && [q[1], q[3]].every(y => y >= Math.min(p[i][1], p[i + 1][1]) - .1 && y <= Math.max(p[i][1], p[i + 1][1]) + .1)), seg); }
  eq('1건', M.axis(['2027-01-05'], 'all').pos, [.5]); }
const api = async o => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass: 'adminPW1' }, o)) })).text());
(async () => {
  let seed = null; for (let i = 0; i < 80 && !seed; i++) { seed = await fetch(B + '/seed').then(r => r.json()).catch(() => null); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), all = await api({ op: 'tall', full: true }), c = all.all.data.clients.find(x => x.owner === 'step1' && !x.heldAsLead), cid = c._id;
  /* ② 13개월치 기록 넣기 */
  const ops = [], put = (col, i, data) => ops.push({ op: 'put', col, id: i, data: Object.assign({ clientId: cid }, data) }), D0 = all.all.data;
  ['checkins', 'msgs', 'selfpain', 'pains'].forEach(k => D0[k].filter(x => x.clientId === cid).forEach(x => ops.push({ op: 'del', col: k, id: x._id })));
  const ds = days(today, 390).filter((_, i) => i % 5 !== 3), w = (i, a, b, s) => Math.round(a + b * Math.sin(i / s) + (i * 7 + s) % 3 - 1);
  ds.forEach((d, i) => put('checkins', cid + '_' + d, { date: d, sleep: w(i, 6, 2, 6), fatigue: w(i, 5, 3, 9), stress: w(i, 4, 2, 13), sleepH: 7, diet: 'p', by: 'client' }));
  const memo = [[0, 0], [1, 0], [40, 0], [45, 0], [75, 0], [2, 1], [3, 2], [38, 2], [41, 1], [100, 2], [200, 2], [320, 1]];   // [며칠 전, 0 미확인 1 확인 2 답장]
  memo.forEach(([n, s], k) => put('msgs', cid + '_' + add(today, -n), { date: add(today, -n), text: ['무릎이 조금 뻐근해요', '어제 잠을 잘 못 잤어요', '수업 시간 10분 늦을 것 같아요', '허리가 많이 편해졌어요'][k % 4], at: add(today, -n) + 'T01:00:00.000Z', read: s > 0, ...(s === 2 ? { reply: '수업 때 같이 볼게요!', replyAt: add(today, -n) + 'T05:00:00.000Z' } : {}) }));
  const rid = 'thigh_r', sp = [[0, 0], [36, 0], [4, 1], [6, 1], [50, 1], [90, 1]];
  sp.forEach(([n, s]) => put('selfpain', cid + '_' + add(today, -n), { date: add(today, -n), items: [{ r: rid, v: 4 }], seen: !!s, at: add(today, -n) + 'T01:00:00.000Z' }));
  const hist = days(today, 300).filter((_, i) => i % 6 === 2).map((d, i) => ({ d, v: Math.max(1, w(i, 4, 3, 5)), s: ['뻐근함'], m: i % 4 ? '' : '계단에서 불편', by: 'coach' })).reverse(), l = hist[hist.length - 1];
  put('pains', cid + '_' + rid, { regionId: rid, vas: l.v, symptoms: l.s, memo: l.m, updatedAt: l.d, hist });
  for (let i = 0; i < ops.length; i += 100) { const r = await api({ op: 'batch', ops: ops.slice(i, i + 100) }); if (!r.ok) throw new Error('넣기 실패 ' + JSON.stringify(r).slice(0, 300)); }
  const snap = async () => { const d = (await api({ op: 'tall', full: true })).all.data; return JSON.stringify(['checkins', 'msgs', 'selfpain', 'pains'].map(k => d[k].filter(x => x.clientId === cid).sort((a, b) => a._id < b._id ? -1 : 1))); }, s0 = await snap();
  const ym = d => d.slice(0, 4) + '년 ' + d.slice(5, 7) + '월', cnt = l => { const o = {}; l.forEach(d => { o[ym(d)] = (o[ym(d)] || 0) + 1; }); return Object.keys(o).sort().reverse().map(k => [k, o[k]]); };
  const want = { day: cnt(ds), memo: cnt(memo.map(m => add(today, -m[0]))), wait: Object.fromEntries(cnt(memo.filter(m => !m[1]).map(m => add(today, -m[0])))), pain: cnt(hist.map(h => h.d)) };
  const br = await chromium.launch(), errs = [];
  const shot = async (p, n, g) => { if (SHOT && g) return p.locator('[data-mlgc=cond]').locator('xpath=..').screenshot({ path: `${SHOT}/${n}.png` }); if (SHOT) await p.evaluate(() => scrollTo(0, 0)); if (SHOT) await p.screenshot({ path: `${SHOT}/${n}.png`, fullPage: true, style: 'body>nav,#app nav,body>div[style*="99999"]{display:none!important}' }); };
  const G = k => `[data-mlgp^="${k}|"]`, monthNow = (p, k) => p.textContent(G(k) + ' .mlgP label b');
  const opts = (p, k) => p.$$eval(G(k) + ' option', a => a.map(o => { const m = o.textContent.match(/^(\d+년 \d+월)(?: · 미확인 (\d+))?$/); return [m[1], +(m[2] || 0)]; }));
  const count = (p, k, t) => p.$eval(G(k), (g, t) => { const h = [...g.querySelectorAll('h2,h3')].find(x => x.textContent.trim().startsWith(t) || x.textContent.includes(' ' + t + ' ')); return h ? +h.textContent.match(/(\d+)[건일]/)[1] : 0; }, t);
  // ‹ 로 끝까지 넘기며 달마다 건수 확인 → › 로 최근 달까지
  const walk = async (p, who, k, lists) => {
    const got = {}, ms = []; lists.forEach(l => { got[l[0]] = []; });
    for (let i = 0; i < 20; i++) { const y = await monthNow(p, k); ms.push(y); for (const l of lists) { const n = await count(p, k, l[0]); if (n) got[l[0]].push([y, n]); } const b = p.locator(G(k) + ' .mlgP button').first(); if (await b.isDisabled()) break; await b.click(); }
    lists.forEach(l => eq(`${who} ${l[0]} 달마다 건수`, got[l[0]], l[1])); eq(`${who} 넘긴 달 = 기록이 있는 달 전부`, ms, (await opts(p, k)).map(x => x[0]));
    for (let i = 0; i < 20 && !(await p.locator(G(k) + ' .mlgP button').last().isDisabled()); i++) await p.locator(G(k) + ' .mlgP button').last().click(); eq(`${who} › 로 최근 달`, await monthNow(p, k), ms[0]);
  };
  const ranges = async (p, who, sel, n) => { const get = () => p.$eval(sel + ' svg[aria-label*="그래프"]', s => +((s.getAttribute('aria-label').match(/(\d+)회/) || [])[1] || s.querySelectorAll('circle').length)).catch(() => 0);
    eq(`${who} 기간 처음 = 최근 14회`, [await p.$eval(sel + ' [aria-pressed=true]', e => e.textContent), await get()], ['최근 14회', 14]);
    for (const [k, v] of n) { await p.click(`${sel} [data-mlgr="${k}"]`); if (v !== null) eq(`${who} 기간 ${k}`, await get(), v); } };
  // 지표 칩: 켠 선만 · 1개일 때만 그라데이션 · 칩 색 = 선 색 · 말풍선 값 = 기록
  const chips = async (p, who, name) => {
    const st = () => p.$eval('[data-mlgc=cond]', c => ({ on: [...c.querySelectorAll('[data-mlgm][aria-pressed=true]')].map(b => b.dataset.mlgm), line: [...c.querySelectorAll('[data-line]')].map(l => l.dataset.line), area: c.querySelectorAll('[data-area]').length })), hit = k => p.click(`[data-mlgc=cond] [data-mlgm="${k}"]`), A = ['sleep', 'fatigue', 'stress'];
    await hit('fatigue'); await hit('fatigue'); eq(`${who} 처음 = 3개·그라데이션 없음`, await st(), { on: A, line: A, area: 0 });
    eq(`${who} 칩 색 = 선 색`, await p.$$eval('[data-mlgc=cond] [data-line]', a => a.map(l => { const b = document.querySelector(`[data-mlgm=${l.dataset.line}]`), c = getComputedStyle(l).stroke; return c === getComputedStyle(b).borderTopColor && c === getComputedStyle(b.querySelector('i')).backgroundColor ? l.getAttribute('stroke') : 'X'; })), ['#38BDF8', '#A855F7', '#F59E0B']);
    const last = ds.slice(0, 14).reverse(), g = await p.locator('[data-mlgv] svg').boundingBox(), x = await p.$eval('[data-mlgv] svg', s => s.querySelectorAll('circle')[4].getBoundingClientRect().x + s.querySelectorAll('circle')[4].getBoundingClientRect().width / 2);
    const j = ds.indexOf(last[4]); await p.mouse.move(x + 3, g.y + g.height / 2);
    eq(`${who} 말풍선 = 그날 기록`, [await p.$$eval('.mlgTip em', a => a.map(e => +e.textContent)), (await p.textContent('.mlgTip b')).slice(0, 8)], [[w(j, 6, 2, 6), w(j, 5, 3, 9), w(j, 4, 2, 13)], last[4].slice(2).replace(/-/g, '.')]);
    await shot(p, name + '-3개', 1); T(`${who} 말풍선이 그래프 안`, await p.$eval('.mlgTip', t => { const a = t.getBoundingClientRect(), b = t.parentNode.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; }));
    eq(`${who} 마커 링 = 값 위치(3개)`, await p.$$eval('.mlgRing', a => a.map(c => c.getAttribute('stroke'))), ['#38BDF8', '#A855F7', '#F59E0B']); eq(`${who} Y축 눈금`, (await p.$$eval('.mlgV svg > text[text-anchor=end]', a => a.map(e => +e.textContent))), [0, 2, 4, 6, 8, 10]);
    T(`${who} 칩은 그래프 아래 · 전체 보기 오른쪽 끝`, await p.$eval('[data-mlgc=cond]', c => { const b = s => c.querySelector(s).getBoundingClientRect(), k = b('.mlgK'); return k.top >= b('.mlgV').bottom && Math.abs(b('.mlgAll').right - k.right) < 2 && Math.abs(b('.mlgAll').top - b('[data-mlgm]').top) < 2; }));
    await hit('stress'); eq(`${who} 2개·그라데이션 없음`, await st(), { on: ['sleep', 'fatigue'], line: ['sleep', 'fatigue'], area: 0 }); await hit('fatigue'); eq(`${who} 1개 = 그라데이션`, await st(), { on: ['sleep'], line: ['sleep'], area: 1 }); await shot(p, name + '-1개', 1);
    await p.click('[data-mlgr="m"]'); eq(`${who} 기간을 바꿔도 고른 지표 유지`, (await st()).on, ['sleep']); await p.click('[data-mlgr="14"]');
    await hit('sleep'); T(`${who} 모두 끄면 안내`, (await st()).line.length === 0 && await p.isVisible('.mlgNo')); await hit(''); eq(`${who} 전체 보기`, await st(), { on: A, line: A, area: 0 }); await p.mouse.move(1, 1);
  };
  const from3 = M.pick(ds, id, '3m', today).length, inM = ds.filter(d => d.slice(0, 7) === today.slice(0, 7)).length;
  /* ③ PC */
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }); pg.on('pageerror', e => errs.push('PC ' + e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'step1PW1'); await pg.click('[data-act=login]'); await pg.waitForSelector('#listTbl', { timeout: 20000 });
  await pg.evaluate(i => openClient(i, 'cond'), cid); await pg.waitForFunction(i => !LITE || DETAIL.includes(i), cid, { timeout: 15000 }); await pg.waitForTimeout(300);
  await fetch(B + '/log');
  eq('PC 처음 = 가장 최근 달', await monthNow(pg, 'cond'), want.day[0][0]); eq('PC 그 달 날짜만 그림', await pg.$$eval(G('cond') + ' details[style]', a => a.length), want.day[0][1]);
  eq('PC 달 고르기에 미확인 표시', (await opts(pg, 'cond')).filter(x => x[1]), Object.entries(want.wait));
  eq('PC 미확인 메모 3건 위 고정 + 나머지 접힘', [await pg.$$eval('.panel:not(.mlgG *) > [data-memo]', a => a.length), await pg.textContent('[data-mlg^="memonew|"] .mlgN')], [3, '2건']);
  await shot(pg, '1-PC-컨디션');
  await chips(pg, 'PC 지표', '8-PC-추이');
  await ranges(pg, 'PC 컨디션', '[data-mlgc=cond]', [['m', inM], ['3m', from3], ['all', ds.length]]); await shot(pg, '2-PC-컨디션-전체기간');
  await walk(pg, 'PC', 'cond', [['날짜별 기록', want.day], ['회원 메모', want.memo]]);
  await pg.click('[data-mlgr="3m"]'); await pg.selectOption(G('cond') + ' select', want.day[2][0].replace(/(\d+)년 (\d+)월/, '$1-$2')); eq('PC 달 바로 고르기', await monthNow(pg, 'cond'), want.day[2][0]); await shot(pg, '2b-PC-다른달');
  await pg.evaluate(() => renderAll()); T('PC 다시 그려도 고른 달·기간 유지', await monthNow(pg, 'cond') === want.day[2][0] && await pg.textContent('[data-mlgc=cond] [aria-pressed=true]') === '3개월');
  await pg.click('.dtabs [data-t=pain]'); await pg.waitForTimeout(150);
  const spW = cnt(sp.map(x => add(today, -x[0]))); await walk(pg, 'PC', 'pain', [['고객이 알린 통증 기록', spW], ['기록', want.pain]].map(x => x[0] === '기록' ? ['오른쪽 허벅지(앞) 기록', x[1]] : x));
  eq('PC 새 통증 위 고정', await pg.$$eval('[data-act=spImport]', a => a.length), 2); await shot(pg, '3-PC-통증');
  await ranges(pg, 'PC 통증', '[data-mlgc=pain]', [['3m', null], ['all', null]]); await shot(pg, '4-PC-통증-전체기간');
  await pg.setViewportSize({ width: 820, height: 1100 }); T('PC 패드 세로 넘침 없음', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await pg.setViewportSize({ width: 1440, height: 1000 });
  T('PC 달·기간 바꾸기에 저장 요청 없음', !(await (await fetch(B + '/log')).json()).some(x => /batch|put|patch|del|tmemo/.test(x.op)));
  /* ④ 모바일 */
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 2 : 1 }); m.on('pageerror', e => errs.push('모바일 ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(700);
  await m.click('nav button:has-text("회원")');   // 실제로 눌러야 상세(전체 기록) 받기가 연결돼요 (delta.js)
  await m.evaluate(i => { openMember(TEAM.cIdx[i]); tab(0); }, cid); await m.waitForFunction(n => document.querySelectorAll('[data-mlgp^="cond|"] option').length === n, want.day.length, { timeout: 15000 }).catch(() => {});
  await fetch(B + '/log');
  eq('모바일 처음 = 가장 최근 달', await monthNow(m, 'cond'), want.day[0][0]); eq('모바일 달 고르기에 미확인 표시', (await opts(m, 'cond')).filter(x => x[1]), Object.entries(want.wait)); await walk(m, '모바일', 'cond', [['날짜별 기록', want.day], ['회원 메모', want.memo]]);
  eq('모바일 미확인 메모 고정', [await m.$$eval('main > [data-memo]', a => a.length), await m.textContent('[data-mlg^="memonew|"] .mlgN')], [3, '2건']); await shot(m, '5-모바일-컨디션');
  await chips(m, '모바일 지표', '9-모바일-추이');
  await ranges(m, '모바일 컨디션', '[data-mlgc=cond]', [['m', inM], ['all', ds.length], ['3m', from3]]);
  T('모바일 가로 넘침 없음', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (SHOT) await m.screenshot({ path: SHOT + '/6-모바일-3개월.png' });
  await m.evaluate(() => tab(2)); await m.waitForTimeout(150);
  const both = cnt(hist.map(h => h.d).concat(sp.filter(x => !x[1]).map(x => add(today, -x[0])))); await walk(m, '모바일 통증', 'pain', [['기록', both]]); eq('모바일 확인 전 통증 = 모두 버튼 있음', await m.$$eval('main button', a => a.filter(b => b.textContent === '확인만').length), 2); await shot(m, '7-모바일-통증');
  await ranges(m, '모바일 통증', '[data-mlgc=pain]', [['all', hist.length], ['14', 14]]);
  for (const vw of [320, 360, 375, 393]) { await m.setViewportSize({ width: vw, height: 780 }); await m.evaluate(() => tab(0)); T(`모바일 ${vw} 지표 칩 넘침 없음`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.mlgK button')].every(b => b.getBoundingClientRect().right <= b.closest('.chartbox').getBoundingClientRect().right) && [...document.querySelectorAll('.mlgV text')].every(t => t.getBoundingClientRect().right <= t.closest('svg').getBoundingClientRect().right + 1))); }
  await m.evaluate(() => tab(2));
  for (const vw of [360, 375]) { await m.setViewportSize({ width: vw, height: 780 }); T(`모바일 ${vw} 넘침 없음`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.mlgR')].every(e => e.scrollWidth <= e.clientWidth))); }
  T('모바일 달·기간 바꾸기에 저장 요청 없음', !(await (await fetch(B + '/log')).json()).some(x => /batch|put|patch|del|tmemo/.test(x.op)));
  T('보기만 한 뒤 기록 그대로', await snap() === s0);
  /* ⑤ 고정 메모에서 바로 확인·답장 → 월 묶음으로 */
  await m.setViewportSize({ width: 393, height: 852 }); await m.evaluate(() => tab(0)); await m.click('main > [data-memo] .btn.ok >> nth=0'); await m.waitForFunction(() => !document.querySelector('[data-mlg^="memonew|"] .mlgN') || document.querySelector('[data-mlg^="memonew|"] .mlgN').textContent === '1건', null, { timeout: 8000 });
  T('모바일 상세에서 확인 → 미확인 4건', (await opts(m, 'cond')).reduce((a, x) => a + x[1], 0) === 4);
  await pg.click('.dtabs [data-t=cond]'); await pg.waitForFunction(() => { const e = document.querySelector('[data-mlg^="memonew|"] .mlgN'); return e && e.textContent === '1건'; }, null, { timeout: 30000 }); T('PC 자동 반영', true);
  await pg.fill('.panel:not(.mlgG *) > [data-memo] textarea >> nth=0', '확인했어요. 내일 봬요'); await pg.click('.panel:not(.mlgG *) > [data-memo] [data-act=memoReply] >> nth=0'); await pg.waitForFunction(() => document.querySelectorAll('.panel:not(.mlgG *) > [data-memo]').length === 3 && !document.querySelector('[data-mlg^="memonew|"]'), null, { timeout: 8000 });
  T('PC 고정 메모 답장 → 미확인 3건', (await opts(pg, 'cond')).reduce((a, x) => a + x[1], 0) === 3); await pg.selectOption(G('cond') + ' select', today.slice(0, 7)); eq('PC 그 달 메모 건수 그대로', await count(pg, 'cond', '회원 메모'), want.memo[0][1]);
  const pick = s => JSON.parse(s), s1 = pick(await snap()), a0 = pick(s0); T('컨디션·통증 기록은 끝까지 그대로', JSON.stringify([s1[0], s1[2], s1[3]]) === JSON.stringify([a0[0], a0[2], a0[3]]));
  /* ⑥ 통증 이력 200건 넘게 쌓인 부위에 새로 저장 → 처음 기록까지 그대로 */
  const old = days(add(today, -1), 200).map((d, i) => ({ d, v: 3 + i % 4, s: ['뻐근함'], m: i === 199 ? '처음 기록' : '', by: 'coach' })).reverse(), L = old[199];
  const fill = r => api({ op: 'batch', ops: [{ op: 'put', col: 'pains', id: cid + '_' + r, data: { clientId: cid, regionId: r, vas: L.v, symptoms: L.s, memo: '', updatedAt: L.d, hist: old } }] }), got = async r => (await api({ op: 'tall', full: true })).all.data.pains.find(x => x._id === cid + '_' + r).hist;
  await fill('knee_r'); await fill('thigh_r');
  await pg.reload(); await pg.waitForSelector('#listTbl', { timeout: 20000 }); await pg.evaluate(i => openClient(i, 'pain'), cid); await pg.waitForFunction(i => !LITE || DETAIL.includes(i), cid); await pg.waitForTimeout(400);
  await pg.click('.region[data-id=knee_r]', { force: true }); await pg.click('[data-act=savePain]'); await pg.waitForTimeout(1200);
  const g1 = await got('knee_r'); T('PC 통증 저장 → 201건·처음 기록 그대로', g1.length === 201 && JSON.stringify(g1.slice(0, 200)) === JSON.stringify(old), [g1.length, g1[0]]);
  await m.evaluate(() => TEAM.reload()); await m.waitForTimeout(800); await m.evaluate(() => tab(2)); await m.click('main button:has-text("기록에 반영") >> nth=0'); await m.waitForTimeout(1500);
  const g2 = await got('thigh_r'); T('모바일 통증 반영 → 201건·처음 기록 그대로', g2.length === 201 && JSON.stringify(g2.slice(0, 200)) === JSON.stringify(old), [g2.length, g2[0]]);
  T('화면 오류 없음', !errs.length, errs); await br.close(); console.log(`\n${ok} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
