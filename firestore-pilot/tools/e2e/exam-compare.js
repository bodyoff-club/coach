// 기능평가 계산 비교 (12-17 진우님 긴급 확인): 같은 가상 검사 → 모바일 입력 / PC 입력 / 서버(회원앱) 결과 비교
//  심폐 먼저 → 같은 날 기능평가 → 합쳐 저장(서로 안 덮어씀), 기능평가 수정해도 심폐 유지, 회원앱 그래프 값 = PC 값(임시 기준 영역 제외)
//  실행: GAS=1 PROJ=demo-cmp node tools/e2e/server.js hosting/out/team + (cd hosting/out/club && python3 -m http.server 8091) → node tools/e2e/exam-compare.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', CLUB = 'http://127.0.0.1:8091';
const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
const api = async req => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass: 'adminPW1' }, req)) })).text());
const WL = { fmsSq: '2', fmsHsL: '2', fmsHsR: '1', fmsLuL: '2', fmsLuR: '2', fmsShL: '3', fmsShR: '2', fmsAsL: '2', fmsAsR: '2', fmsPu: '1', fmsRsL: '2', fmsRsR: '2', ankL: '8', ankR: '11', cr2: '15', cr2Lum: '0', cr2SupL: '0', cr2SupR: '1', olsL: '20', olsR: '30', spL: '40', spR: '30', prone: '60', shpL: '25', shpR: '30', dob: '1985-05-01' };
// 기존 운영 Calc.gs(members 1a3fa04)로 같은 값(여성 · 1985-05-01 · 12분 2000m)을 계산한 결과
const EXPECT = { '하체 가동성': 67, '발목 가동성': 67, '한발 지지력': 50, '좌우 균형': 53, '반사적 코어': 67, '몸통 안정성': 50, '상체 근력': 33, '어깨 가동성': 67, '한 발 균형': 41, '체간 지구력': 42, '심폐지구력': 85 };
const D8 = '2026-12-12';
async function fill(fr, vals) { for (const [k, v] of Object.entries(vals)) { const el = fr.locator('[data-d="as.' + k + '"]'); if (!await el.count()) { if (k !== 'dob') ok(false, '입력 칸 없음 ' + k); continue; }   /* 생년월일은 이미 알면 모바일에서 안 물어요 */ if (await el.evaluate(e => e.tagName) === 'SELECT') await el.selectOption(v); else await el.fill(v); } }
const tall = async () => { const r = await api({ op: 'tall', full: true }); return (r.all || r).data; };
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const cl = (await tall()).clients.find(c => c.type === '웰니스러버' && !c.heldAsLead && c.sex === '여'), cid = cl._id, mem = seed.logins.find(l => l.clientId === cid);
  await api({ op: 'batch', ops: [{ op: 'patch', col: 'clients', id: cid, data: { dob: WL.dob } }] });   // 생년월일은 회원정보에서 (검사지에서 따로 안 물어요)
  const br = await chromium.launch(), errs = [];
  const pg = async vp => { const p = await br.newPage({ viewport: vp }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  const m = await pg({ width: 400, height: 860 });
  await m.goto(B + '/m/index.html'); await m.evaluate(() => localStorage.setItem('teamPass', 'adminPW1'));
  // 1) 심폐지구력 먼저 (모바일 심폐 탭 화면)
  await m.goto(B + '/pc/index.html?embed=cardio&cid=' + cid + '&open=new'); await m.waitForSelector('[data-act=asSave]', { timeout: 20000 });
  await m.locator('[data-d="as.date"]').fill(D8); await m.selectOption('[data-d="as.runTest"]', '12분'); await m.fill('[data-d="as.runDist"]', '2000');
  if (await m.locator('[data-d="as.dob"]').count()) await m.fill('[data-d="as.dob"]', WL.dob);
  await m.click('[data-act=asSave]'); await m.waitForTimeout(1200);
  // 2) 같은 날 기능평가 (모바일 기능평가 화면) → 같은 문서에 합쳐짐
  await m.goto(B + '/pc/index.html?embed=assess&cid=' + cid + '&open=new'); await m.waitForSelector('[data-act=asSave]', { timeout: 20000 });
  await m.locator('[data-d="as.date"]').fill(D8); await fill(m, WL); await m.waitForTimeout(400);
  const live = await m.evaluate(() => [...document.querySelectorAll('#asAreas .marow')].map(r => r.innerText.replace(/\s+/g, ' ')));
  ok(live.length === 13, '모바일 입력 중 영역별 결과 ' + live.length + '줄 (FMS 합계 + 11영역 + 관찰): ' + live.join(' | '));
  await m.screenshot({ path: '/tmp/e2e/cmp-m-form.png' });   /* fullPage 캡처는 다음 클릭을 빗나가게 해서 보이는 부분만 */
  await m.click('[data-act=asSave]'); await m.waitForTimeout(1500);
  const A = (await tall()).assessments.filter(x => x.clientId === cid && x.date === D8);
  ok(A.length === 1 && Number(A[0].runDist) === 2000 && Number(A[0].fmsSq) === 2 && Number(A[0].shpR) === 30, '심폐 먼저·기능평가 나중 → 같은 날 1건, 둘 다 남음');
  const mobDoc = A[0];
  ok(Object.keys(WL).every(k => String(mobDoc[k]) === WL[k]), '모바일 입력 ' + Object.keys(WL).length + '개 값 모두 서버 저장');
  await m.goto(B + '/pc/index.html?embed=assess&cid=' + cid); await m.waitForSelector('[data-act=asNew]', { timeout: 20000 });
  await m.evaluate(() => document.querySelectorAll('.mrec details').forEach(d => { d.open = true; }));
  await m.screenshot({ path: '/tmp/e2e/cmp-m-list.png', fullPage: true });
  // 3) PC 에서 같은 값 입력 (다른 날) → 저장 문서·결과 비교
  const p = await pg({ width: 1400, height: 1000 });
  await p.goto(B + '/pc/index.html'); await p.fill('#pw', 'adminPW1'); await p.click('[data-act=login]'); await p.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  await p.evaluate(id => openClient(id, 'assess'), cid); await p.waitForTimeout(800); await p.click('[data-act=asNew]'); await p.waitForTimeout(400);
  await p.locator('[data-d="as.date"]').fill('2026-12-13'); await fill(p, WL); await p.selectOption('[data-d="as.runTest"]', '12분'); await p.fill('[data-d="as.runDist"]', '2000');
  await p.click('[data-act=asSave]'); await p.waitForTimeout(1500);
  await p.evaluate(() => poll()); await p.waitForTimeout(1200);
  const res = await p.evaluate(id => { const c = D.clients.find(x => x._id === id); return D.assessments.filter(x => x.clientId === id && (x.date === '2026-12-12' || x.date === '2026-12-13')).sort((a, b) => a.date.localeCompare(b.date)).map(r => { const k = calc(r, PAR), s = axScore(c, k), o = {}; Object.keys(s).forEach(a => { o[a] = s[a] == null ? null : Math.round(Math.max(0, Math.min(1, s[a])) * 100); }); return { date: r.date, s: o, fms: k.fmsTotal, obs: obsOf(c, k) }; }); }, cid);
  const [rm, rp] = res;
  ok(JSON.stringify(rm.s) === JSON.stringify(rp.s) && rm.fms === rp.fms, '모바일 입력 결과 = PC 입력 결과 (FMS ' + rm.fms + ', 관찰 ' + rm.obs + ')');
  const diff = Object.keys(EXPECT).filter(a => rm.s[a] !== EXPECT[a]);
  ok(!diff.length, '기존 운영 Calc.gs 결과와 영역별 같음' + (diff.length ? ' 다름: ' + diff.map(a => a + ' ' + rm.s[a] + '≠' + EXPECT[a]).join(', ') : ''));
  console.log('     영역별(모바일/PC/운영 Calc):', Object.keys(EXPECT).map(a => a + ' ' + rm.s[a] + '/' + rp.s[a] + '/' + EXPECT[a]).join(' · '));
  // 4) 기능평가만 고쳐도 심폐 기록 유지
  await m.goto(B + '/pc/index.html?embed=assess&cid=' + cid + '&open=' + mobDoc._id); await m.waitForSelector('[data-act=asSave]', { timeout: 20000 });
  await m.selectOption('[data-d="as.fmsPu"]', '2'); await m.click('[data-act=asSave]'); await m.waitForTimeout(1500);
  const A2 = (await tall()).assessments.find(x => x._id === mobDoc._id);
  ok(Number(A2.fmsPu) === 2 && Number(A2.runDist) === 2000 && A2.runTest === '12분', '기능평가 수정 → 심폐 기록 유지');
  // 5) 심폐만 고쳐도 기능평가 유지
  await m.goto(B + '/pc/index.html?embed=cardio&cid=' + cid + '&open=' + mobDoc._id); await m.waitForSelector('[data-act=asSave]', { timeout: 20000 });
  await m.fill('[data-d="as.runDist"]', '2100'); await m.click('[data-act=asSave]'); await m.waitForTimeout(1500);
  const A3 = (await tall()).assessments.find(x => x._id === mobDoc._id);
  ok(Number(A3.runDist) === 2100 && Number(A3.fmsPu) === 2 && Number(A3.fmsSq) === 2 && Number(A3.shpR) === 30, '심폐 수정 → 기능평가 값 유지');
  // 6) 발행 → 회원앱 그래프 값 = PC 값 (웰니스러버 11개 영역 · 측정한 영역만)
  await m.goto(B + '/pc/index.html?embed=assess&cid=' + cid); await m.waitForSelector('[data-act=asNew]', { timeout: 20000 });
  await m.click('[data-act=asPub][data-id="' + mobDoc._id + '"]'); await m.waitForTimeout(1500);
  await p.evaluate(() => poll()); await p.waitForTimeout(1200);
  const pcNow = await p.evaluate(id => { const c = D.clients.find(x => x._id === id), r = D.assessments.find(x => x.clientId === id && x.date === '2026-12-12'), s = axScore(c, calc(r, PAR)), o = {}; Object.keys(s).forEach(a => { if (s[a] != null) o[a] = Math.round(Math.max(0, Math.min(1, s[a])) * 100); }); return o; }, cid);   // 12-17: 임시 기준 영역도 회원앱에 포함
  const c = await pg({ width: 420, height: 900 });
  await c.goto(CLUB + '/index.html'); await c.waitForSelector('#member-number', { state: 'visible', timeout: 20000 });
  await c.fill('#member-number', String(mem.memberNo)); await c.fill('#member-password', String(mem.pw)); await c.click('#loginSubmit');
  await c.waitForSelector('#loginScreen', { state: 'hidden', timeout: 20000 }); await c.waitForTimeout(1500);
  const club = await c.evaluate(() => { const A = S.assess, r = A.recs[A.recs.length - 1]; return { axes: A.axes, s: r.s, date: r.date }; });
  const same = club.date === D8 && club.axes.length === Object.keys(pcNow).length && club.axes.every(a => club.s[a] === pcNow[a]);
  ok(same && club.axes.length === 11, '회원앱 기능평가 값 = PC 값 (' + club.axes.length + '영역, 심폐 포함) 회원앱 ' + JSON.stringify(club.s) + ' / PC ' + JSON.stringify(pcNow));
  await c.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); if (typeof showPage === 'function') showPage('assessment', true); }).catch(() => {}); await c.waitForTimeout(800);
  await c.screenshot({ path: '/tmp/e2e/cmp-club.png', fullPage: true });
  ok(!errs.length, '화면 오류 없음 ' + JSON.stringify(errs));
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
