// [12-22] PC 선수 시합 — 시합 탭·등록/수정/취소/결과, 특이사항 버튼·원문 보존, 목록 배지·열·필터·검색·확인 목록, 주간/월간 스케줄, 임박 안내, 강사 권한, 수업 건수·차감 불변
//  실행: PLATFORM=1 PROJ=demo-comp<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-comp.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const canon = x => Array.isArray(x) ? (y => y.length && y[0] && y[0]._id ? y.sort((a, b) => a._id < b._id ? -1 : 1) : y)(x.map(canon)) : x && typeof x === 'object' ? Object.keys(x).sort().reduce((o, k) => (o[k] = canon(x[k]), o), {}) : x;   // 받은 순서·칸 순서는 무시
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const open = async (pw, size) => { const ctx = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: size || { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(B + '/pc/index.html'); await p.fill('#pw', pw); await p.click('[data-act=login]'); await p.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await wait(400); return p; };
  const pc = await open('adminPW1'), shot = async n => { if (SHOT) await pc.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const txt = s => pc.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
  await pc.evaluate(async () => { const ops = []; ['admin', 'step1', 'staff2'].forEach(o => D.clients.filter(c => ownerCode(c) === o && !c.heldAsLead && isWL(c)).slice(0, 3).forEach(c => ops.push({ op: 'patch', col: 'clients', id: c._id, data: { type: '선수', sport: '테니스' } }))); await batch(ops); });   // 시험용 선수 늘리기
  const env = await pc.evaluate(() => { const own = o => D.clients.filter(c => ownerCode(c) === o && !c.heldAsLead); const a = own('admin').filter(cpAth); return { td: COMP.today(), a: a.map(c => c._id), names: a.map(c => c.name), wl: own('admin').find(isWL)._id, s1: own('step1').filter(cpAth).map(c => c._id), s2: own('staff2').filter(cpAth).map(c => c._id) }; });
  const add = n => pc.evaluate(n => addDays(COMP.today(), n), n);
  const [A, A2, A3] = env.a;
  // 예전 특이사항(시합 체크)
  const old = await add(-5); await pc.evaluate(async ([id, d]) => { await put('notes', id + '_' + d, { clientId: id, date: d, cat: '시합·일정', match: true, matchTitle: '가을 오픈', text: '16강 접전 끝에 패배.\n서브 난조', updatedAt: 'x' }); }, [A, old]);
  const snap = () => pc.evaluate(async () => { const r = await rpc({ op: 'tall', full: true }), d = Object.assign({}, r.all.data); delete d.comps; const p = await rpc({ op: 'tpay', act: 'month', ym: COMP.today().slice(0, 7) }).catch(e => e.message); if (p) { delete p.t; delete p.sync; } r.passes.forEach(x => { if (x.usage) delete x.usage.ids; });   // ids 는 회원을 열었는지에 따라 붙는 값
    return JSON.stringify([d.training, d.notes, d.checkins, d.pains, r.passes, r.passPlan, r.lessonState, p]); });
  const before = await snap();
  const go = async (id, tab) => { await pc.evaluate(([i, t]) => { CP = null; openClient(i, t); }, [id, tab]); await wait(500); };
  const moved = async () => {   // [12-22] 등록한 시합 날짜 수정 (여러 날·완료), 결과 기록 버튼
    const g = n => pc.evaluate(n => { const m = D.comps.find(x => x.name === n); return [m.start, m.end, m.status, (m.result || {}).outcome || ''].join(' '); }, n), op = n => pc.evaluate(n => { const m = D.comps.find(x => x.name === n); openClient(m.clientId, 'comp'); cpOpen('view', m.clientId, m); }, n);
    const put1 = async (n, s) => { await op(n); await pc.click('[data-act=compEdit]'); await pc.fill('[data-cp=start]', s); await pc.click('[data-act=compSave]'); await pc.waitForSelector('.cpdl'); };
    const [a5, a7, a9, a11, a3, y1] = [await add(5), await add(7), await add(9), await add(11), await add(3), await add(-1)];
    await pc.evaluate(async ([cid, a, b, y]) => { for (const [n, s, e] of [['옮길 대회', a, b], ['끝난 대회', y, '']]) await rpc({ op: 'tcomp', act: 'save', id: COMP.newId() + n.length, clientId: cid, rec: { name: n, start: s, end: e, level: '일반 시합' } }); await teamFull(); renderAll(); }, [A2, a5, a7, y1]);
    await op('옮길 대회'); ok(/결과 기록 · \d\d\.\d\d부터/.test(await txt('.cpfoot')) && await pc.isDisabled('.cpfoot button:has-text("결과 기록")'), '시작 전: 결과 기록 가능한 날 표시');
    ok(/결과 기록 · /.test(await txt('.cpmain .cpend')), '메인 카드에도 결과 기록');
    await put1('옮길 대회', a9); ok((await g('옮길 대회')).startsWith(a9 + ' ' + a11), '여러 날 시합 뒤로 옮기기: 종료일도 같은 기간');
    await put1('옮길 대회', a3); ok((await g('옮길 대회')).startsWith(a3 + ' ' + a5), '앞으로 옮기기도 같은 기간');
    await op('끝난 대회'); await pc.click('.cpfoot [data-act=compResult]'); await pc.fill('[data-cp=outcome]', '1승'); await pc.click('[data-act=compDone]'); await pc.waitForSelector('.cpdl');
    await put1('끝난 대회', a9); ok((await g('끝난 대회')) === a9 + ' ' + a9 + ' 예정 1승', '완료한 시합을 앞으로의 날짜로: 다시 예정, 결과 유지'); await pc.evaluate(() => { CP = null; renderAll(); });
  };
  // 1. 탭
  await go(env.wl, 'train'); ok(!(await pc.$('.dtabs [data-t=comp]')), '웰니스러버: 시합 탭 없음');
  await go(A, 'comp'); ok(!(await pc.$('.cpnotes')), '기존 특이사항은 접혀 있음'); await pc.click('[data-act=compNotes]'); ok((await pc.$$eval('.dtabs button', b => b.map(x => x.innerText).join('/'))) === '트레이닝/컨디션/통증/과제/시합/기능평가/결과 리포트/수강권', '선수: 탭 순서');
  ok(/예정된 시합이 없어요/.test(await txt('.cptwo')) && /가을 오픈/.test(await txt('.cpnotes')) && !(await pc.$('.pills .cpb')), '예정 없음 → 배지 없음, 예전 특이사항 시합 기록은 따로 보임');
  // 2. 등록
  const reg = async (o, clickAdd) => { if (clickAdd !== false) await pc.click('[data-act=compAdd]'); await pc.waitForSelector('.cpsheet [data-cp=name]'); for (const k of Object.keys(o)) { if (k === 'level') await pc.click(`.cpseg [data-v="${o[k]}"]`); else await pc.fill(`[data-cp=${k}]`, o[k]); } await pc.click('[data-act=compSave]'); };
  await pc.click('[data-act=compAdd]'); await pc.waitForSelector('.cpsheet'); ok((await pc.inputValue('[data-cp=event]')) === '테니스', '종목 기본값 = 회원 종목');
  await pc.click('[data-act=compSave]'); ok(/대회명을 적어/.test(await txt('.cpsheet .msg')), '대회명 없이 저장 → 안내');
  await pc.mouse.click(5, 5); await wait(200);
  if (await pc.$('.cpsheet')) await pc.click('[data-act=compClose]');
  const d5 = await add(5), d6 = await add(6), d7 = await add(7);
  await reg({ name: '동계 테니스 대회', start: d5, end: d7, place: '올림픽공원', rival: '한강클럽', level: '주요 시합', prep: '전날은 가볍게\n탄수화물 보충' });
  await pc.waitForSelector('.cpmain'); let t = await txt('.cpmain');
  ok(/D-5/.test(t) && /동계 테니스 대회/.test(t) && /주요 시합/.test(t) && /올림픽공원/.test(t) && /전날은 가볍게/.test(t) && /예정/.test(t), '메인 카드: ' + t.slice(0, 90));
  ok(/D-5 · 동계 테니스 대회/.test(await txt('.pills .cpb')), '회원명 아래 D-day 배지');
  await reg({ name: '연습 경기 1', start: d5 }); await wait(700); await reg({ name: '연습 경기 2', start: d5 }); await wait(700);
  ok((await pc.$$('.cplist .cprow')).length === 2 && /주요 시합/.test(await txt('.cpmain')), '같은 날 여러 경기 등록, 이후 예정 목록 2건');
  ok(await pc.evaluate(() => { const m = document.querySelector('.cpm').innerText, s = stat(selId); return s.latest ? m.includes(String(s.latest.sleep)) && document.querySelector('.cpmh').innerText.includes(cpMd(s.latest.date)) : /미기록/.test(m); }), '컨디션 = 기존 기록·기록일 (' + (await txt('.cpm')) + ')');
  await shot('1-회원상세-시합');
  // 3. 수정·취소·이력
  await pc.click('.cplist .cprow'); await pc.click('[data-act=compEdit]'); await pc.fill('[data-cp=start]', d6); await pc.click('[data-act=compSave]'); await pc.waitForSelector('.cpdl'); await pc.click('.cplog summary');
  ok(/시작일: .* → /.test(await txt('.cplog')) && /대표|내 회원/.test(await txt('.cplog')), '수정 이력 전·후 (' + (await txt('.cplog')).slice(0, 120) + ')');
  await shot('2-시합-상세-이력');
  await pc.click('[data-act=compCancelAsk]'); await pc.fill('[data-cp=why]', '우천'); await pc.click('[data-act=compCancelYes]'); await wait(800);
  ok(/취소/.test(await txt('.cpsheet .cph')) && /우천/.test(await txt('.cpdl')), '취소 + 사유'); await pc.click('.cpsh [data-act=compClose]');
  // 4. 지난 시합 → 결과 미기록 → 완료, 기존 기록 연결
  const p3 = await add(-3), p2 = await add(-2), y = await add(-1);
  await pc.evaluate(async ([id, d]) => { await put('checkins', id + '_' + d, Object.assign({}, D.checkins.find(x => x._id === id + '_' + d) || {}, { clientId: id, date: d, sleep: 6, fatigue: 8, stress: 4 })); await put('pains', id + '_knee_r', painDoc(id, 'knee_r', [{ d, v: 4, s: [], m: '' }])); }, [A2, y]);
  const cond0 = await pc.evaluate(id => JSON.stringify([D.checkins.filter(x => x.clientId === id), D.pains.filter(x => x.clientId === id)]), A2);
  await go(A2, 'comp'); await reg({ name: '지역 리그', start: p3, end: p2 }); await wait(800);
  ok(/결과 미기록/.test(await txt('.cpold')) && !(await pc.$('.pills .cpb')), '끝난 시합 = 결과 미기록 (자동 완료 없음), D-day 제외');
  await pc.click('.cpold [data-act=compResult]'); await pc.waitForSelector('[data-cp=outcome]'); await pc.fill('[data-cp=outcome]', '8강 · 4-6 6-7'); await pc.fill('[data-cp=memo]', '후반 체력 저하'); await pc.fill('[data-cp=plan]', '하체 지구력 보강'); await pc.check('[data-cpp]');
  ok((await pc.inputValue('[data-cp=cond]')) === y, '경기 후 컨디션: 시합 뒤 첫 기록을 골라 둠'); await shot('3-결과-기록');
  await pc.click('[data-act=compDone]'); await pc.waitForSelector('.cpdl'); t = await txt('.cpsheet');
  ok(/완료/.test(t) && /8강/.test(t) && /근육 피로도 8/.test(t) && /무릎 4점/.test(t) && /하체 지구력/.test(t), '완료: 결과·복기·연결 기록 표시'); await shot('4-결과-상세');
  ok(same(JSON.parse(cond0), JSON.parse(await pc.evaluate(id => JSON.stringify([D.checkins.filter(x => x.clientId === id), D.pains.filter(x => x.clientId === id)]), A2))), '컨디션·통증 원본 그대로');
  await pc.click('[data-act=compResult]'); await pc.fill('[data-cp=outcome]', '8강 (정정)'); await pc.click('[data-act=compDone]'); await wait(800); ok(/8강 \(정정\)/.test(await txt('.cpdl + h5 + .cpdl')), '결과 수정');
  await pc.click('.cpsh [data-act=compClose]');
  // 여러 날 진행 중
  await go(A3, 'comp'); await reg({ name: '진행 대회', start: y, end: await add(1) }); await wait(800); ok(/시합 진행 중/.test(await txt('.cpmain')) && /시합 진행 중/.test(await txt('.pills .cpb')), '여러 날 진행 중');
  // 5. 특이사항
  await go(A, 'comp'); await pc.click('[data-act=compFromNote]'); await pc.waitForSelector('[data-cp=name]');
  ok((await pc.inputValue('[data-cp=name]')) === '가을 오픈' && (await pc.inputValue('[data-cp=start]')) === old && (await pc.inputValue('[data-cp=prep]')) === '', '특이사항에서 등록: 날짜·대회명만'); await pc.click('[data-act=compSave]'); await wait(800);
  ok(/등록한 시합 보기/.test(await txt('.cpnotes')) && /16강 접전/.test(await txt('.cpnotes')), '원문 그대로 + 등록한 시합 연결');
  await pc.evaluate(([id, d]) => { view = 'list'; selId = null; listDate = d; renderAll(); }, [A, old]); await pc.click(`[data-act=noteEdit][data-id="${A}"]`); await pc.waitForSelector('#nsText');
  ok(!(await pc.$('[data-d="ns.match"]')) && !!(await pc.$('.sheet [data-act=compAdd]')), "특이사항 모달: 체크박스 대신 '+ 시합 등록'"); await shot('5-특이사항-모달');
  await pc.fill('#nsText', '16강 접전 끝에 패배.\n서브 난조 (추가)'); await pc.click('.sheet [data-act=compAdd]'); await pc.waitForSelector('.cpsheet'); ok((await pc.inputValue('[data-cp=start]')) === old, '시합 등록 모달 연결 (날짜 이어받음)'); await shot('6-시합-등록'); await pc.click('.cpsh [data-act=compClose]');
  ok(/추가/.test(await pc.inputValue('#nsText')), '모달을 닫아도 적던 특이사항 유지'); await pc.click('[data-act=noteSave]'); await wait(700);
  ok(await pc.evaluate(k => { const n = D.notes.find(x => x._id === k); return n.match === true && n.matchTitle === '가을 오픈' && n.cat === '시합·일정' && /추가/.test(n.text); }, A + '_' + old), '예전 시합 표시·대회명은 저장해도 그대로');
  await pc.evaluate(async ([id, d]) => { await put('notes', id + '_' + d, { clientId: id, date: d, cat: '시합·일정', match: true, matchTitle: '가을 오픈', text: '16강 접전 끝에 패배.\n서브 난조', updatedAt: 'x' }); listDate = COMP.today(); }, [A, old]);
  // 6. 목록
  const mk = (cid, name, start, x) => pc.evaluate(async ([cid, rec]) => { await rpc({ op: 'tcomp', act: 'save', id: COMP.newId(), clientId: cid, rec }); takeSync() || await teamFull(); }, [cid, Object.assign({ name, start }, x)]);
  await mk(env.a[3], '봄 선수권', await add(12), { place: '부산 사직' }); await mk(env.s1[0], '스텝 대회', await add(3)); await mk(env.s2[0], '비공개 대회', await add(4), { prep: '비밀 메모' });
  await pc.evaluate(() => { slotTab = 'admin'; renderAll(); }); await wait(300);
  ok(/D-5 · 동계 테니스 대회/.test(await txt(`tr[data-id="${A}"] .cpb`)) && !(await pc.$(`tr[data-id="${A2}"] .cpb`)) && !(await pc.$(`tr[data-id="${env.wl}"] .cpb`)), '전체 목록: 이름 옆 배지, 예정 없는 선수·일반 회원은 없음');
  const row = await txt('.ckrow[data-v=match]'); ok(/7일 내 시합 예정 1명/.test(row), '확인 목록: ' + row); await shot('7-회원목록-배지');
  await pc.click('.ckrow[data-v=match]'); await wait(300);
  const ids = () => pc.$$eval('table.grid tbody tr.click', r => r.map(x => x.dataset.id));
  ok(same(await ids(), [A]) && (await pc.inputValue('#listType')) === '선수' && /D-5 동계/.test(await txt('.cpcol')), "누르면 그 선수만 + '다가오는 시합' 열");
  const pick = async v => { await pc.selectOption('#listAth', v); await wait(200); return ids(); };
  ok((await pick('')).length === env.a.length && !(await pc.$('tbody .cpb')), '전체 선수 (이름 옆 배지는 열로 대신)'); await shot('8-선수-필터');
  ok(same(await pick('14'), [A, env.a[3]]), '14일 내'); ok(same(await pick('major'), [A]), '주요 시합'); ok(same(await pick('miss'), [A]) && /결과 미기록/.test(await txt('.cpcol')), '결과 미기록');
  await pick(''); await pc.fill('#listQ', '사직'); await wait(200); ok(same(await ids(), [env.a[3]]), '장소 검색'); await pc.fill('#listQ', '동계 테니스'); await wait(200); ok(same(await ids(), [A]), '대회명 검색'); await pc.fill('#listQ', env.names[1]); await wait(200); ok(same(await ids(), [A2]), '이름 검색 그대로');
  await pc.fill('#listQ', ''); await pc.click('[data-act=slotTab][data-v=step1]'); await pick('7'); ok(same(await ids(), [env.s1[0]]), '담당 강사 필터와 함께'); await pc.click('[data-act=slotTab][data-v=admin]');
  await pc.selectOption('#listType', ''); ok(!(await pc.$('#listAth')) && !(await pc.$('.cpcol')), '전체로 돌아오면 열·필터 숨김');
  // 7. 스케줄
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sgrid'); const sum0 = await txt('.ssum');
  await pc.evaluate(d => { schedMode = 'mine'; schedMSpan = 'week'; sGo(d); renderAll(); }, d5); await wait(400);
  const bar = await pc.evaluate(() => { const b = [...document.querySelectorAll('.cpbar')].find(x => /동계/.test(x.innerText)), h = document.querySelector('.sg-h').getBoundingClientRect(), r = b && b.getBoundingClientRect(); return b && { t: b.innerText.replace(/\s+/g, ' '), w: r.width / h.width, below: r.top >= h.bottom - 1 }; });
  ok(bar && /동계 테니스 대회/.test(bar.t) && bar.below, '주간: 머리글 아래 시합 줄 ' + JSON.stringify(bar)); await shot('9-주간-스케줄');
  await pc.click('.cpbar'); await pc.waitForSelector('.cpdl'); ok(true, '시합 카드 → 상세'); await pc.click('.cpsh [data-act=compClose]');
  await pc.evaluate(() => { sGo(addDays(COMP.today(), 60)); renderAll(); }); await wait(500); ok(!(await pc.$('.cpband')) && !(await pc.$('.sg.hascp')), '시합 없는 주에는 줄 없음');
  await pc.evaluate(d => { sGo(COMP.today()); schedMSpan = 'month'; schedMon = d.slice(0, 7); renderAll(); }, d5); await wait(300);
  const mc = await txt(`.smc[data-d="${d5}"]`); ok(/시합 2건/.test(mc), '월간: 시합 건수 따로 (' + mc + ')'); await shot('10-월간-스케줄');
  await pc.evaluate(() => { schedMSpan = 'week'; sGo(COMP.today()); renderAll(); }); ok((await txt('.ssum')) === sum0, '수업 건수 그대로 (' + sum0 + ')');
  // 8. 임박 안내
  await pc.evaluate(d => schedAction('schedNew', { dataset: { d, t: '10:00' } }), await add(2)); await pc.waitForSelector('#sfMember'); await pc.selectOption('#sfMember', A); await wait(500);
  ok(/시합 D-3 · 동계 테니스 대회/.test(await txt('[data-cpg=sched]')), '예약: 수업 날짜 기준 D-3 (오늘 기준 D-5)'); await shot('11-예약-임박안내');
  await pc.fill('#sfDate', d5); await pc.dispatchEvent('#sfDate', 'change'); await wait(400); ok(!/동계/.test(await txt('[data-cpg=sched]')), '시합 당일·이후 날짜는 안내 없음');
  await pc.evaluate(() => { SF = null; }); await go(A, 'train'); ok(/D-5/.test(await txt('[data-cpg=tr]')), '수업일지 안내'); await go(A, 'task'); await pc.fill('[data-d="task.start"]', await add(4)); await wait(200); ok(/D-1/.test(await txt('[data-cpg=task]')), '과제: 시작일 기준 D-1'); await shot('12-과제-임박안내');
  await go(env.wl, 'train'); ok((await txt('[data-cpg=tr]')) === '', '일반 회원은 안내 없음');
  // 9. 다른 데이터 불변 (시험에서 넣은 컨디션·통증 빼고)
  await pc.evaluate(async ([id, d]) => { await del('pains', id + '_knee_r'); }, [A2, y]);
  const strip = (s, i) => JSON.parse(s)[i], after = await snap(), nt = s => strip(s, 1).map(n => [n._id, n.text, n.match, n.matchTitle]).sort();
  const dif = [0, 4, 5, 6, 7].filter(i => !same(strip(before, i), strip(after, i))); if (dif.length) for (const i of dif) { const a = JSON.stringify(canon(strip(before, i))), b = JSON.stringify(canon(strip(after, i))); let k = 0; while (a[k] === b[k]) k++; console.log(i, a.slice(k - 150, k + 80), '\n→', b.slice(k - 150, k + 80)); }
  ok(!dif.length, '수업일지·수강권·잔여·수업 확인·정산 그대로'); ok(same(nt(before), nt(after)), '특이사항 원문 그대로');
  // 10. 다른 기기 충돌
  await go(A3, 'comp'); await pc.click('.cpmain [data-act=compView]'); await pc.click('[data-act=compEdit]'); await pc.evaluate(async () => { const m = cpById(CP.id); await rpc({ op: 'tcomp', act: 'save', id: m._id, clientId: m.clientId, rev: m.rev, rec: Object.assign({}, m, { place: '대구' }) }); TSYNC = null; });
  await pc.fill('[data-cp=name]', '진행 대회 B'); await pc.click('[data-act=compSave]'); await wait(1200); ok(/먼저 바뀌었어요/.test(await txt('.cpsheet .msg')) && /대구/.test(await txt('.cpsheet .msg')), '충돌 안내 (덮어쓰지 않음)');
  // 11. 강사 권한
  const st = await open('step1PW1'); const seen = await st.evaluate(() => ({ names: D.comps.map(m => m.name), raw: JSON.stringify(D).includes('비밀 메모') })); ok(same(seen.names, ['스텝 대회']) && !seen.raw, '강사: 담당 선수 시합만 받음 ' + JSON.stringify(seen.names));
  const no = await st.evaluate(async cid => { try { await rpc({ op: 'tcomp', act: 'save', id: COMP.newId(), clientId: cid, rec: { name: 'x', start: COMP.today() } }); return 'ok'; } catch (e) { return e.message; } }, env.s2[0]); ok(/FORBIDDEN|NOT_FOUND/.test(no), '강사: 다른 담당 선수 등록 거부 ' + no);
  await st.click('#tabs [data-v=sched]'); await st.evaluate(async d => { schedMode = 'all'; schedSpan = 'week'; sGo(d); renderAll(); }, await add(3)); await wait(500); ok(!/비공개/.test(await st.innerText('#main')), "강사 '전체' 스케줄에도 다른 강사 선수 시합 없음");
  await moved();
  // 12. 좁은 화면
  const sm = await open('adminPW1', { width: 1040, height: 800 }); await sm.evaluate(i => openClient(i, 'comp'), A); await wait(500); ok(await sm.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '1040px 가로 넘침 없음'); if (SHOT) await sm.screenshot({ path: SHOT + '/13-좁은화면.png' });
  ok(!errs.length, '화면 오류 없음 ' + errs.slice(0, 3).join(' | '));
  console.log(`\n${pass} 통과 / ${fail} 실패`); await br.close();
})().catch(e => { console.error(e); process.exit(1); });
