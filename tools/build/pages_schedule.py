# 청약 달력 — tools/data/applyhome.json(청약홈 분양정보와 LH 공고)을 접수 시작일 순서로 그린다 (2026-12-22).
# 종류는 탭 다섯(CATS)으로 나눈다. LH 공고(상가·토지·LH 임대)의 신청·추첨·개찰·계약 날짜는 상세 자료(it["plan"])에서 오고,
# 상세에 날짜가 없는 공고(수의계약 등)와 아직 묻지 못한 공고만 공고 마감일에 놓는다(2026-12-27).
# 빌드는 날짜순으로만 놓는다. 「접수 중」「D-3」처럼 오늘에 따라 바뀌는 구분은 js/subscription-schedule.js가 방문자 화면에서 한다
# (빌드한 날에 따라 결과가 달라지면 멱등이 깨지고, 하루 한 번 새로 받는 사이에도 날짜는 넘어간다).
# 자료는 바깥에서 온 것이라 글자는 모두 esc()를 거친다. 링크는 받을 때 청약홈·LH 주소만 남긴 것이다.
import datetime, glob, hashlib, html, os
from site_core import *

MAIN_REGIONS = ["서울", "경기", "인천"]   # 나머지 시·도는 화면에서 「그 외 지역」으로 묶는다(운영자 결정 2026-12-22: 「지방」이라고 쓰지 않는다)
REGIONS = ["서울", "경기", "인천", "강원", "대전", "세종", "충남", "충북", "광주", "전남", "광주·전남", "전북", "부산", "대구", "울산", "경남", "경북", "제주", "전국"]   # LH는 광주와 전남을 하나로 묶어 준다
# 탭: 이름표, 탭 이름, 달력 제목, 그 안의 종류
CATS = [("apt", "아파트", "아파트 청약", ["민영", "국민", "신혼희망타운"]),
        ("offi", "오피스텔·도시형", "오피스텔·도시형 청약", ["오피스텔", "도시형생활주택", "생활숙박시설"]),
        ("remn", "무순위·잔여세대", "무순위·잔여세대 청약", ["무순위·잔여", "임의공급", "계약취소 재공급"]),
        ("rent", "임대주택", "임대주택 모집", ["민간임대", "공공지원 민간임대", "LH 임대"]),
        ("land", "상가·토지", "상가·토지 공고", ["토지", "상가"])]
KIND_CAT = {k: c[0] for c in CATS for k in c[3]}
def cat_of(it): return KIND_CAT.get(it["kind"], "apt")
def is_lh(it): return bool(it.get("close"))
def close_only(it): return is_lh(it) and not it["rcpt"]   # 신청일을 모르는 LH 공고
WEEK = "월화수목금토일"
APPLYHOME_HOME = "https://www.applyhome.co.kr/"
LH_HOME = "https://apply.lh.or.kr/"
esc = lambda s: html.escape(str(s), quote=True)

def _d(s): return datetime.date.fromisoformat(s)
def day_short(s): d = _d(s); return f"{d.month}/{d.day}({WEEK[d.weekday()]})"
def day_long(s): d = _d(s); return f"{d.year}년 {d.month}월 {d.day}일 ({WEEK[d.weekday()]})"
def day_year(s): d = _d(s); return f"{d.year}.{d.month}.{d.day}"
def span_text(v):   # 같은 달이면 뒤 날짜의 달을 뺀다(10/12(월)~14(수)). 폰 두 칸에 한 줄로 들어가게
    if (_d(v[1]) - _d(v[0])).days > 180: return day_year(v[0]) + "~<wbr>" + day_year(v[1])   # 한 해 가까이 받는 상시 모집은 연도까지 적는다
    if v[0] == v[1]: return day_short(v[0])
    return day_short(v[0]) + "~<wbr>" + (day_short(v[1]).split("/", 1)[1] if v[0][:7] == v[1][:7] else day_short(v[1]))

def _rank_rows(label, r):
    """1순위·2순위 줄. 청약홈은 해당지역·기타경기·기타지역 셋으로 나누는데 날짜가 같은 것은 한 줄로 합친다"""
    if not r: return []
    if len({tuple(v) for v in r.values()}) == 1: return [(label, next(iter(r.values())))]
    if r.get("gg") and r.get("gg") == r.get("etc"): r = {k: v for k, v in r.items() if k != "gg"}
    names = {"local": "해당지역", "gg": "기타경기", "etc": "기타지역"}
    return [(f"{label} {names[k]}", r[k]) for k in ("local", "gg", "etc") if r.get(k)]

def receipt_rows(it):
    if is_lh(it):
        if close_only(it): return [("공고 마감", [it["close"]] * 2)]
        return [(n, [b, e]) for n, b, e in (it.get("plan") or {}).get("rcpts") or [["신청", *it["rcpt"]]]]
    rows = [("특별공급", it["special"])] if it["special"] else []
    rows += _rank_rows("1순위", it["r1"]) + _rank_rows("2순위", it["r2"])
    if it["general"]: rows.append(("일반공급", it["general"]))
    if not rows and it["rcpt"]: rows = [("접수", it["rcpt"])]
    return rows

def after_rows(it):
    """접수 뒤의 일정. LH는 서류·개찰·추첨이 더 있어 날짜순으로 놓는다"""
    plan = it.get("plan") or {}
    rows = [(n + (f" {t}" if t else ""), [b, e]) for n, b, e, t in plan.get("steps") or []]
    rows += [("당첨자 발표", [d, d]) for d in win_days(it)]   # LH 임대는 단지마다 발표일이 다르기도 하다
    if it["contract"]: rows.append(("계약", it["contract"]))
    return sorted(rows, key=lambda r: r[1][0]) if plan else rows

def win_days(it): return (it.get("plan") or {}).get("win") or [d for d in [it["winner"]] if d]

