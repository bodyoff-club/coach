# 바디오프짐 새 Firebase 운영 전환 안내 (내부 실사용 1차)

맥에서 진우님이 실행해요. 단계마다 Claude가 결과를 확인한 뒤 다음으로 넘어가요.
운영 Apps Script·운영 시트는 마지막까지 건드리지 않아요(되돌리기 기준).

| 이름 | 쓰임 |
|---|---|
| bodyoff-team | 서버(Functions)·DB(Firestore)·강사 앱 주소 https://bodyoff-team.web.app/ |
| bodyoff-club | 회원앱 주소 https://bodyoff-club.web.app/ (주소 그대로 → 회원 재설치·재로그인 없음) |
| 작업 폴더 | `~/bodyoff-deploy/coach-mig` (이 저장소 브랜치 claude/project-thread-ps5165) |
| 회원 데이터 | `~/bodyoff-migrate/` (맥에만. 저장소·배포물에 넣지 않아요) |

## 0. 준비 (진우님 콘솔 작업)
1. Firebase 콘솔 → bodyoff-team → **Blaze 요금제로 업그레이드**, 예산 알림 5,000원.
2. Firestore 데이터베이스 만들기 → **프로덕션 모드**, 위치 **asia-northeast3 (서울)**.
3. 맥 터미널:
   ```
   cd ~/bodyoff-deploy/coach-mig/firestore-pilot
   printf '{}' | firebase functions:secrets:set SLOT_PASSES --project bodyoff-team --data-file -
   sh release.sh check
   ```
   center.js·import.js·verify.js·backup.js 는 구글 기본 인증(ADC)으로 Firestore 에 접속해요 (firebase login 과 따로). 한 번만:
   ```
   # Google Cloud CLI 설치: https://cloud.google.com/sdk/docs/install
   gcloud auth application-default login
   gcloud auth application-default set-quota-project bodyoff-team
   ```
   (SLOT_PASSES 는 예전 시험용 자리라 빈 값 `{}` 으로 둬요. 실제 비밀번호는 센터 문서에 해시로만 저장돼요.)

## 1. 서버 배포 (회원 데이터 없음)
```
sh release.sh server        # 확인 글자: bodyoff-team
```
끝에 나오는 점검 주소에 `"ok":true`, `[운영] …` 이 보이면 성공.

## 2. 검수용 센터 (가상 회원으로 클라우드 검수)
`~/bodyoff-migrate/slots-review.json` 을 만들어요 (검수 전용 비밀번호, 실제 비밀번호와 다르게):
`{"admin":{"name":"대표","pass":"검수용대표비번8자이상"},"step1":{"name":"스탭1","pass":"검수용강사비번"}}`
```
cd tools
node center.js bodyoff-team create review ~/bodyoff-migrate/slots-review.json "검수 센터" --real --push ~/bodyoff-migrate/push.json
cd .. && sh release.sh preview   # 확인 글자: 미리보기 → 강사 앱·회원앱 미리보기 주소 2개가 나와요
cd tools
node center.js bodyoff-team config '{"defaultCenter":"bodyoff","hosts":{"<강사 미리보기 도메인>":"review","<회원앱 미리보기 도메인>":"review"}}' --real
```
- 연결은 30초 안에 반영돼요. 미리보기 주소 2개만 검수 센터로 가고, 그 밖의 주소(실제 주소 포함)는 기본 센터 bodyoff 로 가요. 검수 비밀번호는 실제 센터에서, 실제 비밀번호는 미리보기에서 통하지 않아요 (functions/test/release-route.test.js 로 확인).
- 가상 회원 30명 넣기: `sh tools/seed.sh bodyoff-team <검수 대표 비밀번호> review` (회원앱 시험 로그인 3개가 나와요)
- 강사 PC·폰에서 검수 대표 비밀번호로 로그인 → 수강권·수업·예약·알림·회원앱 확인
- 회원 폰(안드로이드 / 아이폰 홈 화면 추가)에서 앱 푸시 켜기 → 수업 완료 알림이 오는지
- 실제 회원이 있는 센터에는 가상 회원 넣기가 막혀 있어요(HAS_REAL_DATA)

