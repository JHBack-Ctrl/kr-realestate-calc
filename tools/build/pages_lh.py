# LH 임대 모집공고(2026-12-29) — tools/data/applyhome.json의 LH 임대 공고만 모아 마감이 가까운 순서로 그린다.
# 카드와 날짜 줄은 청약 달력(pages_schedule.card)과 같은 것이다. 「접수 중」「마감 D-3」처럼 오늘에 따라 바뀌는 말과 끝난 공고를 내리는 일은 js/lh-rental.js가 한다.
# 마이홈 자료(tools/data/myhome.json, 2026-12-29)에서 LH 목록에 없는 매입임대·전세임대·신혼희망타운 임대와 지방공사 공고, 단지별 보증금·월세를 더한다.
# 공공분양·잔여세대(public-sale.html)도 같은 자료와 같은 스크립트로 여기서 그린다.
# 유형별 소득·자산·임대료 표는 guide-public-rental-types, 발표까지 걸리는 날은 guide-lh-rental이 맡는다. 여기에 옮겨 적지 말 것.
import re
from site_core import *
from pages_schedule import KIND_CAT, REGIONS, LH_HOME, card, close_only, esc, options, receipt_rows, stamp_text

LH_ORDER = ["국민임대", "행복주택", "영구임대", "통합공공임대", "매입임대", "전세임대", "장기전세", "공공임대", "50년 공공임대", "10년 공공임대"]
LH_STATS = json.load(open(os.path.join(ROOT, "tools/data/guide_stats.json"), encoding="utf-8"))["lh"]

MH_HOME = "https://www.myhome.go.kr/"
SUB_NAMES = {"50년임대": "50년 공공임대", "10년임대": "10년 공공임대"}   # 마이홈이 쓰는 이름을 LH 이름에 맞춘다
_bare = lambda n: re.sub(r"\s+", "", re.sub(r"^(\s*(\[[^\]]*(정정|재게시)[^\]]*\]|\([^)]*정정[^)]*\)))+", "", n))

def mh_item(m):
    """마이홈 공고를 청약 달력 카드가 읽는 모양으로"""
    return {"src": "mh", "kind": "LH 임대" if m["org"] == "LH" else m["org"], "sub": SUB_NAMES.get(m["sub"], m["sub"]), "flags": [], "rcpt": m["rcpt"], "special": [], "r1": {}, "r2": {}, "general": [],
            "id": "m" + m["id"], "name": m["name"], "region": m["region"], "addr": "", "units": 0, "notice": m["notice"], "close": m["rcpt"][1], "winner": m["win"], "contract": [], "movein": "",
            "url": m["url"], "homes": m["homes"], "to": (m["url"], "LH 공고 보기") if m["org"] == "LH" and m["url"] else (m["page"], "마이홈에서 공고 보기")}

def lh_items(data, homes):
    """LH 목록에 마이홈 공고를 합친다. 같은 공고(번호, 또는 이름과 마감일)는 LH 것을 쓰고 단지별 금액만 붙인다"""
    out = [dict(it) for it in data["items"] if it["kind"] == "LH 임대" and receipt_rows(it)]
    by_id = {it["id"]: it for it in out}; by_name = {(_bare(it["name"]), lh_end(it)): it for it in out}
    for m in homes["items"]:
        if m["op"] != "rent": continue
        it = by_id.get(m["pan"]) or (by_name.get((_bare(m["name"]), m["rcpt"][1])) if m["org"] == "LH" else None)
        if not it: out.append(mh_item(m)); continue
        it["homes"] = m["homes"]
        if m["rcpt"][1] > lh_end(it):   # LH 자료의 마감일이 첫날뿐인 상시 모집이 있다. 아직 받는 공고를 끝난 것으로 보이지 않게 늦은 날을 쓴다
            it["rcpt"] = m["rcpt"]; it["close"] = m["rcpt"][1]
            if it.get("plan"): it["plan"] = {k: v for k, v in it["plan"].items() if k not in ("rcpts", "time")}
    return out

