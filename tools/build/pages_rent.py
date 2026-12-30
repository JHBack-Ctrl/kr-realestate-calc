# 월세 시세(2026-12-30) — 실거래가와 같은 자료(aptprice.json 등)의 새 월세 계약("w")을 시·군·구 표로 그리고, 건물별 계약은 apt/r-<종류>-<코드>.json에 둔다.
# 월세는 보증금이 제각각이라 그대로는 견줄 수 없다. 고른 보증금에 맞춰 바꾼 월세의 가운데값을 낸다: 월세 + (보증금 - 맞출 보증금) × 전환율 ÷ 12.
# 전환율은 주택임대차보호법의 상한(기준금리 + 2%p)을 쓴다. 기준금리는 RATE_HISTORY에서 오므로 금리가 바뀌면 표도 따라 바뀐다.
# 처음 보이는 오피스텔 표만 HTML에 있고, 다른 종류·면적·보증금은 js/rent-price.js가 apt/r-<종류>.json을 받아 그린다. 건물 화면의 값도 같은 식으로 화면에서 셈한다.
# 저장소에는 자료가 없다. 받은 자료가 없으면 안내만 있는 쪽이 되고 검색에서 뺀다. 특정 건물이나 지역을 추천하지 않는다.
import math, sys
from site_core import *
from pages_aptprice import DATA, KINDS, MAIN, MIN_N, RT_HOME, SGG, chips, esc, period, won
import site_core

RATE = min(BASE_RATE + 2, 10)
# 종류마다 파일 글자, 맞출 보증금 세 가지, 처음 고른 보증금. 아파트는 보증금이 커서 따로 둔다(2026-12-30에 14곳을 받아 보니 60~85㎡ 새 월세의 보증금 가운데값이 2,000만원에서 5억원)
R = {"apt": {"key": "a", "bases": [5000, 10000, 30000], "base": 10000}, "villa": {"key": "v", "bases": [1000, 5000, 10000], "base": 1000}, "offi": {"key": "o", "bases": [1000, 5000, 10000], "base": 1000}}
BAND = {"apt": "m", "villa": "s", "offi": "s"}
FIRST = "offi"
r2 = lambda v: math.floor(v + .5)
rate_text = f"{RATE:.2f}".rstrip("0").rstrip(".")

def adj(d, m, base): return m + (d - base) * RATE / 1200   # js/rent-price.js의 adj와 같은 순서로 셈한다(끝자리까지 같게)

def quart(v, p):
    i = (len(v) - 1) * p; k = math.floor(i)
    return v[k] + (v[min(k + 1, len(v) - 1)] - v[k]) * (i - k)

def stat(deals, base):
    """[가운데값, 아래 1/4, 위 1/4](만원). 계약이 모자라거나 맞춘 월세가 1만원도 안 되면 None"""
    v = sorted(adj(d, m, base) for _a, _b, d, m, *_ in deals)
    if len(v) < MIN_N or r2(quart(v, .5)) < 1: return None
    return [r2(quart(v, .5)), max(0, r2(quart(v, .25))), r2(quart(v, .75))]

def known(k): return {c: r for c, r in DATA[k]["regions"].items() if c in SGG and (r.get("w") or {}).get("b")}
def deals_of(rec, band=None): return [c for h in rec["w"]["b"] for c in h[4] if band is None or c[1] == band]
def has(): return [k for k in KINDS if known(k)]
def money(v): return f"{v:,}만원"

def region_line(c, rec, k):
    """[코드, 시·도, 이름, 면적 구간마다 [건수, 보증금 셋마다 가운데·아래·위]]. 비면 null"""
    out = [c, *SGG[c]]
    for b, _ in KINDS[k]["bands"]:
        ds = deals_of(rec, b); line = [len(ds)]
        for base in R[k]["bases"]: line += stat(ds, base) or [None, None, None]
        out.append(line)
    return out

def tabs(k):
    ks = has()
    return "" if len(ks) < 2 else '\n      <nav class="ap-kind" aria-label="집 종류">' + "".join(f'<a href="#{x}"' + (' class="on" aria-current="true"' if x == k else "") + f'>{KINDS[x]["name"]}</a>' for x in ks) + "</nav>"

