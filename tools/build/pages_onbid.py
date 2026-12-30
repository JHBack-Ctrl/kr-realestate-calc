# 공매로 파는 집(2026-12-30) — tools/data/onbid.json(fetch_onbid.py가 하루 한 번 받음)으로 시·도별 표를 그리고, 물건 목록은 apt/onbid.json에 두어 js/onbid.js가 그린다.
# 물건이 900건 가까이 되어 카드를 HTML에 다 넣으면 폰에서 무겁다. 표와 문장의 숫자는 받은 날 기준이라 빌드한 날과 무관하다(멱등).
# 입찰보증금 비율, 잔금 기한, 우선매수처럼 법과 공고가 정하는 값은 원문을 확인하지 못해 적지 않고 공고문으로 넘긴다. 유찰되면 내려가는 폭만 받은 자료에서 센 값으로 적는다.
import statistics
from site_core import *
from pages_schedule import REGIONS, esc, options, stamp_text

ONBID_HOME = "https://www.onbid.co.kr/"
SGG_CODE = {tuple(v): k for k, v in json.load(open(os.path.join(ROOT, "tools", "data", "sgg.json"), encoding="utf-8")).items()}
TYPES = ["아파트", "빌라", "도시형생활주택", "단독·다가구", "기타"]
SELLERS = [("seize", "압류재산"), ("trust", "신탁사·금융기관 등"), ("gov", "국유·공유재산"), ("etc", "그 밖의 공매")]
GROUP = {"seize": "seize", "trust": "trust", "bank": "trust", "bankrupt": "trust", "state": "gov", "public": "gov"}   # 나머지(유입·수탁·공공개발재산)는 그 밖. js/onbid.js의 KIND와 같게
PRICES = [("0-1", "1억원 이하"), ("1-3", "1억원 넘고 3억원까지"), ("3-6", "3억원 넘고 6억원까지"), ("6-", "6억원 넘음")]

def first_pct(it): return it["bids"][0][2] / it["value"] * 100 if it["value"] else None
def price_link(it):
    """그 시·군·구의 실거래가 쪽. 그 종류의 자료를 받았고 그 지역이 있을 때만"""
    c = SGG_CODE.get((it["sido"], it["sgg"]), "")
    if it["type"] == "아파트": return "a" + c if c in APTPRICE["regions"] else ""
    if it["type"] in ("빌라", "도시형생활주택"): return "v" + c if c in VILLAPRICE["regions"] else ""
    return ""

def place(it):
    """「광주·전남」은 자료가 한 시·도로 온다. 구가 있는 곳은 광주뿐이라 나눠 적는다"""
    if it["sido"] == "세종": return "세종시"
    return ("광주 " if it["sgg"].endswith("구") else "전남 ") + it["sgg"] if it["sido"] == "광주·전남" else f'{it["sido"]} {it["sgg"]}'

def bulk(it): return bool(re.search(r"일괄|외\s*\d+\s*(?:개\s*)?(?:호|세대)|\d+개\s*호실|\d+세대", it["name"]))   # 여러 채를 한꺼번에 파는 물건

LOT = re.compile(r"((?:[가-힣0-9]+[읍면]\s+)?[가-힣0-9·]+(?:동|가|리|읍|면|로))\s+((?:산\s?)?\d+(?:-\d+)?)")
def _lots():
    """{(시·군·구 코드, 동, 번지): [집 종류, 단지·면적 줄]}. 공매 물건과 같은 건물의 실거래가를 찾는 데 쓴다"""
    out = {}
    for k, d in (("a", APTPRICE), ("v", VILLAPRICE)):
        for c, r in d["regions"].items():
            for h in r["h"]:
                if len(h) > 10 and h[10] and (h[6] or h[8]): out.setdefault((c, h[1], h[10].replace(" ", "")), []).append((k, h))
    return out
