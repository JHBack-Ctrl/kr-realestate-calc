# LH 임대 모집공고(2026-12-29) — tools/data/applyhome.json의 LH 임대 공고만 모아 마감이 가까운 순서로 그린다.
# 카드와 날짜 줄은 청약 달력(pages_schedule.card)과 같은 것이다. 「접수 중」「마감 D-3」처럼 오늘에 따라 바뀌는 말과 끝난 공고를 내리는 일은 js/lh-rental.js가 한다.
# 유형별 소득·자산·임대료 표는 guide-public-rental-types, 발표까지 걸리는 날은 guide-lh-rental이 맡는다. 여기에 옮겨 적지 말 것.
from site_core import *
from pages_schedule import KIND_CAT, REGIONS, LH_HOME, card, close_only, esc, options, receipt_rows, stamp_text

LH_ORDER = ["국민임대", "행복주택", "영구임대", "통합공공임대", "매입임대", "전세임대", "공공임대", "50년 공공임대", "10년 공공임대"]
LH_STATS = json.load(open(os.path.join(ROOT, "tools/data/guide_stats.json"), encoding="utf-8"))["lh"]

def lh_items(data): return [it for it in data["items"] if it["kind"] == "LH 임대" and receipt_rows(it)]
def lh_sub(it): return it["sub"] or "LH 임대"
def lh_region(it): return it["region"] if it["region"] in REGIONS else "기타"
def lh_end(it): return max(v[1] for _, v in receipt_rows(it))
def lh_subs(items):
    have = {lh_sub(it) for it in items}
    return [s for s in LH_ORDER if s in have] + sorted(have - set(LH_ORDER))

def lh_summary(data, items):
    """유형별 건수. 받은 날에 마감 전인 공고만 센다(빌드한 날이 아니라 받은 날이라 멱등은 그대로)"""
    day = data["fetched"][:10]; now = [it for it in items if lh_end(it) >= day]
    if not now: return ""
    rows = ""
    for s in lh_subs(now):
        its = [it for it in now if lh_sub(it) == s]; where = [r for r in REGIONS + ["기타"] if any(lh_region(it) == r for it in its)]
        rows += f'<tr><th scope="row">{esc(s)}</th><td>{len(its)}건</td><td class="tx">{", ".join(where)}</td></tr>'
    at = (data.get("got") or {}).get("lh06", data["fetched"])
    return f'''
    <section class="card" aria-labelledby="lh-sum-t">
      <h2 id="lh-sum-t">유형별로 보면</h2>
      <p class="hint">{stamp_text(at)}에 받은 자료에서 신청이 끝나지 않은 공고 {len(now)}건입니다.</p>
      <div class="table-wrap" id="lh-sum"><table class="tbl nowrap-head"><thead><tr><th scope="col">유형</th><th scope="col">공고</th><th scope="col">지역</th></tr></thead><tbody>{rows}</tbody></table></div>
      <p class="result-note">유형마다 소득과 자산 기준, 임대료, 살 수 있는 기간이 다릅니다. <a href="guide-public-rental-types.html">공공임대 종류 비교</a>에서 내가 넣을 수 있는 유형을 먼저 보세요.</p>
    </section>'''