SHOW_HOMES = 3
def homes_list(rows):
    """단지별 금액 줄. 셋이 넘으면 접는다"""
    if not rows: return ""
    li = [f'<li><span>{esc(n)}{f"<i>{esc(m)}</i>" if m else ""}</span><b>{v}</b></li>' for n, m, v in rows]
    more = f'<details class="homes-more"><summary>나머지 {len(li) - SHOW_HOMES}곳 더 보기</summary><ul class="homes">{"".join(li[SHOW_HOMES:])}</ul></details>' if len(li) > SHOW_HOMES else ""
    return f'\n          <ul class="homes">{"".join(li[:SHOW_HOMES])}</ul>{more}'

def _meta(h, verb): return " · ".join(x for x in (h["area"], f'{h["units"]:,}세대{verb}' if h["units"] else "") if x)
def rent_homes(it):
    rows = [(h["name"] or h["area"], _meta(h if h["name"] else {**h, "area": ""}, " 모집"), f'보증금&nbsp;{man_won(h["deposit"])}<wbr> · 월&nbsp;{man_won(h["rent"])}') for h in it.get("homes") or [] if h["deposit"] or h["rent"]]
    if rows: return homes_list([r for r in rows if r[0]])
    areas = list(dict.fromkeys(h["area"] for h in it.get("homes") or [] if h["area"]))   # 매입임대는 금액 없이 모집하는 시·군·구만 온다
    return f'\n          <p class="sch-meta homes-area">모집 지역 {esc(", ".join(areas))}</p>' if areas else ""

def lh_sub(it): return it["sub"] or "LH 임대"
def lh_regions(it): return [r for r in it["region"].split() if r in REGIONS] or ["기타"]
def region_opts(items): return [r for r in REGIONS + ["기타"] if any(r in lh_regions(it) for it in items)]
def lh_end(it): return max(v[1] for _, v in receipt_rows(it))
def lh_subs(items):
    have = {lh_sub(it) for it in items}
    return [s for s in LH_ORDER if s in have] + sorted(have - set(LH_ORDER))

def got_at(data, homes):
    """목록 아래에 적는 받은 시각. 두 자료를 다른 때 받았으면 더 오래된 쪽"""
    t = [(data.get("got") or {}).get("lh06", data["fetched"])] if any(it["src"].startswith("lh") for it in data["items"]) else []
    return min(t + ([homes["got"]["rent"]] if (homes.get("got") or {}).get("rent") else []) or [data["fetched"]])

def lh_summary(data, homes, items):
    """유형별 건수. 받은 날에 마감 전인 공고만 센다(빌드한 날이 아니라 받은 날이라 멱등은 그대로)"""
    day = (data["fetched"] or homes["fetched"])[:10]; now = [it for it in items if lh_end(it) >= day]
    if not now: return ""
    rows = ""
    for s in lh_subs(now):
        its = [it for it in now if lh_sub(it) == s]; where = region_opts(its)
        rows += f'<tr><th scope="row">{esc(s)}</th><td>{len(its)}건</td><td class="tx">{", ".join(where)}</td></tr>'
    at = got_at(data, homes)
    return f'''
    <section class="card" aria-labelledby="lh-sum-t">
      <h2 id="lh-sum-t">유형별로 보면</h2>
      <p class="hint">{stamp_text(at)}에 받은 자료에서 신청이 끝나지 않은 공고 {len(now)}건입니다.</p>
      <div class="table-wrap" id="lh-sum"><table class="tbl nowrap-head"><thead><tr><th scope="col">유형</th><th scope="col">공고</th><th scope="col">지역</th></tr></thead><tbody>{rows}</tbody></table></div>
      <p class="result-note">유형마다 소득과 자산 기준, 임대료, 살 수 있는 기간이 다릅니다. <a href="guide-public-rental-types.html">공공임대 종류 비교</a>에서 내가 넣을 수 있는 유형을 먼저 보세요.</p>
    </section>'''

