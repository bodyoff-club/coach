# 매일 자동 백업 (맥 launchd)

맥 자체 예약 기능(launchd)으로 돌아서 Claude 실행·로그인과 상관없어요.

- 설치: `sh install.sh` (한 번만) · 끄기: `sh install.sh remove`
- 지금 백업: `bash bodyoff-backup.sh now` · 상태: `bash bodyoff-backup.sh status` · 알림 시험: `bash bodyoff-backup.sh test-alert`

## 언제 도나
- 매일 새벽 3시. 맥이 자고 있었으면 깨어날 때, 꺼져 있었으면 다음 로그인 때 바로 (RunAtLoad).
- 그 밖에 1시간마다 '오늘 백업했나'만 확인해요. 했으면 바로 끝나요. 실패하면 1시간마다 다시 시도해요.

## 무엇을 하나 (12-18 읽기 절감판)
- **매일 = 변경분 백업** (`daily/bodyoff-incr-*.xlsx`): 지난 백업 뒤 바뀐 문서만 읽어요(updatedAt 기준, 10분 겹쳐 읽음). 삭제도 `_삭제` 탭에 남아요(서버가 지울 때 `deleted` 기록을 남김). 끝나면 탭별 건수를 Firestore 의 count 집계와 맞춰 보고, 어긋나면 그 자리에서 전체 백업으로 바꿔요.
- **주 1회 = 전체 백업 + 복구 검증** (`daily/bodyoff-*.xlsx`, 마지막 전체가 6.5일 넘었거나 사슬이 없을 때): Firestore 를 한 번만 읽고, 그 파일을 verify.js 로 다시 풀어 문서 해시·담당·서버 조회·회원 로그인을 확인해요(검증 엔진은 읽기 전용, 운영 DB 에 쓰지 않음). 지난 전체 + 변경분들을 합친 결과가 새 전체와 같은지도 확인해요(`chainOk`).
- 검증을 통과한 전체 백업만 `monthly/` 복사·오래된 것 정리. 실패·인증 만료는 알림 센터 알림(6시간 1회).
- 사슬 상태: `~/bodyoff-backup/state/chain-bodyoff.json` (마지막 전체·변경분 목록·시각, 회원 정보 없음)
- 수동: `bash bodyoff-backup.sh now`(자동 판단) · `bash bodyoff-backup.sh full`(지금 전체)
- 읽기(36명 기준 재현): 변경분 = 바뀐 문서 수 + 탭 건수 집계 약 10 · 전체 = 약 2,300 (예전 1회 약 4,500)

## 개인정보
- `~/bodyoff-backup` 은 나만 읽기(폴더 700 · 파일 600). iCloud·다운로드 폴더가 아니에요.
- 로그(`logs/`)에는 건수·파일 이름·결과만 남아요. 회원 이름·연락처·비밀번호는 없어요.
- 백업 파일은 GitHub 이나 다른 곳에 올리지 마세요.

## 인증 만료 알림이 오면
```
gcloud auth application-default login
bash ~/bodyoff-deploy/coach-mig/firestore-pilot/tools/backup-daily/bodyoff-backup.sh now
```

## 복구
백업 xlsx = 운영 시트와 같은 형식(탭마다 id · json · updatedAt). 운영 시트 사본에 탭별로 붙여넣으면 기존 Apps Script 가 그대로 읽어요.
특정 날짜로 되살리기: 그 전의 마지막 전체 + 그 뒤 변경분들을 합쳐 한 파일로 만든 뒤 위와 같이 써요.
```
node ../migrate/chain.js --full daily/bodyoff-<전체>.xlsx --incr daily/bodyoff-incr-<1>.xlsx daily/bodyoff-incr-<2>.xlsx --out 복구.xlsx
```
새 Firestore 로 되살릴 때는 `migrate/import.js --source <백업.xlsx>` (RELEASE.md 3단계와 같은 방법).

## 처음 갱신할 때
- `git pull` 만 하면 돼요(launchd 가 스크립트 경로를 씀). 다음 실행은 사슬이 없어서 전체 백업으로 시작해요.
- 변경분 조회가 빨라지려면 색인 배포: `firebase deploy --only firestore:indexes --project bodyoff-team` (없어도 회원별 조회로 동작).
- Firestore 자체 예약 백업(읽기 요금 없음)은 별도: `firebase firestore:backups:schedules:create --database '(default)' --recurrence DAILY --retention 14w --project bodyoff-team`
