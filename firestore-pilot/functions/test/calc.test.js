'use strict';
// 계산 엔진(Calc.gs) 검사: 약속한 이름이 있는지, Apps Script 기능을 쓰지 않는지, 기준 결과(calc-golden.json)와 같은지.
// Calc.gs 를 새로 받아 결과가 달라졌다면: node tools/calc-check.js 로 무엇이 바뀌었는지 보고, 맞으면 --accept 로 기준을 갱신해요.
const test = require('node:test');
const assert = require('node:assert');
const { loadCalc, CONTRACT } = require('../gasrt/calc');
const S = require('./calc-samples.json');
const G = require('./calc-golden.json');
const L = loadCalc();
test('Calc.gs 약속: bogCalc_() 이름들', () => { CONTRACT.forEach(k => assert.ok(k in L.C, k + ' 이(가) 없어요')); assert.ok(L.version, 'BOG_CALC_VERSION_ 가 없어요'); });
test('Calc.gs 는 Apps Script 전용 기능을 쓰지 않아요', () => assert.strictEqual(L.usesGasApi, false));
test('기준 결과와 같아요 (' + G.version + ')', () => {
  S.forEach((s, i) => assert.deepStrictEqual(JSON.parse(JSON.stringify(L.C.calc(s.r, L.C.P))), G.results[i].out, s.name + ' 결과가 달라요 → node tools/calc-check.js'));
});
