# 우리 동네 한눈에(2026-12-30) — 이미 받아 둔 다섯 자료(실거래가, 월세 계약, 청약 일정, LH·마이홈 공고, 공매)를 시·군·구 하나로 모은다.
# 새로 받는 자료는 없다. 시·군·구마다 apt/t-<코드>.json 하나를 만들고 js/my-town.js가 고른 곳의 파일만 받아 그린다. 오늘에 따라 바뀌는 말(접수 중, D-3)과 끝난 일정을 빼는 일은 화면에서 한다.
# 시·군·구를 알 수 없는 공고(LH 목록에는 시·도만 있다)는 지어내지 않고 시·도마다 건수만 세어 원래 쪽으로 잇는다. 동네를 견주거나 추천하지 않는다.
import functools, sys
import pages_aptprice as ap, pages_rent as rt, site_core
from site_core import *
from pages_aptprice import DATA, KINDS, MAIN, MIN_N, SGG, chips, esc, won
from pages_lh import lh_end, lh_items, lh_sub, sale_sub
from pages_onbid import first_pct, split_unit
from pages_schedule import CATS, cat_of, receipt_rows, stamp_text

OLD_GU = {("인천", "서구"): ("서해구", "검단구"), ("인천", "중구"): ("제물포구", "영종구"), ("인천", "동구"): ("제물포구",)}   # 2026년 7월에 나뉜 구. 옛 이름으로 적힌 주소
CITY = re.compile(r"(특례|특별자치|특별|광역)시")

def same_sido(a, b): return a == b or a in b.split("·")   # a: 공고의 시·도, b: sgg.json의 시·도
def codes_at(sido, text):
    """주소나 시·군·구 이름이 가리키는 곳들. 구까지 적히지 않은 큰 시는 그 시의 모든 구로 본다(없는 구를 지어내지 않고 넓게 잡는다)"""
    if sido == "세종": return [c for c, v in SGG.items() if v[0] == "세종"]
    words = set(re.split(r"[\s,·()\[\]/:]+", CITY.sub("시", text))); mine = [(c, v[1].split()) for c, v in SGG.items() if same_sido(sido, v[0])]
    for (s, old), new in OLD_GU.items():
        if s == sido and old in words and not words & {v[1] for v in SGG.values() if v[0] == s}: words |= set(new)
    full = [c for c, p in mine if all(w in words for w in p)]
    return full or [c for c, p in mine if len(p) == 2 and p[0] in words]
def codes_in(sido, name):
    """공고 이름에 든 시·군 이름. 「의정부송산3단지」처럼 「시」가 빠진 것도 찾고, 긴 이름부터 지워 「남양주」가 「양주」로 잡히지 않게 한다. 구 이름은 다른 낱말과 섞여 보지 않는다"""
    # 「공공주택」의 공주, 「분양주택」의 양주, 「지원주택」의 원주처럼 낱말 안에 든 것은 먼저 지운다
    out, base, left = [], {}, re.sub(r"입주|주택|주거|주민|주상|장수명", " ", name)
    for c, v in SGG.items():
        if same_sido(sido, v[0]) and v[0] != "세종" and v[1].split()[0][-1] in "시군": base.setdefault(v[1].split()[0][:-1], []).append(c)
    for b in sorted((b for b in base if len(b) >= 2), key=lambda b: (-len(b), b)):
        if b in left: out += base[b]; left = left.replace(b, " ")
    return out

@functools.lru_cache(None)
def notices():
    """[(코드들, 시·도, 줄)]. 줄: [묶음, 종류, 이름, 신청 시작, 끝, 발표일]. 묶음은 a(청약), l(공공임대), s(공공분양)"""
    out = []
    for it in APPLYHOME["items"]:
        if it["kind"] in ("LH 임대", "토지", "상가") or not receipt_rows(it): continue
        rows = receipt_rows(it); out.append((codes_at(it["region"], it["addr"]) if it["addr"] else [], [it["region"]], ["a", it["kind"], it["name"], min(v[0] for _, v in rows), max(v[1] for _, v in rows), it["winner"]]))
    for it in lh_items(APPLYHOME, MYHOME):
        rows = receipt_rows(it); cs = [c for h in it.get("homes") or [] for c in codes_at(h["sido"], h["area"])]
        sidos = [r for r in it["region"].split()]
        if not cs: cs = [c for s in sidos for c in codes_in(s, it["name"])]
        out.append((cs, sidos, ["l", lh_sub(it), it["name"], "" if not it["rcpt"] else min(v[0] for _, v in rows), lh_end(it), it["winner"]]))
    for m in MYHOME["items"]:
        if m["op"] == "sale": out.append(([c for h in m["homes"] for c in codes_at(h["sido"], h["area"])], m["region"].split(), ["s", sale_sub(m), m["name"], *m["rcpt"], m["win"]]))
    # 청약홈에도 있는 공공분양은 한 번만: 같은 곳에서 신청 끝 날과 발표일이 같은 국민주택·신혼희망타운
    home = [(set(cs), r[4:]) for cs, _s, r in out if r[0] == "a" and r[1] in ("국민", "신혼희망타운")]
    return [x for x in out if x[2][0] != "s" or not any(c & set(x[0]) and e == x[2][4:] for c, e in home)]

