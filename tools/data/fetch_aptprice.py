#!/usr/bin/env python3
"""아파트 실거래가 받기 (2026-12-26).

국토교통부의 두 서비스에서 최근 계약을 받아 시·군·구별, 단지별로 셈한 값만 남긴다(거래 한 건 한 건은 저장하지 않는다).
  1. 「국토교통부_아파트 매매 실거래가 상세 자료」(공공데이터포털 15126468)
  2. 「국토교통부_아파트 전월세 실거래가 자료」(15126474)

- 인증키는 환경변수 APPLYHOME_API_KEY(청약 자료와 같은 포털 키). 키가 주소에 실리므로 주소와 예외 원문은 찍지 않는다.
- 셈하는 법(화면에도 그대로 적는다)
  · 매매: 해제된 거래와 직거래를 뺀 가운데값. 직거래는 가족 사이 거래처럼 시세와 다른 값이 섞인다
  · 전세: 월세가 0원인 계약 가운데 「갱신」을 뺀 가운데값. 갱신은 5% 상한에 묶여 새 계약보다 낮다
  · 전세가율: 같은 단지, 같은 면적(전용 ㎡ 정수)에서 매매와 전세가 둘 다 있는 것만 짝지어 비율을 내고, 그 가운데값을 지역 값으로 쓴다.
    지역 전체의 매매 가운데값과 전세 가운데값을 그냥 나누면 팔린 집과 세놓은 집이 달라 값이 틀어진다
- 신고 기한이 계약 뒤 30일이라 최근 한 달은 덜 찬 자료다.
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


def median(v): return round(statistics.median(v)) if v else None


def tidy(sales, rents):
    """계약 목록 → (지역 셈, 단지·면적별 셈)"""
    pair = collections.defaultdict(lambda: {"s": [], "j": [], "last": None})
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
        x.update(name=r.get("aptNm", ""), dong=r.get("umdNm", ""), year=r.get("buildYear", ""))
        day = "-".join((r.get("dealYear", ""), r.get("dealMonth", "").zfill(2), r.get("dealDay", "").zfill(2)))
        if not x["last"] or day > x["last"][0]: x["last"] = (day, p, r.get("floor", ""))
    for r in rents:
        a, d, m = area(r), num(r.get("deposit", "")), num(r.get("monthlyRent", ""))
        if not a or d is None: continue
        b = band(a)
        if r.get("contractType") == "갱신": cnt[b]["renew"] += 1; continue
        if m: cnt[b]["w"] += 1; continue
        if not d: continue
        cnt[b]["j"] += 1; dep[b].append(d)
        k = (r.get("aptSeq", ""), int(a)); x = pair[k]; x["j"].append(d)
        x.update(name=r.get("aptNm", ""), dong=r.get("umdNm", ""), year=r.get("buildYear", ""))
    ratio, homes = {b: [] for b in cnt}, []
    for (seq, a), x in pair.items():
        if not seq: continue
        s, j = median(x["s"]), median(x["j"])
        q = round(j / s * 100, 1) if s and j else None
        if q: ratio[band(a + .5)].append(q)
        homes.append([x["name"], x["dong"], x["year"], a, s, len(x["s"]), j, len(x["j"]), q, x["last"]])
    region = {b: {"s": cnt[b]["s"], "sm": median(price[b]), "j": cnt[b]["j"], "jm": median(dep[b]), "w": cnt[b]["w"], "renew": cnt[b]["renew"],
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


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--out", default="")
    a = ap.parse_args()
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())
    if not key: print("APPLYHOME_API_KEY가 없습니다", file=sys.stderr); return 2
    sgg = json.load(open(os.path.join(HERE, "sgg.json"), encoding="utf-8"))
    codes = [c for c in sgg if not a.only or any(c.startswith(x) for x in a.only.split(","))]
    now = datetime.datetime.now(KST); yms = months(now.date()); t0 = time.monotonic()
    got, bad = collections.defaultdict(list), []
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as ex:
        jobs = {ex.submit(rows, s, c, ym, key): (s, c) for c in codes for ym in yms for s in (SALE, RENT)}
        for f in concurrent.futures.as_completed(jobs):
            try: got[jobs[f]] += f.result()
            except Failed as e: bad.append((jobs[f][1], str(e)))
    out = {"fetched": now.strftime("%Y-%m-%dT%H:%M:%S+09:00"), "from": f"{yms[0][:4]}-{yms[0][4:]}-01", "regions": {}, "homes": {}}
    for c in codes:
        if any(b == c for b, _ in bad): continue   # 한 달이라도 빠진 지역은 이번에는 뺀다
        out["regions"][c], out["homes"][c] = tidy(got[(SALE, c)], got[(RENT, c)])
    print(f"APTPRICE 지역 {len(out['regions'])}/{len(codes)}, 매매 {sum(len(v) for (s, _), v in got.items() if s == SALE)}건, "
          f"전월세 {sum(len(v) for (s, _), v in got.items() if s == RENT)}건, {time.monotonic() - t0:.0f}초", bad[:5], flush=True)
    if a.out: json.dump(out, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    return 0


if __name__ == "__main__": sys.exit(main())
