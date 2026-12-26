#!/usr/bin/env python3
"""아파트 실거래가 받기 (2026-12-27).

국토교통부의 두 서비스에서 최근 계약을 받아 시·군·구별, 단지별로 셈한 값만 남긴다(거래 한 건 한 건은 저장하지 않는다).
빌드(pages_aptprice.py)가 이 값으로 apt-price.html과 apt/<시군구 코드>.json을 만들고, 계산기의 「실거래가 불러오기」(js/apt-load.js)가 그 json을 읽는다.
  1. 「국토교통부_아파트 매매 실거래가 상세 자료」(공공데이터포털 15126468)
  2. 「국토교통부_아파트 전월세 실거래가 자료」(15126474)

- 인증키는 환경변수 APPLYHOME_API_KEY(청약 자료와 같은 포털 키). 키가 주소에 실리므로 주소와 예외 원문은 찍지 않는다.
- 셈하는 법(화면에도 그대로 적는다)
  · 매매: 해제된 거래와 직거래를 뺀 가운데값. 직거래는 가족 사이 거래처럼 시세와 다른 값이 섞인다
  · 전세: 월세가 0원인 계약 가운데 「갱신」을 뺀 가운데값. 갱신은 5% 상한에 묶여 새 계약보다 낮다
  · 전세가율: 같은 단지, 같은 면적(전용 ㎡ 정수)에서 매매와 전세가 둘 다 있는 것만 짝지어 비율을 내고, 그 가운데값을 지역 값으로 쓴다.
    지역 전체의 매매 가운데값과 전세 가운데값을 그냥 나누면 팔린 집과 세놓은 집이 달라 값이 틀어진다
- 신고 기한이 계약 뒤 30일이라 최근 한 달은 덜 찬 자료다.

돌리는 법(.github/workflows/aptprice.yml이 날마다 한 번):
  받기    fetch_aptprice.py --shard 0/4 --have aptprice.json --out shard-0.json   오늘 받은 지역은 건너뛰고 나머지를 나눠 받는다
  합치기  fetch_aptprice.py --into aptprice.json --merge shard-*.json              받은 지역만 바꾸고 못 받은 지역은 지난 값을 둔다
  가짜    fetch_aptprice.py --raw sample/aptprice_raw_sample.json --out 자료.json  지어낸 계약을 같은 식으로 셈한다(검증과 시안용)
깃허브 실행 서버 가운데 일부(AWS)는 apis.data.go.kr에 닿지 못해, 못 받은 지역이 남으면 워크플로가 다른 서버로 다시 돌린다.
"""
import argparse, collections, concurrent.futures, datetime, http.client, json, os, re, statistics, sys, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

BASE = "https://apis.data.go.kr/1613000/"
SALE, RENT = "RTMSDataSvcAptTradeDev", "RTMSDataSvcAptRent"
HERE = os.path.dirname(os.path.abspath(__file__))
KST = datetime.timezone(datetime.timedelta(hours=9))
MONTHS = 3          # 이번 달 말고 앞의 몇 달
PAGE, MAX_PAGES, WORKERS, TRIES = 1000, 30, 8, 5
BANDS = (("s", 0, 60), ("m", 60, 85), ("l", 85, 9999))   # 전용면적 60㎡ 이하 · 60 초과 85 이하 · 85 초과


class Failed(Exception):
    """받기 실패. 문구에는 주소나 키를 넣지 않는다"""


def fetch(url):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r: raw = r.read()
    except urllib.error.HTTPError as e: raise Failed(f"HTTP {e.code}") from None
    except (OSError, ValueError, http.client.HTTPException) as e: raise Failed(type(e).__name__) from None
    try: root = ET.fromstring(raw)
    except ET.ParseError: raise Failed("XML이 아닌 응답") from None
    code = (root.findtext(".//resultCode") or root.findtext(".//returnReasonCode") or "").strip()
    if code not in ("000", "00"):
        m = re.search(rb"\b[A-Z]+(?:_[A-Z]+)+\b", raw)
        raise Failed(m.group(0).decode() if m else f"결과코드 {code or '없음'}")
    return root


def rows(service, code, ym, key):
    """한 시·군·구의 한 달치 계약. 쪽을 나눠 총 건수만큼 받는다"""
    out, page = [], 1
    while page <= MAX_PAGES:
        q = urllib.parse.urlencode({"serviceKey": key, "LAWD_CD": code, "DEAL_YMD": ym, "pageNo": page, "numOfRows": PAGE})
        for i in range(TRIES):
            try: root = fetch(f"{BASE}{service}/get{service}?{q}"); break
            except Failed as e:
                if i == TRIES - 1: raise Failed(f"{service} {code} {ym} {e}") from None
                time.sleep(1.5 * (i + 1))
        got = [{c.tag: (c.text or "").strip() for c in it} for it in root.iterfind(".//item")]
        out += got
        total = int(root.findtext(".//totalCount") or 0)
        if not got or len(out) >= total: return out
        page += 1
    return out


