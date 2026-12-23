// PC 회원앱 페이지 정리 (12-21 진우님)
//  제목 줄 = 다른 메뉴와 같은 .dsh(30px·900·같은 위치) · 긴 설명 → 제목 옆 ? 도움말 · 기본 유예기간 = 오른쪽 작은 보조 글
//  필터 전체·유예 중·정지·홀딩·미발급·알림 꺼짐 · 표 수강 종료일·유예 종료일 · '종료 유예' → '유예 중'
//  이용 상태: 회원번호 없으면 '발급 전'(발급하면 열릴 상태는 작은 글씨) · 정기 알림 = 서버 accessRegularOk_ 와 같은 실제 작동 칩(작동·과제만·멈춤·꺼짐, 미발급은 —, 기기 없으면 알림함에만)
//  줄 오른쪽 › · 누르면 기존 좌우 분할 상세 · 강사 = 본인 회원만 · 상세 패널 같은 표기 · 서버 요청 0(필터·도움말)
//  실행: PLATFORM=1 PROJ=demo-appview<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-appview.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const run = async (fn, args) => JSON.parse(await (await fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) })).text());
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const D = n => new Date(Date.parse(T) + n * 864e5).toISOString().slice(0, 10);
const SHOT = process.env.SHOT, AD = 'adminPW1';
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await sleep(500); }
  const N = { g1: '유예 회원', g2: '유예 지난 회원', g3: '환불 완료 회원', g4: '대표 정지 회원', h1: '홀딩 회원', n1: '미발급 유예 회원' };
  const P = (cid, id, o) => ({ op: 'put', id, data: Object.assign({ clientId: cid, regular: 10, service: 0, cost: 500000, paid: D(-60), start: D(-60), end: D(-2), startMode: 'date', from: D(-60), used0: { regular: 0, service: 0 }, coach: 'admin', gen: 1, by: 'admin', createdAt: new Date().toISOString(), type: 'new' }, o || {}) });
  const b = await api(AD, { op: 'batch', ops: Object.keys(N).map(id => ({ col: 'clients', op: 'put', id: 'e2e_' + id, data: { name: N[id], owner: 'admin', type: '웰니스러버', createdAt: T } })) });
  const b2 = await run('applyOps_', ['passes', [P('e2e_g1', 'PE_g1'), P('e2e_g2', 'PE_g2', { end: D(-10) }), P('e2e_g3', 'PE_g3', { stop: { date: D(-1), status: '완료', actual: 1, amount: 1, reason: '환불' } }), P('e2e_g4', 'PE_g4'),
    P('e2e_h1', 'PE_h1', { end: D(60), hold: [D(-2), D(5)], holdReason: '시험' }), P('e2e_n1', 'PE_n1')]]);
  await run('bumpCols_', [['passes']]);
  ok(b.ok !== false && b2.ok, '시험 회원·수강권 준비 ' + (b.error || b2.error || ''));
  await api(AD, { op: 'tapp', act: 'set', clientId: 'e2e_g4', stop: { on: true, why: '시험 정지' } });
  for (const id of ['e2e_g1', 'e2e_g2', 'e2e_g3', 'e2e_g4', 'e2e_h1']) await api(AD, { op: 'cred', act: 'issue', clientId: id });
  const L0 = (await api(AD, { op: 'tapp', act: 'list' })).list, by = n => L0.find(x => x.name === n);
  const issued = L0.filter(x => x.memberNo && x.st === 'active' && !x.name.startsWith('유예')).sort((a, b) => a.name.localeCompare(b.name));
  const off = issued[0], dev = issued[1];
  await api(AD, { op: 'tapp', act: 'set', clientId: off.clientId, notify: false });
  const cr = (await run('rows_', ['creds'])).result.find(r => r._id === dev.clientId);
  await run('applyOps_', ['pushsubs', [{ op: 'put', id: 'e2e_sub1', data: { clientId: dev.clientId, v: cr.v, endpoint: 'https://example.invalid/x', at: new Date().toISOString() } }]]);
  const L = (await api(AD, { op: 'tapp', act: 'list' })).list, S = n => L.find(x => x.name === n);
  ok(S(N.g1).st === 'grace' && S(N.g2).st === 'expired' && S(N.g3).st === 'refunded' && S(N.g4).st === 'manual' && S(N.h1).st === 'hold' && S(N.n1).st === 'grace' && !S(N.n1).memberNo, '준비: 유예·유예 지남·환불·대표 정지·홀딩·미발급 유예 = 서버 상태');
  ok(L.find(x => x.clientId === dev.clientId).pushDevices === 1, '준비: 알림 기기 1대 회원');

  const br = await chromium.launch(), errs = [];
  const ctx = await br.newContext({ viewport: { width: 1440, height: 1000 } });
  const pc = await ctx.newPage(); pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', AD); await pc.click('[data-act=login]');
  await pc.waitForSelector('[data-act=nav][data-v=app]', { timeout: 20000 }); await sleep(800);
  const h2Of = async () => pc.evaluate(() => { const h = document.querySelector('main .dsh h2'); if (!h) return null; const cs = getComputedStyle(h), r = h.getBoundingClientRect(); return { t: h.textContent, fs: cs.fontSize, fw: cs.fontWeight, top: Math.round(r.top), left: Math.round(r.left) }; });
  await pc.click('[data-act=nav][data-v=pass]'); await sleep(800); const hp = await h2Of();
  await pc.click('[data-act=nav][data-v=app]'); await pc.waitForSelector('table.appgrid tbody tr', { timeout: 15000 }); await sleep(400);
  const ha = await h2Of();
  ok(ha && ha.t === '회원앱' && ha.fs === hp.fs && ha.fw === hp.fw && ha.top === hp.top && ha.left === hp.left, `제목 크기·굵기·위치 = 수강권 (${JSON.stringify(ha)} / ${JSON.stringify(hp)})`);
  ok(await pc.locator('main p.lead').count() === 0 && !(await pc.locator('main').innerText()).includes('회원을 누르면 그 회원의 로그인 정보'), '상단 긴 설명 없음');
  ok((await pc.locator('.dsh .appgrace').innerText()) === '기본 유예기간 7일', '기본 유예기간 = 제목 줄 오른쪽 보조 글');
  const gb = await pc.locator('.dsh .appgrace').boundingBox(), hb = await pc.locator('.dsh h2').boundingBox();
  ok(gb.x > 1000 && Math.abs((gb.y + gb.height / 2) - (hb.y + hb.height / 2)) < 8, '보조 글 오른쪽 끝·제목과 같은 줄');
  const fs = await pc.evaluate(() => getComputedStyle(document.querySelector('.dsh .appgrace')).fontSize); ok(parseFloat(fs) <= 14, '보조 글 작은 글씨 ' + fs);
  await log();
  await pc.click('.dsh [data-act=appHelp]'); await sleep(200);
  const help = await pc.locator('#appHelp').innerText();
  ok(help.includes('로그인 정보') && help.includes('정지·해제·유예 종료일 변경') && help.includes('발급 전') && help.includes('실제로 가는지'), '? 도움말: 예전 설명 + 상태·알림 표기 안내');
  ok(await pc.locator('.dsh [data-act=appHelp]').getAttribute('aria-expanded') === 'true', '도움말 aria-expanded');
  await pc.click('.dsh [data-act=appHelp]'); await sleep(200); ok(await pc.locator('#appHelp').count() === 0, '다시 누르면 닫힘');
  const fl = await pc.locator('.appf button').allInnerTexts();
  ok(JSON.stringify(fl.map(x => x.replace(/\s*\d+$/, ''))) === JSON.stringify(['전체', '유예 중', '정지', '홀딩', '미발급', '알림 꺼짐']), '필터 이름: ' + fl.join(' | '));
  const th = (await pc.locator('table.appgrid thead th').allInnerTexts()).map(x => x.replace(/[▲▼↕]/g, '').trim());
  ok(th.includes('수강 종료일') && th.includes('유예 종료일') && th.includes('이용 상태') && th.includes('정기 알림') && !th.includes('수강 종료') && !th.includes('유예 종료'), '표 머리글: ' + th.join(' | '));
  const row = n => pc.locator('table.appgrid tbody tr', { has: pc.locator(`td:first-child b:text-is("${n}")`) });
  const cells = async n => (await row(n).locator('td').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim());
  let c = await cells(N.g1);
  ok(c[1].startsWith('유예 중') && !(await pc.locator('table.appgrid').innerText()).includes('종료 유예'), `유예 → '유예 중' (${c[1]})`);
  ok(c[4] === D(5), '유예 종료일 칸 ' + c[4]);
  ok(c[6].startsWith('멈춤') && c[6].includes('수업일지·답장만'), `유예 회원 정기 알림 = 멈춤 · 수업일지·답장만 (${c[6]})`);
  c = await cells(N.n1);
  ok(c[1].startsWith('발급 전') && c[1].includes('발급하면 유예 중') && c[2] === '미발급' && c[6] === '—', `미발급 유예 회원: 상태 발급 전·발급하면 유예 중 / 알림 — (${c.join(' / ')})`);
  const pre = L.find(x => !x.memberNo && x.st === 'active'); c = await cells(pre.name);
  ok(c[1] === '발급 전 발급하면 이용 중' && c[6] === '—' && c[5] === '—', `미발급 이용 회원: '이용 중' 대신 발급 전 (${c.join(' / ')})`);
  c = await cells(N.g2); ok(c[1].startsWith('정지') && c[1].includes('유예 끝남') && c[6].startsWith('멈춤') && c[4].includes('(지남)'), `유예 지남: 정지·유예 끝남·알림 멈춤 (${c.join(' / ')})`);
  c = await cells(N.g3); ok(c[1].includes('환불 완료') && c[6].startsWith('멈춤'), '환불 완료: 정지·멈춤');
  c = await cells(N.g4); ok(c[1].includes('대표 정지 · 시험 정지') && c[6].startsWith('멈춤'), `대표 정지: 사유 표시 (${c[1]})`);
  c = await cells(N.h1); ok(c[1].startsWith('홀딩 중') && c[6].startsWith('과제만'), `홀딩: 과제만 (${c[6]})`);
  c = await cells(off.name); ok(c[6].startsWith('꺼짐'), `알림 끈 회원 = 꺼짐 (${c[6]})`);
  c = await cells(dev.name); ok(c[6] === '작동' && c[5] === '1대', `기기 있는 회원 = 작동 (${c[6]})`);
  const nodev = L.find(x => x.memberNo && x.st === 'active' && x.notify && !x.pushDevices); c = await cells(nodev.name);
  ok(c[6] === '작동 알림 기기 없음 · 알림함에만', `기기 없는 회원 = 작동 · 알림함에만 (${c[6]})`);
  ok(await row(N.g1).locator('td.phgo').innerText() === '›', '줄 오른쪽 › 화살표');
  const chipH = await row(dev.name).locator('td.appst').nth(1).locator('.chip').boundingBox(); ok(chipH && chipH.height < 26, '정기 알림 = 작은 칩 ' + (chipH && chipH.height));
  // 필터
  const fcount = async k => { await pc.click(`.appf [data-act=appFilter][data-v=${k}]`); await sleep(150); return pc.locator('table.appgrid tbody tr').count(); };
  ok(await fcount('grace') === L.filter(x => x.st === 'grace').length, '유예 중 필터 = 유예 회원');
  ok(await fcount('stop') === L.filter(x => x.blocked && x.st !== 'lead').length, '정지 필터');
  ok(await fcount('hold') === 1, '홀딩 필터');
  ok(await fcount('nono') === L.filter(x => !x.memberNo && x.st !== 'lead').length, '미발급 필터');
  ok(await fcount('off') === 1, '알림 꺼짐 필터');
  await pc.click('.appf [data-act=appFilter][data-v=all]'); await sleep(150);
  ok((await log()).length === 0, '도움말·필터 = 서버 요청 0');
  // 머리글 정렬 (12-21 2차)
  const ko = new Intl.Collator('ko', { numeric: true }).compare;
  const colVals = async k => (await pc.locator('table.appgrid tbody tr').evaluateAll((rs, k) => rs.map(r => r.children[k].innerText.replace(/\s+/g, ' ').trim()), k));
  const sortTh = async v => { await pc.click(`table.appgrid th [data-act=appSortTh][data-v=${v}]`); await sleep(150); };
  const thv = await pc.locator('table.appgrid th.sortth').allInnerTexts();
  ok(thv.map(x => x.replace(/[▲▼↕\s]/g, '')).join(',') === '회원명,이용상태,회원번호,수강종료일,유예종료일', '정렬 머리글 5칸: ' + thv.join(' | ').replace(/\n/g, ''));
  await sortTh('name'); let v = await colVals(0);
  ok(v.join() === v.slice().sort(ko).join(), '회원명 ▲ 가나다순');
  ok(await pc.locator('th.sortth.on').getAttribute('aria-sort') === 'ascending', 'aria-sort ascending');
  await sortTh('name'); v = await colVals(0); ok(v.join() === v.slice().sort(ko).reverse().join(), '다시 누르면 ▼ 역순');
  const sortedWithBlankEnd = (vals, blank, desc) => { const has = vals.filter(x => !blank(x)), no = vals.filter(blank); const ok1 = has.join() === has.slice().sort((a, b) => desc ? ko(b, a) : ko(a, b)).join(); const idx = vals.findIndex(blank); return ok1 && (idx < 0 || vals.slice(idx).every(blank)); };
  await sortTh('no'); v = await colVals(2); ok(sortedWithBlankEnd(v, x => x === '미발급', false) && v[0] === '1001', '회원번호 ▲ 번호순 · 미발급 끝');
  await sortTh('no'); v = await colVals(2); ok(sortedWithBlankEnd(v, x => x === '미발급', true) && v[v.length - 1] === '미발급', '회원번호 ▼ · 미발급 여전히 끝');
  await sortTh('end'); v = await colVals(3); ok(sortedWithBlankEnd(v, x => x === '—', false) && v[0] !== '—', '수강 종료일 ▲ 빠른 순 · 없음 끝');
  await sortTh('end'); v = await colVals(3); ok(sortedWithBlankEnd(v, x => x === '—', true), '수강 종료일 ▼ 늦은 순 · 없음 끝');
  await sortTh('grace'); v = (await colVals(4)).map(x => x.replace(' (지남)', '')); ok(sortedWithBlankEnd(v, x => x === '—', false) && v[0] !== '—', '유예 종료일 ▲ · 없음 끝 (' + v.slice(0, 4).join(',') + ')');
  await sortTh('st'); v = await colVals(1); const ord = ['이용 중', '이용 예정', '홀딩 중', '유예 중', '발급 전', '정지', '상담 회원'], rk = x => ord.findIndex(o => x.startsWith(o));
  ok(v.every((x, i) => i === 0 || rk(v[i - 1]) <= rk(x)) && v[0].startsWith('이용 중'), '이용 상태 ▲ 이용 중 → 예정 → 홀딩 → 유예 중 → 발급 전 → 정지');
  await sortTh('st'); v = await colVals(1); ok(v[0].startsWith('정지') || v[0].startsWith('상담'), '이용 상태 ▼ 반대');
  await pc.click('.appf [data-act=appFilter][data-v=grace]'); await sleep(150); ok(await pc.locator('th.sortth.on [data-v=st]').count() === 1, '필터 바꿔도 정렬 유지');
  await pc.click('.appf [data-act=appFilter][data-v=all]'); await sleep(150); await sortTh('name');
  ok((await log()).length === 0, '정렬 = 서버 요청 0');
  // 담당 강사 드롭다운 (12-23 진우님: 이용 상태가 이미 버튼 묶음이라 드롭다운): 회원 관리 담당 강사 탭과 같은 이름·순서, 대표만
  const opts = (await pc.locator('#appCoach option').allInnerTexts()).map(x => x.replace(/\s*\(\d+명\)$/, '').trim());
  await pc.click('[data-act=nav][data-v=list]'); await sleep(500); const lt = (await pc.locator('.lsub .slottabs button').allInnerTexts()).map(x => x.replace(/\s*\d+$/, '').trim());
  await pc.click('[data-act=nav][data-v=app]'); await pc.waitForSelector('table.appgrid tbody tr', { timeout: 15000 }); await sleep(300); await log();
  ok(opts.length > 1 && opts.join() === lt.join(), `담당 강사 드롭다운 = 회원 관리 강사 탭과 같은 순서 (${opts.join(' · ')})`);
  ok(await pc.locator('#appCoach').inputValue() === 'all', '처음 = 전체');
  const tb = await pc.locator('.apptool').boundingBox(), cb = await pc.locator('#appCoach').boundingBox();
  ok(cb && cb.y >= tb.y && cb.y + cb.height <= tb.y + tb.height + 1, '드롭다운 = 필터·검색과 같은 툴바');
  const aMine = (await api('step1PW1', { op: 'tapp', act: 'list' })).list; await log();   // 시험이 직접 부른 요청은 빼고 세요
  await pc.selectOption('#appCoach', 'step1'); await sleep(200);
  const aRows = await pc.locator('table.appgrid tbody tr td:first-child b').allInnerTexts();
  ok(aRows.length === aMine.length && aRows.every(n => aMine.some(x => x.name === n)), `강사 고르면 그 강사 담당 회원 ${aMine.length}명 (강사 화면과 같은 명단)`);
  ok((await pc.locator('#appCoach option[value=step1]').innerText()).endsWith(`(${aMine.length}명)`), '드롭다운에 인원 표시');
  ok(+(await pc.locator('.appf [data-v=all] .n').innerText()) === aMine.length, '필터 숫자도 고른 강사 기준');
  await pc.click('.appf [data-act=appFilter][data-v=nono]'); await sleep(150);
  ok(await pc.locator('table.appgrid tbody tr').count() === aMine.filter(x => !x.memberNo && x.st !== 'lead').length, '강사 + 미발급 필터 같이');
  await sortTh('name'); ok(await pc.locator('#appCoach').inputValue() === 'step1', '정렬해도 강사 선택 유지');
  if (SHOT) await pc.screenshot({ path: SHOT + '/7-강사-드롭다운.png' });
  await pc.click('.appf [data-act=appFilter][data-v=all]'); await pc.selectOption('#appCoach', 'all'); await sleep(200);
  ok(await pc.locator('table.appgrid tbody tr').count() === L.length, '전체로 돌아오면 전체 ' + L.length + '명');
  ok((await log()).length === 0, '강사 드롭다운 = 서버 요청 0');
  // 상세 (기존 좌우 분할)
  await row(N.g1).click(); await pc.waitForSelector('#appDetail .panel:has(h3:has-text("회원앱 이용")) .sum', { timeout: 15000 });
  const sp = await pc.evaluate(() => { const a = document.querySelector('.appsplit.on'), t = document.querySelector('.apptbl'), d = document.getElementById('appDetail'); return a && t && d && d.getBoundingClientRect().left > t.getBoundingClientRect().right - 2; });
  ok(sp, '줄 누르면 오른쪽 상세 (좌우 분할 그대로)');
  const pt = (await pc.locator('#appDetail .panel:has(h3:has-text("회원앱 이용")) .sum').innerText()).replace(/\s+/g, ' ');
  ok(pt.includes('이용 상태 유예 중') && pt.includes('유예 종료일 ' + D(5)) && pt.includes('정기 알림 멈춤') && pt.includes('설정 켬') && !pt.includes('종료 유예'), '상세 표기 = 목록과 같음: ' + pt);
  ok(await pc.locator('#appDetail [data-act=appAsk][data-v=grace]').count() === 1, '대표 상세 버튼 그대로 (유예 종료일 변경)');
  if (SHOT) { await pc.screenshot({ path: SHOT + '/2-상세-1440.png' }); }
  await pc.click('#appDetail [data-act=appClose]'); await sleep(200);
  if (SHOT) { await pc.click('.dsh [data-act=appHelp]'); await sleep(150); await pc.screenshot({ path: SHOT + '/3-도움말.png' }); await pc.click('.dsh [data-act=appHelp]'); await sleep(150); await pc.evaluate(() => scrollTo(0, 0)); await pc.screenshot({ path: SHOT + '/1-회원앱-1440.png' }); }
  // 넓이별 넘침
  for (const w of [1180, 1024, 820, 390]) {
    await pc.setViewportSize({ width: w, height: 900 }); await sleep(300);
    const ov = await pc.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(ov <= 0, `${w}px 가로 넘침 없음 (${ov})`);
    if (SHOT && (w === 1024 || w === 390)) await pc.screenshot({ path: SHOT + `/4-${w}.png` });
  }
  await ctx.close();
  // 강사
  const c2 = await br.newContext({ viewport: { width: 1440, height: 1000 } }), m = await c2.newPage(); m.on('pageerror', e => errs.push(e.message));
  await m.goto(B + '/pc/index.html'); await m.fill('#pw', 'step1PW1'); await m.click('[data-act=login]');
  await m.waitForSelector('[data-act=nav][data-v=app]', { timeout: 20000 }); await sleep(600);
  await m.click('[data-act=nav][data-v=app]'); await m.waitForSelector('table.appgrid tbody tr', { timeout: 15000 });
  const mine = (await api('step1PW1', { op: 'tapp', act: 'list' })).list;
  ok(await m.locator('table.appgrid tbody tr').count() === mine.length, `강사: 본인 회원만 ${mine.length}명`);
  ok(await m.locator('main .dsh h2').innerText() === '회원앱' && await m.locator('.dsh .appgrace').count() === 1, '강사: 같은 제목 줄·보조 글');
  ok(await m.locator('#appCoach').count() === 0, '강사: 담당 강사 드롭다운 없음');
  await m.click('.dsh [data-act=appHelp]'); await sleep(150);
  ok((await m.locator('#appHelp').innerText()).includes('정기 알림 켜기·끄기') && !(await m.locator('#appHelp').innerText()).includes('유예 종료일 변경'), '강사 도움말: 강사가 할 수 있는 것만');
  if (SHOT) await m.screenshot({ path: SHOT + '/5-강사.png' });
  await c2.close(); await br.close();
  ok(errs.length === 0, '화면 오류 없음 ' + errs.join(' | '));
})();
