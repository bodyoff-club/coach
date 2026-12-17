// [12-18 진우님] 모바일 입력칸·팝업 레이아웃 점검 (아이폰 화면 크기): 칸이 팝업 밖으로 안 넘침, 두 칸 사이 간격, 입력칸 높이 통일, 좌우 여백 균형
//  실행: PROJ=demo-lay<새 이름> node tools/e2e/server.js hosting/out/team & → node tools/e2e/m-layout.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const SIZES = [{ name: 'iPhone SE', width: 375, height: 667 }, { name: 'iPhone 16', width: 393, height: 852 }, { name: 'iPhone 16 Pro Max', width: 440, height: 956 }];
const SCREENS = [
  ['센터 운영 시간', () => TEAM.hoursPanel()], ['센터 회의 추가', () => meetingForm()], ['휴무 설정', () => offPanel()], ['스케줄 등록', () => booking()],
  ['회원 등록', () => editInfo(-1)], ['회원 수정', () => editInfo(0)], ['수강권 등록', () => passForm(0)], ['상담 등록', () => leadForm()],
  ['급여·정산 설정', () => payrollSettings(TEAM.codes.indexOf('step1'))], ['강사 설정', () => settings()], ['강사 추가', () => addStaffForm()], ['내 계정', () => myAccount()],
  ['과제 등록', () => { init(0); t = 4; day = D; idx = -1; edit = 'a'; push('write', 0); }], ['수업일지', () => { init(0); t = 1; day = D; idx = -1; edit = 'l'; push('write', 0); }],
  ['컨디션 입력', () => { init(0); t = 0; day = D; idx = -1; edit = 'c'; push('write', 0); }]
];
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  for (const sz of SIZES) {
    const m = await br.newPage({ viewport: { width: sz.width, height: sz.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); m.on('pageerror', e => errs.push(e.message)); m.on('dialog', d => d.accept());
    await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
    await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
    for (const [name, open] of SCREENS) {
      await m.evaluate(() => { if (sheet.open) sheet.close(); go(0); }); await m.waitForTimeout(80);
      try { await m.evaluate(open); } catch (e) { ok(false, sz.name + ' ' + name + ' 열기 실패 ' + e.message.slice(0, 80)); continue; }
      await m.waitForTimeout(250);
      const r = await m.evaluate(() => {
        const root = sheet.open ? sheet : document.querySelector('main form') ? document.querySelector('main form').closest('section') || document.querySelector('main form') : null;
        if (!root) return { none: true };
        const R = root.getBoundingClientRect(), cs = getComputedStyle(root), padL = parseFloat(cs.paddingLeft), padR = parseFloat(cs.paddingRight);
        const ctl = [...root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]),select')].filter(e => e.offsetParent && !e.closest('.search'));
        const over = ctl.filter(e => { const b = e.getBoundingClientRect(); return b.right > R.right - padR + 0.5 || b.left < R.left + padL - 0.5; }).map(e => e.name || e.type);
        const hs = [...new Set(ctl.map(e => Math.round(e.getBoundingClientRect().height)))];
        const pairs = [...root.querySelectorAll('.pair')].filter(p => p.offsetParent).map(p => { const k = [...p.children].filter(c => c.offsetParent).map(c => c.getBoundingClientRect()); return k.length === 2 ? Math.round(k[1].left - k[0].right) : null; }).filter(x => x != null);
        const overlap = [...root.querySelectorAll('.pair')].some(p => { const k = [...p.querySelectorAll('input,select')].map(c => c.getBoundingClientRect()); return k.length === 2 && k[0].right > k[1].left + 0.5; });
        return { n: ctl.length, over, hs, pairs, overlap, padL, padR, sw: root.scrollWidth, cw: root.clientWidth };
      });
      if (r.none) { ok(false, sz.name + ' ' + name + ' 화면 없음'); continue; }
      const good = !r.over.length && r.hs.length <= 1 && !r.overlap && r.pairs.every(g => g >= 8 && g <= 12) && r.padL === r.padR && r.sw <= r.cw + 1;
      ok(good, sz.name + ' · ' + name + ' 칸 ' + r.n + ' · 높이 ' + r.hs.join('/') + ' · 두 칸 간격 ' + (r.pairs.join(',') || '-') + ' · 좌우 여백 ' + r.padL + '/' + r.padR + (r.over.length ? ' · 넘침 ' + r.over.join(',') : '') + (r.overlap ? ' · 겹침' : '') + (r.sw > r.cw + 1 ? ' · 가로 스크롤' : ''));
      if (sz.width === 393) await m.screenshot({ path: '/tmp/e2e/lay-' + name.replace(/[^가-힣a-z0-9]/gi, '') + '.png' });
    }
    await m.close();
  }
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs.slice(0, 3)));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
