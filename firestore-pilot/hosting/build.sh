#!/bin/sh
# 시험 화면 만들기: TEAM(강사 앱) + CLUB(회원앱) 사본에서 서버 주소만 Firestore 시험 서버로 바꿔요.
#   사용: sh hosting/build.sh <프로젝트ID>     (예: bodyoff-dev)
#         MODE=prod sh hosting/build.sh bodyoff-team   → 실제 운영용 (시험 배지 없음, 회원앱은 기존 운영 저장 이름 bog_ + 운영 서비스워커 v6
#                                                        → 기존 회원 로그인이 그대로 이어져요. SECRET 을 옮겨야 해요)
#   원본 화면 코드는 고치지 않아요. TEAM = 저장소의 team/public, CLUB = hosting/club-src (회원앱 CLUB 테스트 v4 사본)
set -e
cd "$(dirname "$0")"
P="$1"; [ -n "$P" ] || { echo "프로젝트 ID 를 적어 주세요"; exit 1; }
API="${API_URL:-https://asia-northeast3-$P.cloudfunctions.net/api}"
ORIGIN="$(echo "$API" | sed -E "s#(https?://[^/]+).*#\1#")"
OLD='https://script.google.com/macros/s/AKfycbzuQECN1JVvw7aMY9fReqdgWkcRH0jmTljFcTsWYVOuq2FRAk7fAe8QMtggqS0wfAUr/exec'
# 글자 그대로 바꾸기 (맥·리눅스 같은 결과. sed -i 는 맥에서 다르게 동작해서 쓰지 않아요): rep <파일> <찾을 글자> <바꿀 글자>
rep() { node -e 'const fs=require("fs"),[f,a,b]=process.argv.slice(1);const s=fs.readFileSync(f,"utf8");if(!s.includes(a)){process.exit(3)}fs.writeFileSync(f,s.split(a).join(b))' "$1" "$2" "$3"; }
# OUT = 만들 폴더 (기본 out → 운영 release.sh. 개발용 dev.sh 는 out-dev 를 써서 운영 배포물과 섞이지 않아요)
O="${OUT:-out}"
case "$O" in out|out-dev) ;; *) echo "OUT 은 out 또는 out-dev 만 돼요"; exit 1;; esac
rm -rf "$O" && mkdir -p "$O/team" "$O/club"
# TEAM (모바일 m/ + PC pc/ + 기기 자동 전환 index.html)
cp -r ../../team/public/. $O/team/
if [ "$MODE" = prod ]; then
python3 ../../team/m-src/build_m.py $O/team/m "$API" prod >/dev/null   # 제목·안내에서 '테스트' 빼기
else
cat > $O/team/m/config.js <<JS
/* Firestore 시험 서버 (개발 프로젝트 $P). 운영·테스트 Apps Script 와 따로예요 */
window.TEAM_API = '$API';
window.TEAM_ENV = 'test';
document.addEventListener('DOMContentLoaded', function () { var b = document.createElement('div'); b.textContent = 'Firestore 시험 서버'; b.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;background:#e8590c;color:#fff;font:600 11px/1 sans-serif;padding:5px 8px;border-radius:10px;opacity:.9;pointer-events:none'; document.body.appendChild(b); });
JS
fi
cp delta.js $O/team/m/delta.js   # 저장 응답 줄이기 (바뀐 회원만 받아서 합치기)
rep $O/team/m/index.html '<script src="config.js"></script>' '<script src="config.js"></script><script src="delta.js"></script>'
grep -q 'src="delta.js"' $O/team/m/index.html || { echo "m/index.html 에 delta.js 를 넣지 못했어요"; exit 1; }
rep $O/team/pc/index.html "$OLD" "$API" || true   # PC 는 저장된 주소가 없을 수도 있어요
# CLUB (회원앱)
cp -r club-src/. $O/club/
if [ "$MODE" = prod ]; then
  # 운영: 맨 위 주소에서 바로 열리는 화면 (preview 경로·검수 표시 없음). 저장 이름은 예전 운영(bog_)과 같아서 로그인이 이어져요
  rm -rf $O/club/preview $O/club/push-sw.js
  sed -e 's#<base href="../">##' -e 's#<script src="preview/config.js"></script>#<script src="config.js"></script>#' -e 's#<title>\[검수\] 바디오프짐</title>#<title>바디오프짐</title>#' \
      -e "s#<link rel=\"preconnect\" href=\"https://script.google.com\">#<link rel=\"preconnect\" href=\"$ORIGIN\">#" club-src/index.html > $O/club/index.html
  grep -q '<script src="config.js"></script>' $O/club/index.html && ! grep -q '<base href' $O/club/index.html || { echo "회원앱 운영 화면 변환 실패"; exit 1; }
  grep -q '<link rel="manifest"' $O/club/index.html || rep $O/club/index.html '<link rel="apple-touch-icon"' '<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon"'
  cp club-prod/sw.js club-prod/manifest.webmanifest $O/club/
  cat > $O/club/config.js <<JS
// 회원앱 서버 주소 (새 Firebase 서버). 화면·서비스워커가 함께 읽어요.
self.BOG_API = '$API';
self.BOG_PUSH = true;    // 앱 푸시·알림함·알림 누르면 해당 화면
JS
  printf 'User-agent: *\nDisallow: /\n' > $O/club/robots.txt
  if grep -qE 'BOG_PREVIEW[[:space:]]*=[[:space:]]*true' $O/club/config.js; then echo "운영 config 에 검수 표시가 있어요"; exit 1; fi
else
cat > $O/club/preview/config.js <<JS
// [Firestore 시험] 개발 프로젝트 $P 의 시험 서버에 연결해요. 운영·테스트 Apps Script 와 따로예요.
self.BOG_API = '$API';
self.BOG_PREVIEW_SERVER = 'team';
self.BOG_PREVIEW = true; // 저장 이름 bogp_ (운영 bog_ 와 따로), 서비스워커 저장 안 함
self.BOG_PUSH = true;    // 새 서버: 앱 푸시 켜기·알림함·알림 누르면 해당 화면 (push-sw.js)
if (self.document) document.addEventListener('DOMContentLoaded', function () { var b = document.createElement('div'); b.textContent = 'Firestore 시험 서버'; b.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;background:#e8590c;color:#fff;font:600 11px/1 sans-serif;padding:5px 8px;border-radius:10px;opacity:.9;pointer-events:none'; document.body.appendChild(b); });
JS
rep $O/club/index.html '<link rel="preconnect" href="https://script.google.com">' "<link rel=\"preconnect\" href=\"$ORIGIN\">" || true
rep $O/club/index.html 'https://script.google.com"' "$ORIGIN\"" || true
fi
# 남은 Apps Script 주소가 없어야 해요 (있으면 멈춰요)
if grep -rlE "script.google.com/macros/s/AKfy" "$O" >/dev/null 2>&1; then echo "Apps Script 주소가 남아 있어요:"; grep -rlE "script.google.com/macros/s/AKfy" "$O"; exit 1; fi
echo "화면 준비 완료 → $API"