_LOTS = None
def deal_of(it):
    """같은 번지, 같은 전용면적(㎡ 정수)의 최근 실거래: [a 또는 v, 면적, 매매, 건수, 새 전세, 건수]. 금액은 만원.
    한 번지에 이름이 다른 건물이 여럿이면 물건 이름에 건물 이름이 있을 때만 쓰고, 그래도 하나로 좁혀지지 않으면 적지 않는다"""
    global _LOTS
    if it["part"] or bulk(it) or not it["area"] or it["type"] not in ("아파트", "빌라", "도시형생활주택"): return None
    if _LOTS is None: _LOTS = _lots()
    m = LOT.search(it["name"]); c = SGG_CODE.get((it["sido"], it["sgg"]), "")
    if not m: return None
    hits = [(k, h) for k, h in _LOTS.get((c, re.sub(r"\s+", " ", m.group(1)), m.group(2).replace(" ", "")), []) if h[3] == int(it["area"])]
    if len(hits) > 1: flat = it["name"].replace(" ", ""); hits = [(k, h) for k, h in hits if h[0].replace(" ", "") in flat]
    if len(hits) != 1: return None
    k, h = hits[0]; return [k, h[3], h[5], h[6], h[7], h[8]]

UNIT = re.compile(r"\s*,?\s*(?:[가-힣A-Za-z0-9]{1,4}동\s*)?(?:(?:지하|반지하)?\d*층\s*)?(?:[가-힣A-Za-z]?\d[\d-]*호)?\s*$")
def split_unit(it):
    """이름을 건물과 동·층·호로 나눈다. 같은 건물의 여러 집을 한 카드로 묶는 데 쓴다. 번지가 사라질 만큼 잘리면 나누지 않는다"""
    if it["type"] == "단독·다가구": return it["name"], ""
    if bulk(it): return it["name"], ""
    bare = re.search(r"(?<=\d)\s+([A-Z]?\d{3,4})$", it["name"])   # 「우만동 484 601」처럼 「호」가 빠진 것
    if bare and it["kind"] == "trust": return it["name"][:bare.start()], bare.group(1) + "호"
    m = UNIT.search(it["name"]); base = it["name"][:m.start()] if m else it["name"]
    unit = it["name"][len(base):].strip(" ,")
    return (base.strip(" ,"), unit) if unit and re.search(r"\d", base) else (it["name"], "")

def onbid_files(data=None):
    data = data or ONBID
    if not data["items"]: return {}
    rows = [[it["id"], it["kind"], it["type"], it["sido"], place(it), *split_unit(it), it["area"], it["land"], it["value"], it["fail"], 1 if it["part"] else 2 if bulk(it) else 0, it["org"], price_link(it), it["bids"], deal_of(it)] for it in data["items"]]
    return {"onbid.json": json.dumps({"at": data["fetched"], "i": rows}, ensure_ascii=False, separators=(",", ":"))}

def onbid_table(items):
    rows = ""
    for r in REGIONS:
        its = [it for it in items if it["sido"] == r]
        if not its: continue
        q = [p for p in map(first_pct, its) if p]
        rows += f'<tr><th scope="row">{r}</th><td>{len(its)}건</td><td>{sum(it["type"] == "아파트" for it in its)}건</td><td>{f"{statistics.median(q):.0f}%" if len(q) >= 5 else "—"}</td></tr>'
    return f'''
    <section class="card" aria-labelledby="ob-sum-t">
      <h2 id="ob-sum-t">시·도별로 보면</h2>
      <div class="table-wrap" id="ob-sum"><table class="tbl nowrap-head"><thead><tr><th scope="col">시·도</th><th scope="col">물건</th><th scope="col">아파트</th><th scope="col">감정가 대비</th></tr></thead><tbody>{rows}</tbody></table></div>
      <p class="result-note">「감정가 대비」는 이번 회차 최저입찰가를 감정가로 나눈 비율의 가운데값입니다. 감정가가 공개된 물건이 5건보다 적으면 「—」로 둡니다. 실제로 팔린 값이 아닙니다.</p>
    </section>'''

