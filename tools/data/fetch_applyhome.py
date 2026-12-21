#!/usr/bin/env python3
"""청약 일정 자료 받기 (2026-12-22).

공공데이터포털 「한국부동산원_청약홈 분양정보 조회 서비스」(api.odcloud.kr)에서 최근 모집공고를 받아
tools/data/applyhome.json으로 정리한다. 빌드(pages_tables.schedule_page)가 이 파일로 subscription-schedule.html을 그린다.

- 매일 배포 워크플로(.github/workflows/pages.yml)가 돌린다. 인증키는 환경변수 APPLYHOME_API_KEY(저장소 Secrets).
  키는 저장소·로그·결과 파일 어디에도 남기지 않는다. 키가 없거나 받기에 실패하면 파일을 건드리지 않고 0이 아닌 값으로 끝난다.
- 받는 것: APT 분양정보(민영·국민·신혼희망타운·민간사전청약)와 APT 무순위·잔여세대, 임의공급. 오피스텔·도시형·민간임대는 받지 않는다.
- 받은 값은 바깥 자료라 그대로 믿지 않는다. 쓰는 칸만 골라 담고, 날짜는 YYYY-MM-DD 꼴만, 링크는 청약홈(applyhome.co.kr) 주소만 남긴다.
  화면에 넣을 때는 빌드가 모두 이스케이프한다.
- 표준 라이브러리만 쓴다(배포 러너에서 따로 설치할 것이 없게).
"""
import datetime, json, os, re, sys, urllib.error, urllib.parse, urllib.request

API = "https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/"
OPS = {"apt": "getAPTLttotPblancDetail", "remndr": "getRemndrLttotPblancDetail", "opt": "getOPTLttotPblancDetail"}
OPTIONAL = {"opt"}    # 임의공급은 못 받아도 나머지로 간다. 모집공고일이 YYYYMMDD 꼴이라 날짜 조건 없이 받아 여기서 거른다
WINDOW_DAYS = 75      # 모집공고일이 이 날수 안인 공고만 받는다
KEEP_AFTER_DAYS = 14  # 계약까지 끝난 지 이 날수가 지난 공고는 뺀다(쪽이 길어지지 않게). 이번 달에 걸친 공고는 달력 때문에 남긴다
PER_PAGE = 500
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "applyhome.json")
KST = datetime.timezone(datetime.timedelta(hours=9))
DAY = re.compile(r"^(\d{4})-?(\d{2})-?(\d{2})(?!\d)")


def fetch(op, since, key, src=""):
    """한 오퍼레이션의 공고를 모두 받는다. 헤더 인증(Infuser)이 거절되면 serviceKey 쿼리로 한 번 더 시도한다."""
    raw = urllib.parse.unquote(key.strip())   # 인코딩 키를 넣었어도 디코딩 키로 맞춘다
    out, page, mode = [], 1, "header"
    while True:
        q = {"page": page, "perPage": PER_PAGE, "returnType": "JSON"}
        if src not in OPTIONAL: q["cond[RCRIT_PBLANC_DE::GTE]"] = since
        headers = {"Accept": "application/json"}
        if mode == "header": headers["Authorization"] = "Infuser " + raw
        else: q["serviceKey"] = raw
        req = urllib.request.Request(API + op + "?" + urllib.parse.urlencode(q), headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=40) as r: d = json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403) and mode == "header" and page == 1:
                mode = "query"; continue
            raise SystemExit(f"{op}: HTTP {e.code}")   # 주소에 키가 들어 있을 수 있어 예외 원문은 찍지 않는다
        data = d.get("data")
        if not isinstance(data, list): raise SystemExit(f"{op}: 응답에 data 목록이 없음")
        out += data
        total = int(d.get("matchCount") or d.get("totalCount") or 0)
        if len(data) < PER_PAGE or page * PER_PAGE >= total: break
        page += 1
        if page > 20: raise SystemExit(f"{op}: 쪽 수가 너무 많음")
    print(f"{op}: {len(out)}건 (인증 방식 {mode})")
    return out


def day(v):
    m = DAY.match(str(v or "").strip())
    if not m: return ""
    try: return datetime.date(*map(int, m.groups())).isoformat()
    except ValueError: return ""


def span(b, e):
    b, e = day(b), day(e)
    return [b, e or b] if b else []


def text(v, n=80):
    return re.sub(r"\s+", " ", str(v or "")).strip()[:n]


def link(v):
    u = str(v or "").strip()
    p = urllib.parse.urlparse(u)
    host = (p.hostname or "").lower()
    return u if p.scheme in ("http", "https") and (host == "applyhome.co.kr" or host.endswith(".applyhome.co.kr")) else ""


def num(v):
    try: return max(0, int(v))
    except (TypeError, ValueError): return 0


