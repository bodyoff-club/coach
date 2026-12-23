// [12-18 진우님] 결제 수정 안쪽 '정산 예외 · 수강권 단가/비율' + 등록 화면 정산 예외 + 급여 정산 '확인필요' 배지 (PC·모바일 같은 서버 값) → 확인됨 뒤 사라짐
//  실행: PAY_FROM=<지난달> PROJ=demo-ov<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pay-ov.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const api = async (req, pass = 'adminPW1') => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
(async () => {
  for (let i = 0; i < 40; i++) { if (JSON.parse(await (await fetch(B + '/seed')).text())) break; await new Promise(r => setTimeout(r, 500)); }
  let all = await api({ op: 'tall', full: true });
  const D = all.all.data, les = D.training.filter(t => t.passId && t.kind && D.clients.some(c => c._id === t.clientId && c.owner === 'step1')).sort((a, b) => b.date.localeCompare(a.date))[0];
  const cid = les.clientId, pid = les.passId, ym = les.date.slice(0, 7);
  const set = await api({ op: 'tpay', act: 'setting', slot: 'step1', from: ym, pay: { base: 0, mode: 'fixed', rate: 30000, rules: [], svcRate: 10000, trialRate: 20000 } });
  ok(set.ok, 'step1 급여 설정 (' + ym + ')', set.error);
  const v0 = await api({ op: 'tpay', act: 'month', ym }), s0 = v0.coaches.find(a => a.slot === 'step1');
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1000);
  // 등록 화면: 정산 예외 체크 (기본 OFF, 체크하면 메모 칸)
  await pg.click('.slottabs [data-v=all]'); await pg.waitForTimeout(200);
  await pg.click('#tabs [data-v=pass]'); await pg.waitForTimeout(300); await pg.click(`tr.click[data-act=phOpen][data-id=${cid}]`); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
  await pg.click('[data-act=passNew]'); await pg.waitForSelector('text=수강권 등록');
  ok(!(await pg.isChecked('[data-pf=flag]')) && (await pg.locator('[data-pf=flagMemo]').count()) === 0, 'PC 등록: 정산 예외 기본 OFF, 메모 칸 숨김');
  await pg.check('[data-pf=flag]'); await pg.waitForTimeout(200);
  ok((await pg.locator('[data-pf=flagMemo]').count()) === 1, 'PC 등록: 체크하면 메모 칸');
  await pg.click('[data-act=pfCancel]'); await pg.waitForTimeout(200);
  // 결제 수정: 접힌 영역 → 정산 예외 + 회당 기준 오버라이드
  await pg.click(`[data-act=passEdit][data-id=${pid}]`); await pg.waitForSelector('h3:has-text("수강권 수정")');
  ok(!(await pg.locator('details.pfOv').getAttribute('open')) && !(await pg.isVisible('[data-pf=ovVal]')), 'PC 결제 수정: 오버라이드는 접혀 있고 비어 있음');
  await pg.click('details.pfOv summary'); await pg.check('[data-pf=flag]'); await pg.waitForTimeout(200);
  await pg.fill('[data-pf=flagMemo]', '지인 할인'); await pg.selectOption('[data-pf=ovKind]', 'unit'); await pg.fill('[data-pf=ovVal]', '150000');
  await pg.fill('[data-pf=reason]', '정산 예외 등록'); await pg.click('.panel [data-act=pfSave]'); await pg.waitForTimeout(1500);
  all = await api({ op: 'tall', full: true }); const p = all.passes.find(x => x._id === pid);
  ok(p.payFlag && p.payFlag.memo === '지인 할인' && p.payOv && p.payOv[0].kind === 'unit' && p.payOv[0].value === 150000 && p.payOv[0].from <= ym, 'PC 결제 수정 → 서버 저장 (정산 예외·회당 기준, 확정 전 달부터)', p.payOv);
  // 급여 정산: 확인필요 배지
  await pg.click('#tabs [data-v=pay]'); await pg.waitForSelector('.dsh h2:has-text("정산")'); await pg.evaluate(y => { payOpenOk = true; PAYX.ym = y; PAYX.data = {}; renderAll(); }, ym);
  await pg.waitForFunction(y => PAYX.data[y] && PAYX.data[y].coaches, ym, { timeout: 10000 }); await pg.waitForTimeout(300);
  const v1 = await api({ op: 'tpay', act: 'month', ym }), s1 = v1.coaches.find(a => a.slot === 'step1');
  ok(s1.pay.review.need > 0 && s1.pay.total === s0.pay.total, '서버: 확인필요 ' + s1.pay.review.need + '건, 고정 금액 방식이라 금액 그대로', [s0.pay.total, s1.pay.total]);
  const row = pg.locator('tr[data-act=payOpen]', { hasText: s1.alias });
  ok((await row.locator('.chip.review').innerText()).includes('확인필요 ' + s1.pay.review.need), 'PC 대표: 강사 줄에 확인필요 배지');
  await row.click(); await pg.waitForTimeout(300);
  ok((await pg.locator('#main').innerText()).includes('정산 예외 · 지인 할인'), 'PC 상세: 수업 줄에 사유 표시');
  const rdN = s1.pay.refDiff;
  ok(rdN && rdN.n >= 1 && rdN.amount === rdN.n * 120000 && rdN.pending.n === rdN.n, '서버: 참고 차액 = (150,000 − 30,000) × ' + (rdN && rdN.n) + '건', rdN);
  const box0 = await pg.locator('.adjBox').innerText();
  ok(/기본급 설정값 · 보너스 0원 · 기타 차감 0원/.test(box0) && !box0.includes('참고 차액'), 'PC: 조정 영역 기본 접힘 + 한 줄 요약');
  await pg.click('[data-act=payAdjToggle]'); await pg.waitForTimeout(200);
  const box1 = await pg.locator('.adjBox').innerText();
  ok(box1.includes('참고 차액 +' + rdN.amount.toLocaleString('ko-KR') + '원') && box1.includes('미반영분') && (await pg.inputValue('[data-pay=ba][data-i="0"]')) === '', 'PC: 펼치면 참고 차액 한 줄, 입력칸은 비어 있음 (자동 입력 없음)');
  await pg.click('[data-act=payAdjToggle]'); await pg.waitForTimeout(200);
  // 모바일: 같은 배지
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  await m.evaluate(y => { month = y; go(4); TEAM.payOk = true; scheduleView(1); }, ym); await m.waitForFunction(y => TEAM.pay[y] && TEAM.pay[y].coaches, ym, { timeout: 10000 }); await m.waitForTimeout(400);
  const mh = await m.evaluate(() => payrollOverview());
  ok(String(mh).includes('확인필요 ' + s1.pay.review.need), '모바일 대표: 강사별 급여에 같은 확인필요 배지', );
  const at = await m.evaluate(al => { const k = TEAM.payA.findIndex(a => a.alias === al); TEAM.payCoach(k); const d = document.querySelector('#sheet details.adjTop'); return d ? { open: d.open, txt: d.textContent } : null; }, s1.alias).catch(e => 'ERR ' + e.message);
  ok(at && at.open === false && at.txt.includes('기본급 설정값') && at.txt.includes('참고 차액'), '모바일 강사 시트: 맨 위 접힌 조정 영역 + 요약', at);
  await m.evaluate(() => sheet.close()).catch(() => {});
  const me = await m.evaluate(id => { const i = people.findIndex(x => x && x._id === id); payEdit(i); return document.querySelector('#sheet details') ? document.querySelector('#sheet details').open : null; }, cid).catch(e => 'ERR ' + e.message);
  ok(me === true && (await m.inputValue('#sheet input[name=ovVal]')) === '150000' && (await m.isChecked('#sheet input[name=payFlag]')), '모바일 결제 수정: 저장된 예외 값이 펼쳐져 보임', me);
  // 확인됨 → 배지 사라짐 (PC)
  await pg.click('[data-act=payReview]'); await pg.waitForTimeout(1500);
  ok((await row.locator('.chip.review').count()) === 0 && (await api({ op: 'tpay', act: 'month', ym })).coaches.find(a => a.slot === 'step1').pay.review.need === 0, 'PC 확인됨 → 배지 사라짐 (서버도 0)');
  const sv = await api({ op: 'tpay', act: 'month', ym }, 'step1PW1');
  ok(sv.coaches.length === 1 && sv.coaches[0].pay.review.need === 0, '강사 응답: 본인만, 확인필요 0');
  ok(errs.length === 0, '화면 오류 없음', errs);
  console.log('passed', n - bad, 'failed', bad); await br.close(); if (bad) process.exitCode = 1;
})().catch(e => { console.log('FAIL', e); process.exitCode = 1; });
