// [12-24 진우님] 회원앱을 PC 에서 열어도 휴대폰 크기(430px)로 가운데에 보이기
//  같은 회원·같은 화면을 휴대폰(430px)과 PC(1440·1920)·태블릿(820)에서 열어 폭·글자 크기·위치가 같은지, 하단 메뉴·팝업·알림이 앱 영역 안인지 확인
//  실행: PROJ=demo-frame<새 이름> node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)
//        node tools/e2e/club-frame.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');   // PC 쪽은 스크롤바를 숨기지 않고 띄워요 (윈도우 PC 처럼 폭을 차지하는 스크롤바)
const B = 'http://127.0.0.1:8090', CLUB = process.env.CLUB || 'http://127.0.0.1:8091', SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const W = 430;
// 화면별 상자: 앱 영역 왼쪽 기준 위치·폭·글자 크기
const measure = () => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const root = document.querySelector('#app:not([hidden])') || document.querySelector('#loginScreen'), x0 = root.getBoundingClientRect().left;
  return [...root.querySelectorAll('h1,h2,h3,p,button,b,time,input,label,section,article,.mascot')].filter(vis)
    .map(e => { const r = e.getBoundingClientRect(); return [e.tagName + '#' + e.id + '.' + (e.getAttribute('class') || ''), Math.round(r.left - x0), Math.round(r.width), parseFloat(getComputedStyle(e).fontSize).toFixed(1)].join('|'); });
};
const DIALOGS = ['memoCancel', 'detail', 'passDialog', 'schedDialog', 'lessonPop', 'fortune'];
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins[0], phone = await chromium.launch(), br = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), errs = [];
  const run = async (name, width, height) => {
    const x = await (width <= 480 ? phone : br).newContext({ viewport: { width, height }, reducedMotion: 'reduce', deviceScaleFactor: SHOT ? 2 : 1 });
    const c = await x.newPage(); c.on('pageerror', e => errs.push(name + ': ' + e.message));
    const out = { tabs: [], over: [], dlg: {} }, shot = async n => { if (SHOT) await c.screenshot({ path: SHOT + '/' + name + '-' + n + '.png' }); };
    await c.goto(CLUB + '/index.html');
    await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
    out.login = await c.evaluate(measure); await shot('0-로그인');
    out.loginW = await c.evaluate(() => document.getElementById('loginScreen').getBoundingClientRect().width);
    await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
    await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(2000);
    await c.evaluate(() => { document.documentElement.dataset.bibi = 'off'; document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
    const nav = await c.$$('#mainNav button');
    for (let i = 0; i < nav.length; i++) {
      await nav[i].click(); await c.waitForTimeout(350);
      out.tabs.push(await c.evaluate(measure)); await shot((i + 1) + '-탭' + (i + 1));
      out.over.push(await c.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
    }
    await nav[0].click(); await c.waitForTimeout(300);
    out.box = await c.evaluate(() => {
      const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width, b: b.bottom }; };
      return { app: r('#app'), nav: r('#mainNav'), cw: document.body.getBoundingClientRect().width, ih: innerHeight, bg: getComputedStyle(document.body).backgroundColor, zoom: getComputedStyle(document.documentElement).zoom, tf: getComputedStyle(document.querySelector('#app')).transform };
    });
    for (const id of DIALOGS) {
      out.dlg[id] = await c.evaluate(id => {
        const d = document.getElementById(id);
        if (id === 'detail') openDetail('운동 방법', '<p>' + '무릎을 천천히 굽혔다가 올라와요. '.repeat(12) + '</p>');
        else if (id === 'schedDialog') openSched();
        else { if (id === 'passDialog') renderPassBody(); d.showModal(); }
        const b = d.getBoundingClientRect(), k = getComputedStyle(d, '::backdrop');
        return { l: b.left, r: b.right, w: b.width, kl: parseFloat(k.left), kw: parseFloat(k.width) };
      }, id);
      await c.waitForTimeout(300); await shot('팝업-' + id);
      await c.evaluate(id => document.getElementById(id).close(), id);
    }
    out.misc = await c.evaluate(() => {
      const t = document.getElementById('toast'), h = t.hidden, tx = t.textContent; t.hidden = false; t.textContent = '저장했어요. '.repeat(12); const a = t.getBoundingClientRect(); t.hidden = h; t.textContent = tx;
      rv = { id: 'x', title: '결과 리포트', html: '<p>리포트</p>', busy: false, err: '' }; drawRv(); const b = document.getElementById('rv').getBoundingClientRect(); rv = null; drawRv();
      return { tl: a.left, tr: a.right, rl: b.left, rw: b.width };
    });
    await x.close(); return out;
  };
  const views = [['폰430', 430, 932], ['PC1440', 1440, 900], ['PC1920', 1920, 1080], ['태블릿820', 820, 1180], ['폰393', 393, 852], ['폰360', 360, 740]];
  const R = {}; await Promise.all(views.map(async v => { R[v[0]] = await run(...v); }));
  const P = R['폰430'], near = (a, b) => Math.abs(a - b) <= 1;
  for (const [n] of views.slice(1, 4)) {
    const o = R[n], L = (o.box.cw - W) / 2;
    ok(near(o.box.app.w, W) && near(o.box.app.l, L), n + ' 앱 영역 430px·가운데 ' + JSON.stringify(o.box.app));
    ok(near(o.loginW, W), n + ' 로그인 화면 430px');
    ok(o.box.bg === 'rgb(233, 234, 237)' && o.box.tf === 'none' && +o.box.zoom === 1, n + ' 바깥 연한 회색, 확대·축소 없음');
    ok(o.box.nav.l >= o.box.app.l && o.box.nav.r <= o.box.app.r && near(o.box.nav.w, P.box.nav.w) && near(o.box.ih - o.box.nav.b, P.box.ih - P.box.nav.b), n + ' 하단 메뉴 = 앱 영역 안, 휴대폰과 같은 폭·높이');
    [o.login, ...o.tabs].forEach((t, i) => { const p = [P.login, ...P.tabs][i], d = t.filter((v, j) => v !== p[j]); ok(t.length === p.length && !d.length, n + (i ? ' 탭 ' + i : ' 로그인') + ' 글자·폭·위치 = 휴대폰 (' + t.length + '개)' + (d.length ? ' 다른 곳 ' + d.slice(0, 4).join(' / ') : '')); });
    for (const id of DIALOGS) { const d = o.dlg[id]; ok(d.l >= L && d.r <= L + W && near(d.w, P.dlg[id].w) && near(d.kl, L) && near(d.kw, W), n + ' 팝업 ' + id + '·뒤 어두운 막 = 앱 영역 안, 폭 ' + Math.round(d.w) + ' = 휴대폰 ' + Math.round(P.dlg[id].w)); }
    ok(o.misc.tl >= L && o.misc.tr <= L + W && near(o.misc.rl, L) && near(o.misc.rw, W), n + ' 알림 글·리포트 화면 앱 영역 안');
  }
  for (const [n, vw] of [views[0], views[4], views[5]]) ok(R[n].box.app.w === vw && R[n].misc.rw === vw && R[n].over.every(v => v <= 0), n + ' 화면 전체 폭·가로 밀림 없음');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close(); await phone.close();
})().catch(e => { console.error(e); process.exit(1); });
