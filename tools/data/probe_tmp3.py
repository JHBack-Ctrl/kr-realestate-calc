#!/usr/bin/env python3
"""임시 시험(머지 전에 지운다): LH 공고 상세 일정 전부와, 안내 글에 쓸 실거래가 통계(직거래·해제·갱신)를 한 번 셈해 기록에 남긴다. 키와 주소는 찍지 않는다."""
import collections, concurrent.futures, datetime, json, os, statistics as st, sys, time, urllib.error, urllib.parse, urllib.request
sys.path.insert(0, "tools/data")
import fetch_aptprice as F

KEY = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())
LH = "https://apis.data.go.kr/B552555/"


def lh(path, q, tries=6):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(LH + path + "?" + urllib.parse.urlencode({"ServiceKey": KEY, **q}), headers={"User-Agent": "Mozilla/5.0"}), timeout=25) as r:
                box = {}
                for p in json.loads(r.read()): box.update(p)
                return box
        except Exception as e: err = type(e).__name__ + str(getattr(e, "code", "") or "")
        time.sleep(1 + i)
    return {"_err": err}


def lh_all():
    today = datetime.date.today(); t0 = time.monotonic()
    for upp in ("01",):
        rows = []
        for page in range(1, 2):
            b = lh("lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"PG_SZ": 100, "PAGE": page, "UPP_AIS_TP_CD": upp, "PAN_ST_DT": (today - datetime.timedelta(75)).strftime("%Y%m%d"), "PAN_ED_DT": today.strftime("%Y%m%d")})
            got = b.get("dsList") or []; rows += got
            print("LHLIST", upp, page, b.get("_err"), len(got), got[0].get("ALL_CNT") if got else None, len({x["PAN_ID"] for x in rows}), flush=True)
            if len(got) < 100: break
        def one(x):
            return x, lh("lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1", {k: x.get(k) for k in ("SPL_INF_TP_CD", "CCR_CNNT_SYS_DS_CD", "PAN_ID", "UPP_AIS_TP_CD", "AIS_TP_CD")})
        with concurrent.futures.ThreadPoolExecutor(6) as ex:
            for x, b in ex.map(one, rows[:60]):
                print("LHD", json.dumps([upp, x["PAN_ID"], x["AIS_TP_CD_NM"], x["SPL_INF_TP_CD"], x["PAN_NM"], x["PAN_NT_ST_DT"], x["CLSG_DT"], x["PAN_SS"], b.get("_err"), sorted(k for k in b if not k.endswith("Nm") and k != "resHeader"), b.get("dsSplScdl"), {k: b.get(k) for k in ("dsSplScdl01", "dsSplScdl02")}], ensure_ascii=False), flush=True)
        print("LHTIME", upp, f"{time.monotonic() - t0:.0f}초", flush=True)


def stats():
    sgg = json.load(open("tools/data/sgg.json", encoding="utf-8")); yms = F.months(datetime.date.today()); t0 = time.monotonic()
    zone = lambda c: sgg[c][0] if sgg[c][0] in ("서울", "경기", "인천") else "그 외 지역"
    C = collections.defaultdict(collections.Counter); gapd, gapr, bym = collections.defaultdict(list), collections.defaultdict(list), collections.Counter()
    renew_rate = collections.defaultdict(list); bad = 0
    def job(a): return a, F.rows(a[0], a[1], a[2], KEY)
    with concurrent.futures.ThreadPoolExecutor(F.WORKERS) as ex:
        for f in concurrent.futures.as_completed([ex.submit(job, (s, c, ym)) for c in sgg for ym in yms for s in (F.SALE, F.RENT)]):
            try: (s, c, ym), rows = f.result()
            except F.Failed: bad += 1; continue
            z = zone(c); pr = collections.defaultdict(lambda: {"b": [], "d": [], "n": [], "r": []})
            for r in rows:
                a = F.num(r.get("excluUseAr", "")); k = (r.get("aptSeq"), int(a or 0))
                if s == F.SALE:
                    p = F.num(r.get("dealAmount", "")); C[z]["sale"] += 1; bym[("sale", ym)] += 1
                    if r.get("cdealType"): C[z]["cancel"] += 1; continue
                    if r.get("dealingGbn") == "직거래": C[z]["direct"] += 1; pr[k]["d"].append(p)
                    else: pr[k]["b"].append(p)
                    if r.get("rgstDate"): C[z]["rgst"] += 1
                else:
                    d, m = F.num(r.get("deposit", "")), F.num(r.get("monthlyRent", "")); C[z]["rent"] += 1; bym[("rent", ym)] += 1
                    C[z]["wol" if m else "jeonse"] += 1; t = r.get("contractType") or "표시 없음"; C[z][("w:" if m else "j:") + t] += 1
                    if t == "갱신" and r.get("useRRRight"): C[z]["used"] += 1
                    if not m and d: pr[k]["r" if t == "갱신" else "n"].append(d)
                    if t == "갱신" and not m and d:
                        q = F.num(r.get("preDeposit", "")); 
                        if q and not F.num(r.get("preMonthlyRent", "") or "0"): renew_rate[z].append(d / q * 100 - 100)
            for v in pr.values():
                if v["b"] and v["d"]: gapd[z].append(st.median(v["d"]) / st.median(v["b"]) * 100 - 100)
                if v["n"] and v["r"]: gapr[z].append(st.median(v["r"]) / st.median(v["n"]) * 100 - 100)
    q = lambda v: [len(v)] + ([round(x, 1) for x in st.quantiles(v, n=4)] if len(v) > 3 else [])
    print("ST 못 받음", bad, f"{time.monotonic() - t0:.0f}초")
    for z in C: print("ST", z, json.dumps(C[z], ensure_ascii=False), "직거래차이", q(gapd[z]), "갱신차이", q(gapr[z]), "갱신인상률", q(renew_rate[z]), "5%이하", sum(1 for x in renew_rate[z] if x <= 5.001))
    print("ST 달", json.dumps({f"{k[0]}{k[1]}": v for k, v in sorted(bym.items())}))
    al = lambda d: [x for v in d.values() for x in v]
    print("ST 전국 직거래차이", q(al(gapd)), "직거래 10%이상 낮음", sum(1 for x in al(gapd) if x <= -10), "갱신차이", q(al(gapr)), "갱신인상률", q(al(renew_rate)), "내림", sum(1 for x in al(renew_rate) if x < 0), "그대로", sum(1 for x in al(renew_rate) if x == 0))


if __name__ == "__main__":
    if "stats" in sys.argv[1:]: stats()
    else: lh_all()
