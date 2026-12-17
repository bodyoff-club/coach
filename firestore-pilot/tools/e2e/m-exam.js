// 모바일 운동검사 입력 시험: 모바일 회원 → 운동검사 → '기능평가 입력 · 발행 열기'(PC 같은 코드) → 새 검사 저장 → 발행 → 닫으면 모바일 목록에 '발행됨'
//  강사는 담당 아닌 회원을 열 수 없음 · 결과 리포트 창 열림
//  실행: PROJ=demo-exam node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-exam.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all0 = await api('adminPW1', { op: 'tall', full: true }), D0 = (all0.all || all0).data;
  const cid = D0.clients.find(c => !c.heldAsLead && c.owner === 'admin')._id || D0.clients[0]._id;
  const before = D0.assessments.filter(x => x.clientId === cid).length;
  // 회원정보 생년월일·성별 (모바일 회원 정보 수정에서 저장하는 dob·sex 칸)
  await api('adminPW1', { op: 'batch', ops: [{ op: 'patch', col: 'clients', id: cid, data: { dob: '1990-03-15', sex: '여' } }] });
  const noDob = D0.clients.find(c => !c.heldAsLead && c.owner === 'admin' && c._id !== cid && !c.dob && !D0.assessments.some(a => a.clientId === c._id))._id;
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 400, height: 860 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', 'adminPW1'); await pg.click('#loginForm button');
  await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(500);
  await pg.click('body'); await pg.evaluate(c => { openMember(people.findIndex(p => p && p._id === c)); }, cid); await pg.waitForTimeout(1200);
  await pg.evaluate(() => tab(3)); await pg.waitForSelector('.memberAssessment');
  const tabsTxt = await pg.locator('.memberAssessment').innerText();
  ok(/기능평가/.test(tabsTxt) && /심폐지구력/.test(tabsTxt) && /결과리포트/.test(tabsTxt), '하위 탭: 기능평가 · 심폐지구력 · 결과리포트 (' + tabsTxt.replace(/\s+/g, ' ') + ')');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-tab.png' });
  // 결과리포트 = 준비 중
  await pg.evaluate(() => sub(3)); await pg.waitForTimeout(200);
  ok(/준비 중/.test(await pg.locator('.memberAssessment').innerText()), '결과리포트 탭 = 준비 중');
  // 1) 기능평가: 새 검사 → 바로 입력 화면 (검사자·검사일·항목, 설명 없음, 달리기 칸 없음)
  await pg.evaluate(() => sub(0)); await pg.waitForTimeout(200);
  await pg.click('text=+ 새 기능평가');
  await pg.waitForSelector('#examOverlay iframe');
  let fr = pg.frameLocator('#examOverlay iframe');
  await fr.locator('[data-act=asSave]').waitFor({ timeout: 20000 });
  ok(await fr.locator('.top').isHidden(), '띄운 화면: PC 머리글·탭 숨김');
  const exSel = await fr.locator('select[data-d="as.examiner"]').inputValue();
  ok(exSel.length > 0 && await fr.locator('input[data-d="as.date"]').count() === 1, '검사자 선택(기본 = 로그인한 사람: ' + exSel + ') · 검사일');
  const formTxt = await fr.locator('main').innerText();
  ok(await fr.locator('[data-d="as.dob"], [data-d="as.sex"]').count() === 0 && /회원정보/.test(await fr.locator('.mbio').innerText()), '검사지에 생년월일·성별 입력 없음, 회원정보 값 표시: ' + (await fr.locator('.mbio').innerText()));
  ok(await fr.locator('[data-d="as.runTest"]').count() === 0, '기능평가 검사지에 심폐지구력 칸 없음');
  ok(!/검사 순서대로 입력하세요|FMS는 동작마다|추천 측정 순서|막대를 머리 위로/.test(formTxt), '검사 설명·기준 안내 문구 없음');
  await fr.locator('[data-d="as.ankL"]').fill('9'); await fr.locator('[data-d="as.ankR"]').fill('12');
  await pg.waitForTimeout(300);
  const live = await fr.locator('#asAreas').innerText();
  ok(/발목 가동성/.test(live) && /미측정/.test(live), '입력 중 영역별 결과(Calc) = ' + live.replace(/\s+/g, ' ').slice(0, 80));
  await pg.screenshot({ path: '/tmp/e2e/exam-m-form.png' });
  await fr.locator('[data-act=asSave]').click();
  await fr.locator('[data-act=asPub]').first().waitFor({ timeout: 15000 });
  await pg.waitForTimeout(800);
  const all1 = await api('adminPW1', { op: 'tall', full: true }), D1 = (all1.all || all1).data;
  const mine = D1.assessments.filter(x => x.clientId === cid);
  const nw = mine.find(x => Number(x.ankL) === 9 && Number(x.ankR) === 12);
  ok(nw && nw.dob === '1990-03-15' && nw.sex === '여', '저장된 검사에 회원정보 생년월일·성별 (이전 검사 없이)');
  ok(mine.length === before + 1 && nw && nw.examiner === exSel, '서버에 검사 1건 저장 (' + before + '→' + mine.length + ', 검사자 ' + (nw && nw.examiner) + ')');
  await fr.locator('[data-act=asPub][data-id="' + nw._id + '"]').click(); await pg.waitForTimeout(1500);
  const all2 = await api('adminPW1', { op: 'tall', full: true }), D2 = (all2.all || all2).data;
  ok(D2.apub.some(x => x._id === nw._id), '발행 → apub 저장');
  const pubTxt = async () => (await fr.locator('.mrec [data-pub]').first().getAttribute('data-pub'));
  ok(await pubTxt() === 'ok', '발행 후 = 발행 완료');
  // 변경 없이 저장 → 그대로 발행 완료
  await fr.locator('[data-act=asEdit][data-id="' + nw._id + '"]').click(); await fr.locator('[data-act=asSave]').click(); await pg.waitForTimeout(1200);
  ok(await pubTxt() === 'ok', '변경 없이 저장 = 발행 완료 유지');
  // 수정 → 재발행 필요, 회원앱 발행본은 그대로
  await fr.locator('[data-act=asEdit][data-id="' + nw._id + '"]').click(); await fr.locator('[data-d="as.ankR"]').fill('11'); await fr.locator('[data-act=asSave]').click(); await pg.waitForTimeout(1200);
  ok(await pubTxt() === 'stale' && /재발행 필요/.test(await fr.locator('.mrec').first().innerText()), '발행 후 수정 = 🟠 재발행 필요');
  const D2b = (await api('adminPW1', { op: 'tall', full: true })); const snap0 = (D2b.all || D2b).data.apub.find(x => x._id === nw._id).snap;
  ok(Number(snap0.ankR) === 12, '재발행 전 회원앱 발행본 유지 (ankR 12)');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-stale.png' });
  await fr.locator('[data-act=asPub][data-id="' + nw._id + '"]').click(); await pg.waitForTimeout(1500);
  const D2c = (await api('adminPW1', { op: 'tall', full: true })); const snap1 = (D2c.all || D2c).data.apub.find(x => x._id === nw._id).snap;
  ok(await pubTxt() === 'ok' && Number(snap1.ankR) === 11, '재발행 = 발행 완료, 발행본 갱신 (ankR 11)');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-pub.png' });
  await pg.click('#examClose'); await pg.waitForTimeout(1500);
  ok(await pg.locator('#examOverlay').count() === 0, '닫기');
  const sum2 = await pg.locator('.memberAssessment').innerText();
  ok(/발행 완료/.test(sum2), '닫은 뒤 모바일 목록 새로 받음: ' + sum2.replace(/\s+/g, ' ').slice(0, 120));
  // 2) 심폐지구력 탭: 따로 입력 → 같은 날 검사에 합쳐 저장 (5분·12분·2.4km)
  await pg.evaluate(() => sub(1)); await pg.waitForTimeout(200);
  await pg.click('text=+ 심폐지구력 기록');
  await pg.waitForSelector('#examOverlay iframe'); fr = pg.frameLocator('#examOverlay iframe');
  await fr.locator('[data-act=asSave]').waitFor({ timeout: 20000 });
  const opts = await fr.locator('select[data-d="as.runTest"] option').allInnerTexts();
  ok(opts.some(o => /5분/.test(o)) && opts.some(o => /12분/.test(o)) && opts.some(o => /2\.4km/.test(o)), '검사 종류 5분·12분·2.4km');
  ok(await fr.locator('[data-d="as.ankL"]').count() === 0, '심폐지구력 화면에 기능평가 칸 없음');
  await fr.locator('select[data-d="as.runTest"]').selectOption('12분'); await fr.locator('[data-d="as.runDist"]').fill('2400');
  await pg.waitForTimeout(300);
  const vo2 = await fr.locator('#cv-runVo2').innerText();
  ok(/\d/.test(vo2), '자동평가 VO₂max = ' + vo2 + ' (12분 2400m → (2400-504.9)/44.73 = 42.4)');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-run.png' });
  await fr.locator('[data-act=asSave]').click(); await pg.waitForTimeout(1500);
  const all3 = await api('adminPW1', { op: 'tall', full: true }), D3 = (all3.all || all3).data;
  const m3 = D3.assessments.filter(x => x.clientId === cid), same = m3.find(x => x._id === nw._id);
  ok(m3.length === mine.length && same && Number(same.runDist) === 2400 && same.runTest === '12분' && Number(same.ankL) === 9, '같은 날 검사에 합쳐 저장 (문서 수 그대로, 기능평가 값 유지)');
  await pg.click('#examClose'); await pg.waitForTimeout(1500);
  ok(/12분 · 2400 m/.test(await pg.locator('.memberAssessment').innerText()), '심폐지구력 탭 목록에 기록');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-runlist.png' });
  // 회원정보에 생년월일이 없는 신규 회원 → 안내
  const nd = await br.newPage({ viewport: { width: 400, height: 860 } }); nd.on('pageerror', e => errs.push(e.message));
  await nd.goto(B + '/m/index.html'); await nd.evaluate(() => localStorage.setItem('teamPass', 'adminPW1'));
  await nd.goto(B + '/pc/index.html?embed=assess&cid=' + noDob + '&open=new'); await nd.waitForSelector('[data-act=asSave]', { timeout: 20000 });
  ok(/회원정보에 생년월일/.test(await nd.locator('.mnote').innerText().catch(() => '')) && await nd.locator('[data-d="as.dob"]').count() === 0, '회원정보 생년월일 없음 → 수정 안내 (검사지에서 따로 안 물음)');
  await nd.close();
  // 결과 리포트는 모바일에서 열지 않아요 (embed=report → 띄운 화면 아님)
  const rp = await br.newPage({ viewport: { width: 400, height: 860 } });
  await rp.goto(B + '/m/index.html'); await rp.evaluate(() => localStorage.setItem('teamPass', 'adminPW1'));
  await rp.goto(B + '/pc/index.html?embed=report&cid=' + cid); await rp.waitForTimeout(3000);
  ok(!(await rp.evaluate(() => document.documentElement.classList.contains('embed'))), '결과 리포트 띄우기(embed=report)는 꺼짐');
  await rp.close();
  // 강사: 담당 아닌 회원은 못 엶
  const other = D0.clients.find(c => c.owner && c.owner !== 'step1' && !c.heldAsLead)._id;
  const s = await br.newPage({ viewport: { width: 400, height: 860 } }); s.on('pageerror', e => errs.push(e.message));
  await s.goto(B + '/m/index.html'); await s.evaluate(() => localStorage.setItem('teamPass', 'step1PW1'));
  await s.goto(B + '/pc/index.html?embed=assess&cid=' + other); await s.waitForTimeout(4000);
  const st = await s.locator('main').innerText();
  ok(/회원을 찾을 수 없어요/.test(st) && !/새 기능평가/.test(st), '강사: 담당 아닌 회원 = 찾을 수 없음');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
