#!/usr/bin/env python3
"""은행 평균금리 받기(2026-12-29). 한국은행 경제통계시스템(ECOS) 공개 API.

예금은행 가중평균금리 가운데 새로 나간 대출·새로 받은 예금(신규취급액) 기준만 받아 tools/data/bank_rates.json에 둔다. 빌드(pages_rates.py)가 bank-rates.html을 그린다.
- 열쇠는 환경변수 ECOS_API_KEY. 주소에 실리므로 주소와 예외 원문은 찍지 않는다.
- 저장소에도 받은 값을 둔다(달마다 한 번 바뀌는 공개 통계라 작고, 못 받아도 쪽이 비지 않는다). 배포는 새 달이 나왔을 때만 파일이 바뀐다.
- 배포에서 받은 값은 캐시(rates_cache.json)에도 둔다. 다음에 못 받으면 저장소보다 새것인 캐시를 쓴다. 저장소가 더 새것이면 캐시는 버린다.
- 이상하면(항목이 비거나, 마지막 달이 뒤로 가거나, 0~30% 밖이면) 하나도 고치지 않는다.
"""
import datetime, http.client, json, os, re, sys, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT, CACHE = os.path.join(HERE, "bank_rates.json"), os.path.join(HERE, "rates_cache.json")
FROM = "201001"
KST = datetime.timezone(datetime.timedelta(hours=9))
SERIES = {   # 이름: (통계표, 항목)
    "mortgage": ("121Y006", "BECBLA0302"), "mortgage_fixed": ("121Y006", "BECBLA030201"), "mortgage_var": ("121Y006", "BECBLA030202"),
    "jeonse": ("121Y006", "BECBLA03041"), "credit": ("121Y006", "BECBLA03051"),
    "deposit": ("121Y002", "BEABAA2118"), "installment": ("121Y002", "BEABAA2122"),
}


class Failed(Exception):
    """받기 실패. 문구에는 주소나 열쇠를 넣지 않는다"""


def fetch(key, table, item, to):
    url = f"https://ecos.bok.or.kr/api/StatisticSearch/{key}/json/kr/1/1000/{table}/M/{FROM}/{to}/{item}"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r: raw = r.read()
    except urllib.error.HTTPError as e: raise Failed(f"HTTP {e.code}") from None
    except (OSError, ValueError, http.client.HTTPException) as e: raise Failed(type(e).__name__) from None
    return parse(raw)


def parse(raw):
    try: rows = json.loads(raw)["StatisticSearch"]["row"]; got = {r["TIME"]: float(r["DATA_VALUE"]) for r in rows if r["DATA_VALUE"] not in (None, "")}
    except (ValueError, KeyError, TypeError): raise Failed("자료가 아닌 응답") from None
    if not got or not all(re.fullmatch(r"\d{6}", k) and 0 < v < 30 for k, v in got.items()): raise Failed("값이 이상함")
    return dict(sorted(got.items()))


def last(d): return max(d["series"]["mortgage"]) if d else ""


def check(old, new):
    """새로 받은 값을 써도 되는지. 마지막 달은 모든 항목이 같아야 한다(발표 중간에 일부만 올라온 때를 거른다)"""
    if len({max(s) for s in new.values()}) != 1: raise Failed("항목마다 마지막 달이 다름")
    for k, s in new.items():
        if old and (max(s) < max(old["series"][k]) or len(s) < len(old["series"][k])): raise Failed("지난 자료보다 적음")


def load(p):
    try: d = json.load(open(p, encoding="utf-8")); return d if set(d["series"]) == set(SERIES) else None
    except (OSError, ValueError, KeyError, TypeError): return None


def save(p, d):
    with open(p, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace('"},"', '"},\n"').replace('},"', '},\n"') + "\n")


def main():
    now = datetime.datetime.now(KST); mine, cache = load(OUT), load(CACHE)
    base = cache if cache and last(cache) >= last(mine) else mine
    key = os.environ.get("ECOS_API_KEY", "").strip(); ok = False
    if key:
        try:
            new = {k: fetch(key, t, i, now.strftime("%Y%m")) for k, (t, i) in SERIES.items()}; check(base, new); ok = True
            if not base or new != base["series"]: base = {"fetched": now.strftime("%Y-%m-%d"), "series": new}   # 값이 그대로면 받은 날도 그대로 둔다. 바꾸면 날마다 쪽이 바뀐 것이 된다
        except Failed as e: print(f"::warning::은행 금리를 받지 못했습니다: {e}")
    if not base: return 1
    if base != mine: save(OUT, base)
    save(CACHE, base)
    print(f"은행 금리 {last(base)}까지, {'받음' if ok else '지난 자료'}")
    return 0 if ok else 1


if __name__ == "__main__": sys.exit(main())
