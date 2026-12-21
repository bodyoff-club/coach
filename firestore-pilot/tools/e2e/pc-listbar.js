// PC 회원 관리 툴바 배치 (12-20 → 12-21 디자인 v2): 제목 줄 오른쪽 [+ 회원 추가](강조), 툴바 왼쪽 [이름 검색][구분][정렬][날짜], 오른쪽 끝 [과제 알림 보내기](보조)
// PROJ=demo-lb<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-listbar.js   (SHOT=폴더 이면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const geo = pg => pg.evaluate(() => {
  const bar = document.querySelector('.listbar'), head = document.querySelector('.dsh'), r = e => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
  const q = document.getElementById('listQ'), add = head.querySelector('[data-act=toggleAdd]'), push = bar.querySelector('[data-act=toggleSend]');
  return { bar: r(bar), head: r(head), q: r(q), add: r(add), push: push && r(push), day: r(bar.querySelector('.daynav')), pushPrimary: push && push.classList.contains('primary'), addPrimary: add.classList.contains('primary'),
    order: [...bar.querySelectorAll('#listQ,#listType,#listSort,#listDateIn,[data-act=toggleSend]')].map(e => e.id || e.dataset.act),
    leftIn: !!bar.querySelector('.bar-l #listQ') && !!bar.querySelector('.bar-l #listType') && !!bar.querySelector('.bar-l #listSort'),
    rightIn: !!bar.querySelector('.bar-r [data-act=toggleSend]'), addInBar: !!bar.querySelector('[data-act=toggleAdd]'),
    over: document.documentElement.scrollWidth > innerWidth + 1 };
});
(async () => {
  const br = await chromium.launch(); const errs = [];
  for (const [w, h, nm] of [[1440, 900, 'PC 1440'], [1180, 820, '패드 가로 1180'], [820, 1180, '패드 세로 820'], [390, 844, '폰 390']]) {
    const pg = await br.newPage({ viewport: { width: w, height: h } });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
    await pg.waitForSelector('.listbar #listQ', { timeout: 20000 }); await pg.waitForTimeout(800);
    const g = await geo(pg);
    T(nm + ' 순서 검색→구분→정렬→날짜→알림', g.order.join() === 'listQ,listType,listSort,listDateIn,toggleSend', g.order);
    T(nm + ' 왼쪽 조회 묶음·오른쪽 알림', g.leftIn && g.rightIn);
    T(nm + ' 회원 추가 = 제목 줄(툴바 아님)', !g.addInBar && g.add.t >= g.head.t && g.add.b <= g.head.b + 1);
    T(nm + ' 회원 추가 오른쪽 끝', Math.abs(g.add.r - g.head.r) <= 1, [g.add.r, g.head.r]);
    T(nm + ' 알림 오른쪽 끝 정렬', Math.abs(g.push.r - g.bar.r) <= 1, [g.push.r, g.bar.r]);
    T(nm + ' 검색 왼쪽 시작', Math.abs(g.q.l - g.bar.l) <= 1, [g.q.l, g.bar.l]);
    T(nm + ' 추가=강조, 알림=보조 버튼', g.addPrimary && !g.pushPrimary);
    T(nm + ' 가로 넘침 없음', !g.over);
    if (w >= 1280) T(nm + ' 툴바 한 줄', Math.abs((g.q.t + g.q.b) - (g.push.t + g.push.b)) < 4 && Math.abs((g.q.t + g.q.b) - (g.day.t + g.day.b)) < 4, [g.q.t, g.day.t, g.push.t]);
    if (SHOT) await pg.screenshot({ path: `${SHOT}/${nm.replace(/ /g, '-')}.png` });
    if (w === 1440) {
      await pg.click('.listbar [data-act=toggleSend]'); await pg.waitForTimeout(300);
      T('알림 버튼 → 패널만 열림(바로 보내지 않음)', await pg.$$eval('.panel h3', hs => hs.some(x => x.textContent.includes('오늘 과제 앱 푸시'))));
      await pg.click('.dsh [data-act=toggleAdd]'); await pg.waitForTimeout(300);
      T('추가 버튼 → 새 회원 입력 열림', await pg.$$eval('.panel h3', hs => hs.some(x => x.textContent.includes('새 회원'))));
      await pg.fill('#listQ', '없는이름'); await pg.waitForTimeout(200);
      T('검색 입력 유지', await pg.$eval('#listQ', e => e.value === '없는이름' && document.activeElement === e));
    }
    await pg.close();
  }
  T('콘솔 오류 없음', errs.length === 0, errs.slice(0, 3));
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
