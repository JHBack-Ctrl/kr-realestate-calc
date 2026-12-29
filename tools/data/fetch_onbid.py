#!/usr/bin/env python3
"""온비드 공매로 파는 집 받기(2026-12-30). 공공데이터포털 「한국자산관리공사_온비드 부동산 물건목록 조회서비스」.

주거용건물 가운데 매각하는 것만 받아 tools/data/onbid.json에 둔다. 자료는 입찰 회차마다 한 줄씩 와서 물건관리번호로 묶고 회차별 입찰 기간과 최저입찰가를 나란히 둔다.
- 열쇠는 청약과 같은 APPLYHOME_API_KEY. 주소에 실리므로 주소와 예외 원문은 찍지 않는다(fetch_applyhome.get이 지킨다).
- 서버가 자주 끊는다. 여럿을 한꺼번에 물으면 모두 실패해서 한 쪽씩 차례로 받고, 끊기면 쉬었다가 다시 묻는다. 다 받는 데 12분쯤 걸려 배포가 아니라 aptprice.yml에서 하루 한 번 받는다.
- 재산 종류 하나를 끝까지 못 받으면 그 종류만 지난 자료를 둔다.
- 압류재산은 개인의 집이 많아 몇 호인지는 두지 않는다(온비드에서 물건관리번호로 찾을 수 있다).
손으로 볼 때: python3 tools/data/fetch_onbid.py --raw <받은 줄의 목록 JSON> --out <파일> --now 2026-12-30T05:00+09:00
"""
import argparse, collections, datetime, json, os, re, sys, time, urllib.parse
from fetch_applyhome import KST, Failed, get, num, sido, text

API = "https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2"
# 재산유형코드(공공데이터포털 15157207의 표). 불용품(0004)은 집이 아니라 뺀다. 기타일반재산은 대부분 신탁사와 은행이고 공사나 학교법인도 섞여 있다
KINDS = {"0007": "seize", "0005": "trust", "0003": "bank", "0013": "bankrupt", "0010": "state", "0002": "public", "0006": "taken", "0008": "consign", "0011": "dev"}
ROWS, MAX_PAGES, TRIES, SECONDS = 200, 40, 7, 1500
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "onbid.json")
TYPES = {"아파트": "아파트", "주상복합": "아파트", "다세대주택": "빌라", "연립주택": "빌라", "빌라": "빌라", "도시형생활주택": "도시형생활주택", "단독주택": "단독·다가구", "다가구주택": "단독·다가구", "상가주택": "단독·다가구"}


def fetch(code, key, until):
    out, page = [], 1
    while page <= MAX_PAGES:
        q = {"serviceKey": key, "pageNo": page, "numOfRows": ROWS, "resultType": "json", "prptDivCd": code, "pvctTrgtYn": "N", "cltrUsgMclsCtgrId": "10200"}
        for i in range(TRIES):
            try:
                d = get(API + "?" + urllib.parse.urlencode(q), wait=60); body = d.get("body") or {}; code_ = text((d.get("header") or d.get("result") or {}).get("resultCode"), 10)   # 자료가 없으면 {"result": {"resultCode": "03"}}로 온다
                if "totalCount" not in body and code_ not in ("03", "3"): raise Failed("결과코드 " + (code_ or "없음"))   # 03은 자료 없음. 그 밖의 오류를 0건으로 보지 않게
                rows = (body.get("items") or {}).get("item") or []; total = num(body.get("totalCount")); break
            except (Failed, AttributeError) as e:
                why = str(e) if isinstance(e, Failed) else "모르는 응답"
                if why in ("HTTP 401", "HTTP 403") or i == TRIES - 1 or time.time() > until: raise Failed(f"{page}쪽 {why}") from None
                time.sleep(4 + 6 * i)
        rows = [rows] if isinstance(rows, dict) else rows
        out += [x for x in rows if isinstance(x, dict)]
        if page * ROWS >= total:
            if len(out) < total * .9: raise Failed("받은 줄이 모자람")
            return out
        if not rows: raise Failed(f"{page}쪽이 비어 있음")
        page += 1; time.sleep(.5)
    raise Failed("쪽 수가 너무 많음")


def when(v):
    s = text(v, 14)
    try: datetime.datetime.strptime(s[:12], "%Y%m%d%H%M"); return s[:12]
    except ValueError: return ""


def size(v):
    try: f = round(float(v), 2); return f if 0 < f < 1e6 else 0
    except (TypeError, ValueError): return 0


def name_of(x, kind):
    """시·도와 시·군·구를 뗀 이름. 끝에 붙는 집 종류 낱말은 따로 보여 주므로 뗀다"""
    n = text(x.get("onbidCltrNm"), 160)
    for w in (text(x.get("lctnSdnm")), text(x.get("lctnSggnm"))):
        if w and n.startswith(w + " "): n = n[len(w) + 1:]
    n = re.sub(r"^(?:[가-힣]+(?:특별시|광역시|특별자치시|특별자치도)|서울|부산|대구|인천|광주|대전|울산|경기도?|강원도?|[충전경][가-힣]도?[남북]?도?|제주도?)\s+(?:[가-힣]+[시군구]\s+){1,2}", "", n)   # 옛 이름으로 적힌 것(광주광역시 북구, 인천 서구)
    n = re.sub(r"\s*\[[가-힣]+\]$", "", n)
    n = re.sub(r"\s*,?\s*(다세대주택|연립주택|도시형\s?생활주택|아파트|단독주택|다가구주택)$", "", n) if re.search(r"\d호?\s*,?\s*(다세대주택|연립주택|도시형\s?생활주택|아파트|단독주택|다가구주택)$", n) else n
    if kind == "seize":   # 「제4층 제402호」에서 호수만 뺀다
        n = re.sub(r"\s*,?\s*제?\s*[가-힣A-Za-z]{0,3}\d[\d-]*\s*호(실)?(?![가-힣])", "", n)
    n = re.sub(r"제(\d+)(동|층|호)(?![가-힣])", r"\1\2", n)
    n = re.sub(r"\(\s*\)", "", n)
    return re.sub(r"\s+", " ", n).strip(" ,")[:90]


