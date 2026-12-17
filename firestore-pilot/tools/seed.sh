#!/bin/sh
# 가상 회원 30명 넣기 (여러 번 해도 같은 ID 로 덮어써요). 회원앱 테스트 로그인 3개가 화면에 나와요.
#   사용: sh tools/seed.sh <프로젝트ID> <테스트 대표 비밀번호> [센터ID]
#         운영 프로젝트(bodyoff-team)는 검수용 센터(review)에만: sh tools/seed.sh bodyoff-team <검수 센터 대표 비밀번호> review
#         (실제 회원이 있는 센터는 서버가 거절해요: HAS_REAL_DATA)
set -e
P="$1"; PW="$2"; C="$3"
case "$P" in ''|bodyoff-club) echo "개발 프로젝트 ID 를 적어 주세요"; exit 1;; esac
if [ "$P" = bodyoff-team ] && [ "$C" != review ]; then echo "bodyoff-team 에서는 검수 센터(review)에만 넣을 수 있어요"; exit 1; fi
[ -n "$PW" ] || { echo "테스트 대표 비밀번호를 적어 주세요"; exit 1; }
BODY=$(node -e 'const o={op:"pilotSeed",pass:process.argv[1]};if(process.argv[2])o.center=process.argv[2];process.stdout.write(JSON.stringify(o))' "$PW" "$C")   # 센터를 꼭 적어 보내요 (안 적으면 기본 센터 bodyoff 로 가요)
curl -s -X POST -H 'Content-Type: text/plain;charset=utf-8' --data "$BODY" "https://asia-northeast3-$P.cloudfunctions.net/api"
echo
