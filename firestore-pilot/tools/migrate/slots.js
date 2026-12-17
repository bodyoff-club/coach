'use strict';
// 운영 Code.gs 의 강사 자리(SLOTS)·앱 푸시(PUSH) 설정 → 새 센터용 slots.json·push.json (맥에서만, 비밀번호는 화면에 출력하지 않아요)
//   node slots.js --code ~/bodyoff-migrate/Code.gs --source ~/bodyoff-migrate/<사본>.xlsx [--trial staff1] [--out ~/bodyoff-migrate]
// 규칙 (12-17 진우님)
//   · 지금 쓰는 강사 계정(사용 on + 비밀번호 설정됨)만 비밀번호 그대로 유지
//   · 비어 있는 계정(꺼짐·비밀번호 없음·안내 문구 그대로·앞 자리와 같은 비밀번호)은 비활성. 대표가 나중에 TEAM 설정에서 비밀번호를 정하면 열려요
//   · 체험PT 자리(--trial)는 만들지 않아요 (그 회원들은 대표 상담 회원으로 옮겨져요)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { readSource, parseTabs } = require('./lib');

const args = process.argv.slice(2), opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const codeF = opt('--code'), src = opt('--source'), trial = opt('--trial') || 'staff1', out = opt('--out') || path.dirname(codeF || '.');

function block(code, name, open, close) {
  const i = code.indexOf('const ' + name + ' = ' + open); if (i < 0) return null;
  let d = 0, j = code.indexOf(open, i);
  for (let k = j; k < code.length; k++) { if (code[k] === open) d++; else if (code[k] === close && --d === 0) return code.slice(j, k + 1); }
  return null;
}
const evalObj = t => vm.runInNewContext('(' + t + ')', {}, { timeout: 1000 });

function plan(code, owners) {
  const SLOTS = evalObj(block(code, 'SLOTS', '{', '}'));
  const ORDER = evalObj(block(code, 'SLOT_ORDER', '[', ']') || '[]');
  const PUSH = evalObj(block(code, 'PUSH', '{', '}') || '{}');
  const keys = Object.keys(SLOTS);
  const seen = new Set(), rows = [], slots = {};
  const order = ORDER.concat(keys.filter(k => ORDER.indexOf(k) < 0));
  order.forEach(k => {
    const s = SLOTS[k]; if (!s) return;
    const pass = typeof s.pass === 'string' ? s.pass : '';
    let why = '';
    if (k === trial) why = '체험PT 자리 → 만들지 않음';
    else if (s.on !== true) why = '꺼진 계정';
    else if (pass.length < 4 || pass === '여기에-비밀번호-입력') why = '비밀번호 없음';
    else if (seen.has(pass)) why = '앞 자리와 같은 비밀번호';
    const keep = !why;
    if (s.on === true && pass.length >= 4) seen.add(pass);
    rows.push({ slot: k, name: String(s.name || k), keep, why, members: owners[k] || 0 });
    if (k !== trial) slots[k] = keep ? { name: String(s.name || k), pass } : { name: String(s.name || k), on: false };
  });
  const push = { on: PUSH.on === true, subject: /example\.com/.test(String(PUSH.subject || '')) ? '' : String(PUSH.subject || ''), dailyHour: null };
  return { rows, slots, push };
}

async function main() {
  if (!codeF) { console.error('사용법: node slots.js --code <운영 Code.gs> --source <사본 xlsx> [--trial staff1] [--out 폴더]'); process.exit(1); }
  const code = fs.readFileSync(codeF, 'utf8');
  const owners = {};
  if (src) {
    const { cols } = parseTabs(await readSource(src));
    (cols.clients || []).forEach(r => { const o = String((r.o && r.o.owner) || 'admin'); owners[o] = (owners[o] || 0) + 1; });
  }
  const p = plan(code, owners);
  console.log('자리      이름        담당 회원  결과');
  p.rows.forEach(r => console.log(r.slot.padEnd(9), r.name.padEnd(10), String(r.members).padStart(6) + '명  ', r.keep ? '유지 (비밀번호 그대로)' : '비활성 · ' + r.why));
  const lost = p.rows.filter(r => !r.keep && r.slot !== trial && r.members > 0);
  if (lost.length) console.log('\n⚠ 비활성인데 담당 회원이 있는 자리: ' + lost.map(r => r.slot + '(' + r.members + '명)').join(', ') + ' → 이전 전에 알려 주세요');
  if (!p.slots.admin || !p.rows.find(r => r.slot === 'admin' && r.keep)) { console.error('\n대표(admin) 비밀번호를 찾지 못했어요'); process.exit(1); }
  fs.writeFileSync(path.join(out, 'slots.json'), JSON.stringify(p.slots, null, 2), { mode: 0o600 });
  fs.writeFileSync(path.join(out, 'push.json'), JSON.stringify(p.push, null, 2), { mode: 0o600 });
  console.log('\n만든 파일: ' + path.join(out, 'slots.json') + ' (비밀번호 포함, 이 맥에만), ' + path.join(out, 'push.json'));
  console.log('앱 푸시: ' + (p.push.on ? '켜짐' : '꺼짐') + ' · 발신 연락처 ' + (p.push.subject ? '있음' : '없음(직접 입력 필요)') + ' · 매일 보내는 시각 dailyHour 는 비어 있어요 (정해지면 숫자로)');
}
if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { plan, block };
