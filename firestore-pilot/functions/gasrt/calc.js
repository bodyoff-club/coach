'use strict';
// 계산 엔진(Calc.gs)만 따로 불러요. 외부 전문가가 Apps Script 에서 고친 Calc.gs 를 그대로 덮어쓰면 돼요.
// 약속(이 이름들이 있어야 해요): bogCalc_() → { calc, P, RUN_TESTS, RUN_LV, runRate, runFmtTime }, BOG_CALC_VERSION_
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const CONTRACT = ['calc', 'P', 'RUN_TESTS', 'RUN_LV', 'runRate', 'runFmtTime'];
const GAS_APIS = /\b(SpreadsheetApp|CacheService|PropertiesService|LockService|UrlFetchApp|DriveApp|MailApp|HtmlService|ScriptApp)\b/;
function loadCalc(file = path.join(__dirname, '..', 'gas', 'Calc.gs')) {
  const src = fs.readFileSync(file, 'utf8');
  const ctx = vm.createContext({ console });
  new vm.Script(src, { filename: 'Calc.gs' }).runInContext(ctx);
  const C = vm.runInContext('bogCalc_()', ctx);
  return { C, version: vm.runInContext("typeof BOG_CALC_VERSION_ !== 'undefined' ? BOG_CALC_VERSION_ : ''", ctx), hash: crypto.createHash('sha256').update(src).digest('hex').slice(0, 12), usesGasApi: GAS_APIS.test(src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')) };
}
module.exports = { loadCalc, CONTRACT };
