// [12-18 진우님] 모바일 운동검사 '검사 결과' 탭 = 회원앱과 같은 값·그래프 + 과제 운동 라이브러리 자동 불러오기 + 상단 상태바 색
//  실행: PROJ=demo-res<새 이름> node tools/e2e/server.js hosting/out/team & → node tools/e2e/m-result.js
//  - 발행본 3건(첫·직전·최신) 방사형 값·항목별 점수가 회원앱(view)과 같음, 검사일·검사자 표시, 예전 검사 선택 시 그 검사까지 비교
//  - 심폐지구력 공개 결과(기록·페이스·변화·그래프) = 회원앱, 강사는 담당 회원만
//  - 과제: 라이브러리 검색·선택 → 이름·하는 방법·영상·느낌·중단 기준, 과제에서 고쳐도 라이브러리 그대로, 직접 입력, 회원앱에 설명·영상 표시
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (req, pass = 'adminPW1') => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const mapi = async req => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(req) })).text());
const WL = { fmsSq: '2', fmsHsL: '2', fmsHsR: '1', fmsLuL: '2', fmsLuR: '2', fmsShL: '3', fmsShR: '2', fmsAsL: '2', fmsAsR: '2', fmsPu: '1', fmsRsL: '2', fmsRsR: '2', ankL: '8', ankR: '11', cr2: '15', cr2Lum: '0', cr2SupL: '0', cr2SupR: '1', olsL: '20', olsR: '30', spL: '40', spR: '30', prone: '60', shpL: '25', shpR: '30' };
const DROP = ['_id', 'owner', 'coachOpinion', 'coachHome', 'coachNext'];
const snapOf = a => { const o = {}; Object.keys(a).forEach(k => { if (!DROP.includes(k)) o[k] = a[k]; }); return o; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins[0], cid = mem.clientId;
  await api({ op: 'batch', ops: [{ op: 'patch', col: 'clients', id: cid, data: { type: '웰니스러버', dob: '1985-05-01', sex: '여' } }] });
  // 검사 3건 (첫·직전·최신) + 최신 날에 12분 달리기, 지난 검사에 5분·12분
  const rows = [
    { _id: 'aR1', clientId: cid, date: '2026-10-02', examiner: '민지', examinerSlot: 'step1', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '1', ankL: '5', runTest: '12분', runDist: '1800' },
    { _id: 'aR2', clientId: cid, date: '2026-11-05', examiner: '내 회원', examinerSlot: 'admin', sex: '여', dob: '1985-05-01', ...WL, runTest: '5분', runDist: '900' },
    { _id: 'aR3', clientId: cid, date: '2026-12-10', examiner: '준호', examinerSlot: 'staff2', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '3', fmsPu: '3', ankL: '12', runTest: '12분', runDist: '2050' }
  ];
  const now = new Date().toISOString();
  await api({ op: 'batch', ops: rows.map(r => ({ op: 'put', col: 'assessments', id: r._id, data: Object.assign({}, r, { updatedAt: now }) })).concat(rows.map((r, i) => ({ op: 'put', col: 'apub', id: r._id, data: { clientId: cid, date: r.date, snap: snapOf(r), at: '2026-12-1' + i + 'T01:00:00.000Z' } }))) });
  const br = await chromium.launch(), errs = [];
  // 심폐 공개 = PC 화면의 runSnap 그대로 (PC '공개' 버튼과 같은 값)
  const p = await br.newPage({ viewport: { width: 1300, height: 900 } }); p.on('pageerror', e => errs.push('pc ' + e.message)); p.on('dialog', d => d.accept());
  await p.goto(B + '/pc/index.html'); await p.fill('#pw', 'adminPW1'); await p.click('[data-act=login]'); await p.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const all0 = (await api({ op: 'tall', full: true })).all.data, cl0 = all0.clients.find(x => x._id === cid), r3 = all0.assessments.find(x => x._id === 'aR3');
  const snap = await p.evaluate(([c, r]) => runSnap(c, r, calc(r, PAR), true), [cl0, r3]);
  await api({ op: 'batch', ops: [{ op: 'put', col: 'results', id: cid, data: { clientId: cid, snap, pubAt: now, updatedAt: now } }] });
  await p.close();
  // 회원앱이 받는 값 (view)
  const lg = await mapi({ op: 'login', memberNo: mem.memberNo, pw: mem.pw }), V = await mapi({ op: 'view', token: lg.session });
  ok(V.ok && V.assess && V.assess.n === 3, '회원앱 발행본 3건 (' + (V.assess && V.assess.n) + ')');
  // 강사 서버 조회 (texam)
  const X = await api({ op: 'texam', cid });
  ok(X.ok && JSON.stringify(X.assess.recs.map(r => [r.no, r.kind, r.date, r.s])) === JSON.stringify(V.assess.recs.map(r => [r.no, r.kind, r.date, r.s])) && JSON.stringify(X.assess.axes) === JSON.stringify(V.assess.axes), '기능평가 값 = 회원앱 (축 ' + X.assess.axes.length + '개, 최신 ' + JSON.stringify(X.assess.recs[2].s).slice(0, 80) + '…)');
  ok(JSON.stringify(X.cardio) === JSON.stringify(V.cardio) && X.result && V.result && X.result.recTxt === V.result.recTxt && X.result.vo2 === V.result.vo2 && JSON.stringify(X.result.change) === JSON.stringify(V.result.change), '심폐 기록·결과 = 회원앱 (' + X.result.recTxt + ', VO2 ' + X.result.vo2 + ')');
  ok(X.pubs.length === 3 && X.pubs[0].examiner === '준호' && X.pubs[2].examiner === '민지' && X.pubs[1].examiner && X.assess.recs.map(r => r.examiner).join() === '민지,' + X.pubs[1].examiner + ',준호', '검사자 표시 ' + X.pubs.map(x => x.date + ' ' + x.examiner).join(' / '));
  ok(X.result.examiner === '준호', '심폐 검사자 ' + X.result.examiner);
  const X2 = await api({ op: 'texam', cid, until: '2026-11-05' });
  ok(X2.assess.n === 2 && X2.assess.recs.map(r => r.date).join() === '2026-10-02,2026-11-05', '예전 검사 선택 → 그 검사까지 비교 (' + X2.assess.recs.map(r => r.kind + ' ' + r.date).join(', ') + ')');
  const other = (await api({ op: 'tall', full: true })).all.data.clients.find(c => c.owner === 'admin' && c._id !== cid);
  const F = await api({ op: 'texam', cid: other._id }, 'step1PW1');
  ok(!F.ok && F.error === 'FORBIDDEN', '강사는 담당 아닌 회원 결과 못 봄 (' + F.error + ')');
  // 모바일 화면
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(400);
  const top0 = await m.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.body).backgroundColor, document.getElementById('sbar') && getComputedStyle(document.getElementById('sbar')).backgroundColor]);
  ok(top0[0] === '#ffffff' && top0[1] === 'rgb(255, 255, 255)' && top0[1] === top0[2], '홈(흰 배경) 상단 색 = 앱 배경 ' + top0.join(' / '));
  await m.evaluate(id => { const i = people.findIndex(x => x && x._id === id); init(i); push('member', i); t = 3; s = 2; draw(); }, cid);
  await m.waitForSelector('.radar-card svg', { timeout: 15000 }); await m.waitForTimeout(300);
  const tabsTxt = await m.locator('.memberAssessmentTabs').innerText();
  ok(/기능평가[\s\S]*심폐지구력[\s\S]*검사 결과[\s\S]*결과리포트/.test(tabsTxt), '하위 탭 ' + tabsTxt.replace(/\s+/g, ' '));
  const ui = await m.evaluate(() => ({ polys: document.querySelectorAll('.radar-card polygon.radar-first,.radar-card polygon.radar-previous,.radar-card polygon.radar-latest').length, legend: document.querySelector('.radar-key').innerText, who: document.querySelector('.exWho').innerText, rows: [...document.querySelectorAll('.radar-details tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ')), chips: [...document.querySelectorAll('.exPickList button')].map(b => b.innerText.replace(/\s+/g, ' ')), hero: document.querySelector('.cardio-hero').innerText.replace(/\s+/g, ' '), chart: !!document.querySelector('.cardio-test-chart svg path.cardio-test-line') }));
  ok(ui.polys === 3 && /첫 검사[\s\S]*직전[\s\S]*최신/.test(ui.legend), '방사형 그래프 3겹 ' + ui.legend.replace(/\s+/g, ' '));
  ok(ui.rows.length === X.assess.axes.length && X.assess.axes.every((a, i) => ui.rows[i].includes(a) && ui.rows[i].endsWith(String(X.assess.recs[2].s[a] ?? '–'))), '항목별 점수 표 ' + ui.rows.length + '줄 = 서버 값 (' + ui.rows[0] + ')');
  ok(/준호/.test(ui.who) && /민지/.test(ui.who) && ui.chips.length === 3, '검사일·검사자 ' + ui.chips.join(' | '));
  ok(ui.hero.includes(X.result.recTxt) && /검사자 준호/.test(ui.hero) && ui.chart, '심폐 결과 카드·변화 그래프 ' + ui.hero.slice(0, 90));
  await m.screenshot({ path: '/tmp/e2e/m-result-1.png' });
  await m.screenshot({ path: '/tmp/e2e/m-result-full.png', fullPage: true });
  await m.click('.exPickList button:nth-child(2)'); await m.waitForFunction(() => document.querySelector('.radar-key') && /선택 검사/.test(document.querySelector('.radar-key').innerText), null, { timeout: 10000 });
  const leg2 = await m.locator('.radar-key').innerText();
  ok(/첫 검사[\s\S]*선택 검사/.test(leg2) && !/직전/.test(leg2), '11/5 검사 선택 → ' + leg2.replace(/\s+/g, ' '));
  await m.screenshot({ path: '/tmp/e2e/m-result-pick.png' });
  // 팝업 열면 상단도 어둡게, 닫으면 원래대로
  await m.evaluate(() => panel('시험', '<p>팝업</p>')); await m.waitForTimeout(150);
  const dim = await m.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.getElementById('sbar')).backgroundColor]);
  ok(dim[0] === '#909090' && dim[1] === 'rgb(144, 144, 144)' && await m.evaluate(() => document.getElementById('sbar').parentNode === sheet), '팝업 열림 → 상단도 같은 정도로 어둡게(팝업 층 안) ' + dim.join(' / '));
  await m.evaluate(() => sheet.close()); await m.waitForTimeout(150);
  ok(await m.evaluate(() => document.querySelector('meta[name=theme-color]').content) === '#ffffff' && await m.evaluate(() => document.getElementById('sbar').parentNode === document.body), '팝업 닫힘 → 원래 색');
  await m.evaluate(() => { go(4); }); await m.waitForTimeout(200);
  const sch = await m.evaluate(() => [document.getElementById('app').classList.contains('white'), document.querySelector('meta[name=theme-color]').content]);
  ok(sch[1] === (sch[0] ? '#ffffff' : '#fcf9ef'), '스케줄 화면 상단 색 ' + sch.join(' / '));
  // 과제: 운동 라이브러리
  await m.evaluate(id => { const i = people.findIndex(x => x && x._id === id); init(i); t = 4; day = D; idx = -1; edit = 'a'; push('write', i); }, cid);
  await m.waitForSelector('form input[name=name]');
  ok(await m.locator('form datalist').count() === 0, '예전 datalist 없음 (iOS 드롭다운 문제)');
  await m.click('form input[name=name]'); await m.waitForTimeout(400);
  const n0 = await m.locator('#exLib button').count();
  ok(n0 >= 60, '입력칸 누르면 목록 ' + n0 + '개');
  await m.fill('form input[name=name]', '브릿지'); await m.waitForTimeout(200);
  const hits = await m.locator('#exLib button').allInnerTexts();
  ok(hits.length >= 1 && hits.every(h => /브릿지/.test(h)), '검색 실시간 필터 ' + hits.map(h => h.split('\n')[0]).join(', '));
  await m.screenshot({ path: '/tmp/e2e/m-tasklib-search.png' });
  const lib0 = await m.evaluate(() => JSON.stringify(TEAM_EXLIB.find(e => e.name === '글루트 브릿지')));
  await m.locator('#exLib button', { hasText: '글루트 브릿지' }).first().tap(); await m.waitForTimeout(200);
  const got = await m.evaluate(() => { const f = document.querySelector('form'); return { name: f.elements.name.value, note: f.elements.note.value, feel: f.elements.feel.value, stop: f.elements.stop.value, video: f.elements.video.value, reps: f.elements.reps.value, sets: f.elements.sets.value, hidden: document.getElementById('exLib').hidden }; });
  ok(got.name === '글루트 브릿지' && got.note.split('\n').length === 3 && got.feel && got.stop && got.hidden, '선택 → 이름·하는 방법(3단계)·느낌·중단 기준 자동 입력 ' + JSON.stringify(got).slice(0, 160));
  await m.fill('form textarea[name=note]', got.note + '\n천천히 내려와요'); await m.fill('form input[name=video]', 'https://youtu.be/dQw4w9WgXcQ');
  await m.evaluate(() => document.querySelector('form button.btn, form button:not([type=button])').click()); await m.waitForTimeout(1800);
  const D2 = (await api({ op: 'tall', full: true })).all.data;
  const task = D2.tasks.filter(x => x.clientId === cid && x.name === '글루트 브릿지').pop();
  ok(task && task.how.split(' / ').length === 4 && /천천히 내려와요$/.test(task.how) && task.video === 'https://youtu.be/dQw4w9WgXcQ' && task.feel && task.stop, '과제 저장 (하는 방법 4단계 · 영상 · 느낌 · 중단 기준)');
  ok(await m.evaluate(() => JSON.stringify(TEAM_EXLIB.find(e => e.name === '글루트 브릿지'))) === lib0 && !D2.exercises.some(e => e.name === '글루트 브릿지'), '라이브러리 원본 그대로 (과제에서 고쳐도)');
  // 직접 입력
  await m.evaluate(id => { const i = people.findIndex(x => x && x._id === id); init(i); t = 4; day = D; idx = -1; edit = 'a'; push('write', i); }, cid);
  await m.waitForSelector('form input[name=name]'); await m.fill('form input[name=name]', '직접 쓴 과제 (시험)'); await m.waitForTimeout(150);
  ok(/라이브러리에 없는 운동/.test(await m.locator('#exLib').innerText()) && await m.inputValue('form input[name=name]') === '직접 쓴 과제 (시험)', '직접 입력 유지');
  // 회원앱에서 과제 설명·영상 링크
  const V2 = await mapi({ op: 'view', token: lg.session });
  const mt = (V2.tasks || []).find(x => x.name === '글루트 브릿지');
  ok(mt && mt.how === task.how && mt.video === task.video && mt.feel === task.feel && mt.stop === task.stop, '회원앱이 받는 과제 = 하는 방법·영상·느낌·중단 기준');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
