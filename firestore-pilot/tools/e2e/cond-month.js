// [12-22 진우님] 회원 상세 컨디션·통증: 월별 묶음 · 미확인 맨 위 고정 · 추이 그래프 기간 (PC·모바일 같은 코드·같은 숫자)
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
  eq('1건', M.axis(['2027-01-05'], 'all').pos, [.5]); }
const api = async o => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass: 'adminPW1' }, o)) })).text());
(async () => {
  let seed = null; for (let i = 0; i < 80 && !seed; i++) { seed = await fetch(B + '/seed').then(r => r.json()).catch(() => null); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), all = await api({ op: 'tall', full: true }), c = all.all.data.clients.find(x => x.owner === 'step1' && !x.heldAsLead), cid = c._id;
  /* ② 13개월치 기록 넣기 */
  const ops = [], put = (col, i, data) => ops.push({ op: 'put', col, id: i, data: Object.assign({ clientId: cid }, data) }), D0 = all.all.data;
  ['checkins', 'msgs', 'selfpain', 'pains'].forEach(k => D0[k].filter(x => x.clientId === cid).forEach(x => ops.push({ op: 'del', col: k, id: x._id })));
  const ds = days(today, 390).filter((_, i) => i % 5 !== 3), w = (i, a, b, s) => Math.round(a + b * Math.sin(i / s));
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
  const shot = async (p, n) => { if (SHOT) await p.evaluate(() => scrollTo(0, 0)); if (SHOT) await p.screenshot({ path: `${SHOT}/${n}.png`, fullPage: true, style: 'body>nav,#app nav,body>div[style*="z-index:99999"]{display:none!important}' }); };
  const heads = (p, k) => p.$$eval(`[data-mlg^="${k}|"]`, a => a.map(h => ({ ym: h.querySelector('b').textContent, n: parseInt(h.querySelector('.mlgN').textContent), w: +((h.textContent.match(/미확인 (\d+)/) || [])[1] || 0), on: h.getAttribute('aria-expanded') === 'true', kids: h.nextElementSibling.childNodes.length })));
  const check = async (p, who, k, w, wait) => { const h = await heads(p, k); eq(`${who} ${k} 월·건수`, h.map(x => [x.ym, x.n]), w); T(`${who} ${k} 최근 월만 펼침·접힌 월은 내용 없음`, h.every((x, i) => x.on === !i && (i ? x.kids === 0 : x.kids > 0)), h); if (wait) eq(`${who} ${k} 미확인 배지`, h.filter(x => x.w).map(x => [x.ym, x.w]), Object.entries(wait)); return h; };
  const ranges = async (p, who, sel, n) => { const get = () => p.$eval(sel + ' svg[aria-label*="그래프"]', s => +((s.getAttribute('aria-label').match(/(\d+)회/) || [])[1] || s.querySelectorAll('circle').length)).catch(() => 0);
    eq(`${who} 기간 처음 = 최근 14회`, [await p.$eval(sel + ' [aria-pressed=true]', e => e.textContent), await get()], ['최근 14회', 14]);
    for (const [k, v] of n) { await p.click(`${sel} [data-mlgr="${k}"]`); if (v !== null) eq(`${who} 기간 ${k}`, await get(), v); } };
  const from3 = M.pick(ds, id, '3m', today).length, inM = ds.filter(d => d.slice(0, 7) === today.slice(0, 7)).length;
  /* ③ PC */
  const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }); pg.on('pageerror', e => errs.push('PC ' + e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'step1PW1'); await pg.click('[data-act=login]'); await pg.waitForSelector('#listTbl', { timeout: 20000 });
  await pg.evaluate(i => openClient(i, 'cond'), cid); await pg.waitForFunction(i => !LITE || DETAIL.includes(i), cid, { timeout: 15000 }); await pg.waitForTimeout(300);
  await fetch(B + '/log');
  await check(pg, 'PC', 'day', want.day, want.wait); await check(pg, 'PC', 'memo', want.memo, want.wait);
  eq('PC 미확인 메모 3건 위 고정 + 나머지 접힘', [await pg.$$eval('.panel > [data-memo]', a => a.length), await pg.textContent('[data-mlg^="memonew|"] .mlgN')], [3, '2건']);
  await shot(pg, '1-PC-컨디션');
  await ranges(pg, 'PC 컨디션', '[data-mlgc=cond]', [['m', inM], ['3m', from3], ['all', ds.length]]); await shot(pg, '2-PC-컨디션-전체기간');
  await pg.click('[data-mlgr="3m"]'); await pg.click('[data-mlg^="day|"] >> nth=2'); T('PC 이전 월 펼치면 그 달 날짜', await pg.$$eval('[data-mlg^="day|"]', a => a[2].nextElementSibling.querySelectorAll('details').length) === want.day[2][1]);
  await pg.evaluate(() => renderAll()); T('PC 다시 그려도 펼친 월·기간 유지', (await heads(pg, 'day'))[2].on && await pg.textContent('[data-mlgc=cond] [aria-pressed=true]') === '3개월');
  await pg.click('.dtabs [data-t=pain]'); await pg.waitForTimeout(150);
  const spW = cnt(sp.map(x => add(today, -x[0]))); await check(pg, 'PC', 'sp', spW, Object.fromEntries(cnt(sp.filter(x => !x[1]).map(x => add(today, -x[0]))))); await check(pg, 'PC', 'pain', want.pain);
  eq('PC 새 통증 위 고정', await pg.$$eval('[data-act=spImport]', a => a.length), 2); await shot(pg, '3-PC-통증');
  await ranges(pg, 'PC 통증', '[data-mlgc=pain]', [['3m', null], ['all', null]]); await shot(pg, '4-PC-통증-전체기간');
  await pg.setViewportSize({ width: 820, height: 1100 }); T('PC 패드 세로 넘침 없음', await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await pg.setViewportSize({ width: 1440, height: 1000 });
  T('PC 펼침·기간 바꾸기에 저장 요청 없음', !(await (await fetch(B + '/log')).json()).some(x => /batch|put|patch|del|tmemo/.test(x.op)));
  /* ④ 모바일 */
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: SHOT ? 2 : 1 }); m.on('pageerror', e => errs.push('모바일 ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(700);
  await m.click('nav button:has-text("회원")');   // 실제로 눌러야 상세(전체 기록) 받기가 연결돼요 (delta.js)
  await m.evaluate(i => { openMember(TEAM.cIdx[i]); tab(0); }, cid); await m.waitForFunction(n => document.querySelectorAll('[data-mlg^="day|"]').length === n, want.day.length, { timeout: 15000 }).catch(() => {});
  await fetch(B + '/log');
  await check(m, '모바일', 'day', want.day, want.wait); await check(m, '모바일', 'memo', want.memo, want.wait);
  eq('모바일 미확인 메모 고정', [await m.$$eval('main > [data-memo]', a => a.length), await m.textContent('[data-mlg^="memonew|"] .mlgN')], [3, '2건']); await shot(m, '5-모바일-컨디션');
  await ranges(m, '모바일 컨디션', '[data-mlgc=cond]', [['m', inM], ['all', ds.length], ['3m', from3]]);
  T('모바일 가로 넘침 없음', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (SHOT) await m.screenshot({ path: SHOT + '/6-모바일-3개월.png' });
  await m.evaluate(() => tab(2)); await m.waitForTimeout(150); const mp = await heads(m, 'pain');
  const both = cnt(hist.map(h => h.d).concat(sp.filter(x => !x[1]).map(x => add(today, -x[0])))); eq('모바일 통증 로그 월·건수(확인 전 포함)', mp.map(x => [x.ym, x.n]), both); eq('모바일 통증 미확인 배지', mp.reduce((a, x) => a + x.w, 0), 2); await shot(m, '7-모바일-통증');
  await ranges(m, '모바일 통증', '[data-mlgc=pain]', [['all', hist.length], ['14', 14]]);
  for (const vw of [360, 375]) { await m.setViewportSize({ width: vw, height: 780 }); T(`모바일 ${vw} 넘침 없음`, await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.mlgR')].every(e => e.scrollWidth <= e.clientWidth))); }
  T('모바일 펼침·기간 바꾸기에 저장 요청 없음', !(await (await fetch(B + '/log')).json()).some(x => /batch|put|patch|del|tmemo/.test(x.op)));
  T('보기만 한 뒤 기록 그대로', await snap() === s0);
  /* ⑤ 고정 메모에서 바로 확인·답장 → 월 묶음으로 */
  await m.setViewportSize({ width: 393, height: 852 }); await m.evaluate(() => tab(0)); await m.click('main > [data-memo] .btn.ok >> nth=0'); await m.waitForFunction(() => !document.querySelector('[data-mlg^="memonew|"] .mlgN') || document.querySelector('[data-mlg^="memonew|"] .mlgN').textContent === '1건', null, { timeout: 8000 });
  T('모바일 상세에서 확인 → 미확인 4건', (await heads(m, 'memo')).reduce((a, x) => a + x.w, 0) === 4);
  await pg.click('.dtabs [data-t=cond]'); await pg.waitForFunction(() => { const e = document.querySelector('[data-mlg^="memonew|"] .mlgN'); return e && e.textContent === '1건'; }, null, { timeout: 30000 }); T('PC 자동 반영', true);
  await pg.fill('.panel > [data-memo] textarea >> nth=0', '확인했어요. 내일 봬요'); await pg.click('.panel > [data-memo] [data-act=memoReply] >> nth=0'); await pg.waitForFunction(() => document.querySelectorAll('.panel > [data-memo]').length === 3 && !document.querySelector('[data-mlg^="memonew|"]'), null, { timeout: 8000 });
  T('PC 고정 메모 답장 → 월 묶음으로 이동·건수 그대로', JSON.stringify((await heads(pg, 'memo')).map(x => [x.ym, x.n])) === JSON.stringify(want.memo));
  const pick = s => JSON.parse(s), s1 = pick(await snap()), a0 = pick(s0); T('컨디션·통증 기록은 끝까지 그대로', JSON.stringify([s1[0], s1[2], s1[3]]) === JSON.stringify([a0[0], a0[2], a0[3]]));
  T('화면 오류 없음', !errs.length, errs); await br.close(); console.log(`\n${ok} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
