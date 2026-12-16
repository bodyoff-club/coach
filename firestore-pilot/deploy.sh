#!/bin/sh
# Firestore 시험 서버 배포 (개발 프로젝트 전용). 진우님 맥에서 실행해요.
#   사용: sh deploy.sh bodyoff-dev
#   - 운영 프로젝트(bodyoff-team, bodyoff-club)에는 절대 배포하지 않아요 (이름이 같으면 멈춰요)
#   - 처음 한 번만: firebase functions:secrets:set SLOT_PASSES --project <ID>  (테스트 비밀번호 JSON, 안내 문서 참고)
set -e
cd "$(dirname "$0")"
P="$1"
case "$P" in ''|bodyoff-team|bodyoff-club) echo "개발 프로젝트 ID 를 적어 주세요 (운영 프로젝트 금지)"; exit 1;; esac
TEAM_SITE="$P-team"; CLUB_SITE="$P-club"
echo "▶ 프로젝트 $P · 사이트 $TEAM_SITE, $CLUB_SITE"
# 1) 호스팅 사이트 2개 (이미 있으면 넘어가요)
firebase hosting:sites:create "$TEAM_SITE" --project "$P" >/dev/null 2>&1 || true
firebase hosting:sites:create "$CLUB_SITE" --project "$P" >/dev/null 2>&1 || true
firebase target:apply hosting team "$TEAM_SITE" --project "$P" >/dev/null
firebase target:apply hosting club "$CLUB_SITE" --project "$P" >/dev/null
# 2) 서버 설정 (비밀번호 아님): 회원앱·강사앱 주소
printf 'CUSTOMER_SITE=https://%s.web.app/\nCOACH_SITE=https://%s.web.app/\n' "$CLUB_SITE" "$TEAM_SITE" > "functions/.env.$P"
# 3) 화면 만들기 + 서버 패키지
sh hosting/build.sh "$P"
(cd functions && npm ci --omit=dev --no-audit --no-fund >/dev/null)
# 4) 예전 서버 이미지 자동 정리 (보관 비용 0원 유지)
firebase functions:artifacts:setpolicy --location asia-northeast3 --days 3 --force --project "$P" || true
# 5) 배포: 서버(api) + Firestore 규칙(화면 직접 접근 차단) + 화면 2개
firebase deploy --project "$P" --only functions,firestore:rules,hosting
echo ""
echo "✔ 강사 앱(TEAM):  https://$TEAM_SITE.web.app/"
echo "✔ 회원앱(CLUB):   https://$CLUB_SITE.web.app/"
echo "✔ 서버 점검:      https://asia-northeast3-$P.cloudfunctions.net/api"
