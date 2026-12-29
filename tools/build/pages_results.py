# 청약 경쟁률·당첨 가점 — 접수가 끝난 아파트·무순위 단지의 결과(tools/data/applyhome.json의 results)를 단지별로 그린다 (2026-12-22).
# 지난 결과만 보여 준다. 다음 청약의 당첨 가능성·예상 커트라인을 말하거나 단지를 추천하지 않는다.
# 경쟁률은 청약홈 화면의 「순위 내 경쟁률」(순위·지역마다 따로)이 아니라 언론이 쓰는 방식대로 1순위 접수 합계 ÷ 일반공급 세대수로 셈하고, 화면에 그렇게 적는다.
# 지역·종류·내 가점으로 거르는 일은 js/subscription-results.js가 한다. 자료는 바깥에서 온 것이라 글자는 모두 esc()를 거친다.
import datetime, re
from site_core import *
from pages_schedule import MAIN_REGIONS, REGIONS, APPLYHOME_HOME, esc, chips, day_long, day_short, stamp_text

REMNDR = "무순위"
def group_of(r): return REMNDR if r["src"] == "remndr" else "아파트"
def region_of(r): return r["region"] if r["region"] in REGIONS else "기타"
def anchor(r): return "r-" + re.sub(r"\D", "", r["id"].split("-")[0])

def short_types(types):
    """084.9904A → 84A. 같은 단지에 84A가 둘이면(84.99A·84.12A) 소수 둘째 자리까지 적는다"""
    ps = [re.match(r"^0*(\d+)(?:\.(\d+))?\s*(\S*)$", t["ty"]) for t in types]
    names = [m.group(1) + m.group(3) if m else t["ty"] for m, t in zip(ps, types)]
    return [f"{m.group(1)}.{(m.group(2) or '0')[:2]}{m.group(3)}" if m and names.count(n) > 1 else n for m, n in zip(ps, names)]

def ratio_text(req, supply):
    if not supply: return "—"
    if req < supply: return "미달"
    return f"{req / supply:,.1f}".removesuffix(".0") + " 대 1"

def score_num(v): return f"{v:.2f}".rstrip("0").rstrip(".")
def low(t):
    """그 주택형의 최저 당첨 가점. 해당지역이 있으면 해당지역, 없으면 다른 지역 가운데 가장 낮은 값"""
    s = t["score"]
    return s["local"][0] if "local" in s else min((v[0] for v in s.values()), default=None)

OTHER = {"gg": "기타경기", "etc": "기타지역"}
def score_cell(t):
    lo = low(t)
    if lo is None: return "<td>—</td>"
    main = "local" if "local" in t["score"] else min(t["score"], key=lambda k: t["score"][k][0])
    av = t["score"][main][2]
    sub = ([OTHER[main] + " 기준"] if main != "local" else []) + ([f"평균 {score_num(av)}"] if av is not None else []) + [f"{n} {score_num(t['score'][k][0])}점" for k, n in OTHER.items() if k in t["score"] and k != main]
    return f'<td class="lo"><b>{score_num(lo)}점</b>' + "".join(f"<small>{x}</small>" for x in sub) + "</td>"

