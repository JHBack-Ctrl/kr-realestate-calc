# 청약 달력 — tools/data/applyhome.json(청약홈 분양정보)을 접수 시작일 순서로 그린다 (2026-12-22).
# 빌드는 날짜순으로만 놓는다. 「접수 중」「D-3」처럼 오늘에 따라 바뀌는 구분은 js/subscription-schedule.js가 방문자 화면에서 한다
# (빌드한 날에 따라 결과가 달라지면 멱등이 깨지고, 하루 한 번 새로 받는 사이에도 날짜는 넘어간다).
# 자료는 바깥에서 온 것이라 글자는 모두 esc()를 거친다. 링크는 받을 때 청약홈 주소만 남긴 것이다.
import datetime, html
from site_core import *

MAIN_REGIONS = ["서울", "경기", "인천"]   # 나머지 시·도는 화면에서 「그 외 지역」으로 묶는다(운영자 결정 2026-12-22: 「지방」이라고 쓰지 않는다)
REGIONS = ["서울", "경기", "인천", "강원", "대전", "세종", "충남", "충북", "광주", "전남", "전북", "부산", "대구", "울산", "경남", "경북", "제주"]
KINDS = ["민영", "국민", "신혼희망타운", "무순위·잔여", "임의공급"]
WEEK = "월화수목금토일"
APPLYHOME_HOME = "https://www.applyhome.co.kr/"
esc = lambda s: html.escape(str(s), quote=True)

def _d(s): return datetime.date.fromisoformat(s)
def day_short(s): d = _d(s); return f"{d.month}/{d.day}({WEEK[d.weekday()]})"
def day_long(s): d = _d(s); return f"{d.year}년 {d.month}월 {d.day}일 ({WEEK[d.weekday()]})"
def span_text(v):   # 같은 달이면 뒤 날짜의 달을 뺀다(10/12(월)~14(수)). 폰 두 칸에 한 줄로 들어가게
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
    rows = [("특별공급", it["special"])] if it["special"] else []
    rows += _rank_rows("1순위", it["r1"]) + _rank_rows("2순위", it["r2"])
    if it["general"]: rows.append(("일반공급", it["general"]))
    if not rows and it["rcpt"]: rows = [("접수", it["rcpt"])]
    return rows

def card(it):
    rows = receipt_rows(it)
    start = min(v[0] for _, v in rows); rend = max(v[1] for _, v in rows)
    after = ([("당첨자 발표", [it["winner"]] * 2)] if it["winner"] else []) + ([("계약", it["contract"])] if it["contract"] else [])
    end = max([rend] + [v[1] for _, v in after])
    li = "".join(f'<li data-b="{v[0]}" data-e="{v[1]}"{" data-r" if i < len(rows) else ""}><span>{n}</span><b>{span_text(v)}</b></li>' for i, (n, v) in enumerate(rows + after))
    meta = [esc(it["addr"])] if it["addr"] else []
    if it["units"]: meta.append(f'공급&nbsp;{it["units"]:,}세대')
    if len(it["movein"]) == 6: meta.append(f'입주&nbsp;예정&nbsp;{it["movein"][:4]}년&nbsp;{int(it["movein"][4:])}월')
    flags = f'<span class="sch-flags">{" · ".join(esc(f) for f in it["flags"])}</span>' if it["flags"] else ""
    region = it["region"] if it["region"] in REGIONS else "기타"
    url, label = (it["url"], "청약홈 공고 보기") if it["url"] else (APPLYHOME_HOME, "청약홈에서 찾기")
    return start, region, f'''<article class="sch" data-region="{region}" data-kind="{esc(it["kind"])}" data-start="{start}" data-rend="{rend}" data-win="{it["winner"]}" data-end="{end}">
          <p class="sch-tags"><span class="sch-state" hidden></span><span>{region}</span><span>{esc(it["kind"])}</span></p>
          <h4>{esc(it["name"])}</h4>
          <p class="sch-meta">{" · ".join(meta)}</p>
          <ul class="sch-dates">{li}</ul>
          <p class="sch-foot">{flags}<a href="{esc(url)}" target="_blank" rel="noopener">{label}</a></p>
        </article>'''

