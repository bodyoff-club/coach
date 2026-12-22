// PC 고객 목록: 이름 검색·구분 필터(진행중·종료·웰니스러버·선수)·정렬(위험도+가나다/가나다)·요약 카운트 = 표시 목록·서버 요청 없음 (26항목)
// PROJ=demo-list<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-list.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let api = 0; pg.on('request', r => { if (r.url().includes('/api')) api++; });
  await pg.goto(B + '/pc/index.html');
  await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  const names = () => pg.$$eval('#listTbl table.grid tbody tr', t => t.map(r => r.querySelector('td b').textContent));
  // 12-21 디자인 v2: 오늘의 컨디션 카드(#listSum .dg b 4개) + 표시 인원(#listCap, 걸러졌을 때만 '표시 N명 / 전체명')
  const sum = () => pg.evaluate(() => { const b = [...document.querySelectorAll('#listSum .dg b')].map(x => x.textContent); const t = (document.querySelector('#listCap') || {}).textContent; b.push(t && t.trim() ? t.trim().replace(/^표시\s*/, '').replace(/명\s*\/\s*/, ' / ') : document.querySelectorAll('#listTbl table.grid tbody tr').length + '명'); return b; });
  // 화면 메모리만 바꿔 다양한 상태 만들기: 한글 이름·종료/예정/미등록 수강권·주의/관찰/미입력
  await pg.evaluate(() => {
    const KO = ['홍길동', '김민지', '이서준', '박하늘', '최가온', '정다은', '강보람', '윤도윤'];
    const vis = visClients(), td = todayISO();
    vis.forEach((c, i) => { c.name = KO[i % KO.length] + (i >= KO.length ? ' ' + i : ''); });
    const setState = (c, st) => PX.passes.filter(p => p.clientId === c._id).forEach(p => { p.usage = Object.assign({}, p.usage, { state: st }); });
    setState(vis[1], '만료'); setState(vis[2], '예정');
    PX.passes = PX.passes.filter(p => p.clientId !== vis[3]._id);
    D.checkins = D.checkins.filter(x => ![vis[4]._id, vis[5]._id, vis[6]._id].includes(x.clientId));
    D.checkins.push({ _id: 'x1', clientId: vis[4]._id, date: td, sleep: 3, fatigue: 9, stress: 5 });
    D.checkins.push({ _id: 'x2', clientId: vis[5]._id, date: td, sleep: 3, fatigue: 9, stress: 5 });
    vis[0].type = '일반';
    renderAll();
  });
  const truth = await pg.evaluate(() => {
    const vis = visClients();
    return vis.map(c => ({ name: c.name, type: typeLabel(c), live: liveOf(c._id).length, up: upOf(c._id).length, all: passesOf(c._id).length, k: stat(c._id).k, st: memberState(c) }));
  });
  console.log('members', truth.length, 'live', truth.filter(x => x.live).length, 'ended', truth.filter(x => x.all && !x.live && !x.up).length, 'uponly', truth.filter(x => !x.live && x.up).length, 'nopass', truth.filter(x => !x.all).length, 'types', [...new Set(truth.map(x => x.type))], 'k', truth.map(x => x.k).join(''));
  await pg.selectOption('#listType', ''); await pg.waitForTimeout(150);   // [12-22] 처음 값은 진행중 (list-default.js) → 전체로 바꿔서 시험
  const n0 = await names(); T('기본 전체 인원', n0.length === truth.length, n0.length);
  // 기본 정렬: 위험도(주의>관찰>양호>미입력) + 가나다
  const R = { danger: 0, warn: 1, ok: 2, none: 3 }, col = new Intl.Collator('ko', { numeric: true }).compare;
  const exp = truth.slice().sort((a, b) => (a.st === '종료') - (b.st === '종료') || R[a.k] - R[b.k] || col(a.name, b.name)).map(x => x.name);
  T('기본 정렬 = 위험도+가나다', JSON.stringify(n0) === JSON.stringify(exp));
  let s = await sum(); T('요약 합 = 표시', +s[0] + +s[1] + +s[2] + +s[3] === n0.length && parseInt(s[4]) === n0.length, s);
  const api0 = api;
  // 정렬 전환
  await pg.selectOption('#listSort', 'name'); await pg.waitForTimeout(150);
  const n1 = await names(); T('가나다순', JSON.stringify(n1) === JSON.stringify(truth.map(x => x.name).sort(col)));
  await pg.selectOption('#listSort', 'risk'); await pg.waitForTimeout(150);
  T('기본으로 복귀', JSON.stringify(await names()) === JSON.stringify(exp));
  // 필터
  const F = { '진행중': x => x.live > 0 || x.up > 0, '종료': x => x.all > 0 && !x.live && !x.up, '웰니스러버': x => x.type === '웰니스러버', '선수': x => x.type === '선수' };
  for (const f of Object.keys(F)) {
    await pg.selectOption('#listType', f); await pg.waitForTimeout(150);
    const n = await names(), want = truth.filter(F[f]).map(x => x.name);
    const empty = await pg.locator('#listTbl .empty').count();
    T('필터 ' + f, want.length ? (n.length === want.length && want.every(w => n.includes(w))) : empty === 1, [n.length, want.length]);
    s = await sum(); T('  요약·표시 = 목록 (' + f + ')', +s[0] + +s[1] + +s[2] + +s[3] === n.length && parseInt(s[4]) === n.length, s);
  }
  T('진행중∩종료 없음', !truth.some(x => F['진행중'](x) && F['종료'](x)));
  T('웰니스+선수 = 전체', truth.filter(F['웰니스러버']).length + truth.filter(F['선수']).length === truth.length);
  // 검색 + 필터 AND
  await pg.selectOption('#listType', '선수');
  const pick = truth.find(F['선수']), q = pick.name.slice(-1);
  await pg.click('#listQ'); await pg.keyboard.type(q); await pg.waitForTimeout(150);
  let n = await names(), want = truth.filter(x => F['선수'](x) && x.name.includes(q)).map(x => x.name);
  T('검색+선수 AND', n.length === want.length && want.every(w => n.includes(w)), [q, n, want]);
  T('검색 중 포커스 유지', await pg.evaluate(() => document.activeElement.id === 'listQ'));
  s = await sum(); T('  요약 = 검색 결과', parseInt(s[4]) === n.length && s[4].includes('/'), s);
  T('지우기 버튼 보임', await pg.isVisible('#listQx'));
  // 공백·띄어쓰기 무시
  await pg.selectOption('#listType', ''); await pg.fill('#listQ', ' ' + pick.name.split('').join(' ') + ' '); await pg.waitForTimeout(150);
  T('띄어쓰기 무시 검색', (await names()).includes(pick.name));
  // 자동 새로고침(renderAll)이 와도 입력·포커스 유지
  await pg.focus('#listQ'); await pg.evaluate(() => renderAll());
  T('다시 그려도 검색어·포커스 유지', await pg.evaluate(() => document.activeElement.id === 'listQ' && document.getElementById('listQ').value.trim().length > 0));
  // 없는 이름
  await pg.fill('#listQ', '없는이름zz'); await pg.waitForTimeout(150);
  T('결과 없음 안내', (await pg.textContent('#listTbl')).includes('조건에 맞는 회원이 없어요'));
  await pg.click('#listQx'); await pg.waitForTimeout(150);
  T('지우기 → 전체', (await names()).length === truth.length && (await pg.inputValue('#listQ')) === '' && !(await pg.isVisible('#listQx')));
  T('검색·필터·정렬 중 서버 요청 없음', api === api0, [api0, api]);
  // 고객 열고 돌아와도 필터 유지
  await pg.selectOption('#listType', '웰니스러버'); await pg.click('#listTbl tr.click >> nth=0'); await pg.waitForTimeout(500);
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(300);
  T('목록 복귀 시 필터 유지', (await pg.inputValue('#listType')) === '웰니스러버');
  await pg.selectOption('#listType', ''); await pg.waitForTimeout(100);
  await pg.screenshot({ path: '/tmp/e2e/list.png' });
  await pg.fill('#listQ', pick.name.slice(0, 1)); await pg.selectOption('#listSort', 'name'); await pg.waitForTimeout(150);
  await pg.screenshot({ path: '/tmp/e2e/list-search.png' });
  T('콘솔 오류 없음', errs.length === 0, errs);
  console.log('passed', ok, 'failed', bad); await br.close();
})();
