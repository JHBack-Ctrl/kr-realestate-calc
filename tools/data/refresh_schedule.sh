#!/usr/bin/env bash
# 배포 러너에서 청약 일정 자료를 받고, 받아 둔 실거래가와 함께 사이트를 다시 빌드한다(.github/workflows/pages.yml).
# 배포를 멈추지 않는 것이 먼저라 언제나 0으로 끝난다. 받기·빌드가 안 되거나 자료와 상관없는 파일이 바뀌면 저장소 그대로 되돌린다.
set -u
cd "$(dirname "$0")/../.." || exit 0
DATA=tools/data/applyhome.json
APT=tools/data/aptprice.json   # 아파트 실거래가. aptprice.yml이 받아 캐시에 둔 것을 배포가 가져다 놓는다
# 받은 자료로 바뀌어도 되는 파일. 이 밖의 파일이 바뀌면 빌드 결과를 커밋하지 않고 머지한 것이니 저장소에 있는 대로 내보낸다
ALLOWED='subscription-schedule\.html|subscription-results\.html|lh-rental\.html|apt-price\.html|index\.html|sitemap\.xml|rss\.xml|tools/build/page_dates\.json|tools/data/applyhome\.json'
out() { [ -n "${GITHUB_OUTPUT:-}" ] && echo "fetched=$1" >> "$GITHUB_OUTPUT"; return 0; }

fetched=false
if [ -z "${APPLYHOME_API_KEY:-}" ]; then
  echo "::notice::APPLYHOME_API_KEY가 없어 청약 일정을 받지 않습니다"
else
  for i in 1 2 3; do
    if python3 tools/data/fetch_applyhome.py; then fetched=true; break; fi
    [ "$i" -lt 3 ] && sleep 15
  done
  [ "$fetched" = true ] || echo "::warning::청약 일정을 받지 못해 지난번에 받은 자료로 배포합니다"
fi
unset APPLYHOME_API_KEY

undo() { if [ "${GITHUB_ACTIONS:-}" = true ]; then git checkout -q -- "$@" && git clean -fdq; fi; }   # 손으로 돌릴 때는 작업 중인 파일을 지우지 않는다
# 빌드하고 자료와 상관없는 파일이 바뀌지 않았는지 본다. apt/와 aptprice.json은 .gitignore에 있어 여기 걸리지 않는다
build() {
  if ! python3 -B tools/build/build.py > /tmp/schedule-build.log 2>&1; then tail -5 /tmp/schedule-build.log; echo "::warning::$1 빌드가 실패했습니다"; return 1; fi
  local other; other=$(git status --porcelain | cut -c4- | grep -vxE "$ALLOWED")
  [ -z "$other" ] && return 0
  echo "::warning::$1 빌드에서 자료와 상관없는 파일이 바뀌었습니다: $(echo "$other" | head -5 | tr '\n' ' ')"; return 1
}

if git diff --quiet -- "$DATA" && [ ! -s "$APT" ]; then out false; exit 0; fi   # 새 자료도 받아 둔 자료도 없음

# 실거래가 때문에 빌드가 막히면 그것만 빼고 한 번 더. 청약 달력까지 멈추지 않게
if [ -s "$APT" ]; then
  if build "실거래가를 넣은"; then out "$fetched"; exit 0; fi
  cp "$DATA" /tmp/applyhome.json; undo .; cp /tmp/applyhome.json "$DATA"
  [ "${GITHUB_ACTIONS:-}" = true ] && rm -rf "$APT" apt
fi
if build "청약 자료"; then out "$fetched"; exit 0; fi
echo "::warning::저장소 그대로 배포합니다"
undo .
out false
exit 0