def result_card(r):
    types, g = r["types"], group_of(r)
    sup, req = sum(t["supply"] for t in types), sum(t["r1"] for t in types)
    lows = [low(t) for t in types if low(t) is not None]
    what = "접수" if g == REMNDR else "1순위 접수"
    rows = "".join(f'<tr{f""" data-lo="{score_num(low(t))}" """.rstrip() if low(t) is not None else ""}><th scope="row">{esc(n)}</th><td>{t["supply"]:,}</td>'
                   f'<td>{t["r1"]:,}{f"""<small>2순위 {t["r2"]:,}</small>""" if t["r2"] and t["r1"] < t["supply"] else ""}</td><td>{ratio_text(t["r1"], t["supply"]).replace(" 대 1", ":1")}</td>{score_cell(t) if g != REMNDR else ""}</tr>'
                   for n, t in zip(short_types(types), types))
    head = ["주택형", "공급", what, "경쟁률"] + (["최저 가점"] if g != REMNDR else [])
    cut = f'<span class="c">최저 {score_num(min(lows))}점{"~" if len(set(lows)) > 1 else ""}</span>' if lows else ""
    when = f'발표 {day_short(r["winner"])}' if r["winner"] else f'접수 마감 {day_short(r["rend"])}'
    link = f'<a href="{esc(r["url"])}" target="_blank" rel="noopener">청약홈 공고 보기</a>' if r["url"] else f'<a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈에서 찾기</a>'
    return f'''
        <details class="res" id="{anchor(r)}" data-region="{region_of(r)}" data-group="{g}">
          <summary><span class="b"><span class="t">{esc(r["name"])}</span><span class="m">{region_of(r)} · {esc(r["kind"])} · {when}</span></span><span class="r"><b>{ratio_text(req, sup)}</b>{cut}</span></summary>
          <p class="sch-meta">{esc(r["addr"]) + " · " if r["addr"] else ""}{"공급" if g == REMNDR else "일반공급"}&nbsp;{sup:,}세대에 {what}&nbsp;{req:,}건</p>
          <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr>{"".join(f'<th scope="col">{h}</th>' for h in head)}</tr></thead><tbody>{rows}</tbody></table></div>
          <p class="sch-foot">{link}</p>
        </details>'''

def summary_table(results):
    """지역별 요약: 아파트만. 무순위는 몇 세대에 수십만 건이 몰려 평균을 흐린다"""
    apts = [r for r in results if group_of(r) != REMNDR]
    rows = ""
    for name, pick in [(x, lambda r, x=x: region_of(r) == x) for x in MAIN_REGIONS] + [("그 외 지역", lambda r: region_of(r) not in MAIN_REGIONS), ("전체", lambda r: True)]:
        rs = [r for r in apts if pick(r)]
        if not rs: continue
        ts = [t for r in rs for t in r["types"]]
        lows = [low(t) for t in ts if low(t) is not None]
        cls = ' class="total"' if name == "전체" else ""
        rows += f'<tr{cls}><th scope="row">{name}</th><td>{len(rs)}곳</td><td>{ratio_text(sum(t["r1"] for t in ts), sum(t["supply"] for t in ts))}</td><td>{f"{sum(lows) / len(lows):.1f}점" if lows else "—"}</td></tr>'
    if not rows: return ""
    first, last = min(r["rend"] for r in apts), max(r["rend"] for r in apts)
    # 달별 줄. 담아 둔 결과가 모집공고 넉 달치라 맨 앞 달과 맨 뒤 달은 일부만 든다(화면에 적음)
    months, mrows = sorted({r["rend"][:7] for r in apts}, reverse=True), ""
    for ym in months:
        ts = [t for r in apts if r["rend"][:7] == ym for t in r["types"]]; lows = [low(t) for t in ts if low(t) is not None]
        mrows += (f'<tr><th scope="row">{int(ym[:4])}년 {int(ym[5:])}월</th><td>{sum(r["rend"][:7] == ym for r in apts)}곳</td><td>{ratio_text(sum(t["r1"] for t in ts), sum(t["supply"] for t in ts))}</td>'
                  f'<td>{f"{sum(lows) / len(lows):.1f}점" if lows else "—"}</td></tr>')
    by_month = f'''
      <h3 style="margin-top:18px">접수가 끝난 달로 보면</h3>
      <div class="table-wrap" id="res-month"><table class="tbl nowrap-head"><thead><tr><th scope="col">달</th><th scope="col">단지</th><th scope="col">1순위 경쟁률</th><th scope="col">최저 가점 평균</th></tr></thead><tbody>{mrows}</tbody></table></div>
      <p class="result-note">최근 넉 달 안에 모집공고가 나온 단지만 담아 맨 아래 달은 일부만 들어 있습니다. 맨 위 달은 아직 당첨자를 발표하지 않은 단지의 가점이 빠져 있습니다.</p>''' if len(months) > 1 else ""
    return f'''
    <section class="card" aria-labelledby="res-sum-t">
      <h2 id="res-sum-t">지역별로 보면</h2>
      <p class="hint">{day_long(first)}부터 {day_long(last)}까지 접수가 끝난 아파트 {len(apts)}곳입니다.</p>
      <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">지역</th><th scope="col">단지</th><th scope="col">1순위 경쟁률</th><th scope="col">최저 가점 평균</th></tr></thead><tbody>{rows}</tbody></table></div>
      <p class="result-note">1순위 경쟁률은 그 지역 단지의 1순위 접수 건수를 모두 더해 일반공급 세대수 합계로 나눈 값이고, 최저 가점 평균은 주택형마다 나온 최저 당첨 가점의 평균입니다.</p>{by_month}
    </section>'''

