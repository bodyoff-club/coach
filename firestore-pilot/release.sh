#!/bin/sh
# 바디오프짐 새 Firebase 운영 배포 (진우님 맥에서, 단계마다 따로 실행해요)
#   서버·DB = bodyoff-team (Blaze, 서울) · 강사 앱 = bodyoff-team 사이트 · 회원앱 = bodyoff-club 사이트
#   단계마다 진우님 승인 뒤에만 실행하고, 실행할 때 확인 글자를 직접 입력해야 진행돼요.
#
#   sh release.sh check     준비 확인 (읽기만: 로그인·프로젝트·비밀값·도구)
#   sh release.sh server    서버(Functions)·Firestore 규칙·색인 배포  ← Blaze 전환·Firestore 생성 뒤
#   sh release.sh preview   운영과 같은 화면을 미리보기 주소(rc 채널, 7일)에 올려요. 실제 주소는 그대로
#   sh release.sh live      검수한 미리보기(rc)를 그대로 실제 주소로 복사해요 (강사 앱·회원앱 전환)
#
#   [12-18~ 운영 중 새 기능 검수] 실제 데이터·실제 서버(api)를 건드리지 않고 먼저 확인하는 순서
#   sh release.sh review-server  새 서버 코드를 검수 전용 서버(apirc)에만 배포 (검수 센터 review 만 읽고 써요)
#   sh release.sh review         검수 화면을 review 채널(7일)에 올려요 → 검수 전용 서버에 연결
#   검수 통과 뒤: sh release.sh server → sh release.sh preview(rc, 실제 데이터) → sh release.sh live
#
#   되돌리기: Firebase 콘솔 → Hosting → (bodyoff-team / bodyoff-club) → 출시 기록 → 이전 버전 '롤백'
#            회원앱 서버만 예전으로: 롤백하면 예전 화면(운영 Apps Script 연결)이 다시 열려요. 운영 시트·Apps Script 는 그대로 있어요.
set -e
cd "$(dirname "$0")"
P=bodyoff-team; CLUBP=bodyoff-club; CH=rc
API="https://asia-northeast3-$P.cloudfunctions.net/api"
LABEL="[운영] $(date +%Y-%m-%d) 바디오프짐"
ask() { printf '%s\n계속하려면 "%s" 를 입력하세요: ' "$1" "$2"; read -r a; [ "$a" = "$2" ] || { echo "취소했어요"; exit 1; }; }
need() { command -v "$1" >/dev/null 2>&1 || { echo "✗ $1 이 없어요 ($2)"; exit 1; }; }

case "$1" in
check)
  need firebase "npm i -g firebase-tools"; need node "nodejs.org"
  echo "▶ firebase 로그인 계정"; firebase login:list 2>/dev/null | grep -i "logged in" || { echo "✗ firebase login 필요"; exit 1; }
  echo "▶ 프로젝트 접근"; firebase projects:list 2>/dev/null | grep -E " $P | $CLUBP " || { echo "✗ $P / $CLUBP 접근 권한 확인"; exit 1; }
  echo "▶ 서버 비밀값 SLOT_PASSES (값은 안 보여요)"; firebase functions:secrets:get SLOT_PASSES --project $P >/dev/null 2>&1 && echo "  있음" || echo "  없음 → printf '{}' | firebase functions:secrets:set SLOT_PASSES --project $P --data-file -"
  echo "▶ 구글 기본 인증(ADC, center.js·이전 도구용)"; [ -f "$HOME/.config/gcloud/application_default_credentials.json" ] && echo "  있음" || echo "  없음 → gcloud auth application-default login (RELEASE.md 0단계)"
  echo "▶ 서버 점검 주소"; curl -s -m 10 "$API" || echo "(아직 배포 전)"
  echo ""; echo "Blaze 전환·예산 알림·Firestore(asia-northeast3) 생성은 콘솔에서 확인해 주세요."
  ;;
