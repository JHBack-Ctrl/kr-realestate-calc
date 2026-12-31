# 부동산 통계(2026-12-31) — tools/data/rstats.json(한국부동산원 R-ONE, tools/data/fetch_stats.py)으로 메뉴 첫 화면과 시·도 표를 그리고, 통계마다 apt/s-<이름>.json을 만든다.
# 지역 지도와 추이, 순서는 js/housing-stats.js가 그 파일을 받아 한 화면으로 그린다(#sale, #sale/서울, #sale/11110). 통계마다 쪽을 만들지 않는 것은 비슷한 쪽이 늘어나지 않게 하려는 것이다.
# 저장소에는 자료가 없어 안내만 있는 쪽이고 검색에서 뺀다. 발표된 값을 옮기기만 하고 까닭이나 전망은 적지 않는다.
import json, re, sys
from site_core import *
from pages_aptprice import SGG
import site_core

SIDO = ["서울", "경기", "인천", "강원", "충북", "충남", "세종", "대전", "전북", "광주·전남", "경북", "대구", "경남", "부산", "울산", "제주"]
# 통계: (이름, 종류, 단위, 소수 자리, 설명). rate = 앞 달과 견준 변동률, val = 값 그대로
AGES = {"a20": ("20대 이하", ["20대이하"]), "a30": ("30대", ["30대"]), "a40": ("40대", ["40대"]), "a50": ("50대", ["50대"]), "a60": ("60대 이상", ["60대", "70대이상"])}
SERIES = {
    "sale": ("아파트 매매가", "rate", "%", 2), "jeonse": ("아파트 전세가", "rate", "%", 2), "wolse": ("아파트 월세", "rate", "%", 2),
    "real": ("실거래가 지수", "rate", "%", 2), "price": ("평균 매매가", "val", "원", 0), "jprice": ("평균 전세가", "val", "원", 0), "ratio": ("전세가율", "val", "%", 1),
    "trade": ("아파트 매매 거래", "val", "호", 0), **{k: (n, "val", "%", 1) for k, (n, _) in AGES.items()}, "demand": ("매매수급지수", "val", "", 1),
    "land": ("땅값", "rate", "%", 3), "landtrade": ("토지 매매 거래", "val", "필지", 0),
    "shop": ("상가 임대료", "rate", "%", 2), "vac": ("중대형 상가 공실률", "val", "%", 1), "svac": ("소규모 상가 공실률", "val", "%", 1),
    "offi": ("오피스텔 매매가", "rate", "%", 2), "yield": ("오피스텔 수익률", "val", "%", 2),
}
TAB = {"sale": "매매", "jeonse": "전세", "wolse": "월세", "price": "매매", "jprice": "전세", "ratio": "전세가율", "shop": "임대료", "vac": "중대형 공실률", "svac": "소규모 공실률", "offi": "매매가", "yield": "수익률"}
SRC = {"m": "전국주택가격동향조사", "r": "공동주택 실거래가격지수", "t": "부동산거래현황", "l": "전국지가변동률조사", "s": "상업용부동산 임대동향조사", "o": "오피스텔 가격동향조사"}
# 화면: (이름, 묶음, 통계들, 출처, 읽는 법)
VIEWS = [
    ("월간 아파트값 변동률", "집값", ["sale", "jeonse", "wolse"], "m", "표본 아파트를 달마다 조사한 지수가 한 달 전보다 몇 % 달라졌는지입니다. 월세는 월세와 준월세, 준전세를 합친 값입니다."),
    ("실거래가 지수 변동률", "집값", ["real"], "r", "실제로 신고된 아파트 매매 계약만으로 만든 지수입니다. 신고가 늦게 모여 다른 통계보다 한 달 늦고, 마지막 달은 나중에 고쳐질 수 있습니다."),
    ("아파트 평균 가격과 전세가율", "집값", ["price", "jprice", "ratio"], "m", "표본 아파트의 평균 가격입니다. 표본이 바뀌면 값이 한꺼번에 달라지기도 해서 오르고 내린 정도는 변동률로 보는 편이 맞습니다. 전세가율은 매매가격에 견준 전세가격의 비율입니다."),
    ("아파트 매매 거래량", "거래와 수급", ["trade"], "t", "그달에 신고된 아파트 매매를 센 값입니다. 중개사를 거치지 않은 직거래도 들어 있어 이 사이트의 주간 매매 건수와 다릅니다."),
    ("나이대별 아파트 매수 비중", "거래와 수급", list(AGES), "t", "그달에 아파트를 산 사람 가운데 그 나이대가 차지하는 비율입니다. 법인처럼 나이를 알 수 없는 거래도 전체에 들어 있어 나이대를 모두 더해도 100%가 되지 않습니다."),
    ("매매수급지수", "거래와 수급", ["demand"], "m", "중개사에게 물어 만든 지수로 0에서 200 사이입니다. 100보다 크면 집을 사려는 사람이, 작으면 팔려는 사람이 더 많다고 답한 것입니다."),
    ("땅값 변동률", "땅·상가·오피스텔", ["land"], "l", "표준지를 달마다 조사한 지가지수가 한 달 전보다 몇 % 달라졌는지입니다."),
    ("토지 거래량", "땅·상가·오피스텔", ["landtrade"], "t", "그달에 신고된 토지 매매를 필지 수로 센 값입니다. 아파트에 딸린 땅도 들어 있습니다."),
    ("상가 임대료와 공실률", "땅·상가·오피스텔", ["shop", "vac", "svac"], "s", "석 달마다 조사합니다. 임대료는 중대형 상가의 임대가격지수가 앞 분기보다 몇 % 달라졌는지이고, 공실률은 비어 있는 면적의 비율입니다. 중대형은 3층 이상이거나 연면적 330㎡를 넘는 상가입니다."),
    ("오피스텔 가격과 수익률", "땅·상가·오피스텔", ["offi", "yield"], "o", "오피스텔 매매가격지수의 한 달 변동률과, 매매가격에 견준 한 해 임대 수입의 비율입니다."),
]
MORE = {"집값": [("apt-weekly.html#rate", "주간 아파트값 변동률"), ("apt-price.html", "단지별 아파트 실거래가")], "금리": [("bank-rates.html", "은행 금리 추이"), ("base-rate-history.html", "기준금리 변동 이력")]}
GROUPS = [("집값", "매매·전세·월세가 얼마나 바뀌었나"), ("거래와 수급", "얼마나 사고팔렸나"), ("땅·상가·오피스텔", "집이 아닌 부동산"), ("금리", "빌릴 때와 맡길 때")]
NOW = [("sale", ""), ("jeonse", ""), ("wolse", ""), ("real", ""), ("offi", ""), ("land", ""), ("trade", ""), ("shop", "중대형 상가")]
RONE_HOME = "https://www.reb.or.kr/r-one/"
QUARTER = {"shop", "vac", "svac"}

