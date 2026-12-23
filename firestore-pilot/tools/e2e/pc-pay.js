// PC 급여 정산 화면 시험: 서버(=모바일) 같은 숫자 · 강사 본인만 · 상세 · 수업 강사 지정 · 조정 · 확정/취소/지급 · 급여 설정(예상 금액 → 저장) · CSV = 화면 합계
//  실행: PAY_FROM=<지난달> PROJ=demo-pcpay node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-pay.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const A = 'adminPW1', S1 = 'step1PW1';
const CUR = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7), PREV = new Date(Date.parse(CUR + '-01T00:00:00Z') - 864e5).toISOString().slice(0, 7);
const won = v => Number(v).toLocaleString('ko-KR') + '원';
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const all = await api(A, { op: 'tall', full: true }), D = (all.all || all).data;
  const c1 = D.clients.find(c => c.owner === 'step1' && !c.heldAsLead), c2 = D.clients.find(c => c.owner === 'admin' && !c.heldAsLead);
  const tr = (c, d, o) => ({ col: 'training', op: 'put', id: c._id + '_' + d, data: Object.assign({ clientId: c._id, date: d, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', coach: c.owner, gen: 1 }, o) });
  ok((await api(S1, { op: 'batch', ops: [tr(c1, PREV + '-03'), tr(c1, PREV + '-05', { kind: '서비스' }), tr(c1, PREV + '-07', { status: '당일 취소·노쇼', salary: '인정' }), tr(c1, PREV + '-09', { status: '당일 취소·노쇼', salary: '제외', use: '미차감' })] })).ok && (await api(A, { op: 'batch', ops: [tr(c2, PREV + '-04')] })).ok, '지난달 수업일지');
  let v = await api(A, { op: 'tpay', act: 'month', ym: PREV });
  for (const a of v.coaches) if (a.logs.length && a.slot !== '?') await api(A, { op: 'tpay', act: 'setting', slot: a.slot, from: PREV, pay: { base: a.slot === 'step1' ? 1000000 : 0, mode: 'fixed', rate: 30000, rules: [], svcRate: 10000, trialRate: 20000 } });
  v = await api(A, { op: 'tpay', act: 'month', ym: PREV });
  const s1 = v.coaches.find(a => a.slot === 'step1');
  const br = await chromium.launch(), errs = [];
  const pcLogin = async pw => {
    const pg = await br.newPage({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => { pg._dlg = (pg._dlg || []).concat(d.message()); d.accept(d.type() === 'prompt' ? '시험 사유' : undefined); });
    pg._pw = pw; await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
    await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); return pg;
  };
  const goPay = async pg => { await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('.dsh h2:has-text("정산")'); if (await pg.$('#payPin')) { await pg.fill('#payPin', pg._pw); await pg.click('[data-act=payUnlock]'); } await pg.evaluate(ym => { PAYX.ym = ym; renderAll(); }, PREV); await pg.waitForFunction(ym => PAYX.data[ym] && PAYX.data[ym].coaches, PREV, { timeout: 10000 }); await pg.waitForTimeout(300); };
  // 1) 강사: 본인 것만 · 상세 자동 · 대표 기능 없음
  const c = await pcLogin(S1); await goPay(c);
  const ct = await c.locator('#main').innerText();
  ok(ct.includes(won(s1.pay.total)) && (await c.locator('tr[data-act=payOpen]').count()) === 1, '강사 PC: 본인 한 줄 · 세전 ' + won(s1.pay.total) + ' = 서버');
  ok(!/세무사용 CSV|정산액 확정|급여 설정|정산 마감/.test(ct), '강사 PC: 대표 기능 없음');
  ok(ct.includes('당일 취소·노쇼') && ct.includes('미인정'), '강사 PC: 수업별 상세 (인정/미인정)');
  await c.screenshot({ path: '/tmp/e2e/pc-pay-coach.png', fullPage: true });
  await c.click('[data-act=payAck]'); await c.waitForTimeout(1200);
  ok((await api(A, { op: 'tpay', act: 'month', ym: PREV })).coaches.find(a => a.slot === 'step1').ack.valid, '강사 PC 횟수 확인 → 서버');
  // 2) 대표: 전체 · 합계 · 상세
  const m = await pcLogin(A); await goPay(m);
  v = await api(A, { op: 'tpay', act: 'month', ym: PREV });
  const mt = await m.locator('#main').innerText();
  ok(mt.includes(won(v.total)) && (await m.locator('tr[data-act=payOpen]').count()) === v.coaches.filter(a => a.logs.length || a.missing.length || a.pay.state !== 'draft' || a.pay.base).length, '대표 PC: 강사 전체 · 합계 ' + won(v.total));
  await m.click('tr[data-act=payOpen]:has-text("' + s1.alias + '")'); await m.waitForTimeout(300);
  await m.click('[data-act=payCat][data-v=noshow]'); await m.waitForTimeout(200);
  const nd = await m.locator('#main .panel').filter({ hasText: '적용 규칙' }).innerText();
  ok(nd.includes('기본 30000원') && nd.includes('30,000원'), '노쇼 인정 상세 = 정상 단가 100%');
  // 수업 강사 지정 (예: 대표 대신 → step1 은 그대로, c2 수업을 step1 로)
  await m.click('tr[data-act=payOpen]:has-text("' + v.coaches.find(a => a.slot === 'admin').alias + '")'); await m.waitForTimeout(300);
  await m.click('[data-act=payTeacher]'); await m.selectOption('#payTeach', 'step1'); await m.fill('#payTeachWhy', '대신 수업'); await m.click('[data-act=payTeacherGo]'); await m.waitForTimeout(1500);
  const v2 = await api(A, { op: 'tpay', act: 'month', ym: PREV });
  const l2 = v2.coaches.find(a => a.slot === 'step1').logs.find(l => l.id === c2._id + '_' + PREV + '-04');
  ok(l2 && l2.src === '대표 지정' && l2.writer === 'admin' && l2.teacherLog.slice(-1)[0].why === '대신 수업', '실제 진행 강사 지정 → 그 강사에게 · 작성자 따로 · 변경 이력');
  // 조정: 보너스 2건 (＋ 추가) · 기타 차감
  await m.click('tr[data-act=payOpen]:has-text("' + s1.alias + '")'); await m.waitForTimeout(300);
  ok(await m.locator('.adjBox').count() === 1 && !(await m.locator('[data-pay=ba]').count()) && /기본급 설정값 · 보너스 0원/.test(await m.locator('.adjBox').innerText()), '조정 영역: 상세 맨 위, 기본 접힘, 한 줄 요약');
  await m.click('[data-act=payAdjToggle]'); await m.waitForTimeout(200);
  await m.fill('[data-pay=ba][data-i="0"]', '50000'); await m.fill('[data-pay=bw][data-i="0"]', '우수 강사');
  await m.click('[data-act=payMore][data-v=b]'); await m.waitForTimeout(200);
  ok(await m.inputValue('[data-pay=ba][data-i="0"]') === '50000', '＋ 추가해도 적던 값 유지');
  await m.fill('[data-pay=ba][data-i="1"]', '10000'); await m.fill('[data-pay=bw][data-i="1"]', '추가 업무');
  await m.fill('[data-pay=da][data-i="0"]', '5000'); await m.fill('[data-pay=dw][data-i="0"]', '비품');
  await m.click('[data-act=payAdjSave]'); await m.waitForTimeout(1500);
  const v3 = await api(A, { op: 'tpay', act: 'month', ym: PREV }), a3 = v3.coaches.find(a => a.slot === 'step1');
  ok(a3.pay.bonus.length === 2 && a3.pay.deduct[0].amount === 5000 && a3.pay.total === 1000000 + 30000 * 3 + 10000 + 60000 - 5000, '보너스 2건·차감 저장, 세전 ' + won(a3.pay.total));
  // 확정 → 확정 취소(사유) → 다시 확정 → 지급 완료
  await m.click('[data-act=payConfirm]'); await m.waitForTimeout(1500);
  ok((await api(A, { op: 'tpay', act: 'month', ym: PREV })).coaches.find(a => a.slot === 'step1').pay.state === 'confirmed', '확정');
  await m.click('[data-act=payAsk][data-v=unconfirm]'); await m.fill('#payWhy', '시험 취소'); await m.click('[data-act=payUnconfirmGo]'); await m.waitForTimeout(1500);
  ok((await api(A, { op: 'tpay', act: 'month', ym: PREV })).coaches.find(a => a.slot === 'step1').pay.state === 'draft', '확정 취소 (사유)');
  await m.click('[data-act=payConfirm]'); await m.waitForTimeout(1500);
  // 급여 설정: 비율로 바꾸고 예상 금액 → 저장. 확정된 지난달은 변경 없음
  await m.click('[data-act=paySet][data-id=step1] >> nth=0'); await m.waitForSelector('#psMode');
  await m.selectOption('#psMode', 'pct'); await m.waitForTimeout(200);
  ok(/기본 정산 비율/.test(await m.locator('#main').innerText()), '방식 바꾸면 비율 칸');
  await m.fill('#psDef', '40'); await m.selectOption('#psFrom', PREV);
  await m.click('[data-act=paySetPreview]'); await m.waitForSelector('[data-act=paySetGo]');
  ok((await m.locator('#main .msg').filter({ hasText: '적용하면' }).innerText()).includes('확정됨 · 변경 없음'), '예상 금액: 확정된 달은 변경 없음');
  await m.screenshot({ path: '/tmp/e2e/pc-pay-setting.png', fullPage: true });
  await m.click('[data-act=paySetGo]'); await m.waitForTimeout(2000);
  const v4 = await api(A, { op: 'tpay', act: 'month', ym: PREV }), a4 = v4.coaches.find(a => a.slot === 'step1');
  ok(a4.pay.snap.total === a3.pay.total && a4.setting.pay.mode === 'pct', '설정 저장 · 확정 금액 그대로 ' + won(a4.pay.snap.total));
  ok((await api(A, { op: 'tpay', act: 'setHist', slot: 'step1' })).hist.some(h => h.pay.mode === 'pct'), '설정 이력');
  await goPay(m); await m.evaluate(() => { PAYX.open = 'step1~1'; renderAll(); }); await m.waitForTimeout(300);
  await m.click('[data-act=payAsk][data-v=paid]'); await m.click('[data-act=payPaidGo]'); await m.waitForTimeout(1500);
  ok((await api(A, { op: 'tpay', act: 'month', ym: PREV })).coaches.find(a => a.slot === 'step1').pay.state === 'paid', '지급 완료 기록');
  // CSV = 화면 합계
  await goPay(m);
  const [dl] = await Promise.all([m.waitForEvent('download'), m.click('[data-act=payCsv]')]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8'), v5 = await api(A, { op: 'tpay', act: 'month', ym: PREV });
  const lines = csv.replace(/^\ufeff/, '').split('\r\n'), sumRows = lines.slice(1, lines.indexOf('')).map(r => r.split(','));
  ok(sumRows.reduce((n, r) => n + Number(r[13]), 0) === v5.total, 'CSV 세전 합계 = 서버·화면 ' + won(v5.total));
  const lineRows = lines.slice(lines.indexOf('') + 2).filter(r => r && !r.startsWith('"강사","구분"'));
  ok(/"보너스",50000,"우수 강사"/.test(csv) && /"기타 차감",5000,"비품"/.test(csv), 'CSV 보너스·차감 사유');
  await m.screenshot({ path: '/tmp/e2e/pc-pay-admin.png', fullPage: true });
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