def results_list(data):
    results = [r for r in data.get("results") or [] if r["types"]]
    if not results:
        return f'''
    <section class="card" id="res-empty">
      <h2>단지별 결과</h2>
      <p>경쟁률 자료를 아직 받지 못했습니다. 지난 단지의 경쟁률과 당첨 가점은 <a href="{APPLYHOME_HOME}" target="_blank" rel="noopener">청약홈</a>의 「청약일정 및 통계」에서 볼 수 있습니다.</p>
    </section>'''
    results = sorted(results, key=lambda r: (r["rend"], r["name"], r["id"]), reverse=True)
    groups = [g for g in ("아파트", REMNDR) if any(group_of(r) == g for r in results)]
    gchips = chips("r-group", "종류", [(g, "아파트" if g == "아파트" else "무순위·잔여세대") for g in groups]) if len(groups) > 1 else ""
    at = (data.get("got") or {}).get("cmpet") or data["fetched"]
    return summary_table(results) + f'''
    <section class="card" id="res-card" aria-labelledby="res-t">
      <h2 id="res-t">단지별 결과 <span class="sch-n" id="n-res" role="status"></span></h2>
      {gchips}
      {chips("r-region", "지역", [("", "전체")] + [(r, r) for r in MAIN_REGIONS] + [("etc", "그 외 지역")])}
      <div class="field" id="my-field">
        <label for="my">내 청약 가점 (선택)</label>
        <div class="input-wrap"><input id="my" type="number" inputmode="numeric" min="0" max="84" step="1" placeholder="54"><span class="suffix">점</span></div>
        <p class="field-help" id="my-note" aria-live="polite">넣으면 최저 당첨 가점이 내 점수 이하였던 주택형을 표시합니다. 점수를 모르면 <a href="subscription.html">청약 가점 계산기</a>에서 계산하세요.</p>
      </div>
      <div id="res-list">{"".join(result_card(r) for r in results)}
      </div>
      <button type="button" class="btn btn-ghost sch-all" id="res-all" hidden></button>
      <p class="sch-none" id="res-none" hidden>고른 조건에 맞는 단지가 없습니다. 지역을 「전체」로 바꿔 보세요.</p>
      <p class="hint" id="res-hint" style="margin-top:14px">청약홈 경쟁률 자료, {stamp_text(at)}에 받았습니다. 최근 넉 달 안에 모집공고가 나온 단지만 담았습니다.</p>
    </section>'''

