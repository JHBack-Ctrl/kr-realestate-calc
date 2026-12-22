#!/usr/bin/env python3
"""분양·청약 일정 자료 받기 (2026-12-22).

공공데이터포털의 세 서비스에서 최근 공고를 받아 tools/data/applyhome.json으로 정리한다.
빌드(pages_schedule.py·pages_results.py)가 이 파일로 subscription-schedule.html, 홈의 「다가오는 분양·청약 일정」, subscription-results.html을 그린다.
  1. 「한국부동산원_청약홈 분양정보 조회 서비스」(api.odcloud.kr) — APT, 무순위·잔여세대, 임의공급, 오피스텔·도시형·민간임대, 공공지원 민간임대
  2. 「한국토지주택공사_분양임대공고문 조회 서비스」(apis.data.go.kr) — LH 토지(01)·상가(22)·임대주택(06)
  3. 「한국부동산원_청약홈 청약접수 경쟁률 및 특별공급 신청현황 조회 서비스」(api.odcloud.kr) — 접수가 끝난 아파트·무순위의 경쟁률과 당첨 가점

- 매일 배포 워크플로(.github/workflows/pages.yml)가 돌린다. 인증키는 환경변수 APPLYHOME_API_KEY(저장소 Secrets).
  포털 계정의 키 하나로 모두 되지만 활용신청은 서비스마다 따로 해야 한다.
  키는 저장소·로그·결과 파일 어디에도 남기지 않는다(LH는 키가 주소에 실리므로 예외 원문도 찍지 않는다).
- APT와 무순위(REQUIRED)를 못 받으면 파일을 건드리지 않고 0이 아닌 값으로 끝난다. 나머지는 못 받아도 지난번에 받은 것을 그대로 둔다.
  종류마다 받은 시각을 got에 적어 화면이 오래된 자료를 알릴 수 있게 한다.
- 받은 값은 바깥 자료라 그대로 믿지 않는다. 쓰는 칸만 골라 담고, 날짜는 YYYY-MM-DD 꼴만, 링크는 청약홈·LH 주소만 남긴다.
  화면에 넣을 때는 빌드가 모두 이스케이프한다.
- 표준 라이브러리만 쓴다(배포 러너에서 따로 설치할 것이 없게).
"""
import datetime, http.client, json, os, re, time, urllib.error, urllib.parse, urllib.request

APPLYHOME_API = "https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/"
RESULT_API = "https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/"
RESULT_OPS = {"apt": "getAPTLttotPblancCmpet", "remndr": "getRemndrLttotPblancCmpet"}   # 경쟁률. 공고 하나씩만 물을 수 있다
SCORE_OP = "getAptLttotPblancScore"   # 가점제 당첨자의 최저·최고·평균 가점. 당첨자 발표 뒤에 나온다
LH_API = "https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1"
# 자료 이름 → (오퍼레이션, 모집공고일 조건 형식). 민간임대·임의공급만 YYYYMMDD를 받고, 형식이 틀리면 오류 없이 0건이 온다
APPLYHOME_OPS = {"apt": ("getAPTLttotPblancDetail", "%Y-%m-%d"), "remndr": ("getRemndrLttotPblancDetail", "%Y-%m-%d"),
                 "opt": ("getOPTLttotPblancDetail", "%Y%m%d"), "ofc": ("getUrbtyOfctlLttotPblancDetail", "%Y-%m-%d"),
                 "pvt": ("getPblPvtRentLttotPblancDetail", "%Y%m%d")}
