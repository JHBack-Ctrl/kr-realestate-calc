#!/usr/bin/env bash
# 배포 러너에서 청약 일정 자료를 받고 사이트를 다시 빌드한다(.github/workflows/pages.yml).
# 배포를 멈추지 않는 것이 먼저라 언제나 0으로 끝난다. 받기·빌드가 안 되거나 청약과 상관없는 파일이 바뀌면 저장소 그대로 되돌린다.
set -u
cd "$(dirname "$0")/../.." || exit 0
DATA=tools/data/applyhome.json
# 청약 자료로 바뀌어도 되는 파일. 이 밖의 파일이 바뀌면 빌드 결과를 커밋하지 않고 머지한 것이니 저장소에 있는 대로 내보낸다
ALLOWED='subscription-schedule\.html|subscription-results\.html|index\.html|sitemap\.xml|rss\.xml|tools/build/page_dates\.json|tools/data/applyhome\.json'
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

if git diff --quiet -- "$DATA"; then out false; exit 0; fi   # 새 자료도 받아 둔 자료도 없음

if python3 -B tools/build/build.py > /tmp/schedule-build.log 2>&1; then
  other=$(git status --porcelain | cut -c4- | grep -vxE "$ALLOWED")
  if [ -z "$other" ]; then out "$fetched"; exit 0; fi
  echo "::warning::청약과 상관없는 파일이 바뀌어 저장소 그대로 배포합니다: $(echo "$other" | head -5 | tr '\n' ' ')"
else
  tail -5 /tmp/schedule-build.log
  echo "::warning::청약 일정 빌드가 실패해 저장소 그대로 배포합니다"
fi
if [ "${GITHUB_ACTIONS:-}" = true ]; then git checkout -q -- . && git clean -fdq; fi   # 손으로 돌릴 때는 작업 중인 파일을 지우지 않는다
out false
exit 0