def list_card(items, at, titles, cards, subs, hint):
    """지역·종류로 거르는 공고 목록. js/lh-rental.js가 오늘에 맞춰 다시 놓는다"""
    head, kind, all_, old = titles
    return f'''
    <section class="card" id="lh-card" aria-labelledby="lh-t" data-at="{at[:10]}">
      <h2 id="lh-t">{head} <span class="sch-n" id="lh-n" role="status"></span></h2>
      <p class="notice" id="lh-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 올라온 공고는 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>와 <a href="{MH_HOME}" target="_blank" rel="noopener">마이홈포털</a>에서 확인하세요.</p>
      <div class="grid-2">
        <div class="field"><label for="lh-region">지역</label><select id="lh-region" autocomplete="off">{options([("", "전국 모두")] + [(r, r) for r in region_opts(items)])}</select></div>
        <div class="field"><label for="lh-sub">{kind}</label><select id="lh-sub" autocomplete="off">{options([("", all_)] + [(esc(s), esc(s)) for s in subs])}</select></div>
      </div>
      <div id="lh-open">{cards}</div>
      <button type="button" class="btn btn-ghost sch-all" id="lh-all" hidden></button>
      <p class="sch-none" id="lh-none" hidden>고른 조건에 맞는 공고가 없습니다. 지역이나 {kind}을 「모두」로 바꿔 보세요.</p>
      <details class="more-cards" id="lh-done-box" hidden><summary>{old}&nbsp;<span class="sch-n" id="lh-done-n"></span></summary><div id="lh-done"></div></details>
      <p class="hint" style="margin-top:14px">{hint}</p>
    </section>'''

def lh_list(data, homes):
    items = lh_items(data, homes)
    if not items:
        return f'''
    <section class="card" id="lh-empty">
      <h2>모집공고</h2>
      <p>LH 임대 공고 자료를 아직 받지 못했습니다. 지금 모집하는 곳은 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>와 <a href="{MH_HOME}" target="_blank" rel="noopener">마이홈포털</a>에서 볼 수 있습니다.</p>
    </section>'''
    items = sorted(items, key=lambda it: (lh_end(it), it["name"], it["id"]))
    cards = "".join(f'<div class="lh-item" data-sub="{esc(lh_sub(it))}">{card(it, more=rent_homes(it), to=it.get("to"))[2]}</div>' for it in items)
    at = got_at(data, homes)
    hint = f"{stamp_text(at)}에 받은 LH{'와 마이홈' if any(it['src'] == 'mh' or it.get('homes') for it in items) else ''} 공고입니다. 신청이 빨리 끝나는 공고부터 놓았습니다. 신청일이 자료에 없는 공고는 공고 마감일로 적었습니다."
    if any(it.get("homes") for it in items): hint += " 보증금과 월세는 단지마다 하나씩만 공개된 금액이라 면적과 소득에 따라 다릅니다."
    return list_card(items, at, ("신청할 수 있는 공고", "유형", "모든 유형", "신청이 끝난 공고"), cards, lh_subs(items), hint) + lh_summary(data, homes, items)

