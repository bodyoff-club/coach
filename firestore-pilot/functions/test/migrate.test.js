'use strict';
// 운영 시트 → Firestore 이전 도구 검사 (가상 데이터만). 에뮬레이터 필요
//  복제본(xlsx) 만들기 → 조사 → 가져오기(테스트 회원 빼기·체험PT → 상담 회원·SECRET 유지) → 검증 → 로그인 유지 → 상담 회원 전환 → 백업 왕복 → 다시 가져오기
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const crypto = require('crypto');
if (!process.env.FIRESTORE_EMULATOR_HOST) { test('에뮬레이터 없음 — 건너뜀', { skip: true }, () => {}); return; }
const M = path.join(__dirname, '..', '..', 'tools', 'migrate');
const ExcelJS = require(path.join(M, 'node_modules', 'exceljs'));
const { initializeApp, getApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { Engine2 } = require('../gasrt/engine2');
const { createCenter } = require('../gasrt/platform');
const { readSource, parseTabs, testCandidates } = require(path.join(M, 'lib'));
const { run } = require(path.join(M, 'import'));
const { verify } = require(path.join(M, 'verify'));
const { backup } = require(path.join(M, 'backup'));

initializeApp({ projectId: 'demo-mig' }, 'mig');
const db = getFirestore(getApp('mig'));
const C = 'migtest', SECRET = 'old-secret-' + 'x'.repeat(40);
const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const dd = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
const XLSX = path.join(tmp, 'copy.xlsx');
const big = '<p>' + '긴 리포트 '.repeat(4400) + '</p>';   // 4만 자 넘는 칸

async function makeWorkbook() {
  const wb = new ExcelJS.Workbook();
  const tab = (name, rows, extraHead) => { const ws = wb.addWorksheet(name); ws.addRow(['id', 'json', 'updatedAt'].concat(extraHead || [])); rows.forEach(([id, o]) => ws.addRow([id, JSON.stringify(o), '2026-12-01T00:00:00Z'].concat(extraHead ? ['보기용', '사본'] : []))); };
  tab('clients', [
    ['c1', { name: '가나다', type: '웰니스러버', owner: 'admin', createdAt: '2026-01-02' }],
    ['c2', { name: '라마바', type: '선수', sport: '테니스', owner: 'step1', createdAt: '2026-03-02' }],
    ['c3', { name: '사아자', type: '웰니스러버', owner: 'staff1', note: '체험 1회 후 고민 중', createdAt: '2026-11-20' }],
    ['c5', { name: '차카타', type: '웰니스러버', owner: 'staff1', createdAt: '2026-12-01' }],
    ['TESTA', { name: '테스트 일반회원', type: '웰니스러버', owner: 'admin', note: '테스트용 가상 회원' }]]);
  const salt = 'abcd1234abcd1234';
  tab('creds', [['c1', { memberNo: '1001', s: salt, h: sha(salt + ':1001:246810'), v: 3, at: '2026-02-01' }], ['TESTA', { memberNo: 'T9001', s: salt, h: sha(salt + ':t9001:111111'), v: 1 }]]);
  tab('트레이닝기록', [['c1_' + dd(-3), { clientId: 'c1', name: '가나다', date: dd(-3), ex: '스쿼트', sets: '3×10', rpe: 7 }], ['c3_' + dd(-20), { clientId: 'c3', name: '사아자', date: dd(-20), ex: '체험 수업' }], ['TESTA_' + dd(-1), { clientId: 'TESTA', date: dd(-1), ex: '테스트' }]], ['고객ID', '고객명']);
  tab('checkins', [['c1_' + dd(-1), { clientId: 'c1', date: dd(-1), sleep: 4, fatigue: 2, stress: 3, by: 'client' }], ['c2_' + dd(-400), { clientId: 'c2', date: dd(-400), sleep: 3, fatigue: 3, stress: 3 }]]);
  tab('assessments', [['a1', { clientId: 'c3', date: dd(-20), items: { sq: 2, pu: 1 }, scores: { mob: 60 } }], ['a2', { clientId: 'c1', date: dd(-30), items: { sq: 3 } }]]);
  tab('results', [['c1', { snap: { date: dd(-30), vo2: 41.2, test: '1.5마일' } }]]);
  tab('reports', [['r1', { clientId: 'c1', date: dd(-30), title: '리포트', html: big }]]);
  tab('기능검사발행', [['c1_a2', { clientId: 'c1', aid: 'a2', at: '2026-11-17' }]]);
  tab('notes', [['n1', { clientId: 'c3', date: dd(-20), text: '상담 메모' }]]);
  tab('msgs', [['m1', { clientId: 'c1', date: dd(-2), text: '무릎이 좀 아파요', reply: '확인했어요' }]]);
  tab('tasks', [['t1', { clientId: 'c1', name: '브릿지', sets: 3, days: [1, 3, 5], start: dd(-10) }]]);
  tab('tlogs', [['t1_' + dd(-1), { clientId: 'c1', taskId: 't1', date: dd(-1), setsDone: 3 }]]);
  tab('pains', [['c1_knee_r', { clientId: 'c1', regionId: 'knee_r', vas: 3, hist: [{ d: dd(-2), v: 3 }] }]]);
  tab('rx', [['x1', { clientId: 'c2', title: '처방', items: [] }]]);
  tab('exercises', [['e1', { name: '스쿼트', cat: '하체' }], ['e2', { name: '플랭크', cat: '코어' }]]);
  tab('settings', [['th', { values: { a: 1 } }], ['app', { url: '' }]]);
  tab('pushsubs', [['ps1', { clientId: 'c1', ep: 'https://fcm.googleapis.com/x', keys: {} }]]);
  await wb.xlsx.writeFile(XLSX);
}

test('운영 시트 복제본 → Firestore 이전 · 검증 · 로그인 유지 · 체험PT 상담 회원 · 백업 왕복', async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  await makeWorkbook();
  // 1) 조사
  const src = await readSource(XLSX), parsed = parseTabs(src);
  assert.strictEqual(parsed.problems.length, 0, JSON.stringify(parsed.problems));
  assert.strictEqual(parsed.cols.training.length, 3, '트레이닝기록 탭 → training');
  assert.strictEqual(parsed.cols.reports[0].o.html.length, big.length, '4만 자 넘는 칸도 잘리지 않음');
  assert.deepStrictEqual(testCandidates(parsed.cols).map(t => t.id), ['TESTA']);
  // 2) 가져오기
  await createCenter(db, C, { name: '바디오프짐', slots: { admin: { name: '대표', pass: 'adminPW12' }, step1: { name: '스탭 1', pass: 'step1PW12' } } });
  const opt = { db, project: 'demo-mig', center: C, sourceData: src, exclude: ['TESTA'], trial: 'staff1', props: { SECRET, VER: 'x', SSID: 'sheet' } };
  const dry = await run(Object.assign({ dry: true }, opt));
  assert.strictEqual(dry.report.trial, 2); assert.strictEqual(dry.counts.clients, 4); assert.strictEqual(dry.counts.leads, 2);
  const r = await run(opt);
  assert.ok(r.ok); assert.strictEqual(r.excluded.clients, 1); assert.strictEqual(r.excluded.training, 1); assert.strictEqual(r.excluded.creds, 1);
  // 3) 검증
  const v = await verify({ db, center: C, sourceData: src, exclude: ['TESTA'], trial: 'staff1' });
  assert.ok(v.ok, JSON.stringify(v));
  assert.strictEqual(v.session, '기존 로그인 유지됨');
  // 4) 서버로: 회원 로그인(기존 회원번호·비밀번호) · 기록 연결
  const eng = new Engine2(db, { center: C, gasDir: path.join(__dirname, '..', 'gas'), slotPasses: { admin: 'adminPW12', step1: 'step1PW12' } });
  const call = async b => JSON.parse((await eng.handle(JSON.stringify(b))).result);
  const lg = await call({ op: 'login', memberNo: '1001', pw: '246810' });
  assert.ok(lg.ok && lg.session, '기존 비밀번호로 로그인 ' + JSON.stringify(lg));
  const view = await call({ op: 'view', token: lg.session });
  assert.ok(view.ok !== false, JSON.stringify(view).slice(0, 200));
  assert.ok((await call({ op: 'login', memberNo: 'T9001', pw: '111111' })).ok === false, '테스트 회원은 옮기지 않음');
  const adm = await call({ as: 'coach', pass: 'adminPW12', op: 'tall', full: true });
  const lead = adm.leads.find(l => l.fromClient === 'c3');
  assert.ok(lead && lead.owner === 'admin' && !lead.clientId, '체험PT 회원 → 대표의 상담 회원');
  assert.ok(adm.all.data.clients.find(c => c._id === 'c3').heldAsLead, '회원 문서는 남고 상담 회원 표시');
  const st1 = await call({ as: 'coach', pass: 'step1PW12', op: 'tall', full: true });
  assert.deepStrictEqual(st1.all.data.clients.map(c => c._id), ['c2'], '강사는 본인 회원만');
  // 5) 상담 회원 → 정식 전환: 같은 회원 ID 로 예전 기록 그대로
  const cv = await call({ as: 'coach', pass: 'adminPW12', op: 'tconvert', id: lead._id, owner: 'step1' });
  assert.strictEqual(cv.clientId, 'c3', JSON.stringify(cv));
  const st1b = await call({ as: 'coach', pass: 'step1PW12', op: 'tall', full: true });
  const c3 = st1b.all.data.clients.find(c => c._id === 'c3');
  assert.ok(c3 && !c3.heldAsLead && c3.owner === 'step1');
  assert.ok(st1b.all.data.assessments.some(a => a.clientId === 'c3') && st1b.all.data.notes.some(n => n.clientId === 'c3'), '측정·메모 이어짐');
  // 6) 백업(운영 시트 형식) → 다시 읽기 왕복
  const b = await backup({ db, center: C, out: tmp });
  const back = parseTabs(await readSource(b.file));
  assert.strictEqual(back.problems.length, 0);
  assert.strictEqual(back.cols.reports[0].o.html.length, big.length);
  assert.strictEqual(back.cols.training.length, 2); assert.strictEqual(back.cols.clients.length, 4);
  // 7) 최종 전환 직전 다시 가져오기(--wipe): 변경분 반영, 센터 비밀번호 유지
  const r2 = await run(Object.assign({}, opt, { wipe: true }));
  assert.ok(r2.ok);
  const v2 = await verify({ db, center: C, sourceData: src, exclude: ['TESTA'], trial: 'staff1' });
  assert.ok(v2.ok, JSON.stringify(v2.bad));
  await assert.rejects(run(opt), /이미 데이터/);
});
