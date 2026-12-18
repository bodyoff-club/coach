#!/bin/bash
# 바디오프짐 매일 자동 백업 (맥 launchd 가 실행해요. Claude 와 상관없이 돌아요)
#   bodyoff-backup.sh auto    launchd 용: 오늘 백업이 아직 없고 새벽 3시가 지났으면(또는 놓친 날이 있으면) 백업
#   bodyoff-backup.sh now     지금 바로 백업 (전체 차례면 전체, 아니면 변경분)
#   bodyoff-backup.sh full    지금 바로 전체 백업 + 복구 검증
#   bodyoff-backup.sh status  마지막 결과 보기
#   bodyoff-backup.sh test-alert  알림이 뜨는지 시험
# [12-18 읽기 줄이기] 주 1회(마지막 전체 뒤 7일째) 전체 백업 + 복구 검증, 나머지 날은 변경분(바뀐 문서 + 지운 문서)만.
#   전체 = 센터 전체 1번 읽기 (복구 검증은 그 읽은 내용으로, 운영 데이터에 쓰지 않음) / 변경분 = 바뀐 문서 수 + 건수 집계 몇 건
#   변경분 건수가 맞지 않으면 바로 전체 백업으로 바꿔요. 복구: node tools/migrate/chain.js (README 참고)
umask 077
set -u
BASE="$HOME/bodyoff-backup"; DAILY="$BASE/daily"; MONTHLY="$BASE/monthly"; FAILED="$BASE/failed"; LOGD="$BASE/logs"; STATE="$BASE/state"
HERE="$(cd "$(dirname "$0")" && pwd)"; TOOLS="$(cd "$HERE/../migrate" && pwd)"
PROJECT="${BODYOFF_PROJECT:-bodyoff-team}"; CENTER="${BODYOFF_CENTER:-bodyoff}"
[ -f "$STATE/node-path" ] && export PATH="$(cat "$STATE/node-path"):$PATH"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
MODE="${1:-auto}"
mkdir -p "$DAILY" "$MONTHLY" "$FAILED" "$LOGD" "$STATE"; chmod 700 "$BASE" "$DAILY" "$MONTHLY" "$FAILED" "$LOGD" "$STATE"
LOG="$LOGD/backup-$(date +%Y-%m).log"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
alert() {   # 알림 센터 알림 + 확인 누를 때까지 남는 창 (하루 지나면 자동으로 닫혀요)
  /usr/bin/osascript -e "display notification \"$2\" with title \"$1\" sound name \"Basso\"" >/dev/null 2>&1
  ( /usr/bin/osascript -e "display alert \"$1\" message \"$2\" as critical giving up after 86400" >/dev/null 2>&1 & )
}
fail() {   # 실패 알림은 6시간에 한 번만 (매시간 다시 시도해요)
  log "실패: $1 | $2"; echo "실패 $(date '+%Y-%m-%d %H:%M') $1" > "$STATE/status"
  local now last; now=$(date +%s); last=$(cat "$STATE/last-alert" 2>/dev/null || echo 0)
  if [ "$MODE" != auto ] || [ $((now - last)) -ge 21600 ]; then echo "$now" > "$STATE/last-alert"; alert "바디오프짐 백업 실패" "$1 $2"; fi
  exit 1
}

case "$MODE" in
status) cat "$STATE/status" 2>/dev/null || echo "아직 기록 없음"; echo "마지막 성공: $(cat "$STATE/last-success" 2>/dev/null || echo 없음)"
        echo "일별 $(ls "$DAILY" | grep -c '\.xlsx$')개 · 월별 $(ls "$MONTHLY" | grep -c '\.xlsx$')개"; exit 0;;
test-alert) alert "바디오프짐 백업 알림 시험" "이 창이 보이면 실패 알림도 이렇게 떠요."; exit 0;;
auto|now|full) ;;
*) sed -n '2,10p' "$0"; exit 1;;
esac

# 오늘 할 차례인지 (auto): 오늘 성공 기록이 없고 3시가 지났거나, 어제 것도 없으면(맥이 꺼져 있던 날) 바로
TODAY=$(date +%F); YDAY=$(date -v-1d +%F 2>/dev/null || date -d yesterday +%F); LAST=$(cat "$STATE/last-success-date" 2>/dev/null || echo "")
if [ "$MODE" = auto ]; then
  [ "$LAST" = "$TODAY" ] && exit 0
  if [ "$(date +%H)" -lt 3 ] && [ "$LAST" = "$YDAY" ]; then exit 0; fi
fi
# 동시에 두 번 돌지 않게
if ! mkdir "$STATE/lock" 2>/dev/null; then
  if [ -n "$(find "$STATE/lock" -maxdepth 0 -mmin +120 2>/dev/null)" ]; then rmdir "$STATE/lock"; mkdir "$STATE/lock" || exit 0; else exit 0; fi
fi
trap 'rmdir "$STATE/lock" 2>/dev/null' EXIT
command -v node >/dev/null 2>&1 || fail "node 를 찾지 못했어요." "설치 스크립트(install.sh)를 다시 실행해 주세요."
[ -f "$HOME/.config/gcloud/application_default_credentials.json" ] || fail "구글(Firebase) 인증 파일이 없어요." "터미널: gcloud auth application-default login"