def chips(id_, label, vals):
    b = "".join(f'<button type="button" class="chip{" active" if i == 0 else ""}" data-v="{v}" aria-pressed="{"true" if i == 0 else "false"}">{t}</button>' for i, (v, t) in enumerate(vals))
    return f'<div class="chips" id="{id_}" role="group" aria-label="{label}">{b}</div>'

def options(vals): return "".join(f'<option value="{v}">{t}</option>' for v, t in vals)

def schedule_list(data):
    """달력과 목록. 공고가 없으면(저장소에 든 빈 자료) 안내만 보인다. 달력 칸은 js가 이번 달로 그린다"""
    items = [it for it in data["items"] if receipt_rows(it)]
    if not items:
        return f'''
    <section class="card" id="sch-empty">
      <h2>이번 달 청약</h2>
      <p>청약 일정 자료를 아직 받지 못했습니다. 지금 접수하는 단지는 <a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈</a>에서 볼 수 있습니다.</p>
    </section>'''
    cards = sorted((card(it) for it in items), key=lambda c: c[0])   # 받은 순서(이름·번호)는 파이썬 정렬이 지켜 준다
    days = {}
    for start, _, h in cards: days.setdefault(start, []).append(h)
    groups = "".join(f'''
        <div class="sch-group" data-g="{d}"><h3>{day_long(d)}</h3>
        {"".join(hs)}</div>''' for d, hs in days.items())
    have_r = {r for _, r, _ in cards}; have_k = {it["kind"] for it in items}
    others = [r for r in REGIONS + ["기타"] if r in have_r and r not in MAIN_REGIONS]
    region_chips = [("", "전체")] + [(r, r) for r in MAIN_REGIONS] + [("etc", "그 외 지역")]
    fd = datetime.datetime.fromisoformat(data["fetched"])
    return f'''
    <section class="card" id="cal-card" data-fetched="{data["fetched"][:10]}" aria-labelledby="cal-title">
      <div class="cal-head">
        <button type="button" class="cal-nav" id="cal-prev" aria-label="이전 달">‹</button>
        <h2 id="cal-title" aria-live="polite">이번 달 청약</h2>
        <button type="button" class="cal-nav" id="cal-next" aria-label="다음 달">›</button>
      </div>
      <p class="notice" id="sch-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 올라온 공고는 빠져 있으니 <a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈</a>에서 확인하세요.</p>
      {chips("f-region", "지역", region_chips)}
      <div class="sch-filter">
        <div class="field" id="sido-field" hidden><label for="f-sido">시·도</label><select id="f-sido">{options([("", "그 외 지역 모두")] + [(r, r) for r in others])}</select></div>
        <div class="field"><label for="f-kind">종류</label><select id="f-kind">{options([("", "모든 종류")] + [(k, k) for k in KINDS if k in have_k])}</select></div>
        <div class="field"><label for="f-what">달력에 표시</label><select id="f-what">{options([("r", "청약 접수일"), ("w", "당첨자 발표일")])}</select></div>
      </div>
      <table class="cal"><thead><tr>{"".join(f'<th scope="col">{w}</th>' for w in "일월화수목금토")}</tr></thead><tbody id="cal-body"></tbody></table>
      <p class="cal-key"><span class="s-sp">특별공급</span><span class="s-r1">1순위</span><span class="s-r2">2순위</span><span class="s-et">무순위·임의공급</span></p>
      <div class="cal-day" id="cal-day" aria-live="polite"></div>
      <p class="hint">청약홈 모집공고 {len(items)}건, {fd.year}년 {fd.month}월 {fd.day}일 {fd.hour}시 {fd.minute:02d}분에 받은 자료입니다. 그 뒤 바뀐 공고는 다음에 받을 때 반영됩니다.</p>
    </section>
    <section class="card" aria-labelledby="sch-open-t">
      <h2 id="sch-open-t">접수 중 · 접수 예정 <span class="sch-n" id="n-open" role="status"></span></h2>
      {chips("f-view", "목록을 묶는 순서", [("day", "날짜별"), ("region", "지역별")])}
      <div id="sch-open">{groups}
      </div>
      <button type="button" class="btn btn-ghost sch-all" id="open-all" hidden></button>
      <p class="sch-none" id="none-open" hidden>고른 조건에 맞는 접수 일정이 없습니다. 위에서 지역이나 종류를 「전체」로 바꿔 보세요.</p>
    </section>
    <section class="card" id="sec-wait" aria-labelledby="sch-wait-t" hidden>
      <h2 id="sch-wait-t">당첨자 발표 · 계약 <span class="sch-n" id="n-wait"></span></h2>
      <p class="hint">접수는 끝났고 당첨자 발표나 계약이 남은 단지입니다.</p>
      <div id="sch-wait"></div>
    </section>
    <section class="card" id="sec-done" hidden>
      <details class="more-cards"><summary>지난 일정&nbsp;<span class="sch-n" id="n-done"></span></summary><div id="sch-done"></div></details>
    </section>'''

