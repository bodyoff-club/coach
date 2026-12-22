'use strict';
// [12-22] 시합 공통 계산(team/shared/comp.js): D-day·상태·다음 시합, 그리고 PC·모바일에 같은 코드가 들어 있는지
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..', '..', '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
const block = f => { const s = rd(f), m = /\/\* COMP BEGIN[\s\S]*?\/\* COMP END \*\//.exec(s); return m ? m[0].split('\n').map(x => x.trim()).join('\n') : ''; };
const COMP = new Function(rd('team/shared/comp.js') + '\nreturn COMP;')();
const m = (start, end, x) => Object.assign({ name: 'n', start, end: end || start, status: '예정', level: '일반 시합' }, x);
test('D-day: 전·당일·진행 중·종료, 날짜가 바뀌면 자동으로', () => {
  const one = m('2027-01-05'), two = m('2027-01-05', '2027-01-07');
  assert.deepStrictEqual(['2026-12-29', '2027-01-02', '2027-01-04', '2027-01-05', '2027-01-06'].map(d => COMP.dday(one, d)), ['D-7', 'D-3', 'D-1', '오늘 시합', '']);
  assert.deepStrictEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'].map(d => COMP.dday(two, d)), ['D-1', '시합 진행 중', '시합 진행 중', '시합 진행 중', '']);
  assert.deepStrictEqual(['2027-01-04', '2027-01-06', '2027-01-08'].map(d => COMP.state(two, d)), ['예정', '진행 중', '결과 미기록']);
});
test('한국 시간 기준 (UTC 15시에 날짜가 바뀜)', () => {
  const real = Date.now; try { Date.now = () => Date.parse('2027-01-04T14:59:00Z'); assert.strictEqual(COMP.dday(m('2027-01-05')), 'D-1'); Date.now = () => Date.parse('2027-01-04T15:00:00Z'); assert.strictEqual(COMP.dday(m('2027-01-05')), '오늘 시합'); } finally { Date.now = real; }
});
test('다음 시합: 취소·완료·끝난 시합 제외, 진행 중 먼저, 같은 날은 주요 먼저', () => {
  const t = '2027-01-05', L = [m('2027-01-02', '', { name: '끝' }), m('2027-01-05', '', { name: '취소', status: '취소' }), m('2027-01-05', '', { name: '완료', status: '완료' }), m('2027-01-08', '', { name: '일반' }), m('2027-01-08', '', { name: '주요', level: '주요 시합' }), m('2027-01-04', '2027-01-06', { name: '진행' })];
  assert.deepStrictEqual(COMP.upcoming(L, t).map(x => x.name), ['진행', '주요', '일반']);
  assert.deepStrictEqual(COMP.missing(L, t).map(x => x.name), ['끝']); assert.deepStrictEqual(COMP.past(L, t).map(x => x.name).sort(), ['끝', '완료', '취소']);
});
test('7일 안 · 임박 안내(작성 날짜 기준 D-7~D-1) · 스케줄 날짜 · 검색', () => {
  const a = m('2027-01-12', '2027-01-13', { name: '동계 테니스', place: '올림픽 공원' });
  assert.strictEqual(COMP.within([a], 7, '2027-01-05').length, 1); assert.strictEqual(COMP.within([a], 7, '2027-01-04').length, 0); assert.strictEqual(COMP.within([a], 14, '2027-01-04').length, 1);
  assert.deepStrictEqual(['2027-01-04', '2027-01-05', '2027-01-11', '2027-01-12'].map(d => COMP.soon([a], d).length), [0, 1, 1, 0]);
  assert.deepStrictEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'].map(d => COMP.on([a], d).length), [0, 1, 1, 0]); assert.strictEqual(COMP.on([Object.assign({}, a, { status: '취소' })], '2027-01-12').length, 0);
  assert.ok(COMP.hit(a, '올림픽공원') && COMP.hit(a, '테니스') && !COMP.hit(a, '') && !COMP.hit(a, '축구'));
});
test('원본 = PC = 모바일(원본·빌드 결과)', () => { const s = block('team/shared/comp.js'); assert.ok(s); for (const f of ['team/public/pc/index.html', 'team/m-src/team.js', 'team/public/m/team.js']) assert.strictEqual(block(f), s, f); });
test('날짜 수정: 시작일을 옮기면 종료일도 같은 기간만큼', () => {
  assert.strictEqual(COMP.moveEnd('2026-12-31', '2026-12-29', COMP.span('2026-12-27', '2026-12-29')), '2027-01-02');
  assert.strictEqual(COMP.moveEnd('2026-12-20', '2026-12-29', 2), '2026-12-22');
  assert.strictEqual(COMP.moveEnd('2026-12-31', '', null), ''); assert.strictEqual(COMP.moveEnd('0002-12-31', '2026-12-29', 2), '2026-12-29'); assert.strictEqual(COMP.span('2026-12-27', '2026-12-26'), null);
});
