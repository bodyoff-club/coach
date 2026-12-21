// [12-18 진우님] 수강권 삭제(대표만·사유·연결 수업 경고 후 미연결 처리·이력) + 수강권 없는 회원 수동 종료(closed) — PC·모바일 같은 상태 계산
//  실행: PLATFORM=1 PROJ=demo-del<새 이름> node tools/e2e/server.js hosting/out/team & → node tools/e2e/pass-del.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + m + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const api = async (req, pass = 'adminPW1') => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
(async () => {
  for (let i = 0; i < 40; i++) { if (JSON.parse(await (await fetch(B + '/seed')).text())) break; await new Promise(r => setTimeout(r, 500)); }
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } }); pg.on('pageerror', e => errs.push(e.message)); pg.on('dialog', d => d.accept());
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1200);
  await pg.click('.slottabs [data-v=all]'); await pg.waitForTimeout(200);
  const cnt = async f => { await pg.selectOption('#listType', f); await pg.waitForTimeout(150); return pg.locator('#listTbl tr.click').count(); };
  const live0 = await cnt('진행중'), end0 = await cnt('종료'); await pg.selectOption('#listType', '');
  // PC: p03 수강권 a (차감 3회, 다른 수강권 없음) 삭제
  await pg.click('#tabs [data-v=pass]'); await pg.waitForTimeout(300);
  await pg.click('tr.click[data-act=phOpen][data-id=p03]'); await pg.click('#phDetail [data-act=passOpen]'); await pg.waitForSelector('text=전체 잔여');
  ok(await pg.locator('[data-act=passDel]').count() === 1, 'PC 대표: 삭제 버튼 보임');
  await pg.click('[data-act=passDel]'); await pg.waitForSelector('text=수강권 삭제');
  ok((await pg.textContent('main')).includes('차감된 수업 3건'), 'PC: 삭제 전 연결 수업 3건 미리 보여줌');
  await pg.click('.panel [data-act=pfSave]'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => PF && PF.kind === 'del'), 'PC: 사유 없으면 진행 안 함');
  await pg.fill('[data-pf=reason]', '횟수 잘못 입력'); await pg.click('.panel [data-act=pfSave]'); await pg.waitForTimeout(1200);
  ok((await pg.textContent('main')).includes('연결 수업 3건 미연결로 두고 삭제'), 'PC: 서버 확인 → 건수 경고·재확인 버튼');
  ok((await api({ op: 'tall', full: true })).passes.some(p => p._id === 'PPp03a'), 'PC: 재확인 전에는 지우지 않음');
  await pg.click('.panel [data-act=pfSave]'); await pg.waitForTimeout(1500);
  const A1 = await api({ op: 'tall', full: true });
  ok(!A1.passes.some(p => p._id === 'PPp03a'), 'PC: 삭제됨');
  ok(A1.all.data.training.filter(t => t.clientId === 'p03' && t.kind).every(t => !t.passId && t.unlinked && t.unlinked.from === 'PPp03a'), 'PC: 연결 수업은 연결만 해제하고 미연결 표시');
  const nt = A1.notices.find(x => x.kind === '수강권 삭제' && x.passId === 'PPp03a');
  ok(nt && nt.reason === '횟수 잘못 입력' && nt.by === 'admin' && nt.pass && nt.lessons.length === 3, 'PC: 삭제 이력(사유·삭제자·원본·수업)');
  ok(await pg.evaluate(() => !PX.passes.some(p => p._id === 'PPp03a') && passesOf('p03').length === 0), 'PC: 화면 메모리도 바로 갱신');
  ok(/미연결 수업 3건/.test(await pg.textContent('main')) && (await pg.textContent('main')).includes('수기 조정'), 'PC: 수강권 화면에 미연결 수업 3건 + 수기 조정 안내');
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(300);
  ok(await cnt('진행중') === live0 - 1, 'PC: 진행중 카운트 -1 즉시');
  ok(await cnt('종료') === end0, 'PC: 종료 카운트 그대로 (수강권 없음 = 미등록)');
  await pg.selectOption('#listType', ''); await pg.fill('#listQ', '가상 회원 03'); await pg.waitForTimeout(150);
  ok((await pg.textContent('#listTbl')).includes('미등록'), 'PC: p03 배지 = 미등록');
  // PC: 수동 종료 (p03, 수강권 없음)
  await pg.click('#listTbl tr.click'); await pg.waitForTimeout(500);
  await pg.click('[data-act=editInfo]'); await pg.check('[data-d="edit.closed"]'); await pg.click('[data-act=saveInfo]'); await pg.waitForTimeout(1200);
  const c3 = (await api({ op: 'tall', full: true })).all.data.clients.find(c => c._id === 'p03');
  ok(c3.closed && c3.closed.date && c3.closed.by === 'admin' && c3.name === '가상 회원 03' && c3.owner === 'step1', 'PC: closed {date, by} 저장, 다른 칸 그대로', c3.closed);
  await pg.click('#tabs [data-v=list]'); await pg.waitForTimeout(300); await pg.fill('#listQ', ''); await pg.waitForTimeout(100);
  ok(await cnt('종료') === end0 + 1, 'PC: 수동 종료 → 종료 카운트 +1');
  ok((await pg.textContent('#listTbl')).includes('종료 · 수강권 없음'), 'PC: 배지 종료 · 수강권 없음');
  // 모바일: 같은 회원 상태·배지, 체크 해제 저장
  const m = await br.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  const ms = await m.evaluate(() => { const i = people.findIndex(x => x && x._id === 'p03'), j = people.findIndex(x => x && x._id === 'p10'); return { s3: memberPassState(i), t3: passTag(i), s10: memberPassState(j), i }; });
  ok(ms.s3 === 'ended' && ms.t3.includes('종료 · 수강권 없음'), '모바일: p03 = 종료 · 수강권 없음 (PC 와 같음)', ms);
  ok(ms.s10 === 'unregistered', '모바일: 수강권 없는 일반 회원 = 미등록 그대로');
  const pcEnded = await pg.evaluate(() => D.clients.filter(c => !c.heldAsLead && memberState(c) === '종료').map(c => c._id).sort());
  const mEnded = await m.evaluate(() => ids.filter(i => memberPassState(i) === 'ended').map(i => people[i]._id).sort());
  ok(JSON.stringify(pcEnded) === JSON.stringify(mEnded), 'PC·모바일 종료 회원 목록 같음', [pcEnded.length, mEnded.length]);
  await m.evaluate(i => editInfo(i), ms.i); await m.waitForSelector('form input[name=closed]');
  ok(await m.isChecked('form input[name=closed]'), '모바일: 정보 수정에 수동 종료 체크 표시');
  await m.uncheck('form input[name=closed]'); await m.click('form button.btn'); await m.waitForTimeout(1500);
  const c3b = (await api({ op: 'tall', full: true })).all.data.clients.find(c => c._id === 'p03');
  ok(!c3b.closed && c3b.name === '가상 회원 03', '모바일: 체크 해제 → closed 지움');
  // 모바일: 삭제 (p12 b, 연결 수업 없음) + 강사 화면 버튼 없음
  await m.evaluate(() => { const i = people.findIndex(x => x && x._id === 'p12'); info(i); }); await m.waitForTimeout(400);
  ok(await m.locator('button', { hasText: '삭제' }).count() >= 1, '모바일 대표: 수강권 카드에 삭제');
  await m.evaluate(() => { const i = people.findIndex(x => x && x._id === 'p12'); passDel(i, 'PPp12b'); });
  await m.fill('#passDelForm input[name=reason]', '중복 등록'); await m.click('#passDelForm button'); await m.waitForTimeout(1500);
  ok(!(await api({ op: 'tall', full: true })).passes.some(p => p._id === 'PPp12b'), '모바일: 삭제됨');
  // 모바일: 차감 수업 있는 수강권 (p08 a, 2회) → 경고·건수 → 재확인 뒤 삭제
  await m.evaluate(() => { const i = people.findIndex(x => x && x._id === 'p08'); passDel(i, 'PPp08a'); });
  await m.fill('#passDelForm input[name=reason]', '잘못 등록'); await m.click('#passDelForm button'); await m.waitForTimeout(1500);
  ok((await m.textContent('#passDelForm button')).includes('2건 미연결로 두고 삭제') && (await api({ op: 'tall', full: true })).passes.some(p => p._id === 'PPp08a'), '모바일: 연결 수업 2건 경고, 아직 안 지움');
  await m.click('#passDelForm button'); await m.waitForTimeout(1500);
  ok(!(await api({ op: 'tall', full: true })).passes.some(p => p._id === 'PPp08a'), '모바일: 재확인 뒤 삭제');
  const s = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  await s.goto(B + '/pc/index.html'); await s.fill('#pw', 'step1PW1'); await s.click('[data-act=login]'); await s.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); await s.waitForTimeout(800);
  await s.click('#tabs [data-v=pass]'); await s.waitForTimeout(300); await s.click('tr.click[data-act=phOpen] >> nth=0'); await s.click('#phDetail [data-act=passOpen]'); await s.waitForSelector('text=전체 잔여');
  ok(await s.locator('[data-act=passDel]').count() === 0, 'PC 강사: 삭제 버튼 없음');
  ok((await api({ op: 'tpass', act: 'del', clientId: 'p08', id: 'PPp08b', reason: '정리' }, 'step1PW1')).error === 'FORBIDDEN', '강사: 서버도 거절');
  ok(errs.length === 0, '오류 없음', errs);
  console.log('passed', n - bad, 'failed', bad); await br.close(); if (bad) process.exitCode = 1;
})();
