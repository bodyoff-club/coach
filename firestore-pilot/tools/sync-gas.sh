#!/bin/sh
# Apps Script 파일(Code·Calc·MemberApp·TeamApp)을 시험 서버로 그대로 복사해요.
#   사용: sh tools/sync-gas.sh <.gs 파일들이 있는 폴더>
#   - Code.gs 의 SLOTS 비밀번호는 지우고 복사해요 (저장소가 공개라서). 실제 비밀번호는 Firebase 비밀값 SLOT_PASSES 에서 넣어요.
#   - 계산 엔진만 바꿀 때: sh tools/sync-gas.sh <폴더> calc   (Calc.gs 만 복사)
set -e
SRC="$1"; ONLY="$2"
DST="$(dirname "$0")/../functions/gas"
[ -d "$SRC" ] || { echo "폴더를 지정해 주세요"; exit 1; }
mkdir -p "$DST"
if [ "$ONLY" = calc ]; then FILES="Calc.gs"; else FILES="Calc.gs Code.gs MemberApp.gs TeamApp.gs"; fi
for f in $FILES; do
  [ -f "$SRC/$f" ] || { echo "$SRC/$f 가 없어요"; exit 1; }
  cp "$SRC/$f" "$DST/$f"
done
if [ "$ONLY" != calc ]; then
  # SLOTS 블록 안의 pass: '...' 값만 자리표시로 바꿔요
  python3 - "$DST/Code.gs" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p, encoding='utf8').read()
m = re.search(r"const SLOTS = \{[\s\S]*?\n\};", s)
blk = re.sub(r"(pass:\s*)'[^']*'", r"\1'여기에-비밀번호-입력'", m.group(0))
open(p, 'w', encoding='utf8').write(s[:m.start()] + blk + s[m.end():])
PY
fi
grep -o "BOG_CALC_VERSION_ = '[^']*'" "$DST/Calc.gs" || true
echo "복사 완료: $FILES → functions/gas/"
