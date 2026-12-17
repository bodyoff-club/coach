'use strict';
// 앱 푸시 키(VAPID) 새로 만들기 — 운영 Apps Script 에는 키가 없어서(푸시를 한 번도 켜지 않음) 새 서버용으로 처음 만들어요.
//   node vapid.js ~/bodyoff-migrate/props.json
// props.json 에 VAPID_PUBLIC·VAPID_PRIVATE 가 비어 있을 때만 채워요 (이미 있으면 그대로 둬요). 값은 화면에 출력하지 않아요.
// 형식은 Code.gs pushSetup 과 같아요: 개인키 32바이트·공개키 65바이트(압축 안 함), base64url
const fs = require('fs');
const crypto = require('crypto');

function makeKeys() {
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  let d = ec.getPrivateKey(); if (d.length < 32) d = Buffer.concat([Buffer.alloc(32 - d.length), d]);
  return { VAPID_PRIVATE: d.toString('base64url'), VAPID_PUBLIC: ec.getPublicKey().toString('base64url') };
}
function fill(o) {
  if (o.VAPID_PUBLIC && o.VAPID_PRIVATE) return { o, made: false };
  return { o: Object.assign({}, o, makeKeys()), made: true };
}
if (require.main === module) {
  const f = process.argv[2];
  if (!f) { console.error('사용법: node vapid.js <props.json>'); process.exit(1); }
  const r = fill(JSON.parse(fs.readFileSync(f, 'utf8')));
  if (!r.made) { console.log('이미 키가 있어요. 그대로 둬요.'); process.exit(0); }
  fs.writeFileSync(f, JSON.stringify(r.o, null, 2), { mode: 0o600 }); fs.chmodSync(f, 0o600);
  console.log('앱 푸시 키를 새로 만들어 ' + f + ' 에 넣었어요 (값은 출력하지 않아요). SECRET ' + (r.o.SECRET ? '있음' : '없음'));
}
module.exports = { makeKeys, fill };
