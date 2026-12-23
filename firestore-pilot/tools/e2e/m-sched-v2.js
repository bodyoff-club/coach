// 모바일 스케줄 화면 개편 (12-21 진우님 시안): 상단·주간 달력·두 줄 수업 카드·다음 수업·빈 시간·설정 메뉴·전체 강사별 시간표·현재 시간선
//  실행: GAS=1 PROJ=demo-msv<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-sched-v2.js  (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch();
  const errs = [];
  const open = async (pw, at, w = 393, h = 852) => {
    const ctx = await br.newContext({ viewport: { width: w, height: h }, timezoneId: 'Asia/Seoul', hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
    const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
    await pg.clock.install({ time: new Date(today + 'T' + at + ':00+09:00') });
    await pg.goto(B + '/m/index.html'); await pg.fill('#teamPw', pw); await pg.click('#loginForm button');
    await pg.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await pg.waitForTimeout(300);
    await pg.evaluate(() => go(4)); await pg.waitForTimeout(200); return pg;
  };
  const shot = (pg, n) => process.env.SHOT ? pg.screenshot({ path: process.env.SHOT + '/' + n + '.png' }) : null;
  // 준비: 대표 담당 회원 예약 (정규·서비스·체험·개인일정·지난 수업 일지 완료·사전 취소) + 다른 강사 예약
  let a = await open('adminPW1', '13:30');
  const seed = await a.evaluate(async () => {
    const cl = TEAM.lastAll.data.clients.filter(c => !c.gone), mine = cl.filter(c => c.owner === 'admin'), o1 = cl.filter(c => c.owner === 'step1'), o2 = cl.filter(c => c.owner === 'staff2');
    const add = q => TEAM.rpc(Object.assign({ op: 'tsched', act: 'add', mode: 'single', len: 50, note: '' }, q));
    const T1 = new Date(Date.parse(D) + 864e5).toISOString().slice(0, 10);
    for (const [c, type, date, time] of [[mine[0], '정규', D, '07:00'], [mine[1], '정규', D, '09:00'], [mine[2], '정규', D, '13:00'], [mine[3], '서비스', D, '14:00'], [mine[4], '체험', D, '19:00'], [mine[0], '정규', T1, '10:00'], [o1[0], '정규', D, '09:30'], [o1[1], '서비스', D, '11:00'], [o2[0], '정규', D, '10:00']]) await add({ clientId: c._id, type, date, time });
    await add({ type: '개인일정', title: '사이클연맹 취임식', date: D, time: '17:00' });
    await TEAM.rpc({ op: 'tlesson', act: 'complete', clientId: mine[1]._id, id: '', draftId: '', reqId: 'r' + Date.now(), rec: { clientId: mine[1]._id, date: D, ex: '스쿼트', sets: '3x10', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } });
    const x = await add({ clientId: mine[5]._id, type: '정규', date: D, time: '20:30' });
    await TEAM.rpc({ op: 'tsched', act: 'cancel', id: x.ids[0], scope: 'one', reason: '출장', code: '업무·학업' });
    return { n1: mine[1].name };
  });
  await a.close(); a = await open('adminPW1', '13:30');
  // 1) 상단
  ok(await a.locator('.svTop h1:has-text("스케줄")').count() === 1 && await a.locator('.svTop .svToday').count() === 1 && await a.locator('.svTop .svAdd').count() === 1, '상단: 스케줄 제목 · 오늘 · ＋');
  ok(JSON.stringify(await a.locator('.svTabs button').allInnerTexts()) === JSON.stringify(['내 스케줄', '월별 현황', '전체', '정산관리']), '탭 4개 그대로');
  ok(await a.locator('.sv2 .tools').count() === 0 && await a.locator('.sv2 button:has-text("휴무 설정")').count() === 0, '휴무 설정·센터 회의·운영 시간 버튼 줄 없음 (설정 메뉴로)');
  await a.click('.svSet'); await a.waitForTimeout(150);
  ok(JSON.stringify(await a.locator('#sheet .svMenuI b').allInnerTexts()) === JSON.stringify(['휴무 설정', '센터 회의 추가', '공통 빈 시간 · 회의', '운영 시간']), '설정 메뉴(대표): 휴무·회의·공통 빈 시간·운영 시간');
  await a.click('#sheet .svMenuI:has-text("휴무 설정")'); await a.waitForTimeout(150);
  ok(await a.locator('#sheet button:has-text("기간 일괄 휴무")').count() === 1, '설정 → 휴무 설정 화면');
  await a.evaluate(() => sheet.close());
  // 2) 달력
  const cal = await a.evaluate(() => { const w = [...document.querySelectorAll('.svWk .svD')].map(b => Math.round(b.getBoundingClientRect().width)); return { w, sel: document.querySelectorAll('.svD.sel').length, ym: document.querySelector('.svYmL span').textContent, inp: document.querySelectorAll('.svCal input[type=date]').length, box: getComputedStyle(document.querySelector('.svCal')).borderTopWidth, dots: document.querySelectorAll('.svD i.on').length }; });
  ok(cal.w.length === 7 && new Set(cal.w).size === 1, '월~일 7칸 같은 너비 ' + cal.w[0] + 'px');
  ok(cal.sel === 1 && /^\d{4}년 \d{1,2}월$/.test(cal.ym) && cal.box === '0px', '선택 날짜만 강조 · 연월 가운데 ' + cal.ym + ' · 달력 테두리 없음');
  ok(cal.inp === 1 && await a.locator('.svYmL input').evaluate(e => getComputedStyle(e).opacity) === '0', '연월 누르면 달력 (숨은 날짜 칸 1개)');
  ok(cal.dots >= 2, '일정 있는 날 점 ' + cal.dots + '개');
  const D0 = await a.evaluate(() => D);
  const box = await a.locator('.svWk').boundingBox();
  await a.evaluate(() => { const el = document.querySelector('.svWk'); const t = (type, x) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: el, clientX: x, clientY: 100 })], changedTouches: [new Touch({ identifier: 1, target: el, clientX: x, clientY: 100 })] })); t('touchstart', 300); t('touchend', 120); });
  await a.waitForTimeout(150);
  ok(await a.evaluate(() => chosen) === new Date(Date.parse(D0) + 7 * 864e5).toISOString().slice(0, 10), '왼쪽으로 밀면 다음 주');
  await a.click('.svToday'); await a.waitForTimeout(100);
  ok(await a.evaluate(() => chosen === D), '오늘 버튼');
  // 3) 오늘 수업 목록
  const h = await a.locator('.svDayH h2').innerText();
  ok(h === '오늘 수업 5건', '제목: ' + h + ' (개인일정·취소 제외)');
  ok(await a.locator('.svDayH .svFind:has-text("빈 시간 찾기")').count() === 1, '빈 시간 찾기 = 제목 오른쪽');
  const cards = await a.evaluate(() => [...document.querySelectorAll('.svList > *')].map(x => x.className + '|' + x.innerText.replace(/\n/g, ' / ')));
  console.log(cards.join('\n'));
  ok(await a.locator('.svc.svNext').count() === 1 && /14:00/.test(await a.locator('.svc.svNext').innerText()) && await a.locator('.svc.svNext .svBadge:has-text("다음 수업")').count() === 1, '다음 수업 = 14:00 (13:30 기준) 연노랑 + 배지');
  ok(/일지 작성 완료/.test(await a.locator('.svc:has-text("09:00")').innerText()) && await a.locator('.svc:has-text("09:00") .svOk svg').count() === 1, '일지 작성 완료 = 체크');
  ok(/일지 미작성/.test(await a.locator('.svc:has-text("07:00")').innerText()) && await a.locator('.svc:has-text("07:00") .svMiss i').count() === 1, '지난 수업 미작성 = 주황 점');
  ok(await a.locator('.svc.past').count() === 2, '지난 수업 톤 다운 2건');
  ok(/잔여 \d+회/.test(await a.locator('.svc:has-text("13:00") .l2').innerText()), '예정 수업: 회원 유형 · 잔여 ' + await a.locator('.svc:has-text("13:00") .l2').innerText());
  ok(await a.locator('.svc.priv:has-text("사이클연맹 취임식") .sv-priv').count() === 1, '개인일정 회색 카드 + 그레이 칩');
  ok(await a.locator('.svc.cx:has-text("업무·학업")').count() === 1, '사전 취소 흐리게 + 사유');
  const chip = await a.evaluate(() => Object.fromEntries(['reg', 'svc', 'trial', 'priv'].map(k => { const e = document.querySelector('.svList .sv-' + k); return [k, e && getComputedStyle(e).color + '/' + getComputedStyle(e).backgroundColor]; })));
  ok(chip.reg === 'rgb(102, 102, 102)/rgb(255, 255, 255)' && chip.svc === 'rgb(72, 124, 107)/rgb(255, 255, 255)' && chip.trial === 'rgb(125, 100, 166)/rgb(255, 255, 255)' && chip.priv === 'rgb(119, 118, 112)/rgb(255, 255, 255)', '[12-22] 유형 칩 = 흰 칩 + 얇은 테두리 (정규 회색·서비스 그린·체험 퍼플·개인일정 뉴트럴 그레이) ' + JSON.stringify(chip));
  ok(await a.locator('.svList .session').count() === 0 && await a.locator('.svList button.mini:has-text("수정")').count() === 0, '카드 옆 별도 수정 버튼 없음');
  ok(await a.locator('.svList .svFree').count() === 0, '[2차] 예약 가능 시간은 목록에 기본 숨김');
  ok(await a.locator('.svc:has-text("13:00")').evaluate(e => getComputedStyle(e).borderLeftWidth) === '4px' && await a.locator('.svc:has-text("13:00")').evaluate(e => getComputedStyle(e).borderLeftColor) === await a.evaluate(() => { const x = document.createElement('i'); x.style.color = paint[me()] || '#000'; document.body.append(x); const c = getComputedStyle(x).color; x.remove(); return c; }), '[2차] 카드 왼쪽 강사 색 세로선');
  ok(await a.locator('.svc.cx .l1 strong').evaluate(e => getComputedStyle(e).textDecorationLine) === 'line-through', '[2차] 취소 일정 이름 취소선');
  const selBox = await a.evaluate(() => { const b = document.querySelector('.svD.sel'); return { bg: getComputedStyle(b).backgroundColor, kids: [...b.children].map(x => x.tagName).join() }; });
  ok(selBox.bg === 'rgb(255, 227, 124)' && selBox.kids === 'SMALL,B,I', '[2차] 선택 날짜 = 요일·날짜·점 한 노란 박스');
  // 카드 → 상세 → 일지·수정·취소
  await a.click('.svc:has-text("07:00")'); await a.waitForTimeout(150);
  ok(await a.locator('#sheet button:has-text("수업일지 작성")').count() === 1 && await a.locator('#sheet button:has-text("일정 수정")').count() === 1 && await a.locator('#sheet button:has-text("취소 · 삭제")').count() === 1, '카드 누르면 상세: 일지 작성 · 일정 수정 · 취소');
  await a.click('#sheet button:has-text("수업일지 작성")'); await a.waitForTimeout(300);
  ok(await a.evaluate(() => page === 'write' || (typeof stack !== 'undefined' && stack.length > 0) || !!document.querySelector('form [name=sets], textarea')), '수업일지 화면 열림');
  await a.evaluate(() => { go(4); }); await a.waitForTimeout(150);
  // 빈 시간 찾기 → 시간 고르면 일정 추가 (날짜·시간 자동, 예약 요약도 그 시간)
  await a.click('.svDayH .svFind'); await a.waitForTimeout(200);
  const f0 = await a.locator('#sheet .entry').first().locator('button').last().innerText(), t0 = f0.match(/(\d\d:\d\d)–/)[1];
  await a.locator('#sheet .entry').first().locator('button').last().click(); await a.waitForTimeout(500);
  ok(await a.locator('#nbF').count() === 1 && await a.inputValue('#nbF input[name=time]') === t0 && await a.inputValue('#nbF input[name=d]') === D0, '빈 시간 누르면 일정 추가 · ' + t0);
  const freeM = await a.evaluate(() => [...document.querySelectorAll('#nbF select[name=member] option')].map(o => o.value).find(v => v !== '' && !slots.some(b => b.d === D && b.i === Number(v)))); await a.selectOption('#nbF select[name=member]', freeM); await a.waitForTimeout(900);
  await a.waitForFunction(() => TEAM.nb && !TEAM.nb.loading && TEAM.nb.prev, null, { timeout: 8000 }).catch(() => {});
  const sm = await a.locator('#nbSum').innerText();
  ok(new RegExp('오후 ' + (Number(t0.slice(0, 2)) % 12 || 12) + ':' + t0.slice(3)).test(sm) && /생성 예정\s*1회/.test(sm), '예약 요약도 그 날짜·시간 (' + sm.replace(/\n/g, ' ') + ')');
  await a.evaluate(() => sheet.close());
  await shot(a, '1-내스케줄');
  // 다른 날짜 → 제목, 다음 수업 강조 없음
  await a.evaluate(d => pickDay(d), new Date(Date.parse(D0) + 864e5).toISOString().slice(0, 10)); await a.waitForTimeout(100);
  ok(/^\d{1,2}월 \d{1,2}일 \(.\) 수업 1건$/.test(await a.locator('.svDayH h2').innerText()) && await a.locator('.svc.svNext').count() === 0, '다른 날짜 제목 ' + await a.locator('.svDayH h2').innerText() + ' · 다음 수업 강조 없음');
  // 마지막 카드가 아래 메뉴에 가리지 않음
  await a.click('.svToday'); await a.evaluate(() => scrollTo(0, 1e5)); await a.waitForTimeout(100);
  const gap = await a.evaluate(() => { const l = [...document.querySelectorAll('.svList > *')].pop().getBoundingClientRect(), n = document.querySelector('nav').getBoundingClientRect(); return n.top - l.bottom; });
  ok(gap >= 8, '끝까지 내리면 마지막 일정이 메뉴 위 (' + Math.round(gap) + 'px)');
  // 4) 전체: 강사별 일간 시간표
  await a.evaluate(() => { scrollTo(0, 0); scheduleView(2); }); await a.waitForTimeout(200);
  const bd = await a.evaluate(() => { const ln = [...document.querySelectorAll('.svbLane')], ax = document.querySelector('.svbAxis'), sc = document.querySelector('.svbScroll'); return { lanes: ln.length, names: [...document.querySelectorAll('.svbName')].map(x => x.textContent), ev: document.querySelectorAll('.svbEv').length, cx: document.querySelectorAll('.svbEv.cx').length, sticky: getComputedStyle(ax).position, over: sc.scrollWidth > sc.clientWidth }; });
  ok(await a.locator('.svbFree').count() === 0, '[2차] 공통 빈 시간은 기본 접힘');
  await a.click('.svDayH .svFind:has-text("공통 빈 시간")'); await a.waitForTimeout(150);
  ok(await a.locator('.svbFree button, .svbNoFree').count() >= 1, '[2차] 공통 빈 시간 펼치기');
  await a.click('.svDayH .svFind'); await a.waitForTimeout(150);
  const hd = await a.evaluate(() => { const sc = document.querySelector('.svbScroll'), h = document.querySelector('.svbHead'); sc.scrollTop = 300; return new Promise(r => requestAnimationFrame(() => r({ d: h.getBoundingClientRect().top - sc.getBoundingClientRect().top, ev: getComputedStyle([...document.querySelectorAll('.svbEv:not(.cx):not(.sv-priv)')][0]).backgroundColor }))); });
  ok(Math.abs(hd.d) < 2, '[2차] 시간표를 내려도 강사명 머리글 고정');
  ok(hd.ev !== 'rgb(255, 255, 255)', '[2차] 카드 배경 = 강사 색 ' + hd.ev);
  ok(bd.lanes >= 3 && bd.ev >= 9, '강사별 열 ' + bd.lanes + '개 (' + bd.names.join(',') + ') · 일정 ' + bd.ev + '건');
  ok(bd.sticky === 'sticky' && bd.over, '시간축 고정 · 좌우 스크롤');
  const ax0 = await a.evaluate(() => { const sc = document.querySelector('.svbScroll'); sc.scrollLeft = 200; return new Promise(r => requestAnimationFrame(() => r(document.querySelector('.svbAxis').getBoundingClientRect().left - sc.getBoundingClientRect().left))); });
  ok(Math.abs(ax0) < 2, '옆으로 밀어도 시간축 그대로 (' + ax0 + ')');
  const prop = await a.evaluate(() => { const e = [...document.querySelectorAll('.svbEv')].find(x => /09:00/.test(x.textContent)), f = [...document.querySelectorAll('.svbEv')].find(x => /14:00/.test(x.textContent)); return [e.getBoundingClientRect().height, f.getBoundingClientRect().top - e.getBoundingClientRect().top]; });
  ok(Math.abs(prop[0] - 50 * 1.15 + 2) < 2 && Math.abs(prop[1] - 300 * 1.15) < 2, '수업 시간 비례 (50분 ' + Math.round(prop[0]) + 'px · 5시간 ' + Math.round(prop[1]) + 'px)');
  const nw = await a.evaluate(() => { const n = document.querySelector('.svbNow'), t = document.querySelector('.svbNowT'), b = document.querySelector('.svbBody'); return { vis: !n.hidden && !t.hidden, txt: t.textContent, top: parseFloat(n.style.top), exp: (13 * 60 + 30 - Number(b.dataset.s)) * 1.15, color: getComputedStyle(n).borderTopColor }; });
  ok(nw.vis && nw.txt === '13:30' && Math.abs(nw.top - nw.exp) < 1 && nw.color === 'rgb(229, 72, 77)', '빨간 현재 시간선 + 13:30 (오늘)');
  await a.clock.runFor(60000); await a.waitForTimeout(50);
  ok(await a.locator('.svbNowT').innerText() === '13:31', '1분 뒤 자동 갱신 (다시 그리기 없음)');
  ok(bd.cx === 1, '전체: 사전 취소 흐리게');
  await shot(a, '2-전체');
  await a.evaluate(d => pickDay(d), new Date(Date.parse(D0) + 864e5).toISOString().slice(0, 10)); await a.waitForTimeout(100);
  ok(await a.evaluate(() => document.querySelector('.svbNow').hidden), '다른 날짜엔 현재 시간선 없음');
  await a.evaluate(() => scheduleView(0)); await a.waitForTimeout(100);
  ok(await a.locator('.svbNow').count() === 0, '내 스케줄엔 현재 시간선 없음');
  // 5) 월별 현황·정산관리 그대로
  await a.evaluate(() => { TEAM.payOk = true; scheduleView(1); }); await a.waitForTimeout(300);
  ok(await a.locator('.svTabs .current:has-text("월별 현황")').count() === 1 && await a.locator('.svCal').count() === 0, '월별 현황 탭 (주간 달력 없음)');
  const ord = await a.evaluate(() => { const q = s => { const e = [...document.querySelectorAll('.svMon *')].find(x => x.matches(s)); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : -1; }; return [q('.monthbar'), q('.svHero'), q('.monthgrid'), q('.svExp'), q('.ledger'), q('.svPayH'), q('.monthactions')]; });
  ok(ord.every((v, k) => v >= 0 && (!k || v > ord[k - 1])), '[2차] 월별 현황 순서: 월 → 요약 → 달력 → 이미지 저장·공유 → 회원별 → 급여 상세 → 정산 확인 ' + ord.join(','));
  ok(await a.locator('.svMon .payTable .payline').count() >= 8 && await a.locator('.svMon button:has-text("정산액 확정"), .svMon .adjTop').count() === 0, '[2차] 월별 현황 급여 상세(8항목), 조정·확정은 정산관리에만');
  ok(await a.locator('.svMon details.svVer, .svMon .svLoad').count() <= 1 && await a.locator('.svMon b:has-text("검증 기간")').count() === 0, '[2차] 검증 기간 안내는 접는 배지');
  await a.evaluate(() => { TEAM.payOk = true; scheduleView(3); }); await a.waitForTimeout(800);
  ok(await a.locator('.svPay .payrollOverview').count() === 1 && await a.locator('.svPay h1').count() === 0, '[2차] 정산관리: 강사별 급여(조정·확정·지급 입구)');
  // 6) 강사 화면: 설정은 휴무만
  const s = await open('step1PW1', '10:15');
  await s.click('.svSet'); await s.waitForTimeout(150);
  ok(JSON.stringify(await s.locator('#sheet .svMenuI b').allInnerTexts()) === JSON.stringify(['휴무 설정']), '강사 설정 메뉴 = 휴무 설정만');
  await s.evaluate(() => sheet.close());
  ok(/^오늘 수업 \d+건$/.test(await s.locator('.svDayH h2').innerText()), '강사 내 스케줄 ' + await s.locator('.svDayH h2').innerText());
  // 7) 아이폰 크기: 가로 넘침 없음 · 상단 높이
  for (const [w, hh] of [[375, 667], [393, 852], [430, 932]]) {
    const p = await open('adminPW1', '13:30', w, hh);
    const m = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, first: Math.round(document.querySelector('.svList > *').getBoundingClientRect().top), clip: [...document.querySelectorAll('.svc .l1 strong, .svDayH h2, .svFind, .svYmL')].filter(e => e.scrollWidth > e.clientWidth + 1 && !e.matches('.svc .l1 strong')).length }));
    ok(m.over <= 0 && m.clip === 0, w + 'x' + hh + ': 가로 넘침 없음 · 첫 수업 카드 위치 ' + m.first + 'px');
    await shot(p, '3-' + w);
    await p.close();
  }
  ok(!errs.length, '페이지 오류 없음 ' + errs.slice(0, 3).join(' / '));
  await br.close();
})().catch(e => { console.log('FAIL', e); process.exitCode = 1; process.exit(1); });