def results_page(data=None):
    data = data or APPLYHOME
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == RESULT_PAGE)
    if data.get("results"):
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f"청약 경쟁률·당첨 가점 — {ym} 단지별 1순위 경쟁률과 최저 가점"
        desc = f"최근 접수가 끝난 아파트의 청약 경쟁률과 당첨 가점을 단지별로 정리했습니다({ym} 기준). 주택형마다 1순위 접수 건수, 경쟁률, 최저·평균 당첨 가점을 서울·경기·인천·그 외 지역으로 나눠 볼 수 있습니다."
    related_ = ["subscription.html", "dsr.html", "home-buying-cash.html", "acquisition-tax.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Results</p>
      <h1>청약 <span style="white-space:nowrap">경쟁률·</span>당첨 가점</h1>
      <p class="hero-sub">접수가 끝난 아파트가 몇 대 1이었고 몇 점에 당첨됐는지 단지와 주택형별로 정리했습니다</p>
    </section>{results_list(data)}{INLINE_AD}
    <section class="card">
      <h2>경쟁률과 당첨 가점 읽는 법</h2>
      <div class="prose">
        <ul>
          <li><strong>1순위 경쟁률</strong> — 1순위 접수 건수(해당지역과 기타지역 합계)를 일반공급 세대수로 나눈 값입니다. 특별공급은 들어 있지 않습니다. 청약홈 화면은 순위와 지역마다 따로 나눈 경쟁률을 보여 주어 숫자가 다를 수 있습니다.</li>
          <li><strong>미달</strong> — 1순위 접수가 공급 세대수보다 적었다는 뜻입니다. 남은 물량은 2순위로 넘어갑니다.</li>
          <li><strong>최저 가점</strong> — 가점제로 당첨된 사람 가운데 가장 낮은 점수입니다. 흔히 커트라인이라고 부릅니다. 해당지역 기준이고, 다른 지역 거주자 점수가 따로 나온 주택형은 아래에 함께 적었습니다. 해당지역 점수가 없으면 다른 지역 점수를 쓰고 「기타지역 기준」처럼 적습니다. 점수대마다 몇 곳이 있었는지는 <a href="guide-subscription-cutoff.html">당첨 가점 커트라인</a>에서 셌습니다.</li>
          <li><strong>「—」</strong> — 아직 당첨자 발표 전이거나, 가점제로 뽑지 않았거나, 미달이라 점수가 나오지 않은 주택형입니다. 국민주택은 가점이 아니라 납입 횟수와 금액으로 뽑아 점수가 없습니다.</li>
        </ul>
        <h3>최저 가점을 볼 때 함께 볼 것</h3>
        <ul>
          <li><strong>같은 단지에서도 주택형마다 다릅니다.</strong> 공급이 몇 세대뿐인 주택형은 한두 사람 점수로 커트라인이 정해집니다. 공급 세대수를 같이 보세요.</li>
          <li><strong>추첨제 물량이 따로 있습니다.</strong> 민영주택은 면적과 지역에 따라 일부를 추첨으로 뽑으므로 최저 가점보다 낮은 점수로 당첨된 사람도 있습니다.</li>
          <li><strong>4인 가구가 받을 수 있는 최고점은 69점입니다.</strong> 무주택 15년(32점)과 통장 15년(17점)을 채우고 부양가족이 3명(20점)일 때입니다. <a href="guide-subscription-points-examples.html">가족 수별 점수 예시</a>를 보세요.</li>
        </ul>
      </div>
      <p class="result-note">지난 결과이고 다음 청약의 커트라인이나 당첨 여부를 뜻하지 않습니다. 접수를 앞둔 단지는 <a href="{SCHEDULE_PAGE}">청약 달력</a>에 있습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("당첨 가점은 언제 나오나요?", ["경쟁률은 접수가 끝나면 청약홈에 올라오고, 당첨 가점은 당첨자 발표 뒤에 나옵니다. 이 화면은 자료를 하루 여러 번 받으므로 그 뒤 처음 받을 때 채워집니다."]),
        ("내 점수가 최저 가점보다 높으면 당첨되나요?", ["그 단지에 넣었다면 그 주택형의 가점제 커트라인은 넘은 점수였다는 뜻일 뿐입니다. 커트라인은 단지, 주택형, 시기마다 달라지고 같은 점수면 통장 가입 기간이 긴 사람을 먼저 뽑습니다. 이 화면은 당첨 가능성을 계산하지 않습니다."]),
        ("자료는 어디서 오나요?", ["한국부동산원의 「청약홈 청약접수 경쟁률」 자료를 공공데이터포털에서 받아 옮깁니다. LH·SH처럼 청약홈이 아닌 곳에서 접수한 단지는 빠져 있을 수 있습니다. 이 화면과 청약홈이 다르면 청약홈이 맞습니다."]),
        ("내가 넣은 가점은 어디로 가나요?", ["어디로도 보내지 않습니다. 브라우저 안에서만 견주고, 화면을 닫으면 사라집니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/subscription-results.js"],
                disclaimer="본 결과는 청약홈의 공개 자료를 옮긴 참고용입니다. 지난 결과이며 다음 청약의 당첨 여부를 뜻하지 않습니다.")

RESULT_PAGES = {RESULT_PAGE: results_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_results.py < 자료.json
    import sys
    sys.stdout.write(results_page(json.load(sys.stdin)))
