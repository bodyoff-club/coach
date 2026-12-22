// PC 고객 목록 머리글 클릭 정렬 (12-20·12-21): 특이사항·과제 뺀 모든 머리글(이름·구분·수강권·최근 입력·수면·피로·스트레스·통증·7일 평균; 12-21 상태 열 없앰, 상태 정렬은 드롭다운) → 누를 때마다 방향 전환, 방향 아이콘·aria-sort,
// 상단 '정렬' 드롭다운과 같은 값, 값 없는 회원(수면 미입력·수강권 없음)은 늘 끝, 기본은 위험도+가나다, 서버 요청 0
// PROJ=demo-sort<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-sort.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html');
  await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  // 화면 메모리만 바꿔 다양한 상태: 한글 이름·잔여 다양·수강권 없음/종료·수면 미입력
  await pg.evaluate(() => {
    const KO = ['홍길동', '김민지', '이서준', '박하늘', '최가온', '정다은', '강보람', '윤도윤', '서지우', '한예린'];
    const vis = visClients(), td = todayISO();
    vis.forEach((c, i) => { c.name = KO[i % KO.length] + (i >= KO.length ? ' ' + i : ''); c.type = i % 3 === 0 ? '웰니스러버' : '선수'; });
    PX.passes = PX.passes.filter(p => p.clientId !== vis[0]._id && p.clientId !== vis[1]._id);   // 수강권 없음 2명
    PX.passes.filter(p => p.clientId === vis[2]._id).forEach(p => { p.usage = Object.assign({}, p.usage, { state: '만료' }); });   // 종료 1명
    PX.passes.filter(p => p.clientId === vis[3]._id).forEach(p => { p.usage = Object.assign({}, p.usage, { state: '이용 중', left: 0 }); });   // 잔여 0
    D.checkins = D.checkins.filter(x => ![vis[4]._id, vis[5]._id, vis[6]._id, vis[7]._id].includes(x.clientId));   // 4·5 미입력
    D.checkins.push({ _id: 's0', clientId: vis[2]._id, date: td, sleep: 1, fatigue: 10, stress: 10 });   // 종료 회원이 '주의' 여도 맨 아래
    D.checkins.push({ _id: 's1', clientId: vis[6]._id, date: td, sleep: 2, fatigue: 8, stress: 1 });
    D.checkins.push({ _id: 's2', clientId: vis[7]._id, date: addDays(td, -3), sleep: 9, fatigue: 1, stress: 9 });
    renderAll();
  });
  await pg.selectOption('#listType', ''); await pg.waitForTimeout(150);   // [12-22] 처음 값은 진행중 (list-default.js) → 전체로 바꿔서 시험
  const truth = await pg.evaluate(() => { const R0 = { danger: 0, warn: 1, ok: 2 }; return visClients().map(c => { const s = stat(c._id), v = s.latest ? s.latest.sleep : null; return { name: c.name, end: memberState(c) === '종료' ? 1 : 0, type: typeLabel(c), k: s.k, date: s.latest ? Date.parse(s.latest.date) : null, fat: s.latest ? +s.latest.fatigue : null, str: s.latest ? +s.latest.stress : null, pain: +s.maxPain || 0, avg: s.avg7, status: s.k === 'none' ? null : R0[s.k], pass: liveOf(c._id).length || upOf(c._id).length ? passTotalLeft(c._id) : null, sleep: v === null || v === undefined || v === '' ? null : +v }; }); });
  console.log('members', truth.length, 'nopass', truth.filter(x => x.pass === null).length, 'nosleep', truth.filter(x => x.sleep === null).length, 'types', truth.filter(x => x.type === '웰니스러버').length);
  const col = new Intl.Collator('ko', { numeric: true }).compare, R = { danger: 0, warn: 1, ok: 2, none: 3 };
  const byKey = (k, dir) => truth.slice().sort((a, b) => { const x = a[k], y = b[k]; if (x === null || y === null) return (x === null) - (y === null) || col(a.name, b.name); return dir * (x - y) || col(a.name, b.name); }).map(x => x.name);
  const EXP = {
    risk: truth.slice().sort((a, b) => a.end - b.end || R[a.k] - R[b.k] || col(a.name, b.name)).map(x => x.name),
    name: truth.map(x => x.name).sort(col), name_d: truth.map(x => x.name).sort(col).reverse(),
    type: truth.slice().sort((a, b) => (a.type === '웰니스러버' ? 0 : 1) - (b.type === '웰니스러버' ? 0 : 1) || col(a.name, b.name)).map(x => x.name),
    type_d: truth.slice().sort((a, b) => (a.type === '선수' ? 0 : 1) - (b.type === '선수' ? 0 : 1) || col(a.name, b.name)).map(x => x.name),
    pass_d: byKey('pass', -1), pass: byKey('pass', 1), sleep: byKey('sleep', 1), sleep_d: byKey('sleep', -1),
    date_d: byKey('date', -1), date: byKey('date', 1), fat_d: byKey('fat', -1), fat: byKey('fat', 1), str_d: byKey('str', -1), str: byKey('str', 1),
    pain_d: byKey('pain', -1), pain: byKey('pain', 1), avg_d: byKey('avg', -1), avg: byKey('avg', 1), status_d: byKey('status', -1),
  };
  const st = () => pg.evaluate(() => ({
    names: [...document.querySelectorAll('#listTbl table.grid tbody tr')].map(r => r.querySelector('td b').textContent),
    sel: document.getElementById('listSort').value,
    on: [...document.querySelectorAll('th.sortth.on [data-act=listSortTh]')].map(b => b.dataset.v),
    icon: (document.querySelector('th.sortth.on .sorti') || {}).textContent || '',
    aria: [...document.querySelectorAll('th.sortth')].map(t => t.getAttribute('aria-sort')),
  }));
  const api0 = api;
  let s = await st();
  T('처음 = 위험도+가나다 (기본)', s.sel === 'risk' && JSON.stringify(s.names) === JSON.stringify(EXP.risk), s.sel);
  const ends = truth.filter(x => x.end).map(x => x.name);
  T('기본 정렬: 수강 종료 회원 = 맨 아래 (12-22)', ends.length > 0 && s.names.slice(-ends.length).every(n => ends.includes(n)), ends);
  T('처음엔 켜진 머리글 없음 (상태 열 없앰 12-21, 상태 정렬은 드롭다운)', s.on.length === 0 && s.aria.every(a => a === 'none'), s.on);
  T('정렬 머리글 = 특이사항·과제 뺀 전부', (await pg.$$eval('th.sortth button', b => b.map(x => x.dataset.v).join())) === 'name,type,pass,date,sleep,fat,str,pain,avg');
  const steps = [['name', 'name', '▲'], ['name', 'name_d', '▼'], ['name', 'name', '▲'], ['type', 'type', '▲'], ['type', 'type_d', '▼'], ['pass', 'pass_d', '▼'], ['pass', 'pass', '▲'], ['sleep', 'sleep', '▲'], ['sleep', 'sleep_d', '▼'],
    ['date', 'date_d', '▼'], ['date', 'date', '▲'], ['fat', 'fat_d', '▼'], ['fat', 'fat', '▲'], ['str', 'str_d', '▼'], ['str', 'str', '▲'],
    ['pain', 'pain_d', '▼'], ['pain', 'pain', '▲'], ['avg', 'avg_d', '▼'], ['avg', 'avg', '▲']];
  const lbl = { name: '이름 가나다순', name_d: '이름 역순', type: '웰니스러버 먼저', type_d: '선수 먼저', pass_d: '잔여 많은 순', pass: '잔여 적은 순', sleep: '수면 낮은 순', sleep_d: '수면 높은 순', date_d: '최근 입력 최신', date: '최근 입력 오래된', fat_d: '피로 높은', fat: '피로 낮은', str_d: '스트레스 높은', str: '스트레스 낮은', pain_d: '통증 높은', pain: '통증 낮은', avg_d: '7일 평균 높은', avg: '7일 평균 낮은', risk: '상태 주의 먼저(기본)', status_d: '상태 양호 먼저' };
  for (const [c, want, ic] of steps) {
    await pg.click(`th.sortth [data-act=listSortTh][data-v=${c}]`); await pg.waitForTimeout(120);
    s = await st();
    T(`${c} 클릭 → ${lbl[want]}`, JSON.stringify(s.names) === JSON.stringify(EXP[want]), JSON.stringify(s.names) === JSON.stringify(EXP[want]) ? undefined : [s.names, EXP[want]]);
    T(`  드롭다운 ${want} · 아이콘 ${ic} · aria`, s.sel === want && s.on.join() === c && s.icon === ic && s.aria.filter(a => a !== 'none').length === 1 && s.aria.includes(ic === '▲' ? 'ascending' : 'descending'), s);
    if (process.env.SHOT && ['pass_d', 'sleep', 'fat_d'].includes(want)) await pg.screenshot({ path: `${process.env.SHOT}/머리글-${want}.png`, clip: { x: 0, y: (await pg.locator('#listTbl').boundingBox()).y - 70, width: 1440, height: 560 } });
  }
  // 값 없는 회원은 방향과 상관없이 끝
  const tail = (k, names) => { const miss = truth.filter(x => x[k] === null).map(x => x.name); return names.slice(names.length - miss.length).every(n => miss.includes(n)); };
  T('수강권 없음 = 많은 순·적은 순 모두 끝', tail('pass', EXP.pass) && tail('pass', EXP.pass_d) && truth.some(x => x.pass === null));
  T('수면 미입력 = 낮은 순·높은 순 모두 끝', tail('sleep', EXP.sleep) && tail('sleep', EXP.sleep_d) && truth.some(x => x.sleep === null));
  // 드롭다운 → 머리글
  await pg.selectOption('#listSort', 'pass'); await pg.waitForTimeout(120); s = await st();
  T('드롭다운 수강권 적은 순 → 수강권 머리글 ▲', s.on.join() === 'pass' && s.icon === '▲' && JSON.stringify(s.names) === JSON.stringify(EXP.pass), s.on);
  await pg.selectOption('#listSort', 'status_d'); await pg.waitForTimeout(120); s = await st();
  T('드롭다운 상태 양호 먼저 → 순서·켜진 머리글 없음', s.sel === 'status_d' && s.on.length === 0 && JSON.stringify(s.names) === JSON.stringify(EXP.status_d), s.on);
  await pg.selectOption('#listSort', 'risk'); await pg.waitForTimeout(120); s = await st();
  T('드롭다운 기본(상태 주의 먼저) → 기본 순서·켜진 머리글 없음', s.on.length === 0 && JSON.stringify(s.names) === JSON.stringify(EXP.risk));
  T('상태 머리글 없음', (await pg.locator('#listTbl th', { hasText: /^상태/ }).count()) === 0);
  T('미입력 = 피로·스트레스·7일 평균·최근 입력·상태 모두 끝', ['fat', 'str', 'avg', 'date', 'status'].every(k => tail(k, EXP[k + '_d']) && (k === 'status' || tail(k, EXP[k]))));
  // 필터·검색·다시 그리기에도 정렬 유지
  await pg.click('th.sortth [data-act=listSortTh][data-v=sleep]'); await pg.selectOption('#listType', '선수'); await pg.waitForTimeout(120); s = await st();
  const wantF = EXP.sleep.filter(n => truth.find(x => x.name === n).type === '선수');
  T('구분 필터 + 수면 정렬', s.sel === 'sleep' && JSON.stringify(s.names) === JSON.stringify(wantF));
  await pg.evaluate(() => renderAll()); await pg.waitForTimeout(120); s = await st();
  T('다시 그려도 정렬·아이콘 유지', s.sel === 'sleep' && s.on.join() === 'sleep' && JSON.stringify(s.names) === JSON.stringify(wantF));
  await pg.selectOption('#listType', ''); await pg.click('#listQ'); await pg.keyboard.type('김'); await pg.waitForTimeout(120);
  await pg.click('th.sortth [data-act=listSortTh][data-v=name]'); await pg.waitForTimeout(120); s = await st();
  T('검색 중 머리글 클릭 → 검색어 유지', (await pg.inputValue('#listQ')) === '김' && s.sel === 'name' && s.names.every(n => n.includes('김')));
  await pg.click('[data-act=listQClear]');
  // 키보드로도 (머리글은 버튼)
  await pg.focus('th.sortth [data-act=listSortTh][data-v=type]'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); s = await st();
  T('키보드 Enter 로 정렬', s.sel === 'type');
  T('정렬 중 서버 요청 없음', api === api0, [api0, api]);
  // 상담 회원 모드엔 정렬 머리글 없음 (가나다만), 돌아오면 정렬 유지
  await pg.click('[data-act=listMode][data-v=lead]'); await pg.waitForTimeout(150);
  T('상담 회원 표엔 정렬 머리글 없음', (await pg.locator('th.sortth').count()) === 0);
  await pg.click('[data-act=listMode][data-v=member]'); await pg.waitForTimeout(150); s = await st();
  T('수강 회원으로 돌아오면 정렬 유지', s.sel === 'type' && s.on.join() === 'type');
  T('콘솔 오류 없음', errs.length === 0, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