auth_msg() { grep -qiE 'invalid_grant|invalid_rapt|reauth|Could not load the default credentials|UNAUTHENTICATED|PERMISSION_DENIED|Getting metadata from plugin failed|refresh token' <<< "$1"; }
full_due() {   # 마지막 전체 백업이 없거나 7일째면 전체
  [ "$MODE" = full ] && { echo full; return; }
  node -e 'const fs=require("fs");try{const s=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(Date.now()-Date.parse(s.fullAt)>=6.5*864e5||!fs.existsSync(s.full)?"full":"incr")}catch(e){process.stdout.write("full")}' "$STATE/chain-$CENTER.json"
}
one_try() {   # $1 = full | incr. 성공하면 FILE·KIND·INFO
  local out rc; KIND="$1"
  out=$(cd "$TOOLS" && node backup.js --mode "$1" --project "$PROJECT" --center "$CENTER" --out "$DAILY" --state "$STATE" 2>&1); rc=$?
  if [ $rc -eq 1 ] || { [ $rc -ne 0 ] && [ $rc -ne 2 ]; }; then
    if auth_msg "$out"; then fail "구글(Firebase) 인증이 만료됐어요." "터미널: gcloud auth application-default login 후 bodyoff-backup.sh now"; fi
    log "백업 오류($1): $( (echo "$out" | grep -iE 'error|denied|credential|unavailable|timeout|못|없' | grep -viE 'node.js v|warning' | head -n 3; echo "$out" | tail -n 1) | tr '\n' ' ' | cut -c1-300)"; return 1
  fi
  FILE=$(echo "$out" | sed -n "s/^file: '\(.*\.xlsx\)'.*/\1/p" | head -n 1)
  READS=$(echo "$out" | tr -d '\n' | sed -n 's/.*reads: *\([0-9]*\).*/\1/p' | head -n 1)
  COUNTS=$(echo "$out" | tr -d '\n' | sed -n 's/.*counts: *{\([^}]*\)}.*/\1/p' | tr -s ' ' | cut -c1-400)
  if [ $rc -eq 2 ]; then   # 결과 불일치
    if echo "$out" | grep -q "needFull: true" && [ "$1" = incr ]; then log "변경분 확인 불일치 → 전체 백업으로: $(echo "$out" | grep -oE "error: '[^']*'" | head -n 1 | cut -c1-200)"; [ -n "$FILE" ] && [ -f "$FILE" ] && mv "$FILE" "$FAILED/"; one_try full; return $?; fi
    log "복구 검증 불일치: $(echo "$out" | grep -E '차이|내용 다름|없음|error' | head -n 5 | sed -E 's/[^ ]+ 내용 다름/(문서) 내용 다름/g' | tr '\n' ' ' | cut -c1-300)"
    [ -n "$FILE" ] && [ -f "$FILE" ] && mv "$FILE" "$FAILED/"; return 1
  fi
  [ -n "$FILE" ] && [ -f "$FILE" ] || { log "백업 파일 경로를 못 찾음"; return 1; }
  chmod 600 "$FILE"
  if [ "$1" = full ]; then
    local size nc; size=$(wc -c < "$FILE" | tr -d ' '); nc=$(echo "$COUNTS" | sed -n 's/.*clients: *\([0-9]*\).*/\1/p')
    [ "$size" -gt 5000 ] && [ "${nc:-0}" -gt 0 ] || { log "백업이 비어 있음 (파일 $size 바이트, 회원 ${nc:-0}명)"; mv "$FILE" "$FAILED/"; return 1; }
    if echo "$out" | grep -q "chainOk: false"; then log "주의: 변경분 사슬과 전체가 달라요 $(echo "$out" | tr -d '\n' | sed -n "s/.*chainBad: *\[\([^]]*\)\].*/\1/p" | cut -c1-200)"; alert "바디오프짐 백업 확인 필요" "전체 백업은 정상이에요. 변경분 백업 사슬에 차이가 있어 로그를 확인해 주세요."; fi
    INFO="전체 · 복구 검증 일치$(echo "$out" | grep -q 'chainOk: true' && echo ' · 변경분 사슬 일치')"
  else
    INFO="변경분 · 건수 확인 일치"
  fi
  return 0
}
log "시작 ($MODE)"
FILE=""; COUNTS=""; INFO=""; READS=""; KIND=""
PICK=$(full_due)
if ! one_try "$PICK"; then sleep 90; one_try "$PICK" || fail "백업 또는 복구 검증이 두 번 실패했어요." "로그: ~/bodyoff-backup/logs (오래된 백업은 지우지 않았어요)"; fi

# 성공 → 기록, 월별 사본, 정리 (검증 통과 뒤에만)
echo "$TODAY" > "$STATE/last-success-date"; date '+%Y-%m-%d %H:%M' > "$STATE/last-success"; rm -f "$STATE/last-alert"
M=$(date +%Y-%m); [ "$KIND" = full ] && [ ! -f "$MONTHLY/$CENTER-$M.xlsx" ] && { cp -p "$FILE" "$MONTHLY/$CENTER-$M.xlsx"; chmod 600 "$MONTHLY/$CENTER-$M.xlsx"; log "월별 백업 $M"; }
find "$DAILY" -maxdepth 1 -name "$CENTER-*.xlsx" -type f -mtime +30 -print -delete 2>/dev/null | while read -r f; do log "정리(일별 30일 지남) $(basename "$f")"; done
ls -1 "$MONTHLY" | grep -E "^$CENTER-[0-9]{4}-[0-9]{2}\.xlsx$" | sort -r | tail -n +13 | while read -r f; do rm -f "$MONTHLY/$f"; log "정리(월별 12개 초과) $f"; done
find "$FAILED" -maxdepth 1 -type f -mtime +14 -delete 2>/dev/null
find "$LOGD" -maxdepth 1 -name 'backup-*.log' -mtime +400 -delete 2>/dev/null
echo "성공 $(date '+%Y-%m-%d %H:%M') $(basename "$FILE") · $INFO" > "$STATE/status"
log "성공 $(basename "$FILE") · $INFO · 읽기 ${READS:-?}건 · 건수 $COUNTS"
exit 0
