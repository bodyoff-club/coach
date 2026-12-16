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

## 멀티센터 구조 (2026-12-17~, gasrt/platform.js + gasrt/engine2.js)
```
platform/config                  서비스명·웹앱 주소(urls)·기본 센터·도메인→센터·옛 주소 안내(moved)
platform/config/lib_exercises/*  공통 운동 라이브러리 (센터 화면에 pub~ID 로, 읽기 전용)
platform/private                 플랫폼 총관리자 비밀번호 해시
centers/{centerId}               센터명·상태·브랜드(로고·캐릭터·색상)·센터 주소·강사 자리
centers/{centerId}/private/auth  강사·대표 비밀번호 해시 (원문 저장 안 함)
centers/{centerId}/meta/props    탭 버전·회원별 버전(mv)·SECRET
centers/{centerId}/g_<탭>/*      센터 공통 탭 (clients, staff, creds, leads, notices, exercises …)
centers/{centerId}/members/{회원}         회원 묶음 1문서 (수강권 + 최근 수업 기간 + 최근 90일 기록 + 과제·검사)
centers/{centerId}/members/{회원}/recs/*  회원 기록 원본 전체 (누적 기록 조회용)
centers/{centerId}/usage/{YYYY-MM}        센터별 요청·읽기·쓰기 수
```
- 모든 문서에 `c: centerId`. 엔진은 센터마다 따로 만들어져서 다른 센터 경로를 읽지 않아요.
- 권한: 플랫폼 총관리자(센터 목록·상태·사용량만) / 대표(admin 자리) / 강사(담당 회원만) / 회원(센터별 비밀 키로 서명된 세션).
- 새 센터: `node tools/center.js <프로젝트ID> create <센터ID> slots.json 센터명` (코드 배포 없음).
- 서비스명·센터명·로고·색상·주소: `tools/center.js config|brand`. 회원 안내문 주소(CUSTOMER_SITE)도 이 설정에서 들어가요. `{op:'brand'}` 로 화면이 읽을 수 있어요.
- 수업 기록 기간: 사용 중이거나 끝난 지 90일 안 된 수강권의 시작일부터 (최소 120일, 최대 730일). 컨디션·메시지 등 기록은 90일. 그 이전은 `{op:'tmember', clientId}` 누적 조회.
- 저장 요청은 서버 안에서 한 줄로 처리하고, 다른 서버와 겹치면 트랜잭션이 막고 다시 실행해요.

## 규모별 측정
`FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node --expose-gc functions/bench/run.js 50 100 300 1000` → `functions/bench/result-<날짜>.json`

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
회원 목록·상세 / 수강권 등록 / 수업일지 저장·차감(중복·같은 날짜·권한) / 회원앱 발행·확인 / 동시 저장·중복 차감(서버 3대, 30건 몰림) / 멀티센터 차단·권한·공통 라이브러리·사용량·설정 / Calc 약속·기준 결과.

## 배포 (진우님 맥)
처음 한 번: 프로젝트 생성 → Blaze → Firestore(서울) → `firebase functions:secrets:set SLOT_PASSES --project <ID>`
그다음: `sh deploy.sh <ID>` → `sh tools/seed.sh <ID> <테스트 대표 비밀번호>`