def lh_meta(it):
    plan, out = it.get("plan") or {}, []
    if plan.get("time"):
        a, b, same = plan["time"]
        out.append(f"신청&nbsp;시간&nbsp;{esc(a)}~{esc(b)}" if same or it["rcpt"][0] == it["rcpt"][1] else f"신청&nbsp;첫날&nbsp;{esc(a)}부터 마지막&nbsp;날&nbsp;{esc(b)}까지")
    if plan.get("vary"): out.append("단지나&nbsp;대상마다 날짜가&nbsp;다름")
    return out

def unit(it): return "실" if it["kind"] in ("오피스텔", "생활숙박시설") else "세대"

# ---------------- 「캘린더에 넣기」 (2027-01-02) ----------------
# 남은 접수일과 발표일을 방문자의 캘린더에 넣는 단추. 빌드는 카드에 표시만 붙이고(공고 번호 data-n, 접수 시각 data-t, 날짜가 다른 공고 data-vary, 줄의 표 data-k)
# 줄마다 일정 파일 cal/<공고 번호>-<줄의 표>.ics를 만든다. 단추와 펼치는 칸은 js/cal-add.js가 방문한 날을 보고 만든다.
# 제목과 설명은 구글 주소(js/cal-add.js)와 파일(여기)이 같아야 하니 한쪽을 고치면 다른 쪽도 고칠 것(verify가 견준다)
CAL_ADD = True   # False로 바꾸고 빌드하면 단추, 표시, 파일이 모두 사라진다
CAL_TABS = ("apt", "offi", "remn", "rent")   # 상가·토지는 넣지 않는다
# 청약홈으로만 받는 종류의 접수 시각. 국민·신혼희망타운·임대는 LH청약플러스로 받는 곳이 있어 시각이 다르다. LH 자료에 날마다 같은 신청 시간이 있을 때만 그 시각을 쓴다
CAL_HOURS, CAL_HOUR_KINDS = ("09:00", "17:30"), ("민영", "오피스텔", "도시형생활주택", "생활숙박시설", "무순위·잔여", "임의공급", "계약취소 재공급")
# 단지나 대상마다 날짜가 다른 LH 임대(plan.vary). 신청 기간이 여러 곳의 날을 합친 처음과 끝이라 마감하는 날이 내 날이 아닐 수 있다. 펼친 칸과 일정 설명에 이 말을 넣고 제목 끝에도 날짜를 확인하라고 적는다
CAL_VARY = "단지나 대상마다 날짜가 다릅니다. 내 날짜는 공고에서 확인하세요."
def cal_vary(it): return bool((it.get("plan") or {}).get("vary"))
def cal_ask(vary, hours):
    """제목 끝에 붙이는 말. 시각을 모르는 일정은 오전 9시부터 30분으로 넣는다"""
    return "" if hours and not vary else f" ({'시각은' if not vary else '날짜는' if hours else '날짜와 시각은'} 공고 확인)"
WIN = "당첨자 발표"
CAL_KEYS = {"특별공급": "sp", "일반공급": "gen", "접수": "rc", "신청": "rc", WIN: "win",
            **{f"{n}순위{t}": f"r{n}{k}" for n in (1, 2) for t, k in (("", ""), (" 해당지역", "-local"), (" 기타경기", "-gg"), (" 기타지역", "-etc"))}}

def cal_id(it):
    """주소와 파일 이름에 쓰는 공고 번호. 청약홈은 같은 번호가 두 번 적혀 오니(2026000608-2026000608) 한 번만 쓴다. 바깥 자료라 영문·숫자·줄표가 아닌 글자가 있으면 쓰지 않는다"""
    a, _, b = str(it["id"]).partition("-"); n = a if a == b else str(it["id"])
    return n if re.fullmatch(r"[A-Za-z0-9-]{1,40}", n) else ""

def cal_items(data):
    """단추를 붙일 공고 {공고 번호: 공고}. 같은 번호가 둘 이상에 붙어 오면 어느 공고인지 가릴 수 없어 모두 뺀다"""
    its = [(cal_id(it), it) for it in data["items"] if receipt_rows(it)] if CAL_ADD else []
    ns = [n for n, _ in its]
    return {n: it for n, it in its if n and ns.count(n) == 1 and cat_of(it) in CAL_TABS and not close_only(it)}

def cal_rows(it):
    """캘린더에 넣을 수 있는 줄 (표, 이름, [첫날, 마지막 날], 접수인지). 표는 일정의 UID에 들어가 날짜가 정정돼도 그대로다. 같은 이름이 또 나오면 -2, -3을 붙인다"""
    seen, out, had = {}, [], set()
    for n, v, rc in [(n, v, True) for n, v in receipt_rows(it)] + [(n, v, False) for n, v in after_rows(it) if n == WIN]:
        if (n, *v) in had: continue   # 이름과 날짜가 모두 같은 줄은 하나로
        had.add((n, *v))
        k = CAL_KEYS.get(n) or "n" + hashlib.sha1(n.encode()).hexdigest()[:6]
        seen[k] = seen.get(k, 0) + 1
        out.append((k + (f"-{seen[k]}" if seen[k] > 1 else ""), n, v, rc))
    return out

