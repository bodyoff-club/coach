// [12-22 진우님] 상담 회원 표 머리글 클릭 정렬(이름·구분·담당·최근 상담·다음 체험 예약·상담 기록, ▲/▼) · 최근 상담 = 날짜 먼저 + 좁은 진행 단계 드롭다운
// PLATFORM=1 PROJ=demo-ls<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-sort.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const run = (fn, args) => fetch(B + '/run', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json());
(async () => {
  const br = await chromium.launch(), errs = [];
  const mk = async () => { const p = await br.newPage({ viewport: { width: 1440, height: 1000 } }); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); return p; };
  let pg = await mk();
  const login = async () => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  await login();
  const d = await pg.evaluate(() => ({ a: addDays(todayISO(), -5), b: addDays(todayISO(), -2), c: addDays(todayISO(), -1), f1: addDays(todayISO(), 3), f2: addDays(todayISO(), 8) }));
  const at = day => day + 'T03:00:00.000Z';
  const L = (id, name, owner, kind, hist) => ({ op: 'put', id, data: { name, owner, kind, createdAt: d.a, history: hist } });
  await run('applyOps_', ['leads', [
    L('S1', '가상담', 'step1', '선수', [{ date: d.b, stage: '보류', body: 'x', at: at(d.b) }]),
    L('S2', '나상담', 'admin', '웰니스러버', [{ date: d.c, stage: '체험 PT 예정', body: 'x', at: at(d.c) }, { date: d.a, stage: '체험 PT 예정', body: 'y', at: at(d.a) }, { date: d.a, stage: '체험 PT 예정', body: 'z', at: at(d.a).replace('03:00', '04:00') }]),
    L('S3', '다상담', 'step1', '웰니스러버', [{ date: d.a, stage: '체험 PT 예정', body: 'x', at: at(d.a) }, { date: d.a, stage: '체험 PT 예정', body: 'y', at: at(d.a).replace('03:00', '04:00') }])]]);
  const bk = (id, lid, date, time) => ({ op: 'put', id, data: { type: '체험', clientId: '', leadId: lid, title: '', name: '', coach: 'step1', gen: 1, date, time, len: 50, note: '', by: 'admin', at: new Date().toISOString(), log: [] } });
  await run('applyOps_', ['bookings', [bk('SB1', 'S1', d.f2, '10:00'), bk('SB3', 'S3', d.f1, '09:00')]]);
  await run('bumpCols_', [['leads', 'bookings']]);
  await pg.close(); pg = await mk(); await login();
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(300);
  const names = () => pg.evaluate(() => [...document.querySelectorAll('#listTbl tbody tr.click td:first-child b')].map(b => b.textContent).filter(n => /^[가나다]상담$/.test(n)));
  const th = col => pg.click(`[data-act=leadSortTh][data-v=${col}]`).then(() => sleep(150));
  const heads = await pg.evaluate(() => [...document.querySelectorAll('#listTbl thead [data-act=leadSortTh]')].map(b => b.dataset.v).join());
  T('머리글 6개 정렬 버튼(이름·구분·담당·최근 상담·다음 체험 예약·상담 기록)', heads === 'name,kind,owner,recent,next,count', heads);
  T('처음 = 이름 가나다 ▲', (await names()).join() === '가상담,나상담,다상담' && (await pg.textContent('th.sortth.on')).includes('▲'));
  await th('name'); T('  다시 누르면 역순 ▼', (await names()).join() === '다상담,나상담,가상담' && (await pg.textContent('th.sortth.on')).includes('▼'));
  await th('kind'); T('구분: 웰니스러버 먼저', (await names()).join() === '나상담,다상담,가상담');
  await th('kind'); T('  선수 먼저', (await names())[0] === '가상담');
  await th('owner'); T('담당 가나다(대표·민지…)', (await names())[0] === '나상담', await names());
  await th('recent'); T('최근 상담: 최신 먼저', (await names()).join() === '나상담,가상담,다상담', await names());
  await th('recent'); T('  오래된 순', (await names()).join() === '다상담,가상담,나상담');
  await th('next'); T('다음 체험 예약: 가까운 순·없는 사람 끝', (await names()).join() === '다상담,가상담,나상담', await names());
  await th('next'); T('  먼 순·없는 사람 여전히 끝', (await names()).join() === '가상담,다상담,나상담', await names());
  await th('count'); T('상담 기록: 많은 순', (await names()).join() === '나상담,다상담,가상담', await names());
  await th('count'); T('  적은 순', (await names()).join() === '가상담,다상담,나상담');
  const cell = await pg.evaluate(() => { const tr = [...document.querySelectorAll('#listTbl tr.click')].find(x => x.textContent.includes('나상담')), td = tr.querySelector('td.lrecent'), dt = td.querySelector('.ldate'), sel = td.querySelector('select.lstsel'); const a = dt.getBoundingClientRect(), b = sel.getBoundingClientRect(); return { first: td.firstElementChild === dt, txt: dt.textContent, gap: Math.round(b.left - a.right), w: Math.round(b.width), oneLine: Math.abs(a.top + a.height / 2 - (b.top + b.height / 2)) < 4 }; });
  T('최근 상담 칸: 날짜 먼저 → 드롭다운, 한 줄', cell.first && /^\d{2}\/\d{2}$/.test(cell.txt) && cell.oneLine, cell);
  T('  드롭다운 좁게(≤120px)·날짜와 간격 8px 이상', cell.w <= 120 && cell.gap >= 8, cell);
  if (SHOT) { await th('recent'); await pg.screenshot({ path: SHOT + '/상담회원-정렬.png', clip: { x: 0, y: 0, width: 1440, height: 760 } }); }
  // 드롭다운 바꾸기는 그대로 (행이 펼쳐지지 않고 확인 뒤 저장)
  await pg.selectOption('#listTbl select[data-id="S3"]', '보류'); await pg.waitForFunction(() => !leadBusy); await sleep(400);
  T('드롭다운으로 단계 바꾸기 그대로', await pg.evaluate(() => leadHist(PX.leads.find(l => l._id === 'S3'))[0].stage === '보류'));
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
