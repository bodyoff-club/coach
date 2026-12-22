// [12-22] 강사 색 × 수업형태 칩 조합 캡처 (점검 리포트용, 고치기 전·후 같은 스크립트)
//  실행: PLATFORM=1 GAS=1 PROJ=demo-chip<새 이름> node tools/e2e/server.js hosting/out/team  →  SHOT=폴더 node tools/e2e/chip-audit.js
//  실제 화면(PC 내 스케줄 주간·전체 일간/주간, 모바일 내 스케줄·전체) + 실제 카드 그리는 코드(sCard)·실제 CSS 로 만든 비교 시트
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '/tmp/chipshots';
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const lum = s => { const [r, g, b] = s.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const AFTER = !!process.env.AFTER;
const PAL = ['#aa91dd', '#68bc98', '#ee9986', '#77bade', '#d481aa', '#88a668', '#7d8fbd'];   // [12-22] 강사 7색
// 실제 화면용 강사 색: 칩과 같은 계열이라 걱정되는 색 위주 (대표 = 버터 옐로, 스탭1 = 민트, staff2 = 라벤더, 체험PT = 더스티 블루)
const COL = { admin: PAL[4], step1: PAL[1], staff2: PAL[0], staff1: PAL[6] };
(async () => {
  require('fs').mkdirSync(SHOT, { recursive: true });
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => d.accept());
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  await pc.clock.install({ time: new Date(today + 'T13:30:00+09:00') });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'adminPW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  // 준비: 강사 색 지정 + 오늘·내일 예약 (정규·서비스·체험·개인일정·겹침·30분·취소·노쇼)
  const env = await pc.evaluate(async COL => {
    for (let r = 0; r < 3; r++) for (const [code, color] of Object.entries(COL)) await rpc({ op: 'tstaff', code, color }).catch(() => {});   // 겹침(DUP_COLOR)은 다음 바퀴에
    const td = todayISO(), own = k => D.clients.filter(c => ownerCode(c) === k && !c.heldAsLead).map(c => c._id);
    const A = own('admin'), S1 = own('step1'), S2 = own('staff2'), P = own('staff1');
    const add = async o => (await rpc(Object.assign({ op: 'tsched', act: 'add', len: 50 }, o))).ids[0];
    const T = [];
    T.push(await add({ clientId: A[0], date: td, time: '09:00' }));
    T.push(await add({ clientId: A[1], date: td, time: '10:00', type: '서비스' }));
    T.push(await add({ clientId: A[2], date: td, time: '11:00', type: '체험' }));
    T.push(await add({ clientId: A[3], date: td, time: '14:00', len: 30 }));
    await add({ type: '개인일정', title: '개인 운동', date: td, time: '15:00' });
    const cx = await add({ clientId: A[4], date: td, time: '16:00' }); await rpc({ op: 'tsched', act: 'cancel', id: cx, scope: 'one', reason: '출장', code: '업무·학업' });
    const ns = await add({ clientId: A[5] || A[0], date: addDays(td, 1), time: '09:00', type: '서비스' });
    await add({ clientId: A[1], date: addDays(td, 1), time: '11:00' }); await add({ clientId: A[2], date: addDays(td, 2), time: '10:00', type: '체험' });
    await add({ clientId: A[0], date: addDays(td, 2), time: '13:00', type: '서비스' }); await add({ clientId: A[3], date: addDays(td, 3), time: '19:00', type: '체험' });
    for (const [L, k] of [[S1, 'step1'], [S2, 'staff2'], [P, 'staff1']]) {
      if (!L.length) continue;
      await add({ clientId: L[0], date: td, time: '09:00' }); if (L[1]) await add({ clientId: L[1], date: td, time: '11:00', type: '서비스' });
      if (L[2]) await add({ clientId: L[2], date: td, time: '14:00', type: '체험' });
    }
    await teamFull(); renderAll(); return { td, T, ns };
  }, COL);
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(400);
  const go = async (mode, span, d) => { await pc.evaluate(([d, mode, span]) => { schedMode = mode; schedSpan = span || 'week'; if (typeof schedMSpan !== 'undefined') schedMSpan = 'week'; sGo(d); sScrollNow = false; renderAll(); const g = document.getElementById('sgrid'); if (g) g.scrollTop = Math.max(0, (8.5 * 60 - +g.dataset.s) * 64 / 60); }, [d || env.td, mode, span]); await wait(300); };
  await go('mine'); await pc.screenshot({ path: SHOT + '/pc-1-내스케줄-주간.png' });
  await go('all', 'day'); await pc.screenshot({ path: SHOT + '/pc-2-전체-일간.png' });
  await go('all', 'week'); await pc.screenshot({ path: SHOT + '/pc-3-전체-주간.png' });
  // 선택 상태: 카드를 눌러 편집 패널이 열린 모습
  await go('mine'); await pc.click(`.sc[data-id="${env.T[1]}"]`); await wait(400); await pc.screenshot({ path: SHOT + '/pc-4-카드-선택(편집패널).png' });
  await pc.keyboard.press('Escape'); await wait(200);

  // ── 비교 시트 ①: PC 카드 = 실제 sCard + 실제 CSS, 강사 색 10가지 × (정규·서비스·체험 · 마우스 올림 · 드래그 중 · 겹침 3개 · 30분 · 취소 · 노쇼)
  const sheet = (html, css) => pc.evaluate(([html, css]) => {
    let s = document.getElementById('auditSheet'); if (s) s.remove();
    s = document.createElement('div'); s.id = 'auditSheet';
    s.innerHTML = `<style>#auditSheet{position:fixed;inset:0;z-index:99999;background:#fff;overflow:auto;padding:22px 26px;font-family:inherit;color:#232326}
      #auditSheet h1{font-size:20px;margin:0 0 4px} #auditSheet .sub{color:#6d6a62;font-size:13px;margin:0 0 14px}
      #auditSheet table{border-collapse:separate;border-spacing:8px 6px} #auditSheet th{font-size:12px;color:#6d6a62;font-weight:600;text-align:left;white-space:nowrap}
      #auditSheet td.nm{font-size:13px;font-weight:700;white-space:nowrap} #auditSheet td.nm i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}
      #auditSheet .lane{position:relative;height:64px;width:178px} #auditSheet .lane.w{width:270px} #auditSheet .lane.s{height:34px}
      #auditSheet .flag{font-size:11.5px;color:#b3261e;font-weight:700;white-space:nowrap}
      #auditSheet .sc.hov{box-shadow:0 0 0 1.5px rgba(33,33,36,.35) inset} #auditSheet .sc.fly{transform:scale(1.04) rotate(-.6deg);transform-origin:30% 20%;box-shadow:0 16px 34px rgba(28,24,20,.28);opacity:.96;z-index:3}
      ${css || ''}</style>${html}`;
    document.body.appendChild(s); return s.scrollHeight;
  }, [html, css]);
  const pcRows = await pc.evaluate(([PAL, td]) => {
    const NM = typeof S_PAL_NM !== 'undefined' ? S_PAL_NM : PAL;
    const cid = D.clients.find(c => ownerCode(c) === 'admin')._id, d = addDays(td, 5);
    const o = { y: () => 0, td, nm: 0 };
    const card = (p, ty, x = {}) => { const b = Object.assign({ _id: 'z' + Math.random(), coach: 'admin', clientId: cid, date: d, time: '10:00', len: 50, type: ty, _k: 0, _n: 1 }, x);
      let h = sCard(b, o); const tone = `--c:${p[0]};--tint:${p[1]}`; return h.replace(/--c:[^;]+;--tint:[^;]+/, tone).replace('class="sc ', `class="sc ${x.cls || ''} `); };
    const lane = (inner, cls = '') => `<div class="lane ${cls}">${inner}</div>`;
    return S_PAL.map((p, i) => `<tr><td class="nm"><i style="background:${p[0]}"></i>${NM[i]}</td>` + ['정규', '서비스', '체험'].map(t => `<td>${lane(card(p, t))}</td>`).join('')
      + `<td>${lane(card(p, '정규', { cls: 'hov' }))}</td><td>${lane(card(p, '서비스', { cls: 'fly' }))}</td>`
      + `<td>${lane(['정규', '서비스', '체험'].map((t, k) => card(p, t, { _k: k, _n: 3 })).join(''), 'w')}</td>`
      + `<td>${lane(card(p, '체험', { len: 30 }), 's')}</td><td>${lane(card(p, '정규', { del: true }))}</td><td>${lane(card(p, '서비스', { state: '노쇼' }))}</td></tr>`).join('');
  }, [PAL, env.td]);
  const head = '<tr><th>강사 색</th><th>정규</th><th>서비스</th><th>체험</th><th>선택(마우스 올림)</th><th>드래그 중</th><th>겹침 3개(좁은 칸)</th><th>30분 수업</th><th>취소</th><th>노쇼</th></tr>';
  let h = await sheet(`<h1>PC 스케줄 카드 · 강사 색 10가지 × 수업형태 칩 (${AFTER ? '바꾼 뒤 · 기본 흰 칩 + 테두리' : '현행'})</h1><p class="sub">실제 카드 그리는 코드(sCard)와 실제 CSS 로 그렸어요. 카드 배경 = 강사 연한 색, 왼쪽 선 = 강사 진한 색.</p><table>${head}${pcRows}</table>`);
  await pc.setViewportSize({ width: 2020, height: Math.min(1400, h + 30) }); await wait(200);
  await pc.screenshot({ path: SHOT + '/sheet-1-PC-카드-10색.png' });

  // ── 비교 시트 ②: 칩 형태 4가지 (현행 연한 / 솔리드 / 반투명 / 아웃라인) × 강사 색 10가지, 같은 카드 위
  const STY = {
    soft: '',
    solid: '.g-solid .sc.t-reg .tb{background:#7a5a00;color:#fff;box-shadow:none}.g-solid .sc.t-svc .tb{background:#1f6b45;color:#fff;box-shadow:none}.g-solid .sc.t-try .tb{background:#5b3d92;color:#fff;box-shadow:none}',
    glass: '.g-glass .sc .tb{background:rgba(255,255,255,.55)!important;box-shadow:inset 0 0 0 1px currentColor!important}.g-glass .sc.t-reg .tb{color:#6e5300}.g-glass .sc.t-svc .tb{color:#1f6644}.g-glass .sc.t-try .tb{color:#5b3d92}',
    line: '.g-line .sc .tb{background:#fff!important;box-shadow:inset 0 0 0 1.5px currentColor!important}.g-line .sc.t-reg .tb{color:#7a5a00}.g-line .sc.t-svc .tb{color:#1f6b45}.g-line .sc.t-try .tb{color:#5b3d92}',
  };
  const sRows = await pc.evaluate(([PAL, td]) => {
    const NM = typeof S_PAL_NM !== 'undefined' ? S_PAL_NM : PAL, cid = D.clients.find(c => ownerCode(c) === 'admin')._id, o = { y: () => 0, td, nm: 0 };
    const card = (p, ty) => sCard({ _id: 'q' + Math.random(), coach: 'admin', clientId: cid, date: addDays(td, 5), time: '10:00', len: 50, type: ty, _k: 0, _n: 1 }, o).replace(/--c:[^;]+;--tint:[^;]+/, `--c:${p[0]};--tint:${p[1]}`);
    return S_PAL.map((p, i) => `<tr><td class="nm"><i style="background:${p[0]}"></i>${NM[i]}</td>` + ['soft', 'solid', 'glass', 'line'].map(g => `<td class="g-${g}"><div style="display:flex;gap:6px">${['정규', '서비스', '체험'].map(t => `<div class="lane" style="width:150px;height:56px">${card(p, t)}</div>`).join('')}</div></td>`).join('') + '</tr>').join('');
  }, [PAL, env.td]);
  const real = await pc.evaluate(() => typeof chipCss === 'function' ? ['soft', 'solid', 'glass', 'line'].map(g => chipCss(Object.assign({}, CHIP, { theme: { soft: 'soft', solid: 'solid', glass: 'soft', line: 'outline' }[g] }), k => `#auditSheet .g-${g} .sc.t-${k} .tb`)).join('') : '');
  if (real) { STY.soft = ''; STY.glass = STY.glass; }
  h = await sheet(`<h1>칩 형태 비교 · 강사 색 10가지 위 (안)</h1><p class="sub">같은 카드에 칩만 바꿔 그렸어요. ① 현행 연한 칩 ② 솔리드(진한 칩·흰 글자) ③ 반투명(흰 55% + 테두리) ④ 아웃라인(흰 칩 + 진한 테두리·글자)</p>
    <table><tr><th></th><th>① 현행 연한 칩</th><th>② 솔리드</th><th>③ 반투명 + 테두리</th><th>④ 아웃라인</th></tr>${sRows}</table>`, real ? real.replace(/#auditSheet \.g-glass[^}]*}/g, '') + STY.glass : Object.values(STY).join(''));
  await pc.setViewportSize({ width: 2100, height: Math.min(1400, h + 30) }); await wait(200);
  await pc.screenshot({ path: SHOT + '/sheet-2-칩형태-비교.png' });

  let pcChip = null;
  if (AFTER) {
    await pc.evaluate(() => document.getElementById('auditSheet').remove()); await pc.setViewportSize({ width: 1600, height: 1000 });
    const read = () => pc.evaluate(() => [...document.querySelectorAll('.sc:not(.t-cx):not(.t-meet):not(.t-own)')].map(e => { const t = e.querySelector('.tb'), r = t && t.getBoundingClientRect(), cs = t && getComputedStyle(t);
      return { id: e.dataset.id, vis: !!r && r.width > 4 && r.height > 4, txt: t && t.innerText.trim(), bg: cs && cs.backgroundColor, fg: cs && cs.color, bd: cs && cs.boxShadow, card: getComputedStyle(e).backgroundColor, ty: [...e.classList].find(c => /^t-/.test(c)), tiny: e.classList.contains('tiny') }; }));
    for (const [mode, span] of [['mine'], ['all', 'day'], ['all', 'week']]) {
      await go(mode, span); const L = await read();
      ok(L.length > 0 && L.every(x => x.vis), `${mode}${span ? '·' + span : ''}: 모든 수업 카드에 칩이 보여요 (${L.length}장, 30분·좁은 칸 포함: ${L.filter(x => x.tiny || x.txt.length === 1).map(x => x.txt).join(',') || '없음'})`);
      ok(L.every(x => contrast(x.fg, x.bg) >= 4.5), '칩 글자 대비 4.5 이상 (최소 ' + Math.min(...L.map(x => contrast(x.fg, x.bg))).toFixed(1) + ')');
      const by = {}; L.forEach(x => { (by[x.ty] = by[x.ty] || new Set()).add(x.bg + '|' + x.fg); });
      ok(Object.values(by).every(v => v.size === 1) && new Set(Object.values(by).map(v => [...v][0])).size === Object.keys(by).length, '같은 유형 = 어느 강사 색 위든 같은 칩, 유형끼리는 다른 칩 ' + JSON.stringify(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [...v][0]]))));
      if (!pcChip) pcChip = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [...v][0]]));
    }
    await go('all', 'day'); await pc.screenshot({ path: SHOT + '/pc-2-전체-일간.png' });
    // 기본(아웃라인): 칩 테두리 = 진한 글자색 → 카드 배경과 대비 3 이상 (10색 모두)
    const edge = await pc.evaluate(() => S_PAL.map(p => p[1]));
    const ink = ['#666666', '#487c6b', '#7d64a6'];
    ok(edge.every(t => ink.every(c => contrast('rgb(' + [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16)).join(',') + ')', 'rgb(' + [1, 3, 5].map(i => parseInt(t.substr(i, 2), 16)).join(',') + ')') >= 3)), '아웃라인 칩 테두리 vs 강사 색 배경 10가지: 대비 3 이상');
    // 설정 화면: 칩 형태·색 + 10색 미리 보기
    await pc.click('#tabs [data-v=set]'); await pc.waitForSelector('[data-act=chipTheme]', { timeout: 10000 }); await pc.locator('.chipprev').scrollIntoViewIfNeeded(); await wait(200);
    ok(await pc.locator('[data-act=chipTheme]').count() === 3 && await pc.locator('[data-act=chipColor]').count() === 18 && await pc.locator('.chipcard').count() === 7, 'PC 설정: 칩 형태 3 · 유형별 색 6×3 · 강사 색 10가지 미리 보기');
    await pc.locator('.chipprev').locator('xpath=..').screenshot({ path: SHOT + '/pc-5-설정-칩.png' });
    await pc.click('[data-act=chipTheme][data-v=solid]'); await wait(150); await pc.click('[data-act=chipColor][data-k=svc][data-v="3"]'); await wait(150);
    const pv = await pc.evaluate(() => getComputedStyle(document.querySelector('.chipprev .schip-svc')).backgroundColor);
    ok(pv === 'rgb(63, 111, 159)', '고르면 미리 보기 바로 바뀜 (서비스 = 블루 솔리드 ' + pv + ')');
    await pc.locator('.chipprev').locator('xpath=..').screenshot({ path: SHOT + '/pc-6-설정-칩-솔리드.png' });
    await pc.click('[data-act=chipSave]'); await wait(1200);
    await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await go('all', 'day');
    const sv = await pc.evaluate(id => getComputedStyle(document.querySelector(`.sc[data-id="${id}"] .tb`)).backgroundColor, env.T[1]);
    ok(sv === 'rgb(63, 111, 159)', 'PC 저장 → 스케줄 서비스 칩 바로 반영 (' + sv + ')');
    await pc.screenshot({ path: SHOT + '/pc-7-솔리드-저장후-전체.png' });
  }
  // ── 모바일: 실제 화면 + 실제 카드(복제)로 10색 시트
  const m = await (await br.newContext({ viewport: { width: 393, height: 852 }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.clock.install({ time: new Date(today + 'T08:30:00+09:00') });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  await m.evaluate(() => go(4)); await wait(300);
  await m.screenshot({ path: SHOT + '/m-1-내스케줄.png', fullPage: true });
  await m.evaluate(() => scheduleView(2)); await wait(400);
  await m.evaluate(() => { const s = document.querySelector('.svbScroll'); if (s) s.scrollTop = 0; });
  await m.screenshot({ path: SHOT + '/m-2-전체.png', fullPage: true });
  // 시트는 넓은 화면(모바일과 같은 CSS)에서
  const m2 = await (await br.newContext({ viewport: { width: 1540, height: 900 }, timezoneId: 'Asia/Seoul', deviceScaleFactor: 2 })).newPage();
  await m2.clock.install({ time: new Date(today + 'T08:30:00+09:00') });
  await m2.goto(B + '/m/index.html'); await m2.fill('#teamPw', 'adminPW1'); await m2.click('#loginForm button');
  await m2.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300); await m2.evaluate(() => go(4)); await wait(300);
  const mh = await m2.evaluate(PAL => {
    const tints = ['#ede8f9', '#e5f3ec', '#f8e9e3', '#e6f2f9', '#f4e6ed', '#e9efe0', '#e6e9f4'];
    const NM = ['라벤더', '민트', '피치', '스카이블루', '로즈', '세이지', '더스티 블루'];
    const src = document.querySelector('.svc:not(.cx):not(.meet):not(.priv)'); if (!src) return 0;
    const mk = (i, ty, cls) => { const e = src.cloneNode(true); e.removeAttribute('onclick'); e.className = 'svc ' + (cls || ''); e.style.setProperty('--c', PAL[i]); e.style.setProperty('--tint', tints[i]);
      const ch = e.querySelector('.svChip'); ch.className = 'svChip sv-' + ({ 정규: 'reg', 서비스: 'svc', 체험: 'trial' })[ty]; ch.textContent = ty; const bd = e.querySelector('.svBadge'); if (bd && cls !== 'svNext') bd.remove(); return e.outerHTML; };
    const ev = (i, ty, cls) => `<div style="position:relative;height:52px;width:110px"><button class="svbEv sv-${({ 정규: 'reg', 서비스: 'svc', 체험: 'trial' })[ty]} ${cls || ''}" style="top:0;height:50px;left:0;right:0;--c:${PAL[i]};--tint:${tints[i]}"><b>김바디</b><small>10:00 – 10:50${ty !== '정규' ? ' · ' + ty : ''}</small></button></div>`;
    const s = document.createElement('div'); s.id = 'auditSheet';
    s.innerHTML = `<style>#auditSheet{position:absolute;left:0;top:0;width:1860px;z-index:99999;background:#fff;padding:18px 20px;color:#232326}#auditSheet h1{font-size:18px;margin:0 0 4px}#auditSheet .sub{font-size:12.5px;color:#6d6a62;margin:0 0 12px}
      #auditSheet table{border-collapse:separate;border-spacing:8px 6px}#auditSheet th{font-size:12px;color:#6d6a62;text-align:left;font-weight:600}#auditSheet td{vertical-align:middle}#auditSheet td.nm{font-size:13px;font-weight:700;white-space:nowrap}#auditSheet td.nm i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px}
      #auditSheet .svc{width:270px}</style><h1>모바일 스케줄 · 강사 색 10가지 × 수업형태 칩 (지금 설정)</h1><p class="sub">'내 스케줄' 카드 = 실제 카드 복제(흰 바탕 + 강사 색 세로선), '전체' = 시간표 칸(강사 연한 색 배경, 유형은 글자만)</p>
      <table><tr><th>강사 색</th><th>내 스케줄 · 정규</th><th>서비스</th><th>체험</th><th>다음 수업(노란 강조) · 정규</th><th>전체 · 정규</th><th>서비스</th><th>체험</th></tr>
      ${PAL.map((c, i) => `<tr><td class="nm"><i style="background:${c}"></i>${NM[i]}</td>${['정규', '서비스', '체험'].map(t => `<td>${mk(i, t)}</td>`).join('')}<td>${mk(i, '정규', 'svNext')}</td>${['정규', '서비스', '체험'].map(t => `<td>${ev(i, t)}</td>`).join('')}</tr>`).join('')}</table>`;
    document.body.appendChild(s); return s.scrollHeight;
  }, PAL);
  if (mh) { await m2.setViewportSize({ width: 1900, height: Math.min(1500, mh + 20) }); await wait(200); await m2.screenshot({ path: SHOT + '/sheet-3-모바일-10색.png', clip: { x: 0, y: 0, width: 1900, height: mh + 10 } }); }
  if (AFTER) {
    // 모바일도 PC 에서 저장한 값(솔리드·서비스 블루) → 같은 칩
    await m.reload(); await m.fill('#teamPw', 'adminPW1').catch(() => {}); await m.click('#loginForm button').catch(() => {});
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.evaluate(() => go(4)); await wait(300);
    const mc = await m.evaluate(() => Object.fromEntries(['reg', 'svc', 'trial'].map(k => { const e = document.querySelector('.svc .svChip.sv-' + k); return [k, e && getComputedStyle(e).backgroundColor + '|' + getComputedStyle(e).color]; })));
    ok(mc.svc === 'rgb(63, 111, 159)|rgb(255, 255, 255)', '모바일 내 스케줄 칩 = PC 저장 값 (서비스 ' + mc.svc + ')');
    await m.screenshot({ path: SHOT + '/m-3-솔리드-내스케줄.png', fullPage: true });
    await m.evaluate(() => scheduleView(2)); await wait(300);
    const bc = await m.evaluate(() => [...document.querySelectorAll('.svbEv:not(.cx) .svChip.svS')].map(e => e.innerText + ':' + getComputedStyle(e).backgroundColor));
    ok(bc.length >= 8 && bc.every(x => /^(정|서|체):/.test(x)), "모바일 '전체' 칸마다 한 글자 칩 (" + bc.length + '개)');
    ok(bc.filter(x => x[0] === '서').every(x => x.endsWith('rgb(63, 111, 159)')), "모바일 '전체' 서비스 칩도 같은 값");
    await m.screenshot({ path: SHOT + '/m-4-솔리드-전체.png', fullPage: true });
    // 모바일 설정에서 다시 기본(아웃라인)으로 → PC 반영
    await m.evaluate(() => settings()); await m.waitForSelector('.chipEntry', { timeout: 10000 }); await m.click('.chipEntry'); await wait(300);
    ok(await m.locator('#sheet .chipCard').count() === 7 && await m.locator('#sheet .chipB').count() === 21, '모바일 설정: 수업형태 칩 (형태 3 · 색 6×3 · 10색 미리 보기)');
    await m.screenshot({ path: SHOT + '/m-5-설정-칩.png', fullPage: true });
    await m.evaluate(() => TEAM.chipReset()); await wait(200); await m.evaluate(() => TEAM.chipSave()); await wait(1500);
    await pc.evaluate(async () => { await teamFull(); renderAll(); }); await wait(300);
    const back = await pc.evaluate(id => { const e = document.querySelector(`.sc[data-id="${id}"] .tb`); return e && getComputedStyle(e).backgroundColor + '|' + getComputedStyle(e).color; }, env.T[1]);
    ok(back === 'rgb(255, 255, 255)|rgb(72, 124, 107)', '모바일 저장(기본값) → PC 칩도 돌아옴 (' + back + ')');
    const mo = await m.evaluate(() => { scheduleView(0); const e = document.querySelector('.svc .svChip.sv-svc'); return e && getComputedStyle(e).backgroundColor + '|' + getComputedStyle(e).color; });
    ok(mo === back, 'PC·모바일 칩 같은 값 (' + mo + ')');
    ok(pcChip && pcChip['t-svc'] === back, 'PC 처음 기본값과도 같음');
    console.log('pass', pass, 'fail', fail);
  }
  console.log('errors', errs.length ? errs : 'none');
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