def norm_apt(x):
    secd, dtl = text(x.get("HOUSE_SECD"), 4), text(x.get("HOUSE_DTL_SECD"), 4)
    kind = "신혼희망타운" if secd == "10" else ("국민" if dtl == "03" else "민영")
    flags = [n for k, n in (("SPECLT_RDN_EARTH_AT", "투기과열지구"), ("MDAT_TRGET_AREA_SECD", "조정대상지역"), ("PARCPRC_ULS_AT", "분양가상한제")) if text(x.get(k), 2) == "Y"]
    rank = lambda r: {k: span(x.get(f"GNRL_RNK{r}_{c}_RCPTDE"), x.get(f"GNRL_RNK{r}_{c}_ENDDE"))
                      for k, c in (("local", "CRSPAREA"), ("gg", "ETC_GG"), ("etc", "ETC_AREA"))}
    return {"src": "apt", "kind": kind, "sub": text(x.get("HOUSE_SECD_NM"), 20), "flags": flags,
            "rcpt": span(x.get("RCEPT_BGNDE"), x.get("RCEPT_ENDDE")), "special": span(x.get("SPSPLY_RCEPT_BGNDE"), x.get("SPSPLY_RCEPT_ENDDE")),
            "r1": {k: v for k, v in rank(1).items() if v}, "r2": {k: v for k, v in rank(2).items() if v}, "general": []}


def norm_remndr(x, src):
    return {"src": src, "kind": "임의공급" if src == "opt" else "무순위·잔여", "sub": text(x.get("HOUSE_SECD_NM"), 20), "flags": [],
            "rcpt": span(x.get("SUBSCRPT_RCEPT_BGNDE"), x.get("SUBSCRPT_RCEPT_ENDDE")), "special": span(x.get("SPSPLY_RCEPT_BGNDE"), x.get("SPSPLY_RCEPT_ENDDE")),
            "r1": {}, "r2": {}, "general": span(x.get("GNRL_RCEPT_BGNDE"), x.get("GNRL_RCEPT_ENDDE"))}


def item(x, src):
    it = norm_apt(x) if src == "apt" else norm_remndr(x, src)
    it.update({"id": text(x.get("HOUSE_MANAGE_NO"), 20) + "-" + text(x.get("PBLANC_NO"), 20), "name": text(x.get("HOUSE_NM"), 60),
               "region": text(x.get("SUBSCRPT_AREA_CODE_NM"), 10), "addr": text(x.get("HSSPLY_ADRES"), 100), "units": num(x.get("TOT_SUPLY_HSHLDCO")),
               "notice": day(x.get("RCRIT_PBLANC_DE")), "winner": day(x.get("PRZWNER_PRESNATN_DE")),
               "contract": span(x.get("CNTRCT_CNCLS_BGNDE"), x.get("CNTRCT_CNCLS_ENDDE")),
               "movein": re.sub(r"\D", "", str(x.get("MVN_PREARNGE_YM") or ""))[:6], "url": link(x.get("PBLANC_URL"))})
    return it


def dates(it):
    ds = [it["notice"], it["winner"]] + it["rcpt"] + it["special"] + it["general"] + it["contract"]
    for r in (it["r1"], it["r2"]):
        for v in r.values(): ds += v
    return sorted(d for d in ds if d)


def main():
    key = os.environ.get("APPLYHOME_API_KEY", "")
    if not key.strip(): raise SystemExit("APPLYHOME_API_KEY가 없습니다(저장소 Settings → Secrets and variables → Actions)")
    now = datetime.datetime.now(KST)
    since = (now.date() - datetime.timedelta(days=WINDOW_DAYS)).isoformat()
    cut = min(now.date() - datetime.timedelta(days=KEEP_AFTER_DAYS), now.date().replace(day=1)).isoformat()
    items = []
    for src, op in OPS.items():
        try: rows = fetch(op, since, key, src)
        except (SystemExit, OSError, ValueError) as e:
            if src not in OPTIONAL: raise
            print(f"{op}: 받지 못해 건너뜀 ({type(e).__name__})"); continue
        for x in rows:
            if not isinstance(x, dict): continue
            it = item(x, src)
            ds = dates(it)
            if not it["name"] or not ds or ds[-1] < cut or (it["notice"] and it["notice"] < since): continue
            items.append(it)
    seen, uniq = set(), []
    for it in items:
        if (it["src"], it["id"]) in seen: continue
        seen.add((it["src"], it["id"])); uniq.append(it)
    uniq.sort(key=lambda it: ((it["rcpt"] or it["special"] or it["general"] or [it["notice"]])[0], it["name"], it["id"]))
    if not uniq: raise SystemExit("받은 공고가 한 건도 없음 — 자료를 바꾸지 않습니다")   # 두 달 넘게 공고가 없을 수는 없다. API가 바뀐 것
    out = {"fetched": now.strftime("%Y-%m-%dT%H:%M+09:00"), "since": since, "items": uniq}
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, OUT)
    print(f"저장: {len(uniq)}건, 모집공고 {since} 이후, {out['fetched']} 기준")
    if os.environ.get("GITHUB_ACTIONS") == "true":   # 달마다 일정 글을 쓸 때 이 줄들을 실행 기록에서 읽는다(공개 자료, 키 없음). 저장소에는 남기지 않는다
        print("::group::받은 청약 일정")
        print("APPLYHOME-META " + json.dumps({"fetched": out["fetched"], "since": since}, ensure_ascii=False))
        for it in uniq: print("APPLYHOME " + json.dumps(it, ensure_ascii=False, sort_keys=True))
        print("::endgroup::")


if __name__ == "__main__":
    main()
