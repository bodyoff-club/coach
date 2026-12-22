// [12-22] 스케줄 색 체계 통일 (진우님 시안): 강사 팔레트 7색(버터 옐로 제외), 연한 카드 배경 + 왼쪽 강사 선, 흰 아웃라인 칩(정규 회색·서비스 그린·체험 퍼플),
//   모바일 내 스케줄 흰 카드 + 세로선, 다음 수업만 연노랑, 상태는 작은 표시(테두리 강조 없음), PC·모바일 같은 값. 여러 강사 일정이 채워진 PC·모바일 비교 화면 저장
//  실행: PLATFORM=1 GAS=1 PROJ=demo-pal<새 이름> node tools/e2e/server.js hosting/out/team  →  SHOT=폴더 node tools/e2e/sched-palette.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const rgb = h => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const PAL = [['라벤더', '#aa91dd', '#ede8f9'], ['민트', '#68bc98', '#e5f3ec'], ['피치', '#ee9986', '#f8e9e3'], ['스카이블루', '#77bade', '#e6f2f9'], ['로즈', '#d481aa', '#f4e6ed'], ['세이지', '#88a668', '#e9efe0'], ['더스티 블루', '#7d8fbd', '#e6e9f4']];
const CHIP = { reg: '#666666', svc: '#487c6b', try: '#7d64a6' };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => d.accept());
  await pc.clock.install({ time: new Date(today + 'T13:30:00+09:00') });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  // 강사 색: 버터 옐로는 이제 못 고름 (서버 BAD_COLOR)
  const bad = await pc.evaluate(async () => { try { await rpc({ op: 'tstaff', code: 'step1', color: '#bea050' }); return 'saved'; } catch (e) { return e.message; } });
  ok(/BAD_COLOR/.test(bad), '서버: 버터 옐로는 강사 색으로 저장 안 됨 (' + bad + ')');
  // 여러 강사 일정 채우기 (대표 = 색 안 정함 → 자동, 나머지 지정)
  const env = await pc.evaluate(async () => {
    await rpc({ op: 'tstaff', code: 'step1', color: '#68bc98' }); await rpc({ op: 'tstaff', code: 'staff2', color: '#aa91dd' }); await rpc({ op: 'tstaff', code: 'staff1', color: '#7d8fbd' });
    const td = todayISO(), own = k => D.clients.filter(c => ownerCode(c) === k && !c.heldAsLead).map(c => c._id);
    const add = async o => { try { return (await rpc(Object.assign({ op: 'tsched', act: 'add', len: 50 }, o))).ids[0]; } catch (e) { return null; } };
    const ids = {};
    for (const [k, L] of [['admin', own('admin')], ['step1', own('step1')], ['staff2', own('staff2')], ['staff1', own('staff1')]]) {
      if (!L.length) continue;
      const plan = [['08:00', '정규', 50], ['09:30', '서비스', 50], ['11:00', '체험', 50], ['14:00', '정규', 50], ['15:00', '서비스', 30], ['16:00', '정규', 50], ['18:00', '체험', 50]];
      for (let j = 0; j < plan.length && j < L.length; j++) { const [t, ty, len] = plan[j]; ids[k + j] = await add({ clientId: L[j], date: td, time: t, len, type: ty }); }
      for (let d = 1; d <= 4; d++) await add({ clientId: L[d % L.length], date: addDays(td, d), time: ['10:00', '13:00', '17:00', '19:00'][d - 1], type: ['정규', '서비스', '체험', '정규'][d - 1] });
    }
    // 겹침(대표 14:00 에 하나 더), 개인일정, 사전 취소, 지난 수업 일지 완료
    const A = own('admin'); ids.ov = await add({ clientId: A[A.length - 1], date: td, time: '14:00', type: '서비스' });
    await add({ type: '개인일정', title: '개인 운동', date: td, time: '12:00' });
    await rpc({ op: 'tsched', act: 'cancel', id: ids.admin5, scope: 'one', reason: '출장', code: '업무·학업' });
    await rpc({ op: 'tlesson', act: 'complete', clientId: A[0], id: '', draftId: '', reqId: 'r' + Date.now(), rec: { clientId: A[0], date: td, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    await teamFull(); renderAll(); return { td, ids, A0: A[0] };
  });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const go = async (mode, span) => { await pc.evaluate(([d, mode, span]) => { schedMode = mode; schedSpan = span || 'week'; if (typeof schedMSpan !== 'undefined') schedMSpan = 'week'; sGo(d); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); if (g) g.scrollTop = Math.max(0, (7.5 * 60 - +g.dataset.s) * 64 / 60); }, [env.td, mode, span]); await wait(250); };
  // 노쇼 (실제 화면 흐름): 대표 09:30 서비스 → 당일 취소·노쇼
  await go('mine'); await pc.evaluate(id => { SF = { kind: 'cancel', id }; renderAll(); }, env.ids.admin1);
  await pc.click('[data-act=schedPickF][data-k=how][data-v=noshow]'); await pc.click('[data-act=schedPickF][data-k=use][data-v=차감]'); await pc.click('[data-act=schedPickF][data-k=salary][data-v=제외]');
  await pc.click('[data-act=schedPickF][data-k=code][data-v="회원 개인 사정"]'); await pc.click('[data-act=schedSave]'); await wait(1500);
  await pc.keyboard.press('Escape'); await wait(200);
  // 1. 팔레트 7색 · PC 카드
  const pal = await pc.evaluate(() => ({ pal: S_PAL, nm: S_PAL_NM, pairs: PX.staff.map(s => [s.code, sPair(s.code)]) }));
  ok(pal.pal.length === 7 && !pal.pal.some(p => /bea050|b5916d|d79a55/.test(p[0])) && JSON.stringify(pal.pal) === JSON.stringify(PAL.map(p => [p[1], p[2]])), '강사 팔레트 7색 (버터 옐로·샌드·살구 없음) · 시안 배경색');
  ok(new Set(pal.pairs.map(x => x[1][0])).size === pal.pairs.length, '강사끼리 색 겹침 없음 ' + pal.pairs.map(x => x[0] + ':' + x[1][0]).join(' '));
  const oldC = await pc.evaluate(() => { const keep = PX.staff; PX.staff = keep.map(s => Object.assign({}, s, s.code === 'admin' ? { color: '#bea050' } : {})); sPair.memo = null; const r = PX.staff.map(s => sPair(s.code)[0]); PX.staff = keep; sPair.memo = null; return r; });
  ok(!oldC.includes('#bea050') && new Set(oldC).size === oldC.length, '예전 버터 옐로가 저장된 강사 → 남는 7색으로 보여 줌 (' + oldC.join(' ') + ')');
  const look = id => pc.evaluate(id => { const e = document.querySelector(`.sc[data-id="${id}"]`); if (!e) return null; const s = getComputedStyle(e), t = e.querySelector('.tb'), ts = t && getComputedStyle(t), b = e.querySelector('.r1 b');
    return { bg: s.backgroundColor, bl: s.borderLeftColor, bw: s.borderLeftWidth, bt: s.borderTopWidth, sh: s.boxShadow, fw: getComputedStyle(b).fontWeight, tbBg: ts && ts.backgroundColor, tbFg: ts && ts.color, tbSh: ts && ts.boxShadow, tbW: ts && ts.fontWeight, cls: e.className }; }, id);
  for (const [mode, span] of [['mine'], ['all', 'day'], ['all', 'week']]) {
    await go(mode, span);
    const L = await pc.evaluate(() => [...document.querySelectorAll('.sc.cc:not(.t-cx):not(.t-meet):not(.t-own):not(.snext)')].map(e => e.dataset.id));   // 다음 수업(연노랑)은 sched-next 에서 따로 확인
    const R = await Promise.all(L.map(look));
    const pairOk = await pc.evaluate(L => L.every(id => { const e = document.querySelector(`.sc[data-id="${id}"]`), b = SX.bookings.find(x => x._id === id), p = sPair(b.coach), s = getComputedStyle(e); const h = c => { const n = parseInt(c.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; }; return s.backgroundColor === h(p[1]) && s.borderLeftColor === h(p[0]); }), L);
    ok(R.length >= 6 && pairOk, `PC ${mode}${span ? '·' + span : ''}: 카드 배경 = 강사 연한 색, 왼쪽 선 = 강사 색 (${R.length}장)`);
    ok(R.every(x => x.bt === '0px' && x.bw === '4px'), '바깥 테두리 없음 · 왼쪽 선 4px');
    const chips = {}; R.forEach(x => { const k = x.cls.match(/t-(reg|svc|try)/); if (k) (chips[k[1]] = chips[k[1]] || new Set()).add(x.tbBg + '|' + x.tbFg + '|' + x.tbSh); });
    ok(Object.entries(chips).every(([k, v]) => v.size === 1 && [...v][0].startsWith('rgb(255, 255, 255)|' + rgb(CHIP[k])) && [...v][0].includes(rgb(CHIP[k]) + ' 0px 0px 0px 1px inset')), '칩 = 흰 바탕 + 1px 테두리 (정규 회색·서비스 그린·체험 퍼플), 어느 강사 색 위든 같은 칩');
    ok(R.every(x => +x.fw <= 600 && +x.tbW <= 500), '회원명 굵기 600 이하 · 칩 500');
  }
  const done = await look(env.ids.admin0), miss = await pc.evaluate(() => { const e = document.querySelector('.sc.miss'); return e && { sh: getComputedStyle(e).boxShadow, dot: !!e.querySelector('.slg.miss') }; });
  ok(done && /slg ok|ok/.test(await pc.evaluate(id => document.querySelector(`.sc[data-id="${id}"]`).innerHTML, env.ids.admin0)), '일지 완료 = 작은 ✓ 표시');
  ok(miss && miss.dot && miss.sh === 'none', '일지 미작성 = 작은 주황 점만 (카드 테두리 강조 없음)');
  await go('all', 'day');
  const own = await pc.evaluate(() => { const e = document.querySelector('.sc.t-own'); return e && getComputedStyle(e).backgroundColor; });
  ok(own === 'rgb(241, 241, 239)', '개인일정 카드 = 연회색 (강사 색 안 씀) ' + own);
  const ownChip = await pc.evaluate(() => { const e = document.querySelector('.sc.t-own'), t = e.querySelector('.tb'), s = getComputedStyle(t); return [getComputedStyle(e).borderLeftColor, s.backgroundColor, s.color, s.boxShadow].join('|'); });
  ok(ownChip === 'rgb(169, 167, 162)|rgb(255, 255, 255)|rgb(119, 118, 112)|rgb(119, 118, 112) 0px 0px 0px 1px inset', 'PC 개인일정 칩 = 흰 바탕 + #777670 테두리·글씨, 카드 왼쪽 선 그레이 ' + ownChip);
  if (SHOT) await pc.screenshot({ path: SHOT + '/pc-2-전체-일간.png' });
  await go('mine'); if (SHOT) await pc.screenshot({ path: SHOT + '/pc-1-내스케줄-주간.png' });
  await go('all', 'week'); if (SHOT) await pc.screenshot({ path: SHOT + '/pc-3-전체-주간.png' });
  // 선택(편집 중) = 노란 테두리
  await go('mine'); await pc.click(`.sc[data-id="${env.ids.admin2}"]`); await wait(400);
  const sel = await look(env.ids.admin2);
  ok(sel && /\bon\b/.test(sel.cls) && /rgb\(242, 201, 76\)/.test(sel.sh), '선택한 카드 = 노란 테두리 (노랑은 선택·다음 수업 강조 전용)');
  if (SHOT) await pc.screenshot({ path: SHOT + '/pc-4-선택.png' });
  await pc.keyboard.press('Escape'); await wait(200);
  const pcFilter = await pc.evaluate(() => { schedMode = 'all'; renderAll(); return [...document.querySelectorAll('.snm, .sflt .sdot, [data-act=schedWho] .sdot')].length; });
  // 설정: 강사 색 7개
  await pc.click('#tabs [data-v=set]'); await pc.waitForSelector('[data-act=slotOpen][data-id=step1]', { timeout: 10000 }); await pc.click('[data-act=slotOpen][data-id=step1]'); await wait(300);
  ok(await pc.locator('.scsw button').count() === 7, 'PC 설정: 강사 색 7개에서 고름');
  if (SHOT) { await pc.locator('.scolors').scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/pc-5-설정-강사색.png' }); }

  // 2. 모바일 (같은 데이터, 같은 시각)
  const mctx = await br.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true, deviceScaleFactor: SHOT ? 2 : 1 });
  const m = await mctx.newPage(); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.clock.install({ time: new Date(today + 'T13:30:00+09:00') });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300); await m.evaluate(() => go(4)); await wait(300);
  const mp = await m.evaluate(() => ({ codes: TEAM.codes, paint: paint.slice(), tints: tints.slice(), n: staffPalette.length }));
  ok(mp.n === 7 && mp.codes.every((c, k) => { const p = pal.pairs.find(x => x[0] === c); return p && p[1][0] === mp.paint[k] && p[1][1] === mp.tints[k]; }), '모바일 강사 색 = PC 와 같은 값 (' + mp.codes.map((c, k) => c + ':' + mp.paint[k]).join(' ') + ')');
  const ml = await m.evaluate(() => [...document.querySelectorAll('.svList .svc:not(.cx):not(.meet):not(.priv)')].map(e => { const s = getComputedStyle(e), c = e.querySelector('.svChip'), cs = c && getComputedStyle(c); return { bg: s.backgroundColor, bl: s.borderLeftColor, next: e.classList.contains('svNext'), past: e.classList.contains('past'), chip: c && c.className, cb: cs && cs.backgroundColor + '|' + cs.color + '|' + cs.boxShadow, fw: getComputedStyle(e.querySelector('.l1 strong')).fontWeight }; }));
  const nx = ml.filter(x => x.next);
  ok(ml.length >= 4 && nx.length === 1 && nx[0].bg === rgb('#fdf1c4') && ml.filter(x => !x.next && !x.past).every(x => x.bg === 'rgb(255, 255, 255)'), '모바일 내 스케줄: 흰 카드, 다음 수업 1장만 연노랑 (' + nx.map(x => x.bg) + ')');
  ok(ml.every(x => x.bl === rgb(mp.paint[mp.codes.indexOf('admin')])), '모바일 카드 세로선 = 강사 색 ' + JSON.stringify([...new Set(ml.map(x => x.bl))]) + ' ' + rgb(mp.paint[mp.codes.indexOf('admin')]));
  const mchip = {}; ml.forEach(x => { const k = /sv-(reg|svc|trial)/.exec(x.chip); if (k) (mchip[k[1]] = mchip[k[1]] || new Set()).add(x.cb); });
  ok(['reg', 'svc', 'trial'].every(k => mchip[k] && mchip[k].size === 1 && [...mchip[k]][0] === 'rgb(255, 255, 255)|' + rgb(CHIP[k === 'trial' ? 'try' : k]) + '|' + rgb(CHIP[k === 'trial' ? 'try' : k]) + ' 0px 0px 0px 1px inset'), '모바일 칩 = PC 와 같은 흰 아웃라인 (' + JSON.stringify(Object.fromEntries(Object.entries(mchip).map(([k, v]) => [k, [...v][0]]))) + ')');
  ok(ml.every(x => +x.fw <= 650), '모바일 회원명 굵기 줄임');
  const mOwn = await m.evaluate(() => { const e = document.querySelector('.svList .svc.priv'), c = e && e.querySelector('.svChip'), s = c && getComputedStyle(c); return e && [getComputedStyle(e).backgroundColor, s.backgroundColor, s.color, s.boxShadow].join('|'); });
  ok(mOwn === 'rgb(243, 243, 241)|rgb(255, 255, 255)|rgb(119, 118, 112)|rgb(119, 118, 112) 0px 0px 0px 1px inset', '모바일 개인일정 칩 = PC 와 같은 흰 아웃라인 #777670, 카드는 그레이 그대로 ' + mOwn);
  const capStyle = () => m.addStyleTag({ content: 'nav{display:none!important}.svbScroll{max-height:none!important;overflow:visible!important}' });   // 캡처용: 아래 메뉴 숨김·시간표 펼침 (화면 동작과 무관)
  if (SHOT) { await capStyle(); await m.screenshot({ path: SHOT + '/m-1-내스케줄.png', fullPage: true }); }
  await m.evaluate(() => scheduleView(2)); await wait(400);
  const bd = await m.evaluate(() => [...document.querySelectorAll('.svbEv:not(.cx)')].map(e => { const b = e.querySelector('b .svbNm') || e.querySelector('b'), c = e.querySelector('b.svbN .svChip'), cs = e.querySelector('small .svChip'); return { name: b.innerText.trim(), full: b.scrollWidth <= b.clientWidth + 1, chipInName: !!c && !cs, bg: getComputedStyle(e).backgroundColor, w: e.clientWidth }; }));
  ok(bd.length >= 10 && bd.every(x => x.chipInName), "모바일 '전체': 칩은 이름 옆 작은 한 글자, 아랫줄은 시간만 (12-22 진우님)");
  // 시험 회원명은 '가상 회원 04'(6자)라 칩과 한 줄이면 줄여 보여요 → 실제 이름 길이(3자) + 반복 ↻ + 칩이 보통 칸에 다 들어가는지 확인
  const fit = await m.evaluate(() => [...document.querySelectorAll('.svbEv:not(.cx)')].filter(e => e.clientWidth >= 90).map(e => { const n = e.querySelector('.svbNm'), o = n.textContent; n.textContent = '강승헌'; const r = n.scrollWidth <= n.clientWidth + 1; n.textContent = o; return r; }));
  ok(fit.length && fit.every(Boolean), "모바일 '전체': 보통 칸에선 세 글자 이름 + 칩(+↻) 안 잘림 (" + fit.length + '장)');
  if (SHOT) { await capStyle(); await m.evaluate(() => scrollTo(0, 0)); await m.screenshot({ path: SHOT + '/m-2-전체.png', fullPage: true }); }
  const mf = await m.evaluate(() => [...document.querySelectorAll('.svbHead [style*="--c"], .svbEv[style*="--c"]')].slice(0, 12).map(e => getComputedStyle(e).getPropertyValue('--c').trim()));
  ok(mf.every(c => PAL.some(p => p[1] === c)), '모바일 강사 필터 칩·머리글도 7색 안에서 (' + [...new Set(mf)].join(' ') + ')');
  ok(errs.length === 0, '화면 오류 없음 ' + errs.join(' | '));
  // 3. PC·모바일 나란히 비교 이미지
  if (SHOT) {
    const fs = require('fs');
    const b64 = f => fs.readFileSync(SHOT + '/' + f).toString('base64');
    const cmp = await (await br.newContext({ viewport: { width: 2300, height: 1100 }, deviceScaleFactor: 1 })).newPage();
    await cmp.setContent(`<body style="margin:0;padding:24px;background:#f5f4f0;font-family:sans-serif;display:flex;gap:24px;align-items:flex-start">
      <div><p style="margin:0 0 8px;font-weight:600">PC · 전체(일간)</p><img src="data:image/png;base64,${b64('pc-2-전체-일간.png')}" style="width:1600px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.08)"></div>
      <div><p style="margin:0 0 8px;font-weight:600">모바일 · 전체</p><img src="data:image/png;base64,${b64('m-2-전체.png')}" style="width:393px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.08)"></div>
      <div><p style="margin:0 0 8px;font-weight:600">모바일 · 내 스케줄</p><img src="data:image/png;base64,${b64('m-1-내스케줄.png')}" style="width:393px;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.08)"></div></body>`);
    await wait(300); await cmp.screenshot({ path: SHOT + '/0-PC-모바일-비교.png', fullPage: true });
  }
  console.log('pass', pass, 'fail', fail);
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
