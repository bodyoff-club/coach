'use strict';
// [멀티센터] 센터·플랫폼 설정 관리 (코드 배포 없이 Firestore 문서만 만들어요)
//   에뮬레이터: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node tools/center.js <프로젝트ID> <명령> …
//   실제 프로젝트(개발용만): gcloud 로그인된 맥에서 GOOGLE_CLOUD_PROJECT 없이 그대로 실행
//   명령
//     config  '<JSON>'                         플랫폼 설정 합치기 { serviceName, urls:{team,club}, defaultCenter, hosts:{도메인:센터}, moved:{옛도메인:{to,note}} }
//     create  <센터ID> <slots.json> [센터명] [--legacy] [--push push.json]
//                                              새 센터 (slots.json = { "admin": { "name": "대표", "pass": "…" }, "step1": {…} })
//                                              --legacy: 기존 운영 비밀번호 그대로(4자 이상). 비밀번호 없는 자리는 비활성으로 만들어요
//                                              --push: { "on": true, "subject": "mailto:…", "dailyHour": 8 } 앱 푸시 설정
//     push    <센터ID> <push.json>              앱 푸시 설정 바꾸기
//     slots   <센터ID>                          강사 자리 목록 (이름·사용 여부·비밀번호 설정 여부만)
//   운영 프로젝트(bodyoff-team)는 --real 을 붙여야 해요 (진우님 승인 뒤). bodyoff-club 은 쓰지 않아요
//     brand   <센터ID> '<JSON>'                 센터 이름·로고·캐릭터·색상·주소 바꾸기 { name, brand:{logo,character,colors}, urls }
//     platform-admin <비밀번호>                 플랫폼 총관리자 비밀번호 (12자 이상)
//     lib     <운동ID> '<JSON>'                 공통 운동 라이브러리 항목 넣기/바꾸기
const path = require('path');
const fs = require('fs');
const { initializeApp } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { createCenter, setPlatformAdmin, CENTER_ID } = require(path.join(__dirname, '..', 'functions', 'gasrt', 'platform'));

const argv = process.argv.slice(2), flag = k => { const i = argv.indexOf(k); if (i < 0) return null; const v = argv[i + 1]; argv.splice(i, v && !v.startsWith('--') ? 2 : 1); return v && !v.startsWith('--') ? v : true; };
const REAL = !!flag('--real'), LEGACY = !!flag('--legacy'), PUSHF = flag('--push');
const [project, cmd, a1, a2, a3] = argv;
if (!project || project === 'bodyoff-club' || (project === 'bodyoff-team' && !REAL)) { console.error('개발 프로젝트 ID 를 적어 주세요. bodyoff-team 은 승인 뒤 --real 을 붙여야 하고, bodyoff-club 은 쓰지 않아요'); process.exit(1); }
const readPush = f => { const o = JSON.parse(fs.readFileSync(f, 'utf8')); return { on: o.on === true, subject: String(o.subject || ''), dailyHour: o.dailyHour == null || o.dailyHour === '' ? null : Number(o.dailyHour) }; };
const db = getFirestore(initializeApp({ projectId: project }));
const ver = () => Date.now().toString(36);
(async () => {
  if (cmd === 'config') {   // 적은 항목만 통째로 바꿔요 (hosts:{} 를 적으면 미리보기 연결이 모두 지워져요). 나머지 항목은 그대로
    const o = Object.assign(JSON.parse(a1), { v: ver() });
    await db.collection('platform').doc('config').set(o, { mergeFields: Object.keys(o) });
    const now = (await db.collection('platform').doc('config').get()).data() || {};
    console.log('플랫폼 설정: 기본 센터 ' + (now.defaultCenter || 'bodyoff') + ' · 주소 연결 ' + JSON.stringify(now.hosts || {}));
  }
  else if (cmd === 'create') { const slots = JSON.parse(fs.readFileSync(a2, 'utf8')); console.log(await createCenter(db, a1, { name: a3 || a1, slots, legacy: LEGACY, push: PUSHF ? readPush(PUSHF) : undefined })); }
  else if (cmd === 'push') { if (!CENTER_ID.test(a1 || '')) throw new Error('BAD_CENTER_ID'); await db.collection('centers').doc(a1).update({ push: readPush(a2), v: ver() }); }
  else if (cmd === 'slots') {
    const d = await db.collection('centers').doc(a1).get(), au = await db.collection('centers').doc(a1).collection('private').doc('auth').get();
    const sl = (d.data() || {}).slots || {}, h = (au.data() || {}).slots || {};
    Object.keys(sl).forEach(k => console.log(k.padEnd(8), String(sl[k].name).padEnd(10), sl[k].on ? '사용' : '비활성', h[k] ? '비밀번호 있음' : '비밀번호 없음'));
  }
  else if (cmd === 'brand') {
    if (!CENTER_ID.test(a1 || '')) throw new Error('BAD_CENTER_ID');
    const o = JSON.parse(a2), up = { v: ver() }; ['name', 'brand', 'urls'].forEach(k => { if (o[k] != null) up[k] = o[k]; });
    await db.collection('centers').doc(a1).update(up);
  }
  else if (cmd === 'platform-admin') await setPlatformAdmin(db, a1);
  else if (cmd === 'lib') {
    await db.collection('platform').doc('config').collection('lib_exercises').doc(a1).set({ id: a1, j: JSON.stringify(JSON.parse(a2)) });
    await db.collection('platform').doc('config').set({ libV: ver() }, { merge: true });
  }
  else { console.error('명령: config | create | push | slots | brand | platform-admin | lib'); process.exit(1); }
  console.log('완료'); process.exit(0);
})().catch(e => { console.error(e.message || e); process.exit(1); });
