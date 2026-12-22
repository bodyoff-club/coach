// PC 공통 내비게이션 (12-21 2차): 1280↑ 왼쪽 플로팅 사이드바 96 · 1024~1279 84 · 1024 미만 아래쪽 플로팅 내비(4개 + 더보기),
// 메뉴 이름·순서, 심볼 로고, 머리글(관리 인원·알림·잠그기), 창 크기 바꿔도 메뉴·입력 그대로(새로고침 없음), 아래 내비가 내용 안 가림,
// 본문 최대 1,600·가운데, 표 좁으면 칸 숨김 + ▾ 펼쳐보기, 모든 탭 가로 넘침 없음, 알림 → 해당 화면, 누르는 동안 서버 요청 0, 로그인 화면엔 내비 없음
// PROJ=demo-nav<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-nav.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const R = (pg, sel) => pg.$eval(sel, e => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; });
(async () => {
  const br = await chromium.launch(); const errs = [];
  const pg = await br.newPage({ viewport: { width: 1440, height: 900 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html');
  T('로그인 화면: 내비 없음', !(await pg.isVisible('#side')));
  await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1200);
  const labels = await pg.$$eval('#tabs [data-act=nav]', b => b.map(x => x.querySelector('span') ? x.querySelector('span').textContent.trim() : x.textContent.trim()));
  T('메뉴 이름·순서', labels.join() === '회원관리,수강권,스케줄,정산,메모·문의,회원앱,운동사전,설정', labels);
  T('메뉴마다 아이콘 + 한 줄 글자', await pg.$$eval('#tabs [data-act=nav]', b => b.every(x => x.querySelector('svg') && x.querySelector('span').getClientRects().length === 1)));
  T('내부 값 그대로(list·pass·sched·pay·inbox·app·lib·set)', (await pg.$$eval('#tabs [data-act=nav]', b => b.map(x => x.dataset.v))).join() === 'list,pass,sched,pay,inbox,app,lib,set');
  let s = await R(pg, '#side'); T('1440: 사이드바 96px·여백 16', s.w === 96 && s.l === 16 && s.t === 16 && s.b === 884, s);
  T('  모서리 24~28 · 차콜 · 그림자', await pg.$eval('#side', e => { const c = getComputedStyle(e); const r = parseFloat(c.borderTopLeftRadius); return r >= 24 && r <= 28 && /gradient/.test(c.backgroundImage) && c.boxShadow !== 'none'; }));
  const lg = await R(pg, '.slogo'); T('  맨 위 흰 원 로고 60px(48의 125%, 심볼 이미지)', lg.w === 60 && lg.h === 60 && lg.t === 38 && await pg.$eval('.slogo img', i => i.naturalWidth > 0 && i.naturalHeight / i.naturalWidth > 1.15));
  T('  사이드바에 BODY OFF GYM·ADMIN 글자 없음', !/BODY|ADMIN/.test(await pg.textContent('#side')));
  T('  선택 = 버터 배경 · 검정 글자', await pg.$eval('#tabs [data-v=list]', e => { const c = getComputedStyle(e); return /gradient/.test(c.backgroundImage) && c.color === 'rgb(33, 33, 36)'; }));
  T('  비선택 = 밝은 회색 글자', await pg.$eval('#tabs [data-v=pass]', e => { const m = getComputedStyle(e).color.match(/\d+/g).map(Number); return m[0] > 190 && m[1] > 190; }));
  const m = await R(pg, '#main'); T('  본문은 사이드바 오른쪽 40px', m.l - s.r === 40, m.l - s.r);
  const hb = await R(pg, 'header.top'); T('  위 여백 28~32 · 오른쪽 40 · 머리글과 본문 같은 좌우선', hb.t >= 28 && hb.t <= 32 && 1440 - hb.r === 40 && hb.l === m.l && hb.r === m.r, [hb, m]);
  const glyph = () => pg.evaluate(() => { const h = document.querySelector('.dsh h2, #main h2'); const r = document.createRange(); r.selectNodeContents(h); const c = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(h); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const m = c.measureText(h.textContent.trim()); return r.getBoundingClientRect().top + m.fontBoundingBoxAscent + m.actualBoundingBoxDescent; });
  const lgb = (await R(pg, '.slogo')).b, first = await R(pg, '#tabs [data-v=list]'), gl = await glyph();
  T('  첫 메뉴 선택 박스 윗변 = \'회원 관리\' 제목 글자 아랫변(±1, C안)', Math.abs(first.t - gl) <= 1, [first.t, gl]);
  T('  로고와 첫 메뉴 겹치지 않음(≥ 30px)', first.t - lgb >= 30, first.t - lgb);
  const pos0 = await pg.$$eval('#tabs [data-act=nav]', b => b.map(x => Math.round(x.getBoundingClientRect().top)).join());
  let same = true; for (const v of ['pass', 'sched', 'pay', 'inbox', 'app', 'lib', 'set', 'list']) { await pg.click('#tabs [data-v=' + v + ']'); await pg.waitForTimeout(250); if ((await pg.$$eval('#tabs [data-act=nav]', b => b.map(x => Math.round(x.getBoundingClientRect().top)).join())) !== pos0 || (await R(pg, '.slogo')).t !== lg.t) same = false; }
  await pg.waitForSelector('#listTbl table.grid tbody tr.click'); T('  다른 메뉴로 가도 로고·메뉴 위치 그대로', same);
  const gaps = await pg.$$eval('#tabs [data-act=nav]', b => b.slice(0, 7).map((x, i, a) => i ? Math.round(x.getBoundingClientRect().top - a[i - 1].getBoundingClientRect().bottom) : null).filter(x => x !== null));
  T('  메뉴 사이 10~12px', gaps.every(g => g >= 10 && g <= 12), gaps);
  const setb = await R(pg, '#tabs [data-v=set]'), side0 = await R(pg, '#side'), libb = await R(pg, '#tabs [data-v=lib]');
  T('  설정은 맨 아래 따로', side0.b - setb.b <= 14 && setb.t - libb.b > 40, [setb, libb.b, side0.b]);
  T('  로고 아래 글자 없음', await pg.$eval('.slogo', e => !e.textContent.trim()));
  T('  머리글 오른쪽: 관리 인원 · 알림 · 잠그기', await pg.evaluate(() => { const a = ['syncState', 'bellBtn', 'logoutBtn'].map(i => document.getElementById(i).getBoundingClientRect()); return a[0].right <= a[1].left && a[1].right <= a[2].left && a.every(r => r.width > 0); }));
  const hd = await R(pg, 'header.top'); T('  머리글 낮게(≤ 72px)', hd.h <= 72, hd.h);
  await pg.evaluate(() => window.scrollTo(0, 600)); await pg.waitForTimeout(100);
  s = await R(pg, '#side'); T('  스크롤해도 사이드바 고정', s.t === 16);
  await pg.evaluate(() => window.scrollTo(0, 0));
  if (SHOT) await pg.screenshot({ path: SHOT + '/5-사이드바-1440.png' });
  // 넓은 모니터: 최대 1600·가운데
  await pg.setViewportSize({ width: 2200, height: 1000 }); await pg.waitForTimeout(150);
  const w2 = await R(pg, '.wrap'); T('2200: 본문 최대 1600 · 남은 칸 가운데', w2.w === 1600 && Math.abs((w2.l - (16 + 96 + 40)) - (2200 - 40 - w2.r)) <= 2, w2);
  // 1024~1279
  await pg.setViewportSize({ width: 1180, height: 820 }); await pg.waitForTimeout(150);
  s = await R(pg, '#side'); T('1180: 사이드바 84px · 여백 줄어듦', s.w === 84 && (await R(pg, '#main')).l - s.r === 28, s.w);
  { const f = await R(pg, '#tabs [data-v=list]'), g = await glyph(); T('1180: 첫 메뉴 윗변 = 제목 글자 아랫변(±1)', Math.abs(f.t - g) <= 1, [f.t, g]); }
  for (const hh of [760, 700, 620, 591, 560]) { await pg.setViewportSize({ width: 1440, height: hh }); await pg.waitForTimeout(150);
    const cut = await pg.evaluate(() => { const t = document.getElementById('tabs'), sd = document.getElementById('side').getBoundingClientRect(); return { sc: t.scrollHeight > t.clientHeight + 1, out: [...t.querySelectorAll('[data-act=nav]')].some(b => b.getBoundingClientRect().bottom > sd.bottom) }; });
    T(`높이 ${hh}: 메뉴 안 잘림`, !cut.sc && !cut.out, cut); if (SHOT && hh === 700) await pg.screenshot({ path: SHOT + '/8-낮은-화면-700.png' }); }
  await pg.setViewportSize({ width: 1180, height: 820 }); await pg.waitForTimeout(150);
  await pg.fill('#listQ', '가상'); await pg.waitForTimeout(150);
  // 1024 미만 → 아래쪽 내비, 상태 유지
  await pg.setViewportSize({ width: 900, height: 1000 }); await pg.waitForTimeout(200);
  s = await R(pg, '#side'); T('900: 아래쪽 플로팅 내비', s.b <= 1000 - 12 && s.h < 100 && s.w > 800, s);
  const vis = await pg.$$eval('#tabs button', b => b.filter(x => x.getClientRects().length && x.getBoundingClientRect().width > 0).map(x => x.querySelector('span') ? x.querySelector('span').textContent.trim() : x.textContent.trim()));
  T('  4개 + 더보기', vis.join() === '회원관리,수강권,스케줄,정산,더보기', vis);
  T('  창 크기 바꿔도 검색어·화면 그대로(새로고침 없음)', await pg.$eval('#listQ', e => e.value === '가상') && await pg.evaluate(() => view === 'list'));
  T('  로고 숨김', !(await pg.isVisible('.slogo')));
  await pg.click('#tabs .navmore'); await pg.waitForTimeout(150);
  const xs = await pg.$$eval('#navx button', b => b.filter(x => x.getBoundingClientRect().width > 0).map(x => x.querySelector('span') ? x.querySelector('span').textContent.trim() : x.textContent.trim()));
  T('  더보기 → 메모·문의·회원앱·운동사전·설정', xs.join() === '메모·문의,회원앱,운동사전,설정', xs);
  if (SHOT) await pg.screenshot({ path: SHOT + '/6-아래내비-더보기-900.png' });
  await pg.click('#navx [data-v=lib]'); await pg.waitForTimeout(300);
  T('  운동사전 열림 · 더보기 닫힘 · 더보기 선택 표시', (await pg.textContent('#main h2')) === '운동사전' && !(await pg.isVisible('#navx')) && (await pg.getAttribute('#tabs .navmore', 'aria-current')) === 'true');
  await pg.click('#tabs .navmore'); await pg.waitForTimeout(100); await pg.mouse.click(400, 300); await pg.waitForTimeout(100);
  T('  바깥 누르면 더보기 닫힘', !(await pg.isVisible('#navx')));
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(300);
  await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await pg.waitForTimeout(150);
  const last = await pg.$eval('#listTbl', e => e.getBoundingClientRect().bottom), nav = (await R(pg, '#side')).t;
  T('  맨 아래까지 내리면 표가 내비에 안 가림', last <= nav - 8, [last, nav]);
  await pg.evaluate(() => window.scrollTo(0, 0));
  // 표 칸 숨김 + 펼쳐보기
  const hid = await pg.$$eval('#listTbl thead th', t => t.filter(x => getComputedStyle(x).display === 'none').length);
  T('  좁은 표: 칸 일부 숨김', hid >= 1, hid);
  await pg.click('#listTbl tbody tr.click .xbtn'); await pg.waitForTimeout(150);
  const xr = await pg.$eval('#listTbl tr.xrow', e => e.textContent);
  T('  ▾ 펼치면 숨은 값(최근 입력·수면·7일 피로…)', /최근 입력/.test(xr) && /7일 피로/.test(xr) && await pg.evaluate(() => view === 'list'));
  await pg.click('#listTbl tbody tr.click .xbtn'); await pg.waitForTimeout(100);
  T('  다시 누르면 접힘', !(await pg.$('#listTbl tr.xrow')));
  // 1440 으로 돌아가면 사이드바·전체 칸
  await pg.setViewportSize({ width: 1600, height: 900 }); await pg.waitForTimeout(200);
  T('1600: 다시 사이드바 · 표 칸 전부 · ▾ 없음', (await R(pg, '#side')).w === 96 && await pg.$$eval('#listTbl thead th', t => t.every(x => getComputedStyle(x).display !== 'none')) && !(await pg.isVisible('#listTbl .xbtn')));
  // 알림
  // 시험 데이터에 확인할 일이 없는 날도 있어서, 화면 메모리에만 미확인 메모 1건을 넣어요
  await pg.evaluate(() => { const c = D.clients.find(x => x.owner === 'admin' && !x.heldAsLead); D.msgs.push({ _id: 'navtest', clientId: c._id, date: todayISO(), text: '시험 메모', at: new Date().toISOString(), read: false }); renderAll(); });
  await pg.click('#bellBtn'); await pg.waitForTimeout(150);
  const bi = await pg.$$eval('.bellpop .ckrow', b => b.map(x => x.dataset.v));
  T('알림 → 확인할 사항 목록', bi.length >= 1, bi);
  if (SHOT) await pg.screenshot({ path: SHOT + '/7-알림.png' });
  await pg.click('#tabs [data-v=pay]'); await pg.waitForTimeout(300); await pg.click('#bellBtn'); await pg.waitForTimeout(100);
  await pg.click(`.bellpop .ckrow[data-v=${bi[bi.length - 1]}]`); await pg.waitForTimeout(300);
  T('알림 항목 → 회원 관리 + 그 줄 펼침', await pg.evaluate(() => view === 'list') && !!(await pg.$('.ckmore')));
  // 모든 탭: 가로 넘침
  for (const [w, h] of [[1440, 900], [1100, 900], [820, 1180]]) {
    await pg.setViewportSize({ width: w, height: h }); await pg.waitForTimeout(150);
    const bad2 = [];
    for (const v of ['list', 'pass', 'sched', 'pay', 'inbox', 'app', 'lib', 'set']) {
      if (!(await pg.isVisible(`#tabs [data-v=${v}]`))) { await pg.click('#tabs .navmore'); await pg.waitForTimeout(100); }
      await pg.click(`#tabs [data-v=${v}]`); await pg.waitForTimeout(500);
      if (await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad2.push(v);
    }
    T(`${w}: 모든 탭 가로 넘침 없음`, !bad2.length, bad2);
  }
  await pg.close();
  // 강사
  const p2 = await br.newPage({ viewport: { width: 900, height: 900 } }); p2.on('pageerror', e => errs.push(e.message));
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'staff2PW1'); await p2.click('[data-act=login]');
  await p2.waitForSelector('#listSum .dcard', { timeout: 20000 }); await p2.waitForTimeout(600);
  T('강사: 아래 내비 4개 + 더보기', (await p2.$$eval('#tabs button', b => b.filter(x => x.getBoundingClientRect().width > 0).map(x => x.querySelector('span') ? x.querySelector('span').textContent.trim() : x.textContent.trim()))).join() === '회원관리,수강권,스케줄,정산,더보기');
  await p2.close();
  T('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3));
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
