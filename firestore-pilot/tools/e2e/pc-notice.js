// 대표 알림 정리 (12-20): 기본 접힘(최근 3건)·펼치기 · 알림마다 '확인' 체크 · 확인한 알림/종료된 수강권 알림은 기본 목록에서 빠짐
//   · 삭제 알림은 확인 전·14일 동안만 · '종료·확인 포함 전체 보기'로 전부(원본 그대로) · 확인 취소
//   + 회원 수강권 목록: 만료된 수강권 = '종료'(만료), 다음 수강권 = '이용 예정'/'현재 이용 중', 만료 수강권 변경 이력 조회
// 사용: PROJ=demo-nt<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-notice.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const api = async (pass, req) => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const A = r => api('adminPW1', r);
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1440, height: 1100 } });
  pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const td = await pg.evaluate(() => todayISO());
  const np = (cid, rid, d) => A({ op: 'tpass', act: 'add', clientId: cid, reqId: rid, data: Object.assign({ type: 'new', regular: 10, service: 0, cost: 500000, paid: add(td, -95), payments: [{ method: '카드', amount: 500000 }], startMode: 'date' }, d) });
  // 준비 1) p10: 지난 수강권(만료) + 소진 후 자동 시작 수강권 + 지정일(5일 뒤) 수강권
  const x1 = await np('p10', 'nt-1', { start: add(td, -95), end: add(td, 1) });
  const ex = await A({ op: 'tpass', act: 'edit', clientId: 'p10', id: x1.id, reason: '만료 시험', start: add(td, -95), end: add(td, -10) });
  const exc = ex.ok ? ex : await A({ op: 'tpass', act: 'edit', clientId: 'p10', id: x1.id, reason: '만료 시험', start: add(td, -95), end: add(td, -10), confirm: ex.key || (ex.lessons || []).length || 1 });
  const x2 = await np('p10', 'nt-2', { paid: td, startMode: 'after', days: 60, start: '', end: '' });
  const x3 = await np('p10', 'nt-3', { paid: td, start: add(td, 5), end: add(td, 64) });
  // 2) p20: 지난 수강권(만료) + 지금 이용 중 수강권
  const y1 = await np('p20', 'nt-4', { start: add(td, -95), end: add(td, 1) });
  const ey = await A({ op: 'tpass', act: 'edit', clientId: 'p20', id: y1.id, reason: '만료 시험', start: add(td, -95), end: add(td, -3) });
  const y2 = await np('p20', 'nt-5', { paid: td, start: add(td, -2), end: add(td, 57) });
  // 3) p23: 잘못 등록 → 삭제
  const z1 = await np('p23', 'nt-6', { paid: td, start: td, end: add(td, 59) });
  const zd = await A({ op: 'tpass', act: 'del', clientId: 'p23', id: z1.id, reason: '중복 등록' });
  t('준비: 수강권 6개·만료로 기간 수정·삭제', [x1, x2, x3, y1, y2, z1].every(r => r.ok) && exc.ok && ey.ok && zd.ok, [x1, x2, x3, y1, y2, z1, ex, exc, ey, zd]);
  let sv = await A({ op: 'tall', full: true });
  const reg = sv.notices.filter(n => /등록$/.test(n.kind) && ['p10', 'p20', 'p23'].includes(n.clientId));
  t('서버: 새 등록 알림에 수강권 ID(passId) 저장', reg.length === 6 && reg.every(n => n.passId), reg.map(n => n.passId));
  await pg.evaluate(async () => { await teamLoad(); renderAll(); }); await pg.click('#tabs [data-v=pass]'); await pg.click('[data-act=phNote]');
  await pg.waitForSelector('#noticePanel');
  const rowsIn = () => pg.$$eval('#noticeTbl tbody tr', trs => trs.map(r => ({ id: r.dataset.nid, txt: r.innerText.replace(/\s+/g, ' ') })));
  const info = () => pg.evaluate(() => { const td = todayISO(); return PX.notices.map(n => ({ id: n._id, kind: n.kind, cid: n.clientId, passId: n.passId, i: (({ st, show, label }) => ({ st, show, label }))(noticeInfo(n, td)) })); });
  let I = await info(), def = I.filter(x => x.i.show);
  const ended = I.filter(x => x.passId === x1.id || x.passId === y1.id);
  t('만료된 수강권 알림 = 종료 · 기본 목록에서 빠짐', ended.length === 2 && ended.every(x => x.i.st === 'ended' && !x.i.show && /만료/.test(x.i.label)), ended);
  const delN = I.filter(x => x.passId === z1.id);
  t('삭제 알림(삭제된 수강권 등록 알림 포함) = 확인 전·최근이라 기본 목록에 보임', delN.length === 2 && delN.every(x => x.i.st === 'del' && x.i.show), delN);
  const old = await pg.evaluate(() => { const td = todayISO(), d = new Date(td + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 20); const at = d.toISOString(); return [noticeInfo({ kind: '수강권 삭제', passId: 'gone', at, date: at.slice(0, 10) }, td).show, noticeInfo({ kind: '수강권 삭제', passId: 'gone', at: new Date().toISOString() }, td).show, noticeInfo({ kind: '수강권 삭제', passId: 'gone', at: new Date().toISOString(), checked: { at: 'x' } }, td).show]; });
  t('삭제 알림: 20일 지난 건 기본 목록에서 빠짐 · 오늘 건 보임 · 확인하면 빠짐', old[0] === false && old[1] === true && old[2] === false, old);
  let R = await rowsIn();
  t('기본은 접힘: 최근 3건만 · 확인 전 건수 표시', R.length === Math.min(3, def.length) && (await pg.textContent('#noticeCnt')).includes(String(def.length)), [R.length, def.length, await pg.textContent('#noticeCnt')]);
  t('기본 목록 = 수강권 알림·표가 바로 아래', await pg.evaluate(() => { const p = document.getElementById('noticePanel'); return p.getBoundingClientRect().height < 420; }), await pg.evaluate(() => document.getElementById('noticePanel').getBoundingClientRect().height));
  if (SHOT) await pg.locator('#noticePanel').screenshot({ path: SHOT + '/1-기본-접힘.png' });
  if (def.length > 3) { await pg.click('[data-act=noticeFold]'); R = await rowsIn(); t('펼치기: 확인 전 알림 전부', R.length === def.length, [R.length, def.length]); await pg.click('[data-act=noticeFold]'); }
  // 확인 체크
  const first = (await rowsIn())[0];
  const before = sv.notices.find(n => n._id === first.id);
  await pg.click(`tr[data-nid="${first.id}"] [data-act=noticeCheck]`);
  await pg.waitForFunction(id => !document.querySelector(`#noticeTbl tr[data-nid="${id}"]`), first.id);
  sv = await A({ op: 'tall', full: true }); let after = sv.notices.find(n => n._id === first.id);
  t('확인 → 기본 목록에서 빠짐 · 확인 전 건수 1 줄어듦', (await pg.textContent('#noticeCnt')).includes(String(def.length - 1)), await pg.textContent('#noticeCnt'));
  t('서버: 원본 그대로 + checked {at, by:admin}', after && after.checked && after.checked.by === 'admin' && after.kind === before.kind && after.detail === before.detail && after.at === before.at, after);
  // 전체 보기
  await pg.click('[data-act=noticeAll]'); await pg.waitForSelector('[data-act=noticeAll][aria-pressed=true]');
  R = await rowsIn();
  const total = (await A({ op: 'tread', act: 'list' })).notices.length;
  t('전체 보기: 보관된 알림 전부(확인·종료·삭제 포함)', R.length === Math.min(total, 100) && R.some(r => r.id === first.id && /확인/.test(r.txt)) && R.some(r => /종료된 수강권 \(만료\)/.test(r.txt)) && R.some(r => /삭제/.test(r.txt)), { n: R.length, total });
  if (SHOT) await pg.locator('#noticePanel').screenshot({ path: SHOT + '/2-전체-보기.png' });
  await pg.click(`tr[data-nid="${first.id}"] [data-act=noticeUncheck]`);
  await pg.waitForFunction(id => { const r = document.querySelector(`#noticeTbl tr[data-nid="${id}"]`); return r && r.querySelector('[data-act=noticeCheck]'); }, first.id);
  sv = await A({ op: 'tall', full: true }); after = sv.notices.find(n => n._id === first.id);
  t('확인 취소 → 다시 확인 전 · 취소 기록(unchecked) 남음', after && !after.checked && after.unchecked && after.unchecked.by === 'admin', after);
  await pg.click('[data-act=noticeAll]'); await pg.waitForSelector('[data-act=noticeAll][aria-pressed=false]');
  // 모두 확인
  await pg.click('[data-act=noticeCheckAll]'); await pg.waitForFunction(() => /확인할 알림이 없어요/.test(document.getElementById('noticeCnt').textContent));
  const total2 = (await A({ op: 'tread', act: 'list' })).notices.length;
  t('모두 확인 → 기본 목록 비어 있음 · 보관 알림 수 그대로(지우지 않음)', total2 === total, [total, total2]);
  t('강사는 대표 알림 전체 보기 못 함', (await api('step1PW1', { op: 'tread', act: 'list' })).ok === false);
  // 2. 회원 수강권 목록 상태
  const passRows = async cid => { await pg.evaluate(id => { openClient(id, 'pass'); renderAll(); }, cid); await pg.waitForSelector('[data-act=passNew]'); return pg.$$eval('table.grid tbody tr', trs => trs.filter(r => r.querySelector('[data-act=passLog]')).map(r => ({ id: r.querySelector('[data-act=passLog]').dataset.id, label: r.cells[0].innerText.trim(), state: r.cells[7].innerText.split('\n')[0].trim(), period: r.cells[2].innerText.split('\n')[0] }))); };
  let P = await passRows('p10');
  t('p10: 이용 예정 2개(자동 시작·5일 뒤) + 종료(만료) 1개', P.length === 3 && P.filter(r => /^이용 예정/.test(r.label) && r.state === '예정').length === 2 && P.some(r => r.id === x1.id && r.label === '종료' && r.state === '만료'), P);
  if (SHOT) await pg.locator('table.grid').first().screenshot({ path: SHOT + '/3-만료+예정.png' });
  await pg.click(`[data-act=passLog][data-id="${x1.id}"]`); await pg.waitForSelector('h3:has-text("변경 이력")');
  const lg = (await pg.locator('.panel:has(h3:has-text("변경 이력"))').innerText()).replace(/\s+/g, ' ');
  t('만료된 이전 수강권 변경 이력 조회 (신규 등록·이용기간 수정·사유)', /신규 등록/.test(lg) && /만료/.test(lg) && /만료 시험/.test(lg), lg.slice(0, 300));
  if (SHOT) await pg.locator('.panel:has(h3:has-text("변경 이력"))').screenshot({ path: SHOT + '/4-만료-수강권-변경이력.png' });
  P = await passRows('p20');
  t('p20: 현재 이용 중 1개 + 종료(만료) 1개', P.length === 2 && P.some(r => r.id === y2.id && r.label === '현재 이용 중' && r.state === '이용 중') && P.some(r => r.id === y1.id && r.label === '종료' && r.state === '만료'), P);
  const tags = await pg.evaluate(() => [passTag('p10'), passTag('p20')].map(h => h.replace(/<[^>]+>/g, '')));
  t('목록 요약: 만료 뒤 예정만 있으면 "이용 예정" · 이용 중이면 잔여', /이용 예정 · 잔여 10회/.test(tags[0]) && /^잔여 10회/.test(tags[1]), tags);
  t('화면 오류 없음', !pg.errs.length, pg.errs);
  console.log(`\n${ok} ok, ${bad} fail`); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