def lh_list(data):
    items = lh_items(data)
    if not items:
        return f'''
    <section class="card" id="lh-empty">
      <h2>모집공고</h2>
      <p>LH 임대 공고 자료를 아직 받지 못했습니다. 지금 모집하는 곳은 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>에서 볼 수 있습니다.</p>
    </section>'''
    items = sorted(items, key=lambda it: (lh_end(it), it["name"], it["id"]))
    regions = [r for r in REGIONS + ["기타"] if any(lh_region(it) == r for it in items)]
    cards = "".join(f'<div class="lh-item" data-sub="{esc(lh_sub(it))}">{card(it)[2]}</div>' for it in items)
    at = (data.get("got") or {}).get("lh06", data["fetched"])
    return f'''
    <section class="card" id="lh-card" aria-labelledby="lh-t" data-at="{at[:10]}">
      <h2 id="lh-t">신청할 수 있는 공고 <span class="sch-n" id="lh-n" role="status"></span></h2>
      <p class="notice" id="lh-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 올라온 공고는 <a href="{LH_HOME}" target="_blank" rel="noopener">LH청약플러스</a>에서 확인하세요.</p>
      <div class="grid-2">
        <div class="field"><label for="lh-region">지역</label><select id="lh-region" autocomplete="off">{options([("", "전국 모두")] + [(r, r) for r in regions])}</select></div>
        <div class="field"><label for="lh-sub">유형</label><select id="lh-sub" autocomplete="off">{options([("", "모든 유형")] + [(esc(s), esc(s)) for s in lh_subs(items)])}</select></div>
      </div>
      <div id="lh-open">{cards}</div>
      <button type="button" class="btn btn-ghost sch-all" id="lh-all" hidden></button>
      <p class="sch-none" id="lh-none" hidden>고른 조건에 맞는 공고가 없습니다. 지역이나 유형을 「모두」로 바꿔 보세요.</p>
      <details class="more-cards" id="lh-done-box" hidden><summary>신청이 끝난 공고&nbsp;<span class="sch-n" id="lh-done-n"></span></summary><div id="lh-done"></div></details>
      <p class="hint" style="margin-top:14px">{stamp_text(at)}에 받은 LH 공고입니다. 신청이 빨리 끝나는 공고부터 놓았습니다. 신청일이 자료에 없는 공고는 공고 마감일로 적었습니다.</p>
    </section>''' + lh_summary(data, items)

def lh_page(data=None):
    data = data or APPLYHOME
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == LH_PAGE); h1 = name; items = lh_items(data)
    if items:
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'; subs = lh_subs(items)
        title = f"LH 임대 모집공고 — {ym} {'·'.join(subs[:3])} 신청 일정"; h1 = f"{ym} LH 임대 모집공고"
        desc = f"{ym} LH 임대주택 모집공고를 신청 마감이 가까운 순서로 정리했습니다. {', '.join(subs[:5])} 공고를 지역과 유형으로 골라 신청일, 서류 접수, 당첨자 발표일을 볼 수 있습니다."
    k = {x["name"]: x["median"] for x in LH_STATS["kinds"]}
    related_ = ["jeonse-loan.html", "rent.html", "conversion.html", "moving.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">LH Rental</p>
      <h1>{h1.replace('LH 임대', 'LH&nbsp;임대')}</h1>
      <p class="hero-sub">국민임대와 행복주택, 영구임대 신청</p>
    </section>{lh_list(data)}{INLINE_AD}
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
        ("신청은 어디에서 하나요?", ["LH청약플러스 누리집이나 앱에서 합니다. 공고마다 「LH 공고 보기」를 누르면 그 공고로 바로 갑니다. 인터넷 신청이 어려운 고령자나 장애인을 위해 현장 접수를 함께 받는 공고도 있습니다."]),
        ("SH나 GH 같은 지역 공사 공고도 있나요?", ["없습니다. LH가 공공데이터포털에 공개한 임대주택 공고만 옮깁니다. 서울은 SH, 경기는 GH처럼 지역 공사가 따로 모집하는 임대주택은 그 공사 누리집에서 확인하세요."]),
        ("자료는 언제 바뀌나요?", ["하루 여러 번 받습니다. 받은 시각은 공고 목록 아래에 있습니다. LH 자료 서버에 연결되지 않은 날은 지난번에 받은 공고가 그대로 보입니다. 정정 공고가 나오면 다음에 받을 때 바뀝니다."]),
        ("아파트 분양 일정도 같이 볼 수 있나요?", ["<a href='subscription-schedule.html'>청약 달력</a>에 있습니다. 아파트와 오피스텔, 무순위, 민간임대, LH 상가와 토지까지 날짜별로 나옵니다."]),
        ("공고를 고르는 순서가 있나요?", ["없습니다. 신청이 빨리 끝나는 순서로만 놓습니다. 특정 단지를 추천하지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/lh-rental.js"],
                disclaimer="본 목록은 LH의 공개 자료를 옮긴 참고용입니다. 신청일과 자격은 반드시 공고문으로 확인하세요.")

LH_PAGES = {LH_PAGE: lh_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_lh.py < 자료.json
    import sys
    sys.stdout.write(lh_page(json.load(sys.stdin)))