def onbid_list(data):
    items = data["items"]
    if not items:
        return f'''
    <section class="card" id="ob-empty">
      <h2>입찰할 수 있는 집</h2>
      <p>공매 자료를 아직 받지 못했습니다. 지금 입찰을 받는 물건은 <a href="{ONBID_HOME}" target="_blank" rel="noopener">온비드</a>에서 볼 수 있습니다.</p>
    </section>'''
    n = {k: sum(GROUP.get(it["kind"], "etc") == k for it in items) for k, _ in SELLERS}
    sellers = ", ".join(f"{t} {n[k]:,}건" for k, t in SELLERS if n[k])
    have = [r for r in REGIONS if any(it["sido"] == r for it in items)]
    d = data["fetched"][:10]
    deals = sum(bool(deal_of(it)) for it in items)
    only = f'''
      <label class="toggle ob-only"><input type="checkbox" id="ob-deal" autocomplete="off"><span class="knob" aria-hidden="true"></span>같은 건물 실거래가가 있는 집만</label>''' if deals else ""
    count = " ".join(f"{t} {sum(it['type'] == t for it in items):,}건," for t in TYPES[:-1]).rstrip(",")
    return f'''
    <section class="card" id="ob-card" aria-labelledby="ob-t" data-at="{d}">
      <h2 id="ob-t">입찰할 수 있는 집 <span class="sch-n" id="ob-n" role="status"></span></h2>
      <p>{int(d[:4])}년 {int(d[5:7])}월 {int(d[8:])}일에 받은 온비드 자료에서 입찰이 남은 집은 {len(items):,}건입니다. {count}이고, 파는 곳은 {sellers}입니다.</p>
      <p class="notice" id="ob-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 바뀐 일정은 <a href="{ONBID_HOME}" target="_blank" rel="noopener">온비드</a>에서 확인하세요.</p>
      <div class="grid-2">
        <div class="field"><label for="ob-region">지역</label><select id="ob-region" autocomplete="off">{options([("", "전국 모두")] + [(r, r) for r in have])}</select></div>
        <div class="field"><label for="ob-type">집 종류</label><select id="ob-type" autocomplete="off">{options([("", "모든 종류")] + [(t, t) for t in TYPES if any(it["type"] == t for it in items)])}</select></div>
      </div>
      <div class="grid-2">
        <div class="field"><label for="ob-price">최저입찰가</label><select id="ob-price" autocomplete="off">{options([("", "모든 금액")] + PRICES)}</select></div>
        <div class="field"><label for="ob-kind">파는 곳</label><select id="ob-kind" autocomplete="off">{options([("", "모두")] + [(k, t) for k, t in SELLERS if n[k]])}</select></div>
      </div>
      <div class="field"><label for="ob-q">시·군·구나 동, 건물 이름</label><input class="ap-q" id="ob-q" type="text" autocomplete="off" enterkeyhint="search" placeholder="예: 강서구 화곡동"></div>{only}
      <div id="ob-list"><p class="hint">불러오는 중입니다.</p></div>
      <button type="button" class="btn btn-ghost sch-all" id="ob-more" hidden></button>
      <p class="sch-none" id="ob-none" hidden>고른 조건에 맞는 집이 없습니다. 지역이나 금액을 넓혀 보세요.</p>
      <p class="hint" style="margin-top:14px">{stamp_text(data["fetched"])}에 받은 온비드 자료입니다. 입찰이 빨리 끝나는 순서로 놓았습니다. 입찰이 취소되거나 이미 팔린 물건이 남아 있을 수 있습니다.</p>
    </section>''' + onbid_table(items)

