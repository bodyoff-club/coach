// [12-21 진우님] 회원앱 수업일지 도착 팝업에 '문의' 버튼 (확인 버튼과 나란히)
//  실행: PROJ=demo-lp<새 이름> node tools/e2e/server.js hosting/out/team  +  (cd hosting/out/club && python3 -m http.server 8091)
//        node tools/e2e/club-lesson-pop.js   (SHOT=폴더 면 화면 저장)
//  강사 담당 회원 수업 1건 완료 → 회원앱 로그인 → 도착 팝업: [수업일지 확인하기][문의] 한 줄 · 아이폰 SE~Pro Max 넘침 없음
//  → [문의] → 운동기록 그 수업 카드가 문의 입력 상태(입력칸 포커스) → 보내기 = 기존 tlask (확인 상태 그대로 '확인 대기', 문의 접수)
//  → 다른 회원: [수업일지 확인하기]는 예전처럼 카드로만 (문의 입력 안 열림)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
const CLUB = process.env.CLUB || 'http://127.0.0.1:8091';
const SHOT = process.env.SHOT || '';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async (o) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(o) })).text());
const coach = (pass, o) => api(Object.assign({ as: 'coach', pass }, o));
const S1 = 'step1PW1';
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const all = await coach('adminPW1', { op: 'tall', full: true }), D = (all.all || all).data;
  const mineIds = new Set(D.clients.filter(c => c.owner === 'step1' && !c.heldAsLead).map(c => c._id));
  const logins = seed.logins.filter(l => mineIds.has(l.clientId)).slice(0, 2);
  ok(logins.length === 2, '강사 담당 회원 2명 (' + logins.map(l => l.clientId).join(', ') + ')');
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), used = new Set(D.training.filter(t => logins.some(l => l.clientId === t.clientId)).map(t => t.date));
  let y = ''; for (let k = 1; k < 60 && !y; k++) { const d = new Date(Date.parse(today) - k * 864e5).toISOString().slice(0, 10); if (!used.has(d)) y = d; }
  const rec = { date: y, ex: '팝업 문의 시험 수업', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '미차감', salary: '인정', reason: '' };
  const L = [];
  for (const l of logins) { const r = await coach(S1, { op: 'tlesson', act: 'complete', clientId: l.clientId, id: '', draftId: '', reqId: 'lp-' + l.clientId, rec }); ok(r.ok, '수업 완료 ' + l.clientId + ' ' + (r.error || '')); L.push(r.id); }

  const br = await chromium.launch(), errs = [];
  const open = async (mem, vp) => {
    const c = await br.newPage({ viewport: vp }); c.on('pageerror', e => errs.push(e.message)); c.on('dialog', d => d.accept());
    await c.goto(CLUB + '/index.html');
    await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
    await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
    await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 });
    for (let i = 0; i < 30; i++) { if (await c.evaluate(() => document.getElementById('lessonPop').open)) break; await c.evaluate(() => { const f = document.getElementById('fortune'); if (f.open) f.close(); }); await c.waitForTimeout(300); }
    return c;
  };

  // 회원 A: 팝업 → 문의
  const c = await open(logins[0], { width: 393, height: 852 });
  ok(await c.evaluate(() => document.getElementById('lessonPop').open), '수업일지 도착 팝업 열림');
  const lay = await c.evaluate(() => { const g = document.getElementById('lessonPopGo').getBoundingClientRect(), a = document.getElementById('lessonPopAsk').getBoundingClientRect(), d = document.getElementById('lessonPop').getBoundingClientRect(); return { g: [g.left, g.top, g.width, g.height], a: [a.left, a.top, a.width, a.height], d: [d.left, d.right], txt: document.getElementById('lessonPopAsk').textContent }; });
  ok(lay.txt === '문의', "'문의' 버튼 글자");
  ok(Math.abs(lay.g[1] - lay.a[1]) < 1 && Math.abs(lay.g[3] - lay.a[3]) < 1 && lay.a[0] > lay.g[0] + lay.g[2], '확인 버튼과 같은 줄·같은 높이, 오른쪽 ' + JSON.stringify(lay));
  ok(lay.a[0] + lay.a[2] <= lay.d[1], '팝업 안에 들어감');
  ok(await c.evaluate(() => document.activeElement.id) === 'lessonPopGo', '처음 포커스는 예전처럼 확인 버튼');
  if (SHOT) await c.screenshot({ path: SHOT + '/1-팝업-문의버튼-393.png' });
  for (const vp of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 440, height: 956 }]) {
    await c.setViewportSize(vp); await c.waitForTimeout(150);
    const r = await c.evaluate(() => { const g = document.getElementById('lessonPopGo'), a = document.getElementById('lessonPopAsk'), d = document.getElementById('lessonPop').getBoundingClientRect(); return { same: Math.abs(g.getBoundingClientRect().top - a.getBoundingClientRect().top) < 1, fit: a.getBoundingClientRect().right <= d.right, ov: g.scrollWidth <= g.clientWidth + 1, h: g.offsetHeight }; });
    ok(r.same && r.fit && r.ov, vp.width + 'px: 한 줄·넘침 없음 ' + JSON.stringify(r));
    if (SHOT && vp.width === 375) await c.screenshot({ path: SHOT + '/2-팝업-375.png' });
  }
  await c.setViewportSize({ width: 393, height: 852 });
  ok(/^수업일지 (확인하기|\d+건 보기)$/.test(await c.textContent('#lessonPopGo')), '확인 버튼 글자 ' + await c.textContent('#lessonPopGo'));
  const askId = await c.evaluate(() => document.getElementById('lessonPopAsk').dataset.ask);
  ok(!!askId, '문의 대상 = 팝업에 보이는 수업 ' + askId);
  await c.click('#lessonPopAsk'); await c.waitForTimeout(500);
  ok(!(await c.evaluate(() => document.getElementById('lessonPop').open)), '문의 누르면 팝업 닫힘');
  L[0] = askId;
  const st = await c.evaluate(id => { const t = document.querySelector('[data-lesson-text="' + id + '"]'); return { page: !document.getElementById('historyPanel') || !document.getElementById('historyPanel').hidden, box: !!document.querySelector('#lesson-' + CSS.escape(id) + ' .lesson-ask-box'), focus: document.activeElement === t }; }, L[0]);
  ok(st.box, '운동기록 그 수업 카드가 문의 입력 상태');
  ok(st.focus, '문의 입력칸에 포커스');
  await c.fill('[data-lesson-text="' + L[0] + '"]', '팝업에서 바로 문의해요');
  if (SHOT) await c.screenshot({ path: SHOT + '/3-문의-입력.png' });
  await c.click('[data-lesson-send="' + L[0] + '"]'); await c.waitForTimeout(1500);
  const g = await api({ op: 'login', memberNo: logins[0].memberNo, pw: logins[0].pw });
  const mine = (await api({ op: 'tlessons', token: g.session })).lessons.find(x => x.lessonId === L[0]);
  ok(mine && (mine.inquiries || []).some(q => q.text === '팝업에서 바로 문의해요' && q.cat === '일반'), '서버에 문의 저장 (기존 tlask·수업 내용 문의)');
  ok(mine && (mine.confirm || mine.state) !== '확인 완료', '문의해도 확인 상태 그대로 (' + (mine && (mine.confirm || mine.state)) + ')');
  ok(/문의 접수/.test(await c.innerText('#lesson-' + L[0])), "카드에 '문의 접수' 표시");
  if (SHOT) await c.screenshot({ path: SHOT + '/4-문의-보낸-뒤.png' });

  // 회원 B: 확인 버튼은 예전처럼
  const c2 = await open(logins[1], { width: 393, height: 852 });
  ok(await c2.evaluate(() => document.getElementById('lessonPop').open), '회원 B 팝업 열림');
  await c2.click('#lessonPopGo'); await c2.waitForTimeout(500);
  ok(await c2.evaluate(() => !document.getElementById('lessonPop').open && !!document.querySelector('.lesson-card, .lesson-wait-row') && !document.querySelector('.lesson-ask-box')), '확인하기 = 예전처럼 운동기록으로만 (문의 입력 안 열림)');
  ok(!errs.length, '화면 오류 없음 ' + errs.join(' | '));
  await br.close();
})().catch(e => { console.error(e); process.exit(1); });
