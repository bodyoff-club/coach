#!/bin/sh
# 바디오프짐 개발용(DEV) 배포 — 운영 배포(release.sh)와 따로예요. (진우님 맥에서)
#   강사 앱 DEV  https://bodyoff-team-dev.web.app/   (홈 화면 이름 TEAM DEV)
#   회원앱 DEV  https://bodyoff-club-dev.web.app/   (홈 화면 이름 CLUB DEV)
#   서버 = 검수 전용 서버 apirc → 검수 센터 review(가상 회원)만 읽고 써요. 실제 서버(api)·실제 회원 데이터에는 닿지 않아요.
#   이 스크립트는 위 두 DEV 사이트와 apirc 만 바꿔요. 운영 주소(bodyoff-team / bodyoff-club.web.app)·운영 서버(api)는 바꾸지 않아요.
#
#   sh dev.sh check    DEV 사이트·검수 서버가 있는지 확인 (읽기만)
#   sh dev.sh link     검수 센터(review)의 회원 안내 주소를 DEV 주소로 (처음 한 번. 검수 센터 문서만 바꿔요, ADC 필요)
#   sh dev.sh server   새 서버 코드를 검수 전용 서버(apirc)에만 배포
#   sh dev.sh deploy   강사 앱·회원앱 검수 화면을 DEV 주소에 배포 (주소 고정, 만료 없음)
#   sh dev.sh          server + deploy 순서 안내만
#
#   검수 통과 뒤 운영 반영은 release.sh 로만: sh release.sh server → preview → live
set -e
cd "$(dirname "$0")"
P=bodyoff-team; CLUBP=bodyoff-club                  # 운영 프로젝트 (DEV 사이트가 들어 있는 곳)
TEAM_SITE=bodyoff-team-dev; CLUB_SITE=bodyoff-club-dev
TEAM_P="${TEAM_DEV_PROJECT:-$P}"; CLUB_P="${CLUB_DEV_PROJECT:-$CLUBP}"
API="https://asia-northeast3-$P.cloudfunctions.net/apirc"   # 검수 전용 서버 (실제 서버 api 아님)
LABEL="[검수] $(date +%Y-%m-%d) DEV"
ask() { printf '%s\n계속하려면 "%s" 를 입력하세요: ' "$1" "$2"; read -r a; [ "$a" = "$2" ] || { echo "취소했어요"; exit 1; }; }
site_ok() { firebase hosting:sites:list --project "$2" 2>/dev/null | grep -q " $1 " ; }

case "$1" in
check)
  echo "▶ DEV 사이트"
  site_ok "$TEAM_SITE" "$TEAM_P" && echo "  $TEAM_SITE (프로젝트 $TEAM_P) 있음" || echo "  ✗ $TEAM_SITE 를 $TEAM_P 에서 못 찾았어요 → TEAM_DEV_PROJECT=<프로젝트> sh dev.sh check"
  site_ok "$CLUB_SITE" "$CLUB_P" && echo "  $CLUB_SITE (프로젝트 $CLUB_P) 있음" || echo "  ✗ $CLUB_SITE 를 $CLUB_P 에서 못 찾았어요 → CLUB_DEV_PROJECT=<프로젝트> sh dev.sh check"
  echo "▶ 검수 서버 (review 표시가 보여야 해요)"; curl -s -m 20 "$API" || echo "(응답 없음)"; echo ""
  ;;
link)
  ask "검수 센터(review)의 회원 안내 주소를 DEV 주소로 바꿔요. 실제 센터(bodyoff)는 그대로예요." "검수센터"
  (cd tools && node center.js "$P" brand review "{\"urls\":{\"team\":\"https://$TEAM_SITE.web.app/\",\"club\":\"https://$CLUB_SITE.web.app/\"}}" --real)
  echo "✔ 30초 안에 반영돼요"
  ;;
server)
  ask "새 서버 코드를 검수 전용 서버(apirc)에만 배포해요. 실제 서버(api)·실제 데이터는 그대로예요." "검수서버"
  [ -f "functions/.env.$P" ] || printf 'CUSTOMER_SITE=https://%s.web.app/\nCOACH_SITE=https://%s.web.app/\nBUILD_LABEL=%s\n' "$CLUBP" "$P" "[운영] $(date +%Y-%m-%d) 바디오프짐" > "functions/.env.$P"
  (cd functions && npm ci --omit=dev --no-audit --no-fund >/dev/null)
  firebase deploy --project "$P" --only functions:pilot:apirc
  echo ""; echo "✔ 검수 서버 점검 (review 표시가 보여야 해요): $API"; curl -s -m 20 "$API"; echo ""
  echo "다음: sh dev.sh deploy"
  ;;
deploy)
  site_ok "$TEAM_SITE" "$TEAM_P" && site_ok "$CLUB_SITE" "$CLUB_P" || { echo "✗ DEV 사이트를 못 찾았어요 → sh dev.sh check"; exit 1; }
  ask "검수 화면을 DEV 주소($TEAM_SITE / $CLUB_SITE)에 배포해요. 운영 주소·실제 데이터는 그대로예요." "개발"
  OUT=out-dev MODE=prod API_URL="$API" sh hosting/build.sh "$P"
  node hosting/dev-brand.js hosting/out-dev
  # 안전 확인: 검수 서버에만 연결, 실제 서버 주소(…/api')가 없어야 해요
  grep -q "$API" hosting/out-dev/team/m/config.js && grep -q "$API" hosting/out-dev/club/config.js || { echo "✗ 검수 서버 주소가 화면에 없어요"; exit 1; }
  if grep -rqE "cloudfunctions\.net/api['\"]" hosting/out-dev; then echo "✗ 실제 서버(api) 주소가 섞였어요"; exit 1; fi
  firebase target:apply hosting team-dev "$TEAM_SITE" --project "$TEAM_P" >/dev/null
  firebase target:apply hosting club-dev "$CLUB_SITE" --project "$CLUB_P" >/dev/null
  firebase deploy --only hosting:team-dev --project "$TEAM_P" -m "$LABEL"
  firebase deploy --only hosting:club-dev --project "$CLUB_P" -m "$LABEL"
  echo ""; echo "✔ 강사 앱 DEV https://$TEAM_SITE.web.app/   ✔ 회원앱 DEV https://$CLUB_SITE.web.app/"
  echo "  로그인 = 검수 센터 비밀번호 (실제 비밀번호는 통하지 않아요)"
  ;;
*) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 1;;
esac