@functools.lru_cache(None)
def auctions():
    out = {}
    for it in ONBID["items"]:
        c = {tuple(v): k for k, v in SGG.items()}.get((it["sido"], it["sgg"]))
        if not c: continue
        base, unit = split_unit(it); p = first_pct(it)
        out.setdefault(c, []).append([it["type"], " ".join(x for x in (base, unit) if x), it["bids"], round(p) if p else None, 1 if it["part"] else 0])
    return out

def prices(c):
    """집 종류마다 [글자, 이름, 면적, 매매, 건수, 새 전세, 건수, 전세가율]. 면적은 실거래가 쪽이 처음 고르는 구간"""
    out = []
    for k, K in KINDS.items():
        r = DATA[k]["regions"].get(c)
        if r and r["h"]: a, na, b, nb, q = ap.cells(r["g"][K["band"]]); out.append([K["pre"], K["name"], dict(K["bands"])[K["band"]], a, na, b, nb, q])
    return out

def rents(c):
    """집 종류마다 [글자, 이름, 면적, 맞춘 보증금, 건수, 가운데, 아래, 위]"""
    out = []
    for k in KINDS:
        r = DATA[k]["regions"].get(c)
        if r and (r.get("w") or {}).get("b"):
            ds = rt.deals_of(r, rt.BAND[k]); out.append([rt.R[k]["key"], KINDS[k]["name"], dict(KINDS[k]["bands"])[rt.BAND[k]], rt.R[k]["base"], len(ds), *(rt.stat(ds, rt.R[k]["base"]) or [None] * 3)])
    return out

def towns():
    """고를 수 있는 곳: 시세, 월세, 공고, 공매 가운데 하나라도 있는 시·군·구. 실거래가가 비어도 공고가 있으면 고를 수 있어야 한다"""
    seen = {c for cs, _s, _r in notices() for c in cs} | set(auctions())
    return [c for c in SGG if c in seen or any(DATA[k]["regions"].get(c, {}).get("h") or (DATA[k]["regions"].get(c, {}).get("w") or {}).get("b") for k in KINDS)]
def town_name(c): s, n = SGG[c]; return n if n.startswith(s) else f"{s} {n}"

def town_files():
    """시·군·구마다 apt/t-<코드>.json"""
    out, ns, ob = {}, notices(), auctions(); ats = {"price": max((DATA[k]["fetched"] for k in KINDS), default=""), "notice": max(APPLYHOME["fetched"] or "", MYHOME["fetched"] or ""), "auction": ONBID["fetched"]}
    for c in towns():
        sido = SGG[c][0]; mine = sorted((r for cs, _s, r in ns if c in cs), key=lambda r: (r[4], r[2]))
        rest = {}   # 시·군·구를 못 가린 같은 시·도의 공고 수
        for cs, ss, r in ns:
            if not cs and any(same_sido(s, sido) for s in ss): rest.setdefault(r[0], []).append(r[4])
        out[f"t-{c}.json"] = json.dumps({"n": town_name(c), "s": sido, "at": ats, "p": prices(c), "r": rents(c), "a": mine, "x": {k: sorted(v) for k, v in rest.items()}, "o": sorted(ob.get(c, []), key=lambda i: (i[2][0][1], i[1]))}, ensure_ascii=False, separators=(",", ":")) + "\n"
    return out