LH_TYPES = {"lh01": ("01", "토지"), "lh22": ("22", "상가"), "lh06": ("06", "LH 임대")}   # LH 분양주택(05)·신혼희망타운(39)은 청약홈 공고와 겹쳐 받지 않는다
REQUIRED = ("apt", "remndr")   # 두 달 넘게 0건일 수 없는 표. 청약홈은 가끔 표 하나를 통째로 비워 보내므로 0건도 실패로 본다
WINDOW_DAYS = 75      # 달력에 넣을 공고: 모집공고일이 이 날수 안
RESULT_DAYS = 120     # 경쟁률·당첨 가점을 볼 공고: 모집공고일이 이 날수 안
RESULT_SETTLE_DAYS = 10   # 당첨자 발표 뒤 이 날수가 지나면 결과가 굳은 것으로 보고 다시 묻지 않는다
SCORE_WAIT_DAYS = 30  # 당첨 가점이 비어 있는 단지는 발표 뒤 이 날수까지 다시 물어본다(국민주택처럼 가점이 없는 단지가 있어 끝을 둔다)
RESULT_SECONDS = 240  # 경쟁률을 묻는 데 쓰는 시간. 넘으면 나머지는 다음 배포 때 받는다(배포가 늦어지지 않게)
KEEP_AFTER_DAYS = 14  # 계약까지 끝난 지 이 날수가 지난 공고는 뺀다(쪽이 길어지지 않게). 이번 달에 걸친 공고는 달력 때문에 남긴다
APPLYHOME_PAGE, LH_PAGE, MAX_PAGES = 500, 100, 20
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "applyhome.json")
KST = datetime.timezone(datetime.timedelta(hours=9))
DAY = re.compile(r"^(\d{4})[-.]?(\d{2})[-.]?(\d{2})(?!\d)")
HOSTS = ("applyhome.co.kr", "lh.or.kr")
SIDO = {"서울": "서울", "부산": "부산", "대구": "대구", "인천": "인천", "대전": "대전", "울산": "울산", "세종": "세종", "경기": "경기", "강원": "강원", "제주": "제주",
        "충청북": "충북", "충북": "충북", "충청남": "충남", "충남": "충남", "전라북": "전북", "전북": "전북", "전라남": "전남", "전남": "전남",
        "경상북": "경북", "경북": "경북", "경상남": "경남", "경남": "경남", "광주": "광주", "전국": "전국"}


class Failed(Exception):
    """받기 실패. 문구에는 주소나 키를 넣지 않는다"""


