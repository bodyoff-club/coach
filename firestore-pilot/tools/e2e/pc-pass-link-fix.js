// [12-24] 수강권 연결 안 된 수업: 정산 표 문구(미차감) → 확인 → 회원 수강권 탭 까닭 → 직접 연결(먼저 영향 확인) → 연결 취소, 강사 화면엔 버튼 없음
// 사용: PAY_FROM=<두 달 전> PROJ=demo-plf<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-pass-link-fix.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:' + (process.env.PORT || 8090), SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), D = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const api = (pass, o) => fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, o)) }).then(r => r.json());
const A = o => api('adminPW1', o);
const login = async (br, pw) => {
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('dialog', d => d.type() === 'prompt' ? d.accept('잘못 연결') : d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  return pg;
};
(async () => {
  // p10·p20 = 수강권 없는 가상 회원. p20 담당(강사)과 대표 화면을 같이 봐요
  const cid = 'p10', cid2 = 'p20', ym = D(-1).slice(0, 7);
  for (const s of ['admin', 'step1', 'staff2', 'staff1']) await A({ op: 'tpay', act: 'setting', slot: s, from: ym, pay: { base: 0, mode: 'pct', pct: 50, rules: [], svcRate: 10000, trialRate: 0 } });
  for (const c of [cid, cid2]) { const r = await A({ op: 'tpass', act: 'add', clientId: c, reqId: 'x' + c, data: { type: 'migrate', regular: 30, service: 0, cost: 2100000, paid: D(-60), start: D(-60), end: D(30), from: D(-4), leftRegular: 3, leftService: 0, payments: [{ method: '카드', amount: 2100000 }] } }); if (!r.ok) throw new Error(r.error); }
  const L = (c, d, use) => A({ op: 'tlesson', act: 'complete', clientId: c, id: '', draftId: '', reqId: c + d, rec: { clientId: c, date: d, ex: '스쿼트', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use, salary: '인정', reason: '' } });
  t('미차감 저장 → 까닭 응답', /미차감/.test((await L(cid, D(-1), '미차감')).linkWhy)); await L(cid, D(-6), '차감'); await L(cid2, D(-6), '차감');
  const br = await chromium.launch(), pg = await login(br, 'adminPW1');
  await pg.evaluate(c => openClient(c, 'pass'), cid); await pg.waitForSelector('#lkPanel');
  const txt = async () => (await pg.locator('#lkPanel').innerText()).replace(/\s+/g, ' ');
  let x = await txt();
  t('확인할 수업 2건 + 까닭', /확인이 필요한 수업 2건/.test(x) && x.includes('이관 기준일(' + D(-4) + ') 전 수업') && /미차감/.test(x), x);
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-확인할-수업.png' });
  await pg.click(`#lkPanel [data-act=lkOpen][data-id="${cid}_${D(-6)}"]`);
  const opts = await pg.$$eval('[data-lk=mode] option', o => o.map(y => y.value)); t('기준일 전 차감 수업: 방법 두 가지, 처음 값 = 차감 없이', opts.join() === 'nodebit,debit', opts);
  await pg.click('[data-act=lkSave]'); t('사유 없으면 저장 안 함', !(await pg.locator('[data-lkeff]').count()));
  await pg.selectOption('[data-lk=mode]', 'debit'); await pg.fill('[data-lk=reason]', '이관 때 포함 안 됨'); await pg.click('[data-act=lkSave]'); await pg.waitForSelector('[data-lkeff]');
  t('1회 차감 → 3회 → 2회 미리 보기', /3회 → 2회/.test(await pg.innerText('[data-lkeff]')), await pg.innerText('[data-lkeff]'));
  await pg.selectOption('[data-lk=mode]', 'nodebit'); t('방법을 바꾸면 확인 다시', !(await pg.locator('[data-lkeff]').count()) && await pg.inputValue('[data-lk=reason]') === '이관 때 포함 안 됨');
  await pg.fill('[data-lk=reason]', '이관 때 적은 27회에 포함'); await pg.click('[data-act=lkSave]'); await pg.waitForSelector('[data-lkeff]');
  t('차감 없이 → 3회 그대로 + 급여', /3회 → 3회.*35,000원/.test((await pg.innerText('[data-lkeff]')).replace(/\s+/g, ' ')), await pg.innerText('[data-lkeff]'));
  if (SHOT) { await pg.waitForTimeout(4500); await pg.locator('#lkPanel').scrollIntoViewIfNeeded(); } if (SHOT) await pg.screenshot({ path: SHOT + '/2-연결-전-확인.png' });
  await pg.click('[data-act=lkSave]'); await pg.waitForSelector('[data-act=lkUndo]'); x = await txt();
  t('연결됨 · 남은 확인 1건 · 잔여 3', /필요한 수업 1건/.test(x) && /직접 연결한 수업 1건/.test(x) && await pg.evaluate(c => passTotalLeft(c), cid) === 3, x);
  await pg.click('[data-act=lkUndo]'); await pg.waitForFunction(() => /2건/.test(document.querySelector('#lkPanel').innerText)); t('연결 취소 → 다시 2건', true);
  // 정산 표
  const v = await A({ op: 'tpay', act: 'month', ym }), line = v.coaches.flatMap(a => a.logs).find(l => l.id === cid + '_' + D(-1));
  t("정산 문구 '미차감 · 급여 기준 없음'", line && line.issue === '미차감 · 급여 기준 없음', line);
  // 정산을 본 뒤 일지를 고치면, 다시 열 때 새 값 (새로고침 버튼 없이)
  const openPay = async () => { await pg.click('#tabs [data-v=pay]'); await pg.fill('#payPin', 'adminPW1'); await pg.click('[data-act=payUnlock]'); await pg.evaluate(y => { PAYX.ym = y; renderAll(); }, ym); await pg.waitForFunction(y => PAYX.data[y] && PAYX.data[y].coaches, ym); return pg.evaluate(([y, i]) => PAYX.data[y].coaches.flatMap(a => a.logs).find(l => l.id === i), [ym, cid + '_' + D(-1)]); };
  const l1 = await openPay(); await pg.click('#tabs [data-v=list]');
  await A({ op: 'tlesson', act: 'complete', clientId: cid, id: cid + '_' + D(-1), draftId: '', reqId: 'fix', rec: { clientId: cid, date: D(-1), ex: '스쿼트', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
  const l2 = await openPay(); t('일지를 차감으로 고친 뒤 정산을 다시 열면 바로 연결', l1.issue === '미차감 · 급여 기준 없음' && !l2.issue && l2.amount === 35000, [l1, l2]);
  // 강사: 까닭은 보이고 버튼은 없음
  const own = await pg.evaluate(c => ownerCode(D.clients.find(y => y._id === c)), cid2);
  if (own !== 'admin') { const p2 = await login(br, own + 'PW1'); await p2.evaluate(c => openClient(c, 'pass'), cid2); await p2.waitForSelector('#lkPanel'); t('강사: 까닭만, 연결 버튼 없음', !(await p2.locator('[data-act=lkOpen]').count())); t('강사 화면 오류 없음', !p2.errs.length, p2.errs); }
  // 수강권 메뉴 오른쪽 패널에서도 같은 버튼
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl'); await pg.evaluate(c => { phAction('phOpen', { dataset: { id: c } }); }, cid); await pg.waitForSelector('#phDetail #lkPanel');
  await pg.click('#phDetail [data-act=lkOpen] >> nth=0'); t('수강권 메뉴에서도 열림', await pg.locator('#phDetail [data-lk=pass]').count() === 1);
  t('화면 오류 없음', !pg.errs.length, pg.errs);
  // 모바일 이용내역: 같은 까닭
  const m = await br.newPage({ viewport: { width: 390, height: 844 } }); m.errs = []; m.on('pageerror', e => m.errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(c => window.TEAM && TEAM.cIdx && TEAM.cIdx[c] != null && window.passHistory, cid, { timeout: 20000 });
  await m.evaluate(c => passHistory(TEAM.cIdx[c]), cid); await m.waitForTimeout(400);
  const mt = await m.evaluate(() => document.body.innerText); t('모바일 이용내역에도 까닭', /수강권 확인이 필요한 수업/.test(mt) && /이관 기준일/.test(mt), mt.slice(0, 300)); t('모바일 오류 없음', !m.errs.length, m.errs);
  await br.close(); console.log(ok + ' ok, ' + bad + ' fail'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
