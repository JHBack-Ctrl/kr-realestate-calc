#!/usr/bin/env python3
"""아파트·빌라·오피스텔 실거래가 받기 (2026-12-27, 빌라와 오피스텔은 2026-12-29).

국토교통부의 두 서비스에서 최근 계약을 받아 시·군·구별, 단지별로 셈한 값만 남긴다. 매매와 전세는 거래 한 건 한 건을 저장하지 않고,
새 월세 계약만 건물마다 면적·보증금·월세·계약한 달·층을 남긴다("w", 2026-12-30). 월세는 보증금이 제각각이라 고른 보증금에 맞춰 화면에서 다시 셈해야 한다(pages_rent.py, js/rent-price.js).
계약한 주마다의 매매 건수("c")와 새로 신고된 매매 건수("q")도 남긴다(2026-12-31, 주간 아파트 매매 apt-weekly.html. pages_weekly.py).
빌드(pages_aptprice.py)가 이 값으로 apt-price.html과 apt/<시군구 코드>.json을 만들고, 계산기의 「실거래가 불러오기」(js/apt-load.js)가 그 json을 읽는다.
  1. 「국토교통부_아파트 매매 실거래가 상세 자료」(공공데이터포털 15126468)
  2. 「국토교통부_아파트 전월세 실거래가 자료」(15126474)
  빌라: 「국토교통부_연립다세대 매매 실거래가 자료」와 「…연립다세대 전월세 실거래가 자료」, 오피스텔: 「…오피스텔 매매 신고 조회 서비스」와 「…오피스텔 전월세 신고 조회 서비스」
  빌라와 오피스텔(--kind villa|offi)은 자료 파일이 따로이고 셈은 아파트와 같다. 다른 점은 KINDS와 tidy 위의 설명에 있다.

- 인증키는 환경변수 APPLYHOME_API_KEY(청약 자료와 같은 포털 키). 키가 주소에 실리므로 주소와 예외 원문은 찍지 않는다.
- 셈하는 법(화면에도 그대로 적는다)
  · 매매: 해제된 거래와 직거래를 뺀 가운데값. 직거래는 가족 사이 거래처럼 시세와 다른 값이 섞인다
  · 전세: 월세가 0원인 계약 가운데 「갱신」을 뺀 가운데값. 갱신은 5% 상한에 묶여 새 계약보다 낮다
  · 전세가율: 같은 단지, 같은 면적(전용 ㎡ 정수)에서 매매와 전세가 둘 다 있는 것만 짝지어 비율을 내고, 그 가운데값을 지역 값으로 쓴다.
    지역 전체의 매매 가운데값과 전세 가운데값을 그냥 나누면 팔린 집과 세놓은 집이 달라 값이 틀어진다
- 신고 기한이 계약 뒤 30일이라 최근 한 달은 덜 찬 자료다.

돌리는 법(.github/workflows/aptprice.yml이 날마다 한 번):
  받기    fetch_aptprice.py --shard 0/4 --have aptprice.json --out shard-0.json   오늘 받은 지역은 건너뛰고 나머지를 나눠 받는다
  지난 달  fetch_aptprice.py --history 600 --shard 0/4 --have aptprice.json --out hist-0.json   추이 그래프에 쓸 지난 달을 조금씩 채운다
  합치기  fetch_aptprice.py --into aptprice.json --merge shard-*.json              받은 지역만 바꾸고 못 받은 지역은 지난 값을 둔다
  가짜    fetch_aptprice.py --raw sample/aptprice_raw_sample.json --out 자료.json  지어낸 계약을 같은 식으로 셈한다(검증과 시안용)
깃허브 실행 서버 가운데 일부(AWS)는 apis.data.go.kr에 닿지 못해, 못 받은 지역이 남으면 워크플로가 다른 서버로 다시 돌린다.
"""
import argparse, collections, concurrent.futures, datetime, http.client, json, os, re, statistics, sys, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

