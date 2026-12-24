// [12-24] 정산 예외 표시·집계: 칩(대표·강사 같게), 사유는 대표만, 수강권 필터, 일반/예외 분리 집계, 스케줄엔 칩 없음, 강사 응답·화면에 내부 정보 없음 (PC·모바일)
// 사용: PAY_FROM=<지난달> PROJ=demo-exc<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pay-exc.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:' + (process.env.PORT || 8090), SHOT = process.env.SHOT || '';
let n = 0, bad = 0; const t = (name, c, extra) => { n++; if (!c) bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), D = k => new Date(Date.parse(today) + k * 864e5).toISOString().slice(0, 10), ym = D(-3).slice(0, 7);
const api = (pass, o) => fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, o)) }).then(r => r.json());
const A = o => api('adminPW1', o), S = o => api('step1PW1', o);
const MEMO = '가족 할인 계약', SECRET = /가족 할인|이관 특약|수강권 예외|150,000|"payOv"|"memo"/;
const shot = async (pg, name, sel) => { if (!SHOT) return; await pg.waitForTimeout(400); await (sel ? pg.locator(sel).first() : pg).screenshot({ path: SHOT + '/' + name + '.png' }); };
const pc = async (br, pw) => { const pg = await br.newPage({ timezoneId: 'Asia/Seoul', viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }); pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(500); return pg; };
const mob = async (br, pw) => { const m = await br.newPage({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOT ? 2 : 1 }); m.errs = []; m.on('pageerror', e => m.errs.push(e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw'); await m.fill('#teamPw', pw); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500); return m; };
const openPay = async pg => { await pg.click('#tabs [data-v=pay]'); await pg.evaluate(y => { payOpenOk = true; PAYX.ym = y; PAYX.data = {}; renderAll(); }, ym); await pg.waitForFunction(y => PAYX.data[y] && PAYX.data[y].coaches, ym); await pg.waitForTimeout(300); };
(async () => {
  for (let i = 0; i < 40; i++) { if (JSON.parse(await (await fetch(B + '/seed')).text())) break; await new Promise(r => setTimeout(r, 500)); }
  // 시험용 지난 수업을 실제 차감 순서대로 수강권에 연결 + 강사 급여 기준(20회 이상 50%)
  const run = (fn, args) => fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json());
  const own = ['p01', 'p03', 'p08', 'p15', 'p17', 'p22', 'p29'], TR = (await A({ op: 'tall', full: true })).all.data.training.filter(x => own.includes(x.clientId));
  await run('applyOps_', ['training', TR.map(x => ({ op: 'patch', id: x._id, data: { passId: null } }))]); for (const c of own) await run('passSettle_', [c]); await run('bumpCols_', [['passes', 'training']]);
  const st = await A({ op: 'tpay', act: 'setting', slot: 'step1', from: ym, pay: { base: 1000000, mode: 'pct', pct: 40, rules: [{ count: 20, pct: 50 }], svcRate: 10000, trialRate: 0 } }); t('급여 기준', st.ok, st.error);
  const cid = 'p17', pid = 'PPp17a', before = await A({ op: 'tpay', act: 'month', ym }), b1 = before.coaches.find(a => a.slot === 'step1');
  const p0 = (await A({ op: 'tall', full: true })).passes.find(p => p._id === pid);
  let r = await A({ op: 'tpass', act: 'pay', clientId: cid, id: pid, cost: p0.cost, payments: p0.payments, paid: p0.paid, reason: '이관 특약 적용', payFlag: { on: true, memo: MEMO } }); t('정산 예외 저장', r.ok, r.error);
  // p10: 이관 1회 남음(일반) + 이어서 시작하는 정산 예외 수강권 → 예약 두 건 중 두 번째만 예외
  r = await A({ op: 'tpass', act: 'add', clientId: 'p10', reqId: 'x1', data: { type: 'migrate', regular: 10, service: 0, cost: 700000, paid: D(-30), start: D(-30), end: D(60), from: today, leftRegular: 1, leftService: 0, payments: [{ method: '카드', amount: 700000 }] } }); t('이관 수강권', r.ok, r.error);
  r = await S({ op: 'tpass', act: 'add', clientId: 'p10', reqId: 'x2', data: { type: 're', regular: 10, service: 0, cost: 700000, paid: today, startMode: 'after', days: 90, payments: [{ method: '카드', amount: 700000 }], payFlag: { on: true, memo: MEMO } } }); t('강사 등록(정산 예외 + 사유)', r.ok, r.error); const newId = r.id;
  const bk = (c, time) => S({ op: 'tsched', act: 'add', type: '정규', clientId: c, date: D(1), time, len: 50, mode: 'single' });
  for (const [c, h] of [['p10', '09:00'], ['p15', '11:00'], [cid, '13:00'], ['p10', '15:00']]) { const x = await bk(c, h); if (!x.ok) t('예약 ' + c, false, x.error); }
  // 서버
  const a1 = (await A({ op: 'tpay', act: 'month', ym })).coaches.find(a => a.slot === 'step1'), sp = a1.pay.split;
  t('금액·합계 그대로', a1.pay.total === b1.pay.total && JSON.stringify(a1.logs.map(l => [l.id, l.amount])) === JSON.stringify(b1.logs.map(l => [l.id, l.amount])), [a1.pay.total, b1.pay.total]);
  t('일반 + 예외 = 수업 금액 합·건수', sp.gen.amount + sp.exc.amount === a1.pay.lessons && sp.gen.n + sp.exc.n === a1.logs.filter(l => l.cat !== 'none').length && sp.exc.n > 0 && sp.exc.amount > 0 && sp.gen.amount > 0, sp);
  t('강사 응답에 사유·단가/비율 없음', !SECRET.test(JSON.stringify([(await S({ op: 'tall', full: true })).passes, await S({ op: 'tpay', act: 'month', ym })])));
  const br = await chromium.launch();
  // PC 대표
  const pg = await pc(br, 'adminPW1'); await pg.click('.slottabs [data-v=all]'); await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  const rows = () => pg.locator('#phTbl tr.click').count(), cards = () => pg.evaluate(() => [...document.querySelectorAll('[data-act=phCard]')].map(x => x.innerText.replace(/\s+/g, ' ')).join('|'));
  const all = await rows(), c0 = await cards(), row = pg.locator(`#phTbl tr.click[data-id=${cid}]`);
  t('PC 대표 목록: 칩 + 사유 말풍선', (await row.locator('.chip.exc').innerText()) === '정산 예외' && (await row.locator('.chip.exc').getAttribute('title')).includes(MEMO));
  await row.click(); await pg.waitForTimeout(300); t('PC 대표 상세: 예외 사유', (await pg.innerText('#phDetail')).includes(MEMO)); await shot(pg, '1-대표-수강권-목록');
  await pg.selectOption('#phExc', 'only'); await pg.waitForTimeout(200); const only = await rows(); t('필터 만 보기', only === 2 && (await pg.locator('#phTbl tr.click .chip.exc').count()) === 2, only); t('위 현황 카드 숫자 그대로 (만 보기)', c0.length > 5 && await cards() === c0, [c0, await cards()]); await shot(pg, '2-대표-정산예외만-보기');
  await pg.selectOption('#phExc', 'no'); await pg.waitForTimeout(200); t('필터 제외: 전체 = 제외 + 만 보기', await rows() === all - only && !(await pg.locator('#phTbl .chip.exc').count()), [all, only, await rows()]); t('현황 카드 그대로 (제외)', await cards() === c0);
  await pg.evaluate(() => { PH.exc = ''; renderAll(); }); await pg.evaluate(c => openClient(c, 'pass'), cid); await pg.waitForTimeout(400); t('PC 대표 회원 수강권 탭: 칩·사유', /정산 예외/.test(await pg.innerText('#main')) && (await pg.innerText('#main')).includes('예외 사유 · ' + MEMO));
  await openPay(pg); t('PC 대표 정산: 나눠 보기 처음엔 접힘', await pg.getAttribute('#payExcT', 'aria-expanded') === 'false' && !(await pg.locator('#payExc table').count()) && (await pg.innerText('#payExcT')).includes('정산 예외 ' + sp.exc.n + '회')); await shot(pg, '10-대표-정산-접힘');
  await pg.click('#payExcT'); await pg.waitForTimeout(200); await openPay(pg); t('PC 대표 정산: 펼친 상태 유지', await pg.getAttribute('#payExcT', 'aria-expanded') === 'true');
  const box = await pg.innerText('#payExc'), won = x => x.toLocaleString('ko-KR');
  t('PC 대표 정산: 나눠 보기 표', box.includes(won(sp.gen.amount)) && box.includes(won(sp.exc.amount)) && box.includes(won(a1.pay.lessons)), box); await shot(pg, '3-대표-정산-나눠보기');
  await pg.click('#payExc tr[data-act=payExcGo] >> nth=' + (await pg.$$eval('#payExc tr[data-act=payExcGo]', (x, al) => x.findIndex(y => y.innerText.includes(al)), a1.alias))); await pg.waitForTimeout(300);
  const mt = await pg.innerText('#main'); t('PC 대표 정산 줄: 사유 + 확인필요', mt.includes('정산 예외 · ' + MEMO) && mt.includes('확인필요')); await pg.locator('.chip.exc', { hasText: MEMO }).last().scrollIntoViewIfNeeded(); await shot(pg, '4-대표-정산예외-수업');
  // PC 강사
  const sg = await pc(br, 'step1PW1'), clean = async (nm, p) => { const h = await p.evaluate(() => document.body.innerHTML); t(nm + ': 화면에 사유·조건 없음', !SECRET.test(h.replace(/<script[\s\S]*?<\/script>/g, '')), (h.match(SECRET) || [])[0]); };
  await sg.click('#tabs [data-v=pass]'); await sg.waitForSelector('#phTbl'); t('PC 강사 목록: 같은 칩, 필터 없음', (await sg.locator(`#phTbl tr.click[data-id=${cid}] .chip.exc`).count()) === 1 && !(await sg.locator('#phExc').count())); await sg.click(`#phTbl tr.click[data-id=${cid}]`); await sg.waitForTimeout(300); await clean('PC 강사 수강권', sg); await shot(sg, '5-강사-수강권');
  await sg.evaluate(c => openClient(c, 'pass'), 'p10'); await sg.waitForTimeout(400); t('PC 강사 회원 수강권 탭 칩', (await sg.locator('#main .chip.exc').count()) >= 1); await clean('PC 강사 회원 상세', sg);
  await sg.click('#tabs [data-v=sched]'); await sg.evaluate(d => { sGo(d); schedMode = 'mine'; renderAll(); }, D(1)); await sg.waitForTimeout(500);
  const cd = await sg.$$eval('.sc', x => x.map(y => [y.innerText.replace(/\s+/g, ' '), !!y.querySelector('.chip.exc')]));
  t('PC 강사 스케줄: 예약 4건, 정산 예외 칩 없음 (12-24 진우님)', cd.length === 4 && !cd.some(x => x[1]) && !/정산 예외/.test(await sg.innerText('#main')), cd); await clean('PC 강사 스케줄', sg); await shot(sg, '6-강사-내스케줄');
  await openPay(sg); await sg.locator('tr[data-act=payOpen]').first().click().catch(() => {}); await sg.waitForTimeout(300); const stx = await sg.innerText('#main');
  t('PC 강사 정산: 칩 + 합계에 포함, 나눠 보기 없음', /정산 예외/.test(stx) && /합계에 포함/.test(stx) && !(await sg.locator('#payExc').count()), stx.slice(0, 500)); await clean('PC 강사 정산', sg); await shot(sg, '7-강사-정산');
  // 모바일
  for (const [who, pw] of [['대표', 'adminPW1'], ['강사', 'step1PW1']]) { const adm = who === '대표', m = await mob(br, pw);
    await m.evaluate(c => { const i = TEAM.cIdx[c]; passHistory(i); }, cid); await m.waitForTimeout(400); t(`모바일 ${who} 수강권 내역 칩`, (await m.locator('.pill.exc').count()) >= 1);
    if (!adm) await clean('모바일 강사 수강권', m); await m.evaluate(() => { try { sheet.close(); } catch (e) {} });
    await m.evaluate(d => { go(4); scheduleView(0); }, D(1)); await m.locator('.svWk .svD', { hasText: String(+D(1).slice(8)) }).first().click(); await m.waitForTimeout(500); if (!adm) { const dt = await m.evaluate(() => [...document.querySelectorAll('.pill.exc')].filter(x => x.offsetParent).length); t('모바일 강사 스케줄: 칩 없음', dt === 0, dt); await clean('모바일 강사 스케줄', m); await shot(m, '8-모바일-강사-스케줄'); }
    await m.evaluate(y => { month = y; TEAM.payOk = true; scheduleView(3); }, ym); if (!adm) await m.evaluate(y => { month = y; TEAM.payOk = true; scheduleView(1); }, ym); await m.waitForFunction(y => TEAM.pay[y] && TEAM.pay[y].coaches, ym, { timeout: 10000 }); await m.waitForTimeout(500);
    if (adm) { t('모바일 대표 정산: 나눠 보기', (await m.evaluate(() => document.body.innerText)).includes('정산 예외 ' + sp.exc.n + '회 ' + won(sp.exc.amount))); await shot(m, '9-모바일-대표-정산'); }
    else { t('모바일 강사 정산 칩', (await m.locator('.pill.exc').count()) >= 1); await clean('모바일 강사 정산', m); await m.evaluate(() => { const e = [...document.querySelectorAll('.pill.exc')].filter(x => x.offsetParent)[0]; if (e) e.scrollIntoView({ block: 'center' }); }); await shot(m, '10-모바일-강사-정산'); }
    t(`모바일 ${who} 화면 오류 없음`, !m.errs.length, m.errs); }
  t('PC 화면 오류 없음', !pg.errs.length && !sg.errs.length, [pg.errs, sg.errs]);
  t('강사가 쓴 사유는 대표에게 저장됨', (await A({ op: 'tall', full: true })).passes.find(p => p._id === newId).payFlag.memo === MEMO);
  console.log('passed', n - bad, 'failed', bad); await br.close(); if (bad) process.exitCode = 1;
})().catch(e => { console.log('FAIL', e); process.exit(1); });
