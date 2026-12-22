// [12-22] 모바일 선수 시합 — 시합 탭(선수만)·등록/수정/취소/결과, 목록 배지·필터·검색, 스케줄 마커·카드, 임박 안내, 강사 권한, 가로 잘림·하단 내비, 수업 건수·차감 불변
//  실행: PLATFORM=1 PROJ=demo-mcomp<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/m-comp.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const open = async (pw, w = 390, h = 844) => { const c = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: w, height: h }, deviceScaleFactor: SHOT ? 2 : 1, isMobile: true, hasTouch: true }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.alerts = []; p.on('dialog', d => { p.alerts.push(d.message()); d.accept(); });
    await p.goto(B + '/m/index.html'); await p.fill('#teamPw', pw); await p.click('#loginForm button'); await p.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await wait(300); return p; };
  const p = await open('adminPW1');
  const txt = (s, pg = p) => pg.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s);
  const over = (pg = p) => pg.evaluate(() => { const W = innerWidth, bad = []; const root = document.querySelector('#sheet[open]') || document.querySelector('#app'); if (document.documentElement.scrollWidth > W) bad.push('page ' + document.documentElement.scrollWidth); if (root.scrollWidth > root.clientWidth + 1) bad.push('root ' + root.scrollWidth); root.querySelectorAll('[class*=cp]').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1)) bad.push(e.className); }); return bad; });
  const shot = async n => { ok(!(await over()).length, n + ': 가로 잘림 없음 ' + (await over()).join()); if (SHOT) await p.addStyleTag({ content: '#toast{display:none!important}' }), await p.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const idle = async () => { await p.waitForFunction(() => !TEAM.busy && !TEAM.inflight && !TEAM.cpBusy); await wait(250); };
  await p.evaluate(async () => { const ops = []; [0, 1, 2].forEach(k => TEAM.raw.clients.filter(c => (c.owner || 'admin') === ['admin', 'step1', 'staff2'][k] && !c.heldAsLead && c.type !== '선수').slice(0, 2).forEach(c => ops.push({ op: 'patch', col: 'clients', id: c._id, data: { type: '선수', sport: '테니스' } }))); await TEAM.rpc({ op: 'batch', ops }); await TEAM.reload(); });
  const env = await p.evaluate(() => { const o = c => ids.filter(i => own(i) === TEAM.cI(c) && people[i].kind === '선수').slice(0, 3); return { a: o('admin'), s1: o('step1'), wl: ids.find(i => own(i) === TEAM.adminIdx && people[i].kind !== '선수'), cid: ids.reduce((m, i) => (m[i] = people[i]._id, m), {}), nm: names.slice() }; });
  const add = n => p.evaluate(n => add(D, n), n), [A, A2, A3] = env.a, td = await add(0);
  const lessons = () => p.evaluate(async () => { const r = await TEAM.rpc({ op: 'tall', full: true }), d = r.all.data; r.passes.forEach(x => { if (x.usage) delete x.usage.ids; }); const so = l => l.slice().sort((a, b) => a._id < b._id ? -1 : 1), k = x => Array.isArray(x) ? x.map(k) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, q) => (o[q] = k(x[q]), o), {}) : x; return JSON.stringify(k([so(d.training), so(d.notes), so(d.checkins), so(d.pains), so(r.passes), so((r.sched || {}).bookings || [])])); });
  const before = await lessons();
  const go = async (i, n = 5, pg = p) => { await pg.evaluate(([i, n]) => { if (sheet.open) sheet.close(); go(1); openMember(i); tab(n); }, [i, n]); await wait(200); };
  // 1. 탭
  await go(env.wl, 1); ok(!/시합/.test(await txt('.memberTabs')), '웰니스러버: 시합 탭 없음'); await p.evaluate(() => tab(5)); ok(/트레이닝/.test(await txt('.memberTabs .sel')), '웰니스러버는 시합 화면으로 못 들어감');
  await go(A); ok((await p.$$eval('.memberTabs button', b => b.map(x => x.innerText).join('/'))) === '트레이닝/컨디션/통증/과제/시합/운동검사', '선수: 과제 뒤에 시합 탭'); ok(/예정된 시합이 없어요/.test(await txt('main')) && !(await p.$('.cpHd')), '예정 없음: 배지 없음');
  // 2. 등록
  const reg = async o => { await p.click('button:has-text("+ 시합 추가")'); await p.waitForSelector('#cpF'); for (const k of Object.keys(o)) { if (k === 'level') await p.click(`#cpF label:has(input[value="${o[k]}"])`); else await p.fill(`#cpF [name=${k}]`, o[k]); } await p.click('#cpF button:not([type=button])'); await idle(); };
  await p.click('button:has-text("+ 시합 추가")'); ok((await p.inputValue('#cpF [name=event]')) === await p.evaluate(i => people[i].goal, A), '종목 기본값'); await p.click('#cpF button:not([type=button])'); ok(/대회명/.test(await txt('#cpErr')), '대회명 없이 저장 → 안내');
  await p.fill('#cpF [name=name]', 'x'); await p.fill('#cpF [name=end]', await add(-9)); await p.click('#cpF button:not([type=button])'); ok(/종료일이/.test(await txt('#cpErr')), '종료일 역순 → 안내'); await shot('m1-시합-등록'); await p.evaluate(() => sheet.close());
  const d3 = await add(3), d5 = await add(5);
  await reg({ name: '동계 테니스 대회', start: d3, end: d5, place: '올림픽공원 실내 테니스장', rival: '한강클럽', level: '주요 시합', prep: '전날은 가볍게\n탄수화물 보충' });
  await reg({ name: '연습 경기 1', start: d3 }); await reg({ name: '연습 경기 2', start: d3 });
  let t = await txt('.cpMain'); ok(/D-3/.test(t) && /주요 시합/.test(t) && /올림픽공원/.test(t) && /탄수화물/.test(t), '메인 카드 ' + t.slice(0, 90)); ok(/D-3 · 동계 테니스 대회/.test(await txt('.cpHd')), '이름 아래 배지'); ok((await p.$$('.cpR')).length === 2, '이후 예정 2건 (같은 날 여러 경기)');
  ok(await p.evaluate(() => { const L = TEAM.raw.checkins.filter(x => x.clientId === people[u]._id).sort((a, b) => b.date.localeCompare(a.date))[0], x = document.querySelector('.cpM').innerText; return L ? x.includes(L.sleep) && document.querySelector('.cpMh').innerText.includes(md(L.date).replace('/', '.')) : /미기록/.test(x); }), '컨디션 = 기존 기록·기록일'); await p.evaluate(() => document.querySelector('.memberTabs').scrollIntoView()); await shot('m2-시합-탭');
  // 하단 내비 가림
  ok(await p.evaluate(async () => { scrollTo(0, 1e6); await new Promise(r => setTimeout(r, 200)); const b = [...document.querySelectorAll('main .box')].pop().getBoundingClientRect(), n = document.querySelector('nav').getBoundingClientRect(); return b.bottom <= n.top + 1; }), '맨 아래 내용이 하단 내비에 안 가림');
  // 3. 수정·취소·되돌리기·이력
  await p.click('.cpR'); await p.click('#sheet button:has-text("수정")'); await p.fill('#cpF [name=start]', await add(4)); await p.click('#cpF button:not([type=button])'); await idle(); await p.click('#sheet summary'); ok(/시작일: .* → /.test(await txt('#sheet')), '수정 이력'); await shot('m3-시합-상세');
  await p.click('#sheet button:has-text("시합 취소")'); await p.fill('#cpF [name=why]', '우천'); await p.click('#cpF button:not([type=button])'); await idle(); ok(/취소/.test(await txt('#sheet .cpH')) && /우천/.test(await txt('.cpL')), '취소 + 사유');
  await p.click('#sheet button:has-text("예정으로 되돌리기")'); await idle(); ok(/예정/.test(await txt('#sheet .cpH')), '되돌리기'); await p.click('#sheet button:has-text("시합 취소")'); await p.click('#cpF button:not([type=button])'); await idle(); await p.evaluate(() => sheet.close());
  // 4. 지난 시합 → 결과
  await go(A2); await reg({ name: '지역 리그', start: await add(-3), end: await add(-2) }); ok(/결과 미기록/.test(await txt('.cpOld')) && !(await p.$('.cpHd')), '끝난 시합 = 결과 미기록, 배지 없음');
  await p.click('main button:has-text("경기 결과 기록")'); ok(await p.evaluate(() => { const L = TEAM.raw.checkins.filter(x => x.clientId === people[u]._id && x.date >= add(D, -2)).sort((a, b) => a.date.localeCompare(b.date))[0]; return $('#cpF [name=cond]').value === (L ? L.date : ''); }), '경기 후 컨디션 기존 기록 연결');
  await p.fill('#cpF [name=outcome]', '8강 · 4-6 6-7'); await p.fill('#cpF [name=memo]', '후반 체력 저하'); await p.fill('#cpF [name=plan]', '하체 지구력 보강'); await shot('m4-결과-기록'); await p.click('#cpF button:not([type=button])'); await idle(); t = await txt('#sheet'); ok(/완료/.test(t) && /8강/.test(t) && /하체 지구력/.test(t), '완료'); await p.evaluate(() => sheet.close());
  ok(/완료/.test(await txt('.cpOld')) && /8강/.test(await txt('.cpOld')), '지난 시합 목록에 결과'); await p.evaluate(() => document.querySelector('.memberTabs').scrollIntoView()); await shot('m5-지난-시합');
  // 충돌
  await p.click('.cpOld .cpLk'); await p.click('#sheet button:has-text("결과 수정")'); await p.evaluate(async () => { const x = TEAM.raw.comps.find(c => c.name === '지역 리그'); await TEAM.rpc({ op: 'tcomp', act: 'save', id: x._id, clientId: x.clientId, rev: x.rev, rec: { name: '지역 리그', start: x.start, end: x.end, level: x.level, place: '부산' } }); });
  await p.fill('#cpF [name=outcome]', '준우승'); await p.click('#cpF button:not([type=button])'); await idle(); ok(/먼저 바뀌었어요/.test(await txt('#cpErr')) && (await p.inputValue('#cpF [name=outcome]')) === '준우승', '다른 기기에서 먼저 수정 → 안내, 적던 내용 유지'); await p.click('#cpF button:not([type=button])'); await idle(); t = await txt('#sheet'); ok(/준우승/.test(t) && /부산/.test(t), '확인 뒤 다시 저장 (먼저 바뀐 내용도 유지)'); await p.evaluate(() => sheet.close());
  await go(A3); await reg({ name: '진행 대회', start: await add(-1), end: await add(1) }); ok(/시합 진행 중/.test(await txt('.cpMain')), '여러 날 진행 중');
  // 5. 목록·필터·홈
  await p.evaluate(() => go(0)); await wait(200); ok(/7일 내 시합 예정 ?1명/.test(await txt('main')), '홈 확인할 사항: 7일 내 1명'); await shot('m6-홈');
  await p.click('button:has-text("7일 내 시합 예정")'); await wait(200); ok((await p.$$('.roster .member')).length === 1 && /동계/.test(await txt('.roster')), '누르면 그 선수만'); await p.fill('#query', '올림픽'); ok((await p.$$('.roster .member')).length === 1, '장소 검색'); await p.fill('#query', '없는대회'); ok(!(await p.$('.roster .member')), '없는 대회 검색 0명');
  await p.selectOption('.cpSel', 'miss'); await wait(100); ok(!(await p.$('.roster .member')), '결과 미기록 0명'); await p.selectOption('.cpSel', 'all'); await wait(100); ok(await p.evaluate(() => [...document.querySelectorAll('.roster .kind')].every(x => x.textContent === '선수')), '전체 선수'); await shot('m7-선수-필터');
  await p.selectOption('.cpSel', ''); await wait(100); ok(await p.evaluate(() => [...document.querySelectorAll('.roster .member')].filter(x => x.querySelector('.cpB')).every(x => x.querySelector('.kind').textContent === '선수')), '일반 회원 배지 없음');
  // 6. 스케줄
  await p.evaluate(() => { go(4); pickDay(D); }); await wait(200); const cnt0 = await txt('.svDayH h2'); ok(!!(await p.$(`.svD[data-d="${td}"] .cpDot`)) && /진행 대회/.test(await txt('.cpDay')) && /시합 진행 중|진행 중/.test(await txt('.cpDay')), '오늘 마커·카드 (' + cnt0 + ')');
  await p.evaluate(d => pickDay(d), d3); await wait(200); ok((await p.$$('.cpCard')).length === 2, '그날 시합 2건 (취소 제외)'); ok(/0건/.test(await txt('.svDayH h2')) || await p.evaluate(() => !!bookings(chosen).length), '시합은 수업 건수에 안 들어감: ' + await txt('.svDayH h2'));
  ok(await p.evaluate(() => { const s = document.querySelector('.svD.sel'), a = s.getBoundingClientRect(), k = s.querySelector('.cpDot').getBoundingClientRect(), l = s.querySelector('small').getBoundingClientRect(); return k.bottom <= a.bottom && l.top >= a.top && getComputedStyle(s).backgroundColor === 'rgb(255, 227, 124)'; }), '노란 박스가 요일부터 마커까지'); await shot('m8-스케줄');
  await p.click('.cpCard'); ok(/동계/.test(await txt('#sheet')), '카드 → 상세'); await p.evaluate(() => sheet.close()); await p.evaluate(() => scheduleView(2)); await wait(200); ok((await p.$$('.cpCard')).length === 2, '전체 보기에도 카드'); await shot('m9-스케줄-전체');
  await p.evaluate(() => { scheduleView(0); pickDay(add(D, -40)); }); await wait(200); ok(!(await p.$('.cpDot')) && !(await p.$('.cpDay')), '시합 없는 주는 예전 화면 그대로');
  // 7. 임박 안내
  await p.evaluate(d => { pickDay(d); booking(); }, await add(1)); await p.selectOption('#nbF [name=member]', String(A)); await wait(300); ok(/시합 D-2 · 동계/.test(await txt('.cpG')), '예약: 예약 날짜 기준 D-2'); await shot('m10-예약-안내');
  await p.fill('#nbF [name=d]', d3); await wait(200); ok(!/동계/.test(await txt('#nbF [data-cpg]')), '시합 당일은 안내 없음'); await p.fill('#nbF [name=d]', await add(-3)); await wait(200); ok(/D-6 · 동계/.test(await txt('.cpG')), '날짜를 바꾸면 다시 계산'); await p.selectOption('#nbF [name=member]', String(env.wl)); await wait(200); ok(!(await p.$('.cpG')), '일반 회원은 안내 없음'); await p.evaluate(() => sheet.close());
  await go(A, 1); await p.evaluate(() => start('l')); await wait(200); ok(/시합 D-3 · 동계/.test(await txt('main .cpG')), '수업일지 안내'); await shot('m11-일지-안내'); await go(A, 4); await p.evaluate(() => start('a')); await wait(200); ok(/시합 D-3/.test(await txt('main .cpG')), '과제 안내'); await p.fill('main form [name=d]', await add(2)); await wait(150); ok(/시합 D-1/.test(await txt('main .cpG')), '과제 시작일 기준');
  ok(await lessons() === before, '수업일지·특이사항·컨디션·통증·수강권·예약 그대로');
  // [12-22] 날짜 수정: 여러 날·완료한 시합, 시작 전 결과 기록 버튼
  const cid = await p.evaluate(() => TEAM.raw.comps[0].clientId), get = n => p.evaluate(n => { const x = TEAM.raw.comps.find(c => c.name === n); return [x.start, x.end, x.status, (x.result || {}).outcome || ''].join(' '); }, n), view = n => p.evaluate(n => TEAM.cpView(TEAM.raw.comps.find(c => c.name === n)._id), n);
  const put1 = async (n, s) => { await view(n); await p.click('#sheet button:has-text("날짜·내용 수정")'); await p.fill('#cpF [name=start]', s); await p.click('#cpF button:not([type=button])'); await idle(); };
  await p.evaluate(async ([cid, a, b, y]) => { for (const [n, s, e] of [['옮길 대회', a, b], ['끝난 대회', y, '']]) await TEAM.rpc({ op: 'tcomp', act: 'save', id: 'cpmove0000' + n.length + (e ? 'a' : 'b'), clientId: cid, rec: { name: n, start: s, end: e, level: '일반 시합' } }); await TEAM.reload(); }, [cid, await add(5), await add(7), await add(-1)]);
  await view('옮길 대회'); ok(await p.isDisabled('#sheet button:has-text("결과 기록 · ")'), '시작 전: 결과 기록 가능한 날 표시'); await shot('m13-시작전-상세');
  await put1('옮길 대회', await add(9)); ok((await get('옮길 대회')).startsWith(await add(9) + ' ' + await add(11)), '여러 날 시합 뒤로 옮기기: 종료일도 같은 기간');
  await view('끝난 대회'); await p.click('#sheet button:has-text("결과 기록")'); await p.fill('#cpF [name=outcome]', '1승'); await p.click('#cpF button:not([type=button])'); await idle();
  await put1('끝난 대회', await add(9)); ok((await get('끝난 대회')) === (await add(9)) + ' ' + (await add(9)) + ' 예정 1승', '완료한 시합을 앞으로의 날짜로: 다시 예정, 결과 유지'); await p.evaluate(() => sheet.close());
  // 8. 강사
  const s = await open('step1PW1', 360, 740); ok(await s.evaluate(() => TEAM.raw.comps.length === 0), '다른 강사 담당 선수의 시합은 받지 않음'); ok(await s.evaluate(async c => { try { await TEAM.rpc({ op: 'tcomp', act: 'save', id: 'cphack000001', clientId: c, rec: { name: 'x', start: D, level: '일반 시합' } }); return false; } catch (e) { return e.message; } }, env.cid[A]) === 'FORBIDDEN', '강사가 남의 선수 등록 → 서버 거절');
  await go(env.s1[0], 5, s); await s.click('button:has-text("+ 시합 추가")'); await s.fill('#cpF [name=name]', '이름이 아주 긴 전국 생활체육 동계 테니스 대축전 선수권 대회'); await s.fill('#cpF [name=start]', td); await s.click('#cpF button:not([type=button])'); await wait(1200); ok(/오늘 시합/.test(await txt('.cpMain', s)), '강사: 담당 선수 등록, 당일 = 오늘 시합'); ok(!(await over(s)).length, '360px 긴 대회명 넘침 없음 ' + (await over(s)).join());
  await s.evaluate(() => { stack = []; go(1); }); await wait(200); ok(!(await over(s)).length, '360px 회원 목록 넘침 없음'); if (SHOT) await s.screenshot({ path: SHOT + '/m12-강사-목록-360.png' });
  ok(!errs.length && !p.alerts.length && !s.alerts.length, '화면 오류 없음 ' + JSON.stringify([errs, p.alerts, s.alerts]));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
