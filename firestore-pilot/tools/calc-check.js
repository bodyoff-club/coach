#!/usr/bin/env node
// 새 Calc.gs 를 받은 뒤 실행: 기준 결과(test/calc-golden.json)와 무엇이 달라졌는지 보여줘요.
//   node tools/calc-check.js            → 차이만 보기
//   node tools/calc-check.js --accept   → 지금 결과를 새 기준으로 저장 (계산식 변경이 맞을 때만)
const path = require('path'), fs = require('fs');
const F = path.join(__dirname, '..', 'functions');
const { loadCalc, CONTRACT } = require(path.join(F, 'gasrt', 'calc'));
const S = require(path.join(F, 'test', 'calc-samples.json'));
const gp = path.join(F, 'test', 'calc-golden.json'), G = JSON.parse(fs.readFileSync(gp, 'utf8'));
const L = loadCalc();
console.log('Calc.gs 버전 ' + L.version + ' (지문 ' + L.hash + ') · 기준 ' + G.version + ' (지문 ' + G.hash + ')');
const miss = CONTRACT.filter(k => !(k in L.C)); if (miss.length) { console.log('약속한 이름이 없어요: ' + miss.join(', ')); process.exit(1); }
if (L.usesGasApi) { console.log('Calc.gs 가 Apps Script 전용 기능을 써요. 시험 서버에서 돌릴 수 없어요.'); process.exit(1); }
let n = 0;
const out = S.map((s, i) => {
  const now = JSON.parse(JSON.stringify(L.C.calc(s.r, L.C.P))), old = (G.results[i] || {}).out || {};
  Object.keys(Object.assign({}, old, now)).forEach(k => { if (JSON.stringify(old[k]) !== JSON.stringify(now[k])) { n++; console.log('  [' + s.name + '] ' + k + ': ' + JSON.stringify(old[k]) + ' → ' + JSON.stringify(now[k])); } });
  return { name: s.name, out: now };
});
console.log(n ? '바뀐 값 ' + n + '개' : '기준과 같아요');
if (process.argv.includes('--accept')) { fs.writeFileSync(gp, JSON.stringify({ version: L.version, hash: L.hash, results: out }, null, 1)); console.log('새 기준으로 저장했어요'); }
