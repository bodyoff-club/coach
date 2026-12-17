#!/bin/sh
# 시험 화면 만들기: TEAM(강사 앱) + CLUB(회원앱) 사본에서 서버 주소만 Firestore 시험 서버로 바꿔요.
#   사용: sh hosting/build.sh <프로젝트ID>     (예: bodyoff-dev)
#   원본 화면 코드는 고치지 않아요. TEAM = 저장소의 team/public, CLUB = hosting/club-src (회원앱 CLUB 테스트 v4 사본)
set -e
cd "$(dirname "$0")"
P="$1"; [ -n "$P" ] || { echo "프로젝트 ID 를 적어 주세요"; exit 1; }
API="${API_URL:-https://asia-northeast3-$P.cloudfunctions.net/api}"
ORIGIN="$(echo "$API" | sed -E "s#(https?://[^/]+).*#\1#")"
OLD='https://script.google.com/macros/s/AKfycbzuQECN1JVvw7aMY9fReqdgWkcRH0jmTljFcTsWYVOuq2FRAk7fAe8QMtggqS0wfAUr/exec'
rm -rf out && mkdir -p out/team out/club
# TEAM (모바일 m/ + PC pc/ + 기기 자동 전환 index.html)
cp -r ../../team/public/. out/team/
cat > out/team/m/config.js <<JS
/* Firestore 시험 서버 (개발 프로젝트 $P). 운영·테스트 Apps Script 와 따로예요 */
window.TEAM_API = '$API';
window.TEAM_ENV = 'test';
document.addEventListener('DOMContentLoaded', function () { var b = document.createElement('div'); b.textContent = 'Firestore 시험 서버'; b.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;background:#e8590c;color:#fff;font:600 11px/1 sans-serif;padding:5px 8px;border-radius:10px;opacity:.9;pointer-events:none'; document.body.appendChild(b); });
JS
cp delta.js out/team/m/delta.js   # 저장 응답 줄이기 (바뀐 회원만 받아서 합치기)
sed -i 's#<script src="config.js"></script>#<script src="config.js"></script><script src="delta.js"></script>#' out/team/m/index.html
grep -q 'src="delta.js"' out/team/m/index.html || { echo "m/index.html 에 delta.js 를 넣지 못했어요"; exit 1; }
sed -i "s#$OLD#$API#g" out/team/pc/index.html
# CLUB (회원앱)
cp -r club-src/. out/club/
cat > out/club/preview/config.js <<JS
// [Firestore 시험] 개발 프로젝트 $P 의 시험 서버에 연결해요. 운영·테스트 Apps Script 와 따로예요.
self.BOG_API = '$API';
self.BOG_PREVIEW_SERVER = 'team';
self.BOG_PREVIEW = true; // 저장 이름 bogp_ (운영 bog_ 와 따로), 서비스워커 저장 안 함
self.BOG_PUSH = true;    // 새 서버: 앱 푸시 켜기·알림함·알림 누르면 해당 화면 (push-sw.js)
if (self.document) document.addEventListener('DOMContentLoaded', function () { var b = document.createElement('div'); b.textContent = 'Firestore 시험 서버'; b.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99999;background:#e8590c;color:#fff;font:600 11px/1 sans-serif;padding:5px 8px;border-radius:10px;opacity:.9;pointer-events:none'; document.body.appendChild(b); });
JS
sed -i "s#https://script.google.com\"#$ORIGIN\"#; s#<link rel=\"preconnect\" href=\"https://script.google.com\">#<link rel=\"preconnect\" href=\"$ORIGIN\">#" out/club/index.html
# 남은 Apps Script 주소가 없어야 해요 (있으면 멈춰요)
if grep -rlE "script.google.com/macros/s/AKfy" out >/dev/null 2>&1; then echo "Apps Script 주소가 남아 있어요:"; grep -rlE "script.google.com/macros/s/AKfy" out; exit 1; fi
echo "화면 준비 완료 → $API"
