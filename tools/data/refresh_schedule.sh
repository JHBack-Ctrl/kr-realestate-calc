#!/usr/bin/env bash
# 배포 러너에서 청약 일정 자료와 은행 금리를 받고, 받아 둔 실거래가와 함께 사이트를 다시 빌드한다(.github/workflows/pages.yml).
# 배포를 멈추지 않는 것이 먼저라 언제나 0으로 끝난다. 받기·빌드가 안 되거나 자료와 상관없는 파일이 바뀌면 저장소 그대로 되돌린다.
set -u
cd "$(dirname "$0")/../.." || exit 0
DATA=tools/data/applyhome.json
APT=tools/data/aptprice.json   # 아파트 실거래가. aptprice.yml이 받아 캐시에 둔 것을 배포가 가져다 놓는다
MORE='tools/data/villaprice.json tools/data/offiprice.json'   # 빌라·오피스텔 실거래가. 같은 작업이 받아 둔다
HOMES=tools/data/myhome.json   # 마이홈 공공임대·공공분양 공고(fetch_myhome.py). 저장소에는 없고 배포가 캐시로 넘긴다
AUCTION=tools/data/onbid.json   # 온비드 공매로 파는 집(fetch_onbid.py). 실거래가와 같은 작업이 하루 한 번 받아 캐시에 둔다
RONE=tools/data/rone_week.json   # 한국부동산원 주간 아파트 매매·전세가격지수(fetch_rone.py). 저장소에는 없고 배포가 캐시로 넘긴다
STATS=tools/data/rstats.json   # 한국부동산원 달·분기 통계(fetch_stats.py). aptprice.yml이 하루 한 번 받아 캐시에 둔다
RATES=tools/data/bank_rates.json   # 은행 평균금리(fetch_rates.py). 달마다 한 번 바뀌고 저장소에도 있다. 배포에서 받은 것은 캐시 rates_cache.json에 남는다
# 받은 자료로 바뀌어도 되는 파일. 이 밖의 파일이 바뀌면 빌드 결과를 커밋하지 않고 머지한 것이니 저장소에 있는 대로 내보낸다
ALLOWED='subscription-schedule\.html|subscription-results\.html|lh-rental\.html|public-sale\.html|apt-price\.html|villa-price\.html|officetel-price\.html|public-auction\.html|rent-price\.html|my-town\.html|apt-weekly\.html|housing-stats\.html|bank-rates\.html|index\.html|sitemap\.xml|rss\.xml|tools/build/page_dates\.json|tools/data/(applyhome|bank_rates)\.json'
has_more() { local f; for f in $MORE; do [ -s "$f" ] && return 0; done; return 1; }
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
python3 tools/data/fetch_myhome.py || true   # 못 받으면 지난 자료를 쓰고 넘어간다
unset APPLYHOME_API_KEY
python3 tools/data/fetch_rates.py || true   # 못 받으면 지난 자료를 쓰고 넘어간다
unset ECOS_API_KEY
timeout 300 python3 tools/data/fetch_rone.py || true   # 못 받으면 지난 자료를 쓰고 넘어간다. 서버가 느린 날이 있어 5분에서 끊는다
unset RONE_API_KEY

undo() { if [ "${GITHUB_ACTIONS:-}" = true ]; then git checkout -q -- "$@" && git clean -fdq; rm -rf cal; fi; }   # 손으로 돌릴 때는 작업 중인 파일을 지우지 않는다. cal/(캘린더 일정 파일)은 .gitignore에 있어 따로 지운다
# 빌드하고 자료와 상관없는 파일이 바뀌지 않았는지 본다. apt/, cal/, aptprice.json, villaprice.json, offiprice.json, myhome.json, onbid.json, rone_week.json, rstats.json, pubprice.zip은 .gitignore에 있어 여기 걸리지 않는다
build() {
  if ! python3 -B tools/build/build.py > /tmp/schedule-build.log 2>&1; then tail -5 /tmp/schedule-build.log; echo "::warning::$1 빌드가 실패했습니다"; return 1; fi
  local other; other=$(git status --porcelain | cut -c4- | grep -vxE "$ALLOWED")
  [ -z "$other" ] && return 0
  echo "::warning::$1 빌드에서 자료와 상관없는 파일이 바뀌었습니다: $(echo "$other" | head -5 | tr '\n' ' ')"; return 1
}

if git diff --quiet -- "$DATA" "$RATES" && [ ! -s "$APT" ] && [ ! -s "$HOMES" ] && [ ! -s "$AUCTION" ] && [ ! -s "$RONE" ] && [ ! -s "$STATS" ] && ! has_more; then out false; exit 0; fi   # 새 자료도 받아 둔 자료도 없음

# 한 자료 때문에 빌드가 막히면 그것만 빼고 다시. 청약 달력까지 멈추지 않게 부동산 통계, 주간 변동률, 공매, 빌라·오피스텔 실거래가, 아파트 실거래가, 마이홈 공고, 은행 금리 순서로 뺀다
keep() { cp "$DATA" /tmp/applyhome.json; cp "$RATES" /tmp/bank_rates.json; undo .; cp /tmp/applyhome.json "$DATA"; [ "${1:-}" = rates ] && cp /tmp/bank_rates.json "$RATES"; return 0; }
if [ -s "$STATS" ]; then
  if build "부동산 통계를 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  export RSTATS_FILE=none
fi
if [ -s "$RONE" ]; then
  if build "주간 변동률을 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  export RONE_FILE=none   # 이 자료만 건너뛴다(site_core는 없는 파일이면 빈 자료로 본다)
fi
if [ -s "$AUCTION" ]; then
  if build "공매 물건을 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  [ "${GITHUB_ACTIONS:-}" = true ] && rm -f "$AUCTION" apt/onbid.json
fi
if has_more; then
  if build "빌라·오피스텔 실거래가를 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  [ "${GITHUB_ACTIONS:-}" = true ] && rm -f $MORE
fi
# 아래에서 apt/를 통째로 지울 수 있다. 공시가격(apt/p-….json)은 이 스크립트가 끝난 뒤 pages.yml이 푼다. 푸는 단계를 앞으로 옮기면 여기서 함께 지워진다
if [ -s "$APT" ]; then
  if build "실거래가를 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  [ "${GITHUB_ACTIONS:-}" = true ] && rm -rf "$APT" apt
fi
if [ -s "$HOMES" ]; then
  if build "마이홈 공고를 넣은"; then out "$fetched"; exit 0; fi
  keep rates
  [ "${GITHUB_ACTIONS:-}" = true ] && rm -f "$HOMES"
fi
if build "청약과 은행 금리"; then out "$fetched"; exit 0; fi
if ! git diff --quiet -- "$RATES"; then keep; if build "청약 자료만 넣은"; then out "$fetched"; exit 0; fi; fi
echo "::warning::저장소 그대로 배포합니다"
undo .
out false
exit 0
