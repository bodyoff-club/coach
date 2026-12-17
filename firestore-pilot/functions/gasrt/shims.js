'use strict';
// Apps Script 기본 기능(Utilities·CacheService·PropertiesService·LockService·ContentService 등)을
// Node 에서 같은 모양으로 흉내 내요. .gs 파일을 고치지 않고 그대로 실행하기 위해서예요.
const crypto = require('crypto');

// Apps Script 의 바이트 배열은 -128~127 범위의 숫자 배열이에요
const toSigned = buf => Array.from(buf, b => (b > 127 ? b - 256 : b));
const toBuf = v => (typeof v === 'string' ? Buffer.from(v, 'utf8') : Buffer.from(Array.from(v, b => b & 255)));

function formatDate(date, tz, fmt) {
  const parts = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).forEach(p => { parts[p.type] = p.value; });
  return String(fmt).replace(/yyyy|MM|dd|HH|mm|ss/g, k => ({ yyyy: parts.year, MM: parts.month, dd: parts.day, HH: parts.hour, mm: parts.minute, ss: parts.second })[k]);
}

const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256', SHA_1: 'sha1', MD5: 'md5' },
  Charset: { UTF_8: 'utf8' },
  formatDate,
  getUuid: () => crypto.randomUUID(),
  computeDigest: (alg, value) => toSigned(crypto.createHash(alg).update(toBuf(value)).digest()),
  computeHmacSha256Signature: (value, key) => toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest()),
  base64EncodeWebSafe: v => toBuf(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
  base64Encode: v => toBuf(v).toString('base64'),
  base64DecodeWebSafe: s => toSigned(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, ''), 'base64')),
  base64Decode: s => toSigned(Buffer.from(String(s), 'base64')),
  newBlob: v => {
    const b = toBuf(v);
    return { getBytes: () => toSigned(b), getDataAsString: () => b.toString('utf8') };
  },
  sleep: () => {}
};

// 서버 인스턴스 하나가 살아 있는 동안 유지되는 캐시 (로그인 실패 횟수 등). Apps Script 캐시처럼 만료 시간이 있어요
function makeCache() {
  const m = new Map();
  const live = k => { const e = m.get(k); if (!e) return null; if (e.exp < Date.now()) { m.delete(k); return null; } return e.v; };
  return {
    get: k => live(k),
    getAll: ks => { const o = {}; ks.forEach(k => { const v = live(k); if (v != null) o[k] = v; }); return o; },
    put: (k, v, sec) => { m.set(k, { v: String(v), exp: Date.now() + 1000 * (sec || 600) }); },
    putAll: (o, sec) => { Object.keys(o).forEach(k => m.set(k, { v: String(o[k]), exp: Date.now() + 1000 * (sec || 600) })); },
    remove: k => { m.delete(k); },
    removeAll: ks => { ks.forEach(k => m.delete(k)); }
  };
}
const CACHE = makeCache();

// 스크립트 속성: 요청마다 Firestore 의 meta/props 문서를 읽어 와서 쓰고, 바뀐 값은 저장 때 함께 써요
function makeProps(run) {
  const api = {
    getProperty: k => (k in run.props ? run.props[k] : null),
    getProperties: () => Object.assign({}, run.props),
    setProperty: (k, v) => { run.props[k] = String(v); run.propsDirty[k] = true; return api; },
    setProperties: o => { Object.keys(o).forEach(k => { run.props[k] = String(o[k]); run.propsDirty[k] = true; }); return api; },
    deleteProperty: k => { delete run.props[k]; run.propsDirty[k] = true; return api; }
  };
  return api;
}

// 앱 푸시 보내기 (UrlFetchApp 흉내). .gs 는 결과를 기다리는 방식이라 작은 도우미 프로그램을 잠깐 띄워 동시에 보내요.
//  · 알려진 푸시 서비스 주소만 (그 밖의 주소는 NO_FETCH)
//  · 엔진은 저장 충돌 때 같은 요청을 다시 실행해요 → 같은 주소로 60초 안에 다시 보내면 실제로 보내지 않고 앞 결과를 돌려줘요 (중복 알림 방지)
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//;
const SENT = new Map();   // 주소 → { at, code }
function makeFetch(opts) {
  const sender = (opts && opts.pushSender) || defaultSender;
  const resp = code => ({ getResponseCode: () => code, getContentText: () => '', getHeaders: () => ({}) });
  const fetchAll = reqs => {
    const now = Date.now(); SENT.forEach((v, k) => { if (now - v.at > 60000) SENT.delete(k); });
    const list = reqs.map(r => (typeof r === 'string' ? { url: r } : r));
    list.forEach(r => { if (!PUSH_HOST.test(String(r.url || ''))) throw new Error('NO_FETCH'); });
    const need = [], seen = new Set();
    list.forEach(r => { if (!SENT.has(r.url) && !seen.has(r.url)) { seen.add(r.url); need.push(r); } });
    if (need.length) {
      const codes = sender(need.map(r => ({ url: r.url, headers: r.headers || {} })));
      need.forEach((r, i) => SENT.set(r.url, { at: Date.now(), code: Number(codes[i] && codes[i].code) || 0 }));
    }
    return list.map(r => resp((SENT.get(r.url) || { code: 0 }).code));
  };
  return { fetchAll, fetch: (url, o) => fetchAll([Object.assign({}, o || {}, { url })])[0] };
}
function defaultSender(reqs) {
  const out = require('child_process').execFileSync(process.execPath, [require('path').join(__dirname, 'push-fetch.js')], { input: JSON.stringify(reqs), timeout: 20000, maxBuffer: 1 << 20 });
  return JSON.parse(String(out));
}

function makeGlobals(run, opts) {
  const lock = { waitLock: () => {}, tryLock: () => true, releaseLock: () => {}, hasLock: () => true };   // 동시 저장 보호는 Firestore 트랜잭션이 맡아요
  const text = s => ({ _text: String(s), setMimeType() { return this; }, getContent() { return this._text; } });
  return {
    Utilities,
    CacheService: { getScriptCache: () => CACHE, getUserCache: () => CACHE, getDocumentCache: () => CACHE },
    PropertiesService: { getScriptProperties: () => makeProps(run) },
    LockService: { getScriptLock: () => lock, getUserLock: () => lock, getDocumentLock: () => lock },
    ContentService: { createTextOutput: text, MimeType: { JSON: 'json', TEXT: 'text' } },
    HtmlService: new Proxy({}, { get: () => () => { throw new Error('NO_HTML'); } }),   // 옛 HTML 화면(exec)은 시험 서버에서 쓰지 않아요
    ScriptApp: { getService: () => ({ getUrl: () => opts.selfUrl || '' }) },
    UrlFetchApp: makeFetch(opts),   // 앱 푸시 깨우기 신호만 보낼 수 있어요 (알려진 푸시 서비스 주소만)
    SpreadsheetApp: new Proxy({}, { get: () => () => { throw new Error('NO_SHEETS'); } }),   // 시트는 쓰지 않아요
    Logger: { log: (...a) => { run.logs.push(a.map(String).join(' ')); } },
    console
  };
}

module.exports = { makeGlobals, formatDate, Utilities, CACHE, SENT };