server)
  ask "서버·Firestore 규칙을 $P 에 배포해요. 회원 데이터는 넣지 않아요." "$P"
  printf 'CUSTOMER_SITE=https://%s.web.app/\nCOACH_SITE=https://%s.web.app/\nBUILD_LABEL=%s\n' "$CLUBP" "$P" "$LABEL" > "functions/.env.$P"
  (cd functions && npm ci --omit=dev --no-audit --no-fund >/dev/null)
  firebase functions:artifacts:setpolicy --location asia-northeast3 --days 3 --force --project "$P" || true
  firebase deploy --project "$P" --only functions,firestore:rules,firestore:indexes
  echo ""; echo "✔ 서버 점검: $API"; curl -s -m 20 "$API"; echo ""
  echo "다음: 센터 만들기(tools/center.js … --real) → sh release.sh preview"
  ;;
preview)
  ask "운영과 같은 화면을 미리보기 주소에 올려요 (실제 주소는 그대로)." "미리보기"
  MODE=prod API_URL="$API" sh hosting/build.sh "$P"
  firebase target:apply hosting team "$P" --project "$P" >/dev/null
  firebase target:apply hosting club "$CLUBP" --project "$CLUBP" >/dev/null
  firebase hosting:channel:deploy "$CH" --only team --expires 7d --project "$P"
  firebase hosting:channel:deploy "$CH" --only club --expires 7d --project "$CLUBP"
  echo ""; echo "✔ 위 두 미리보기 주소로 강사 PC·폰, 회원 폰에서 검수해 주세요."
  ;;
live)
  ask "검수한 미리보기(rc)를 실제 주소로 복사해요. 강사 앱·회원앱이 새 서버로 바뀌어요. 운영 입력을 멈추고 실데이터 이전·검증을 마친 뒤에만 하세요." "전환"
  echo "▶ 지금 실제 주소의 출시 기록 (롤백 기준)"; firebase hosting:channel:list --project "$P" 2>/dev/null | head -20 || true
  firebase hosting:clone "$P:$CH" "$P:live" --project "$P"
  firebase hosting:clone "$CLUBP:$CH" "$CLUBP:live" --project "$CLUBP"
  echo ""; echo "✔ 강사 앱: https://$P.web.app/  ✔ 회원앱: https://$CLUBP.web.app/"
  echo "되돌리기: Firebase 콘솔 → Hosting → 출시 기록 → 이전 버전 롤백 (두 사이트 각각)"
  ;;
review-server)
  ask "새 서버 코드를 검수 전용 서버(apirc)에만 배포해요. 실제 서버(api)·실제 데이터는 그대로예요." "검수서버"
  [ -f "functions/.env.$P" ] || printf 'CUSTOMER_SITE=https://%s.web.app/\nCOACH_SITE=https://%s.web.app/\nBUILD_LABEL=%s\n' "$CLUBP" "$P" "$LABEL" > "functions/.env.$P"
  (cd functions && npm ci --omit=dev --no-audit --no-fund >/dev/null)
  firebase deploy --project "$P" --only functions:pilot:apirc
  echo ""; echo "✔ 검수 서버 점검 (review 표시가 보여야 해요): ${API}rc"; curl -s -m 20 "${API}rc"; echo ""
  echo "다음: sh release.sh review"
  ;;
review)
  ask "검수 화면을 review 채널에 올려요 (검수 전용 서버·검수 센터에 연결, 실제 주소·실제 데이터는 그대로)." "검수"
  MODE=prod API_URL="${API}rc" sh hosting/build.sh "$P"
  grep -rq "${API}rc" hosting/out/team/m/config.js || { echo "검수 서버 주소가 화면에 없어요"; exit 1; }
  firebase target:apply hosting team "$P" --project "$P" >/dev/null
  firebase target:apply hosting club "$CLUBP" --project "$CLUBP" >/dev/null
  firebase hosting:channel:deploy review --only team --expires 7d --project "$P"
  firebase hosting:channel:deploy review --only club --expires 7d --project "$CLUBP"
  rm -rf hosting/out   # 다음 preview/live 에 검수용 화면이 섞이지 않게
  echo ""; echo "✔ 위 두 review 주소로 검수해 주세요 (로그인 = 검수 센터 비밀번호)."
  ;;
*) sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'; exit 1;;
esac
