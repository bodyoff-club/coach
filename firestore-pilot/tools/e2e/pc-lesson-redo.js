// [12-20] 소급 수업일지 → 이후 수업 배정 다시 계산 (PC): 저장 안내에 '배정을 다시 맞췄어요', 자동 시작 수강권 시작일 당김, 급여 확정 달이면 저장 막기 문구
// 사용: PROJ=demo-lr<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lesson-redo.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const add = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 });
  const td = await pg.evaluate(() => todayISO()), D = n => add(td, n);
  // p10 = 수강권 없는 가상 회원: 2회권(지정) + 소진 후 자동 시작 5회권(30일) → 수업 3회
  const ids = await pg.evaluate(async ([s, p]) => {
    const a = await rpc({ op: 'tpass', act: 'add', clientId: 'p10', reqId: 'e1', data: { type: 'new', regular: 2, service: 0, cost: 140000, paid: s, start: s, end: s.replace(/^\d{4}/, y => +y + 1), payments: [{ method: '카드', amount: 140000 }] } });
    const b = await rpc({ op: 'tpass', act: 'add', clientId: 'p10', reqId: 'e2', data: { type: 'new', regular: 5, service: 0, cost: 350000, startMode: 'after', days: 30, paid: p, payments: [{ method: '카드', amount: 350000 }] } });
    return [a.id, b.id];
  }, [D(-30), D(-25)]);
  const rec = d => ({ clientId: 'p10', date: d, ex: '스쿼트', sets: '', rpe: 6, mins: 50, painNote: '', vas: null, coachMemo: '', status: '진행', kind: '정규 PT', use: '차감', salary: '인정', reason: '' });
  for (const d of [-10, -8, -6]) await pg.evaluate(async r => rpc({ op: 'tlesson', act: 'complete', clientId: 'p10', id: '', draftId: '', reqId: 'l' + r.date, rec: r }), rec(D(d)));
  await pg.evaluate(async () => { await teamFull(); });
  const before = await pg.evaluate(id => PX.passes.find(p => p._id === id).usage.aStart, ids[1]);
  t('소급 전 자동 시작일 = 세 번째 수업일', before === D(-6), before);
  // 화면에서 D(-9) 수업일지 작성
  await pg.evaluate(d => { openClient('p10', 'train'); drafts.tr = Object.assign(trBlank(d), { ex: '런지' }); renderAll(); }, D(-9));
  await pg.click('[data-act=trDone]');
  const toast = await pg.waitForSelector('text=수강권 배정을 다시 맞췄어요', { timeout: 10000 }).then(e => e.innerText()).catch(() => '');
  t("저장 안내에 '이후 수업 1건의 수강권 배정을 다시 맞췄어요'", toast.includes('1건'), toast);
  await pg.waitForTimeout(500);
  const u = await pg.evaluate(ids => ids.map(id => PX.passes.find(p => p._id === id).usage), ids);
  t('앞 2회권 2/2 (넘치지 않음)', u[0].regular === 2 && u[0].leftRegular === 0, u[0]);
  t('자동 시작일이 넘어온 수업 날짜로 당겨짐 · 만료일 = 시작 + 29', u[1].aStart === D(-8) && u[1].aEnd === add(D(-8), 29), u[1]);
  const msg = await pg.evaluate(() => TR_ERR.LESSON_PAY_LOCKED || '');
  t('급여 확정 달 막기 문구 있음', msg.includes('급여 정산이 확정된 달'), msg);
  t('화면 오류 없음', errs.length === 0, errs);
  console.log(`\n${ok} ok, ${bad} fail`); await br.close(); process.exit(bad ? 1 : 0);
})();
