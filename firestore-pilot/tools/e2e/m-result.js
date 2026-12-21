// [12-18 진우님] 모바일 운동검사: 검사일별 [수정]/[결과] (발행 전에도 결과, 결과 화면에서 발행·재발행) + 과제 운동 라이브러리 + 상단 상태바 색
//  실행: PROJ=demo-res<새 이름> node tools/e2e/server.js hosting/out/team & → node tools/e2e/m-result.js
//  - [12-18] 검사 완료 = 회원앱 자동 반영(완료한 검사만 누적, 고치면 바로 갱신), 작성 중은 강사만. 예전 공개 검사 = 완료, 미공개 = 작성 중
//  - [결과] 방사형 값·항목별 점수 = 회원앱(view), 완료한 검사와 비교(첫·직전·이번), 심폐 = PC runSnap, 발행 버튼 없음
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
  // 예전 검사(상태 칸 없음): aR1 = 발행됨 → 완료, aR2 = 미발행 → 작성 중(심폐는 공개 날짜 11/5 까지라 완료), aR5 = 미발행·공개 뒤 → 작성 중. 새 검사: aR3 = 완료, aR4 = 작성 중
  const rows = [
    { _id: 'aR1', clientId: cid, date: '2026-10-02', examiner: '민지', examinerSlot: 'step1', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '1', ankL: '5', runTest: '12분', runDist: '1800' },
    { _id: 'aR2', clientId: cid, date: '2026-11-05', examiner: '내 회원', examinerSlot: 'admin', sex: '여', dob: '1985-05-01', ...WL, runTest: '5분', runDist: '900' },
    { _id: 'aR3', clientId: cid, date: '2026-12-10', examiner: '준호', examinerSlot: 'staff2', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '3', fmsPu: '3', ankL: '12', runTest: '12분', runDist: '2050', fSt: 'done', rSt: 'done' },
    { _id: 'aR5', clientId: cid, date: '2026-12-12', examiner: '준호', examinerSlot: 'staff2', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '2', ankL: '10' }
  ];
  const now = new Date().toISOString();
  await api({ op: 'batch', ops: rows.map(r => ({ op: 'put', col: 'assessments', id: r._id, data: Object.assign({}, r, { updatedAt: now }) })).concat([{ op: 'put', col: 'apub', id: 'aR1', data: { clientId: cid, date: rows[0].date, snap: snapOf(rows[0]), at: '2026-12-10T01:00:00.000Z' } }, { op: 'put', col: 'results', id: cid, data: { clientId: cid, snap: { date: '2026-11-05', test: '5분 달리기', short: '5분', cmp: true, kind: 'adult' }, pubAt: now, updatedAt: now } }]) });
  const br = await chromium.launch(), errs = [];
  const p = await br.newPage({ viewport: { width: 1300, height: 900 } }); p.on('pageerror', e => errs.push('pc ' + e.message)); p.on('dialog', d => d.accept());
  await p.goto(B + '/pc/index.html'); await p.fill('#pw', 'adminPW1'); await p.click('[data-act=login]'); await p.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const all0 = (await api({ op: 'tall', full: true })).all.data, cl0 = all0.clients.find(x => x._id === cid), r3 = all0.assessments.find(x => x._id === 'aR3');
  const snap = await p.evaluate(([c, r, A]) => { D.assessments = A; return runSnap(c, r, calc(r, PAR), true); }, [cl0, r3, all0.assessments]);   // PC 가 가진 검사 전체로 계산
  const lg = await mapi({ op: 'login', memberNo: mem.memberNo, pw: mem.pw }), view = async () => mapi({ op: 'view', token: lg.session });
  const V = await view();
  ok(V.ok && V.assess && V.assess.n === 2 && V.assess.recs.map(r => r.date).join() === '2026-10-02,2026-12-10', '회원앱 기능평가 = 완료한 검사만 (예전 발행 1 + 완료 1, 작성 중 제외) ' + V.assess.recs.map(r => r.date).join());
  ok(JSON.stringify(V.cardio.map(x => x.date)) === JSON.stringify(['2026-10-02', '2026-11-05', '2026-12-10']), '회원앱 심폐 기록 = 완료한 것만 (예전 공개 날짜까지 + 완료) ' + V.cardio.map(x => x.date).join());
  const strip = o => { const x = Object.assign({}, o); delete x.examiner; return JSON.stringify(x, Object.keys(x).sort()); };
  ok(V.result && strip(V.result) === strip(snap), '회원앱 심폐 결과 = 완료한 최신(12/10) · PC runSnap 그대로 (' + (V.result && V.result.recTxt) + ' · ' + (V.result && V.result.change && V.result.change.txt) + ')');
  const pick = R => JSON.stringify(R.recs.map(r => [r.no, r.kind, r.date, r.s])) + JSON.stringify(R.axes);
  const X = await api({ op: 'texam', cid, kind: 'assess', id: 'aR3' });
  ok(X.ok && pick(X.assess) === pick(V.assess) && X.st === 'done', '12/10 [결과] = 회원앱 값, 완료 ' + X.st);
  ok(X.assess.recs.map(r => r.examiner).join() === '민지,준호' && X.examiner === '준호', '검사자 ' + X.assess.recs.map(r => r.examiner).join());
  ok((await api({ op: 'texam', cid, kind: 'assess', id: 'aR2' })).st === 'draft' && (await api({ op: 'texam', cid, kind: 'assess', id: 'aR5' })).st === 'draft', '예전 미공개 검사 = 작성 중 (임의로 공개 안 함)');
  // 작성 중 검사 (12/15 기능평가 + 5분 달리기)
  await api({ op: 'batch', ops: [{ op: 'put', col: 'assessments', id: 'aR4', data: { clientId: cid, date: '2026-12-15', examiner: '준호', examinerSlot: 'staff2', sex: '여', dob: '1985-05-01', ...WL, fmsSq: '3', fmsPu: '2', ankL: '13', runTest: '5분', runDist: '1000', fSt: 'draft', rSt: 'draft', updatedAt: now } }] });
  const X4 = await api({ op: 'texam', cid, kind: 'assess', id: 'aR4' });
  ok(X4.st === 'draft' && X4.assess.n === 3 && X4.assess.recs.map(r => r.kind + ' ' + r.date).join() === 'first 2026-10-02,previous 2026-12-10,latest 2026-12-15', '작성 중 검사도 강사는 결과 (완료한 검사와 비교: ' + X4.assess.recs.map(r => r.kind + ' ' + r.date).join(', ') + ')');
  ok((await view()).assess.n === 2, '작성 중 검사는 회원앱에 안 보임');
  const C4 = await api({ op: 'texam', cid, kind: 'cardio', id: 'aR4' });
  const all4 = (await api({ op: 'tall', full: true })).all.data, r4 = all4.assessments.find(x => x._id === 'aR4');
  const snap4 = await p.evaluate(([c, r, A]) => { D.assessments = A; return runSnap(c, r, calc(r, PAR), true); }, [cl0, r4, all4.assessments]);
  ok(C4.st === 'draft' && C4.memberDate === '2026-12-10' && strip(C4.result) === strip(snap4), '심폐 12/15 [결과] = PC runSnap, 작성 중 (' + C4.result.recTxt + ' · ' + (C4.result.change && C4.result.change.txt) + ')');
  await p.close();
  // 완료한 검사 수정 → 회원앱 바로 갱신 (그 기록만)
  const before3 = V.assess.recs[1].s;
  await api({ op: 'batch', ops: [{ op: 'patch', col: 'assessments', id: 'aR3', data: { fmsPu: '1', updatedAt: new Date().toISOString() } }] });
  const Vb = await view(), X3 = await api({ op: 'texam', cid, kind: 'assess', id: 'aR3' });
  ok(JSON.stringify(Vb.assess.recs[1].s) !== JSON.stringify(before3) && pick(Vb.assess) === pick(X3.assess) && JSON.stringify(Vb.assess.recs[0].s) === JSON.stringify(V.assess.recs[0].s), '완료한 검사 수정 → 회원앱 그 기록만 바로 갱신 (상체 근력 ' + before3['상체 근력'] + '→' + Vb.assess.recs[1].s['상체 근력'] + ')');
  // 검사 완료 → 회원앱에 바로 쌓임
  await api({ op: 'batch', ops: [{ op: 'patch', col: 'assessments', id: 'aR4', data: { fSt: 'done', updatedAt: new Date().toISOString() } }] });
  const Vc = await view();
  ok(Vc.assess.n === 3 && Vc.assess.recs[2].date === '2026-12-15' && Vc.cardio.length === 3, '기능평가 완료 → 회원앱 누적 3회 (심폐는 작성 중이라 그대로 ' + Vc.cardio.length + '회)');
  const other = (await api({ op: 'tall', full: true })).all.data.clients.find(c => c.owner === 'admin' && c._id !== cid);
  await api({ op: 'batch', ops: [{ op: 'put', col: 'assessments', id: 'aOX', data: { clientId: other._id, date: '2026-12-01', ...WL } }] });
  const F = await api({ op: 'texam', cid: other._id, kind: 'assess', id: 'aOX' }, 'step1PW1');
  ok(!F.ok && F.error === 'FORBIDDEN', '강사는 담당 아닌 회원 결과 못 봄 (' + F.error + ')');
  ok(!(await api({ op: 'texpub', cid, kind: 'assess', id: 'aR4' })).ok, '발행 요청(texpub) 없음');
  // 모바일 화면
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(400);
  const top0 = await m.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.body).backgroundColor, document.getElementById('sbar') && getComputedStyle(document.getElementById('sbar')).backgroundColor]);
  ok(top0[0] === '#ffffff' && top0[1] === 'rgb(255, 255, 255)' && top0[1] === top0[2], '홈(흰 배경) 상단 색 = 앱 배경 ' + top0.join(' / '));
  await m.evaluate(async id => { const i = people.findIndex(x => x && x._id === id); if (window.BOG_LITE) await BOG_LITE.want(i); init(i); push('member', i); t = 3; s = 0; draw(); }, cid);   // 실제 화면처럼 회원을 열면 그 회원 상세(검사 포함)를 받아요
  await m.waitForSelector('.exRow', { timeout: 15000 });
  const tabsTxt = await m.locator('.memberAssessmentTabs').innerText();
  ok(/^\s*기능평가\s+심폐지구력\s+결과리포트\s*$/.test(tabsTxt), '하위 탭 3개 ' + tabsTxt.replace(/\s+/g, ' '));
  const rowsF = await m.locator('.exRow').allInnerTexts();
  ok(rowsF.length === 5 && /^12\/15/.test(rowsF[0]) && /^10\/02/.test(rowsF[4]) && rowsF.every(t => /수정/.test(t) && /결과/.test(t)), '기능평가 목록 최신순 + 수정·결과 ' + rowsF.map(t => t.split('\n')[0]).join(', '));
  ok(['완료', '작성 중', '완료', '작성 중', '완료'].every((w, i) => new RegExp('^' + w + ' ·').test(rowsF[i].split('\n').find(l => /완료 ·|작성 중 ·/.test(l)) || '')), '상태 표시 (완료·작성 중) ' + rowsF.map(t => (t.split('\n').find(l => /완료 ·|작성 중 ·/.test(l)) || '?').split(' ·')[0]).join(', '));
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-exam-list.png' });
  await m.locator('.exRow').first().locator('.exResBtn').click();
  await m.waitForSelector('.radar-card svg', { timeout: 15000 }); await m.waitForTimeout(300);
  const ui = await m.evaluate(() => ({ polys: document.querySelectorAll('.radar-card polygon.radar-first,.radar-card polygon.radar-previous,.radar-card polygon.radar-latest').length, legend: document.querySelector('.radar-key').innerText, rows: [...document.querySelectorAll('.radar-values tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), head: document.querySelector('.exHead').innerText, st: document.querySelector('.exPub').innerText, btns: document.querySelectorAll('.exPub button').length }));
  const X4b = await api({ op: 'texam', cid, kind: 'assess', id: 'aR4' });
  ok(ui.polys === 3 && /첫 검사[\s\S]*직전[\s\S]*이번 검사/.test(ui.legend), '[결과] 방사형 3겹 ' + ui.legend.replace(/\s+/g, ' '));
  ok(ui.rows.length === X4b.assess.axes.length && X4b.assess.axes.every((a, i) => ui.rows[i].includes(a) && ui.rows[i].endsWith(String(X4b.assess.recs[2].s[a] ?? '–'))), '항목별 점수 표 = 서버 값 (' + ui.rows[0] + ')');
  ok(/12\/15 기능평가 결과/.test(ui.head) && /검사자 준호/.test(ui.head) && /완료/.test(ui.st) && ui.btns === 0, '결과 화면: 검사일·검사자·상태, 발행 버튼 없음 · ' + ui.st.replace(/\s+/g, ' ').slice(0, 40));
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-result-1.png' });
  await m.click('.exEdit'); await m.waitForSelector('#examOverlay iframe');
  ok(/embed=assess/.test(await m.getAttribute('#examOverlay iframe', 'src')) && /open=aR4/.test(await m.getAttribute('#examOverlay iframe', 'src')), '수정 → 그 검사 입력 화면 (open=aR4)');
  const fr = m.frameLocator('#examOverlay iframe'); await fr.locator('[data-act=asDone]').waitFor({ timeout: 20000 });
  ok(/회원앱 갱신/.test(await fr.locator('[data-act=asDone]').innerText()) && await fr.locator('[data-act=asSave]').count() === 1, '검사지 하단 [검사 완료 · 회원앱 갱신] / [임시저장]');
  await m.evaluate(() => document.getElementById('examOverlay').remove());
  // 심폐지구력
  await m.evaluate(() => { TEAM.exView = null; s = 1; draw(); }); await m.waitForSelector('.exRow');
  const rowsC = await m.locator('.exRow').allInnerTexts();
  ok(rowsC.length === 4 && /^12\/15/.test(rowsC[0]) && /5분/.test(rowsC[0]) && /작성 중/.test(rowsC[0]) && /완료/.test(rowsC[1]) && /완료/.test(rowsC[2]), '심폐 목록 최신순 + 상태 ' + rowsC.map(t => t.split('\n').slice(0, 2).join(' ')).join(' | '));
  await m.locator('.exRow').first().locator('.exResBtn').click();
  await m.waitForSelector('.cardio-hero', { timeout: 15000 });
  const hc = await m.evaluate(() => [document.querySelector('.cardio-hero').innerText, document.querySelector('.exPub').innerText, !!document.querySelector('.cardio-test-chart svg'), document.querySelectorAll('.exPub button').length]);
  ok(hc[0].includes(snap4.recTxt) && /검사자 준호/.test(hc[0]) && hc[2] && /작성 중/.test(hc[1]) && hc[3] === 0, '심폐 [결과] 기록·변화 그래프·작성 중, 발행 버튼 없음');
  await m.locator('.memberAssessment').screenshot({ path: '/tmp/e2e/m-result-cardio.png' });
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
  const n0 = await m.locator('#exLib button[data-ex]').count();
  ok(n0 >= 60, '입력칸 누르면 목록 ' + n0 + '개');
  await m.fill('form input[name=name]', '브릿지'); await m.waitForTimeout(200);
  const hits = await m.locator('#exLib button[data-ex]').allInnerTexts();
  ok(hits.length >= 1 && hits.every(h => /브릿지/.test(h)), '검색 실시간 필터 ' + hits.map(h => h.split('\n')[0]).join(', '));
  await m.screenshot({ path: '/tmp/e2e/m-tasklib-search.png' });
  const lib0 = await m.evaluate(() => JSON.stringify(TEAM_EXLIB.find(e => e.name === '글루트 브릿지')));
  await m.locator('#exLib button[data-ex]', { hasText: '글루트 브릿지' }).first().tap(); await m.waitForTimeout(200);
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
  ok(/운동사전에 없는 운동/.test(await m.locator('#exLib').innerText()) && await m.inputValue('form input[name=name]') === '직접 쓴 과제 (시험)', '직접 입력 유지');
  // 회원앱에서 과제 설명·영상 링크
  const V2 = await mapi({ op: 'view', token: lg.session });
  const mt = (V2.tasks || []).find(x => x.name === '글루트 브릿지');
  ok(mt && mt.how === task.how && mt.video === task.video && mt.feel === task.feel && mt.stop === task.stop, '회원앱이 받는 과제 = 하는 방법·영상·느낌·중단 기준');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
