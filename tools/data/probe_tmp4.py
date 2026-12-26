#!/usr/bin/env python3
"""임시 시험(머지 전에 지운다): 실거래가를 조각으로 나눠 받아 지역 셈과 안내 글 통계를 기록에 남긴다. 키와 주소는 찍지 않는다."""
import collections, concurrent.futures, datetime, json, os, statistics as st, sys, time, urllib.parse
sys.path.insert(0, "tools/data")
import fetch_aptprice as F

KEY = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())
I, N = int(sys.argv[1]), int(sys.argv[2])
SHOW = {"11350", "41135", "11500", "28185", "26350"}
sgg = json.load(open("tools/data/sgg.json", encoding="utf-8")); codes = sorted(sgg)[I::N]
now = datetime.datetime.now(F.KST); yms = F.months(now.date()); t0 = time.monotonic()
zone = lambda c: sgg[c][0] if sgg[c][0] in ("서울", "경기", "인천") else "그 외 지역"
got, bad = collections.defaultdict(dict), []
with concurrent.futures.ThreadPoolExecutor(F.WORKERS) as ex:
    jobs = {ex.submit(F.rows, s, c, ym, KEY): (s, c, ym) for c in codes for ym in yms for s in (F.SALE, F.RENT)}
    for f in concurrent.futures.as_completed(jobs):
        s, c, ym = jobs[f]
        try: got[(s, c)][ym] = f.result()
        except F.Failed as e: bad.append([c, s[-4:], ym, str(e)[-40:]])
print("META", json.dumps({"i": I, "at": now.strftime("%Y-%m-%d %H:%M"), "yms": yms, "sec": round(time.monotonic() - t0), "bad": bad}, ensure_ascii=False), flush=True)
C, H = collections.defaultdict(collections.Counter), collections.defaultdict(collections.Counter)
for c in codes:
    if len(got[(F.SALE, c)]) < len(yms) or len(got[(F.RENT, c)]) < len(yms): continue
    z = zone(c); sales = [r for ym in yms for r in got[(F.SALE, c)][ym]]; rents = [r for ym in yms for r in got[(F.RENT, c)][ym]]
    for ym in yms: C["month"]["sale" + ym] += len(got[(F.SALE, c)][ym]); C["month"]["rent" + ym] += len(got[(F.RENT, c)][ym])
    odd = [(r.get("excluUseAr"), r.get("aptNm")) for r in sales + rents if not F.area(r)]
    if odd: print("ODD", c, len(odd), json.dumps(odd[:3], ensure_ascii=False))
    reg, homes = F.tidy(sales, rents)
    print("REG", c, json.dumps(reg, separators=(",", ":")), len(homes), len({h[0] + h[1] for h in homes}))
    if c in SHOW:
        for k in range(0, len(homes), 60): print("HOME", c, json.dumps(homes[k:k + 60], ensure_ascii=False, separators=(",", ":")))
    pr = collections.defaultdict(lambda: {"b": [], "d": [], "n": [], "r": []})
    for r in sales:
        a, p = F.area(r), F.num(r.get("dealAmount", "")); C[z]["sale"] += 1
        if not a or not p: continue
        if r.get("cdealType"): C[z]["cancel"] += 1; continue
        if r.get("dealingGbn") == "직거래": C[z]["direct"] += 1; pr[(r.get("aptSeq"), int(a))]["d"].append(p)
        else: pr[(r.get("aptSeq"), int(a))]["b"].append(p)
    for r in rents:
        a, d, m = F.area(r), F.num(r.get("deposit", "")), F.num(r.get("monthlyRent", "")); C[z]["rent"] += 1
        if not a or d is None: continue
        t = r.get("contractType") or "표시 없음"; C[z][("w:" if m else "j:") + t] += 1
        if m or not d: continue
        pr[(r.get("aptSeq"), int(a))]["r" if t == "갱신" else "n" if t == "신규" else "n"].append(d)
        if t == "갱신":
            if r.get("useRRRight"): C[z]["used"] += 1
            q = F.num(r.get("preDeposit", ""))
            if q and not F.num(r.get("preMonthlyRent", "") or "0"): H["up:" + z][round(d / q * 100 - 100, 1)] += 1
    for v in pr.values():
        if v["b"] and v["d"]: H["direct:" + z][round(st.median(v["d"]) / st.median(v["b"]) * 100 - 100, 1)] += 1
        if v["n"] and v["r"]: H["renew:" + z][round(st.median(v["r"]) / st.median(v["n"]) * 100 - 100, 1)] += 1
print("CNT", json.dumps(C, ensure_ascii=False))
for k, v in H.items(): print("HIST", json.dumps([k, sorted(v.items())], ensure_ascii=False, separators=(",", ":")))