def ptext(p, k, year=True):   # 202611 → 2026년 11월, 202603 → 2026년 3분기. js의 name과 같다
    return (f"{p[:4]}년 " if year else "") + f"{int(p[4:])}" + ("분기" if k in QUARTER else "월")

def series(raw):
    """{통계: {"p": [달], "d": {지역: [값]}}}. 지수는 변동률로, 나이대는 비중으로 바꾼다. 부동산원처럼 반올림 전 지수로 셈한다"""
    out, s = {}, raw.get("s", {})
    for k, (_, kind, _, dec) in SERIES.items():
        x = s.get("age" if k in AGES else k)
        if not x or len(x["p"]) < 2: continue
        d = {c: v for c, v in x["d"].items()}
        if k in AGES:
            tot, new = {c.split("|")[0]: v for c, v in d.items() if c.endswith("|합계")}, {}
            for c, t in tot.items():
                parts = [d.get(f"{c}|{a}") for a in AGES[k][1]]
                if all(parts): new[c] = [round(sum(q[i] for q in parts) / t[i] * 100, dec) if t[i] and all(q[i] is not None for q in parts) else None for i in range(len(t))]
            d, p = new, x["p"]
        elif kind == "rate" and k != "land":
            d, p = {c: [round((b / a - 1) * 100, dec) + 0.0 if a and b else None for a, b in zip(v, v[1:])] for c, v in d.items()}, x["p"][1:]
        else:
            m = 1000 if k in ("price", "jprice") else 1   # 천원 → 원
            d, p = {c: [None if q is None else round(q * m, dec) if dec else int(round(q * m)) for q in v] for c, v in d.items()}, x["p"]
        d = {("세종" if c == "36110" else c): v for c, v in d.items() if v[-1] is not None}
        if "전국" in d and sum(c in d for c in SIDO) >= 6: out[k] = {"p": p, "d": d}
    return out