def row(line, k):
    c, sido, name = line[:3]; x = line[3 + [b for b, _ in KINDS[k]["bands"]].index(BAND[k])]; i = 1 + 3 * R[k]["bases"].index(R[k]["base"]); m, lo, hi = x[i:i + 3]
    label = esc(name) if sido in MAIN or sido == name[:2] else f"<small>{esc(sido)}</small>{esc(name)}"
    return (f'<tr data-r="{sido}"{"" if sido == MAIN[0] else " hidden"}><th scope="row"><a href="#{R[k]["key"]}-{c}">{label}</a></th><td><b>{money(m) if m else "—"}</b><small>{x[0]:,}건</small></td>'
            f'<td>{f"{lo:,}만~{money(hi)}" if m else "—"}</td></tr>')

def sido_stat(k, sido):
    return stat([d for c, r in known(k).items() if SGG[c][0] == sido for d in deals_of(r, BAND[k])], R[k]["base"])

def summary():
    ks = has(); at = max(r["at"] for k in ks for r in known(k).values()); start = min(r["from"] for k in ks for r in known(k).values() if r["at"] == at)
    n = ", ".join(f'{KINDS[k]["name"]} {sum(len(deals_of(r)) for r in known(k).values()):,}건' for k in reversed(ks))
    k = FIRST if FIRST in ks else ks[-1]; by = [(s, sido_stat(k, s)) for s in MAIN]
    main = ", ".join(f"{s} {money(v[0])}" for s, v in by if v)
    return f'''
      <p class="ap-sum" id="rp-sum">{period(start, at)} 맺은 새 월세 계약은 {n}입니다.''' + (f' 보증금을 {won(R[k]["base"])}원으로 맞춘 {KINDS[k]["name"]}(전용 {dict(KINDS[k]["bands"])[BAND[k]]}) 월세의 가운데값은 {main}입니다.' if main else "") + "</p>"

def sido_table():
    """시·도 × 집 종류. 종류마다 처음 고른 면적과 보증금"""
    ks = has(); sidos = [s for s in MAIN + [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN] if any(SGG[c][0] == s for k in ks for c in known(k))]
    if len(ks) < 2 or len(sidos) < 2: return ""
    head = "".join(f'<th scope="col">{KINDS[k]["name"]}<small>{dict(KINDS[k]["bands"])[BAND[k]]}</small></th>' for k in ks)
    cell = lambda v: f"<td><b>{money(v[0])}</b></td>" if v else "<td><b>—</b></td>"
    body = "".join(f'<tr><th scope="row">{s}</th>' + "".join(cell(sido_stat(k, s)) for k in ks) + "</tr>" for s in sidos)
    note = ", ".join(f'{KINDS[k]["name"]} {won(R[k]["base"])}원' for k in ks)
    return f'''
    <section class="card ap" aria-labelledby="rs-t">
      <h2 id="rs-t">시·도별 월세</h2>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="rs-tbl"><thead><tr><th scope="col">시·도</th>{head}</tr></thead><tbody>{body}</tbody></table></div>
      <p class="hint">새 월세 계약을 맞춘 보증금의 월세로 바꿔 놓고 가운데값을 잡았습니다. 맞춘 보증금은 {note}입니다. 종류마다 면적과 보증금이 다르니 옆 칸과 견주지 말고 위아래로 보세요.</p>
    </section>'''

