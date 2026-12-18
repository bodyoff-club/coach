// [12-18 진우님] 모바일 운동검사: 검사일별 [수정]/[결과] (발행 전에도 결과, 결과 화면에서 발행·재발행) + 과제 운동 라이브러리 + 상단 상태바 색
//  실행: PROJ=demo-res<새 이름> node tools/e2e/server.js hosting/out/team & → node tools/e2e/m-result.js
//  - 발행본과 같은 검사의 [결과] 방사형 값·항목별 점수 = 회원앱(view), 이전 검사와 비교(첫·직전·이번), 검사자 표시
//  - 발행 전 검사도 결과, 결과 화면 [회원앱에 발행] → 회원앱 반영, 고치면 재발행 필요
//  - 심폐지구력 [결과] = PC runSnap 과 같은 값, 공개 → 회원앱 결과, 강사는 담당 회원만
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
  const snap = await p.evaluate(([c, r, A]) => { D.assessments = A; return runSnap(c, r, calc(r, PAR), true); }, [cl0, r3, all0.assessments]);   // PC 가 가진 검사 전체(가벼운 목록 대신)로 계산
  await api({ op: 'batch', ops: [{ op: 'put', col: 'results', id: cid, data: { clientId: cid, snap, pubAt: now, updatedAt: now } }] });
  // 회원앱이 받는 값 (view)
  const lg = await mapi({ op: 'login', memberNo: mem.memberNo, pw: mem.pw }), V = await mapi({ op: 'view', token: lg.session });
  ok(V.ok && V.assess && V.assess.n === 3, '회원앱 발행본 3건 (' + (V.assess && V.assess.n) + ')');
  const pick = R => JSON.stringify(R.recs.map(r => [r.no, r.kind, r.date, r.s])) + JSON.stringify(R.axes);
  // 검사일별 결과 (texam id)
  const X = await api({ op: 'texam', cid, kind: 'assess', id: 'aR3' });
  ok(X.ok && pick(X.assess) === pick(V.assess) && X.pub === 'ok', '12/10 [결과] 기능평가 값 = 회원앱 (첫·직전·이번), 발행 완료 ' + X.pub);
  ok(X.assess.recs.map(r => r.examiner).join() === '민지,' + X.assess.recs[1].examiner + ',준호' && X.examiner === '준호', '검사자 ' + X.assess.recs.map(r => r.examiner).join());
  const X2 = await api({ op: 'texam', cid, kind: 'assess', id: 'aR2' });
  ok(X2.assess.n === 2 && X2.assess.recs.map(r => r.kind + ' ' + r.date).join() === 'first 2026-10-02,latest 2026-11-05', '11/5 [결과] → 그 검사까지 비교 (' + X2.assess.recs.map(r => r.kind + ' ' + r.date).join(', ') + ')');
  const C3 = await api({ op: 'texam', cid, kind: 'cardio', id: 'aR3' });
  const strip = o => { const x = Object.assign({}, o); delete x.examiner; return JSON.stringify(x, Object.keys(x).sort()); };
  ok(C3.ok && strip(C3.result) === strip(snap) && JSON.stringify(C3.result.change) === JSON.stringify(snap.change) && JSON.stringify(C3.result.zones) === JSON.stringify(snap.zones) && C3.pub === 'ok', '심폐 [결과] = PC runSnap 그대로, 공개 중 (' + C3.result.recTxt + ' · ' + (C3.result.change && C3.result.change.txt) + ')');
  if (strip(C3.result) !== strip(snap)) console.log('DIFF', strip(C3.result), '\n    ', strip(snap));
  ok(JSON.stringify(C3.cardio) === JSON.stringify(V.cardio), '심폐 변화 그래프 값 = 회원앱 ' + C3.cardio.length + '회');
  // 발행 전 검사 (12/15 기능평가 + 5분 달리기)
  await api({ op: 'batch', ops: [{ op: 'put', col: 'assessments', id: 'aR4', data: { clientId: cid, date: '2026-12-15', examiner: '준호', examinerSlot: 'staff2', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '3', fmsPu: '2', ankL: '13', runTest: '5분', runDist: '1000', updatedAt: now } }] });
  const X4 = await api({ op: 'texam', cid, kind: 'assess', id: 'aR4' });
  ok(X4.pub === 'none' && X4.assess.n === 4 && X4.assess.recs.map(r => r.kind + ' ' + r.date).join() === 'first 2026-10-02,previous 2026-12-10,latest 2026-12-15', '발행 전 검사도 결과 (미발행, ' + X4.assess.recs.map(r => r.kind + ' ' + r.date).join(', ') + ')');
  const C4 = await api({ op: 'texam', cid, kind: 'cardio', id: 'aR4' });
  const all4 = (await api({ op: 'tall', full: true })).all.data, r4 = all4.assessments.find(x => x._id === 'aR4');
  const snap4 = await p.evaluate(([c, r, A]) => { D.assessments = A; return runSnap(c, r, calc(r, PAR), true); }, [cl0, r4, all4.assessments]);
  ok(C4.pub === 'other' && C4.pubDate === '2026-12-10' && strip(C4.result) === strip(snap4), '심폐 12/15 [결과] = PC runSnap, 회원앱엔 12/10 결과 (' + C4.pub + ')');
  await p.close();
  // 고치면 재발행 필요
  await api({ op: 'batch', ops: [{ op: 'patch', col: 'assessments', id: 'aR3', data: { fmsPu: '2', updatedAt: new Date().toISOString() } }] });
  ok((await api({ op: 'texam', cid, kind: 'assess', id: 'aR3' })).pub === 'stale', '발행 뒤 고치면 재발행 필요');
  const other = (await api({ op: 'tall', full: true })).all.data.clients.find(c => c.owner === 'admin' && c._id !== cid);
  await api({ op: 'batch', ops: [{ op: 'put', col: 'assessments', id: 'aOX', data: { clientId: other._id, date: '2026-12-01', ...WL } }] });
  const F = await api({ op: 'texam', cid: other._id, kind: 'assess', id: 'aOX' }, 'step1PW1'), F2 = await api({ op: 'texpub', cid: other._id, kind: 'assess', id: 'aOX' }, 'step1PW1');
  ok(!F.ok && F.error === 'FORBIDDEN' && !F2.ok && F2.error === 'FORBIDDEN', '강사는 담당 아닌 회원 결과·발행 못 함 (' + F.error + ', ' + F2.error + ')');
  // 모바일 화면
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(400);
  const top0 = await m.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.body).backgroundColor, document.getElementById('sbar') && getComputedStyle(document.getElementById('sbar')).backgroundColor]);
  ok(top0[0] === '#ffffff' && top0[1] === 'rgb(255, 255, 255)' && top0[1] === top0[2], '홈(흰 배경) 상단 색 = 앱 배경 ' + top0.join(' / '));
  await m.evaluate(async id => { const i = people.findIndex(x => x && x._id === id); if (window.BOG_LITE) await BOG_LITE.want(i); init(i); push('member', i); t = 3; s = 0; draw(); }, cid);   // 실제 화면처럼 회원을 열면 그 회원 상세(검사 포함)를 받아요
  await m.waitForSelector('.exRow', { timeout: 15000 }).catch(async e => { console.log('APP', (await m.locator('#app').innerText()).slice(0, 600)); throw e; });
  const tabsTxt = await m.locator('.memberAssessmentTabs').innerText();
  ok(/^\s*기능평가\s+심폐지구력\s+결과리포트\s*$/.test(tabsTxt), '하위 탭 3개 (검사 결과 탭 없음) ' + tabsTxt.replace(/\s+/g, ' '));
  const rowsF = await m.locator('.exRow').allInnerTexts();
  ok(rowsF.length === 4 && /^12\/15/.test(rowsF[0]) && /^10\/02/.test(rowsF[3]) && rowsF.every(t => /수정/.test(t) && /결과/.test(t)), '기능평가 목록 최신순 + 수정·결과 ' + rowsF.map(t => t.split('\n')[0]).join(', '));
  ok(/미발행/.test(rowsF[0]) && /재발행 필요/.test(rowsF[1]) && /발행 완료/.test(rowsF[2]), '발행 상태 표시 (미발행·재발행 필요·발행 완료)');
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-exam-list.png' });
  await m.locator('.exRow').nth(2).locator('.exResBtn').click();   // 11/05
  await m.locator('.exRow').first().waitFor({ state: 'detached' }).catch(() => {});
  await m.evaluate(() => TEAM.examBack()); await m.waitForSelector('.exRow');
  await m.locator('.exRow').nth(1).locator('.exResBtn').click();   // 12/10 (재발행 필요)
  await m.waitForSelector('.radar-card svg', { timeout: 15000 }); await m.waitForTimeout(300);
  const ui = await m.evaluate(() => ({ polys: document.querySelectorAll('.radar-card polygon.radar-first,.radar-card polygon.radar-previous,.radar-card polygon.radar-latest').length, legend: document.querySelector('.radar-key').innerText, rows: [...document.querySelectorAll('.radar-values tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), head: document.querySelector('.exHead').innerText, pub: document.querySelector('.exPub').innerText }));
  const X3b = await api({ op: 'texam', cid, kind: 'assess', id: 'aR3' });
  ok(ui.polys === 3 && /첫 검사[\s\S]*직전[\s\S]*이번 검사/.test(ui.legend), '[결과] 방사형 3겹 (이전 검사 비교) ' + ui.legend.replace(/\s+/g, ' '));
  ok(ui.rows.length === X3b.assess.axes.length && X3b.assess.axes.every((a, i) => ui.rows[i].includes(a) && ui.rows[i].endsWith(String(X3b.assess.recs[2].s[a] ?? '–'))), '항목별 점수 표 = 서버 값 (' + ui.rows[0] + ')');
  ok(/12\/10 기능평가 결과/.test(ui.head) && /검사자 준호/.test(ui.head) && /재발행 필요/.test(ui.pub) && /다시 발행/.test(ui.pub), '결과 화면 검사일·검사자·재발행 필요 ' + ui.pub.replace(/\s+/g, ' ').slice(0, 60));
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-result-1.png' });
  await m.click('.exPub .btn'); await m.waitForFunction(() => /발행 완료/.test((document.querySelector('.exPub') || {}).innerText || ''), null, { timeout: 15000 });
  const V3 = await mapi({ op: 'view', token: lg.session });
  const pubD = (await api({ op: 'tall', full: true })).all.data.apub.find(x => x._id === 'aR3');
  ok(pubD && pubD.snap.fmsPu === '2' && !pubD.snap.owner && pubD.clientId === cid, '결과 화면 [다시 발행] → 발행본 갱신 (PC 와 같은 형식)');
  await m.evaluate(() => TEAM.examBack()); await m.waitForSelector('.exRow');
  await m.locator('.exRow').first().locator('.exResBtn').click();   // 12/15 미발행
  await m.waitForSelector('.exPub .btn', { timeout: 15000 });
  ok(/미발행/.test(await m.locator('.exPub').innerText()), '발행 전 검사 결과 보기 (미발행)');
  await m.click('.exPub .btn'); await m.waitForFunction(() => /발행 완료/.test((document.querySelector('.exPub') || {}).innerText || ''), null, { timeout: 15000 });
  const V4 = await mapi({ op: 'view', token: lg.session }), X4b = await api({ op: 'texam', cid, kind: 'assess', id: 'aR4' });
  ok(V4.assess.n === 4 && pick(V4.assess) === pick(X4b.assess), '[회원앱에 발행] → 회원앱 기능평가 = 결과 화면 값 (' + V4.assess.n + '건)');
  // 수정 버튼 → 그 날짜 입력 화면
  await m.click('.exEdit'); await m.waitForSelector('#examOverlay iframe');
  ok(/embed=assess/.test(await m.getAttribute('#examOverlay iframe', 'src')) && /open=aR4/.test(await m.getAttribute('#examOverlay iframe', 'src')), '수정 → 그 검사 입력 화면 (open=aR4)');
  await m.evaluate(() => document.getElementById('examOverlay').remove());
  await m.evaluate(() => { TEAM.exView = null; s = 0; draw(); }); await m.waitForSelector('.exRow');
  await m.locator('.exRow').first().locator('.mini', { hasText: '수정' }).click(); await m.waitForSelector('#examOverlay iframe');
  ok(/open=aR4/.test(await m.getAttribute('#examOverlay iframe', 'src')), '목록 [수정] → 그 날짜 검사 열기');
  await m.evaluate(() => document.getElementById('examOverlay').remove());
  // 심폐지구력
  await m.evaluate(() => { TEAM.exView = null; s = 1; draw(); }); await m.waitForSelector('.exRow');
  const rowsC = await m.locator('.exRow').allInnerTexts();
  ok(rowsC.length === 4 && /^12\/15/.test(rowsC[0]) && /5분/.test(rowsC[0]) && /회원앱 공개/.test(rowsC[1]), '심폐 목록 최신순 + 공개 표시 ' + rowsC.map(t => t.split('\n').slice(0, 2).join(' ')).join(' | '));
  await m.locator('.exRow').first().locator('.exResBtn').click();
  await m.waitForSelector('.cardio-hero', { timeout: 15000 });
  const hc = await m.evaluate(() => [document.querySelector('.cardio-hero').innerText, document.querySelector('.exPub').innerText, !!document.querySelector('.cardio-test-chart svg')]);
  ok(hc[0].includes(snap4.recTxt) && /검사자 준호/.test(hc[0]) && hc[2] && /회원앱에는 12\/10/.test(hc[1]), '심폐 [결과] 기록·변화 그래프·공개 상태 ' + hc[1].replace(/\s+/g, ' ').slice(0, 50));
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-result-cardio.png' });
  await m.click('.exPub .btn'); await m.waitForFunction(() => /공개 중/.test((document.querySelector('.exPub') || {}).innerText || ''), null, { timeout: 15000 });
  const V5 = await mapi({ op: 'view', token: lg.session });
  ok(V5.result && V5.result.date === '2026-12-15' && V5.result.recTxt === snap4.recTxt && JSON.stringify(V5.result.change) === JSON.stringify(snap4.change) && V5.cardio.length === 4, '심폐 [회원앱에 발행] → 회원앱 결과 12/15 (' + V5.result.recTxt + ', 기록 ' + V5.cardio.length + '회)');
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