def town_card():
    cs = towns()
    if not cs: return '''
    <section class="card" id="mt-empty">
      <h2>동네 고르기</h2>
      <p>실거래가 자료를 아직 받지 못했습니다. 지금은 <a href="subscription-schedule.html">청약 달력</a>과 <a href="lh-rental.html">LH 임대 모집공고</a>를 따로 열어 보세요.</p>
    </section>'''
    conf = json.dumps([[c, *SGG[c]] for c in cs], ensure_ascii=False, separators=(",", ":"))
    return f'''
    <section class="card" aria-labelledby="mt-t">
      <h2 id="mt-t">동네 고르기</h2>
      <div class="ld-row mt-pick"><div class="field"><label for="mt-sido">시·도</label><select id="mt-sido" autocomplete="off"><option value="">고르세요</option></select></div><div class="field"><label for="mt-sgg">시·군·구</label><select id="mt-sgg" autocomplete="off" disabled><option value="">고르세요</option></select></div></div>
      <p class="hint" id="mt-note" role="status">시·군·구 {len(cs)}곳의 시세와 월세, 청약, 공공임대, 공매를 한 화면에서 봅니다.</p>
      <script type="application/json" id="mt-conf">{conf}</script>
    </section>
    <div id="mt-out" hidden>
      <section class="card ap" aria-labelledby="mt-p-t"><h2 id="mt-p-t">매매와 전세</h2><div id="mt-p"></div></section>
      <section class="card ap" aria-labelledby="mt-r-t"><h2 id="mt-r-t">월세</h2><div id="mt-r"></div></section>
      <section class="card" aria-labelledby="mt-a-t"><h2 id="mt-a-t">청약·분양 <span class="sch-n" id="mt-a-n"></span></h2><div id="mt-a"></div></section>
      <section class="card" aria-labelledby="mt-l-t"><h2 id="mt-l-t">공공임대 <span class="sch-n" id="mt-l-n"></span></h2><div id="mt-l"></div></section>
      <section class="card" aria-labelledby="mt-o-t"><h2 id="mt-o-t">공매로 나온 집 <span class="sch-n" id="mt-o-n"></span></h2><div id="mt-o"></div></section>
    </div>'''

def sido_counts():
    """시·도 × (청약·분양, 공공임대, 공매). 받은 날에 신청이 끝나지 않은 것만 센다. 여러 시·도에 걸친 공고는 시·도마다 한 번씩"""
    if not towns(): return ""
    day = (APPLYHOME["fetched"] or MYHOME["fetched"] or ONBID["fetched"] or "")[:10]
    if not day: return ""
    ns = [(ss, r) for _c, ss, r in notices() if r[4] >= day]; sidos = MAIN + [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]; body = ""
    for s in sidos:
        n = [sum(r[0] in g and any(same_sido(x, s) or x == "전국" for x in ss) for ss, r in ns) for g in ("as", "l")] + [sum(it["sido"] == s and it["bids"][-1][1][:8] >= day.replace("-", "") for it in ONBID["items"])]
        if any(n): body += f'<tr><th scope="row">{s}</th>' + "".join(f"<td>{x}건</td>" for x in n) + "</tr>"
    if not body: return ""
    return f'''
    <section class="card" id="mt-sum" aria-labelledby="mt-s-t">
      <h2 id="mt-s-t">시·도별 공고와 공매</h2>
      <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">시·도</th><th scope="col">청약·분양</th><th scope="col">공공임대</th><th scope="col">공매</th></tr></thead><tbody>{body}</tbody></table></div>
      <p class="hint">{int(day[:4])}년 {int(day[5:7])}월 {int(day[8:])}일에 받은 자료에서 신청이나 입찰이 끝나지 않은 것을 셌습니다. 여러 시·도에서 함께 모집하는 공고는 시·도마다 한 번씩 셌습니다.</p>
    </section>'''

