#!/bin/sh
# 저장소 맨 위의 코치 PC 화면 파일을 team/public/pc/ 로 그대로 복사해요 (내용은 바꾸지 않아요).
# 사용: sh team/build.sh  →  cd team && firebase hosting:channel:deploy test   (테스트 주소, 라이브와 분리)
set -e
cd "$(dirname "$0")/.."
mkdir -p team/public/pc
for f in index.html sw.js manifest.webmanifest icon-192.png icon-512.png maskable-512.png apple-touch-icon.png favicon-32.png; do
  cp "$f" team/public/pc/
done
echo "team/public/pc 준비 완료"