BASE = "https://apis.data.go.kr/1613000/"
# 종류마다 매매·전월세 서비스, 건물 이름 칸, 면적 구간, 끝수 보증금을 빼는지, 동별 셈을 남기는지. 빌라와 오피스텔은 60㎡를 넘는 집이 적어 40·60㎡로 나눈다
# 연립다세대 매매만 끝에 2가 붙는다(공공데이터포털 15126467에 적힌 요청주소). 2가 없는 옛 주소는 신청이 돼 있어도 403이다(2026-12-30 확인)
KINDS = {
    "apt": {"sale": "RTMSDataSvcAptTradeDev", "rent": "RTMSDataSvcAptRent", "name": "aptNm", "bands": (("s", 0, 60), ("m", 60, 85), ("l", 85, 9999)), "odd": True, "dong": False},
    "villa": {"sale": "RTMSDataSvcRHTrade2", "rent": "RTMSDataSvcRHRent", "name": "mhouseNm", "bands": (("s", 0, 40), ("m", 40, 60), ("l", 60, 9999)), "odd": False, "dong": True},
    "offi": {"sale": "RTMSDataSvcOffiTrade", "rent": "RTMSDataSvcOffiRent", "name": "offiNm", "bands": (("s", 0, 40), ("m", 40, 60), ("l", 60, 9999)), "odd": True, "dong": True},
}
HERE = os.path.dirname(os.path.abspath(__file__))
KST = datetime.timezone(datetime.timedelta(hours=9))
MONTHS = 3          # 이번 달 말고 앞의 몇 달
PAGE, MAX_PAGES, WORKERS, TRIES = 1000, 30, 8, 5
HIST, KEEP = 24, 60   # 추이 그래프: 지난 달을 이번 달까지 24달이 될 때까지 거꾸로 채우고, 그 뒤로는 날마다 받는 달이 쌓여 60달까지 둔다


STOP = [float("inf")]   # 이 시각(monotonic)이 지나면 더 묻지 않는다(--seconds). 서버가 느린 날 작업이 시간 제한에 걸려 받은 것까지 잃지 않게(2026-12-30)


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
            if time.monotonic() > STOP[0]: raise Failed("시간이 다 됨")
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
# 빌라는 끝수 보증금을 빼지 않는다. 2026-12-29에 시·군·구 6곳을 세어 보니 새 전세 1,388건의 13%가 이런 계약인데 여러 건물에 한두 건씩 흩어져 있고 값도 다른 계약과 비슷했다
# (보증보험 한도에 맞춘 금액으로 보임). 오피스텔은 임대 건물 몇 곳에 몰려 있고 매매와 견준 비율도 낮아 아파트처럼 뺀다.
# 빌라와 오피스텔 자료에는 단지 번호가 없어 동·번지·이름을 묶어 한 건물로 본다. 계약이 적어 동별 셈("d")도 남긴다
def house_name(s):
    """이름 없는 빌라는 「(12-316)」처럼 번지만 온다. 「12-316번지」로 적고, 통째로 괄호에 싸인 이름은 괄호를 벗긴다"""
    if not re.fullmatch(r"\([^()]+\)", s): return s
    s = s[1:-1].strip(); return s + "번지" if re.fullmatch(r"산?\d+(-\d+)?", s) else s


