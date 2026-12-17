'use strict';
// 앱 푸시 보내기 도우미 (따로 실행되는 작은 프로그램)
// .gs 의 UrlFetchApp.fetchAll 은 '기다렸다가 결과를 받는' 방식이라, 엔진이 이 프로그램을 잠깐 띄워 요청을 동시에 보내고 결과 코드만 받아요.
// 입력(stdin): [{ url, headers }]  출력(stdout): [{ code }]  (본문 없는 '깨우기 신호'만 보내요. 알림 문구는 회원 폰이 pmsg 로 가져가요)
const https = require('https');
let raw = '';
process.stdin.on('data', d => { raw += d; });
process.stdin.on('end', async () => {
  let reqs = [];
  try { reqs = JSON.parse(raw); } catch (e) { reqs = []; }
  const one = r => new Promise(res => {
    let u; try { u = new URL(r.url); } catch (e) { res({ code: 0 }); return; }
    const req = https.request({ method: 'POST', hostname: u.hostname, path: u.pathname + u.search, headers: Object.assign({ 'Content-Length': '0' }, r.headers || {}), timeout: 10000 }, resp => {
      resp.resume(); resp.on('end', () => res({ code: resp.statusCode || 0 }));
    });
    req.on('timeout', () => req.destroy(new Error('TIMEOUT')));
    req.on('error', () => res({ code: 0 }));
    req.end();
  });
  const out = await Promise.all(reqs.map(one));
  process.stdout.write(JSON.stringify(out));
});