def tidy(kind, rows):
    group = collections.OrderedDict()
    for x in rows:
        i = text(x.get("cltrMngNo"), 40)
        if re.fullmatch(r"[\w-]+", i) and x.get("dspsMthodNm") == "매각": group.setdefault(i, []).append(x)
    out = []
    for i, xs in group.items():
        bids = {}
        for x in xs:
            b, e, p = when(x.get("cltrBidBgngDt")), when(x.get("cltrBidEndDt")), num(x.get("lowstBidPrcIndctCont"))
            if b and e and b <= e and p >= 10000: bids[(b, e)] = p   # 금액이 「비공개」처럼 글자로 오면 뺀다
        if not bids: continue
        x = xs[0]; sd = sido(x.get("lctnSdnm"))
        if not sd: continue
        out.append({"id": i, "kind": kind, "type": TYPES.get(text(x.get("cltrUsgSclsCtgrNm")), "기타"), "sido": sd, "sgg": text(x.get("lctnSggnm"), 30), "emd": text(x.get("lctnEmdNm"), 20), "name": name_of(x, kind),
                    "land": size(x.get("landSqms")), "area": size(x.get("bldSqms")), "value": num(x.get("apslEvlAmt")), "fail": max(num(y.get("usbdNft")) for y in xs), "part": x.get("alcYn") == "Y" or "지분" in text(x.get("onbidCltrNm"), 200),
                    "org": re.sub(r"\s*(주식회사|\(주\)|（주）)\s*", "", text(x.get("orgNm"), 40)), "bids": [[b, e, p] for (b, e), p in sorted(bids.items())]})
    return out


def load(path):
    try: d = json.load(open(path, encoding="utf-8")); return d if isinstance(d.get("items"), list) else {}
    except (OSError, ValueError, AttributeError): return {}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--raw"); ap.add_argument("--out", default=OUT); ap.add_argument("--now"); ap.add_argument("--skip-hours", type=float, default=0); a = ap.parse_args()
    now = datetime.datetime.fromisoformat(a.now) if a.now else datetime.datetime.now(KST); stamp, clock = now.strftime("%Y-%m-%dT%H:%M+09:00"), now.strftime("%Y%m%d%H%M")
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip()); raw = json.load(open(a.raw, encoding="utf-8")) if a.raw else None
    if not key and raw is None: print("온비드: APPLYHOME_API_KEY가 없어 받지 않습니다"); return 0
    old, items, got, fresh, t0 = load(a.out), [], {}, 0, time.time()
    recent = lambda k: a.skip_hours and (old.get("got") or {}).get(k) and now - datetime.datetime.fromisoformat(old["got"][k]) < datetime.timedelta(hours=a.skip_hours)
    for code, kind in KINDS.items():
        if recent(kind):   # 실거래가 때문에 작업이 다시 돌 때. 이미 받은 종류는 다시 묻지 않는다
            items += [it for it in old["items"] if it["kind"] == kind]; got[kind] = old["got"][kind]; print(f"온비드 {kind}: {a.skip_hours:g}시간 안에 받아서 건너뜀"); continue
        try:
            rows = [x for x in raw if x.get("prptDivCd") == code] if raw is not None else fetch(code, key, t0 + SECONDS)
            new = tidy(kind, rows)
            if not new and sum(it["kind"] == kind for it in old.get("items", [])) > 20: raise Failed("0건")   # 있던 것이 통째로 사라지면 서버 쪽 문제로 본다
            items += new; got[kind] = stamp; fresh += bool(new); print(f"온비드 {kind}: {len(rows)}줄에서 물건 {len(new)}건")
        except Failed as e:
            kept = [it for it in old.get("items", []) if it["kind"] == kind]; items += kept
            if kind in (old.get("got") or {}): got[kind] = old["got"][kind]
            print(f"온비드 {kind}: 받지 못함 ({e}), 지난 자료 {len(kept)}건을 그대로 둠")
    if not fresh: return 0
    for it in items: it["bids"] = [b for b in it["bids"] if b[1] >= clock]   # 끝난 회차는 뺀다
    items = sorted((it for it in items if it["bids"]), key=lambda it: (it["bids"][0][1], it["id"]))
    tmp = a.out + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps({"fetched": stamp, "got": got, "items": items}, ensure_ascii=False, sort_keys=True) + "\n")
    os.replace(tmp, a.out)
    print(f"온비드: 입찰이 남은 물건 {len(items)}건, {time.time() - t0:.0f}초")
    if os.environ.get("GITHUB_OUTPUT"): open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8").write(f"changed=true\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
