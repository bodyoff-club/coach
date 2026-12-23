// [12-22 진우님] 메모·문의 (PC · TEAM 모바일 같은 데이터)
//  실행: PROJ=demo-inb<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/inbox.js   (SHOT=폴더 면 화면 저장)
//  강사 담당 회원 메모 3건 + 수업 문의 1건 → PC 확인할 사항·머리글 알림(따로 메뉴 없음) → 펼쳐서 바로 답장·확인 → 모바일과 서로 자동 반영
//  → 이력에서 확인/답장 구분 → 회원이 메모를 고치면 다시 미확인 → 문의 답변 → 수강권·차감·일지 값 그대로
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
const ok = (c, m, x) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m + (c ? '' : ' · ' + JSON.stringify(x))); if (!c) process.exitCode = 1; };
const api = async o => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(o) })).text());
const coach = (pass, o) => api(Object.assign({ as: 'coach', pass }, o));
const S1 = 'step1PW1', A = 'adminPW1', today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), yest = new Date(Date.now() + 9 * 3600e3 - 864e5).toISOString().slice(0, 10);
(async () => {
  let seed = null; for (let i = 0; i < 60 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all = await coach(A, { op: 'tall', full: true }), D = all.all.data, mine = new Set(D.clients.filter(c => c.owner === 'step1' && !c.heldAsLead).map(c => c._id));
  const old = D.msgs.filter(m => mine.has(m.clientId) && m.text && !m.read); if (old.length) await coach(S1, { op: 'tmemo', act: 'confirm', items: old.map(m => ({ id: m._id, at: m.at || '' })) });
  const lg = seed.logins.filter(l => mine.has(l.clientId)).slice(0, 2), nm = lg.map(l => D.clients.find(c => c._id === l.clientId).name), tok = [];
  for (const l of lg) tok.push((await api({ op: 'login', memberNo: l.memberNo, pw: l.pw })).session);
  const cond = (i, date, memo) => api({ op: 'cond', token: tok[i], date, sleep: 7, fatigue: 3, stress: 3, none: true, memo });
  for (const [i, d, t] of [[0, yest, '어제 메모: 무릎이 뻐근해요'], [0, today, '오늘 메모: 수업 시간 10분 늦어요'], [1, today, '잠을 잘 못 잤어요']]) { const r = await cond(i, d, t); ok(r.ok, '회원 메모 ' + t, r); }
  const used = new Set(D.training.filter(t => t.clientId === lg[0].clientId).map(t => t.date)); let y = ''; for (let k = 1; k < 60 && !y; k++) { const d = new Date(Date.parse(today) - k * 864e5).toISOString().slice(0, 10); if (!used.has(d)) y = d; }
  const L = await coach(S1, { op: 'tlesson', act: 'complete', clientId: lg[0].clientId, id: '', draftId: '', reqId: 'inb1', rec: { date: y, ex: '시험 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
  const key = (await api({ op: 'tlessons', token: tok[0] })).lessons.find(x => x.lessonId === L.id).key;
  ok((await api({ op: 'tlask', token: tok[0], id: L.id, key, cat: '차감', text: '1회 차감이 맞나요?' })).ok, '회원 수업 문의(차감)');
  const money = async () => { const r = await coach(A, { op: 'tall', full: true }), p = await coach(A, { op: 'tpay', act: 'month', ym: y.slice(0, 7) }); return JSON.stringify([r.passes, r.passPlan, r.all.data.training, (p.coaches || []).map(c => [c.slot, c.total, c.count, c.amount])]); };
  const m0 = await money();

  const br = await chromium.launch(), errs = [];
  const pg = async vp => { const p = await br.newPage({ viewport: vp, deviceScaleFactor: SHOT ? 2 : 1, timezoneId: 'Asia/Seoul' }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const pc = await pg({ width: 1440, height: 900 });
  const inPc = async (p, pw) => { await p.goto(B + '/pc/index.html'); await p.fill('#pw', pw); await p.click('[data-act=login]'); await p.waitForSelector('#listTbl table.grid tbody tr.click', { timeout: 20000 }); await p.waitForTimeout(900); };
  await inPc(pc, S1);
  const rowN = (p, k) => p.evaluate(k => { const b = document.querySelector(`.ckcard .ckrow[data-v=${k}] .ckn`); return b ? b.textContent : '없음'; }, k);
  ok(await pc.locator('#tabs [data-v=inbox]').count() === 0, 'PC 에 메모·문의 메뉴 없음 (12-22 진우님)');
  const ck = await pc.$$eval('.ckcard .ckrow', b => b.map(x => x.innerText.replace(/\s+/g, ' ')));
  ok(ck.some(x => /수업 문의 답변 필요 1건/.test(x)) && ck.some(x => /회원 메모 확인 필요 3건/.test(x)), 'PC 확인할 사항: 문의·메모 따로', ck);
  ok((await pc.evaluate(() => bellItems().map(x => x.k))).includes('memo'), 'PC 머리글 알림에 메모');
  const tabs = p => p.$$eval('.tabs button', b => b.map(x => x.textContent.trim()));
  await pc.click('.ckcard .ckrow[data-v=lsq]');
  ok(await pc.locator('.ckmore [data-ask]').count() === 1 && await pc.locator('.ckmore [data-memo]').count() === 0, 'PC 수업 문의 줄: 문의만 펼침 (답변 칸)');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-PC-문의.png' });
  await pc.click('#bellBtn'); await pc.click('.bellpop .ckrow[data-v=memo]'); await pc.waitForTimeout(300);
  ok(await pc.locator('.ckmore [data-memo]').count() === 3 && await pc.locator('.ckmore [data-ask]').count() === 0, 'PC 머리글 알림 → 메모 줄: 메모만 3건');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-메모.png' });

  const m = await pg({ width: 393, height: 852 });
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', S1); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(600);
  ok(await m.$eval('nav .nbd', e => e.textContent) === '4', '모바일 배지 4 (PC 와 같음)');
  ok(/확인할 메모[^]*3건/.test(await m.locator('main').innerText()), '모바일 홈: 확인할 메모 3건 (한 회원의 두 번째 메모도 셈)');
  await m.evaluate(() => go(3)); ok((await tabs(m)).join() === '문의1,메모3', '모바일 탭별 배지', await tabs(m));
  if (SHOT) await m.screenshot({ path: SHOT + '/3-모바일-문의.png' });
  await m.evaluate(() => inbTab(1)); ok(await m.locator('[data-memo]').count() === 3, '모바일 메모 3건');
  ok(await m.$$eval('[data-memo]', s => s.every(x => /답장 보내기/.test(x.textContent) && [...x.querySelectorAll('button')].some(b => b.textContent === '확인'))), "모바일 메모마다 '답장 보내기'·'확인'");
  const heads = await m.$$eval('[data-memo]', s => s.map(x => ({ id: x.dataset.memo, nm: (x.querySelector('.nm') || {}).textContent || x.querySelector('.line').textContent })));
  ok(heads.every(h => h.nm === nm[lg.findIndex(l => h.id.startsWith(l.clientId + '_'))]), '모바일 메모마다 회원 이름 (두 번째부터도 · 12-23)', heads);
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '모바일 가로 넘침 없음');
  if (SHOT) await m.screenshot({ path: SHOT + '/4-모바일-메모.png' });
  const id1 = lg[0].clientId + '_' + yest, id2 = lg[0].clientId + '_' + today, id3 = lg[1].clientId + '_' + today;
  await m.click(`[data-memo="${id1}"] .btn.ok`); await m.waitForFunction(() => document.querySelectorAll('[data-memo]').length === 2, null, { timeout: 8000 });
  ok(await m.$eval('nav .nbd', e => e.textContent) === '3', "모바일 '확인' → 배지 3");
  const t0 = Date.now(); await pc.waitForFunction(() => document.querySelectorAll('[data-memo]').length === 2, null, { timeout: 30000 });
  ok(await rowN(pc, 'memo') === '2건', `PC 자동 반영 (${Math.round((Date.now() - t0) / 1000)}초, 새로고침 없음)`);
  let card;
  await pc.fill(`[data-memo="${id2}"] textarea`, '네, 천천히 오세요'); await pc.click(`[data-memo="${id2}"] [data-act=memoReply]`);
  await pc.waitForFunction(() => document.querySelectorAll('[data-memo]').length === 1, null, { timeout: 8000 });
  const t1 = Date.now(); await m.waitForFunction(() => document.querySelectorAll('[data-memo]').length === 1, null, { timeout: 40000 });
  ok(await m.$eval('nav .nbd', e => e.textContent) === '2', `PC 답장 → 모바일 자동 반영 (${Math.round((Date.now() - t1) / 1000)}초)`);
  await m.evaluate(() => inbFilter(2)); await m.locator(`[data-memo="${id2}"] summary`).click();
  card = await m.locator(`[data-memo="${id2}"]`).innerText(); ok(/답장 완료/.test(card) && /네, 천천히 오세요/.test(card), '모바일 완료: 답장 완료 (확인 완료와 구분)', card);
  if (SHOT) await m.screenshot({ path: SHOT + '/5-모바일-완료-이력.png' });
  const inb = await api({ op: 'tinbox', token: tok[0] }); ok((inb.items || []).filter(x => /답장/.test(x.title || x.t || '')).length === 1, '회원 알림함: 답장 알림 1건 (확인만 한 메모는 알림 없음)', inb.items);

  // 입력 중 자동 갱신: 쓰던 답장 유지 · 못 본 내용은 확인 처리 안 함
  await m.evaluate(() => inbFilter(1)); await m.fill(`[data-memo="${id3}"] textarea`, '쓰는 중');
  await cond(1, today, '잠을 잘 못 잤고 머리도 아파요');
  await m.click(`[data-memo="${id3}"] .btn.ok`); await m.waitForTimeout(1500);
  card = await m.locator(`[data-memo="${id3}"]`).innerText(); ok(/머리도 아파요/.test(card) && /미확인/.test(card), '회원이 그 사이 고친 메모: 확인 처리하지 않고 새 내용 표시', card);
  await m.click(`[data-memo="${id3}"] .btn.ok`); await m.waitForFunction(() => !document.querySelector('[data-memo]'), null, { timeout: 8000 });
  await cond(1, today, '이제 괜찮아요'); await pc.waitForTimeout(500);
  await pc.waitForFunction(() => /이제 괜찮아요/.test(document.getElementById('main').innerText), null, { timeout: 30000 });
  card = await pc.locator(`[data-memo="${id3}"]`).innerText(); ok(/미확인/.test(card) && /처리 이력 2건/.test(card), '확인 뒤 회원이 고치면 다시 미확인 · 이력 유지', card);
  // 문의 답변
  await pc.click('.ckcard .ckrow[data-v=lsq]'); await pc.fill('[data-ask] textarea', '네, 정규 수업 1회예요'); await pc.click('[data-act=askAns]');
  await pc.waitForFunction(() => !document.querySelector('[data-ask]'), null, { timeout: 8000 });
  ok(await rowN(pc, 'lsq') === '없음' && await rowN(pc, 'memo') === '1건', 'PC 문의 답변 → 문의 줄만 사라짐');
  ok(await money() === m0, '수강권·차감·수업일지·정산 값 그대로');
  // 회원 상세 컨디션 탭에도 같은 카드
  await pc.click('.ckcard .ckrow[data-v=memo]'); await pc.click('.ckmore [data-act=memoOpen]'); await pc.waitForTimeout(900);
  ok(await pc.locator('.mcard').count() >= 1, '회원 이름 → 회원 상세 컨디션 탭 메모');
  await pc.evaluate(id => openClient(id, 'cond'), lg[0].clientId); await pc.waitForTimeout(900);
  card = await pc.locator('.mcard').allInnerTexts(); ok(card.some(x => /확인 완료/.test(x) && /민지/.test(x)) && card.some(x => /답장 완료/.test(x)), '회원 상세: 확인 완료·답장 완료 구분, 처리자', card);
  if (SHOT) { await pc.locator('.mcard').first().scrollIntoViewIfNeeded(); await pc.screenshot({ path: SHOT + '/6-PC-회원상세.png' }); }
  // 대표
  const ad = await pg({ width: 900, height: 900 }); await inPc(ad, A);
  const seen = async () => { if (await rowN(ad, 'memo') === '없음') return false; if (!(await ad.locator('.ckmore').count())) await ad.click('.ckcard .ckrow[data-v=memo]'); return (await ad.locator('[data-memo]').allInnerTexts()).some(x => /이제 괜찮아요/.test(x)); };
  ok(!(await seen()), '대표 내 담당: 강사 회원 메모는 안 보임'); await ad.click('[data-act=slotTab][data-v=all]'); await ad.waitForTimeout(300);
  ok(await seen() && /민지/.test(await ad.locator('[data-memo]').first().innerText()), '대표 전체 탭: 강사 회원 메모 + 담당 이름');
  ok(await ad.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '900px 가로 넘침 없음'); if (SHOT) await ad.screenshot({ path: SHOT + '/7-대표-900.png' });
  ok(!errs.length, '화면 오류 없음', errs); await br.close();
})();