def get(url, headers=None):
    req = urllib.request.Request(url, headers={"Accept": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=40) as r: raw = r.read()
    except urllib.error.HTTPError as e:
        raise Failed(f"HTTP {e.code}") from None
    except (OSError, ValueError, http.client.HTTPException) as e:   # 중간에 끊긴 응답(IncompleteRead)은 OSError가 아니다. 주소에 키가 들어 있을 수 있어 예외 원문은 찍지 않는다
        raise Failed(type(e).__name__) from None
    try: return json.loads(raw)
    except ValueError:   # LH 관문은 오류를 XML로 준다(SERVICE_KEY_IS_NOT_REGISTERED_ERROR 등). 오류 이름만 꺼낸다
        m = re.search(rb"\b[A-Z]+(?:_[A-Z]+)+\b", raw)
        raise Failed(m.group(0).decode() if m else "JSON이 아닌 응답") from None


def odcloud(url, conds, key):
    """api.odcloud.kr 표 하나를 조건에 맞는 만큼 모두 받는다. 헤더 인증(Infuser)이 거절되면 serviceKey 쿼리로 한 번 더 시도한다."""
    out, page, mode = [], 1, "header"
    while True:
        q = {"page": page, "perPage": APPLYHOME_PAGE, "returnType": "JSON", **{f"cond[{k}]": v for k, v in conds.items()}}
        if mode == "query": q["serviceKey"] = key
        try: d = get(url + "?" + urllib.parse.urlencode(q), {"Authorization": "Infuser " + key} if mode == "header" else None)
        except Failed as e:
            if str(e) in ("HTTP 401", "HTTP 403") and mode == "header" and page == 1: mode = "query"; continue
            raise
        data = d.get("data") if isinstance(d, dict) else None
        if not isinstance(data, list): raise Failed("응답에 data 목록이 없음")
        out += [x for x in data if isinstance(x, dict)]
        total = num(d.get("matchCount") or d.get("totalCount"))
        if len(data) < APPLYHOME_PAGE or page * APPLYHOME_PAGE >= total: return out
        page += 1
        if page > MAX_PAGES: raise Failed("쪽 수가 너무 많음")


def fetch_applyhome(src, since, key):
    op, fmt = APPLYHOME_OPS[src]
    return odcloud(APPLYHOME_API + op, {"RCRIT_PBLANC_DE::GTE": since.strftime(fmt)}, key)


def fetch_lh(src, since, today, key):
    """LH 공고 목록. 포털 설명표의 날짜 이름(PAN_NT_ST_DT·CLSG_DT)과 달리 실제로 걸리는 이름은 PAN_ST_DT·PAN_ED_DT이고,
    조건이 안 걸리면 오류 없이 최근 두 달이 온다. 두 달 치라도 쓸 수 있어 막지는 않고 아래에서 게시일로 거른다."""
    out = []
    for page in range(1, MAX_PAGES + 1):
        q = {"ServiceKey": key, "PG_SZ": LH_PAGE, "PAGE": page, "UPP_AIS_TP_CD": LH_TYPES[src][0],
             "PAN_ST_DT": since.strftime("%Y%m%d"), "PAN_ED_DT": today.strftime("%Y%m%d")}
        d, box = get(LH_API + "?" + urllib.parse.urlencode(q)), {}
        for part in d if isinstance(d, list) else [d]:   # 응답은 [{"dsSch": …}, {"resHeader": …, "dsList": …}] 꼴의 배열
            if isinstance(part, dict): box.update(part)
        head = box.get("resHeader") or [{}]
        code = str((head[0] if isinstance(head, list) else head).get("SS_CODE"))
        if code != "Y": raise Failed("SS_CODE " + re.sub(r"\W", "", code)[:10])
        rows = [x for x in box.get("dsList") or [] if isinstance(x, dict)]
        out += [x for x in rows if text(x.get("UPP_AIS_TP_CD"), 4) in ("", LH_TYPES[src][0])]
        if len(rows) < LH_PAGE or page * LH_PAGE >= num(rows[0].get("ALL_CNT")): return out
    raise Failed("쪽 수가 너무 많음")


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
    try: p = urllib.parse.urlparse(u); host = (p.hostname or "").lower()
    except ValueError: return ""
    return u if p.scheme in ("http", "https") and any(host == h or host.endswith("." + h) for h in HOSTS) else ""


def num(v):
    try: return max(0, int(str(v).replace(",", "")))
    except (TypeError, ValueError): return 0


def sido(v):
    """시·도 짧은 이름. LH는 광주·전남을 「전남광주통합특별시」 하나로 준다"""
    s = text(v, 20)
    if "광주" in s and "전남" in s: return "광주·전남"
    return next((short for name, short in SIDO.items() if s.startswith(name)), "")


def norm_apt(x):
    secd, dtl = text(x.get("HOUSE_SECD"), 4), text(x.get("HOUSE_DTL_SECD"), 4)
    kind = "신혼희망타운" if secd == "10" else ("국민" if dtl == "03" else "민영")
    flags = [n for k, n in (("SPECLT_RDN_EARTH_AT", "투기과열지구"), ("MDAT_TRGET_AREA_SECD", "조정대상지역"), ("PARCPRC_ULS_AT", "분양가상한제")) if text(x.get(k), 2) == "Y"]
    rank = lambda r: {k: span(x.get(f"GNRL_RNK{r}_{c}_RCPTDE"), x.get(f"GNRL_RNK{r}_{c}_ENDDE"))
                      for k, c in (("local", "CRSPAREA"), ("gg", "ETC_GG"), ("etc", "ETC_AREA"))}
    return {"kind": kind, "sub": text(x.get("HOUSE_SECD_NM"), 20), "flags": flags,
            "rcpt": span(x.get("RCEPT_BGNDE"), x.get("RCEPT_ENDDE")), "special": span(x.get("SPSPLY_RCEPT_BGNDE"), x.get("SPSPLY_RCEPT_ENDDE")),
            "r1": {k: v for k, v in rank(1).items() if v}, "r2": {k: v for k, v in rank(2).items() if v}, "general": []}


OFC_KINDS = {"01": "도시형생활주택", "02": "오피스텔", "03": "민간임대", "04": "생활숙박시설"}
def norm_etc(x, src):
    """순위가 없는 청약홈 공고: 무순위·계약취소 재공급, 임의공급, 오피스텔·도시형·생활숙박시설·민간임대, 공공지원 민간임대"""
    if src == "remndr": kind = "계약취소 재공급" if text(x.get("HOUSE_SECD"), 4) == "06" else "무순위·잔여"
    elif src == "ofc": kind = OFC_KINDS.get(text(x.get("HOUSE_DTL_SECD"), 4), "오피스텔")
    else: kind = {"opt": "임의공급", "pvt": "공공지원 민간임대"}[src]
    return {"kind": kind, "sub": text(x.get("HOUSE_SECD_NM"), 20), "flags": [],
            "rcpt": span(x.get("SUBSCRPT_RCEPT_BGNDE"), x.get("SUBSCRPT_RCEPT_ENDDE")), "special": span(x.get("SPSPLY_RCEPT_BGNDE"), x.get("SPSPLY_RCEPT_ENDDE")),
            "r1": {}, "r2": {}, "general": span(x.get("GNRL_RCEPT_BGNDE"), x.get("GNRL_RCEPT_ENDDE"))}


def item(x, src):
    if src in LH_TYPES:   # LH 목록에는 접수 시작일이 없고 공고 게시일과 마감일만 있다
        return {"src": src, "kind": LH_TYPES[src][1], "sub": text(x.get("AIS_TP_CD_NM"), 20), "flags": [], "rcpt": [], "special": [], "r1": {}, "r2": {}, "general": [],
                "id": text(x.get("PAN_ID"), 30), "name": text(x.get("PAN_NM"), 100), "region": sido(x.get("CNP_CD_NM")), "addr": "", "units": 0,
                "notice": day(x.get("PAN_NT_ST_DT")), "close": day(x.get("CLSG_DT")), "winner": "", "contract": [], "movein": "", "url": link(x.get("DTL_URL"))}
    it = norm_apt(x) if src == "apt" else norm_etc(x, src)
    it.update({"src": src, "id": text(x.get("HOUSE_MANAGE_NO"), 20) + "-" + text(x.get("PBLANC_NO"), 20), "name": text(x.get("HOUSE_NM"), 60),
               "region": sido(x.get("SUBSCRPT_AREA_CODE_NM")), "addr": text(x.get("HSSPLY_ADRES"), 100), "units": num(x.get("TOT_SUPLY_HSHLDCO")),
               "notice": day(x.get("RCRIT_PBLANC_DE")), "close": "", "winner": day(x.get("PRZWNER_PRESNATN_DE")),
               "contract": span(x.get("CNTRCT_CNCLS_BGNDE"), x.get("CNTRCT_CNCLS_ENDDE")),
               "movein": re.sub(r"\D", "", str(x.get("MVN_PREARNGE_YM") or ""))[:6], "url": link(x.get("PBLANC_URL"))})
    return it


AREA = {"01": "local", "02": "etc", "03": "gg"}   # 거주지역 코드: 해당지역, 기타지역, 기타경기
def score(v):
    try: x = float(str(v).strip())
    except ValueError: return None   # 가점제로 뽑지 않았거나 미달이면 「-」
    return round(x, 2) if 0 < x <= 84 else None


def norm_result(rows, scores):
    """경쟁률은 주택형 × 순위 × 거주지역마다 한 줄이고 공급 세대수는 줄마다 되풀이된다. 주택형마다 접수 건수를 순위별로 더한다.
    API의 경쟁률 칸은 순위·지역마다 따로 셈한 글자(「28.00」, 미달이면 「(△11)」)라 쓰지 않고, 화면에서 접수 ÷ 공급으로 셈한다"""
    types, sc = {}, {}
    for x in rows:
        ty = text(x.get("HOUSE_TY"), 16)
        if not ty: continue
        t = types.setdefault(ty, {"ty": ty, "supply": 0, "r1": 0, "r2": 0})
        t["supply"] = max(t["supply"], num(x.get("SUPLY_HSHLDCO")))
        t["r2" if text(x.get("SUBSCRPT_RANK_CODE"), 2).lstrip("0") == "2" else "r1"] += num(x.get("REQ_CNT"))
    for x in scores:
        ty, area = text(x.get("HOUSE_TY"), 16), AREA.get(text(x.get("RESIDE_SECD"), 4).zfill(2))
        lo, hi, av = score(x.get("LWET_SCORE")), score(x.get("TOP_SCORE")), score(x.get("AVRG_SCORE"))
        if ty in types and area and lo is not None: sc.setdefault(ty, {})[area] = [lo, hi, av]
    return [{**t, "score": sc.get(k, {})} for k, t in types.items() if t["supply"]]


def rcpt_end(it):
    ds = it["rcpt"] + it["special"] + it["general"] + [d for r in (it["r1"], it["r2"]) for v in r.values() for d in v]
    return max(ds) if ds else ""


def fetch_results(items, old, today, key):
    """접수가 끝난 아파트·무순위의 경쟁률과 당첨 가점. 공고마다 한두 번씩 물어야 해서 굳은 결과는 지난 자료를 그대로 쓰고, 시간이 모자라면 다음으로 미룬다.
    하나도 새로 받지 못하면(활용신청 전 등) None을 돌려주고, 부르는 쪽이 지난 자료를 둔다"""
    prev, out, t0, asked, failed, score_failed = {(r["src"], r["id"]): r for r in old}, [], time.monotonic(), 0, 0, 0
    uniq = {(it["src"], it["id"]): it for it in items if rcpt_end(it) and rcpt_end(it) < today.isoformat()}
    ended = sorted(uniq.values(), key=lambda it: (rcpt_end(it), it["src"], it["id"]), reverse=True)
    for it in ended:
        was = prev.get((it["src"], it["id"]))
        if was and was.get("done"): out.append(was); continue
        if failed >= 3 or time.monotonic() - t0 > RESULT_SECONDS:
            if was: out.append(was)
            continue
        cond, pub = {"HOUSE_MANAGE_NO::EQ": it["id"].split("-")[0]}, it["winner"] and it["winner"] <= today.isoformat()
        try: rows = odcloud(RESULT_API + RESULT_OPS[it["src"]], cond, key); asked += 1
        except Failed as e:
            failed += 1; print(f"경쟁률: 받지 못함 ({e})" + (", 이번에는 그만 묻습니다" if failed >= 3 else ""))
            if was: out.append(was)
            continue
        need = bool(rows) and bool(pub) and it["src"] == "apt"; scores, asked_score = [], not need
        if need and score_failed < 3:   # 가점만 못 받아도 방금 받은 경쟁률은 살린다
            try: scores = odcloud(RESULT_API + SCORE_OP, cond, key); asked_score = True
            except Failed as e:
                score_failed += 1; print(f"당첨 가점: 받지 못함 ({e})" + (", 이번에는 그만 묻습니다" if score_failed >= 3 else ""))
        types = norm_result(rows, scores)
        if not types:   # 아직 집계 전이거나 청약홈이 접수하지 않은 단지
            if was: out.append(was)
            continue
        if was and not any(t["score"] for t in types):   # 이번에 가점이 비어 왔으면 지난번에 받은 가점을 둔다
            old_score = {t["ty"]: t["score"] for t in was["types"]}
            types = [{**t, "score": old_score.get(t["ty"], {})} for t in types]
        days = (today - datetime.date.fromisoformat(it["winner"])).days if it["winner"] else -1
        # 굳은 결과는 다시 묻지 않는다. 가점이 비어 있으면 더 기다려 본다(국민주택처럼 가점이 아예 없는 단지도 있어 끝은 둔다)
        done = asked_score and days >= (RESULT_SETTLE_DAYS if scores or not need else SCORE_WAIT_DAYS)
        out.append({k: it[k] for k in ("src", "id", "name", "region", "addr", "kind", "winner", "url")} | {"rend": rcpt_end(it), "types": types, "done": done})
    if ended and not asked and failed: return None
    print(f"경쟁률: 접수가 끝난 공고 {len(ended)}건 중 {len(out)}건({asked}건 새로 받음), 당첨 가점이 있는 공고 {sum(any(t['score'] for t in r['types']) for r in out)}건")
    return out


def dates(it):
    ds = [it["notice"], it["winner"], it.get("close", "")] + it["rcpt"] + it["special"] + it["general"] + it["contract"]
    for r in (it["r1"], it["r2"]):
        for v in r.values(): ds += v
    return sorted(d for d in ds if d)


def first_day(it):
    return ((it["rcpt"] or it["special"] or it["general"] or [it.get("close") or it["notice"]])[0], it["name"], it["src"], it["id"])


def load_old():
    """지난번에 받은 자료. 못 받은 종류를 채우는 데 쓴다"""
    try: d = json.load(open(OUT, encoding="utf-8"))
    except (OSError, ValueError): return [], {}, []
    got = d.get("got") or {}
    return ([it for it in d.get("items") or [] if it.get("src") in got], got, d.get("results") or []) if d.get("fetched") else ([], {}, [])


def main():
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())   # 인코딩 키를 넣었어도 디코딩 키로 맞춘다
    if not key: raise SystemExit("APPLYHOME_API_KEY가 없습니다(저장소 Settings → Secrets and variables → Actions)")
    now = datetime.datetime.now(KST); today, stamp = now.date(), now.strftime("%Y-%m-%dT%H:%M+09:00")
    since = today - datetime.timedelta(days=WINDOW_DAYS)
    cut = min(today - datetime.timedelta(days=KEEP_AFTER_DAYS), today.replace(day=1)).isoformat()
    old, old_got, old_results = load_old()
    items, got, lh_down, ended = [], {}, False, []
    for src in list(APPLYHOME_OPS) + list(LH_TYPES):
        err = "앞에서 LH에 닿지 못해 건너뜀" if src in LH_TYPES and lh_down else ""
        for attempt in range(0 if err else 2):
            try:
                rows = fetch_lh(src, since, today, key) if src in LH_TYPES else fetch_applyhome(src, today - datetime.timedelta(days=RESULT_DAYS) if src in RESULT_OPS else since, key)
                if not rows and src in REQUIRED: raise Failed("0건")
                err = ""; break
            except Failed as e:
                err = str(e)
                if attempt == 0: time.sleep(5)
        if err:
            if src in REQUIRED: raise SystemExit(f"{src}: 받지 못함 ({err}). 자료를 바꾸지 않습니다")
            if src in LH_TYPES: lh_down = True
            kept = [it for it in old if it["src"] == src]
            if src in old_got: got[src] = old_got[src]
            items += kept
            print(f"{src}: 받지 못함 ({err}), 지난 자료 {len(kept)}건을 그대로 둠")
        else:
            got[src] = stamp
            new = [item(x, src) for x in rows]
            items += new   # 달력에 넣을 것은 아래에서 since로 다시 거른다(아파트·무순위는 결과를 보려고 더 오래된 공고까지 받음)
            if src in RESULT_OPS: ended += [it for it in new if it["name"]]
            print(f"{src}: {len(rows)}건" + (f", 1순위 접수일이 있는 공고 {sum(bool(it['r1']) for it in new)}건" if src == "apt" else ""))
            if src == "apt" and not any(it["r1"] for it in new): print("::warning::APT 공고에 순위별 접수일이 하나도 없습니다. 응답 칸 이름(GNRL_RNK1_…_RCPTDE)이 바뀌었는지 보세요")
    seen, uniq = set(), []
    for it in items:
        ds = dates(it)
        if not it["name"] or not ds or ds[-1] < cut or (it["notice"] and it["notice"] < since.isoformat()): continue
        if (it["src"], it["id"]) in seen: continue
        seen.add((it["src"], it["id"])); uniq.append(it)
    uniq.sort(key=first_day)
    if not uniq: raise SystemExit("쓸 수 있는 공고가 한 건도 없음 — 자료를 바꾸지 않습니다")
    results = fetch_results(ended, old_results, today, key)   # 경쟁률 서비스는 활용신청이 따로라 없어도 달력은 그대로 나간다
    if results is not None: got["cmpet"] = stamp
    else:
        results = old_results
        if "cmpet" in old_got: got["cmpet"] = old_got["cmpet"]
    out = {"fetched": stamp, "since": since.isoformat(), "got": got, "items": uniq, "results": results}
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f: f.write(json.dumps(out, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    os.replace(tmp, OUT)
    print(f"저장: {len(uniq)}건, 모집공고 {since.isoformat()} 이후, {stamp} 기준")
    if os.environ.get("GITHUB_ACTIONS") == "true":   # 달마다 일정 글을 쓸 때 이 줄들을 실행 기록에서 읽는다(공개 자료, 키 없음). 저장소에는 남기지 않는다
        print("::group::받은 분양·청약 일정")
        print("APPLYHOME-META " + json.dumps({k: out[k] for k in ("fetched", "since", "got")}, ensure_ascii=False))
        for it in uniq: print("APPLYHOME " + json.dumps(it, ensure_ascii=False, sort_keys=True))
        for r in results: print("APPLYHOME-RESULT " + json.dumps(r, ensure_ascii=False, sort_keys=True))
        print("::endgroup::")


if __name__ == "__main__":
    main()