def rent_table():
    ks = has()
    if not ks: return f'''
    <section class="card" id="rp-empty">
      <h2>시·군·구별 월세</h2>
      <p>실거래가 자료를 아직 받지 못했습니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
    </section>'''
    k = FIRST if FIRST in ks else ks[-1]; K = KINDS[k]; regs = known(k); lines = [region_line(c, regs[c], k) for c in SGG if c in regs]
    conf = {"rate": RATE, "first": k, "kinds": {x: {"key": R[x]["key"], "name": KINDS[x]["name"], "unit": KINDS[x]["unit"], "bases": R[x]["bases"], "base": R[x]["base"], "bands": KINDS[x]["bands"], "band": BAND[x]} for x in ks}}
    at = max(r["at"] for r in regs.values()); base_chips = lambda i: chips(i, "맞출 보증금", [(b, won(b) + "원") for b in R[k]["bases"]], R[k]["bases"].index(R[k]["base"])); band_chips = lambda i: chips(i, "전용면적", K["bands"], [b for b, _ in K["bands"]].index(BAND[k]))
    others = [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]
    lab = lambda t: f'<p class="rp-lab" aria-hidden="true">{t}</p>'
    return f'''
    <section class="card ap" id="rp-region" data-at="{at}" aria-labelledby="rp-t">{tabs(k)}
      <h2 id="rp-t">시·군·구별 월세 <span class="sch-n" id="rp-n" role="status"></span></h2>{summary()}
      {lab("지역")}{chips("rp-zone", "지역", [(x, x) for x in MAIN] + [("etc", "그 외 지역")])}
      <div class="field" id="rp-sido-f" hidden><label for="rp-sido">시·도</label><select id="rp-sido" autocomplete="off"><option value="">그 외 지역 모두</option>{"".join(f'<option value="{s}">{s}</option>' for s in others)}</select></div>
      {lab("전용면적")}{band_chips("rp-band")}
      {lab("보증금을 맞춰서 비교")}{base_chips("rp-base")}
      <p class="notice" id="rp-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 신고된 계약은 빠져 있습니다.</p>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl"><thead><tr><th scope="col">지역</th><th scope="col">월세<small>가운데값</small></th><th scope="col">계약의 절반이<small>들어 있는 범위</small></th></tr></thead><tbody id="rp-rows">{"".join(row(x, k) for x in lines)}</tbody></table></div>
      <p class="sch-none" id="rp-none" role="status" hidden></p>
      <p class="hint" id="rp-hint">보증금이 다른 계약을 견주려고 모두 보증금 <span id="rp-base-t">{won(R[k]["base"])}원</span>일 때의 월세로 바꿨습니다. 보증금 차이에 연 {rate_text}%(법정 전환율 상한)를 곱해 12로 나눈 금액을 더하거나 뺍니다. 관리비는 들어 있지 않습니다. 계약이 {MIN_N}건보다 적거나 보증금을 맞추면 월세가 남지 않는 곳은 「—」로 둡니다. 지역 이름을 누르면 동과 건물별로 나옵니다.</p>
      <script type="application/json" id="rp-conf">{json.dumps(conf, ensure_ascii=False, separators=(",", ":"))}</script>
    </section>
    <div id="rp-home" hidden>
      <section class="card ap" aria-labelledby="rh-t">{tabs(k)}
        <p class="ap-back"><a href="#list">‹ 시·군·구 표로</a></p>
        <h2 id="rh-t" tabindex="-1">지역 월세</h2>
        {lab("전용면적")}{band_chips("rh-band")}
        {lab("보증금을 맞춰서 비교")}{base_chips("rh-base")}
        <div class="ap-stat rp-stat"><div><span>월세 가운데값</span><b id="rh-m">—</b></div><div><span>계약의 절반이 든 범위</span><b id="rh-q">—</b></div></div>
        <p class="hint" id="rh-note" role="status"></p>
        <p class="mt-more"><a id="rh-town" href="{TOWN_PAGE}">이 동네 매매와 전세, 청약까지 한눈에</a></p>
        <h3 id="rd-t">동별로 보면</h3>
        <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="rd-tbl"><thead><tr><th scope="col">동</th><th scope="col">월세</th><th scope="col">범위</th></tr></thead><tbody id="rd-rows"></tbody></table></div>
        <button type="button" class="btn btn-ghost sch-all" id="rd-more" hidden></button>
        <p class="hint">계약이 많은 동부터 놓았고, 3건보다 적으면 「—」로 둡니다.</p>
      </section>
      <section class="card ap" aria-labelledby="rl-t">
        <h2 id="rl-t">건물 찾기 <span class="sch-n" id="rl-n" role="status"></span></h2>
        <div class="field"><label for="rl-q">건물 이름이나 동, 번지</label><div class="input-wrap"><input id="rl-q" class="ap-q" type="text" autocomplete="off" enterkeyhint="search"></div></div>
        <div id="rl-list"></div>
        <button type="button" class="btn btn-ghost sch-all" id="rl-more" hidden></button>
        <p class="sch-none" id="rl-none" hidden></p>
      </section>
    </div>
    <section class="card ap" id="rp-one" aria-labelledby="ro-t" hidden>
      <p class="ap-back"><a href="#list" id="ro-back">‹ 건물 목록으로</a></p>
      <h2 id="ro-t" tabindex="-1">건물</h2>
      <p class="rp-m" id="ro-m"></p>
      {lab("전용면적")}<div class="chips" id="ro-area" role="group" aria-label="전용면적"></div>
      {lab("보증금을 맞춰서 비교")}{base_chips("ro-base")}
      <div class="ap-stat rp-stat"><div><span id="ro-k">맞춘 월세</span><b id="ro-v">—</b></div><div><span>계약</span><b id="ro-n">—</b></div></div>
      <h3>신고된 계약</h3>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl"><thead><tr><th scope="col">계약</th><th scope="col">보증금 / 월세</th><th scope="col">맞춘 월세</th></tr></thead><tbody id="ro-rows"></tbody></table></div>
      <button type="button" class="btn btn-ghost sch-all" id="ro-more" hidden></button>
      <p class="hint">왼쪽 아래 숫자는 층과 전용면적입니다. 갱신으로 신고된 계약은 뺐습니다.</p>
      <div class="rp-go" id="ro-go"><a class="btn btn-primary" id="ro-rent" href="rent.html">이 월세의 실부담 계산하기</a><a class="btn btn-ghost" id="ro-conv" href="conversion.html">전세로 바꾸면 얼마</a></div>
      <p class="hint" id="ro-gone">두 계산기에는 위에서 고른 보증금과 맞춘 월세가 들어갑니다.</p>
    </section>{sido_table()}'''

