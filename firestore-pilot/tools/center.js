'use strict';
// [멀티센터] 센터·플랫폼 설정 관리 (코드 배포 없이 Firestore 문서만 만들어요)
//   에뮬레이터: FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node tools/center.js <프로젝트ID> <명령> …
//   실제 프로젝트(개발용만): gcloud 로그인된 맥에서 GOOGLE_CLOUD_PROJECT 없이 그대로 실행
//   명령
//     config  '<JSON>'                         플랫폼 설정 합치기 { serviceName, urls:{team,club}, defaultCenter, hosts:{도메인:센터}, moved:{옛도메인:{to,note}} }
//     create  <센터ID> <slots.json> [센터명]     새 센터 (slots.json = { "admin": { "name": "대표", "pass": "…" }, "step1": {…} })
//     brand   <센터ID> '<JSON>'                 센터 이름·로고·캐릭터·색상·주소 바꾸기 { name, brand:{logo,character,colors}, urls }
//     platform-admin <비밀번호>                 플랫폼 총관리자 비밀번호 (12자 이상)
//     lib     <운동ID> '<JSON>'                 공통 운동 라이브러리 항목 넣기/바꾸기
const path = require('path');
const fs = require('fs');
const { initializeApp } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { createCenter, setPlatformAdmin, CENTER_ID } = require(path.join(__dirname, '..', 'functions', 'gasrt', 'platform'));

const [project, cmd, a1, a2, a3] = process.argv.slice(2);
if (!project || ['bodyoff-team', 'bodyoff-club'].includes(project)) { console.error('개발 프로젝트 ID 를 적어 주세요 (운영 프로젝트는 안 돼요)'); process.exit(1); }
const db = getFirestore(initializeApp({ projectId: project }));
const ver = () => Date.now().toString(36);
(async () => {
  if (cmd === 'config') { await db.collection('platform').doc('config').set(Object.assign(JSON.parse(a1), { v: ver() }), { merge: true }); }
  else if (cmd === 'create') { const slots = JSON.parse(fs.readFileSync(a2, 'utf8')); console.log(await createCenter(db, a1, { name: a3 || a1, slots })); }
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
  else { console.error('명령: config | create | brand | platform-admin | lib'); process.exit(1); }
  console.log('완료'); process.exit(0);
})().catch(e => { console.error(e.message || e); process.exit(1); });
