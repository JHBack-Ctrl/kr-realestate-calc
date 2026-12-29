#!/usr/bin/env python3
"""공공임대·공공분양 공고 받기(2026-12-29). 공공데이터포털 「국토교통부_마이홈포털 공공주택 모집공고 조회 서비스」(15108420).

LH 공고 서비스에 없는 매입임대·전세임대·신혼희망타운 임대와 지방공사 공고, 단지별 보증금·월세, 공공분양 잔여세대를 tools/data/myhome.json에 둔다.
- 열쇠는 청약과 같은 APPLYHOME_API_KEY. 주소에 실리므로 주소와 예외 원문은 찍지 않는다(fetch_applyhome.get이 지킨다).
- 자료는 단지나 시·군·구마다 한 줄씩 온다. 공고 번호로 묶고, 정정 공고가 있으면 앞 공고를 뺀다(beforePblancId와 이름).
- 한 종류를 못 받으면 그 종류만 지난 자료를 둔다. 둘 다 못 받으면 파일을 고치지 않는다. 0건도 실패로 본다.
- 저장소에는 두지 않는다(.gitignore). 배포가 Actions 캐시로 넘긴다.
손으로 볼 때: python3 tools/data/fetch_myhome.py --raw <받은 모양 그대로의 JSON> --out <파일>
"""
import argparse, collections, datetime, json, os, re, sys, time, urllib.parse
from fetch_applyhome import DROPPED, KST, LH_FIXED, Failed, day, get, link, num, sido, text

API = "https://apis.data.go.kr/1613000/HWSPR02/"
OPS = {"rent": ("rsdtRcritNtcList", "selectRsdtRcritNtcDetailView"), "sale": ("ltRsdtRcritNtcList", "selectLttotHouseDetailView")}
ROWS, MAX_PAGES, KEEP_AFTER_DAYS, NATIONWIDE = 500, 20, 14, 10
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "myhome.json")


def fetch(op, key):
    out = []
    for page in range(1, MAX_PAGES + 1):
        d = get(API + OPS[op][0] + "?" + urllib.parse.urlencode({"serviceKey": key, "pageNo": page, "numOfRows": ROWS}))
        body = ((d.get("response") or {}).get("body") or {}) if isinstance(d, dict) else {}
        rows = body.get("item") or []
        if isinstance(rows, dict): rows = [rows]
        out += [x for x in rows if isinstance(x, dict)]
        if len(rows) < ROWS or page * ROWS >= num(body.get("totalCount")): return out
    raise Failed("쪽 수가 너무 많음")


def bare(name):
    """정정·재게시 꼬리표를 뗀 이름. 같은 공고인지 볼 때 쓴다"""
    n = LH_FIXED.sub("", name); return re.sub(r"\s+", "", re.sub(r"^\s*\[재게시\]", "", n))


def tidy(op, rows, today):
    group = collections.OrderedDict()
    for x in rows:
        i = text(x.get("pblancId"), 12)
        if i.isdigit(): group.setdefault(i, []).append(x)
    gone = {text(x.get("beforePblancId"), 12) for x in rows} - {""}
    gone |= {i for i, r in group.items() if "취소" in text(r[0].get("sttusNm"), 20)}
    out, cut = [], (today - datetime.timedelta(days=KEEP_AFTER_DAYS)).isoformat()
    for i, r in group.items():
        x = r[0]; b, e = day(x.get("beginDe")), day(x.get("endDe"))
        if i in gone or not b or not e or e < b or e < cut: continue
        regions = [s for s in dict.fromkeys(sido(y.get("brtcNm")) for y in r) if s]
        homes, seen = [], set()
        for y in r:
            h = {"name": text(y.get("hsmpNm"), 60), "area": text(y.get("signguNm"), 30), "sido": sido(y.get("brtcNm")), "addr": text(y.get("fullAdres"), 100), "units": num(y.get("sumSuplyCo"))}
            if op == "rent": h.update(deposit=num(y.get("rentGtn")), rent=num(y.get("mtRntchrg")))
            else: h.update(down=num(y.get("enty")), mid=num(y.get("prtpay")), rest=num(y.get("surlus")))
            k = json.dumps(h, ensure_ascii=False, sort_keys=True)
            if k not in seen: seen.add(k); homes.append(h)
        win = day(x.get("przwnerPresnatnDe")); url = link(x.get("url")); pan = re.search(r"[?&]panId=(\d+)", url)
        out.append({"id": i, "op": op, "org": text(x.get("suplyInsttNm"), 30), "sub": text(x.get("suplyTyNm"), 20), "house": text(x.get("houseTyNm"), 20),
                    "name": text(x.get("pblancNm"), 120), "notice": day(x.get("rcritPblancDe")), "rcpt": [b, e], "win": win if win > e else "",
                    "region": "전국" if len(regions) >= NATIONWIDE else " ".join(regions) or "기타", "homes": homes, "pan": pan.group(1) if pan else "", "url": url,
                    "page": f"https://www.myhome.go.kr/hws/portal/sch/{OPS[op][1]}.do?pblancId={i}"})   # 지방공사 누리집 주소는 싣지 않고 마이홈 공고 쪽으로 잇는다
    best = {}   # 앞 공고 번호 없이 다시 올린 공고. 이름과 마감일이 같으면 나중 것만
    for it in out:
        k = (it["org"], bare(it["name"]), it["rcpt"][1]); rank = (it["notice"], int(it["id"]))
        if k not in best or rank > best[k][0]: best[k] = (rank, it["id"])
    keep = {v[1] for v in best.values()}
    return sorted((it for it in out if it["id"] in keep), key=lambda it: (it["rcpt"][1], int(it["id"])))


def load(path):
    try: d = json.load(open(path, encoding="utf-8")); return d if isinstance(d.get("items"), list) else {}
    except (OSError, ValueError, AttributeError): return {}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw"); ap.add_argument("--out", default=OUT); ap.add_argument("--now"); a = ap.parse_args()
    now = datetime.datetime.fromisoformat(a.now) if a.now else datetime.datetime.now(KST); stamp = now.strftime("%Y-%m-%dT%H:%M+09:00")
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip()); raw = json.load(open(a.raw, encoding="utf-8")) if a.raw else None
    if not key and raw is None: print("마이홈: APPLYHOME_API_KEY가 없어 받지 않습니다"); return 0
    old = load(a.out); items, got, fresh = [], {}, 0
    for op in OPS:
        err = ""
        for attempt in range(4):
            try:
                rows = raw.get(op) or [] if raw is not None else fetch(op, key)
                new = tidy(op, rows, now.date())
                if not new: raise Failed("0건")
                err = ""; break
            except Failed as e:
                err = str(e)
                if raw is not None or attempt and err not in DROPPED: break
                time.sleep(3 * (attempt + 1))
        if err:
            kept = [it for it in old.get("items", []) if it.get("op") == op]; items += kept
            if op in (old.get("got") or {}): got[op] = old["got"][op]
            print(f"마이홈 {op}: 받지 못함 ({err}), 지난 자료 {len(kept)}건을 그대로 둠")
        else:
            fresh += 1; items += new; got[op] = stamp
            print(f"마이홈 {op}: {len(rows)}줄에서 공고 {len(new)}건")
    if not fresh: return 0
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps({"fetched": stamp, "got": got, "items": items}, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