def tidy(sales, rents, kind="apt"):
    """계약 목록 → (지역 셈, 단지·면적별 셈)"""
    K = KINDS[kind]; codes = [b for b, _, _ in K["bands"]]
    pair = collections.defaultdict(lambda: {"s": [], "j": [], "a": 0})
    cnt = {b: collections.Counter() for b in codes}
    band = lambda a: next(b for b, lo, hi in K["bands"] if lo < a <= hi)
    price, dep = {b: [] for b in codes}, {b: [] for b in codes}
    dong = collections.defaultdict(lambda: {"s": [], "j": [], "q": []})
    seq = (lambda r: r.get("aptSeq", "")) if kind == "apt" else (lambda r: (text(r.get("umdNm")), text(r.get("jibun")), text(r.get(K["name"]))) if r.get("umdNm") else "")
    def put(r, a, t, v):
        b = band(a); x = pair[(seq(r), int(a))]; x[t].append(v); dong[(text(r.get("umdNm")), b)][t].append(v)
        x.update(name=(house_name if kind == "villa" else str)(text(r.get(K["name"]))), dong=text(r.get("umdNm")), year=text(r.get("buildYear"), 4), a=max(x["a"], a), lot=text(r.get("jibun"), 12) or x.get("lot", ""))
    for r in sales:
        a, p = area(r), num(r.get("dealAmount", ""))
        if not a or not p: continue
        b = band(a)
        if r.get("cdealType"): cnt[b]["cancel"] += 1; continue
        if r.get("dealingGbn") == "직거래": cnt[b]["direct"] += 1; continue
        cnt[b]["s"] += 1; price[b].append(p); put(r, a, "s", p)
    for r in rents:
        a, d, m = area(r), num(r.get("deposit", "")), num(r.get("monthlyRent", ""))
        if not a or d is None: continue
        b = band(a)
        if m: cnt[b]["w"] += 1; continue
        if not d: continue
        if r.get("contractType") == "갱신": cnt[b]["renew"] += 1; continue   # 전세 갱신만 센다. 월세 갱신은 위에서 빠졌다
        if K["odd"] and d % 100: cnt[b]["odd"] += 1; continue   # 위 설명
        cnt[b]["j"] += 1; dep[b].append(d); put(r, a, "j", d)
    ratio, homes = {b: [] for b in codes}, []
    for (k, a), x in pair.items():
        if not k or not x["name"]: continue
        s, j = median(x["s"]), median(x["j"])
        q = round(j / s * 100, 1) if s and j else None
        if q: ratio[band(x["a"])].append(q); dong[(x["dong"], band(x["a"]))]["q"].append(q)
        homes.append([x["name"], x["dong"], x["year"], a, band(x["a"]), s, len(x["s"]), j, len(x["j"]), q, x["lot"]])   # 순서는 js/apt-price.js·js/apt-load.js가 그대로 읽는다
    region = {b: {"s": cnt[b]["s"], "sm": median(price[b]), "j": cnt[b]["j"], "jm": median(dep[b]), "w": cnt[b]["w"], "renew": cnt[b]["renew"], "odd": cnt[b]["odd"],
                  "direct": cnt[b]["direct"], "cancel": cnt[b]["cancel"], "p": len(ratio[b]), "r": round(statistics.median(ratio[b]), 1) if ratio[b] else None} for b in codes}
    if K["dong"]:   # 동마다 [동, 매매 수, 매매, 새 전세 수, 새 전세, 짝 수, 전세가율]. 계약이 많은 동부터
        for b in codes:
            ds = [[n, len(v["s"]), median(v["s"]), len(v["j"]), median(v["j"]), len(v["q"]), round(statistics.median(v["q"]), 1) if v["q"] else None] for (n, c), v in dong.items() if c == b and n]
            region[b]["d"] = sorted(ds, key=lambda d: (-d[1] - d[3], d[0]))
    every = [q for b in codes for q in ratio[b]]
    region["all"] = {"p": len(every), "r": round(statistics.median(every), 1) if every else None}
    return region, sorted(homes, key=lambda h: (h[1], h[0], h[3], h[10:]))


def rent_deals(rents, kind="apt"):
    """새 월세 계약을 건물마다 모은다. 갱신과 끝수 보증금은 뺀다(매매·전세 셈과 같은 까닭). 끝수는 빌라도 뺀다:
    2026-12-30에 시·군·구 14곳을 세어 보니 빌라의 끝수 월세는 청년주택과 협동조합주택에 몰려 있었다. 전세와 달리 보증보험 한도에 맞출 일도 없다"""
    K, b, x, one = KINDS[kind], {}, {"renew": 0, "odd": 0}, {}
    for r in rents:
        a, d, m = area(r), num(r.get("deposit", "")), num(r.get("monthlyRent", ""))
        if not a or d is None or d < 0 or not m or m < 0: continue
        if r.get("contractType") == "갱신": x["renew"] += 1; continue
        if d % 100: x["odd"] += 1; continue
        name = text(r.get(K["name"])); name = house_name(name) if kind == "villa" else name
        key = (text(r.get("umdNm")), name, text(r.get("jibun"), 12), text(r.get("buildYear"), 4))
        if not key[0] or not key[1]: continue
        if kind == "apt" and r.get("aptSeq"): key = one.setdefault(r["aptSeq"], key)   # 아파트는 매매·전세처럼 단지 번호로 묶는다. 한 단지가 번지 둘로 신고된 것을 두 건물로 나누지 않게
        ym = (r.get("dealYear") or "")[-2:] + (r.get("dealMonth") or "").zfill(2)
        band = next(c for c, lo, hi in K["bands"] if lo < a <= hi)
        b.setdefault(key, []).append([int(a), band, int(d), round(m), ym if re.fullmatch(r"\d{4}", ym) else "", text(r.get("floor"), 3)])
    # 줄은 [이름, 동, 준공, 번지, [[면적, 구간, 보증금, 월세, 연월, 층], …]]이고 계약은 새것부터. js/rent-price.js와 pages_rent.py가 그대로 읽는다
    return {"x": x, "b": [[k[1], k[0], k[3], k[2], sorted(v, key=lambda c: (-int(c[4] or 0), c[0], c[2], c[3], c[5]))] for k, v in sorted(b.items())]}


