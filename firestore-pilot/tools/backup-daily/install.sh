#!/bin/bash
# 매일 자동 백업 설치 (맥에서 한 번만): sh install.sh
#   새벽 3시 · 맥이 자고 있었으면 깨어날 때 · 꺼져 있었으면 다음 로그인 때 · 그 밖에 1시간마다 '오늘 백업 했나' 확인만
#   지우기: sh install.sh remove
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; LABEL=kr.bodyoff.backup
PL="$HOME/Library/LaunchAgents/$LABEL.plist"; BASE="$HOME/bodyoff-backup"
if [ "${1:-}" = remove ]; then launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PL"; echo "자동 백업을 껐어요 (백업 파일은 그대로)"; exit 0; fi
NODE=$(command -v node) || { echo "node 가 없어요"; exit 1; }
mkdir -p "$BASE/state" "$BASE/logs"; chmod 700 "$BASE" "$BASE/state" "$BASE/logs"
dirname "$NODE" > "$BASE/state/node-path"
chmod 700 "$HERE/bodyoff-backup.sh"
(cd "$HERE/../migrate" && [ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null)
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PL" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HERE/bodyoff-backup.sh</string><string>auto</string></array>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>
  <key>StartInterval</key><integer>3600</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$BASE/logs/launchd.log</string>
  <key>StandardErrorPath</key><string>$BASE/logs/launchd.log</string>
  <key>LowPriorityIO</key><true/>
</dict></plist>
PLIST
plutil -lint "$PL" >/dev/null
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PL"
launchctl enable "gui/$(id -u)/$LABEL"
echo "✔ 설치했어요: $PL"
launchctl print "gui/$(id -u)/$LABEL" | grep -E 'state|program|run interval|last exit' || true
