// 이관 때 남은 횟수 고치기 (12-23 진우님): 이관 등록 때 잔여를 잘못 적은 수강권 → 수강권 수정 '이관 때 남은 유료 횟수'
//   잘못 6회로 이관 + 오늘 일지 1회 = 잔여 5 → 7회로 고치면 잔여 6 · 총 횟수·결제금액·회당 단가·오늘 수업 급여 기준 그대로 · 이력 · 강사 화면엔 없음
// 사용: PROJ=demo-ml<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-mig-left.js (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const t = (name, c, x) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(x))); };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const A = 'adminPW1';
(async () => {
  for (let i = 0; i < 40; i++) { const s = JSON.parse(await (await fetch(B + '/seed')).text()); if (s) break; await new Promise(r => setTimeout(r, 500)); }
  const T = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const all = await api(A, { op: 'tall', full: true }), D = all.all || all;
  const cls = (D.data || D).clients, ps = ((D.data || D).passes || D.passes || []);
  const busy = new Set(ps.map(p => p.clientId)), c = cls.find(x => !x.heldAsLead && x.owner === 'admin' && !busy.has(x._id)) || cls.find(x => !x.heldAsLead && x.owner === 'admin');
  const add = await api(A, { op: 'tpass', act: 'add', clientId: c._id, data: { type: 'migrate', regular: 10, service: 0, cost: 500000, paid: '2026-11-01', start: '2026-11-01', end: '2027-02-28', from: T, leftRegular: 6, leftService: 0, payments: [{ method: '카드', amount: 500000 }] } });
  t('이관 등록 (잘못 적은 남은 횟수 6)', add.ok, add);
  const les = await api(A, { op: 'batch', ops: [{ col: 'training', op: 'put', id: c._id + '_mig1', data: { clientId: c._id, date: T, ex: '수업', status: '진행', kind: '정규 PT', use: '차감', coach: 'admin', gen: 1 } }] });
  t('오늘 수업일지 1건', les.ok, les);
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', A); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const P = () => pg.evaluate(id => { const p = PX.passes.find(x => x._id === id); return { regular: p.regular, cost: p.cost, left: p.usage.left, used: p.usage.used, used0: p.used0, log: (p.log || []).map(l => l.act) }; }, add.id);
  const L = () => pg.evaluate(id => { const r = D.training.find(x => x._id === id); return r ? { passId: r.passId, unit: r.basis && r.basis.unit } : null; }, c._id + '_mig1');
  await pg.evaluate(() => teamLoad && teamLoad()).catch(() => {}); await pg.waitForTimeout(800);
  const p0 = await P(), l0 = await L();
  t('고치기 전: 잔여 5 (6 − 오늘 1)', p0.left === 5, { p0, l0 });
  await pg.evaluate(id => { selId = id; view = 'detail'; dtab = 'pass'; renderAll(); }, c._id).catch(() => {});
  await pg.evaluate(cid => { const c = D.clients.find(x => x._id === cid); }, c._id);
  // 수강권 탭 → 상세 패널 → 회원 상세 수강권 표의 '수정'
  await pg.click('#tabs [data-v=pass]'); await pg.waitForSelector('#phTbl');
  await pg.fill('#phQ', c.name); await pg.waitForTimeout(200);
  await pg.click(`tr.click[data-act=phOpen][data-id=${c._id}]`); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
  await pg.click(`[data-act=passEdit][data-id=${add.id}]`); await pg.waitForSelector('input[data-pf=migLR]');
  t('수정 화면: 이관 때 남은 유료 횟수 칸 = 지금 값 6', await pg.inputValue('input[data-pf=migLR]') === '6');
  await pg.fill('input[data-pf=migLR]', '7'); await pg.fill('input[data-pf=reason]', '이관 때 잔여 잘못 입력');
  await pg.click('[data-act=pfSave]'); await pg.waitForSelector('text=확인했어요 · 저장');
  const w = await pg.locator('.panel:has(h3:has-text("수강권 수정"))').innerText();
  t('저장 전 확인: 단가·급여 그대로 안내 + 잔여 5 → 6', w.includes('회당 단가') && /잔여 5회[\s\S]*잔여 6회/.test(w), w.slice(-600));
  if (SHOT) await pg.locator('.panel:has(h3:has-text("수강권 수정"))').screenshot({ path: SHOT + '/이관-남은횟수-확인.png' });
  await pg.click('[data-act=pfSave]'); await pg.waitForFunction(() => !document.querySelector('input[data-pf=migLR]'), null, { timeout: 10000 }); await pg.waitForTimeout(600);
  const p1 = await P(), l1 = await L();
  t('고친 뒤: 잔여 6 · 유료 10회 · 결제금액 그대로 · 이관 전 사용 4 → 3', p1.left === 6 && p1.regular === 10 && p1.cost === 500000 && p1.used0.regular === 3, p1);
  t('오늘 수업: 같은 수강권 · 회당 5만 그대로 (급여 영향 없음)', l1 && l1.passId === add.id && l1.unit === 50000, l1);
  t('이력: 이관 때 남은 횟수 수정 한 줄', p1.log.filter(a => a === 'mig').length === 1 && !p1.log.includes('count'), p1.log);
  await pg.click(`[data-act=passLog][data-id=${add.id}]`); await pg.waitForTimeout(400);
  const ht = await pg.textContent('#main');
  t('변경 이력 화면: 이관 때 남은 6회 → 7회 · 잔여 5회 → 6회 · 사유', ht.includes('이관 때 남은 6회 → 7회') && ht.includes('잔여 5회 → 6회') && ht.includes('이관 때 잔여 잘못 입력'));
  if (SHOT) await pg.screenshot({ path: SHOT + '/이관-남은횟수-이력.png' });
  // 서버: 강사는 못 바꿈, 범위 밖 거부
  const bad1 = await api('step1PW1', { op: 'tpass', act: 'edit', clientId: c._id, id: add.id, reason: '시험 시험', migLeftRegular: 9 });
  t('강사 요청은 거부', !bad1.ok, bad1);
  const bad2 = await api(A, { op: 'tpass', act: 'edit', clientId: c._id, id: add.id, reason: '시험 시험', migLeftRegular: 11 });
  t('총 횟수보다 많게는 거부', !bad2.ok && bad2.error === 'BAD_PASS_VALUE', bad2);
  // 신규 수강권엔 칸 없음
  const np = await pg.evaluate(() => { const p = PX.passes.find(x => x.type === 'new' && !x.stop); return p && { id: p._id, cid: p.clientId }; });
  if (np) {
    await pg.evaluate(o => { selId = o.cid; view = 'detail'; renderAll(); }, np).catch(() => {});
    const has = await pg.evaluate(o => { const c = D.clients.find(x => x._id === o.cid); PF = null; return true; }, np);
    const r2 = await api(A, { op: 'tpass', act: 'edit', clientId: np.cid, id: np.id, reason: '시험 시험', migLeftRegular: 1 });
    t('신규 수강권엔 적용 안 됨 (바뀐 것 없음)', !r2.ok && r2.error === 'NO_CHANGE', r2);
  }
  t('화면 오류 없음', !errs.length, errs);
  console.log(`\npassed ${ok} failed ${bad}`); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