def lh_page(data=None, homes=None):
    data = data or APPLYHOME; homes = homes or MYHOME
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == LH_PAGE); h1 = name; items = lh_items(data, homes)
    if items:
        day = data["fetched"] or homes["fetched"]; ym = f'{day[:4]}년 {int(day[5:7])}월'; subs = lh_subs(items)
        title = f"LH 임대 모집공고 — {ym} {'·'.join(subs[:3])} 신청 일정"; h1 = f"{ym} LH 임대 모집공고"
        desc = f"{ym} LH 임대주택 모집공고를 신청 마감이 가까운 순서로 정리했습니다. {', '.join(subs[:5])} 공고를 지역과 유형으로 골라 신청일, 서류 접수, 당첨자 발표일을 볼 수 있습니다."
    k = {x["name"]: x["median"] for x in LH_STATS["kinds"]}
    related_ = ["jeonse-loan.html", "rent.html", "conversion.html", "moving.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    hero = "매입임대와 전세임대, 지방공사 공고까지" if any(it["src"] == "mh" for it in items) else "국민임대와 행복주택, 영구임대 신청"
    main = f'''    <section class="hero">
      <p class="eyebrow">LH Rental</p>
      <h1>{h1.replace('LH 임대', 'LH&nbsp;임대')}</h1>
      <p class="hero-sub">{hero}</p>
    </section>{lh_list(data, homes)}{INLINE_AD}
    <section class="card">
      <h2>공고문을 열면 먼저 볼 것</h2>
      <div class="prose">
        <ol>
          <li><strong>바로 입주인지 예비입주자인지</strong> — 이름에 「예비입주자 모집」이 붙은 공고는 지금 빈집을 나눠 주는 것이 아니라 순번을 받아 두는 것입니다. 앞사람이 나가야 차례가 오므로 입주할 때를 정할 수 없습니다.</li>
          <li><strong>신청 자격을 보는 날</strong> — 나이, 무주택, 소득과 자산은 대체로 모집공고를 낸 날을 기준으로 봅니다. 신청하는 날이 아닙니다.</li>
          <li><strong>사는 곳에 따른 순위</strong> — 그 시·군·구나 붙어 있는 곳에 사는 사람을 먼저 뽑는 공고가 많습니다. 다른 지역에서도 신청할 수 있는지는 공고문의 순위 표에 있습니다.</li>
          <li><strong>보증금과 월세를 바꿀 수 있는지</strong> — 보증금을 더 내고 월세를 줄이거나 그 반대로 바꿀 수 있는 단지가 있습니다. 한도와 전환 이율은 공고문에 있습니다.</li>
        </ol>
      </div>
    </section>
    <section class="card">
      <h2>신청한 뒤에는</h2>
      <div class="prose">
        <p>인터넷으로 신청하고 나면 서류를 낼 사람을 먼저 발표하고, 그 사람들의 서류로 소득과 자산을 조회한 뒤 당첨자를 발표합니다. 서류는 신청할 때가 아니라 <strong>대상자로 뽑힌 뒤에</strong> 냅니다. 이 기간을 놓치면 포기한 것으로 봅니다.</p>
        <p>이 조회 때문에 결과가 늦습니다. {LH_STATS["from"]}부터 {LH_STATS["to"]}까지 나온 공고 {LH_STATS["n"]}건은 신청이 끝나고 당첨자를 발표하기까지 가운데값이 <strong>{LH_STATS["median"]}일</strong>이었고, 국민임대는 {k["국민임대"]}일, 행복주택은 {k["행복주택"]}일이었습니다. 유형별 표와 이사 날짜를 잡는 법은 <a href="guide-lh-rental.html">LH 임대, 신청부터 발표까지 걸리는 날</a>에 있습니다.</p>
        <p>기다리는 동안 다른 집을 구해야 한다면 <a href="guide-policy-loan-compare.html">정책대출 비교</a>와 <a href="jeonse-loan.html">전세자금대출 이자 계산기</a>로 월 부담을 견줘 볼 수 있습니다.</p>
      </div>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("신청은 어디에서 하나요?", ["LH 공고는 LH청약플러스 누리집이나 앱에서 합니다. 「LH 공고 보기」를 누르면 그 공고로 바로 갑니다. 지방공사 공고는 「마이홈에서 공고 보기」를 눌러 신청할 곳과 전화번호를 확인하세요. 인터넷 신청이 어려운 고령자나 장애인을 위해 현장 접수를 함께 받는 공고도 있습니다."]),
        ("SH나 GH 같은 지역 공사 공고도 있나요?", ["마이홈포털에 공고를 올린 지방공사 것은 함께 나옵니다. 다만 서울의 SH와 경기의 GH 공고는 2026년 12월에 받은 자료에 들어 있지 않았습니다. 두 공사가 모집하는 임대주택은 각 누리집에서 확인하세요."]),
        ("자료는 언제 바뀌나요?", ["하루 여러 번 받습니다. 받은 시각은 공고 목록 아래에 있습니다. LH 자료 서버에 연결되지 않은 날은 지난번에 받은 공고가 그대로 보입니다. 정정 공고가 나오면 다음에 받을 때 바뀝니다."]),
        ("매입임대와 전세임대는 무엇이 다른가요?", ["매입임대는 LH가 사들인 다세대주택이나 오피스텔 같은 집을 빌려주는 것이고, 전세임대는 내가 살 집을 고르면 LH가 집주인과 전세계약을 맺고 다시 빌려주는 것입니다. 전세임대는 집이 정해져 있지 않아 목록에 단지와 금액이 없습니다. 유형별 자격과 임대료는 <a href='guide-public-rental-types.html'>공공임대 종류 비교</a>에 있습니다."]),
        ("LH가 파는 아파트도 있나요?", ["<a href='public-sale.html'>공공분양·잔여세대</a>에 모아 두었습니다. 새로 분양하는 단지와 선착순으로 계약하는 잔여세대의 분양가와 계약금을 볼 수 있습니다."]),
        ("아파트 분양 일정도 같이 볼 수 있나요?", ["<a href='subscription-schedule.html'>청약 달력</a>에 있습니다. 아파트와 오피스텔, 무순위, 민간임대, LH 상가와 토지까지 날짜별로 나옵니다."]),
        ("공고를 고르는 순서가 있나요?", ["없습니다. 신청이 빨리 끝나는 순서로만 놓습니다. 특정 단지를 추천하지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/lh-rental.js"],
                disclaimer="본 목록은 LH와 마이홈포털의 공개 자료를 옮긴 참고용입니다. 신청일과 자격은 반드시 공고문으로 확인하세요.")

# ------------------------------------------------------------ 공공분양·잔여세대
SALE_NEW, SALE_LEFT = "새로 분양", "잔여세대"
def sale_sub(m): return SALE_LEFT if re.search("선착순|잔여|상시|매각|추가 ?입주자|추가모집", m["name"]) else SALE_NEW
def sale_price(h): return h["down"] + h["mid"] + h["rest"]
def sale_homes(m):
    return homes_list([(h["name"] or h["area"], _meta(h if h["name"] else {**h, "area": ""}, ""),
                        f'{man_won(sale_price(h))}<wbr> · 계약금&nbsp;{man_won(h["down"])}' if h["down"] else man_won(sale_price(h))) for h in m["homes"] if sale_price(h) >= 10000000 and (h["name"] or h["area"])])

def sale_card(m):
    it = mh_item(m); it.update(kind=m["org"], sub="", winner=m["win"] if sale_sub(m) == SALE_NEW else "")   # 잔여세대에 적힌 발표일은 뜻이 없는 날이 많다
    h = card(it, more=sale_homes(m), to=it["to"])[2]
    return f'<div class="lh-item" data-sub="{sale_sub(m)}">{h.replace("<span>" + esc(m["org"]) + "</span>", "<span>" + sale_sub(m) + "</span><span>" + esc(m["org"]) + "</span>", 1)}</div>'

def sale_table(items):
    """시·도별 가장 낮은 금액과 높은 금액. 받은 날에 신청이 끝나지 않은 공고만"""
    rows = {}
    for m in items:
        for h in m["homes"]:
            if sale_price(h) >= 10000000: rows.setdefault(h["sido"] or "기타", []).append((sale_price(h), h["name"] or h["area"]))
    if not rows: return ""
    tr = "".join(f'<tr><th scope="row">{r}</th><td>{len(rows[r])}곳</td><td>{man_won(min(rows[r])[0])}</td><td>{man_won(max(rows[r])[0])}</td></tr>' for r in REGIONS + ["기타"] if r in rows)
    return f'''
    <section class="card" aria-labelledby="sale-sum-t">
      <h2 id="sale-sum-t">지역별 분양가</h2>
      <p class="hint">위 공고에 적힌 단지별 금액 가운데 가장 낮은 것과 높은 것입니다. 단지마다 한 주택형의 금액만 공개돼 실제 분양가 범위는 더 넓을 수 있습니다.</p>
      <div class="table-wrap" id="sale-sum"><table class="tbl nowrap-head"><thead><tr><th scope="col">지역</th><th scope="col">단지</th><th scope="col">낮은 금액</th><th scope="col">높은 금액</th></tr></thead><tbody>{tr}</tbody></table></div>
    </section>'''

def sale_list(homes, items):
    if not items:
        return f'''
    <section class="card" id="lh-empty">
      <h2>분양 공고</h2>
      <p>공공분양 공고 자료를 아직 받지 못했습니다. 지금 파는 집은 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>와 <a href="{MH_HOME}" target="_blank" rel="noopener">마이홈포털</a>에서 볼 수 있습니다.</p>
    </section>'''
    at = (homes.get("got") or {}).get("sale", homes["fetched"]); day = homes["fetched"][:10]
    items = sorted(items, key=lambda m: (sale_sub(m) != SALE_NEW, m["rcpt"][1], m["name"]))
    subs = [s for s in (SALE_NEW, SALE_LEFT) if any(sale_sub(m) == s for m in items)]
    hint = f"{stamp_text(at)}에 받은 마이홈 공고입니다. 새로 분양하는 단지를 먼저 놓고, 그 안에서 신청이 빨리 끝나는 순서로 놓았습니다. 남은 세대수는 공고를 낸 때의 숫자라 지금은 더 적거나 다 팔렸을 수 있습니다."
    return list_card(items, at, ("계약할 수 있는 단지", "파는 방식", "모든 방식", "신청이 끝난 공고"), "".join(sale_card(m) for m in items), subs, hint) + sale_table([m for m in items if m["rcpt"][1] >= day])

def sale_page(homes=None):
    homes = homes or MYHOME
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == SALE_PAGE); h1 = name; items = [m for m in homes["items"] if m["op"] == "sale"]
    if items:
        ym = f'{homes["fetched"][:4]}년 {int(homes["fetched"][5:7])}월'
        title = f"공공분양·LH 잔여세대 선착순 분양 — {ym} 단지별 분양가와 계약금"; h1 = f"{ym} 공공분양·잔여세대"
    related_ = ["home-buying-cash.html", "acquisition-tax.html", "dsr.html", "loan.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Public Sale</p>
      <h1>{h1}</h1>
      <p class="hero-sub">LH와 지방공사가 파는 아파트의 분양가와 계약금</p>
    </section>{sale_list(homes, items)}{INLINE_AD}
    <section class="card">
      <h2>새로 분양하는 집과 잔여세대의 차이</h2>
      <div class="prose">
        <p>두 가지는 신청하는 방법부터 다릅니다. 새로 분양하는 단지는 정해진 며칠 동안 신청을 받아 청약통장과 순위로 당첨자를 뽑습니다. 잔여세대는 그렇게 뽑고도 남은 집이나 임대로 쓰다가 파는 집입니다. 먼저 온 순서로 동과 호수를 골라 계약하는 공고가 많습니다.</p>
        <div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">구분</th><th scope="col">새로 분양</th><th scope="col">잔여세대</th></tr></thead><tbody>
          <tr><th scope="row">고르는 방법</th><td>순위와 납입액, 추첨</td><td>선착순이나 순번 추첨</td></tr>
          <tr><th scope="row">동·호수</th><td>당첨된 뒤 추첨</td><td>남은 집에서 직접 선택</td></tr>
          <tr><th scope="row">신청 기간</th><td>며칠</td><td>다 팔릴 때까지, 길게는 1년 넘게</td></tr>
          <tr><th scope="row">무주택 조건</th><td>대부분 있음</td><td>공고마다 다름</td></tr>
        </tbody></table></div>
        <p>이름에 「유주택자 계약가능」이 붙은 공고는 집이 있어도 살 수 있습니다. 다만 집이 있으면 취득세율이 올라갈 수 있고 대출 한도도 달라집니다.</p>
      </div>
    </section>
    <section class="card">
      <h2>계약하기 전에 볼 것</h2>
      <div class="prose">
        <ol>
          <li><strong>중도금과 잔금을 언제 내는지</strong> — 이미 지어진 집은 중도금 없이 잔금을 한꺼번에 내는 공고가 많습니다. 계약금이 적어도 두세 달 안에 나머지를 마련해야 할 수 있으니 대출이 나오는지 먼저 확인하세요.</li>
          <li><strong>할부나 정액 계약금 조건</strong> — 「계약금 1,000만원」이나 「5년 무이자 할부」처럼 조건이 붙은 단지가 있습니다. 할부를 다 내기 전에는 소유권을 넘겨받지 못하는지도 공고문에서 봅니다.</li>
          <li><strong>전매제한과 거주의무</strong> — 공공분양은 되팔 수 없는 기간이나 직접 살아야 하는 기간이 붙기도 합니다. 단지와 분양가에 따라 다릅니다.</li>
          <li><strong>남은 집의 층과 방향</strong> — 표의 금액은 한 주택형의 것입니다. 남은 동·호수와 층별 금액은 공고문에 붙은 표나 전화로 확인합니다.</li>
        </ol>
      </div>
    </section>
    <section class="card">
      <h2>분양가 말고 더 드는 돈</h2>
      <div class="prose">
        <p>집값 2억원, 전용면적 85㎡ 이하인 집을 무주택자가 사면 취득세와 지방교육세가 <strong>220만원</strong>입니다. 여기에 등기 비용과 발코니 확장비, 이사비가 붙습니다. 분양받는 집은 중개보수가 없습니다. 처음 집을 사는 사람은 취득세를 200만원(40세 미만 등은 300만원)까지 덜 낼 수 있어 확인해 볼 만합니다(<a href="guide-first-home-acquisition.html">생애최초 취득세 감면</a>).</p>
        <p>대출까지 넣어 내 돈이 얼마나 필요한지는 <a href="home-buying-cash.html">집 살 때 필요한 현금 계산기</a>에 분양가를 넣어 보세요. 같은 동네에서 팔린 값은 <a href="apt-price.html">아파트 실거래가</a>에 있습니다.</p>
      </div>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("여기 있는 금액이 분양가 전부인가요?", ["아닙니다. 마이홈포털이 단지마다 한 주택형의 계약금, 중도금, 잔금만 공개해 그 합계를 적었습니다. 면적과 층에 따라 금액이 다르고 발코니 확장비는 빠져 있을 수 있습니다. 주택형별 금액은 공고문에서 확인하세요."]),
        ("민간 아파트 미분양도 나오나요?", ["나오지 않습니다. LH와 지방공사가 파는 집만 모았습니다. 민간 아파트의 무순위와 임의공급은 <a href='subscription-schedule.html#remn'>청약 달력의 무순위·잔여세대</a>에 있습니다."]),
        ("공매로 나온 집도 볼 수 있나요?", ["<a href='public-auction.html'>공매 주택 입찰 일정</a>에 따로 모았습니다. 온비드에 올라온 아파트와 빌라의 입찰일과 최저입찰가가 나옵니다."]),
        ("청약통장이 있어야 하나요?", ["새로 분양하는 단지는 대체로 있어야 합니다. 선착순으로 파는 잔여세대는 통장 없이 계약하는 공고가 많지만 단지마다 다르니 공고문의 신청 자격을 확인하세요."]),
        ("자료는 언제 바뀌나요?", ["하루 여러 번 받습니다. 받은 시각은 목록 아래에 있습니다. 자료 서버에 연결되지 않은 날은 지난번에 받은 공고가 그대로 보입니다."]),
        ("단지를 추천해 주나요?", ["추천하지 않습니다. 파는 방식과 신청이 끝나는 날의 순서로만 놓습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/lh-rental.js"],
                disclaimer="본 목록은 마이홈포털의 공개 자료를 옮긴 참고용입니다. 금액과 자격, 남은 세대는 반드시 공고문으로 확인하세요.")

LH_PAGES = {LH_PAGE: lh_page, SALE_PAGE: sale_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_lh.py [sale] < 자료.json (마이홈 자료는 "myhome" 칸에)
    import sys
    d = json.load(sys.stdin); mh = d.get("myhome") or {"fetched": "", "items": []}
    sys.stdout.write(sale_page(mh) if "sale" in sys.argv else lh_page(d, mh))