UPCOMING_KEEP = 15   # 홈에 넣어 두는 공고 수. js/home.js가 오늘 이후 5곳만 보인다(며칠 못 받아도 채울 여유)
def home_upcoming(data=None):
    """홈 「다가오는 청약 일정」. 자료를 받은 날 이후 접수를 시작하는 공고를 빠른 순서로. 없으면 묶음째 넣지 않는다"""
    data = data or APPLYHOME
    ups = sorted(((min(v[0] for _, v in receipt_rows(it)), it) for it in data["items"] if receipt_rows(it)), key=lambda x: x[0])
    ups = [(s, it) for s, it in ups if s >= data["fetched"][:10]][:UPCOMING_KEEP]
    if not ups: return ""
    li = ""
    for i, (s, it) in enumerate(ups):
        first = next(n for n, v in receipt_rows(it) if v[0] == s)
        meta = [esc(it["region"]) or "기타", esc(it["kind"])] + ([f'{it["units"]:,}세대'] if it["units"] else [])
        li += f'''
        <li data-start="{s}"{" hidden" if i >= 5 else ""}><a href="{SCHEDULE_PAGE}#{s}"><span class="d">{day_short(s)}</span><span class="b"><span class="t">{esc(it["name"])}</span><span class="m">{" · ".join(meta)} · {first} 시작</span></span><span class="r"></span></a></li>'''
    return f'''
    <section class="sec sch-home" id="sch-home" aria-labelledby="sch-home-t">
      <div class="sec-head"><h2 id="sch-home-t">다가오는 청약 일정</h2><a class="n" href="{SCHEDULE_PAGE}">청약 달력 보기</a></div>
      <ul class="sch-up">{li}
      </ul>
    </section>'''