def fmt(k, v):   # js의 fmt와 같다
    _, kind, unit, dec = SERIES[k]
    if v is None: return "—"
    if kind == "rate": return f"{'+' if v > 0 else '−' if v < 0 else ''}{abs(v):.{dec}f}%"
    if unit == "원": return won_short(v)
    return f"{v:,.{dec}f}{unit}"
def won_short(v):
    m = round(v / 10000); return (f"{m // 10000}억" + (f" {m % 10000:,}만원" if m % 10000 else "원")) if m >= 10000 else f"{m:,}만원"

DATA = series(RSTATS); site_core.STATS_OK = bool(DATA)
def views(D): return [(n, g, [k for k in ks if k in D], src, how) for n, g, ks, src, how in VIEWS if any(k in D for k in ks)]

def stats_files(D=None):
    D = DATA if D is None else D
    return {f"s-{k}.json": json.dumps(v, ensure_ascii=False, separators=(",", ":")) for k, v in D.items()}

def table(D, cap, ks, hint):
    ks = [k for k in ks if k in D]
    if len(ks) < 2: return ""
    rows = "".join(f'<tr><th scope="row"><a href="#{ks[0]}/{s}">{s}</a></th>' + "".join(f"<td>{fmt(k, D[k]['d'].get(s, [None])[-1])}</td>" for k in ks) + "</tr>" for s in ["전국"] + SIDO if any(s in D[k]["d"] for k in ks))
    head = "".join(f'<th scope="col">{SERIES[k][0]}</th>' for k in ks)
    return f'''
    <section class="card st-hub" aria-labelledby="st-{ks[0]}-t">
      <h2 id="st-{ks[0]}-t">{cap}</h2>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl"><thead><tr><th scope="col">지역</th>{head}</tr></thead><tbody>{rows}</tbody></table></div>
      <p class="hint">{hint}</p>
    </section>'''