def num(s):
    s = s.replace(",", "").strip()
    try: return float(s)
    except ValueError: return None


def area(r):
    """전용면적(㎡). 0 이하거나 터무니없이 크게 적힌 신고는 버린다(2026-12 받은 자료에 있었음)"""
    a = num(r.get("excluUseAr", ""))
    return a if a and 5 <= a <= 1000 else None


def text(v, n=40): return re.sub(r"\s+", " ", v or "").strip()[:n]


def median(v): return round(statistics.median(v)) if v else None


# 새 전세 가운데 보증금이 100만원 단위로 떨어지지 않는 계약(만원 단위 49,920 등)은 뺀다. 자료에는 임대 단지를 가리는 칸이 없는데,
# 2026-12-27에 시·군·구 32곳을 세어 보니 새 전세의 4%가 이런 계약이고, 몰린 단지는 이름으로 보아 대부분 임대 단지였다. 나머지는 5% 올린 금액과 맞는 것이 많았다(갱신이 신규로 신고된 것으로 보임).
# 그대로 두면 임대 단지가 많은 곳(목포, 서울 강서구 마곡)의 값이 새로 구하는 전세보다 훨씬 낮게 나온다
def tidy(sales, rents):
    """계약 목록 → (지역 셈, 단지·면적별 셈)"""
    pair = collections.defaultdict(lambda: {"s": [], "j": [], "a": 0})
    cnt = {b: collections.Counter() for b, _, _ in BANDS}
    band = lambda a: next(b for b, lo, hi in BANDS if lo < a <= hi)
    price, dep = {b: [] for b in cnt}, {b: [] for b in cnt}
    for r in sales:
        a, p = area(r), num(r.get("dealAmount", ""))
        if not a or not p: continue
        b = band(a)
        if r.get("cdealType"): cnt[b]["cancel"] += 1; continue
        if r.get("dealingGbn") == "직거래": cnt[b]["direct"] += 1; continue
        cnt[b]["s"] += 1; price[b].append(p)
        k = (r.get("aptSeq", ""), int(a)); x = pair[k]; x["s"].append(p)
        x.update(name=text(r.get("aptNm")), dong=text(r.get("umdNm")), year=text(r.get("buildYear"), 4), a=max(x["a"], a))
    for r in rents:
        a, d, m = area(r), num(r.get("deposit", "")), num(r.get("monthlyRent", ""))
        if not a or d is None: continue
        b = band(a)
        if m: cnt[b]["w"] += 1; continue
        if not d: continue
        if r.get("contractType") == "갱신": cnt[b]["renew"] += 1; continue   # 전세 갱신만 센다. 월세 갱신은 위에서 빠졌다
        if d % 100: cnt[b]["odd"] += 1; continue   # 아래 설명
        cnt[b]["j"] += 1; dep[b].append(d)
        k = (r.get("aptSeq", ""), int(a)); x = pair[k]; x["j"].append(d)
        x.update(name=text(r.get("aptNm")), dong=text(r.get("umdNm")), year=text(r.get("buildYear"), 4), a=max(x["a"], a))
    ratio, homes = {b: [] for b in cnt}, []
    for (seq, a), x in pair.items():
        if not seq or not x["name"]: continue
        s, j = median(x["s"]), median(x["j"])
        q = round(j / s * 100, 1) if s and j else None
        if q: ratio[band(x["a"])].append(q)
        homes.append([x["name"], x["dong"], x["year"], a, band(x["a"]), s, len(x["s"]), j, len(x["j"]), q])   # 순서는 js/apt-price.js·js/apt-load.js가 그대로 읽는다
    region = {b: {"s": cnt[b]["s"], "sm": median(price[b]), "j": cnt[b]["j"], "jm": median(dep[b]), "w": cnt[b]["w"], "renew": cnt[b]["renew"], "odd": cnt[b]["odd"],
                  "direct": cnt[b]["direct"], "cancel": cnt[b]["cancel"], "p": len(ratio[b]), "r": round(statistics.median(ratio[b]), 1) if ratio[b] else None} for b in cnt}
    every = [q for b in cnt for q in ratio[b]]
    region["all"] = {"p": len(every), "r": round(statistics.median(every), 1) if every else None}
    return region, sorted(homes, key=lambda h: (h[1], h[0], h[3]))


def months(today):
    y, m, out = today.year, today.month, []
    for _ in range(MONTHS + 1):
        out.append(f"{y}{m:02d}"); m -= 1
        if not m: y, m = y - 1, 12
    return out[::-1]


def load(path):
    try: d = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError): return {"fetched": "", "regions": {}}
    return d if isinstance(d, dict) and isinstance(d.get("regions"), dict) else {"fetched": "", "regions": {}}


def save(path, d):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n")
    os.replace(tmp, path)