def cal_hours(it):
    """접수 시각 (시작, 끝). 모르면 None"""
    if it["kind"] in CAL_HOUR_KINDS: return CAL_HOURS
    t = (it.get("plan") or {}).get("time") or ["", "", False]
    return (t[0], t[1]) if t[2] and all(re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", x) for x in t[:2]) and t[0] < t[1] else None

def hm_text(t):   # 「오후 5시 30분」
    h, m = int(t[:2]), int(t[3:]); return f"{'오전' if h < 12 else '오후'} {h if h < 13 else h - 12}시" + (f" {m}분" if m else "")

def cal_clean(s): return re.sub(r"[\s\ufeff]+", " ", re.sub(r"[\x00-\x1f\x7f-\x9f\u2028\u2029]", " ", str(s))).strip()
def ics_text(s): return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
def ics_fold(line):
    """한 줄은 75바이트까지. 한글과 「\\\\n」이 중간에서 잘리지 않게 글자 단위로 접고, 이어지는 줄은 빈칸 하나로 시작한다"""
    out, cur, n = [], "", 0
    for ch in re.findall(r"\\.|.", line):
        b = len(ch.encode())
        if n + b > 75: out.append(cur); cur, n = " ", 1
        cur += ch; n += b
    return "\r\n".join(out + [cur])
def ics_utc(day, t): return (datetime.datetime.fromisoformat(f"{day}T{t}:00+09:00")).astimezone(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")

def cal_event(n, key, it, name, day, rc, end, at):
    """일정 하나의 .ics. at: 그 탭의 자료를 받은 시각"""
    hours, vary = cal_hours(it) if rc else None, cal_vary(it)
    word = "접수" if rc else "발표"; d = _d(at[:10])
    a, b = hours or ("09:00", "09:30")
    desc = ([CAL_VARY] if vary else []) + [f"{word} 시각: " + (f"{hm_text(a)}~{hm_text(b)}" if hours else "공고에서 확인하세요"), "공고: " + cal_clean(it["url"] or (LH_HOME if is_lh(it) else APPLYHOME_HOME)), "청약 달력: " + BASE + SCHEDULE_PAGE,
            f"{d.year}년 {d.month}월 {d.day}일에 받은 자료입니다. 정정될 수 있으니 공고를 다시 확인하세요."]
    # 알림 문구. 「곧」은 시각을 아는 접수에만 쓴다. 마감하는 날은 아침 9시부터라 「곧 마감」이 아니라 「오늘 마감」
    soon = (f"내일 {WIN}", f"오늘 {WIN}") if not rc else ("내일 청약 접수 마감", "오늘 청약 접수 마감") if end else ("내일 청약 접수", "곧 청약 접수" if hours and not vary else "오늘 청약 접수일")
    if vary: soon = tuple(x + cal_ask(True, True) for x in soon)
    title = f"[청약] {cal_clean(it['name'])} · {cal_clean(name)}{' 마감' if end else ''}{cal_ask(vary, hours)}"
    alarm = lambda when, text: ["BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:" + when, "DESCRIPTION:" + ics_text(text), "END:VALARM"]
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", f"PRODID:-//{BASE.split('/')[2]}//subscription-schedule//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT", f"UID:{n}-{key}@{BASE.split('/')[2]}",
             "DTSTAMP:" + ics_utc(at[:10], at[11:16]), "SEQUENCE:0", "DTSTART:" + ics_utc(day, a), "DTEND:" + ics_utc(day, b), "SUMMARY:" + ics_text(title), "DESCRIPTION:" + ics_text("\n".join(desc)), "URL:" + BASE + SCHEDULE_PAGE,
             *alarm("-P1D", soon[0]), *alarm("-PT30M", soon[1]), "END:VEVENT", "END:VCALENDAR"]
    return "".join(ics_fold(x) + "\r\n" for x in lines)

def tab_at(data, cat):
    """그 탭의 자료를 받은 시각. 청약홈과 LH가 섞인 탭은 먼저 받은 쪽"""
    return min(((data.get("got") or {}).get(it["src"], data["fetched"]) for it in data["items"] if receipt_rows(it) and cat_of(it) == cat), default=data["fetched"])

def cal_files(data=None):
    """{파일 이름: 내용}. 자료를 받은 날보다 앞선 날짜는 만들지 않는다. 며칠 받는 줄은 시작하는 날(표 그대로)과 마감하는 날(-end)로 둘"""
    data = data or APPLYHOME; out, ats = {}, {c: tab_at(data, c) for c in CAL_TABS}
    for n, it in cal_items(data).items():
        at = ats[cat_of(it)]
        for k, name, (b, e), rc in cal_rows(it):
            for key, day, end in [(k, b, False)] + ([(k + "-end", e, True)] if b != e else []):
                if day < at[:10]: continue
                f = f"{n}-{key}.ics"
                assert f not in out and re.fullmatch(r"[A-Za-z0-9-]+\.ics", f), f"일정 파일 이름이 겹치거나 쓸 수 없음: {f}"
                out[f] = cal_event(n, key, it, name, day, rc, end, at)
    return out

def write_cal_files():
    """cal/ 폴더를 새로 만든다. 끝난 공고의 파일은 남기지 않고, 넣을 것이 없으면 폴더도 두지 않는다"""
    files, d = cal_files(), os.path.join(ROOT, "cal")
    for p in glob.glob(os.path.join(d, "*.ics")): os.remove(p)
    if files: os.makedirs(d, exist_ok=True)
    elif os.path.isdir(d) and not os.listdir(d): os.rmdir(d)
    for f, t in files.items():
        with open(os.path.join(d, f), "wb") as o: o.write(t.encode())   # 줄 끝이 CRLF라 글자 그대로 쓴다
    if files: print(f"wrote cal/*.ics {len(files)}개")

def card(it, results=frozenset(), more="", to=None, cal=""):
    """more: 날짜 아래에 넣을 단지 목록(LH 임대·공공분양 쪽), to: 공고 링크를 바꿀 때의 (주소, 글자), cal: 「캘린더에 넣기」를 붙일 공고 번호(청약 달력에서만)"""
    rows = receipt_rows(it)
    start = min(v[0] for _, v in rows); rend = max(v[1] for _, v in rows)
    after = after_rows(it)
    end = max([rend] + [v[1] for _, v in after])
    before = [("정정 공고" if re.match(r"\s*\[[^\]]*정정", it["name"]) else "공고 게시", [it["notice"]] * 2)] if is_lh(it) and it["notice"] else []
    ks = {(n, *v): k for k, n, v, _ in cal_rows(it)} if cal else {}
    key = lambda n, v: f' data-k="{ks[n, *v]}"' if (n, *v) in ks else ""
    li = "".join(f'<li data-b="{v[0]}" data-e="{v[1]}"{r}{key(n, v)}><span>{esc(n)}</span><b>{day_year(v[0]) if not r and v[0] == it["notice"] and (_d(end) - _d(v[0])).days > 180 else span_text(v)}</b></li>' for r, g in (("", before), (" data-r", rows), ("", after)) for n, v in g)
    meta = ([esc(it["addr"])] if it["addr"] else []) + lh_meta(it)
    if it["units"]: meta.append(f'공급&nbsp;{it["units"]:,}{unit(it)}')
    if len(it["movein"]) == 6: meta.append(f'입주&nbsp;예정&nbsp;{it["movein"][:4]}년&nbsp;{int(it["movein"][4:])}월')
    flags = f'<span class="sch-flags">{" · ".join(esc(f) for f in it["flags"])}</span>' if it["flags"] else ""
    region = " ".join(r for r in it["region"].split() if r in REGIONS) or "기타"   # 마이홈 공고는 시·도가 둘 이상이기도 하다
    home, site = (LH_HOME, "LH청약플러스") if is_lh(it) else (APPLYHOME_HOME, "청약홈")
    if not is_lh(it) and it["id"] in results: flags += f'<a href="{RESULT_PAGE}#r-{re.sub(r"[^0-9]", "", it["id"].split("-")[0])}">경쟁률 보기</a>'
    url, label = (it["url"], ("LH" if is_lh(it) else site) + " 공고 보기") if it["url"] else (home, site + "에서 찾기")
    if to: url, label = to
    sub = f'<span>{esc(it["sub"])}</span>' if is_lh(it) and it["sub"] and it["sub"] != it["kind"] else ""
    return start, region, f'''<article class="sch" data-cat="{cat_of(it)}"{' data-close' if close_only(it) else ""}{f' data-n="{cal}"' if cal else ""}{f' data-t="{"-".join(cal_hours(it))}"' if cal and cal_hours(it) else ""}{' data-vary' if cal and cal_vary(it) else ""} data-region="{region}" data-kind="{esc(it["kind"])}" data-start="{start}" data-rend="{rend}" data-win="{" ".join(win_days(it))}" data-end="{end}">
          <p class="sch-tags"><span class="sch-state" hidden></span><span>{region.replace(" ", " · ")}</span><span>{esc(it["kind"])}</span>{sub}</p>
          <h4>{esc(it["name"])}</h4>
          <p class="sch-meta">{" · ".join(meta)}</p>
          <ul class="sch-dates">{li}</ul>{more}
          <p class="sch-foot">{flags}<a href="{esc(url)}" target="_blank" rel="noopener">{label}</a></p>
        </article>'''

def chips(id_, label, vals):
    b = "".join(f'<button type="button" class="chip{" active" if i == 0 else ""}" data-v="{v}" aria-pressed="{"true" if i == 0 else "false"}">{t}</button>' for i, (v, t) in enumerate(vals))
    return f'<div class="chips" id="{id_}" role="group" aria-label="{label}">{b}</div>'

def stamp_text(t):
    d = datetime.datetime.fromisoformat(t); return f"{d.year}년 {d.month}월 {d.day}일 {d.hour}시 {d.minute:02d}분"

def cat_tabs(data, items):
    """종류 탭. 공고가 하나도 없는 종류는 탭을 만들지 않는다(LH를 아직 못 받은 때 등). 자료 안내와 받은 날은 종류마다 달라 탭에 담아 둔다"""
    out = ""
    for c, name, title, _ in CATS:
        its = [it for it in items if cat_of(it) == c]
        if not its: continue
        at = tab_at(data, c)
        lh, ah = any(is_lh(it) for it in its), any(not is_lh(it) for it in its)
        src = " · ".join(n for n, on in (("청약홈 모집공고", ah), ("LH 공고", lh)) if on)
        hint = f"{src} {len(its)}건, {stamp_text(at)}에 받은 자료입니다. 그 뒤 바뀐 공고는 다음에 받을 때 반영됩니다."
        if lh: hint += " LH 공고 가운데 신청일이 자료에 없는 것은 공고 마감일에 표시했습니다. 신청 마감 시각은 공고문에서 한 번 더 확인하세요."
        first = not out
        out += f'<button type="button" class="chip{" active" if first else ""}" data-v="{c}" data-t="{title}" data-at="{at[:10]}" data-hint="{esc(hint)}" aria-pressed="{"true" if first else "false"}">{name}<span class="sch-n"></span></button>'
    return f'<div class="chips sch-cats" id="f-cat" role="group" aria-label="분양·청약 종류">{out}</div>'

def options(vals): return "".join(f'<option value="{v}">{t}</option>' for v, t in vals)

def lh_link(data, attr=""):
    """홈 일정 묶음과 달력 임대주택 탭에서 LH 임대 모집공고로 가는 줄(2026-12-29). LH 임대 공고가 없으면 넣지 않는다"""
    if not any(it["kind"] == "LH 임대" and receipt_rows(it) for it in data["items"]): return ""
    return f'''
      <p class="sch-more"{attr}><a href="{LH_PAGE}"><span><b>LH 임대 모집공고</b> <span class="m">국민임대·행복주택·매입임대를 유형별로</span></span></a></p>'''

def sale_link():
    """달력 무순위·잔여세대 탭에서 공공분양·잔여세대로 가는 줄(2026-12-29). 받은 공고가 없으면 넣지 않는다"""
    if not any(it["op"] == "sale" for it in MYHOME["items"]): return ""
    return f'''
      <p class="sch-more" id="sale-link" hidden><a href="{SALE_PAGE}"><span><b>공공분양·잔여세대</b> <span class="m">LH와 지방공사가 선착순으로 파는 집</span></span></a></p>'''

def schedule_list(data):
    """달력과 목록. 공고가 없으면(저장소에 든 빈 자료) 안내만 보인다. 달력 칸은 js가 이번 달로 그린다"""
    items = [it for it in data["items"] if receipt_rows(it)]
    if not items:
        return f'''
    <section class="card" id="sch-empty">
      <h2>이번 달 청약</h2>
      <p>청약 일정 자료를 아직 받지 못했습니다. 지금 접수하는 단지는 <a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈</a>에서 볼 수 있습니다.</p>
    </section>'''
    results = {r["id"] for r in data.get("results") or [] if r["types"]}   # 경쟁률이 나온 단지는 결과 쪽으로 잇는다
    cal = {id(it): n for n, it in cal_items(data).items()}
    cards = sorted((card(it, results, cal=cal.get(id(it), "")) for it in items), key=lambda c: c[0])   # 받은 순서(이름·번호)는 파이썬 정렬이 지켜 준다
    days = {}
    for start, _, h in cards: days.setdefault(start, []).append(h)
    groups = "".join(f'''
        <div class="sch-group" data-g="{d}"><h3>{day_long(d)}</h3>
        {"".join(hs)}</div>''' for d, hs in days.items())
    have_r = {r for _, r, _ in cards}; have_k = {it["kind"] for it in items}; kinds = [k for c in CATS for k in c[3] if k in have_k]
    others = [r for r in REGIONS + ["기타"] if r in have_r and r not in MAIN_REGIONS]
    region_chips = [("", "전체")] + [(r, r) for r in MAIN_REGIONS] + [("etc", "그 외 지역")]
    return f'''
    <section class="card" id="cal-card" aria-labelledby="cal-title">
      {cat_tabs(data, items)}
      <div class="cal-head">
        <button type="button" class="cal-nav" id="cal-prev" aria-label="이전 달">‹</button>
        <h2 id="cal-title" aria-live="polite">이번 달 청약</h2>
        <button type="button" class="cal-nav" id="cal-next" aria-label="다음 달">›</button>
      </div>
      <p class="notice" id="sch-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 올라온 공고는 빠져 있으니 <a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈</a>이나 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>에서 확인하세요.</p>
      {chips("f-region", "지역", region_chips)}{lh_link(data, ' id="lh-link" hidden')}{sale_link()}
      <div class="sch-filter">
        <div class="field" id="sido-field" hidden><label for="f-sido">시·도</label><select id="f-sido" autocomplete="off">{options([("", "그 외 지역 모두")] + [(r, r) for r in others])}</select></div>
        <div class="field" id="kind-field"><label for="f-kind">종류</label><select id="f-kind" autocomplete="off">{options([("", "모든 종류")] + [(k, k) for k in kinds])}</select></div>
        <div class="field" id="what-field"><label for="f-what">달력에 표시</label><select id="f-what" autocomplete="off">{options([("r", "청약 접수일"), ("w", "당첨자 발표일")])}</select></div>
      </div>
      <table class="cal"><thead><tr>{"".join(f'<th scope="col">{w}</th>' for w in "일월화수목금토")}</tr></thead><tbody id="cal-body"></tbody></table>
      <p class="cal-key" id="cal-key"><span class="s-sp">특별공급</span><span class="s-r1">1순위</span><span class="s-r2">2순위</span></p>
      <div class="cal-day" id="cal-day" aria-live="polite"></div>
      <p class="hint" id="cal-hint">{stamp_text(data["fetched"])}에 받은 자료입니다.</p>
    </section>
    <section class="card" aria-labelledby="sch-open-t">
      <h2 id="sch-open-t"><span id="open-h">접수 중 · 접수 예정</span> <span class="sch-n" id="n-open" role="status"></span></h2>
      {chips("f-view", "목록을 묶는 순서", [("day", "날짜별"), ("region", "지역별")])}
      <div id="sch-open">{groups}
      </div>
      <button type="button" class="btn btn-ghost sch-all" id="open-all" hidden></button>
      <p class="sch-none" id="none-open" hidden>고른 조건에 맞는 접수 일정이 없습니다. 위에서 지역이나 종류를 「전체」로 바꿔 보세요.</p>
    </section>
    <section class="card" id="sec-wait" aria-labelledby="sch-wait-t" hidden>
      <h2 id="sch-wait-t">당첨자 발표 · 계약 <span class="sch-n" id="n-wait"></span></h2>
      <p class="hint">접수는 끝났고 발표나 계약이 남은 공고입니다. 가까운 일정부터 놓았습니다.</p>
      <div id="sch-wait"></div>
      <button type="button" class="btn btn-ghost sch-all" id="wait-all" hidden></button>
    </section>
    <section class="card" id="sec-done" hidden>
      <details class="more-cards"><summary>지난 일정&nbsp;<span class="sch-n" id="n-done"></span></summary><div id="sch-done"></div></details>
    </section>'''

# 홈 「다가오는 분양·청약 일정」: 이름, 보이는 줄 수, 달력 탭, 종류. 넓은 화면은 넷을 두 칸씩 나란히, 폰은 탭으로 하나씩(js/home.js)
HOME_GROUPS = [("아파트", 5, CATS[0][3] + CATS[2][3]), ("토지", 5, ["토지"]), ("상가", 3, ["상가"]), ("오피스텔·도시형", 3, CATS[1][3])]
UPCOMING_KEEP = 3   # 보이는 줄 수의 몇 배를 넣어 둘지. js/home.js가 오늘 이후 것만 앞에서부터 보인다(며칠 못 받아도 채울 여유)
def home_upcoming(data=None):
    """홈 「다가오는 분양·청약 일정」. 자료를 받은 날 이후 접수를 시작하는(LH는 마감하는) 공고를 빠른 순서로. 없는 종류는 빼고, 하나도 없으면 묶음째 넣지 않는다"""
    data = data or APPLYHOME
    groups = []
    for name, show, kinds in HOME_GROUPS:
        ups = sorted(((min(v[0] for _, v in receipt_rows(it)), it) for it in data["items"] if it["kind"] in kinds and receipt_rows(it)), key=lambda x: x[0])
        ups = [(s, it) for s, it in ups if s >= data["fetched"][:10]][:show * UPCOMING_KEEP]
        li = ""
        for i, (s, it) in enumerate(ups):
            first = next(n for n, v in receipt_rows(it) if v[0] == s)
            region = it["region"] if it["region"] in REGIONS else "기타"
            what = it["sub"] if is_lh(it) and it["sub"] else it["kind"]
            meta = [region] + ([esc(what)] if what != name else []) + ([f'{it["units"]:,}{unit(it)}'] if it["units"] else [])
            li += f'''
          <li data-start="{s}"{" hidden" if i >= show else ""}><a href="{SCHEDULE_PAGE}#{cat_of(it)}/{s}"><span class="d">{day_short(s)}</span><span class="b"><span class="t">{esc(it["name"])}</span><span class="m">{" · ".join(meta)} · {(first + ("" if close_only(it) else " 시작")).replace(" ", "&nbsp;")}</span></span><span class="r"></span></a></li>'''
        if li: groups.append((name, show, li))
    if not groups: return ""
    tabs = f'''
      {chips("sch-home-tabs", "분양·청약 종류", [(str(i), g[0]) for i, g in enumerate(groups)])}''' if len(groups) > 1 else ""
    body = "".join(f'''
        <div class="sch-grp{" on" if i == 0 else ""}" data-show="{show}"><h3>{name}</h3><ul class="sch-up">{li}
        </ul></div>''' for i, (name, show, li) in enumerate(groups))
    return f'''
    <section class="sec sch-home" id="sch-home" aria-labelledby="sch-home-t">
      <div class="sec-head"><h2 id="sch-home-t">다가오는 <span style="white-space:nowrap">분양·청약</span> 일정</h2><span class="head-r"><a class="n" href="{SCHEDULE_PAGE}">달력 보기</a>{fold_btn("sch-home", "다가오는 분양·청약 일정")}</span></div>{tabs}{lh_link(data)}
      <div class="sch-grps{" one" if len(groups) == 1 else ""}">{body}
      </div>
    </section>'''

def how_to(data):
    # 단추·탭 쓰는 법(2026-12-27에 안내 글 guide-subscription-calendar에서 옮김). 자료가 비면 탭도 달력도 없어 내지 않는다
    if not data["items"]:
        return ""
    cal = '''
          <li><strong>캘린더에 넣기</strong>를 누르고 접수일이나 발표일을 하나 고르면 그 일정을 내 휴대폰이나 컴퓨터의 캘린더에 넣을 수 있습니다. 상가·토지에는 이 단추가 없습니다</li>''' if CAL_ADD else ""
    return f'''
    <section class="card">
      <h2>달력 보는 법</h2>
      <div class="prose">
        <ol>
          <li><strong>종류</strong>를 고릅니다. 공고가 없는 종류는 탭이 나오지 않습니다</li>
          <li><strong>지역</strong>을 고릅니다. 서울·경기·인천은 바로 고르고, 다른 곳은 「그 외 지역」을 누른 뒤 시·도를 고릅니다</li>
          <li><strong>날짜</strong>를 누르면 그날 접수하는 곳이 아래에 나옵니다. 아파트는 특별공급인지 1순위인지도 같이 보입니다</li>
          <li><strong>목록</strong>은 날짜별과 지역별로 바꿔 봅니다. 「공고 보기」를 누르면 청약홈이나 LH의 원래 공고가 열립니다</li>{cal}
        </ol>
        <p>「달력에 표시」를 「당첨자 발표일」로 바꾸면 발표일이 겹치는 단지가 한 칸에 모입니다. 접수 시각과 취소, 인증서처럼 넣는 날 막히기 쉬운 것은 <a href="guide-subscription-calendar.html">접수 전날부터 확인할 것</a>에 있습니다.</p>
      </div>
    </section>'''

def month_summary(data):
    """맨 위 요약. 자료를 받은 달에 접수일이 하루라도 든 아파트 수와 공급 세대수, 지역별 수, 무순위 공고 수를 센다.
    받는 스크립트가 이달 1일 뒤로 끝난 공고를 지우지 않고 두므로(fetch_applyhome의 cut) 이미 지난 접수까지 센 한 달치다. 세는 달은 빌드한 날이 아니라 받은 달"""
    ym, got = data["fetched"][:7], data.get("got") or {}
    m = int(ym[5:]); nm = m % 12 + 1; nxt = f"{int(ym[:4]) + (m == 12)}-{nm:02d}"
    its = [(it, [v for _, v in receipt_rows(it)]) for it in data["items"] if cat_of(it) in ("apt", "remn")]
    now = [it for it, vs in its if any(b[:7] <= ym <= e[:7] for b, e in vs)]
    apt, remn = [it for it in now if cat_of(it) == "apt"], [it for it in now if cat_of(it) == "remn"]
    if not now: return ""
    at = min(got.get(it["src"], data["fetched"]) for it, _ in its)
    zone = lambda it: it["region"] if it["region"] in MAIN_REGIONS else "그 외 지역"
    parts = [f"{r} {n}곳" for r in MAIN_REGIONS + ["그 외 지역"] for n in [sum(zone(it) == r for it in apt)] if n]
    units = sum(it["units"] or 0 for it in apt)
    out = f"{m}월에 접수하는 아파트는 {len(apt)}곳, 공급은 모두 {units:,}세대입니다({', '.join(parts)})." if apt else f"{m}월에 접수하는 아파트 공고는 아직 없습니다."
    if remn: out += f" 청약통장 없이 넣는 무순위·잔여세대 공고는 {len(remn)}건입니다."
    later = sum(min(v[0] for v in vs)[:7] == nxt for it, vs in its if cat_of(it) == "apt")
    if later: out += f" {nm}월에 접수를 시작하는 아파트는 지금까지 {later}곳이 나왔습니다."
    return f'''
      <p class="hero-body" id="sch-sum">{out} {stamp_text(at)}에 받은 공고로 셌고, 접수가 끝난 곳도 들어 있습니다.</p>'''

TWO_MONTHS_FROM = 20   # 받은 날이 이날 이후면 제목에 다음 달을 같이 적는다(2026-12-29 운영자가 고름)
def title_months(data):
    """제목에 적을 달. 「2026년 12월」, 20일부터는 「2026년 12월·2027년 1월」(같은 해면 「2026년 10월·11월」). 다음 달에 접수하는 공고가 아직 없으면 이번 달만(접수일을 몰라 공고 마감일에 놓은 LH 공고는 세지 않음)"""
    y, m, d = (int(x) for x in data["fetched"][:10].split("-")); now = f"{y}년 {m}월"
    ny, nm = (y + 1, 1) if m == 12 else (y, m + 1); nxt = f"{ny}-{nm:02d}"
    if d < TWO_MONTHS_FROM or not any(b[:7] <= nxt <= e[:7] for it in data["items"] if not close_only(it) for _, (b, e) in receipt_rows(it)): return now
    return f"{now}·{f'{ny}년 ' if ny != y else ''}{nm}월"

def schedule_page(data=None):
    data = data or APPLYHOME
    h1, summary = "청약 달력", ""
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == SCHEDULE_PAGE)
    if data["items"]:   # 「2026년 12월 청약 일정」으로 찾는 사람이 많아 제목·설명에 자료를 받은 달을 넣는다. 빌드한 날이 아니라 받은 날이라 멱등은 그대로
        ym = title_months(data)
        have = [c[1] for c in CATS if any(cat_of(it) == c[0] for it in data["items"] if receipt_rows(it))]
        title = f"{ym} 청약 일정 — {'·'.join(n.split('·')[0] if n != '상가·토지' else n for n in have)} 분양 달력"
        h1, summary = f"{ym} 청약 일정".replace("·", "·<wbr>"), month_summary(data)
        desc = f"{ym} 청약 일정을 달력으로 정리했습니다. {', '.join(have)} 공고를 날짜별로, 서울·경기·인천·그 외 지역별로 볼 수 있습니다. 특별공급·1순위·2순위 접수일과 당첨자 발표일도 나옵니다."
    related = ["subscription.html", "acquisition-tax.html", "dsr.html", "loan.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Schedule</p>
      <h1>{h1}</h1>
      <p class="hero-sub">아파트와 오피스텔, 임대주택, LH 상가와 토지까지 어느 날 어디가 접수하는지 날짜와 지역으로 골라 봅니다</p>{summary}
    </section>{schedule_list(data)}{INLINE_AD}{how_to(data)}
    <section class="card">
      <h2>종류마다 신청하는 법이 다릅니다</h2>
      <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">종류</th><th scope="col">누가, 어떻게 뽑나</th><th scope="col">달력에 놓은 날</th></tr></thead><tbody>
        <tr><th scope="row">아파트</th><td>청약통장이 있어야 하고 특별공급·1순위·2순위로 나눠 받습니다. 가점제와 추첨제로 뽑습니다</td><td>접수일</td></tr>
        <tr><th scope="row">오피스텔·도시형</th><td>청약통장이 필요 없고 대체로 만 19세 이상이면 추첨으로 뽑습니다</td><td>접수일</td></tr>
        <tr><th scope="row">무순위·잔여세대</th><td>청약통장이 필요 없는 추첨입니다. 무순위는 무주택자만 넣을 수 있습니다</td><td>접수일</td></tr>
        <tr><th scope="row">임대주택</th><td>민간임대는 공고마다 조건이 다르고, LH 임대는 소득·자산과 무주택 여부를 봅니다(<a href="lh-rental.html">LH 임대 공고만 모아 보기</a>)</td><td>접수일</td></tr>
        <tr><th scope="row">상가·토지</th><td>LH가 대개 경쟁입찰이나 추첨으로 공급합니다. 청약통장과 관계없습니다</td><td>신청일(날짜가 없는 수의계약 등은 공고 마감일)</td></tr>
      </tbody></table></div>
      <p class="result-note">오피스텔을 사면 주택 수에 들어가는지는 <a href="guide-officetel.html">오피스텔 1가구 2주택</a>에, 상가와 토지를 살 때의 취득세 4.6%는 <a href="guide-officetel-acquisition.html">오피스텔·상가·토지 취득세</a>에 정리했습니다. 상가 수익률은 <a href="yield.html">상가 수익률 계산기</a>로 볼 수 있습니다.</p>
    </section>
    <section class="card">
      <h2>아파트 청약은 이 순서로 지나갑니다</h2>
      <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">단계</th><th scope="col">무엇을 하는 날인가</th></tr></thead><tbody>
        <tr><th scope="row">모집공고</th><td>분양가, 자격, 접수일이 정해지는 날. 나이·무주택·거주 기간을 대체로 이 날 기준으로 봅니다</td></tr>
        <tr><th scope="row">특별공급</th><td>신혼부부·생애최초·다자녀·노부모 부양·기관추천처럼 따로 떼어 둔 물량을 접수합니다. 보통 가장 먼저입니다</td></tr>
        <tr><th scope="row">1순위 해당지역</th><td>그 지역에 공고문이 정한 기간 이상 산 사람이 접수합니다</td></tr>
        <tr><th scope="row">1순위 기타지역</th><td>같은 청약 권역에 사는 그 밖의 사람이 접수합니다. 해당지역 신청자를 먼저 뽑으며, 나누는 비율은 공고문에 있습니다</td></tr>
        <tr><th scope="row">2순위</th><td>1순위에서 남은 물량이 있을 때 의미가 있습니다. 1순위 조건을 채우지 못해도 청약통장이 있으면 접수합니다</td></tr>
        <tr><th scope="row">당첨자 발표</th><td>청약홈에서 당첨 여부와 동·호수, 예비 번호를 확인합니다. 당첨 가점도 이때 나옵니다(<a href="subscription-results.html">단지별 경쟁률·당첨 가점</a>)</td></tr>
        <tr><th scope="row">계약</th><td>자격 서류를 낸 뒤 계약금을 내고 계약합니다. 계약금 비율은 공고문에 있습니다</td></tr>
      </tbody></table></div>
      <p class="result-note">무순위·잔여세대는 순위 없이 하루 이틀 접수하고 추첨으로 뽑습니다(<a href="guide-subscription-unranked.html">무순위 청약 조건</a>). 날짜마다 할 일과 필요한 돈은 <a href="guide-subscription-schedule.html">청약 일정 순서</a>에 있습니다.</p>
    </section>
    <section class="card">
      <h2>접수 전에 볼 것</h2>
      <div class="prose">
        <ul>
          <li><strong>당첨자 발표일이 같은 단지는 한 곳만</strong> — 발표일이 같은 주택에 한 사람이 두 건 이상 넣으면 무효로 처리됩니다. 위 목록에서 당첨자 발표일을 견줘 보세요. 발표일이 다르면 먼저 발표된 곳의 당첨이 앞섭니다. <a href="guide-subscription-same-day.html">경우별 표</a>를 보세요.</li>
          <li><strong>내가 1순위인지</strong> — 통장 가입 기간, 예치금이나 납입 횟수, 세대주 여부를 봅니다. 규제지역은 조건이 더 까다롭습니다. <a href="guide-subscription-first-rank.html">1순위 조건</a>에 지역별 표가 있습니다.</li>
          <li><strong>가점은 몇 점인지</strong> — 민영주택은 면적과 지역에 따라 가점제와 추첨제를 섞어 뽑습니다. <a href="subscription.html">청약 가점 계산기</a>에 무주택 기간과 부양가족을 넣으면 84점 만점으로 나옵니다.</li>
          <li><strong>계약금과 잔금을 낼 수 있는지</strong> — 당첨 뒤 계약을 포기해도 당첨 기록은 남고, 지역에 따라 재당첨 제한이 걸립니다. 대출 한도는 <a href="dsr.html">DSR 계산기</a>로 미리 볼 수 있습니다.</li>
        </ul>
      </div>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("자료는 어디서 오고 언제 바뀌나요?", ["한국부동산원의 청약홈 분양정보와 한국토지주택공사(LH)의 분양·임대 공고를 공공데이터포털에서 하루 여러 번 받아 옮깁니다. 받은 시각은 달력 아래에 적혀 있습니다. 공고가 정정되면 다음에 받을 때 바뀌므로, 접수 전에는 단지마다 달린 공고를 여세요. 이 화면과 공고문이 다르면 공고문이 맞습니다."]),
        ("상가와 토지도 청약인가요?", ["아파트 청약과는 다릅니다. LH의 상가와 토지는 청약통장이나 가점을 보지 않고, 대개 경쟁입찰로 가장 높은 값을 쓴 사람에게 넘기거나 추첨으로 뽑습니다. 어느 방식인지와 신청 자격, 입찰보증금은 공고문에 있습니다. LH가 낸 공고만 담았고 시·군이나 민간이 파는 땅과 상가는 들어 있지 않습니다."]),
        ("LH 공고의 날짜는 어디까지 나오나요?", ["LH가 공개하는 공고 상세 자료에서 신청일과 시간, 상가와 토지는 입찰보증금 마감·개찰·추첨·계약, 임대주택은 서류 대상 발표·서류 접수·당첨자 발표를 옮깁니다. 임대주택은 자료의 마감 시각이 공고문보다 몇 분 늦게 적혀 있는 일이 있어 정각으로 맞췄으니, 마지막 날에 신청한다면 「LH 공고 보기」에서 시각을 확인하세요.", "먼저 온 사람과 계약하는 토지처럼 신청일이 따로 없는 공고는 공고 마감일 칸에 「공고 마감」으로 놓았습니다. 마감일이 적혀 있지 않은 상시 모집은 빠져 있습니다."]),
        ("접수는 어디에서 하나요?", ["청약홈 공고는 대부분 청약홈에서, LH 공고는 LH청약플러스에서 접수합니다. SH·GH 같은 공사는 자기 누리집에서 받기도 합니다. 공고문의 「접수처」를 확인하세요."]),
        ("단지를 고르는 순서가 있나요?", ["없습니다. 받은 공고를 날짜가 빠른 순서로만 놓습니다. 특정 단지를 추천하거나 광고비를 받고 올리지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=(["js/cal-add.js"] if CAL_ADD and data["items"] else []) + ["js/subscription-schedule.js"],
                disclaimer="본 일정은 청약홈과 LH의 공개 자료를 옮긴 참고용입니다. 접수일과 자격은 반드시 공고문으로 확인하세요.")

SCHEDULE_PAGES = {SCHEDULE_PAGE: schedule_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_schedule.py < 자료.json
    import sys   # 「home」을 붙이면 홈의 「다가오는 청약 일정」 묶음만, 「cal」은 일정 파일을 {이름: 내용}으로, 「nocal」은 「캘린더에 넣기」를 끈 쪽을 낸다
    data = json.load(sys.stdin)
    if "nocal" in sys.argv[1:]: CAL_ADD = False
    sys.stdout.write(home_upcoming(data) if "home" in sys.argv[1:] else json.dumps(cal_files(data)) if "cal" in sys.argv[1:] else schedule_page(data))
