"""임시: 새 전세에 섞인 공공임대·장기전세를 가려낼 규칙을 정하려고 한 번 세어 본다. 다음 커밋에서 지운다"""
import collections, datetime, json, os, re, statistics, sys, urllib.parse
import fetch_aptprice as f
key = urllib.parse.unquote(os.environ["APPLYHOME_API_KEY"].strip()); today = datetime.datetime.now(f.KST).date()
codes = [c for c in json.load(open("tools/data/sgg.json", encoding="utf-8"))]; i = int(sys.argv[1]); codes = codes[i::8]
P = collections.Counter(); top = collections.defaultdict(list); names = re.compile("임대|장기전세|행복주택")
real = f.tidy
def spy(sales, rents):
    sold = {r.get("aptSeq") for r in sales}; by = {b: ([], []) for b, _, _ in f.BANDS}
    for r in rents:
        a, d, m = f.area(r), f.num(r.get("deposit", "")), f.num(r.get("monthlyRent", ""))
        if not a or not d: continue
        t = r.get("contractType") or "빈칸"; odd = d % 100 != 0; nm = bool(names.search(r.get("aptNm", "")))
        kind = "월세" if m else "전세"
        P[f"{kind} {t} 모두"] += 1; P[f"{kind} {t} 끝수"] += odd; P[f"{kind} {t} 이름"] += nm; P[f"{kind} {t} 둘다"] += odd and nm
        if kind == "전세" and t != "갱신":
            P["새전세 끝수 매매있는단지"] += odd and r.get("aptSeq") in sold; P["새전세 매매있는단지"] += r.get("aptSeq") in sold
            P["새전세 십만단위"] += d % 10 != 0
            b = next(b for b, lo, hi in f.BANDS if lo < a <= hi); by[b][0].append(d)
            if not (odd or nm): by[b][1].append(d)
            top[(r.get("sggCd") or r.get("umdNm", ""), r.get("aptNm", ""), int(a))].append(d)
    for b, (x, y) in by.items():
        if len(x) >= 5 and len(y) >= 5:
            p, q = statistics.median(x), statistics.median(y); shift.append((round((q / p - 1) * 100, 1), rents[0].get("sggCd"), b, len(x), len(y), p, q))
    return real(sales, rents)
shift = []; f.tidy = spy; f.collect(codes, today, key)
print("PROBE", dict(P)); shift.sort(key=lambda s: -abs(s[0]))
print("PROBE 가운데값 달라짐 %", [s for s in shift][:25]); print("PROBE 달라짐 분포", collections.Counter(min(20, int(abs(s[0]))) for s in shift))
odd = sorted(((sum(d % 100 != 0 for d in v), len(v), k, collections.Counter(v).most_common(2)) for k, v in top.items()), reverse=True, key=lambda x: x[0])
for o in odd[:35]: print("PROBE 끝수", o)
some = [(k, sorted(v)) for k, v in top.items() if 0 < sum(d % 100 != 0 for d in v) < len(v) / 3 and len(v) >= 6]
for s in some[:25]: print("PROBE 섞임", s)
