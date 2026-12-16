# Firestore 시험 서버 (API 유지형 A)

TEAM(강사 앱)·CLUB(회원앱) 화면이 Apps Script `/exec` 에 보내던 요청을 **그대로** 받아서,
**같은 .gs 코드**(Code·Calc·MemberApp·TeamApp)를 Node 에서 실행하고 Firestore 에 저장하는 시험 서버예요.
개발 프로젝트 전용이에요. 운영·테스트 Apps Script, Google 시트, bodyoff-team·bodyoff-club 은 건드리지 않아요.

## 구조
```
화면(TEAM m·pc / CLUB)  ──POST(같은 요청)──▶  Cloud Functions api (서울)
                                               ├ gas/*.gs        ← Apps Script 원본 그대로 (비밀번호만 빼고 복사)
                                               ├ gasrt/shims.js  ← Utilities·Cache·Properties·Lock 흉내
                                               ├ gasrt/store-override.js ← '시트 저장소' 함수만 Firestore 로 교체
                                               └ gasrt/engine.js ← 요청마다: 버전 문서 1개 읽기 → .gs 실행 → 트랜잭션 저장
Firestore: t_<탭이름>/<id> = { id, j: JSON, u: 저장 시각 }, meta/props = 스크립트 속성(탭 버전 V_*, VER, SECRET…)
```
- 읽기: 서버 메모리에 탭을 들고 있고, 요청마다 `meta/props` 하나만 읽어서 바뀐 탭만 다시 받아요.
- 저장: Firestore 트랜잭션. 그 사이 같은 탭이 바뀌었으면 최신 내용으로 처음부터 다시 실행해요 (Apps Script 스크립트 잠금 대신).
- 응답의 `t.total` = 서버 전체 처리 시간(ms). 화면의 '설정 → 응답 속도 기록'의 '서버 처리'에 그대로 나와요.

## 계산 엔진(Calc.gs)만 바꾸기
1. 외부 전문가가 Apps Script 에서 고친 Calc.gs 를 폴더에 저장
2. `sh tools/sync-gas.sh <폴더> calc` (Calc.gs 만 복사)
3. `node tools/calc-check.js` → 바뀐 점수 목록 확인 → 맞으면 `node tools/calc-check.js --accept`
4. `sh deploy.sh <프로젝트ID>`

약속: Calc.gs 에 `BOG_CALC_VERSION_` 와 `bogCalc_()` → `{ calc, P, RUN_TESTS, RUN_LV, runRate, runFmtTime }` 이 있어야 하고,
Apps Script 전용 기능(시트·캐시 등)을 쓰지 않아야 해요. 서버 점검 주소(GET)에 Calc 버전·지문이 보여요.

## 다른 .gs 가 바뀌었을 때
`sh tools/sync-gas.sh <Code·Calc·MemberApp·TeamApp 이 있는 폴더>` → 검사 → 배포. 원본 코드는 고치지 않아요.

## 검사 (에뮬레이터)
```
firebase emulators:start --only firestore --project demo-bodyoff   # 다른 창
cd functions && FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 npm test
```
회원 목록·상세 / 수강권 등록 / 수업일지 저장·차감(중복·같은 날짜·권한) / 회원앱 발행·확인 / 동시 저장 / Calc 약속·기준 결과.

## 배포 (진우님 맥)
처음 한 번: 프로젝트 생성 → Blaze → Firestore(서울) → `firebase functions:secrets:set SLOT_PASSES --project <ID>`
그다음: `sh deploy.sh <ID>` → `sh tools/seed.sh <ID> <테스트 대표 비밀번호>`