def town_page():
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == TOWN_PAGE)
    links = [(APT_PAGE, "단지마다 매매와 새 전세"), (WEEK_PAGE, "한 주씩 센 매매 건수"), (RENT_PAGE, "보증금을 맞춘 월세"), (SCHEDULE_PAGE, "접수일과 발표일 달력"), (LH_PAGE, "LH·지방공사 임대 공고"), (ONBID_PAGE, "입찰 일정과 최저입찰가")]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{next(x[1] for x in TABLES if x[0] == p)}</p><p class="d">{d}</p></a>' for p, d in links)
    main = f'''    <section class="hero">
      <p class="eyebrow">Town</p>
      <h1 id="mt-h1">우리 동네 한눈에</h1>
      <p class="hero-sub" id="mt-sub">시·군·구를 고르면 시세와 월세, 청약, 공공임대, 공매가 한 화면에 나옵니다</p>
    </section>{town_card()}{sido_counts()}{INLINE_AD}
    <section class="card">
      <h2>이 화면을 읽는 법</h2>
      <div class="prose">
        <ul>
          <li><strong>매매와 전세</strong> — 이번 달과 앞 석 달에 신고된 계약의 가운데값입니다. 아파트는 전용 60~85㎡, 빌라는 40~60㎡, 오피스텔은 40㎡ 이하만 셌습니다. 다른 면적과 단지별 값은 표의 이름을 누르면 나옵니다. 계약이 {MIN_N}건보다 적은 칸은 「—」로 둡니다.</li>
          <li><strong>월세</strong> — 보증금이 제각각인 새 월세 계약을 같은 보증금으로 맞춘 가운데값입니다. 아파트는 1억원, 빌라와 오피스텔은 1,000만원으로 맞췄습니다. 관리비는 들어 있지 않습니다.</li>
          <li><strong>청약·분양</strong> — 공고에 적힌 주소가 이 시·군·구인 것만 나옵니다. 접수가 끝난 공고는 빠집니다. 구가 나뉜 큰 시에서 주소에 구가 적히지 않은 공고는 그 시의 모든 구에 나옵니다.</li>
          <li><strong>공공임대</strong> — LH 공고에는 시·도까지만 적힌 것이 많습니다. 어느 시·군·구인지 자료로 가릴 수 없는 공고는 목록에 넣지 않고 몇 건인지만 적었습니다. 모집하는 시·군·구 밖에 살아도 신청할 수 있는지는 공고마다 다릅니다.</li>
          <li><strong>공매</strong> — 온비드에 나온 주거용 건물입니다. 땅이나 상가, 법원 경매는 들어 있지 않습니다. 세입자가 있는지와 남는 권리는 공고문에서 확인해야 합니다.</li>
        </ul>
        <p>고른 동네는 저장하지 않습니다. 다음에 바로 열려면 동네를 고른 화면을 즐겨찾기에 넣어 두세요. 주소 끝에 시·군·구 번호가 붙어 그 동네가 열립니다.</p>
      </div>
      <p class="result-note">자료는 국토교통부 실거래가, 한국부동산원 청약홈, LH, 마이홈포털, 온비드에서 받은 것입니다. 받는 때가 자료마다 다르고 정정이나 취소가 늦게 반영될 수 있으니, 신청하거나 입찰하기 전에 원래 공고를 확인하세요. 특정 지역을 추천하지 않습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">하나씩 자세히 보기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("우리 구에 청약이 하나도 없다고 나옵니다", ["지금 접수를 받거나 곧 받을 공고가 그 시·군·구에 없다는 뜻입니다. 청약은 사는 구가 아니라 시·도나 권역 단위로 신청 자격을 보는 때가 많으니, 옆 구와 시·도 전체를 <a href='subscription-schedule.html'>청약 달력</a>에서 함께 보세요."]),
        ("매매와 전세 값이 왜 비어 있나요?", [f"넉 달 동안 신고된 계약이 {MIN_N}건보다 적으면 한두 건이 동네 값을 정하지 않게 비워 둡니다. 군 지역의 빌라와 오피스텔이 그런 때가 많습니다. 이름을 눌러 들어가면 건물마다 신고된 값은 볼 수 있습니다."]),
        ("동 단위로도 볼 수 있나요?", ["이 화면은 시·군·구까지입니다. 빌라와 오피스텔은 <a href='villa-price.html'>빌라 실거래가</a>와 <a href='officetel-price.html'>오피스텔 실거래가</a>에서, 월세는 <a href='rent-price.html'>월세 시세</a>에서 동별 값을 볼 수 있습니다."]),
        ("이 동네가 살기 좋은지도 알려 주나요?", ["아니요. 신고된 계약과 공고를 모아 보여 줄 뿐이고 동네를 견주거나 추천하지 않습니다. 학교와 교통, 개발 계획은 들어 있지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-load.js", "js/my-town.js"],
                disclaimer="신고된 계약과 공고를 모은 참고용입니다. 신청과 입찰은 원래 공고를 확인하고 하세요.")

if __name__ == "__main__":   # verify.js용: 자료를 환경변수로 바꿔 놓고(APTPRICE_FILE 등) 부른다
    if "codes" in sys.argv[1:]: out = json.dumps([[SGG[c][1] for c in (codes_at if k == "at" else codes_in)(s, x)] for k, s, x in json.load(sys.stdin)], ensure_ascii=False)
    else: out = json.dumps(town_files(), ensure_ascii=False) if "files" in sys.argv[1:] else town_page()
    sys.stdout.write(out)