def hub(D):
    cards = ""
    for k, note in NOW:
        if k not in D: continue
        p, v = D[k]["p"][-1], D[k]["d"]["전국"][-1]; rate = SERIES[k][1] == "rate"
        sub = f"{ptext(p, k, False)}, " + (note or ("한 달 전보다" if rate else "한 달 동안"))
        cards += f'<a class="st-c" href="#{k}"><span class="t">{SERIES[k][0]}</span><b>{fmt(k, v)}</b><small>{sub}</small></a>'
    years = sorted({D[k]["p"][-1][:4] for k, _ in NOW if k in D}); vs = views(D); groups = ""
    for g, d in GROUPS:
        items = MORE.get(g, [])[:1] if g == "집값" else []; items = items + [(f"#{ks[0]}", n) for n, gg, ks, _, _ in vs if gg == g] + (MORE.get(g, [])[1:] if g == "집값" else MORE.get(g, []))
        if items: groups += f'<section class="card st-hub st-g"><h2>{g}</h2><p class="hint">{d}</p><ul>' + "".join(f'<li><a href="{h}">{n}</a></li>' for h, n in items) + "</ul></section>"
    pm = ptext(D["sale"]["p"][-1], "sale") if "sale" in D else ""; conf = {"s": {k: [*SERIES[k], TAB.get(k, SERIES[k][0]), 1 if k in QUARTER else 0] for k in D}, "v": [[n, ks, SRC[src], how] for n, _, ks, src, how in vs], "g": SGG}
    return f'''
    <section class="card st-hub" id="st-now" aria-labelledby="st-now-t">
      <h2 id="st-now-t">지금 숫자</h2>
      <p class="hint">{"·".join(years)}년 전국 값입니다. 누르면 지역별 값과 추이가 나옵니다</p>
      <div class="st-now">{cards}</div>
      <script type="application/json" id="st-conf">{json.dumps(conf, ensure_ascii=False, separators=(",", ":"))}</script>
    </section>
    <div class="st-groups st-hub">{groups}</div>''' + table(D, "시·도별 아파트값 변동률", ["sale", "jeonse", "wolse"], f"{pm}에 한 달 전보다 달라진 정도입니다. 지역 이름을 누르면 지난 추이가 나옵니다.") \
        + table(D, "시·도별 아파트 가격과 거래", ["price", "ratio", "trade"], "평균 매매가와 전세가율은 표본 아파트의 평균이고, 거래는 그달에 신고된 매매입니다.") + '''
    <p class="notice" id="st-note" hidden></p>
    <div id="st-view" hidden>
      <section class="card ap" aria-labelledby="sv-map-t">
        <p class="ap-back"><a href="#list">‹ 통계 목록으로</a></p>
        <div class="chips" id="sv-tabs" role="group" aria-label="볼 것"></div>
        <div class="wk-head"><h2 id="sv-map-t">지역별</h2><span id="sv-all"></span></div>
        <div class="st-map" id="sv-map"></div>
        <p class="st-key" id="sv-key" aria-hidden="true"><span></span><i></i><span></span></p>
        <p class="hint" id="sv-how"></p>
      </section>
      <section class="card ap" id="sv-trend" aria-labelledby="sv-t">
        <div class="wk-head"><h2 id="sv-t" tabindex="-1">추이</h2><span id="sv-span"></span></div>
        <p class="rt-when" id="sv-when" aria-hidden="true"></p>
        <div class="rt-plot" id="sv-plot"></div>
        <p class="hint" id="sv-few" hidden>지난 값을 날마다 나눠 받는 중입니다. 몇 달 치가 더 모이면 그래프로 보입니다.</p>
        <details class="wk-tbl" id="sv-tbl"><summary>숫자로 보기</summary><div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">때</th><th scope="col" id="sv-col">값</th></tr></thead><tbody id="sv-nums"></tbody></table></div></details>
      </section>
      <section class="card ap" aria-labelledby="sv-l">
        <div class="wk-head"><h2 id="sv-l">높은 순서</h2><button type="button" class="wr-sort" id="sv-sort" aria-label="순서 바꾸기">높은 순서</button></div>
        <ol class="wk-list" id="sv-rows"></ol>
        <button type="button" class="btn btn-ghost sch-all" id="sv-more" hidden>더 보기</button>
        <p class="result-note" id="sv-src"></p>
      </section>
    </div>'''