def onbid_page(data=None):
    data = data or ONBID
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == ONBID_PAGE); h1 = name; items = data["items"]
    if items:
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f"공매 아파트·빌라 입찰 일정 — {ym} 온비드 최저입찰가와 유찰 횟수"; h1 = f"{ym} 공매 주택 입찰 일정"
    related_ = ["home-buying-cash.html", "acquisition-tax.html", "registration-cost.html", "dsr.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Auction</p>
      <h1>{h1}</h1>
      <p class="hero-sub">온비드에 나온 집의 입찰일과 최저입찰가</p>
    </section>{onbid_list(data)}{INLINE_AD}
    <section class="card">
      <h2>압류재산과 신탁 물건은 다릅니다</h2>
      <div class="prose">
        <p>온비드에는 성격이 다른 집이 섞여 있습니다. 파는 까닭이 다르면 값이 내려가는 방식도, 낙찰된 뒤 할 일도 다릅니다. 목록에서 「파는 곳」으로 나눠 볼 수 있습니다.</p>
        <div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">구분</th><th scope="col">압류재산</th><th scope="col">신탁사·금융기관</th></tr></thead><tbody>
          <tr><th scope="row">나온 까닭</th><td>집주인이 세금이나 보험료를 내지 못함</td><td>대출을 갚지 못했거나 사업이 멈춤</td></tr>
          <tr><th scope="row">파는 곳</th><td>한국자산관리공사</td><td>신탁사, 은행</td></tr>
          <tr><th scope="row">입찰 기간</th><td>월요일 오후부터 수요일 오후까지</td><td>대부분 하루, 몇 시간</td></tr>
          <tr><th scope="row">유찰되면</th><td>감정가의 10%씩 내려감</td><td>공고마다 다름, 5~10%가 많음</td></tr>
          <tr><th scope="row">다음 회차</th><td>1~2주 뒤</td><td>일주일 안이 많음</td></tr>
        </tbody></table></div>
        <p class="hint">입찰 기간과 내려가는 폭은 2026년 12월 29일에 받은 압류재산 352건과 신탁사·금융기관 532건의 회차별 일정을 세어 본 것입니다. 공휴일이 끼면 요일이 달라집니다.</p>
        <p>예를 들어 감정가 2억원인 압류재산이 감정가 그대로 시작하면 한 번 유찰될 때 1억 8,000만원, 두 번이면 1억 6,000만원이 됩니다. 회차별 금액은 물건마다 「다음 회차 보기」에 적혀 있습니다. 앞 회차에서 팔리면 뒤 회차는 열리지 않습니다.</p>
      </div>
    </section>
    <section class="card">
      <h2>입찰하기 전에 볼 것</h2>
      <div class="prose">
        <ol>
          <li><strong>세입자가 있는지</strong> — 먼저 전입신고를 하고 사는 세입자의 보증금은 사는 사람이 떠안을 수 있습니다. 최저입찰가가 많이 내려간 집은 이 때문인 경우가 있습니다. 압류재산은 공매재산명세서, 신탁 물건은 공고문의 임대차 내용과 전입세대 열람으로 확인하세요.</li>
          <li><strong>등기부에 남는 권리</strong> — 신탁 물건은 근저당이나 가압류를 지우는 책임과 비용을 사는 사람이 진다고 적은 공고가 있습니다. <a href="term-deunggibu.html">등기부등본</a>을 먼저 떼어 보세요.</li>
          <li><strong>사는 사람을 내보내는 일</strong> — 법원 경매에는 인도명령이 있지만 공매는 합의가 되지 않으면 명도소송을 해야 하는 경우가 많습니다. 받은 자료의 물건은 거의 모두 내보내는 책임이 낙찰받은 사람에게 있다고 적혀 있습니다.</li>
          <li><strong>지분만 파는 물건인지</strong> — 집 전체가 아니라 여러 주인 가운데 한 사람의 몫만 파는 물건이 있습니다. 감정가가 유난히 낮거나 면적이 몇 ㎡뿐이면 대개 이 경우입니다. 목록에는 「지분만」이라고 표시했습니다. 반대로 여러 채를 한꺼번에 파는 물건에는 「일괄 매각」이라고 적었습니다.</li>
          <li><strong>보증금과 잔금 날짜</strong> — 입찰할 때 내는 보증금과 잔금 기한은 공고마다 정해져 있습니다. 기한을 넘기면 보증금을 돌려받지 못합니다. 대출이 그 안에 나오는지 은행에 먼저 물어보세요.</li>
        </ol>
      </div>
    </section>
    <section class="card">
      <h2>낙찰가 말고 드는 돈</h2>
      <div class="prose">
        <p>공매로 사도 취득세는 똑같이 냅니다. 무주택자가 전용면적 85㎡ 이하인 집을 2억원에 낙찰받으면 취득세와 지방교육세가 <strong>220만원</strong>입니다. 중개보수는 없지만 등기 비용, 밀린 관리비, 세입자를 내보내는 데 드는 돈, 수리비가 더 들 수 있습니다.</p>
        <p>주변에서 실제로 팔린 값과 견주는 것도 필요합니다. 감정가는 몇 달 전에 매긴 값이라 지금 시세보다 높을 수 있습니다. <a href="apt-price.html">아파트 실거래가</a>, <a href="villa-price.html">빌라 실거래가</a>에서 같은 동네의 최근 가운데값을 볼 수 있습니다.</p>
        <p>같은 번지에서 전용면적(㎡)이 같은 집이 최근 넉 달 안에 거래됐으면 카드에 「같은 단지」나 「같은 건물」의 매매와 새 전세 가운데값을 나란히 적었습니다. 두 금액은 바로 견줄 수 있는 값이 아닙니다. 실거래가는 세입자를 내보내고 권리를 정리한 집이 팔린 값이고, 최저입찰가는 떠안을 보증금과 밀린 관리비, 층과 수리 상태가 반영되지 않은 금액입니다. 적힌 것이 없는 집은 최근 거래가 없거나 자료로 같은 건물인지 가릴 수 없는 곳입니다.</p>
      </div>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("법원 경매 물건도 나오나요?", ["나오지 않습니다. 법원 경매는 대법원 법원경매정보 누리집에서 봅니다. 여기에는 온비드에 올라온 공매 가운데 집을 파는 물건만 있습니다. 상가와 토지, 빌려주는 물건, 입찰 없이 수의계약으로 파는 물건은 넣지 않았습니다."]),
        ("온비드에서 같은 물건을 어떻게 찾나요?", ["카드의 「물건번호 복사」를 누른 뒤 온비드 검색창에 붙여 넣으세요. 공고문과 사진, 입찰 방법이 거기에 있습니다. 입찰은 온비드에 가입하고 인증서를 등록해야 할 수 있습니다."]),
        ("압류재산에는 왜 몇 호인지 적혀 있지 않나요?", ["개인이 살던 집이 많아 이 사이트에는 층까지만 적었습니다. 정확한 주소는 온비드에서 물건번호로 찾으면 나옵니다."]),
        ("최저입찰가에 사면 되는 건가요?", ["아닙니다. 그 금액부터 써낼 수 있다는 뜻이고 가장 높은 금액을 써낸 사람이 낙찰받습니다. 아무도 써내지 않으면 유찰되어 다음 회차로 넘어갑니다."]),
        ("자료는 언제 바뀌나요?", ["하루 한 번 받습니다. 받은 시각은 목록 아래에 있습니다. 자료 서버에 연결되지 않은 날은 지난번에 받은 목록이 그대로 보입니다."]),
        ("좋은 물건을 골라 주나요?", ["골라 주지 않습니다. 입찰이 끝나는 순서로만 놓고, 특정 물건이나 지역을 추천하지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/onbid.js"] if items else [],
                disclaimer="본 목록은 온비드의 공개 자료를 옮긴 참고용입니다. 입찰 일정과 금액, 권리관계는 반드시 온비드 공고문으로 확인하세요.")

if __name__ == "__main__":   # verify.js가 지어낸 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_onbid.py [files] < 자료.json
    import sys, site_core
    d = json.load(sys.stdin); site_core.ONBID = d
    sys.stdout.write(json.dumps(onbid_files(d), ensure_ascii=False) if "files" in sys.argv else onbid_page(d))
