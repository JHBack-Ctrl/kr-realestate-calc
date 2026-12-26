#!/usr/bin/env python3
"""임시 시험(머지 전에 지운다): 시군구 코드를 받아 sgg.json을 만들고, 전국 실거래가 집계를 한 번 돌려 결과를 기록에 남긴다. 키와 주소는 찍지 않는다."""
import io, json, os, re, subprocess, sys, urllib.parse, urllib.request, zipfile

SIDO = {"서울": "서울", "부산": "부산", "대구": "대구", "인천": "인천", "대전": "대전", "울산": "울산", "세종": "세종", "경기": "경기", "강원": "강원", "제주": "제주", "충청북": "충북", "충청남": "충남",
        "전북": "전북", "전라북": "전북", "경상북": "경북", "경상남": "경남"}
req = urllib.request.Request("https://www.code.go.kr/etc/codeFullDown.do", headers={"User-Agent": "Mozilla/5.0"},
                             data=urllib.parse.urlencode({"codeseId": "법정동코드", "codeseId_": "", "disuseAt": "0"}).encode())
z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=60).read()))
rows = [l.split("\t") for l in z.read(z.namelist()[0]).decode("cp949").splitlines()]
live = {r[0][:5]: r[1].strip() for r in rows[1:] if len(r) >= 3 and r[2].strip() == "존재" and r[0].endswith("00000") and r[0][2:5] != "000"}
live = {c: n for c, n in live.items() if not any(m.startswith(n + " ") for m in live.values())}   # 구가 있는 시는 구만
sgg = {}
for c, n in sorted(live.items()):
    s, _, rest = n.partition(" ")
    sgg[c] = [next((v for k, v in SIDO.items() if s.startswith(k)), s), rest or s]
json.dump(sgg, open("tools/data/sgg.json", "w", encoding="utf-8"), ensure_ascii=False)
print("PROBE 시군구", len(sgg), sorted({n.split(" ")[0] for n in live.values()}), flush=True)
items = [f"{c}={s}/{n}" for c, (s, n) in sgg.items()]
for i in range(0, len(items), 40): print("SGG", "|".join(items[i:i + 40]), flush=True)
subprocess.run([sys.executable, "-B", "tools/data/fetch_aptprice.py", "--out", "/tmp/apt.json"], check=False)
if os.path.exists("/tmp/apt.json"):
    d = json.load(open("/tmp/apt.json", encoding="utf-8"))
    print("META", json.dumps({k: d[k] for k in ("fetched", "from")}))
    for c, r in d["regions"].items(): print("REG", c, json.dumps(r, separators=(",", ":")))
    print("HOMES 수", sum(len(h) for h in d["homes"].values()), "바이트", os.path.getsize("/tmp/apt.json"))
    for c in ("11350", "41135", "11500", "28185", "26350"):
        h = d["homes"].get(c) or []
        for i in range(0, len(h), 60): print("HOME", c, json.dumps(h[i:i + 60], ensure_ascii=False, separators=(",", ":")))