def rent_page():
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == RENT_PAGE); ks = has()
    if ks:
        at = max(DATA[k]["fetched"] for k in ks); ym = f"{at[:4]}년 {int(at[5:7])}월"
        title = f"월세 시세 — {ym} 시·군·구별 오피스텔·빌라·아파트 월세 실거래가"
        desc = f"{ym} " + desc
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in ("rent.html", "conversion.html", "rent-tax-credit.html", "renewal.html") for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    ex = adj(5000, 60, 1000); ex_t = f"{int(ex)}만 {r2((ex % 1) * 10000):,}원" if ex % 1 else f"{int(ex)}만원"
    main = f'''    <section class="hero">
      <p class="eyebrow">Rent</p>
      <h1 id="rp-h1">월세 시세</h1>
      <p class="hero-sub" id="rp-sub">요즘 얼마에 월세가 나가는지 신고된 계약으로 정리했습니다</p>
    </section>{rent_table()}{INLINE_AD}
    <section class="card">
      <h2>이 표를 읽는 법</h2>
      <div class="prose">
        <h3>보증금을 왜 맞추나</h3>
        <p>월세는 보증금이 클수록 내려갑니다. 보증금 1,000만원에 75만원인 집과 5,000만원에 60만원인 집은 월세만 봐서는 어느 쪽이 비싼지 알 수 없습니다. 그래서 고른 보증금 하나로 맞춥니다. 뒤의 집을 보증금 1,000만원으로 바꾸면 줄어든 보증금 4,000만원에 연 {rate_text}%를 곱해 12로 나눈 금액이 월세에 붙어 월 {ex_t}이 됩니다.</p>
        <p>연 {rate_text}%는 한국은행 기준금리에 2%p를 더한 값으로, 살고 있는 집의 보증금을 월세로 돌릴 때 집주인이 받을 수 있는 상한입니다. 새로 구하는 집에는 적용되지 않아 실제 시장에서 쓰는 비율은 동네와 집마다 다릅니다. 다른 비율로 셈하려면 <a href="conversion.html">전월세 전환율 계산기</a>를 쓰고, 비율별 금액은 <a href="guide-conversion-table.html">전환율별 월세 표</a>에서 볼 수 있습니다.</p>
        <h3>무엇을 넣고 뺐나</h3>
        <ul>
          <li><strong>새 계약만</strong> — 「갱신」으로 신고된 계약은 뺐습니다. 갱신요구권을 쓰면 5%까지만 올릴 수 있어 새로 구하는 값보다 낮은 때가 많습니다. 갱신인지 적히지 않은 계약은 가려낼 수 없어 넣었습니다.</li>
          <li><strong>임대 단지로 보이는 계약</strong> — 공공임대와 청년주택은 월세를 시세보다 낮게 정합니다. 신고 자료에는 이를 가리는 칸이 없어, 이런 집에 많은 100만원 단위로 떨어지지 않는 보증금(4,992만원 등)의 계약을 뺐습니다. 그래도 일부는 남아 있어 유난히 싼 건물은 공고로 뽑는 임대주택일 수 있습니다.</li>
          <li><strong>관리비</strong> — 신고 자료에 없습니다. 월세가 낮은 대신 관리비가 높은 집도 있으니 계약 전에 금액과 포함 항목을 물어보고 <a href="rent.html">월세 실부담 계산기</a>에 함께 넣어 보세요.</li>
          <li><strong>최근 한 달은 덜 찬 자료</strong> — 계약하고 30일 안에 신고하면 되어서 얼마 전 계약은 빠져 있을 수 있습니다. 보증금 6,000만원 이하이면서 월세 30만원 이하인 계약은 <a href="guide-rent-report.html">신고 대상</a>이 아니라 싼 월세는 실제보다 적게 잡힙니다.</li>
        </ul>
        <h3>계약의 절반이 들어 있는 범위</h3>
        <p>맞춘 월세를 싼 순서로 늘어놓고 아래 4분의 1과 위 4분의 1을 뺀 구간입니다. 부르는 월세가 이 범위보다 위라면 신축이거나 역에서 가까운 까닭이 있는지, 아래라면 층이나 수리 상태, 관리비를 함께 살펴볼 만합니다. 같은 건물의 계약이 있으면 그 값이 더 가깝습니다.</p>
      </div>
      <p class="result-note">지난 계약의 값이고 앞으로의 월세를 뜻하지 않습니다. 단독·다가구의 원룸은 이 자료에 들어 있지 않습니다. 매매와 전세는 <a href="apt-price.html">아파트</a>, <a href="villa-price.html">빌라</a>, <a href="officetel-price.html">오피스텔</a> 실거래가에 있습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("자료는 어디서 오고 언제 바뀌나요?", ["국토교통부의 아파트, 연립·다세대, 오피스텔 전월세 실거래가를 공공데이터포털에서 하루 한 번 받습니다. 이번 달과 그 앞 석 달에 맺은 계약을 봅니다. 자료를 받지 못한 날에는 지난번에 받은 값을 그대로 보여 줍니다."]),
        ("원룸 월세도 여기서 보나요?", ["오피스텔과 도시형생활주택, 다세대주택의 원룸은 전용 40㎡ 이하에 들어 있습니다. 건물 전체가 한 채인 다가구주택의 원룸은 다른 자료라 들어 있지 않습니다. 근처 오피스텔이나 빌라의 값을 견줘 보는 데 쓰세요."]),
        ("보증금을 올리면 월세가 얼마나 내려가나요?", [f"이 표의 비율(연 {rate_text}%)로는 보증금 1,000만원에 월 {1000 * RATE / 1200 * 10000:,.0f}원입니다. 새로 맺는 계약에서는 집주인과 정하기 나름입니다. 어느 쪽이 덜 드는지는 <a href='guide-deposit-vs-rent.html'>보증금을 올릴까 월세를 더 낼까</a>에서 견줬습니다."]),
        ("「—」로 나오는 곳은 왜 그런가요?", [f"계약이 {MIN_N}건보다 적거나, 맞춘 보증금이 그 지역의 월세집에는 너무 큰 경우입니다. 보증금 1억원을 넣으면 월세가 남지 않는 집이 많은 지역이 그렇습니다. 보증금을 낮춰 고르면 값이 나옵니다."]),
        ("이 값으로 계약해도 되나요?", ["참고용입니다. 층과 방향, 옵션, 수리 상태, 주차가 반영되지 않은 값이고 계약이 한두 건뿐인 건물이 많습니다. 특정 건물이나 지역을 추천하지 않습니다. 낸 월세는 조건이 맞으면 <a href='rent-tax-credit.html'>월세 세액공제</a>로 일부를 돌려받을 수 있습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-load.js", "js/rent-price.js"],
                disclaimer="본 시세는 국토교통부에 신고된 계약을 셈한 참고용입니다. 실제 월세는 층과 상태, 관리비에 따라 다릅니다.")

def rent_files():
    """apt/ 아래에 둘 파일. r-<글자>.json은 시·군·구 표, r-<글자>-<코드>.json은 건물마다 계약"""
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"; out = {}
    for k in has():
        regs, key = known(k), R[k]["key"]
        out[f"r-{key}.json"] = dump({"at": max(r["at"] for r in regs.values()), "r": [region_line(c, regs[c], k) for c in SGG if c in regs]})
        for c, r in regs.items():
            s, n = SGG[c]; out[f"r-{key}-{c}.json"] = dump({"n": n if n.startswith(s) else f"{s} {n}", "at": r["at"], "from": r["from"], "x": r["w"]["x"], "b": r["w"]["b"]})
    return out

if __name__ == "__main__":   # verify.js용: python3 pages_rent.py [files] < {"apt": …, "villa": …, "offi": …}
    data = json.load(sys.stdin)
    for k, v in data.items(): DATA[k] = v
    site_core.APTPRICE, site_core.VILLAPRICE, site_core.OFFIPRICE = DATA["apt"], DATA["villa"], DATA["offi"]
    sys.stdout.write(json.dumps(rent_files(), ensure_ascii=False) if "files" in sys.argv[1:] else rent_page())