FILED_DAYS = 70   # 날마다 새로 신고된 건수를 두는 기간

def sold(r): return bool(area(r) and num(r.get("dealAmount", ""))) and r.get("dealingGbn") != "직거래"   # 지역 값의 매매와 같은 기준. 해제된 계약은 쓰는 쪽에서 가린다


def week_counts(sales, since):
    """계약한 주(월요일 날짜)마다 매매 건수. 해제와 직거래는 뺀다. 받은 첫 달의 1일(since)보다 먼저 시작한 주는 반쪽이라 뺀다. 계약이 없는 주는 적지 않는다"""
    out = collections.Counter()
    for r in sales:
        if not sold(r) or r.get("cdealType"): continue
        try: d = datetime.date(*(int(r.get(k, "")) for k in ("dealYear", "dealMonth", "dealDay")))
        except ValueError: continue
        d -= datetime.timedelta(days=d.weekday())
        if d.isoformat() >= since: out[d.isoformat()] += 1
    return dict(sorted(out.items()))


def filed(old, new, at):
    """새로 신고된 매매. 자료에 신고한 날이 없어, 계약한 달마다 그때까지 신고된 건수(m)를 적어 두고 지난번보다 늘어난 만큼을 받은 날의 건수(d)로 센다.
    나중에 해제된 계약도 신고된 것은 맞아 m에는 넣는다(빼면 해제가 새 신고를 깎아 먹는다). 처음 적은 날(since)에는 견줄 것이 없어 다음 날부터 쌓인다.
    자료가 덜 와서 건수가 줄면 큰 값을 그대로 둔다. 줄인 값을 적으면 다음 날 그만큼이 새 신고로 잡힌다"""
    m = new["m"]
    if not old: return {"since": at, "m": m, "d": {}}
    o, last = old["m"], max(old["m"]); up = sum(max(0, n - o.get(ym, 0)) for ym, n in m.items() if ym in o or ym > last)
    d = dict(old["d"])
    if up: d[at] = d.get(at, 0) + up
    cut = (datetime.date.fromisoformat(at) - datetime.timedelta(days=FILED_DAYS)).isoformat()
    return {"since": old["since"], "m": {ym: max(n, o.get(ym, 0)) for ym, n in m.items()}, "d": {k: v for k, v in sorted(d.items()) if k > cut}}


def fresh(rec, today): return bool(rec) and rec.get("at") == today.isoformat() and all(k in rec for k in "wtq")   # 월세나 달별 값, 신고 건수를 담기 전에 받은 자료는 오늘 것이라도 다시 받는다


def month_of(sales, rents, kind):
    """한 달치 계약의 면적 구간별 [매매 가운데값, 건수, 새 전세 가운데값, 건수]. 지역 값과 같은 셈이다"""
    g = tidy(sales, rents, kind)[0]
    return {b: [g[b]["sm"], g[b]["s"], g[b]["jm"], g[b]["j"]] for b in "sml"}


def months(today, n=MONTHS + 1):
    y, m, out = today.year, today.month, []
    for _ in range(n):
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


def deals(rec): return sum(rec["g"][b]["s"] + rec["g"][b]["j"] for b in "sml")


def collect(codes, today, key, kind="apt"):
    """지역마다 {at, from, g(지역 셈), h(단지 셈)}. 한 달이라도 빠진 지역은 이번에는 뺀다"""
    SALE, RENT = KINDS[kind]["sale"], KINDS[kind]["rent"]
    yms, got, by, bad, out, t0 = months(today), collections.defaultdict(list), {}, {}, {}, time.monotonic()
    with concurrent.futures.ThreadPoolExecutor(WORKERS) as ex:
        jobs = {ex.submit(rows, s, c, ym, key): (s, c, ym) for c in codes for ym in yms for s in (SALE, RENT)}
        for f in concurrent.futures.as_completed(jobs):
            s, c, ym = jobs[f]
            try: by[(s, c, ym)] = f.result()
            except Failed as e: bad[c] = str(e)
    for (s, c, ym), v in sorted(by.items()): got[(s, c)] += v
    for c in codes:
        if c in bad: continue
        g, h = tidy(got[(SALE, c)], got[(RENT, c)], kind)
        out[c] = {"at": today.isoformat(), "from": f"{yms[0][:4]}-{yms[0][4:]}-01", "g": g, "h": h, "w": rent_deals(got[(RENT, c)], kind),
                  "t": {ym: month_of(by[(SALE, c, ym)], by[(RENT, c, ym)], kind) for ym in yms},
                  "c": week_counts(got[(SALE, c)], f"{yms[0][:4]}-{yms[0][4:]}-01"), "q": {"m": {ym: sum(map(sold, by[(SALE, c, ym)])) for ym in yms}}}
    print(f"실거래가 {kind}: 지역 {len(out)}/{len(codes)}곳, 매매 {sum(len(v) for (s, _), v in got.items() if s == SALE):,}건, "
          f"전월세 {sum(len(v) for (s, _), v in got.items() if s == RENT):,}건, {time.monotonic() - t0:.0f}초" + (f", 못 받음 {list(bad.values())[:3]}" if bad else ""), flush=True)
    return out


