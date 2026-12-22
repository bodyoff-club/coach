// 고객 생년월일 (12-20): PC 새 고객·회원 정보 수정 + 모바일 회원 추가·수정 — 생년월일(선택) → 만 나이 자동 계산·저장, 나이만 있는 기존 고객 호환
// 사용: PROJ=demo-dob<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-dob.js
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090';
let ok = 0, bad = 0; const t = (name, c, extra) => { if (c) ok++; else bad++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + name + (c ? '' : ' ' + JSON.stringify(extra))); };
const ageOf = (dob, ref) => Number(ref.slice(0, 4)) - Number(dob.slice(0, 4)) - (ref.slice(5) < dob.slice(5) ? 1 : 0);
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  pg.on('dialog', d => d.accept());
  const login = async () => { await pg.goto(B + '/pc/index.html'); await pg.waitForSelector('#pw, table.grid tbody tr.click', { timeout: 20000 }); if (await pg.locator('#pw').count()) { await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]'); } await pg.waitForSelector('table.grid tbody tr.click', { timeout: 20000 }); };
  await login();
  const td = await pg.evaluate(() => todayISO());
  const cl = name => pg.evaluate(n => { const c = D.clients.find(x => x.name === n); return c ? { id: c._id, dob: c.dob, age: c.age } : null; }, name);
  // 1. 새 고객: 생년월일 → 나이 자동(읽기 전용) → 저장
  await pg.click('[data-act=toggleAdd]'); await pg.waitForSelector('[data-d="newC.dob"]');
  t('PC 새 고객: 생년월일 칸 (선택)', await pg.locator('[data-d="newC.dob"]').count() === 1 && !(await pg.$eval('[data-d="newC.dob"]', e => e.required)));
  await pg.fill('[data-d="newC.name"]', '생일테스트'); await pg.fill('[data-d="newC.dob"]', '1990-03-15');
  const a1 = await pg.$eval('[data-agefor=newC]', e => ({ v: e.value, ro: e.readOnly }));
  t('생년월일 넣으면 나이 자동·읽기 전용', a1.v === String(ageOf('1990-03-15', td)) && a1.ro, a1);
  t('입력 중 포커스 유지', await pg.evaluate(() => document.activeElement && document.activeElement.dataset.d === 'newC.dob'));
  await pg.click('[data-act=addClient]'); await pg.waitForSelector('text=추가했어요');
  let c = await cl('생일테스트');
  t('저장: dob·age 같이', c && c.dob === '1990-03-15' && c.age === ageOf('1990-03-15', td), c);
  t('상세 머리 나이 표시', (await pg.locator('.muted', { hasText: ageOf('1990-03-15', td) + '세' }).count()) > 0);
  // 2. 생년월일 없이 나이만 (기존 흐름)
  await pg.click('#tabs [data-v=list]').catch(() => {}); await pg.click('[data-act=toggleAdd]'); await pg.waitForSelector('[data-d="newC.name"]');
  await pg.fill('[data-d="newC.name"]', '나이만'); await pg.fill('[data-d="newC.age"]', '41');
  t('생년월일 없으면 나이 직접 입력 가능', !(await pg.$eval('[data-agefor=newC]', e => e.readOnly)));
  await pg.click('[data-act=addClient]'); await pg.waitForSelector('text=추가했어요');
  c = await cl('나이만'); t('나이만 저장 (dob 없음)', c && c.age === 41 && !c.dob, c);
  // 3. 회원 정보 수정: 나이만 있는 고객 → 그대로 저장해도 안 깨짐
  await pg.click('[data-act=editInfo]'); await pg.waitForSelector('[data-d="edit.dob"]'); await pg.waitForSelector('[data-d="edit.dob"]');
  t('수정 화면: 생년월일 빈칸·기존 나이 41', await pg.$eval('[data-d="edit.dob"]', e => e.value) === '' && await pg.$eval('[data-agefor=edit]', e => e.value) === '41');
  await pg.fill('[data-d="edit.note"]', '메모'); await pg.click('[data-act=saveInfo]'); await pg.waitForSelector('[data-act=saveInfo]', { state: 'detached' }); await pg.waitForTimeout(300);
  c = await cl('나이만'); t('나이만 고객 수정 후 나이 유지', c.age === 41 && !c.dob, c);
  // 생년월일 추가 → 나이 자동 갱신
  await pg.click('[data-act=editInfo]'); await pg.waitForSelector('[data-d="edit.dob"]'); await pg.fill('[data-d="edit.dob"]', '2010-12-31');
  await pg.click('[data-act=saveInfo]'); await pg.waitForSelector('[data-act=saveInfo]', { state: 'detached' }); await pg.waitForTimeout(300);
  c = await cl('나이만'); t('수정: 생년월일 추가 → 나이 다시 계산', c.dob === '2010-12-31' && c.age === ageOf('2010-12-31', td), c);
  // 미래 날짜 거부
  await pg.click('[data-act=editInfo]'); await pg.waitForSelector('[data-d="edit.dob"]'); await pg.evaluate(() => { drafts.edit.dob = '2999-01-01'; }); await pg.click('[data-act=saveInfo]');
  t('미래 생년월일 거부', await pg.locator('text=생년월일을 확인해 주세요').count() > 0);
  // 생년월일 지우기 → 나이 직접 입력 값으로
  await pg.fill('[data-d="edit.dob"]', ''); await pg.evaluate(() => { drafts.edit.dob = ''; });
  t('생년월일 지우면 나이 칸 다시 입력 가능', !(await pg.$eval('[data-agefor=edit]', e => e.readOnly)));
  await pg.fill('[data-d="edit.age"]', '15'); await pg.click('[data-act=saveInfo]'); await pg.waitForSelector('[data-act=saveInfo]', { state: 'detached' }); await pg.waitForTimeout(300);
  c = await cl('나이만'); t('생년월일 지움 → dob 빈값·나이 15', !c.dob && c.age === 15, c);
  // 새로고침 뒤 서버 값
  await login(); c = await cl('생일테스트'); t('새로고침 뒤 서버 값 유지', c && c.dob === '1990-03-15', c);
  // 4. 모바일: 회원 정보 수정
  const mp = await br.newPage({ viewport: { width: 420, height: 900 } }); mp.on('pageerror', e => errs.push(e.message)); mp.on('dialog', d => d.accept());
  await mp.goto(B + '/m/index.html'); await mp.fill('#teamPw', 'adminPW1'); await mp.click('#loginForm button');
  await mp.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await mp.waitForTimeout(500);
  const i = await mp.evaluate(() => people.findIndex(p => p.name === '나이만'));
  await mp.evaluate(i => { openMember(i); editInfo(i); }, i); await mp.waitForSelector('#dobAge', { state: 'attached' });
  t('모바일 수정: 아래 설명 없음(12-22 진우님)', (await mp.textContent('#dobAge')) === '', await mp.textContent('#dobAge'));
  await mp.fill('dialog[open] input[name=dob]', '1985-07-01');
  t('모바일: 날짜 넣어도 아래 줄 없음(나이는 저장 때 계산)', (await mp.textContent('#dobAge')) === '', await mp.textContent('#dobAge'));
  await mp.click('dialog[open] form button.btn'); await mp.waitForTimeout(1500);
  await login(); c = await cl('나이만'); t('모바일 저장 → dob·age 같이', c.dob === '1985-07-01' && c.age === ageOf('1985-07-01', td), c);
  // 모바일 회원 추가 (생년월일 없이)
  await mp.evaluate(() => editInfo(-1)); await mp.waitForSelector('#dobAge', { state: 'attached' });
  t("모바일 추가: 라벨 '생년월일 (선택)'", /생년월일 \(선택\)/.test(await mp.evaluate(() => sheet.querySelector('input[name=dob]').closest('label').textContent)));
  await mp.fill('dialog[open] input[name=name]', '모바일새회원'); await mp.click('dialog[open] form button.btn'); await mp.waitForTimeout(1500);
  await login(); c = await cl('모바일새회원'); t('모바일 추가: 생년월일 없이도 추가', c && !c.dob && c.age == null, c);
  t('화면 오류 없음', !errs.length, errs);
  console.log(`\n${ok} ok / ${bad} fail`); await br.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
