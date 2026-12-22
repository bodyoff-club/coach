// [12-22 진우님] 상담 회원 등록·기록: 체험 PT 예정 + 체험 예약 시간 → 그 날짜·시간에 담당 강사 스케줄 체험 예약(50분)도 같이 ·
//   겹치면 상담도 저장 안 하고 이유 안내 · 보류면 시간 칸 막힘 · 시간 없이 저장하면 예약 없음 · 모바일도 같음
// PLATFORM=1 PROJ=demo-lb<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-lead-book.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT || '';
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const br = await chromium.launch(), errs = [];
  const page = async () => { const pg = await br.newPage({ viewport: { width: 1440, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept()); return pg; };
  const login = async (pg, pw) => { await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', pw); await pg.click('[data-act=login]'); await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await sleep(1500); };
  const idle = pg => pg.waitForFunction(() => !leadBusy, null, { timeout: 20000 }).then(() => sleep(400));
  const pg = await page(); await login(pg, 'adminPW1');
  await pg.click('.slottabs [data-v=all]'); await pg.click('.modetabs [data-v=lead]'); await sleep(150);
  const fut = await pg.evaluate(() => addDays(todayISO(), 4));
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  T('상담 추가: 체험 예약 시간 칸(체험 PT 예정이면 켜짐)', await pg.evaluate(() => { const t = document.querySelector('[data-lf=time]'); return t && t.type === 'time' && !t.disabled; }));
  await pg.selectOption('[data-lf=stage]', '보류');
  T('  보류 고르면 시간 칸 꺼짐', await pg.evaluate(() => document.querySelector('[data-lf=time]').disabled));
  await pg.selectOption('[data-lf=stage]', '체험 PT 예정');
  await pg.fill('[data-lf=full]', '예약상담'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=trialDate]', fut); await pg.fill('[data-lf=time]', '19:00'); await pg.fill('[data-lf=body]', '전화 상담 · 목요일 저녁 체험');
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-상담-체험시간.png' });
  await pg.click('[data-act=leadSave]'); await idle(pg);
  const r = await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '예약상담'); const b = l && sAll().filter(x => x.leadId === l._id); return { l: !!l, b: b && b.map(x => ({ d: x.date, t: x.time, len: x.len, c: x.coach, type: x.type })) }; });
  T('저장 → 상담 + 체험 예약(같은 날짜·시간·50분·담당 step1)', r.l && r.b.length === 1 && r.b[0].d === fut && r.b[0].t === '19:00' && r.b[0].len === 50 && r.b[0].c === 'step1' && r.b[0].type === '체험', r);
  T('  목록 다음 체험 예약에 보임·토스트', (await pg.textContent('#listTbl tr.click:has-text("예약상담")')).includes('19:00') && (await pg.textContent('#toast')).includes('체험 예약'));
  // 겹침: 같은 강사·같은 시간
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  await pg.fill('[data-lf=full]', '겹침상담'); await pg.selectOption('[data-lf=owner]', 'step1'); await pg.fill('[data-lf=trialDate]', fut); await pg.fill('[data-lf=time]', '19:20'); await pg.fill('[data-lf=body]', '겹침');
  await pg.click('[data-act=leadSave]'); await idle(pg);
  T('같은 강사 겹치는 시간 → 상담도 저장 안 함·이유 안내·양식 유지', await pg.evaluate(() => !PX.leads.some(l => l.name === '겹침상담') && !!LF) && (await pg.textContent('#toast')).includes('잡을 수 없어요'), await pg.textContent('#toast'));
  await pg.fill('[data-lf=time]', '20:00'); await pg.click('[data-act=leadSave]'); await idle(pg);
  T('  시간 바꾸면 저장·예약', await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '겹침상담'); return !!l && sAll().some(b => b.leadId === l._id && b.time === '20:00'); }));
  // 시간 없이 → 예약 없음
  await pg.click('[data-act=leadAdd]'); await sleep(150);
  await pg.fill('[data-lf=full]', '시간없음'); await pg.fill('[data-lf=body]', '시간 없이'); await pg.click('[data-act=leadSave]'); await idle(pg);
  T('시간 없이 저장 → 상담만', await pg.evaluate(() => { const l = PX.leads.find(x => x.name === '시간없음'); return !!l && !sAll().some(b => b.leadId === l._id); }));
  // 기존 상담 기록에 체험 예약 더하기
  const L = await pg.evaluate(() => PX.leads.find(x => x.name === '시간없음')._id);
  await pg.click(`[data-act=leadEdit][data-id="${L}"]`); await sleep(150);
  await pg.selectOption('[data-lf=stage]', '체험 PT 예정'); await pg.fill('[data-lf=trialDate]', fut); await pg.fill('[data-lf=time]', '10:00'); await pg.fill('[data-lf=body]', '다시 연락 · 체험 예약');
  await pg.click('[data-act=leadSave]'); await idle(pg);
  T('기존 상담 기록 + 체험 예약', await pg.evaluate(id => sAll().some(b => b.leadId === id && b.time === '10:00' && b.date === addDays(todayISO(), 4)), L));
  // 모바일
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => { m._last = d.message(); d.accept(); });
  await m.goto(B + '/m/index.html'); await m.waitForSelector('#teamPw', { timeout: 20000 }); await m.fill('#teamPw', 'step1PW1'); await m.click('#loginForm .btn');
  await m.waitForFunction(() => window.TEAM && TEAM.pass && !TEAM.busy, null, { timeout: 20000 }); await sleep(1200);
  await m.evaluate(() => leadForm(-1)); await sleep(200);
  T('모바일 상담 추가: 체험 예약 시간 칸', await m.evaluate(() => !!document.querySelector('form [name=time]')));
  await m.evaluate(d => { const f = document.querySelector('form [name=stage]').form; f.full.value = '모바일예약'; f.stage.value = '체험 PT 예정'; f.trialDate.value = d; f.time.value = '07:00'; f.body.value = '아침 체험'; f.requestSubmit(); }, fut);
  await m.waitForFunction(() => people.some(p => p && p.prospect && p.name === '모바일예약'), null, { timeout: 15000 }).catch(() => {}); await sleep(600);
  T('  저장 → 상담 + 체험 예약(본인 담당)', await m.evaluate(() => { const i = people.findIndex(p => p && p.prospect && p.name === '모바일예약'); return i >= 0 && slots.some(b => b.i === i && b.time === '07:00' && b.type === '체험'); }), m._last);
  T('오류 없음', !errs.length, errs);
  console.log('passed', ok, 'failed', bad); await br.close(); process.exit(bad ? 1 : 0);
})();
