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
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 400, height: 860 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', 'adminPW1'); await pg.click('#loginForm button');
  await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(500);
  await pg.click('body'); await pg.evaluate(c => { openMember(people.findIndex(p => p && p._id === c)); }, cid); await pg.waitForTimeout(1200);
  await pg.evaluate(() => tab(3)); await pg.waitForSelector('.memberAssessment');
  const sum = await pg.locator('.memberAssessment').innerText();
  ok(/기능검사 · 심폐지구력 입력 열기/.test(sum) && !/결과 리포트 작성 · 발행 열기/.test(sum) && !/다음 단계에서 연결/.test(sum), '모바일 운동검사: 기능검사·심폐지구력 입력 버튼, 결과 리포트 작성 없음');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-tab.png' });
  await pg.click('text=기능검사 · 심폐지구력 입력 열기');
  await pg.waitForSelector('#examOverlay iframe');
  const fr = pg.frameLocator('#examOverlay iframe');
  await fr.locator('[data-act=asNew]').waitFor({ timeout: 20000 });
  ok(await fr.locator('.top').isHidden(), '띄운 화면: PC 머리글·탭 숨김');
  await fr.locator('[data-act=asNew]').click();
  await fr.locator('[data-d="as.ankL"]').fill('9'); await fr.locator('[data-d="as.ankR"]').fill('12');
  await pg.waitForTimeout(300);
  const live = await fr.locator('#asLive').innerText();
  ok(live.length > 0, '입력 중 계산 표시(Calc) = ' + live.replace(/\s+/g, ' ').slice(0, 60));
  await pg.screenshot({ path: '/tmp/e2e/exam-m-form.png' });
  const runSel = fr.locator('[data-d="as.runTest"]');
  ok(await runSel.count() > 0, '같은 입력 화면에 심폐지구력(달리기) 칸');
  await fr.locator('#asLive').evaluate(e => e.scrollIntoView());
  await pg.screenshot({ path: '/tmp/e2e/exam-m-form2.png' });
  await fr.locator('[data-act=asSave]').click();
  await fr.locator('[data-act=asPub]').first().waitFor({ timeout: 15000 });
  await pg.waitForTimeout(800);
  const all1 = await api('adminPW1', { op: 'tall', full: true }), D1 = (all1.all || all1).data;
  const mine = D1.assessments.filter(x => x.clientId === cid);
  const nw = mine.find(x => Number(x.ankL) === 9 && Number(x.ankR) === 12);
  ok(mine.length === before + 1 && nw, '서버에 검사 1건 저장 (' + before + '→' + mine.length + ')');
  await fr.locator('[data-act=asPub][data-id="' + nw._id + '"]').click(); await pg.waitForTimeout(1500);
  const all2 = await api('adminPW1', { op: 'tall', full: true }), D2 = (all2.all || all2).data;
  ok(D2.apub.some(x => x._id === nw._id), '발행 → apub 저장');
  await pg.screenshot({ path: '/tmp/e2e/exam-m-pub.png' });
  await pg.click('#examClose'); await pg.waitForTimeout(1500);
  ok(await pg.locator('#examOverlay').count() === 0, '닫기');
  const sum2 = await pg.locator('.memberAssessment').innerText();
  ok(/회원앱 발행됨/.test(sum2), '닫은 뒤 모바일 목록 새로 받음: 발행됨 / ' + sum2.replace(/\s+/g, ' ').slice(0, 120));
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
  ok(/회원을 찾을 수 없어요/.test(st) && !/새 상세 검사/.test(st), '강사: 담당 아닌 회원 = 찾을 수 없음');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