## 3. 실데이터 이전 (진우님 승인 뒤)
1. 입력 중단 시간 공지 → 운영 시트 **사본** → xlsx 다운로드 → `~/bodyoff-migrate/`
2. 비밀값: `~/bodyoff-migrate/props.json` 에 운영 SECRET, `node vapid.js ~/bodyoff-migrate/props.json`(VAPID 새로)
3. 강사 자리: `node slots.js --code ~/bodyoff-migrate/Code.gs --source <사본>.xlsx --trial staff1`
4. ```
   cd tools
   node center.js bodyoff-team create bodyoff ~/bodyoff-migrate/slots.json 바디오프짐 --legacy --push ~/bodyoff-migrate/push.json --real
   cd migrate
   node import.js --project bodyoff-team --real --source <사본>.xlsx --props ~/bodyoff-migrate/props.json --exclude ~/bodyoff-migrate/exclude.json --trial staff1 --dry
   node import.js …(같은 옵션, --dry 빼고)
   node verify.js --project bodyoff-team --source <사본>.xlsx --exclude ~/bodyoff-migrate/exclude.json --trial staff1
   node backup.js --project bodyoff-team        # 이전 직후 백업
   ```
5. 미리보기를 실제 센터로: `node center.js bodyoff-team config '{"hosts":{}}' --real` (적은 항목은 통째로 바뀌어서 미리보기 연결이 모두 지워져요. 화면에 '주소 연결 {}' 이 나오면 성공) → 미리보기 주소에서 실제 회원·비밀번호로 확인

## 4. 실제 주소 전환 (진우님 승인 뒤)
```
sh release.sh live          # 확인 글자: 전환
```
- 강사 앱 https://bodyoff-team.web.app/ (강사님들께 주소·비밀번호 안내)
- 회원앱 https://bodyoff-club.web.app/ (주소 같음 → 회원은 그대로 열면 돼요. SECRET 이 같아서 로그인 유지)
- 운영 Apps Script·시트는 입력만 멈추고 보관(삭제 X)

## 5. 운영 중 새 기능 검수 = 개발용(DEV) 고정 주소 (12-18~)
개발용 배포는 **dev.sh**, 운영 배포는 **release.sh** 로 명령을 나눴어요. dev.sh 는 운영 주소·실제 서버(api)·실제 데이터를 바꾸지 않아요.

| DEV 주소 | 홈 화면 이름 | 연결 |
|---|---|---|
| https://bodyoff-team-dev.web.app/ | TEAM DEV | 검수 전용 서버 apirc → 검수 센터 review (가상 회원) |
| https://bodyoff-club-dev.web.app/ | CLUB DEV | 같음 |

화면 오른쪽 아래에 작은 `DEV · 검수 데이터` 표시가 있어요. 로그인 = 검수 센터 비밀번호 (실제 비밀번호는 통하지 않아요).
```
git pull
sh dev.sh check     # DEV 사이트·검수 서버 확인 (읽기만)
sh dev.sh link      # 처음 한 번: 검수 센터의 회원 안내 주소를 DEV 주소로 (확인 글자: 검수센터)
sh dev.sh server    # 서버 코드가 바뀐 경우만: apirc 에만 배포 (확인 글자: 검수서버)
sh dev.sh deploy    # 화면을 DEV 주소에 배포, 주소 고정·만료 없음 (확인 글자: 개발)
```
검수 통과 뒤에만 운영: `sh release.sh server` (실제 서버) → `sh release.sh preview` (rc, 실제 데이터 연결) → `sh release.sh live`.
예전 `release.sh review-server / review` 는 dev.sh 로 옮겼어요 (review 임시 채널은 더 쓰지 않아요).

## 되돌리기
- 화면: Firebase 콘솔 → Hosting → bodyoff-team / bodyoff-club → 출시 기록 → 이전 버전 **롤백** (회원앱은 예전 Apps Script 연결 화면으로 돌아가요)
- 데이터: `node backup.js --project bodyoff-team` → 운영 시트 형식 xlsx → 운영 시트 사본에 붙여넣기 → Apps Script SSID 를 사본으로 (전환 뒤 입력분까지 이어져요)
