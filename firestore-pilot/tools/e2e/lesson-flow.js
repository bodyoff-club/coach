// [12-21 진우님] 수업 문의·회원 확인 화면 시험 (PC · TEAM 모바일 같은 데이터)
//  실행: PROJ=demo-lf<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/lesson-flow.js   (SHOT=폴더 면 화면 저장)
//  강사 담당 회원 수업 2건 → 회원 A 문의, 회원 B 확인 → PC 확인할 사항: '수업 문의 답변 필요'(강조) · '회원 수업 확인 알림' · '회원 미확인 수업 (참고)'(머리글 알림 제외)
//  → 모바일 홈 알림 · 메모 탭(담당 강사 메모함) 같은 건수 → PC '모두 읽음' → 모바일도 사라짐 → 차감 정정 → 수정 이력 (PC·모바일)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (o) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(o) })).text());
const coach = (pass, o) => api(Object.assign({ as: 'coach', pass }, o));
const S1 = 'step1PW1';
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all = await coach('adminPW1', { op: 'tall', full: true }), D = (all.all || all).data;
  const mineIds = new Set(D.clients.filter(c => c.owner === 'step1' && !c.heldAsLead).map(c => c._id));
  const logins = seed.logins.filter(l => mineIds.has(l.clientId)).slice(0, 2);
  ok(logins.length === 2, '강사 담당 회원 2명 (' + logins.map(l => l.clientId).join(', ') + ')');
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), used = new Set(D.training.filter(t => logins.some(l => l.clientId === t.clientId)).map(t => t.date));
  let y = ''; for (let k = 1; k < 60 && !y; k++) { const d = new Date(Date.parse(today) - k * 864e5).toISOString().slice(0, 10); if (!used.has(d)) y = d; }
  const rec = o => Object.assign({ date: y, ex: '흐름 시험 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '미차감', salary: '인정', reason: '' }, o || {});
  const L = [];
  for (const l of logins) { const r = await coach(S1, { op: 'tlesson', act: 'complete', clientId: l.clientId, id: '', draftId: '', reqId: 'lf-' + l.clientId, rec: rec() }); ok(r.ok, '수업 완료 ' + l.clientId + ' ' + (r.error || '')); L.push(r.id); }
  const tok = [];
  for (const l of logins) { const g = await api({ op: 'login', memberNo: l.memberNo, pw: l.pw }); tok.push(g.session); }
  const key = async (i) => (await api({ op: 'tlessons', token: tok[i] })).lessons.find(x => x.lessonId === L[i]).key;
  const q = await api({ op: 'tlask', token: tok[0], id: L[0], key: await key(0), cat: '일반', text: '오늘 운동 순서가 궁금해요' });
  ok(q.ok, '회원 A 문의');
  const a = await api({ op: 'tlack', token: tok[1], id: L[1], key: await key(1) });
  ok(a.ok && a.confirm === '확인 완료', '회원 B 확인');

  const br = await chromium.launch(), errs = [];
  const pg = async vp => { const p = await br.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const pc = await pg({ width: 1440, height: 1000 });
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', S1); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pc.waitForTimeout(800);
  const rows = async () => pc.$$eval('.ckcard .ckrow', bs => bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  let r = await rows();
  ok(r.some(x => /수업 문의 답변 필요 1건/.test(x)), 'PC 확인할 사항: 수업 문의 답변 필요 1건 · ' + r.join(' | '));
  ok(r.some(x => /회원 수업 확인 알림 1건/.test(x)), 'PC: 회원 수업 확인 알림 1건');
  ok(r.some(x => /회원 미확인 수업 \(참고\) [1-9]\d*건/.test(x)), 'PC: 회원 미확인 수업 (참고) 건수');
  ok(await pc.$eval('.ckcard .ckrow[data-v=lsq] .ckic', e => e.classList.contains('red')), 'PC: 문의 줄만 강조(빨강)');
  ok(await pc.$eval('.ckcard .ckrow[data-v=lsu] .ckic', e => e.classList.contains('gray')), 'PC: 미확인 줄은 회색(참고)');
  const bell = await pc.evaluate(() => bellItems().map(x => x.k));
  ok(bell.includes('lsq') && bell.includes('lsc') && !bell.includes('lsu'), 'PC 머리글 알림: 문의·확인 알림만, 미확인(참고) 제외 · ' + bell.join(','));
  await pc.click('.ckcard .ckrow[data-v=lsu]'); await pc.waitForTimeout(300);
  const lsuTxt = await pc.locator('.ckmore').innerText();
  ok(/자동으로 다시 알리지 않아요/.test(lsuTxt) && !/모두 다시 알림/.test(lsuTxt), 'PC 미확인 펼침: 참고 안내 · 일괄 재알림 버튼 없음');
  await pc.click('.ckcard .ckrow[data-v=lsq]'); await pc.waitForTimeout(300);
  ok(/오늘 운동 순서가 궁금해요/.test(await pc.locator('.ckmore').innerText()), 'PC 문의 펼침: 문의 내용');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-확인할사항-문의.png' });

  const m = await pg({ width: 393, height: 852 });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', S1); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(600);
  const mAlerts = await m.evaluate(() => alerts());
  ok(/수업 문의 1건/.test(mAlerts) && /회원 수업 확인 1건/.test(mAlerts) && !/회원 확인·문의가 필요한/.test(mAlerts), '모바일 알림: 문의 1건(강조)·확인 1건, 미확인은 알림 아님');
  await m.evaluate(() => go(3)); await m.waitForTimeout(400);
  const memo = await m.locator('main').innerText();
  ok(/문의\s*1/.test(memo) && /오늘 운동 순서가 궁금해요/.test(memo) && /회원 수업 확인 1건/.test(memo), '모바일 메모·문의 > 문의 탭: 수업 문의·확인 알림(참고)');
  if (SHOT) await m.screenshot({ path: SHOT + '/2-모바일-메모함.png', fullPage: true });

  // PC '모두 읽음' → 서버 1개 값 → 모바일도 사라짐
  await pc.click('.ckcard .ckrow[data-v=lsc]'); await pc.waitForTimeout(300);
  await pc.click('[data-act=lsSeen]'); await pc.waitForTimeout(1200);
  r = await rows();
  ok(!r.some(x => /회원 수업 확인 알림 [1-9]/.test(x)), 'PC 모두 읽음 → 확인 알림 0');
  await m.evaluate(() => TEAM.reload ? TEAM.reload() : reload()); await m.waitForTimeout(1500);
  ok(await m.evaluate(() => TEAM.lessonNewConf().length) === 0, '모바일도 확인 알림 0 (같은 읽음 시각)');

  // 문의 → 차감 정정 → 수정 이력 (PC·모바일)
  const fix = await coach(S1, { op: 'tlesson', act: 'complete', clientId: logins[0].clientId, id: L[0], draftId: '', reqId: 'lf-fix', why: '회원 문의 확인', qid: q.id, rec: rec({ use: '차감' }) });
  ok(fix.ok, '차감 정정 저장 ' + (fix.error || ''));
  await coach(S1, { op: 'tlesson', act: 'answer', id: L[0], qid: q.id, text: '순서 안내드렸어요' });
  await pc.evaluate(() => poll()); await pc.waitForTimeout(1500);
  r = await rows();
  ok(!r.some(x => /수업 문의 답변 필요 [1-9]/.test(x)), 'PC 답변 뒤 문의 0');
  await pc.evaluate(id => openClient(id, 'train'), logins[0].clientId); await pc.waitForTimeout(800);
  const det = await pc.locator('#main').innerText();
  ok(/수정 이력 1건/.test(det), 'PC 수업일지: 수정 이력 1건');
  await pc.click('summary:has-text("수정 이력")'); await pc.waitForTimeout(200);
  ok(/차감 미차감 → 차감/.test(await pc.locator('#main').innerText()), 'PC 수정 이력: 차감 미차감 → 차감 · 사유');
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-PC-수정이력.png' });
  await m.evaluate(() => TEAM.reload ? TEAM.reload() : reload()); await m.waitForTimeout(1500);
  await m.evaluate(id => lessonView(id), L[0]); await m.waitForTimeout(300);
  const sh = await m.locator('#sheet').innerText();
  ok(/수정 이력 1건/.test(sh), '모바일 확인 기록: 수정 이력 1건');
  ok(errs.length === 0, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.log('FAIL', e); process.exitCode = 1; });