def stats_page(D=None):
    D = DATA if D is None else D; f, name, title, desc, _ = next(x for x in TABLES if x[0] == STATS_PAGE)
    if "sale" in D: ym = ptext(D["sale"]["p"][-1], "sale"); title = f"부동산 통계 — {ym} 아파트값 변동률, 거래량, 전세가율, 땅값"; desc = f"{ym} 기준 " + desc
    body = hub(D) if D else f'''
    <section class="card" id="st-empty">
      <h2>공식 통계를 모아 보는 곳</h2>
      <p>통계 자료를 아직 받지 못했습니다. 원래 통계는 <a href="{RONE_HOME}" target="_blank" rel="noopener">한국부동산원 부동산통계정보</a>에서 볼 수 있습니다.</p>
    </section>'''
    main = f'''    <section class="hero">
      <p class="eyebrow">Statistics</p>
      <h1 id="st-h1">부동산 통계</h1>
      <p class="hero-sub" id="st-sub">집값, 거래량, 땅값, 상가를 공식 통계로 모아 봅니다</p>
    </section>{body}{INLINE_AD}
    <section class="card">
      <h2>통계마다 말하는 것이 다릅니다</h2>
      <div class="prose">
        <h3>같은 달인데 숫자가 다른 까닭</h3>
        <p>「월간 아파트값 변동률」은 정해 둔 표본 아파트를 조사원이 살펴 매긴 값으로 냅니다. 거래가 없던 단지도 들어갑니다. 「실거래가 지수」는 그달에 실제로 팔린 집이 예전에 얼마에 팔렸는지 견줘 냅니다. 거래가 적은 달에는 몇 건 때문에도 크게 움직입니다. 그래서 같은 달이라도 두 숫자는 다르고, 한쪽이 틀린 것은 아닙니다.</p>
        <h3>변동률은 한 달 치입니다</h3>
        <p>「+0.27%」는 한 해가 아니라 한 달 동안 달라진 정도입니다. 5억원짜리 집이라면 135만원입니다. 땅값은 한 달, 상가는 석 달 동안 달라진 정도라 나란히 견줄 때는 기간을 먼저 확인하세요.</p>
        <h3>평균 가격으로 오름폭을 셈하지 마세요</h3>
        <p>평균 가격은 표본에 비싼 아파트가 더 들어오거나 빠져도 달라집니다. 한국부동산원도 평균 가격은 같은 달의 지역끼리 견줄 때 쓰라고 안내합니다. 얼마나 올랐는지는 변동률로 보고, 어느 지역이 비싼지는 평균 가격으로 보면 됩니다.</p>
        <h3>거래량은 신고한 달로 셉니다</h3>
        <p>집을 사고팔면 계약한 날부터 30일 안에 신고합니다. 그래서 11월 거래량에는 10월에 맺은 계약도 들어 있습니다. 계약한 주로 나눈 건수는 <a href="{WEEK_PAGE}">주간 아파트 매매</a>에, 단지마다의 금액은 <a href="{APT_PAGE}">아파트 실거래가</a>에 있습니다.</p>
      </div>
      <p class="result-note">2003년부터 지금까지 몇 배가 됐는지는 <a href="apartment-multiple.html">아파트값 몇 배 계산기</a>, 땅값은 <a href="land-multiple.html">땅값 몇 배 계산기</a>에서 셈할 수 있습니다.</p>
    </section>
''' + faq_section([
        ("자료는 어디서 오나요?", ["한국부동산원이 부동산통계정보시스템(R-ONE)에 공개한 통계입니다. 발표된 값을 고치지 않고 옮겼고, 변동률은 발표된 지수로 셈했습니다."]),
        ("언제 새 숫자로 바뀌나요?", ["달마다 나오는 통계는 보통 다음 달 중순부터 하순 사이에 발표됩니다. 실거래가 지수는 한 달 더 늦고, 상가 통계는 석 달에 한 번 나옵니다. 이 화면은 하루 한 번 확인합니다."]),
        ("시·군·구까지 볼 수 있나요?", ["월간 아파트값, 평균 가격, 거래량은 지도에서 시·도를 누르면 시·군·구 값이 나옵니다. 실거래가 지수와 땅값, 상가, 오피스텔, 나이대별 매수, 수급지수는 시·도까지입니다."]),
        ("광주와 전남이 왜 하나로 나오나요?", ["2026년에 두 곳이 전남광주통합특별시로 합쳐져 통계도 하나로 나옵니다. 합쳐지기 전 달의 값이 없는 통계는 그래프가 중간부터 시작합니다."]),
        ("앞으로 집값이 어떻게 될지도 나오나요?", ["나오지 않습니다. 이미 지난 때를 조사한 값이고, 지난 움직임이 이어진다는 뜻이 아닙니다. 특정 지역을 추천하지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/housing-stats.js"] if D else [], disclaimer="본 통계는 한국부동산원이 발표한 값을 옮긴 참고용입니다. 발표 뒤에 고쳐질 수 있습니다.")

if __name__ == "__main__":   # verify.js용: python3 pages_stats.py [files] < 자료.json
    d = series(json.load(sys.stdin)); site_core.STATS_OK = bool(d)
    sys.stdout.write(json.dumps(stats_files(d), ensure_ascii=False) if "files" in sys.argv else stats_page(d))
