// [12-23 진우님] 같은 회원 하루 두 번 일정 + 두 번째 수업도 따로 수업일지·차감·정산 / 수강권 없는(잔여 0·만료) 회원도 예약 → 나중에 수강권 등록하면 차감
//  실행: PAY_FROM=2026-11 GAS=1 PROJ=demo-<새 이름> 로 tools/e2e 서버 → SHOT=폴더 node tools/e2e/sched-twice-day.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m, x) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m + (c || x === undefined ? '' : ' · ' + JSON.stringify(x).slice(0, 300))); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async o => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(o) })).text());
const A = 'adminPW1', coach = o => api(Object.assign({ as: 'coach', pass: A }, o));
const kst = k => new Date(Date.now() + 9 * 3600e3 - k * 864e5).toISOString().slice(0, 10), today = kst(0);
const rec = (date, kind) => ({ date, ex: '시험 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: kind || '정규 PT', use: '차감', salary: '인정', reason: '' });
(async () => {
  for (let i = 0; i < 60; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  let all = await coach({ op: 'tall', full: true }); const D = all.all.data;
  const P = () => (all.passes || []);
  const C = D.clients.find(c => !c.heldAsLead && P().some(p => p.clientId === c._id && !p.stop && p.usage && p.usage.state === '이용 중' && p.usage.leftRegular >= 5));
  const BK = (await coach({ op: 'tsched', act: 'range', from: kst(60), to: kst(-30) })).bookings || [];
  const used = new Set(D.training.filter(t => t.clientId === C._id).map(t => t.date)), bookedD = new Set(BK.filter(b => b.clientId === C._id).map(b => b.date));
  let day = ''; for (let k = 2; k < 40 && !day; k++) { const d = kst(k); if (!used.has(d) && !bookedD.has(d) && d.slice(0, 7) === today.slice(0, 7)) day = d; }
  if (!day) for (let k = 2; k < 40 && !day; k++) { const d = kst(k); if (!used.has(d) && !bookedD.has(d)) day = d; }
  const left0 = (cid) => P().filter(p => p.clientId === (cid || C._id)).reduce((a, p) => a + Number((p.usage || {}).regular || 0), 0);
  const u0 = left0();
  const pay = async () => { const p = await coach({ op: 'tpay', act: 'month', ym: day.slice(0, 7) }); const ids = []; (p.coaches || []).forEach(c => (c.lines || c.logs || []).forEach(l => ids.push(l.id))); return { p, ids }; };
  const P0 = await pay();
  // 1) 같은 날 두 번 예약 (10시 · 15시), 겹치는 시간은 막기
  const add = (time, extra) => coach(Object.assign({ op: 'tsched', act: 'add', type: '정규', clientId: C._id, date: day, time, len: 50, mode: 'single' }, extra || {}));
  const b1 = await add('10:00'), b2 = await add('15:00'), b3 = await add('15:30');
  ok(b1.ok && b1.ids && b1.ids.length === 1, '첫 예약 등록 ' + day + ' 10:00', b1);
  ok(b2.ok && b2.ids && b2.ids.length === 1, '같은 날 두 번째 예약 15:00 등록 (예전엔 "이 회원의 예약이 이미 있어요")', b2);
  ok(!b3.ok && b3.error === 'CONFLICT' && /같은 시간/.test((b3.conflicts || []).join()), '시간이 겹치는 같은 회원 예약은 막음', b3);
  // 2) 두 수업일지 따로 (스케줄 카드 = 예약 ID 같이)
  const L1 = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw1', bk: b1.ids[0], rec: rec(day) });
  const L2 = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw2', bk: b2.ids[0], rec: rec(day) });
  ok(L1.ok && L1.id === C._id + '_' + day, '첫 수업일지 = 예전과 같은 ID', L1);
  ok(L2.ok && L2.id === C._id + '_' + day + '_2' && L2.id !== L1.id, '두 번째 수업일지 따로 저장 (' + L2.id + ')', L2);
  const L2b = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw2', bk: b2.ids[0], rec: rec(day) });
  ok(L2b.ok && L2b.id === L2.id, '같은 요청 다시 보내도 한 번만', L2b);
  const L3 = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw3', rec: rec(day) });
  ok(!L3.ok && L3.error === 'DUP_DATE', '예약보다 많은 세 번째 일지는 막음', L3);
  all = await coach({ op: 'tall', full: true });
  const T = all.all.data.training.filter(t => t.clientId === C._id && t.date === day);
  ok(T.length === 2 && T.every(t => t.passId), '두 수업 모두 수강권 차감 (' + T.map(t => t._id + ':' + (t.passId || '-')).join(', ') + ')');
  ok(left0() === u0 + 2, '수강권 사용 ' + u0 + ' → ' + left0() + ' (2회)');
  ok(T.find(t => t._id === L1.id).bk === b1.ids[0] && T.find(t => t._id === L2.id).bk === b2.ids[0], '일지마다 짝 예약 저장(bk)');
  const P1 = await pay();
  ok(P1.ids.includes(L1.id) && P1.ids.includes(L2.id), '급여 정산에 두 수업 각각 (' + P1.ids.filter(x => x.startsWith(C._id + '_' + day)).length + '건)', P1.ids.slice(0, 5));
  // 3) 첫 일지 수정은 그대로 됨 (같은 날 다른 일지가 있어도)
  const E1 = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: L1.id, draftId: '', reqId: 'tw1e', rec: Object.assign(rec(day), { ex: '고친 수업' }) });
  ok(E1.ok && E1.id === L1.id, '첫 일지 수정 OK', E1);
  // 4) 예약 1건인 날은 예전 그대로 (기록 있으면 DUP_DATE)
  let d1 = ''; for (let k = 2; k < 60 && !d1; k++) { const d = kst(k); if (d !== day && !used.has(d) && !bookedD.has(d)) d1 = d; }
  const s1 = await add('11:00', { date: d1 }); await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw4', rec: rec(d1) });
  const s2 = await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw5', rec: rec(d1) });
  ok(s1.ok && !s2.ok && s2.error === 'DUP_DATE', '예약 1건인 날 두 번째 일지는 예전처럼 막음', s2);
  // 5) 노쇼도 두 번째 예약에 따로
  let d2 = ''; for (let k = 2; k < 60 && !d2; k++) { const d = kst(k); if (![day, d1].includes(d) && !used.has(d) && !bookedD.has(d)) d2 = d; }
  const n1 = await add('09:00', { date: d2 }), n2 = await add('18:00', { date: d2 });
  await coach({ op: 'tlesson', act: 'complete', clientId: C._id, id: '', draftId: '', reqId: 'tw6', bk: n1.ids[0], rec: rec(d2) });
  const ns = await coach({ op: 'tsched', act: 'cancel', how: 'noshow', id: n2.ids[0], use: '차감', salary: '제외', code: '회원 사정', why: '시험 노쇼' });
  ok(ns.ok && ns.lessonId && ns.lessonId !== C._id + '_' + d2, '두 번째 예약 당일 취소·노쇼 → 따로 일지 (' + ns.lessonId + ')', ns);
  // 6) PC·모바일 화면: 두 예약 모두 일지 완료 표시
  const br = await chromium.launch(), errs = [];
  const pc = await (await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage(); pc.on('pageerror', e => errs.push('pc ' + e.message)); pc.on('dialog', d => d.accept());
  await pc.goto(B + '/pc/index.html'); await pc.fill('#pw', A); await pc.click('[data-act=login]'); await pc.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(500);
  const pcL = await pc.evaluate(ids => ids.map(id => { const b = sAll().find(x => x._id === id); return b ? sLogged(b) : null; }), [b1.ids[0], b2.ids[0]]);
  ok(pcL[0] === true && pcL[1] === true, 'PC 두 예약 모두 ✓ 일지 작성', pcL);
  const pcLog = await pc.evaluate(ids => ids.map(id => (sLogOf(sAll().find(x => x._id === id)) || {})._id), [b1.ids[0], b2.ids[0]]);
  ok(pcLog[0] === L1.id && pcLog[1] === L2.id, 'PC 예약마다 자기 일지', pcLog);
  // PC 에서 같은 날 세 번째 예약 → 카드에서 일지 쓰기
  const b4 = await add('19:00'); await pc.evaluate(async () => { await teamFull(); renderAll(); }); await wait(500);
  await pc.evaluate(id => { const b = document.createElement('button'); b.dataset.act = 'schedLesson'; b.dataset.id = sAll().find(x => x._id === id).clientId; b.dataset.bk = id; document.body.appendChild(b); b.click(); }, b4.ids[0]); await wait(500);
  const dr = await pc.evaluate(() => drafts.tr && { date: drafts.tr.date, bk: drafts.tr.bk, id: drafts.tr._id || '' });
  ok(dr && dr.date === day && dr.bk === b4.ids[0] && !dr.id, 'PC 세 번째 예약 카드 → 그 날짜 새 일지 양식', dr);
  ok(!(await pc.locator('text=이 날짜(').count()), 'PC 같은 날 기록 있음 경고가 안 뜸');
  await pc.fill('[data-d="tr.ex"]', 'PC 세 번째 수업'); await pc.dispatchEvent('[data-d="tr.ex"]', 'input');
  await pc.click('[data-act=trDone]'); await wait(1500);
  all = await coach({ op: 'tall', full: true });
  const T3 = all.all.data.training.filter(t => t.clientId === C._id && t.date === day);
  ok(T3.length === 3 && T3.some(t => t.bk === b4.ids[0] && t.ex === 'PC 세 번째 수업'), 'PC 에서 세 번째 수업일지 저장 (예약 연결)', T3.map(t => t._id + ':' + t.bk));
  if (SHOT) { await pc.evaluate(d => { schedMode = 'mine'; }, day).catch(() => {}); await pc.screenshot({ path: SHOT + '/1-PC.png' }); }
  // 모바일
  const m = await (await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true })).newPage(); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', A); await m.click('#loginForm button'); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  const mL = await m.evaluate(ids => ids.map(id => { const b = slots.find(x => x._id === id); return b ? logged(b) : null; }), [b1.ids[0], b2.ids[0], b4.ids[0]]);
  ok(mL.every(x => x === true), '모바일 세 예약 모두 일지 완료', mL);
  const mIdx = await m.evaluate(ids => ids.map(id => { const b = slots.find(x => x._id === id), l = data[b.i].l; const j = TEAM.slotLog(b, l); return j >= 0 ? l[j]._id : ''; }), [b1.ids[0], b2.ids[0]]);
  ok(mIdx[0] === L1.id && mIdx[1] === L2.id, '모바일 카드에서 여는 일지 = 그 예약의 일지', mIdx);
  const b5 = await add('20:00'); await m.evaluate(() => TEAM.reload ? TEAM.reload() : null).catch(() => {}); await m.reload(); await m.fill('#teamPw', A).catch(() => {}); await m.click('#loginForm button').catch(() => {}); await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300);
  const room = await m.evaluate(([id, d1]) => { const b = slots.find(x => x._id === id); return [TEAM.lessonRoom(b.i, b.d, -1, '정규 PT'), TEAM.lessonRoom(b.i, b.d, -1, '일반 운동기록'), TEAM.lessonRoom(b.i, d1, -1, '정규 PT'), (() => { const l = data[b.i].l, j = TEAM.slotLog(b, l); return j; })()]; }, [b5.ids[0], d1]);
  ok(room[0] === true && room[1] === false && room[2] === false && room[3] === -1, '모바일: 네 번째 예약 → 새 일지 가능·일반 운동기록은 하루 1건·예약 1건인 날은 예전처럼 막힘·카드는 새 일지', room);
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  // 7) 수강권 없는 회원: 반복 등록 '직접 입력' → 등록 → 일지(차감 대기) → 수강권 등록 → 차감
  const N = all.all.data.clients.find(c => !c.heldAsLead && !P().some(p => p.clientId === c._id));
  await pc.click('#tabs [data-v=sched]'); await wait(300); await pc.click('[data-act=schedNew]'); await pc.waitForSelector('#sfSum');
  await pc.locator('#sfQ').pressSequentially(N.name, { delay: 20 }); await wait(900);
  await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]'); await wait(800);
  const rp = await pc.evaluate(() => ({ cm: sCntMode(), dis: !!(document.querySelector('[data-k=cntMode][data-v=all]') || {}).disabled, num: !!document.getElementById('sfNum') }));
  ok(rp.cm === 'num' && rp.dis && rp.num, 'PC 수강권 없는 회원 반복 = 직접 입력 (잔여 전체는 꺼짐)', rp);
  await pc.fill('#sfNum', '3'); await pc.dispatchEvent('#sfNum', 'change'); await wait(1200);
  const sum = await pc.locator('#sfSum').innerText();
  ok(/생성 예정\s*3회/.test(sum) && /일정은 등록돼요/.test(sum) && !(await pc.locator('#sfSum .go[disabled]').count()), 'PC 요약 3회 · 안내만(빨간 막힘 없음) · 등록 버튼 켜짐', sum.replace(/\n+/g, ' | ').slice(0, 300));
  if (SHOT) await pc.screenshot({ path: SHOT + '/2-PC-수강권없음-반복.png' });
  const dN = kst(1), nb = await coach({ op: 'tsched', act: 'add', type: '정규', clientId: N._id, date: dN, time: '13:00', len: 50, mode: 'single' });
  ok(nb.ok && /수강권/.test(nb.warn || ''), '수강권 없는 회원 1회 예약 등록 (안내: ' + nb.warn + ')', nb);
  const LN = await coach({ op: 'tlesson', act: 'complete', clientId: N._id, id: '', draftId: '', reqId: 'twN', bk: nb.ids[0], rec: rec(dN) });
  ok(LN.ok && LN.debit && !LN.debit.passId, '수업일지 → 차감 대기 (수강권 없음)', LN.debit);
  const PN = await coach({ op: 'tpass', act: 'add', clientId: N._id, reqId: 'twP', data: { type: 'new', regular: 10, service: 0, cost: 700000, paid: today, start: dN, end: kst(-180), payments: [{ method: '카드', amount: 700000 }] } });
  all = await coach({ op: 'tall', full: true });
  const tN = all.all.data.training.find(t => t._id === LN.id);
  ok(PN.ok && tN && tN.passId, '수업일이 이용 기간에 들어가는 수강권 등록 → 그 수업 차감 (' + (tN && tN.passId) + ')', PN);
  ok(left0(N._id) === 1, '새 수강권 사용 1회 (' + left0(N._id) + ')');
  console.log(`\n${pass} OK, ${fail} FAIL`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
