#!/usr/bin/env python3
"""분양·청약 일정 자료 받기 (2026-12-22).

공공데이터포털의 세 서비스에서 최근 공고를 받아 tools/data/applyhome.json으로 정리한다.
빌드(pages_schedule.py·pages_results.py)가 이 파일로 subscription-schedule.html, 홈의 「다가오는 분양·청약 일정」, subscription-results.html을 그린다.
  1. 「한국부동산원_청약홈 분양정보 조회 서비스」(api.odcloud.kr) — APT, 무순위·잔여세대, 임의공급, 오피스텔·도시형·민간임대, 공공지원 민간임대
  2. 「한국토지주택공사_분양임대공고문 조회 서비스」(apis.data.go.kr) — LH 토지(01)·상가(22)·임대주택(06)
     「한국토지주택공사_분양임대공고별 상세정보 조회 서비스」(같은 곳, 활용신청 따로) — 공고마다 신청·서류·개찰·추첨·발표·계약 날짜. 한 건씩 물어야 해서 받은 것은 다시 쓴다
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
import concurrent.futures, datetime, http.client, json, os, re, time, urllib.error, urllib.parse, urllib.request

APPLYHOME_API = "https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/"
RESULT_API = "https://api.odcloud.kr/api/ApplyhomeInfoCmpetRtSvc/v1/"
RESULT_OPS = {"apt": "getAPTLttotPblancCmpet", "remndr": "getRemndrLttotPblancCmpet"}   # 경쟁률. 공고 하나씩만 물을 수 있다
SCORE_OP = "getAptLttotPblancScore"   # 가점제 당첨자의 최저·최고·평균 가점. 당첨자 발표 뒤에 나온다
LH_API = "https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1"
# 자료 이름 → (오퍼레이션, 모집공고일 조건 형식). 민간임대·임의공급만 YYYYMMDD를 받고, 형식이 틀리면 오류 없이 0건이 온다
APPLYHOME_OPS = {"apt": ("getAPTLttotPblancDetail", "%Y-%m-%d"), "remndr": ("getRemndrLttotPblancDetail", "%Y-%m-%d"),
                 "opt": ("getOPTLttotPblancDetail", "%Y%m%d"), "ofc": ("getUrbtyOfctlLttotPblancDetail", "%Y-%m-%d"),
                 "pvt": ("getPblPvtRentLttotPblancDetail", "%Y%m%d")}
LH_DETAIL_API = "https://apis.data.go.kr/B552555/lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1"
LH_ASK = ("SPL_INF_TP_CD", "CCR_CNNT_SYS_DS_CD", "PAN_ID", "UPP_AIS_TP_CD", "AIS_TP_CD")   # 상세를 물을 때 목록에서 그대로 옮겨 넣는 칸
LH_TYPES = {"lh01": ("01", "토지"), "lh22": ("22", "상가"), "lh06": ("06", "LH 임대")}   # LH 분양주택(05)·신혼희망타운(39)은 청약홈 공고와 겹쳐 받지 않는다
REQUIRED = ("apt", "remndr")   # 두 달 넘게 0건일 수 없는 표. 청약홈은 가끔 표 하나를 통째로 비워 보내므로 0건도 실패로 본다
WINDOW_DAYS = 75      # 달력에 넣을 공고: 모집공고일이 이 날수 안
RESULT_DAYS = 120     # 경쟁률·당첨 가점을 볼 공고: 모집공고일이 이 날수 안
RESULT_SETTLE_DAYS = 10   # 당첨자 발표 뒤 이 날수가 지나면 결과가 굳은 것으로 보고 다시 묻지 않는다
SCORE_WAIT_DAYS = 30  # 당첨 가점이 비어 있는 단지는 발표 뒤 이 날수까지 다시 물어본다(국민주택처럼 가점이 없는 단지가 있어 끝을 둔다)
LH_SECONDS, LH_WORKERS = 200, 6   # LH 상세를 묻는 데 쓰는 시간과 한꺼번에 묻는 수. 넘으면 나머지는 다음 배포 때 받는다(LH가 연결을 자주 끊어 서두르지 않는다)
DROPPED = ("RemoteDisconnected", "ConnectionResetError", "IncompleteRead", "SSLEOFError")   # LH가 받다가 끊은 것. 몇 초 뒤 다시 물으면 대개 된다
LH_TRIES = 5           # LH 목록을 끊겼을 때 다시 묻는 수. 서버에 아예 닿지 않는 것(시간 초과)은 두 번만 묻는다
LH_FRESH_HOURS = 8     # LH를 못 받았고 지난 자료도 이보다 오래됐으면 배포가 끝난 뒤 다른 서버에서 다시 돈다(pages.yml의 again)
LH_AGAIN_DAYS = 3     # 마감 전 공고의 상세는 이 날수가 지나면 다시 묻는다(정정 공고가 새 번호로 올라오지 않는 때)
LH_FAR_DAYS, LH_CONTRACT_DAYS = 400, 45   # 이보다 먼 날짜(9999.12.31)와 긴 계약 기간(예비입주자 유효기간 1년)은 일정으로 보지 않는다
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


def get(url, headers=None, wait=40):
    req = urllib.request.Request(url, headers={"Accept": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=wait) as r: raw = r.read()
    except urllib.error.HTTPError as e:
        raise Failed(f"HTTP {e.code}") from None
    except (OSError, ValueError, http.client.HTTPException) as e:   # 중간에 끊긴 응답(IncompleteRead)은 OSError가 아니다. 주소에 키가 들어 있을 수 있어 예외 원문은 찍지 않는다
        why = getattr(e, "reason", None)   # URLError는 속에 든 까닭(시간 초과인지 끊긴 것인지)을 봐야 다시 물을지 정할 수 있다
        raise Failed(type(why if isinstance(why, Exception) else e).__name__) from None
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
        if page == 1 and not data: print(f"{url.rsplit('/', 1)[-1]}: 조건에 맞는 것 {num(d.get('matchCount'))}건, 표 전체 {num(d.get('totalCount'))}건")   # 0건이 표가 빈 것인지 조건이 안 맞는 것인지 기록에 남긴다
        if len(data) < APPLYHOME_PAGE or page * APPLYHOME_PAGE >= total: return out
        page += 1
        if page > MAX_PAGES: raise Failed("쪽 수가 너무 많음")


def fetch_applyhome(src, since, key):
    op, fmt = APPLYHOME_OPS[src]
    return odcloud(APPLYHOME_API + op, {"RCRIT_PBLANC_DE::GTE": since.strftime(fmt)}, key)


def lh_box(d):
    """LH 응답은 [{"dsSch": …}, {"resHeader": …, "dsList": …}] 꼴의 배열이라 한 묶음으로 합친다"""
    box = {}
    for part in d if isinstance(d, list) else [d]:
        if isinstance(part, dict): box.update(part)
    head = box.get("resHeader") or [{}]
    code = str((head[0] if isinstance(head, list) else head).get("SS_CODE"))
    if code != "Y": raise Failed("SS_CODE " + re.sub(r"\W", "", code)[:10])
    return box


def fetch_lh(src, since, today, key):
    """LH 공고 목록. 포털 설명표의 날짜 이름(PAN_NT_ST_DT·CLSG_DT)과 달리 실제로 걸리는 이름은 PAN_ST_DT·PAN_ED_DT이고,
    조건이 안 걸리면 오류 없이 최근 두 달이 온다. 두 달 치라도 쓸 수 있어 막지는 않고 아래에서 게시일로 거른다."""
    out = []
    for page in range(1, MAX_PAGES + 1):
        q = {"ServiceKey": key, "PG_SZ": LH_PAGE, "PAGE": page, "UPP_AIS_TP_CD": LH_TYPES[src][0],
             "PAN_ST_DT": since.strftime("%Y%m%d"), "PAN_ED_DT": today.strftime("%Y%m%d")}
        box = lh_box(get(LH_API + "?" + urllib.parse.urlencode(q)))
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


LH_DAY = re.compile(r"(?<!\d)(\d{4})[-.]?(\d{2})[-.]?(\d{2})(?!\d)")
LH_TIME = re.compile(r"(?<!\d)(\d{1,2}):(\d{2})")
def lh_days(v):
    """글자 속 날짜를 모두. 「2027.01.05 10:00 ~ 2027.01.06 15:00」「일정: 2026.12.28 (10:00~16:00)」「20270120」이 섞여 온다"""
    out = []
    for m in LH_DAY.finditer(str(v or "")):
        try: out.append(datetime.date(*map(int, m.groups())).isoformat())
        except ValueError: pass
    return out


def lh_times(v): return [f"{int(h):02d}:{m}" for h, m in LH_TIME.findall(str(v or "")) if int(h) < 24 and int(m) < 60]


def lh_rental_time(t, start):
    """LH 임대는 신청 시간이 공고문보다 몇 분 넉넉하게 적혀 온다(공고문 오후 5시, 자료 17:10. 2026-12-26 공고문과 견줌). 공고문대로 정각에 맞춘다"""
    h, m = map(int, t.split(":"))
    if start: return f"{h + 1:02d}:00" if m >= 50 and h < 23 else t
    return f"{h:02d}:00" if 0 < m <= 15 else t


def lh_runs(pairs):
    """겹치거나 바로 다음 날로 이어지는 기간만 합친다. 떨어진 날을 한 기간으로 적으면 아무 일도 없는 날이 「오늘 발표」가 된다"""
    out = []
    for a, b in sorted(pairs):
        if out and (datetime.date.fromisoformat(a) - datetime.date.fromisoformat(out[-1][1])).days <= 1: out[-1][1] = max(out[-1][1], b)
        else: out.append([a, b])
    return out


def lh_plan(src, box, it):
    """상세 응답 → 달력에 쓸 일정. 신청일 끝이 목록의 공고 마감일과 맞을 때만 믿는다(2026-12 공고 308건이 모두 맞았음)"""
    got = [(k, x) for k in ("dsSplScdl", "dsSplScdl01", "dsSplScdl02") for x in box.get(k) or [] if isinstance(x, dict)]
    if not got or not it["close"]: return {}
    lo = datetime.date.fromisoformat(it["notice"] or it["close"]); far = (max(lo, datetime.date.fromisoformat(it["close"])) + datetime.timedelta(days=LH_FAR_DAYS)).isoformat()
    ok = lambda ds: [d for d in ds if "2020" < d <= far]
    recs, steps, wins, deals = [], {}, [], []
    def step(name, *vals):   # 이름마다 기간과 시간을 모은다. 단지·회차마다 날이 다르면 떨어진 기간을 따로 둔다
        ds = ok([d for v in vals for d in lh_days(v)])
        if ds: s = steps.setdefault(name, [set(), set()]); s[0].add((min(ds), max(ds))); s[1].update([t for v in vals for t in lh_times(v)][:1] or [""])
    for k, x in got:
        when = next((x[c] for c in ("ACP_DTTM", "RQS_DTTM", "RQS_SCD_3", "RQS_SCD") if lh_days(x.get(c))), "") or f'{x.get("ACP_ST_DTTM") or ""} ~ {x.get("ACP_ED_DTTM") or ""}'
        if not lh_days(when): when = f'{x.get("SBSC_ACP_ST_DT") or ""} ~ {x.get("SBSC_ACP_CLSG_DT") or ""}'
        ds, ts = ok(lh_days(when)), lh_times(when)
        if not ds: continue
        ts = [ts[0], ts[-1]] if len(ts) > 1 else []
        if ts and src == "lh06": ts = [lh_rental_time(ts[0], True), lh_rental_time(ts[1], False)]
        recs.append((min(ds), max(ds), ts, text(x.get("TOY") or x.get("RNK"), 2)))
        papers = x.get("PPR_ACP_ST_DT") or x.get("PZWR_PPR_SBM_ST_DT"), x.get("PPR_ACP_CLSG_DT") or x.get("PZWR_PPR_SBM_ED_DT")
        told, won = lh_days(x.get("PPR_SBM_OPE_ANC_DT")), lh_days(x.get("PZWR_ANC_DT"))
        if not (told and won and told[0] >= won[0]): step("서류 대상 발표", x.get("PPR_SBM_OPE_ANC_DT"))   # 당첨자 발표보다 늦으면 잘못 적힌 자료. 서류를 신청 때 같이 받는 공고는 서류 접수보다 늦는 것이 맞다
        step("서류 접수", *papers)
        step("입찰보증금 마감", f'{x.get("GMY_PYM_CLSG_SCD") or ""} {x.get("GMY_PYM_CLSG_HR") or ""}')
        step("추첨", x.get("LTR_DTTM"))
        step("개찰", x.get("OPB_DTTM") or f'{x.get("OPB_ST_SCD") or ""} {x.get("OPB_ST_HR") or ""}')
        step("결과 발표", x.get("OPB_RSL_NT_DTTM") or x.get("OPB_ED_SCD_2"))
        wins += ok(lh_days(x.get("PZWR_ANC_DT")) + lh_days(x.get("PZWR_NT_DTTM")))
        c = lh_days(x.get("CTRT_ST_DT")) + lh_days(x.get("CTRT_ED_DT"))
        if c and c == ok(c): deals.append(c)   # 끝이 9999년인 것은 예비입주자 유효기간이라 시작일도 계약일이 아니다
    if not recs: return {}
    b, e = min(r[0] for r in recs), max(r[1] for r in recs)
    if abs((datetime.date.fromisoformat(e) - datetime.date.fromisoformat(it["close"])).days) > 3: return {}
    out = {"rcpt": [b, e], "plan": {}}
    spans = sorted({(r[0], r[1]) for r in recs})
    # 입찰은 회차마다, 토지는 순위마다 날이 다르면 나눠 적는다. 임대는 단지마다 다른 것이라 처음과 끝만 적고 그렇다고 알린다
    runs, one_day = lh_runs(spans), all(x == y for x, y in spans)
    if src != "lh06" and len(spans) > 1:
        unit, seen = "회차" if any(k == "dsSplScdl" for k, _ in got) else "순위", {}
        for r in recs: seen.setdefault((r[3], r[0], r[1]), None)
        out["plan"]["rcpts"] = [[f"{n}{unit} 신청" if n.isdigit() else "신청", x, y] for n, x, y in sorted(seen, key=lambda z: (z[1], z[0]))][:4]
    elif len(spans) > 1:
        out["plan"]["vary"] = True
        if len(runs) > 1: out["plan"]["rcpts"] = [["신청", x, y] for x, y in runs]
    # 시각은 첫날 시작하는 줄과 마지막 날 끝나는 줄에서만 뽑는다. 단지마다 다르면 적지 않는다(늦은 시각을 적으면 신청을 놓친다)
    # 하루씩만 받더라도 시각이 빠진 줄이 섞여 있으면 날마다 같다고 보지 않는다(청약 달력이 캘린더 일정의 시각으로 쓴다)
    same = one_day and all(r[2] for r in recs)
    if same: hours = {tuple(r[2]) for r in recs}
    else: hours = {(x, y) for x in {r[2][0] for r in recs if r[2] and r[0] == b} for y in {r[2][1] for r in recs if r[2] and r[1] == e}}
    if len(hours) == 1: out["plan"]["time"] = [*hours.pop(), same]   # 셋째: 날마다 같은 시간인지(하루짜리)
    out["plan"]["steps"] = sorted(([n, x, y, next(iter(t)) if len(t) == 1 else ""] for n, (d, t) in steps.items() for x, y in lh_runs(d) if x >= b), key=lambda s: (s[1], s[3], s[0]))
    wins = sorted({w for w in wins if w >= b})
    if wins:
        out["winner"] = wins[0]
        if len(wins) > 1: out["plan"]["win"] = wins   # 단지마다 발표일이 다른 공고
    if src == "lh06" and (len(wins) > 1 or len({s[0] for s in out["plan"]["steps"]}) < len(out["plan"]["steps"])): out["plan"]["vary"] = True
    deals = [v for v in deals if v[0] >= b]
    if deals:
        x, y = min(v[0] for v in deals), max(v[-1] for v in deals)
        if 0 <= (datetime.date.fromisoformat(y) - datetime.date.fromisoformat(x)).days <= LH_CONTRACT_DAYS: out["contract"] = [x, y]
    return out


def same_notice(a, b): return all(a.get(k) == b.get(k) for k in ("id", "name", "notice", "close"))


def lh_details(new, raw, old, done, today, key):
    """LH 공고마다 상세 일정을 채운다. 지난번에 받은 것을 먼저 옮기고, 처음 보는 공고와 마감 전 공고부터 시간이 되는 만큼 묻는다"""
    prev, ask, t0 = {it["id"]: it for it in old if it.get("asked")}, [], time.monotonic()
    for it, x in zip(new, raw):
        if it["id"] in done: continue   # 물어보고 달력에 넣지 않은 공고. 다시 물으면 남길 공고를 물을 시간만 쓴다
        was = prev.get(it["id"])
        if was and same_notice(was, it):
            it.update({k: was[k] for k in ("rcpt", "winner", "contract", "plan", "asked") if k in was})
            if it["close"] < today.isoformat() or (today - datetime.date.fromisoformat(was["asked"])).days < LH_AGAIN_DAYS: continue
        ask.append((bool(it.get("asked")), it["close"] < today.isoformat(), it["close"], it["id"], it, x))
    ask.sort(key=lambda a: a[:4]); done, bad = 0, 0
    def one(a):
        if time.monotonic() - t0 > LH_SECONDS: return a[4], None, "시간"
        q = urllib.parse.urlencode({"ServiceKey": key, **{k: text(a[5].get(k), 30) for k in LH_ASK}})
        for i in range(3):
            try: return a[4], lh_box(get(LH_DETAIL_API + "?" + q, {"User-Agent": "Mozilla/5.0"}, 20)), ""
            except Failed as e:
                err = str(e)
                if "SERVICE" in err or err in ("HTTP 401", "HTTP 403"): break   # 활용신청 전이거나 열쇠가 다른 것이라 다시 물어도 같다
                time.sleep(1 + i)
        return a[4], None, err
    errs = {}
    with concurrent.futures.ThreadPoolExecutor(LH_WORKERS) as ex:
        for it, box, err in ex.map(one, ask):
            if box is None: bad += 1; errs[err] = errs.get(err, 0) + 1; continue
            done += 1; it["asked"] = today.isoformat()
            got = lh_plan(it["src"], box, it)
            if got or not it.get("plan"): it.update({"rcpt": [], "winner": "", "contract": [], "plan": {}, **got})
    print(f"LH 상세: {len(new)}건 가운데 {done}건 새로 받음, 못 받음 {bad}건{' ' + str(errs) if errs else ''}, 신청일을 아는 공고 {sum(bool(it['rcpt']) for it in new)}건, {time.monotonic() - t0:.0f}초")


LH_FIXED = re.compile(r"^(\s*(\[[^\]]*(정정|취소)[^\]]*\]|\([^)]*정정[^)]*\)))+")   # 「[정정공고](11/17 정정) 밀양부북 …」까지
def lh_latest(items):
    """정정 공고는 처음 공고를 두고 새 번호로 또 올라온다. 이름과 마감일이 같으면 나중 것만 남기고, 취소한 공고는 처음 공고까지 뺀다"""
    best, gone = {}, set()
    for it in items:
        if it["src"] not in LH_TYPES: continue
        head = LH_FIXED.match(it["name"]); k = (it["src"], re.sub(r"\s+", "", it["name"][head.end():] if head else it["name"]), it["close"])
        if head and "취소" in head.group(0): gone.add(k)
        rank = (it["notice"], bool(head), it["id"])
        if k not in best or rank > best[k][0]: best[k] = (rank, it["id"])
    keep = {v[1] for k, v in best.items() if k not in gone}
    return [it for it in items if it["src"] not in LH_TYPES or it["id"] in keep]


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
    ds = [it["notice"], it["winner"], it.get("close", "")] + it["rcpt"] + it["special"] + it["general"] + it["contract"] + [d for s in (it.get("plan") or {}).get("steps", []) for d in s[1:3]]
    for r in (it["r1"], it["r2"]):
        for v in r.values(): ds += v
    return sorted(d for d in ds if d)


def first_day(it):
    return ((it["rcpt"] or it["special"] or it["general"] or [it.get("close") or it["notice"]])[0], it["name"], it["src"], it["id"])


def load_old():
    """지난번에 받은 자료. 못 받은 종류를 채우는 데 쓴다"""
    try: d = json.load(open(OUT, encoding="utf-8"))
    except (OSError, ValueError): return [], {}, [], set()
    got = d.get("got") or {}
    return ([it for it in d.get("items") or [] if it.get("src") in got], got, d.get("results") or [], set(d.get("lh_done") or [])) if d.get("fetched") else ([], {}, [], set())


def main():
    key = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())   # 인코딩 키를 넣었어도 디코딩 키로 맞춘다
    if not key: raise SystemExit("APPLYHOME_API_KEY가 없습니다(저장소 Settings → Secrets and variables → Actions)")
    now = datetime.datetime.now(KST); today, stamp = now.date(), now.strftime("%Y-%m-%dT%H:%M+09:00")
    since = today - datetime.timedelta(days=WINDOW_DAYS)
    cut = min(today - datetime.timedelta(days=KEEP_AFTER_DAYS), today.replace(day=1)).isoformat()
    old, old_got, old_results, lh_done = load_old()
    items, got, lh_down, ended, listed, fresh, missed, refused, home_down = [], {}, False, [], set(), set(), [], False, False
    for src in list(APPLYHOME_OPS) + list(LH_TYPES):
        err = "앞에서 LH에 닿지 못해 건너뜀" if src in LH_TYPES and lh_down else ""
        tries = LH_TRIES if src in LH_TYPES else 2
        for attempt in range(0 if err else tries):
            try:
                rows = fetch_lh(src, since, today, key) if src in LH_TYPES else fetch_applyhome(src, today - datetime.timedelta(days=RESULT_DAYS) if src in RESULT_OPS else since, key)
                if not rows and (src in REQUIRED or home_down and src in APPLYHOME_OPS): raise Failed("0건")   # 아파트가 0건이면 청약홈 표가 통째로 빈 때라 다른 종류의 0건도 믿지 않는다
                err = ""; break
            except Failed as e:
                err = str(e)
                if attempt == tries - 1 or attempt and err not in DROPPED: break
                time.sleep(5 * (attempt + 1))
        if err:
            kept = [it for it in old if it["src"] == src]
            if src in REQUIRED and not kept: raise SystemExit(f"{src}: 받지 못함 ({err}). 자료를 바꾸지 않습니다")   # 청약홈이 잠깐 비어 와도(한국 시간 자정 무렵 0건이 온 적이 있음) LH는 새로 받는다
            if src in LH_TYPES:
                refused = refused or "SERVICE" in err or err in ("HTTP 401", "HTTP 403")
                if not refused: missed.append(src)
            if src in LH_TYPES and err not in DROPPED: lh_down = True   # 끊긴 것이면 다음 종류는 다시 물어본다
            if src in RESULT_OPS: home_down = True
            if src in old_got: got[src] = old_got[src]
            items += kept
            print(f"{src}: 받지 못함 ({err}), 지난 자료 {len(kept)}건을 그대로 둠")
        else:
            got[src] = stamp; fresh.add(src)
            new = [item(x, src) for x in rows]
            if src in LH_TYPES: lh_details(new, rows, [it for it in old if it["src"] == src], lh_done, today, key); listed |= {it["id"] for it in new}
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
    uniq = lh_latest(uniq)
    uniq.sort(key=first_day)
    # 배포가 끝난 뒤 다른 서버에서 다시 돌지(pages.yml의 again). 열쇠나 활용신청 때문이면 다시 돌아도 같다
    late = [src for src in missed if now - datetime.datetime.fromisoformat(got.get(src) or "2000-01-01T00:00+09:00") > datetime.timedelta(hours=LH_FRESH_HOURS)]
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f: f.write(f"lh={'missed' if late else 'ok'}\n")
    if not fresh: raise SystemExit("하나도 새로 받지 못함 — 자료를 바꾸지 않습니다")
    if not uniq: raise SystemExit("쓸 수 있는 공고가 한 건도 없음 — 자료를 바꾸지 않습니다")
    # 상세를 물었지만 달력에 넣지 않은 LH 공고(끝난 공고, 앞선 정정본). 번호만 적어 두고 다시 묻지 않는다. 목록에서 사라지면 지운다
    lh_done = (lh_done | {it["id"] for it in items if it.get("asked")}) - {it["id"] for it in uniq}
    if fresh >= set(LH_TYPES): lh_done &= listed
    # 끝난 단지 목록이 모자라면 경쟁률은 지난 자료를 그대로 둔다
    results = None if home_down else fetch_results(ended, old_results, today, key)   # 경쟁률 서비스는 활용신청이 따로라 없어도 달력은 그대로 나간다
    if results is not None: got["cmpet"] = stamp
    else:
        results = old_results
        if "cmpet" in old_got: got["cmpet"] = old_got["cmpet"]
    out = {"fetched": stamp, "since": since.isoformat(), "got": got, "items": uniq, "results": results, "lh_done": sorted(lh_done)}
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