def history(codes, have, today, key, kind, limit):
    """추이 그래프에 쓸 지난 달을 새 달부터 거꾸로 채운다. {지역: {달: 면적별 값}}. 한 번 받은 달은 다시 묻지 않는다(신고와 해제가 거의 끝난 달이라).
    포털의 하루 요청 한도(서비스마다 1만 건으로 알려짐)를 넘지 않게 한 번에 limit개(지역 × 달)까지만 받아 며칠에 나눠 채운다"""
    SALE, RENT = KINDS[kind]["sale"], KINDS[kind]["rent"]; out, fail, t0 = collections.defaultdict(dict), 0, time.monotonic()
    todo = [(c, ym) for ym in months(today, HIST)[:-(MONTHS + 1)][::-1] for c in codes if c in have and ym not in have[c].get("t", {})]
    with concurrent.futures.ThreadPoolExecutor(WORKERS // 2) as ex:
        jobs = {ex.submit(lambda c, ym: (rows(SALE, c, ym, key), rows(RENT, c, ym, key)), c, ym): (c, ym) for c, ym in todo[:limit]}
        for f in concurrent.futures.as_completed(jobs):
            c, ym = jobs[f]
            try: s, r = f.result()
            except Failed: fail += 1; continue
            if not s and not r and deals(have[c]) >= 30: fail += 1; continue   # 계약이 많은 곳이 통째로 비어 오면 잘못된 응답으로 보고 다음에 다시 묻는다
            out[c][ym] = month_of(s, r, kind)
    n = sum(len(v) for v in out.values()); print(f"지난 달 {kind}: {n}/{len(todo)}개 채움, 못 받음 {fail}, {time.monotonic() - t0:.0f}초", flush=True)
    return dict(out)


def merge(old, parts, codes, today):
    """받은 지역만 바꾼다. 계약이 꽤 있던 지역이 갑자기 텅 비어 오면 응답이 잘못된 것으로 보고 지난 값을 둔다"""
    regions, stamp = {c: r for c, r in old["regions"].items() if c in codes}, old["fetched"]
    for p in parts:
        for c, rec in p["regions"].items():
            if c not in codes: continue
            if c in regions and deals(regions[c]) >= 30 and not deals(rec):
                print(f"{c}: 매매와 전세가 0건으로 와서 지난 값을 둡니다")
                if rec.get("w", {}).get("b"): regions[c] = {**regions[c], "w": rec["w"]}   # 월세만 온 때는 월세만 바꾼다
                continue
            if c not in regions or rec["at"] >= regions[c]["at"]:
                was = regions.get(c, {}); regions[c] = {**rec, **({"t": {**was.get("t", {}), **rec["t"]}} if "t" in rec else {}), **({"q": filed(was.get("q"), rec["q"], rec["at"])} if "q" in rec else {})}
        stamp = max(stamp, p["fetched"])
    for p in parts:   # 지난 달은 없는 달만 넣는다. 날마다 받는 최근 달을 옛 값으로 덮지 않게
        for c, t in p.get("hist", {}).items():
            if c in regions and "t" in regions[c]: regions[c]["t"] = {**t, **regions[c]["t"]}
    for r in regions.values():
        if len(r.get("t", {})) > KEEP: r["t"] = {k: r["t"][k] for k in sorted(r["t"])[-KEEP:]}
    return {"fetched": stamp, "regions": regions}, [c for c in codes if not fresh(regions.get(c), today)]


RAW = {"s": ("aptSeq", "aptNm", "umdNm", "buildYear", "excluUseAr", "dealAmount", "dealingGbn", "cdealType"),
       "r": ("aptSeq", "aptNm", "umdNm", "buildYear", "excluUseAr", "deposit", "monthlyRent", "contractType", "jibun", "dealYear", "dealMonth", "floor")}   # 뒤의 네 칸은 월세 시안 자료(rent_raw_sample.json)에만 있다
def from_raw(path, kind="apt"):
    """지어낸 계약 목록(칸 이름을 뺀 배열)을 받은 자료와 같은 모양으로 셈한다. 네트워크를 쓰지 않는다. 빌라·오피스텔은 첫 칸이 번지다"""
    d = json.load(open(path, encoding="utf-8")); out = {"fetched": d["fetched"], "regions": {}}
    if kind != "apt": d["regions"] = d[kind]
    names = {"aptSeq": "jibun", "aptNm": KINDS[kind]["name"]} if kind != "apt" else {}
    for c, x in d["regions"].items():
        s, r = ([{names.get(k, k): str(v) for k, v in zip(RAW[t], y)} for y in x[t]] for t in "sr")
        g, h = tidy(s, r, kind)
        out["regions"][c] = {"at": x.get("at", d["fetched"][:10]), "from": d["from"], "g": g, "h": h, "w": rent_deals(r, kind), **({"t": x["t"]} if "t" in x else {})}
    return out


def denied(codes, today, key, kind):
    """활용신청이 안 됐거나 요청주소가 바뀐 서비스는 403이다. 지역마다 다시 묻지 않게 한 번 물어 보고, 막혀 있으면 그 종류는 조용히 건너뛴다"""
    for s in (KINDS[kind]["sale"], KINDS[kind]["rent"]):
        try: rows(s, codes[0], months(today)[0], key)
        except Failed as e:
            if "HTTP 403" in str(e): print(f"::notice::{s}가 403이라 {kind} 자료를 받지 않습니다. 활용신청과 요청주소(포털에서 바뀌었는지)를 확인하세요", flush=True); return True
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shard", default="0/1"); ap.add_argument("--have", default=""); ap.add_argument("--out", default="")
    ap.add_argument("--merge", nargs="*"); ap.add_argument("--into", default=""); ap.add_argument("--only", default=""); ap.add_argument("--raw", default=""); ap.add_argument("--seconds", type=float, default=0); ap.add_argument("--history", type=int, default=0); ap.add_argument("--kind", default="apt", choices=list(KINDS))
    a = ap.parse_args(); now = datetime.datetime.now(KST); today = now.date()
    codes = [c for c in json.load(open(os.path.join(HERE, "sgg.json"), encoding="utf-8")) if not a.only or any(c.startswith(x) for x in a.only.split(","))]
    if a.raw: save(a.out, from_raw(a.raw, a.kind)); return 0
    if a.into:
        old = load(a.into); parts = [load(p) for p in a.merge or []]
        d, missing = merge(old, parts, codes, today); new = sum(len(p["regions"]) + len(p.get("hist", {})) for p in parts)
        if new: save(a.into, d)
        if any(p.get("denied") for p in parts): missing = []   # 활용신청 전이라 받을 수 없는 종류. 다시 돌려도 같다
        print(f"합침 {a.kind}: 지역 {len(d['regions'])}/{len(codes)}곳, 이번에 {new}곳, 오늘 자료가 아닌 곳 {len(missing)}곳")
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"], "a") as f: f.write("".join(f"{a.kind}_{k}={v}\n" for k, v in (("changed", "true" if new else "false"), ("missing", len(missing)), ("fresh", sum(fresh(r, today) for r in d["regions"].values())))))
        return 0
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())   # 인코딩 키를 넣었어도 디코딩 키로 맞춘다
    if not key: print("APPLYHOME_API_KEY가 없습니다", file=sys.stderr); return 2
    if a.seconds: STOP[0] = time.monotonic() + a.seconds
    have = load(a.have)["regions"] if a.have else {}
    i, n = map(int, a.shard.split("/"))
    if a.history:
        save(a.out, {"fetched": "", "regions": {}, "hist": history(codes[i::n], have, today, key, a.kind, a.history)}); return 0
    left = [c for c in codes if not fresh(have.get(c), today)]
    no = a.kind != "apt" and bool(left[i::n]) and denied(left[i::n], today, key, a.kind)
    out = {"fetched": now.strftime("%Y-%m-%dT%H:%M+09:00"), "regions": {} if no else collect(left[i::n], today, key, a.kind), **({"denied": True} if no else {})}
    if a.out: save(a.out, out)
    return 0


if __name__ == "__main__": sys.exit(main())