def schedule_page(data=None):
    data = data or APPLYHOME
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == SCHEDULE_PAGE)
    if data["items"]:   # 「2026년 12월 청약 일정」으로 찾는 사람이 많아 제목·설명에 자료를 받은 달을 넣는다. 빌드한 날이 아니라 받은 날이라 멱등은 그대로
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f"{ym} 청약 일정 — 서울·경기·인천·그 외 지역 아파트 청약 달력"
        desc = f"{ym} 아파트 청약 일정을 달력으로 정리했습니다. 날짜를 누르면 그날 접수하는 단지와 특별공급·1순위·2순위·무순위 구분이 나오고, 서울·경기·인천·그 외 지역별 당첨자 발표일과 계약 기간도 볼 수 있습니다."
    related = ["subscription.html", "acquisition-tax.html", "dsr.html", "loan.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Schedule</p>
      <h1>청약 달력</h1>
      <p class="hero-sub">이번 달 어느 날 어느 단지가 청약을 받는지, 청약홈 모집공고를 날짜별·지역별로 정리했습니다</p>
    </section>{schedule_list(data)}{INLINE_AD}
    <section class="card">
      <h2>날짜는 이 순서로 지나갑니다</h2>
      <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">단계</th><th scope="col">무엇을 하는 날인가</th></tr></thead><tbody>
        <tr><th scope="row">모집공고</th><td>분양가, 자격, 접수일이 정해지는 날. 나이·무주택·거주 기간을 대체로 이 날 기준으로 봅니다</td></tr>
        <tr><th scope="row">특별공급</th><td>신혼부부·생애최초·다자녀·노부모 부양·기관추천처럼 따로 떼어 둔 물량을 접수합니다. 보통 가장 먼저입니다</td></tr>
        <tr><th scope="row">1순위 해당지역</th><td>그 지역에 공고문이 정한 기간 이상 산 사람이 접수합니다</td></tr>
        <tr><th scope="row">1순위 기타지역</th><td>같은 청약 권역에 사는 그 밖의 사람이 접수합니다. 해당지역 신청자를 먼저 뽑으며, 나누는 비율은 공고문에 있습니다</td></tr>
        <tr><th scope="row">2순위</th><td>1순위에서 남은 물량이 있을 때 의미가 있습니다. 1순위 조건을 채우지 못해도 청약통장이 있으면 접수합니다</td></tr>
        <tr><th scope="row">당첨자 발표</th><td>청약홈에서 당첨 여부와 동·호수, 예비 번호를 확인합니다</td></tr>
        <tr><th scope="row">계약</th><td>자격 서류를 낸 뒤 계약금을 내고 계약합니다. 계약금 비율은 공고문에 있습니다</td></tr>
      </tbody></table></div>
      <p class="result-note">무순위·잔여세대는 순위 없이 하루 이틀 접수하고 추첨으로 뽑습니다(<a href="guide-subscription-unranked.html">무순위 청약 조건</a>). 날짜마다 할 일과 필요한 돈은 <a href="guide-subscription-schedule.html">청약 일정 순서</a>에 있습니다.</p>
    </section>
    <section class="card">
      <h2>접수 전에 볼 것</h2>
      <div class="prose">
        <ul>
          <li><strong>당첨자 발표일이 같은 단지는 한 곳만</strong> — 발표일이 같은 주택에 한 사람이 두 건 이상 넣으면 무효로 처리됩니다. 위 목록에서 당첨자 발표일을 견줘 보세요. 발표일이 다르면 먼저 발표된 곳의 당첨이 앞섭니다. <a href="guide-subscription-same-day.html">경우별 표</a>를 보세요.</li>
          <li><strong>내가 1순위인지</strong> — 통장 가입 기간, 예치금이나 납입 횟수, 세대주 여부를 봅니다. 규제지역은 조건이 더 까다롭습니다. <a href="guide-subscription-first-rank.html">1순위 조건</a>에 지역별로 정리했습니다.</li>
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
        ("자료는 어디서 오고 언제 바뀌나요?", ["한국부동산원이 공공데이터포털에 공개하는 청약홈 분양정보를 하루 한 번 받아 옮깁니다. 받은 시각은 목록 위에 적혀 있습니다. 공고가 정정되면 다음에 받을 때 바뀌므로, 접수 전에는 단지마다 달린 청약홈 공고를 여세요. 이 화면과 공고문이 다르면 공고문이 맞습니다."]),
        ("오피스텔이나 임대는 왜 없나요?", ["아파트 분양(민영·국민·신혼희망타운)과 아파트 무순위·잔여세대·임의공급만 담았습니다. 오피스텔·도시형생활주택·민간임대는 청약통장이나 순위와 상관없이 접수하는 것이 많아 뺐습니다. 청약홈에서 따로 볼 수 있습니다."]),
        ("접수는 모두 청약홈에서 하나요?", ["대부분 청약홈에서 하지만, LH나 SH 같은 공공기관이 분양하는 주택은 그 기관 누리집에서 접수하기도 합니다. 공고문의 「접수처」를 확인하세요."]),
        ("단지를 고르는 순서가 있나요?", ["없습니다. 받은 공고를 접수가 빠른 순서로만 놓습니다. 특정 단지를 추천하거나 광고비를 받고 올리지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/subscription-schedule.js"],
                disclaimer="본 일정은 청약홈 공개 자료를 옮긴 참고용입니다. 접수일과 자격은 반드시 입주자모집공고문으로 확인하세요.")

SCHEDULE_PAGES = {SCHEDULE_PAGE: schedule_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_schedule.py < 자료.json
    import sys   # 「home」을 붙이면 홈의 「다가오는 청약 일정」 묶음만 그린다
    data = json.load(sys.stdin)
    sys.stdout.write(home_upcoming(data) if "home" in sys.argv[1:] else schedule_page(data))
