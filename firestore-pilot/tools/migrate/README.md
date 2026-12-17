# 운영 데이터 → Firestore 이전 도구

진우님 맥에서만 실행해요. 회원 데이터(복제본 파일·조사 결과·백업)는 이 폴더 밖 `~/bodyoff-migrate/` 에 두고, 저장소에는 절대 넣지 않아요 (`.gitignore` 로 xlsx·csv·json 차단).
원본 운영 시트와 운영 Apps Script 는 읽지도 고치지도 않아요. 모든 작업은 **복제본** 파일로만 해요.

## 0. 준비 (한 번)
```
cd <coach 저장소>/firestore-pilot/tools/migrate && npm install
cd ../../functions && npm install
```

## 1. 복제본 만들기 · 내려받기 (진우님)
1. 구글 드라이브에서 운영 시트를 열고 **파일 → 사본 만들기** (이름 예: `[복제] 바디오프짐 2026-12-17`). 원본은 그대로 둬요.
2. 사본에서 **파일 → 다운로드 → Microsoft Excel(.xlsx)** → `~/bodyoff-migrate/copy-YYYYMMDD.xlsx`
3. 운영 Apps Script → 프로젝트 설정 → 스크립트 속성에서 `SECRET`, `VAPID_PUBLIC`, `VAPID_PRIVATE` 값을 `~/bodyoff-migrate/props.json` 에 적어요.
   `{"SECRET":"…","VAPID_PUBLIC":"…","VAPID_PRIVATE":"…"}`
   운영에 VAPID 키가 없으면(바디오프짐: 앱 푸시를 켠 적 없음) `node vapid.js ~/bodyoff-migrate/props.json` 으로 새로 만들어요 (값은 출력하지 않아요).  → SECRET 이 같으면 회원앱이 다시 로그인하지 않아도 돼요.

4. 운영 Apps Script 편집기에서 **Code.gs 전체를 복사** → `~/bodyoff-migrate/Code.gs` 로 저장 (강사 비밀번호·앱 푸시 설정을 읽어요. 이 맥에만 둬요)
   ```
   node slots.js --code ~/bodyoff-migrate/Code.gs --source ~/bodyoff-migrate/<사본>.xlsx --trial staff1
   ```
   → 화면엔 자리별 '유지/비활성'과 담당 회원 수만 나와요 (비밀번호는 안 나와요). `slots.json`·`push.json` 이 생겨요 (권한 600).
   - 사용(on) + 비밀번호 설정된 계정만 비밀번호 그대로 유지, 나머지는 비활성 (대표가 TEAM 설정 → 강사 추가에서 비밀번호를 정하면 열려요)
   - 체험PT(staff1) 자리는 만들지 않아요. 그 회원은 대표 상담 회원으로 옮겨져요
   - ⚠ '비활성인데 담당 회원이 있는 자리'가 나오면 이전 전에 확인해요
   - `push.json` 의 `dailyHour`(매일 오늘의 과제 알림 시각, 0~23)는 정해지면 숫자로. 비워 두면 매일 자동 발송은 안 하고 대표가 직접 보내기만 돼요

## 2. 조사 (읽기만)
```
node inventory.js ~/bodyoff-migrate/copy-YYYYMMDD.xlsx --slots '{"admin":"내 회원","staff1":"체험PT","step1":"스탭 1","staff2":"스탭 2","step3":"스탭 3","step4":"스탭 4","step5":"스탭 5"}'
```
`out/inventory.md` = 탭별 건수·칸 이름·담당 분포·테스트 회원 후보·문제(칸 잘림 등). 이름·연락처는 테스트 후보 말고는 나오지 않아요.
JSON 해석 실패가 있으면 그 탭만 구글 시트에서 CSV 로 내려받아 폴더에 모아 `node inventory.js <폴더>` 로 다시 확인해요.

## 3. 에뮬레이터에 가져오기 · 검증 (클라우드 아님)
```
# 다른 창: cd firestore-pilot && firebase emulators:start --only firestore --project demo-bodyoff
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8085
node ../center.js demo-bodyoff create bodyoff ~/bodyoff-migrate/slots.json 바디오프짐 --legacy --push ~/bodyoff-migrate/push.json   # 강사 자리·기존 비밀번호 (체험PT 자리는 만들지 않아요)
echo '["TESTA","TESTB"]' > ~/bodyoff-migrate/exclude.json                             # 조사 결과 확인 후 테스트 회원
node import.js --project demo-bodyoff --source ~/bodyoff-migrate/copy-YYYYMMDD.xlsx --props ~/bodyoff-migrate/props.json --exclude ~/bodyoff-migrate/exclude.json --trial staff1 --dry
node import.js …(같은 옵션, --dry 빼고)
node verify.js --project demo-bodyoff --source ~/bodyoff-migrate/copy-YYYYMMDD.xlsx --exclude ~/bodyoff-migrate/exclude.json --trial staff1
```
verify = 탭별 건수·문서 내용(해시) 전부 비교, 회원별 담당 일치, 서버 실제 조회, 회원앱 기존 로그인 유지 확인.

## 4. 실제 프로젝트 (진우님 승인 뒤에만)
`--project bodyoff-team --real` (center.js 도 `--real`). 앱 푸시는 VAPID 키를 그대로 옮기므로 기존 알림 등록이 이어져요. 서버는 매시 정각에 깨어나 `dailyHour` 가 맞는 센터만 보내요. 최종 전환 직전: 운영 입력을 잠깐 멈추고 → 복제본을 새로 만들어 → `--wipe` 로 다시 가져오기 → verify → 회원앱·코치 화면 연결 전환.

## 5. 백업 · 되돌리기
`node backup.js --project <ID>` → `~/bodyoff-backup/<센터>-<시각>.xlsx` (운영 시트와 같은 형식: 탭마다 id·json·updatedAt).
문제가 생기면: 이 파일의 탭을 운영 시트 **사본**에 붙여넣고 기존 Apps Script 의 SSID 를 그 사본으로 바꾸면, 전환 뒤 새 기록까지 기존 방식으로 돌아가요. 원본 운영 시트·Apps Script 는 전환 전 상태 그대로 남아 있어요.

## 바꾸는 것 (이것만)
- 가상·테스트 회원(exclude): 그 회원의 모든 기록·로그인·알림 등록을 빼요.
- 체험PT 슬롯 회원(--trial): 회원 문서는 그대로(측정·메모·기록 연결 유지) + `heldAsLead` 표시, 대표 소유 상담 회원(leads, `fromClient`) 1건. 정식 전환하면 같은 회원 ID 로 되살아나요.
- 나머지 문서는 한 글자도 바꾸지 않아요 (verify 가 해시로 확인).