def deals(rec): return sum(rec["g"][b]["s"] + rec["g"][b]["j"] for b, _, _ in BANDS)


def collect(codes, today, key):
    """지역마다 {at, from, g(지역 셈), h(단지 셈)}. 한 달이라도 빠진 지역은 이번에는 뺀다"""
    yms, got, bad, out, t0 = months(today), collections.defaultdict(list), {}, {}, time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as ex:
        jobs = {ex.submit(rows, s, c, ym, key): (s, c) for c in codes for ym in yms for s in (SALE, RENT)}
        for f in concurrent.futures.as_completed(jobs):
            try: got[jobs[f]] += f.result()
            except Failed as e: bad[jobs[f][1]] = str(e)
    for c in codes:
        if c in bad: continue
        g, h = tidy(got[(SALE, c)], got[(RENT, c)])
        out[c] = {"at": today.isoformat(), "from": f"{yms[0][:4]}-{yms[0][4:]}-01", "g": g, "h": h}
    print(f"실거래가: 지역 {len(out)}/{len(codes)}곳, 매매 {sum(len(v) for (s, _), v in got.items() if s == SALE):,}건, "
          f"전월세 {sum(len(v) for (s, _), v in got.items() if s == RENT):,}건, {time.monotonic() - t0:.0f}초" + (f", 못 받음 {list(bad.values())[:3]}" if bad else ""), flush=True)
    return out


def merge(old, parts, codes, today):
    """받은 지역만 바꾼다. 계약이 꽤 있던 지역이 갑자기 텅 비어 오면 응답이 잘못된 것으로 보고 지난 값을 둔다"""
    regions, stamp = {c: r for c, r in old["regions"].items() if c in codes}, old["fetched"]
    for p in parts:
        for c, rec in p["regions"].items():
            if c not in codes: continue
            if c in regions and deals(regions[c]) >= 30 and not deals(rec): print(f"{c}: 0건이 와서 지난 값을 둡니다"); continue
            if c not in regions or rec["at"] >= regions[c]["at"]: regions[c] = rec
        stamp = max(stamp, p["fetched"])
    return {"fetched": stamp, "regions": regions}, [c for c in codes if regions.get(c, {}).get("at") != today.isoformat()]


RAW = {"s": ("aptSeq", "aptNm", "umdNm", "buildYear", "excluUseAr", "dealAmount", "dealingGbn", "cdealType"),
       "r": ("aptSeq", "aptNm", "umdNm", "buildYear", "excluUseAr", "deposit", "monthlyRent", "contractType")}
def from_raw(path):
    """지어낸 계약 목록(칸 이름을 뺀 배열)을 받은 자료와 같은 모양으로 셈한다. 네트워크를 쓰지 않는다"""
    d = json.load(open(path, encoding="utf-8")); out = {"fetched": d["fetched"], "regions": {}}
    for c, x in d["regions"].items():
        g, h = tidy(*([{k: str(v) for k, v in zip(RAW[t], r)} for r in x[t]] for t in "sr"))
        out["regions"][c] = {"at": x.get("at", d["fetched"][:10]), "from": d["from"], "g": g, "h": h}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shard", default="0/1"); ap.add_argument("--have", default=""); ap.add_argument("--out", default="")
    ap.add_argument("--merge", nargs="*"); ap.add_argument("--into", default=""); ap.add_argument("--only", default=""); ap.add_argument("--raw", default="")
    a = ap.parse_args(); now = datetime.datetime.now(KST); today = now.date()
    codes = [c for c in json.load(open(os.path.join(HERE, "sgg.json"), encoding="utf-8")) if not a.only or any(c.startswith(x) for x in a.only.split(","))]
    if a.raw: save(a.out, from_raw(a.raw)); return 0
    if a.into:
        old = load(a.into); parts = [load(p) for p in a.merge or []]
        d, missing = merge(old, parts, codes, today); new = sum(len(p["regions"]) for p in parts)
        if new: save(a.into, d)
        print(f"합침: 지역 {len(d['regions'])}/{len(codes)}곳, 이번에 {new}곳, 오늘 자료가 아닌 곳 {len(missing)}곳")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f: f.write(f"changed={'true' if new else 'false'}\nmissing={len(missing)}\nfresh={len(codes) - len(missing)}\n")
        return 0
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())   # 인코딩 키를 넣었어도 디코딩 키로 맞춘다
    if not key: print("APPLYHOME_API_KEY가 없습니다", file=sys.stderr); return 2
    have = load(a.have)["regions"] if a.have else {}
    i, n = map(int, a.shard.split("/")); left = [c for c in codes if have.get(c, {}).get("at") != today.isoformat()]
    out = {"fetched": now.strftime("%Y-%m-%dT%H:%M+09:00"), "regions": collect(left[i::n], today, key)}
    if a.out: save(a.out, out)
    return 0


if __name__ == "__main__": sys.exit(main())
