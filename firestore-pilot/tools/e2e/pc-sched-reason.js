// [12-20] 스케줄 취소·불참·변경 사유: PC 입력(코드·메모·보강·기존 사유 연결) → 카드 요약 → 상세(원문·처리자·시각·차감·보강·정산) + 모바일 같은 데이터
//  실행: GAS=1 PROJ=demo-sr<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-reason.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(); const errs = [];
  const pc = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  pc.on('pageerror', e => errs.push(e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', 'step1PW1'); await pc.click('[data-act=login]');
  await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('h2:has-text("스케줄")');
  const td = await pc.evaluate(() => todayISO()), add = n => new Date(Date.parse(td) + n * 864e5).toISOString().slice(0, 10);
  const R = (o) => pc.evaluate(async o => { const r = await rpc(Object.assign({ op: 'tsched' }, o)); await teamFull(); renderAll(); return r; }, o);
  const go = d => pc.evaluate(d => { schedMode = 'mine'; sGo(d); SF = null; renderAll(); }, d);
  const mine = await pc.evaluate(() => D.clients.filter(c => ownerCode(c) === ME.slot).map(c => c._id));
  const m1 = mine.includes('p01') ? 'p01' : mine[0], m2 = mine.find(x => x !== m1);
  // 1. 사전 취소: 코드 + 메모 + 보강 필요
  const a = await R({ act: 'add', clientId: m1, date: add(1), time: '10:00', len: 50 });
  await go(add(1));
  await pc.evaluate(id => { SF = { kind: 'cancel', id, how: 'before' }; renderAll(); }, a.ids[0]);
  ok(await pc.locator('[data-act=schedPickF][data-k=code]').count() === 6, '취소 화면 사유 코드 6개');
  await pc.click('[data-act=schedPickF][data-k=code][data-v="건강·부상"]');
  await pc.fill('#sfReason', '허리 통증으로 이번 주 쉬어요'); await pc.check('#sfMakeup');
  if (SHOT) await pc.screenshot({ path: SHOT + '/1-취소-사유-입력.png' });
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(await pc.evaluate(id => !SX.bookings.some(b => b._id === id) && SX.cancels.some(b => b._id === id && b.del.code === '건강·부상'), a.ids[0]), '시간표에선 빠지고 취소 목록에 사유 저장');
  ok(await pc.locator('.scard.cx .rsn:has-text("건강·부상")').count() === 1, '카드: 취소 배지 옆 사유 요약');
  await pc.click('.scard.cx .rsn'); await pc.waitForTimeout(150);
  const info = await pc.locator('.panel:has(h3:has-text("사전 취소"))').innerText();
  ok(/허리 통증으로 이번 주 쉬어요/.test(info) && /민지/.test(info) && /차감 없음/.test(info) && /정산 대상 아님/.test(info) && /아직 보강 예약 없음/.test(info), '상세: 원문·처리자·차감·정산·보강');
  ok(/\d{4}-\d\d-\d\d \d\d:\d\d/.test(info), '상세: 처리 시각');
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-취소-상세.png' });
  await R({ act: 'add', clientId: m1, date: add(3), time: '11:00', len: 50 });
  await pc.evaluate(id => { SF = { kind: 'info', id }; renderAll(); }, a.ids[0]);
  ok(/보강 예약 .*11:00/.test(await pc.locator('.panel:has(h3:has-text("사전 취소"))').innerText()), '보강 예약을 잡으면 상세에 보강 예약 표시');
  // 2. 기존 홀딩 사유 연결 (복사 안 함)
  const pid = await pc.evaluate(c => (passesOf(c).find(p => p.usage && p.usage.aStart && p.usage.aStart <= todayISO() && !p.stop) || {})._id, m1);
  const h = await pc.evaluate(async o => { try { return await rpc(o); } catch (e) { return { err: e.message }; } }, { op: 'tpass', act: 'hold', clientId: m1, id: pid, until: add(6), reason: '해외 출장' });
  ok(h && h.ok, '홀딩 등록' + (h && h.err ? ' ' + h.err : ''));
  const b2 = await R({ act: 'add', clientId: m1, date: add(5), time: '10:00', len: 50 });
  await go(add(5)); await pc.evaluate(id => { SF = { kind: 'cancel', id, how: 'before' }; renderAll(); }, b2.ids[0]);
  ok(await pc.locator('.banner:has-text("이미 남긴 사유") :text("해외 출장")').count() === 1, '취소 화면에 기존 홀딩 사유 보여 줌');
  await pc.click('[data-act=schedRef][data-k="0"]'); await pc.waitForTimeout(100);
  ok(await pc.locator('[data-act=schedRef]:has-text("연결됨")').count() === 1, '연결 선택');
  if (SHOT) await pc.screenshot({ path: SHOT + '/3-기존-사유-연결.png' });
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const c2 = await pc.evaluate(id => SX.cancels.find(b => b._id === id), b2.ids[0]);
  ok(c2 && c2.del.ref && c2.del.ref.kind === 'hold' && c2.del.why === '', '참조만 저장(원문 복사 없음)');
  ok(await pc.locator('.scard.cx .rsn:has-text("해외 출장")').count() === 1 || await pc.locator('.scard.cx .rsn:has-text("홀딩")').count() === 1, '카드 요약에 연결한 사유');
  await pc.evaluate(id => { SF = { kind: 'info', id }; renderAll(); }, b2.ids[0]);
  ok(/연결한 기록[\s\S]*해외 출장/.test(await pc.locator('.panel:has(h3:has-text("사전 취소"))').innerText()), '상세: 연결한 기록 원문');
  // 3. 불참(당일 취소·노쇼): 코드 → 수업일지 사유, 차감·정산 반영
  const n = await R({ act: 'add', clientId: m2, date: td, time: '06:00', len: 50 });
  const nid = n.ok ? n.ids[0] : await pc.evaluate(c => SX.bookings.find(b => b.clientId === c && b.date === todayISO())._id, m2);
  await go(td); await pc.evaluate(id => { SF = { kind: 'cancel', id }; renderAll(); }, nid);
  await pc.click('[data-act=schedPickF][data-k=how][data-v=noshow]');
  await pc.click('[data-act=schedPickF][data-k=use][data-v=차감]'); await pc.click('[data-act=schedPickF][data-k=salary][data-v=제외]');
  await pc.click('[data-act=schedPickF][data-k=code][data-v="회원 개인 사정"]'); await pc.fill('#sfReason', '연락 없이 불참');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  const L = await pc.evaluate(id => { const b = SX.bookings.find(x => x._id === id); const r = sLesson(b); return { st: b.state, rc: b.reason && b.reason.code, lr: r && r.reason, use: r && r.use, sal: r && r.salary }; }, nid);
  ok(L.st === '노쇼' && L.rc === '회원 개인 사정' && L.lr === '회원 개인 사정 · 연락 없이 불참' && L.use === '차감' && L.sal === '제외', '불참: 예약 사유 + 수업일지 사유·차감·급여 ' + JSON.stringify(L));
  ok(await pc.locator('.scard:has-text("당일 취소·노쇼") .rsn:has-text("회원 개인 사정")').count() === 1, '카드: 불참 배지 옆 사유');
  await pc.evaluate(id => { SF = { kind: 'info', id }; renderAll(); }, nid);
  const i3 = await pc.locator('.panel:has(h3:has-text("당일 취소·노쇼"))').innerText();
  ok(/수업일지 기준/.test(i3) && /정산 제외/.test(i3) && /연락 없이 불참/.test(i3), '상세: 차감(수업일지 기준)·정산 제외·원문');
  if (SHOT) await pc.screenshot({ path: SHOT + '/4-불참-상세.png' });
  // 4. 변경: 시간 바꾸며 사유
  const e = await R({ act: 'add', clientId: m2, date: add(4), time: '10:00', len: 50 });
  await go(add(4)); await pc.evaluate(id => { SF = { kind: 'book', id }; renderAll(); }, e.ids[0]);
  ok(await pc.locator('#sfCode').count() === 1, '수정 화면에 변경 사유 칸');
  await pc.fill('#sfTime', '13:00'); await pc.selectOption('#sfCode', '강사 사정'); await pc.fill('#sfReason', '외부 교육');
  await pc.click('[data-act=schedSave]'); await pc.waitForTimeout(1500);
  ok(await pc.locator('.scard:has-text("13:00") .chip:has-text("변경")').count() === 1 && await pc.locator('.scard:has-text("13:00") .rsn:has-text("강사 사정")').count() === 1, '카드: 변경 배지 + 사유');
  await pc.click('[data-act=schedNew]'); await pc.waitForTimeout(100);
  ok(await pc.locator('#sfCode').count() === 0 && await pc.locator('[data-k=code]').count() === 0, '새 수업 등록은 그대로 간단');
  await pc.click('[data-act=schedCancel]');
  // 5. 일간 보기에도 사유
  await pc.evaluate(d => { schedMode = 'all'; schedSpan = 'day'; sGo(d); renderAll(); }, add(1));
  ok(await pc.locator('.sday .ev.cx .rsn').count() >= 1, '일간 시간표에도 취소 사유 요약');
  if (SHOT) await pc.screenshot({ path: SHOT + '/5-일간-취소표시.png' });
  // 6. 모바일 같은 데이터 · 사유 칸
  const m = await br.newPage({ viewport: { width: 420, height: 900 } }); m.on('pageerror', e => errs.push('m:' + e.message));
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(300);
  const same = await m.evaluate(() => slots.map(b => b._id).sort().join()) === await pc.evaluate(() => SX.bookings.filter(b => b.coach === ME.slot).map(b => b._id).sort().join());
  ok(same, '모바일·PC 같은 예약 (취소한 예약은 둘 다 시간표에서 빠짐)');
  ok(await m.evaluate(() => (TEAM.lastTm.sched.cancels || []).length) >= 2, '모바일도 같은 취소 기록(사유 포함) 받음');
  const sid = await m.evaluate(() => slots.find(b => !b.past && b.state !== '노쇼').id);
  await m.evaluate(id => TEAM.cancelPanel(id), sid); await m.waitForTimeout(200);
  ok(await m.locator('#sheet select[name=code] option').count() === 7 && await m.locator('#sheet [name=makeup]').count() === 1, '모바일 취소 화면 사유 코드·보강 필요');
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
