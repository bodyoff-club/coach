# 매일 자동 백업 (맥 launchd)

맥 자체 예약 기능(launchd)으로 돌아서 Claude 실행·로그인과 상관없어요.

- 설치: `sh install.sh` (한 번만) · 끄기: `sh install.sh remove`
- 지금 백업: `bash bodyoff-backup.sh now` · 상태: `bash bodyoff-backup.sh status` · 알림 시험: `bash bodyoff-backup.sh test-alert`

## 언제 도나
- 매일 새벽 3시. 맥이 자고 있었으면 깨어날 때, 꺼져 있었으면 다음 로그인 때 바로 (RunAtLoad).
- 그 밖에 1시간마다 '오늘 백업했나'만 확인해요. 했으면 바로 끝나요. 실패하면 1시간마다 다시 시도해요.

## 무엇을 하나
1. Firestore(bodyoff-team · bodyoff 센터) → 운영 시트 형식 xlsx (`~/bodyoff-backup/daily/`)
2. 복구 검증: 방금 만든 파일을 이전 도구(verify.js)로 다시 읽어 지금 DB와 문서 해시·담당·서버 조회·회원 로그인까지 비교. 다르면 90초 뒤 한 번 더
3. 검증을 통과했을 때만: 그달 첫 백업을 `monthly/`에 복사, 일별 30일·월별 12개월 넘은 것 정리
4. 실패하거나 구글(Firebase) 인증이 만료되면 알림 센터 알림 + 확인 창 (6시간에 한 번). 오래된 백업은 지우지 않아요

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
새 Firestore 로 되살릴 때는 `migrate/import.js --source <백업.xlsx>` (RELEASE.md 3단계와 같은 방법).
