// [12-21] PC 스케줄 시간표 개편 (진우님 시안) — 화면만 바뀌었는지, 기존 예약·반복·취소·휴무·회의·수업일지·권한이 그대로 동작하는지
//  실행: GAS=1 PROJ=demo-sg<새 이름> node tools/e2e/server.js hosting/out/team  →  node tools/e2e/pc-sched-grid.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const addD = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await wait(500); }
  const br = await chromium.launch(), errs = [];
  const login = async (pw, o = {}) => {
    const ctx = await br.newContext(Object.assign({ timezoneId: 'Asia/Seoul', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 }, o));
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => { pg._dlg = (pg._dlg || []).concat(d.message()); d.accept(); });
    pg._reqs = []; pg.on('request', r => { if (r.url().includes('/api') && r.method() === 'POST') { try { pg._reqs.push(JSON.parse(r.postData() || '{}')); } catch (_) { pg._reqs.push({}); } } });
    await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]');
    await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); return pg;
  };
  const shot = async (pg, n) => { if (SHOT) await pg.screenshot({ path: SHOT + '/' + n + '.png' }); };
  const pc = await login('adminPW1');
  const listH2 = await pc.evaluate(() => getComputedStyle(document.querySelector('.dsh h2')).fontSize);
  await pc.click('#tabs [data-v=sched]'); await pc.waitForSelector('.sched .dsh h2'); await wait(300);
  const td = await pc.evaluate(() => todayISO()), mon = await pc.evaluate(() => mondayOf(todayISO())), D = n => addD(td, n);
  const nowM = await pc.evaluate(() => sNowMin());
  // ── 1. 상단 메뉴
  ok(await pc.locator('.sched .dsh h2').innerText() === '스케줄' && await pc.evaluate(() => getComputedStyle(document.querySelector('.sched .dsh h2')).fontSize) === listH2, '제목 = 회원관리와 같은 크기 (' + listH2 + ')');
  ok(await pc.locator('.sched .modetabs [data-act=schedMode]').count() === 2 && await pc.locator('.sched .modetabs [aria-selected=true]').innerText() === '내 스케줄', '내 스케줄 / 전체 탭');
  const rightBtns = await pc.evaluate(() => [...document.querySelectorAll('.sched .dsh > .smenu > .btn, .sched .dsh > .btn')].map(b => b.textContent.trim()));
  ok(rightBtns.join('|') === '일정 설정|일정 추가', '오른쪽 일정 설정 · ＋ 일정 추가 (' + rightBtns.join(', ') + ')');
  ok(await pc.locator('.sched p.lead').count() === 0 && !/모바일과 같은 일정/.test(await pc.locator('.sched').innerText()), '예전 설명 문구 없음');
  await pc.click('[data-act=schedMenu]');
  const items = await pc.locator('.smenu-pop [role=menuitem]').allInnerTexts();
  ok(['휴무 설정', '센터 회의 추가', '센터 운영 시간 설정'].every(x => items.includes(x)), '일정 설정 드롭다운: ' + items.join(' · '));
  await pc.click('.sched h2'); ok(await pc.locator('.smenu-pop').count() === 0, '바깥 누르면 드롭다운 닫힘');
  // ── 2. 주간 시간표 모양
  const hd = await pc.evaluate(() => [...document.querySelectorAll('.sg-h')].map(h => ({ t: h.innerText.replace(/\s+/g, ''), w: Math.round(h.getBoundingClientRect().width), today: h.classList.contains('today') })));
  ok(hd.length === 7 && hd[0].t.startsWith('월') && hd[6].t.startsWith('일') && Math.max(...hd.map(h => h.w)) - Math.min(...hd.map(h => h.w)) <= 1, '월~일 7칸 같은 너비 (' + hd.map(h => h.w).join(',') + ')');
  ok(hd.filter(h => h.today).length === 1 && hd[(new Date(td + 'T00:00:00Z').getUTCDay() + 6) % 7].today, '오늘 날짜만 노란 강조');
  ok(await pc.locator('.slane .snow').count() === 1 && await pc.locator(`.slane[data-d="${td}"] .snow`).count() === 1, '현재 시간선 = 오늘 칸에만 1개');
  const lab = await pc.locator('#schedLabel').innerText();
  ok(/^\d{4}년 \d{1,2}월 \d{1,2}일 ~ (\d{4}년 )?(\d{1,2}월 )?\d{1,2}일$/.test(lab), '기간 표시: ' + lab);
  const hrs = await pc.evaluate(() => ({ s: +document.getElementById('sgrid').dataset.s, e: +document.getElementById('sgrid').dataset.e, t: [...document.querySelectorAll('.sg-g time')].map(x => x.textContent), half: document.querySelectorAll('.sg-l .hl.h').length, full: document.querySelectorAll('.sg-l .hl:not(.h)').length }));
  ok(hrs.t[0] === '08:00' && hrs.t.length === (hrs.e - hrs.s) / 60 && hrs.half >= hrs.t.length - 1, '세로축 = 운영 시간, 1시간 글자 + 30분 보조선 (' + hrs.t[0] + '~, 보조선 ' + hrs.half + ')');
  const sticky = await pc.evaluate(() => { const g = document.getElementById('sgrid'); g.scrollTop = 300; g.dispatchEvent(new Event('scroll')); const h = document.querySelector('.sg-h').getBoundingClientRect().top, gt = g.getBoundingClientRect().top; return Math.abs(h - gt) < 3; });
  ok(sticky, '아래로 내려도 요일·날짜 머리글 고정');
  const scrolled = await pc.evaluate(n => { const g = document.getElementById('sgrid'); return { now: n, s: +g.dataset.s }; }, nowM);
  // 열 때 지금 시간대 (탭 다시 열어서 확인)
  await pc.click('#tabs [data-v=list]'); await pc.click('#tabs [data-v=sched]'); await wait(300);
  const vis = await pc.evaluate(() => { const g = document.getElementById('sgrid'), st = +g.dataset.s, top = st + g.scrollTop * 60 / 64, bot = st + (g.scrollTop + g.clientHeight) * 60 / 64, n = sNowMin(); return { top, bot, n, inRange: n >= st && n <= +g.dataset.e }; });
  ok(!vis.inRange || (vis.n >= vis.top && vis.n <= vis.bot), `화면을 열면 지금 시간대 (${Math.round(vis.top)}~${Math.round(vis.bot)}분 안에 ${vis.n})`);
  // ── 3. 빈 칸 → ＋ 일정 추가 → 패널 (날짜·시간 자동) → 1회 등록
  const slotXY = async (pg, sel, min) => {   // 시간표에서 그 칸이 보이게 스크롤한 뒤 화면 좌표
    return pg.evaluate(([sel, min]) => { const g = document.getElementById('sgrid'), L = document.querySelector(sel), st = +g.dataset.s, y = (min - st) * 64 / 60; g.scrollTop = Math.max(0, y - 200); const r = L.getBoundingClientRect(); L.scrollIntoView({ inline: 'nearest', block: 'nearest' }); const r2 = L.getBoundingClientRect(); return { x: r2.left + Math.min(40, r2.width / 2), y: r2.top + y + 12 }; }, [sel, min]);
  };
  const d1 = D(1) <= addD(mon, 6) ? D(1) : D(0);   // 같은 주 안 (일요일이면 오늘)
  let p = await slotXY(pc, `.slane[data-d="${d1}"]`, 17 * 60); await pc.mouse.move(p.x, p.y); await wait(100);
  ok(await pc.locator('#sghost').isVisible() && /＋ 일정 추가/.test(await pc.locator('#sghost').innerText()), '빈 칸 마우스 → 노란 점선 ＋ 일정 추가');
  const gst = await pc.evaluate(() => { const g = getComputedStyle(document.getElementById('sghost')); return g.borderStyle + ' ' + g.borderTopColor; });
  ok(/dashed/.test(gst), '연한 노란 점선 (' + gst + ')');
  const before = await pc.evaluate(() => document.getElementById('sgrid').getBoundingClientRect().top);
  await pc.mouse.click(p.x, p.y); await pc.waitForSelector('#spanel #sfSum'); await wait(300);
  ok(await pc.inputValue('#sfDate') === d1 && await pc.inputValue('#sfTime') === '17:00', '눌린 칸의 날짜·30분 단위 시간 자동 입력 (' + await pc.inputValue('#sfDate') + ' ' + await pc.inputValue('#sfTime') + ')');
  ok(Math.abs(await pc.evaluate(() => document.getElementById('sgrid').getBoundingClientRect().top) - before) < 2, '패널이 시간표를 아래로 밀지 않음');
  const sideBy = await pc.evaluate(() => { const g = document.getElementById('sgrid').getBoundingClientRect(), s = document.getElementById('spanel').getBoundingClientRect(); return s.left >= g.right - 1 && Math.abs(s.top - g.top) < 3; });
  ok(sideBy, '넓은 화면: 시간표 오른쪽에 패널');
  await pc.fill('#sfTime', '17:10'); await pc.dispatchEvent('#sfTime', 'change'); await wait(100);
  ok(await pc.inputValue('#sfTime') === '17:10', '패널에서 분 단위 수정 가능');
  const mem = await pc.evaluate(() => D.clients.filter(c => ownerCode(c) === ME.slot && !c.heldAsLead && PX.passes.some(p => p.clientId === c._id && pState(p) === '이용 중'))[0]._id);
  const use0 = await pc.evaluate(id => passesOf(id).map(p => pUse(p).leftRegular).join(','), mem);
  await pc.selectOption('#sfMember', mem); await pc.dispatchEvent('#sfMember', 'change');
  await pc.waitForFunction(() => SF && SF.prev && !SF.loading, null, { timeout: 8000 });
  await pc.click('#sfSum .go'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const card = await pc.evaluate(([d, id]) => { const b = SX.bookings.find(x => x.date === d && x.clientId === id && x.time === '17:10'); if (!b) return null; const el = document.querySelector(`.sc[data-id="${b._id}"]`), g = document.getElementById('sgrid'); return el && { top: parseFloat(el.style.top), h: parseFloat(el.style.height), st: +g.dataset.s, cls: el.className, txt: el.innerText }; }, [d1, mem]);
  ok(card && Math.abs(card.top - ((17 * 60 + 10 - card.st) * 64 / 60 + 1)) < 1.5 && Math.abs(card.h - (50 * 64 / 60 - 3)) < 1.5, '카드 위치·높이 = 시작 시간·수업 시간 비례 (' + (card && card.top + '/' + card.h) + ')');
  ok(card && /t-reg/.test(card.cls) && /17:10 – 18:00/.test(card.txt) && /정규/.test(card.txt), '카드 = 이름·시간·유형 배지: ' + (card && card.txt.replace(/\s+/g, ' ')));
  ok(await pc.evaluate(id => passesOf(id).map(p => pUse(p).leftRegular).join(','), mem) === use0, '예약만으로 수강권 차감 없음 (' + use0 + ')');
  // ── 4. 반복 예약 (반복 요일 다중·직접 입력·요약·마지막 수업 날짜)
  await pc.click('.sched .dsh > .btn.primary'); await pc.waitForSelector('#spanel #sfSum');
  await pc.selectOption('#sfMember', mem); await pc.dispatchEvent('#sfMember', 'change'); await wait(200);
  await pc.fill('#sfDate', D(2)); await pc.dispatchEvent('#sfDate', 'change'); await pc.fill('#sfTime', '20:00'); await pc.dispatchEvent('#sfTime', 'change');
  await pc.click('[data-act=schedPickF][data-k=rep][data-v="1"]');
  const wd2 = (new Date(D(2) + 'T00:00:00Z').getUTCDay() + 6) % 7, wd4 = (wd2 + 2) % 7;
  await pc.click(`[data-act=schedDayT][data-v="${wd4}"]`);
  await pc.click('[data-act=schedPickF][data-k=cntMode][data-v=num]'); await pc.fill('#sfNum', '4'); await pc.dispatchEvent('#sfNum', 'change');
  await wait(400); await pc.waitForFunction(() => SF && SF.prev && !SF.loading, null, { timeout: 8000 });
  const sumT = await pc.locator('#sfSum').innerText();
  ok(/생성 예정\s*4회/.test(sumT) && /마지막 수업/.test(sumT) && /수강권별 배정 상세 보기/.test(sumT) && /전체 예약 날짜 보기/.test(sumT), '반복 요약: 생성 4회·마지막 수업·상세 접기 2개');
  await pc.click('#sfSum .go'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const rep = await pc.evaluate(id => SX.bookings.filter(b => b.clientId === id && b.time === '20:00'), mem);
  ok(rep.length === 4 && new Set(rep.map(b => b.series)).size === 1, '반복 4회 한 묶음 저장 (' + rep.map(b => b.date).join(',') + ')');
  ok(await pc.evaluate(id => passesOf(id).map(p => pUse(p).leftRegular).join(','), mem) === use0, '반복 등록 뒤에도 차감 없음');
  // ── 5. 기존 예약 누르기 → 수정 (이후 전체) → 취소
  const first = rep.sort((a, b) => a.date.localeCompare(b.date))[0], second = rep[1];
  await pc.evaluate(d => { sGo(d); renderAll(); }, second.date); await wait(200);
  await pc.click(`.sc[data-id="${second._id}"]`); await pc.waitForSelector('#spanel #sfScope');
  ok(/일정 수정/.test(await pc.locator('#spanel h3').first().innerText()), '예약 누르기 → 오른쪽 패널 일정 수정');
  await pc.selectOption('#sfScope', 'future'); await pc.fill('#sfTime', '20:30');
  await pc.click('#spanel [data-act=schedSave]'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const t2 = await pc.evaluate(id => SX.bookings.filter(b => b.clientId === id && b.series).sort((a, b) => a.date.localeCompare(b.date)).map(b => b.time).join(','), mem);
  ok(t2 === '20:00,20:30,20:30,20:30', '반복 예약 이후 전체 수정 정책 그대로 (' + t2 + ')');
  await pc.evaluate(d => { sGo(d); renderAll(); }, first.date); await wait(200);
  await pc.click(`.sc[data-id="${first._id}"]`); await pc.waitForSelector('#spanel [data-act=schedCancelForm]');
  await pc.click('#spanel [data-act=schedCancelForm]'); await pc.click('#spanel [data-act=schedPickF][data-k=how][data-v=before]');
  await pc.click('#spanel [data-act=schedSave]'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const cxc = await pc.evaluate(id => { const el = document.querySelector(`.sc[data-id="${id}"]`); return el && { cls: el.className, deco: getComputedStyle(el.querySelector('.r1 b')).textDecorationLine, act: el.dataset.act }; }, first._id);
  ok(cxc && /t-cx/.test(cxc.cls) && cxc.deco === 'line-through' && cxc.act === 'schedInfo', '사전 취소 → 연한 회색·취소선 카드, 누르면 사유 상세');
  const sumAfter = await pc.evaluate(() => { const V = sView(); return V.lessons.some(b => b.del); });
  ok(!sumAfter, '취소된 수업은 정상 예약 건수에서 빠짐');
  // ── 6. 일정 설정 → 휴무 · 센터 회의 · 운영 시간
  const offD = D(3);
  await pc.evaluate(d => { sGo(d); renderAll(); }, offD); await wait(150);
  await pc.evaluate(([id, d]) => rpc({ op: 'tsched', act: 'add', clientId: id, date: d, time: '18:00', len: 50 }), [mem, offD]); await pc.evaluate(() => teamFull()); await wait(200);
  await pc.click('[data-act=schedMenu]'); await pc.click('.smenu-pop [data-act=schedOffForm]');
  await pc.fill('#sfStart', offD); await pc.fill('#sfEnd', offD); await pc.fill('#sfLabel', '교육');
  await pc.click('#spanel [data-act=schedSave]'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const offL = await pc.evaluate(d => { const L = document.querySelector(`.slane[data-d="${d}"]`); return { off: L.classList.contains('off'), lab: (L.querySelector('.soff') || {}).innerText || '', ok: L.dataset.ok, bg: getComputedStyle(L).backgroundColor, adj: [...L.querySelectorAll('.sc')].map(x => x.innerText).join('|') }; }, offD);
  ok(offL.off && /휴무/.test(offL.lab) && /교육/.test(offL.lab) && offL.ok === '0', '휴무 → 회색 칸·휴무 표시·빈 칸 추가 막힘 (' + offL.bg + ')');
  ok(/조정 필요/.test(offL.adj), '휴무일 기존 예약 = 조정 필요');
  ok((pc._dlg || []).some(m => /기존 예약 1건/.test(m)), '휴무 등록 전 기존 예약 안내 그대로');
  const meetD = D(4);
  await pc.evaluate(d => { sGo(d); renderAll(); }, meetD); await wait(150);
  await pc.click('[data-act=schedMenu]'); await pc.click('.smenu-pop [data-act=schedMeetForm]');
  await pc.fill('#sfDate', meetD); await pc.fill('#sfTime', '08:00'); await pc.fill('#sfLen', '50'); await pc.fill('#sfLabel', '센터 회의');
  await pc.click('#spanel [data-act=schedSave]'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const mt = await pc.evaluate(d => { const el = document.querySelector(`.slane[data-d="${d}"] .sc.t-meet`), g = document.getElementById('sgrid'); return el && { txt: el.innerText, top: parseFloat(el.style.top), st: +g.dataset.s, bg: getComputedStyle(el).backgroundColor }; }, meetD);
  ok(mt && /센터 회의/.test(mt.txt) && /08:00 – 08:50/.test(mt.txt) && Math.abs(mt.top - ((480 - mt.st) * 64 / 60 + 1)) < 1.5, '센터 회의 카드 = 연한 그레이 ' + (mt && mt.bg));
  await pc.click('[data-act=schedMenu]'); await pc.click('.smenu-pop [data-act=schedHoursForm]');
  await pc.fill('#sfSs', '10:00'); await pc.fill('#sfSe', '18:00');
  await pc.click('#spanel [data-act=schedSave]'); await pc.waitForFunction(() => !SF, null, { timeout: 8000 }); await wait(300);
  const sat = addD(mondayOfJs(meetD), 5);
  const na = await pc.evaluate(d => { const L = document.querySelector(`.slane[data-d="${d}"]`); return L ? [...L.querySelectorAll('.sna')].length : -1; }, sat);
  ok(na >= 1, '주말 운영 시간 밖 = 연한 회색 (' + na + '칸)');
  await pc.click('[data-act=schedMenu]'); await pc.click('.smenu-pop [data-act=schedAgenda]');
  const ag = await pc.locator('#spanel').innerText();
  ok(/센터 휴무|휴무/.test(ag) && /센터 회의/.test(ag) && await pc.locator('#spanel [data-act=schedAgendaDel]').count() >= 2, '휴무·회의 목록 (해제·삭제 그대로)');
  await pc.click('#spanel [data-act=schedCancel]');
  // ── 7. 수업일지 상태: 지난 수업 → 주황 표시 · 미작성 건수 → 목록 → 작성 → ✓
  const past = D(-1);
  const pb = await pc.evaluate(([id, d]) => rpc({ op: 'tsched', act: 'add', clientId: id, date: d, time: '19:00', len: 50 }), [mem, past]);
  await pc.evaluate(() => teamFull()); await pc.evaluate(d => { sGo(d); schedMode = 'mine'; renderAll(); }, past); await wait(300);
  const pid = await pc.evaluate(([id, d]) => SX.bookings.find(b => b.clientId === id && b.date === d && b.time === '19:00')._id, [mem, past]);
  const missC = await pc.evaluate(id => { const el = document.querySelector(`.sc[data-id="${id}"]`); return el && { miss: !!el.querySelector('.slg.miss'), ok: !!el.querySelector('.slg.ok') }; }, pid);
  ok(missC && missC.miss && !missC.ok, '작성 대상인데 미작성 = 주황 표시');
  const futC = await pc.evaluate(() => [...document.querySelectorAll('.sc')].filter(el => { const b = SX.bookings.find(x => x._id === el.dataset.id); return b && b.date > todayISO(); }).every(el => !el.querySelector('.slg')));
  ok(futC, '예정 수업 = 표시 없음');
  const sm = await pc.locator('.ssum').innerText();
  ok(/수업 \d+건/.test(sm) && /일지 미작성 [1-9]\d*건/.test(sm), '요약: ' + sm.replace(/\s+/g, ' '));
  await pc.click('.ssum .smiss'); await pc.waitForSelector('#spanel .slist');
  ok(/수업일지 미작성/.test(await pc.locator('#spanel h3').innerText()) && await pc.locator(`#spanel [data-act=schedEdit][data-id="${pid}"]`).count() === 1, '미작성 건수 누르기 → 해당 수업 목록');
  await pc.click('#spanel [data-act=schedCancel]');
  await pc.click(`.sc[data-id="${pid}"]`); await pc.waitForSelector('#spanel .slogbar');
  ok(/수업일지 미작성/.test(await pc.locator('#spanel .slogbar').innerText()), '지난 수업 누르기 → 패널 위 수업일지 작성 버튼');
  await pc.click('#spanel .slogbar [data-act=schedLesson]'); await wait(300);
  ok(await pc.evaluate(id => view === 'detail' && selId === id && dtab === 'train', mem), '→ 기존 수업일지(트레이닝) 화면 열림');
  await pc.evaluate(async ([id, d]) => rpc({ op: 'tlesson', act: 'complete', clientId: id, id: '', draftId: '', reqId: 'g' + d, rec: { clientId: id, date: d, ex: '스쿼트', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' } }), [mem, past]);
  await pc.evaluate(() => teamFull()); await pc.click('#tabs [data-v=sched]'); await pc.evaluate(d => { sGo(d); renderAll(); }, past); await wait(300);
  ok(await pc.evaluate(id => !!document.querySelector(`.sc[data-id="${id}"] .slg.ok`), pid), '작성 완료 = 작은 체크 아이콘');
  await pc.evaluate(() => { sGo(todayISO()); renderAll(); });
  await shot(pc, '1-내스케줄-주간');
  // ── 8. 빈 시간 보기
  await pc.click('[data-act=schedFree]'); await wait(200);
  const fr = await pc.evaluate(() => [...document.querySelectorAll('.sfree[data-act]')].map(x => x.closest('.slane').dataset.d));
  ok(fr.length > 0 && fr.every(d => d >= td), '빈 시간 보기 → 오늘 이후 예약 가능한 시간 강조 (' + fr.length + '곳)');
  await pc.locator('.sfree[data-act]').first().click(); await pc.waitForSelector('#spanel #sfTime');
  ok(/^\d\d:(00|30)$/.test(await pc.inputValue('#sfTime')), '빈 시간 누르기 → 그 시작 시간으로 등록 패널');
  await pc.click('#spanel .sfsum .cl');
  await shot(pc, '2-빈시간보기');
  await pc.click('[data-act=schedFree]');
  // ── 9. 전체 = 강사별 일간 (기본)
  await pc.click('[data-act=schedMode][data-v=all]'); await wait(300);
  const dayInfo = await pc.evaluate(() => ({ dayV: sIsDay(), cols: [...document.querySelectorAll('.sg-h .snm')].map(x => x.innerText.trim()), staff: sStaff().map(s => staffName(s.code)), lab: document.getElementById('schedLabel').innerText }));
  ok(dayInfo.dayV && dayInfo.cols.join() === dayInfo.staff.join(), '전체 = 일간 기본, 가로축 = 활성 강사 (' + dayInfo.cols.join(', ') + ')');
  ok(/\(\S\)$/.test(dayInfo.lab), '일간 날짜 표시: ' + dayInfo.lab);
  await pc.click('.snav [data-act=schedWeek][data-n="1"]'); ok(await pc.evaluate(() => schedDay) === D(1), '다음 날짜 이동');
  await pc.click('.snav [data-act=schedWeek][data-n="-1"]'); await pc.click('.snav [data-act=schedWeek][data-n="-1"]'); ok(await pc.evaluate(() => schedDay) === D(-1), '이전 날짜 이동');
  await pc.click('[data-act=schedToday]'); ok(await pc.evaluate(() => schedDay) === td, '오늘 → 오늘 날짜');
  // 강사 칸 빈 시간 → 그 강사로 패널
  const other = await pc.evaluate(() => sStaff().map(s => s.code).find(c => c !== ME.slot));
  p = await slotXY(pc, `.slane[data-c="${other}"]`, Math.max(nowM + 60, 9 * 60) > 20 * 60 ? 20 * 60 : Math.ceil((Math.max(nowM + 60, 9 * 60)) / 30) * 30);
  const dslot = await pc.evaluate(() => schedDay);
  if (await pc.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return !!(el && el.closest('.slane') && !el.closest('.sc')); }, [p.x, p.y])) {
    await pc.mouse.click(p.x, p.y); await pc.waitForSelector('#spanel #sfSum');
    const sf = await pc.evaluate(() => ({ c: SF.coach, who: SF.who, d: SF.d }));
    ok(sf.c === other && sf.d === dslot, '강사 칸 누르기 → 그 강사·날짜 자동 (' + sf.c + ')');
    const firstOpt = await pc.evaluate(c => { const o = [...document.querySelectorAll('#sfMember option')].find(x => x.value); const cl = o && D.clients.find(x => x._id === o.value); return cl ? ownerCode(cl) === c || !D.clients.some(x => ownerCode(x) === c && !x.heldAsLead) : true; }, other);
    ok(firstOpt, '그 강사 담당 회원 먼저');
    await pc.click('[data-act=schedType][data-v="개인일정"]'); await wait(100);
    ok(await pc.inputValue('#sfWho') === other, '개인일정 = 그 강사 일정으로');
    await pc.click('#spanel .sfsum .cl');
  } else ok(true, '(지금 시각 칸이 막혀 강사 칸 누르기 건너뜀)');
  // 강사 추가 → 열 자동 확장 · 가로 스크롤 · 시간축 고정
  const nCol = await pc.locator('.sg-h').count();
  await pc.evaluate(() => { PX.staff.push({ code: 'stepX', alias: '새 강사', active: true }); renderAll(); });
  ok(await pc.locator('.sg-h').count() === nCol + 1, '강사 추가 → 열 자동 확장 (' + (nCol + 1) + '열)');
  await pc.evaluate(() => { for (let i = 0; i < 6; i++) PX.staff.push({ code: 'stepY' + i, alias: '강사 Y' + i, active: true }); renderAll(); });
  const hs = await pc.evaluate(() => { const g = document.getElementById('sgrid'); g.scrollLeft = 400; const gt = document.querySelector('.sg-g').getBoundingClientRect().left, gl = g.getBoundingClientRect().left; return { over: g.scrollWidth > g.clientWidth, stick: Math.abs(gt - gl) < 3, doc: document.documentElement.scrollWidth <= innerWidth }; });
  ok(hs.over && hs.stick && hs.doc, '강사가 많으면 시간표 안에서 가로 스크롤 · 시간축 고정 · 페이지는 넘치지 않음');
  await pc.evaluate(() => { PX.staff = PX.staff.filter(s => !/^step[XY]/.test(s.code)); renderAll(); });
  await shot(pc, '3-전체-일간');
  // 전체 주간 유지
  await pc.click('.sseg [data-act=schedSpan][data-v=week]'); await wait(200);
  const wk = await pc.evaluate(() => ({ n: document.querySelectorAll('.sg-h').length, dots: document.querySelectorAll('.sc .sdot').length, open: document.querySelectorAll('.sg-h [data-act=schedOpenDay]').length }));
  ok(wk.n === 7 && wk.dots > 0 && wk.open === 7, '전체 주간 유지 (강사 점 카드, 날짜 누르면 일간)');
  await pc.click(`.sg-h [data-act=schedOpenDay][data-d="${D(0)}"]`); ok(await pc.evaluate(() => sIsDay() && schedDay === todayISO()), '주간 날짜 → 그 날 일간');
  // 일간 집계 = 그 날짜 기준
  const dsum = await pc.evaluate(() => { const V = sView(); return V.lessons.every(b => b.date === schedDay); });
  ok(dsum && /오늘 수업/.test(await pc.locator('.ssum').innerText()), '전체 일간 요약 = 그 날짜 기준');
  // ── 10. 이동·다시 그리기에서 서버 요청 없음 (받아 둔 범위 안)
  pc._reqs = [];
  for (const n of [1, 1, -1, -1]) await pc.click(`.snav [data-act=schedWeek][data-n="${n}"]`);
  await pc.click('.sseg [data-act=schedSpan][data-v=week]'); for (const n of [7, -7]) await pc.click(`.snav [data-act=schedWeek][data-n="${n}"]`);
  await pc.click('[data-act=schedMode][data-v=mine]'); await pc.click('[data-act=schedFree]'); await pc.click('[data-act=schedFree]'); await pc.click('[data-act=schedToday]'); await wait(300);
  const tsReq = pc._reqs.filter(r => r.op === 'tsched' || r.op === 'tall');
  ok(tsReq.length === 0, '날짜 이동·보기 전환·빈 시간 보기 = 서버 요청 0 (' + pc._reqs.map(r => r.op).join(',') + ')');
  // ── 11. 강사 권한: 다른 강사 칸은 보기만, 일정 설정 = 휴무만
  const st1 = await login('step1PW1');
  await st1.click('#tabs [data-v=sched]'); await wait(200);
  await st1.click('[data-act=schedMenu]');
  const it2 = await st1.locator('.smenu-pop [role=menuitem]').allInnerTexts();
  ok(it2.includes('휴무 설정') && !it2.includes('센터 회의 추가') && !it2.includes('센터 운영 시간 설정'), '강사 일정 설정 = 휴무 설정·목록만 (' + it2.join(', ') + ')');
  await st1.click('.sched h2'); await st1.click('[data-act=schedMode][data-v=all]'); await wait(200);
  const perm = await st1.evaluate(() => [...document.querySelectorAll('.slane')].map(L => ({ c: L.dataset.c, ok: L.dataset.ok, off: L.classList.contains('off') })));
  ok(perm.every(x => x.off || (x.ok === '1') === (x.c === 'step1')), '강사: 내 칸만 빈 칸 추가 (' + perm.map(x => x.c + ':' + x.ok).join(' ') + ')');
  const notMine = await st1.evaluate(() => [...document.querySelectorAll('.sc')].filter(el => !el.classList.contains('t-meet')).every(el => { const b = sAny(el.dataset.id); return !b || sMine(b) ? true : !el.dataset.act; }));
  ok(notMine, '다른 강사 일정 카드는 누를 수 없음(보기만)');
  // ── 12. 좁은 화면 · 터치
  for (const [w, h] of [[1280, 860], [1024, 768], [820, 1180], [390, 844]]) {
    await pc.setViewportSize({ width: w, height: h }); await pc.evaluate(() => { SF = null; schedMode = 'mine'; renderAll(); }); await wait(200);
    const r = await pc.evaluate(() => ({ doc: document.documentElement.scrollWidth <= innerWidth + 1, cards: [...document.querySelectorAll('.sc')].every(el => { const b = el.getBoundingClientRect(); return b.width > 20 && el.querySelector('.r1 b').getBoundingClientRect().right <= b.right + 1; }) }));
    ok(r.doc && r.cards, `${w}px: 페이지 가로 넘침 없음 · 카드 글자 칸 안`);
    if (w === 1280 || w === 390) {
      await pc.click('.sched .dsh > .btn.primary'); await pc.waitForSelector('#spanel'); await wait(150);
      const dr = await pc.evaluate(() => { const s = getComputedStyle(document.getElementById('spanel')), r = document.getElementById('spanel').getBoundingClientRect(); return { pos: s.position, inView: r.left >= 0 && r.right <= innerWidth + 1 }; });
      ok(dr.pos === 'fixed' && dr.inView, `${w}px: 패널이 오른쪽에 떠서 열림 (시간표 그대로)`);
      if (w === 390) await shot(pc, '5-폰-390-패널'); else await shot(pc, '4-1280-패널');
      await pc.evaluate(() => { SF = null; renderAll(); });
    }
  }
  const tc = await br.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: false });
  const tp = await tc.newPage(); tp.on('pageerror', e => errs.push('touch ' + e.message));
  await tp.goto(B + '/pc/index.html'); await tp.fill('#pw', 'adminPW1'); await tp.click('[data-act=login]'); await tp.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await tp.click('#tabs [data-v=sched]'); await wait(300);
  const tday = D(1) <= addD(mon, 6) ? D(1) : D(0);
  p = await slotXY(tp, `.slane[data-d="${tday}"]`, 10 * 60 + 30);
  const freeAt = await tp.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return !!(el && el.closest('.slane') && !el.closest('.sc')); }, [p.x, p.y]);
  if (freeAt) { await tp.touchscreen.tap(p.x, p.y); await wait(400);
    ok(await tp.evaluate(t => !!(SF && SF.kind === 'book' && SF.t === t), '10:30'), '터치: 빈 칸 누르기 → 그 시간 일정 등록 패널'); }
  else ok(true, '(터치 칸이 막혀 건너뜀)');
  ok(errs.length === 0, '화면 오류 없음 ' + errs.join(' | '));
  console.log(`\n${pass} 통과 · ${fail} 실패`);
  await br.close();
})();
function mondayOfJs(iso) { const d = new Date(iso + 'T00:00:00Z'), k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); }
