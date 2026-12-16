#!/bin/sh
# TEAM Firebase 화면 만들기.
#   pc/ = 저장소 맨 위 코치 PC 화면 복사본, m/ = v37 시안 + 서버 연결(team.js)
# 사용: sh team/build.sh test   → 테스트 Apps Script 에 연결 (기본값)
#       sh team/build.sh prod   → 운영 Apps Script 에 연결 (최종 승인 뒤에만)
# 그다음: cd team && firebase hosting:channel:deploy test   (테스트 주소, 라이브와 분리)
set -e
cd "$(dirname "$0")/.."
ENV="${1:-test}"
TEST_API='https://script.google.com/macros/s/AKfycbzuQECN1JVvw7aMY9fReqdgWkcRH0jmTljFcTsWYVOuq2FRAk7fAe8QMtggqS0wfAUr/exec'
PROD_API=$(sed -n "s/.*window.BOG_API = '\([^']*\)'.*/\1/p" index.html | head -n 1)
if [ "$ENV" = prod ]; then API="$PROD_API"; else ENV=test; API="$TEST_API"; fi
mkdir -p team/public/pc
for f in index.html sw.js manifest.webmanifest icon-192.png icon-512.png maskable-512.png apple-touch-icon.png favicon-32.png; do
  cp "$f" team/public/pc/
done
if [ "$ENV" = test ]; then
  # 테스트에서는 PC 화면도 테스트 서버에 연결 (운영 서버 주소를 바꿔 넣어요)
  sed -i "s#$PROD_API#$TEST_API#" team/public/pc/index.html
  grep -q "$TEST_API" team/public/pc/index.html
fi
python3 team/m-src/build_m.py team/public/m "$API" "$ENV"
echo "team/public 준비 완료 ($ENV): $API"
