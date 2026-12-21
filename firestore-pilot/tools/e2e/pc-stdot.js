// PC 회원 관리 상태 점 (12-21 진우님): 표 오른쪽 끝 '상태' 열 없앰 → 회원명 왼쪽 9px 원형 색 점(모바일처럼), 색·판정 그대로(stat().k),
// 마우스를 올리면 상태명 말풍선, 상태 정렬은 정렬 드롭다운(위험도 기본·상태 양호 먼저) 그대로, 남은 폭은 다른 칸이 나눠 씀(칸 숨김 기준 80px 좁게)
// PROJ=demo-stdot<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-stdot.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  // 화면 메모리만: 주의·관찰·양호·미입력·기록 없음 모두 나오게
  await pg.evaluate(() => {
    const vis = visClients(), td = todayISO();
    const ids = vis.slice(0, 5).map(c => c._id);
    D.checkins = D.checkins.filter(x => !ids.includes(x.clientId));
    D.checkins.push({ _id: 'd1', clientId: ids[0], date: td, sleep: 2, fatigue: 9, stress: 9 });
    D.checkins.push({ _id: 'd2', clientId: ids[1], date: td, sleep: 6, fatigue: 6, stress: 5 });
    D.checkins.push({ _id: 'd3', clientId: ids[2], date: td, sleep: 8, fatigue: 2, stress: 2 });
    D.checkins.push({ _id: 'd4', clientId: ids[3], date: addDays(td, -2), sleep: 7, fatigue: 3, stress: 3 });
    renderAll();
  });
  const api0 = api;
  const ths = await pg.$$eval('#listTbl thead th', t => t.map(x => x.textContent.replace(/[↕▲▼]/g, '').trim()));
  T('상태 머리글 없음 · 마지막 칸 = 7일 피로', !ths.includes('상태') && ths[ths.length - 1] === '7일 피로', ths);
  const rows = await pg.evaluate(() => [...document.querySelectorAll('#listTbl tbody tr.click')].map(r => {
    const c = visClients().find(x => x._id === r.dataset.id), s = stat(c._id), d = r.querySelector('td.cname .lsdot'), i = d && d.querySelector('.dot'), b = r.querySelector('td.cname b');
    const bi = i && i.getBoundingClientRect(), bb = b.getBoundingClientRect();
    return { k: s.k, label: s.label.replace(/^\S+\s/, ''), cls: i ? i.className : '', tip: d ? d.dataset.tip : '', aria: d ? d.getAttribute('aria-label') : '', w: bi && bi.width, h: bi && bi.height, left: bi && bi.right <= bb.left, bg: i ? getComputedStyle(i).backgroundColor : '', rad: i ? getComputedStyle(i).borderRadius : '', tds: r.children.length, lastTxt: r.lastElementChild.textContent.trim() };
  }));
  T('모든 행에 점 1개', rows.length > 0 && rows.every(r => r.cls), rows.length);
  T('점 종류 = 예전 판정(stat().k) 그대로', rows.every(r => r.cls === 'dot ' + r.k), rows.map(r => r.cls + '/' + r.k));
  const ks = new Set(rows.map(r => r.k));
  T('주의·관찰·양호·미입력 모두 나옴', ['danger', 'warn', 'ok', 'none'].every(k => ks.has(k)), [...ks]);
  const want = await pg.evaluate(() => { const g = v => { const e = document.createElement('i'); e.style.background = getComputedStyle(document.querySelector('main')).getPropertyValue(v); document.body.appendChild(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; }; return { danger: g('--ds-red'), warn: g('--ds-orange'), ok: g('--ds-green'), none: g('--ds-gray') }; });
  T('색 = 예전 상태 색(.dot: 빨강·주황·초록·회색)', rows.every(r => r.bg === want[r.k]), [want, [...new Set(rows.map(r => r.k + ' ' + r.bg))]]);
  T('크기 9px 원형', rows.every(r => Math.round(r.w) === 9 && Math.round(r.h) === 9 && r.rad === '50%'), rows[0]);
  T('회원명 왼쪽', rows.every(r => r.left));
  T('말풍선 글자 = 상태명(주의·관찰·양호·오늘 미입력/기록 없음) · 읽기 도구 이름', rows.every(r => r.tip === r.label && r.aria === '상태 ' + r.label), [...new Set(rows.map(r => r.tip))]);
  T('행 칸 수 = 머리글 수 · 마지막 칸이 상태 글자 아님', rows.every(r => r.tds === ths.length && !/^(주의|관찰|양호|오늘 미입력|기록 없음)$/.test(r.lastTxt)));
  // 마우스 올림 → 말풍선
  const dot = pg.locator('#listTbl tbody tr.click .lsdot').first();
  const op = () => pg.$eval('#listTbl tbody tr.click .lsdot', e => getComputedStyle(e, '::after').opacity);
  T('평소엔 말풍선 안 보임', (await op()) === '0');
  await dot.hover(); await pg.waitForTimeout(250);
  const tip = await pg.$eval('#listTbl tbody tr.click .lsdot', e => ({ o: getComputedStyle(e, '::after').opacity, c: getComputedStyle(e, '::after').content }));
  T('마우스 올리면 상태명 말풍선', tip.o === '1' && tip.c === JSON.stringify(rows[0].tip), tip);
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-점-말풍선.png', clip: { x: 0, y: (await pg.locator('#listTbl').boundingBox()).y - 10, width: 760, height: 300 } });
  await pg.mouse.move(5, 5);
  // 정렬 드롭다운 = 상태 정렬 그대로
  const opts = await pg.$$eval('#listSort option', o => o.map(x => x.value + ':' + x.textContent));
  T('정렬 드롭다운에 상태 정렬 2가지', opts.some(o => o.startsWith('risk:위험도')) && opts.some(o => o.startsWith('status_d:상태 양호 먼저')), opts.slice(0, 2));
  const R = { danger: 0, warn: 1, ok: 2, none: 3 };
  const order = () => pg.$$eval('#listTbl tbody tr.click .lsdot .dot', d => d.map(x => x.className.split(' ')[1]));
  let o = await order();
  T('기본(위험도) = 주의 → 관찰 → 양호 → 미입력', o.every((k, i) => !i || R[o[i - 1]] <= R[k]), o);
  await pg.selectOption('#listSort', 'status_d'); await pg.waitForTimeout(150); o = await order();
  const R2 = { ok: 0, warn: 1, danger: 2, none: 3 };
  T('상태 양호 먼저 = 양호 → 관찰 → 주의 → 미입력 끝', o.every((k, i) => !i || R2[o[i - 1]] <= R2[k]), o);
  await pg.selectOption('#listSort', 'risk'); await pg.waitForTimeout(150);
  // 컨디션 숫자 → 그 상태만 (점으로 확인)
  await pg.click('#listSum [data-v=warn]'); await pg.waitForTimeout(150); o = await order();
  T('관찰 숫자 → 관찰 점만', o.length > 0 && o.every(k => k === 'warn'), o);
  await pg.click('#listSum [data-v=warn]'); await pg.waitForTimeout(150);
  // 넓이: 칸이 넘치지 않고 남은 폭을 나눠 씀
  const lay = async w => { await pg.setViewportSize({ width: w, height: 1000 }); await pg.waitForTimeout(250); return pg.evaluate(() => { const t = document.querySelector('#listTbl'), sc = t.querySelector('.scroll'); return { over: sc.scrollWidth - sc.clientWidth, cols: [...t.querySelectorAll('thead th')].filter(x => x.offsetWidth).map(x => x.textContent.replace(/[↕▲▼]/g, '').trim()) }; }); };
  for (const [w, need] of [[1440, '7일 피로'], [1366, '7일 피로'], [1180, '최근 입력'], [1024, '수면'], [820, '특이사항']]) {
    const L = await lay(w);
    T(`${w}px: 가로 넘침 없음 · '${need}' 보임`, L.over <= 0 && L.cols.includes(need), L);
    if (SHOT && w === 1440) await pg.screenshot({ path: SHOT + '/1-회원관리-1440.png' });
    if (SHOT && w === 1180) await pg.screenshot({ path: SHOT + '/3-패드-1180.png' });
  }
  // 좁을 때 펼침 줄도 같은 칸 수
  await pg.setViewportSize({ width: 1024, height: 1000 }); await pg.waitForTimeout(200);
  await pg.locator('#listTbl tbody tr.click .xbtn').first().click(); await pg.waitForTimeout(150);
  const xr = await pg.evaluate(() => ({ cs: +document.querySelector('#listTbl tr.xrow td').colSpan, n: document.querySelectorAll('#listTbl thead th').length }));
  T('펼침 줄 colspan = 머리글 수', xr.cs === xr.n, xr);
  T('점·말풍선·정렬 동안 서버 요청 0', api === api0, [api0, api]);
  T('콘솔 오류 없음', errs.length === 0, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
