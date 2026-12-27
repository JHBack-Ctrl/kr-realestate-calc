# 아파트 실거래가·전세가율 — tools/data/aptprice.json(국토교통부 매매·전월세 실거래가를 셈한 값)을 시·군·구 표로 그리고,
# 단지별 값은 apt/<시군구 코드>.json으로 나눠 둔다(2026-12-27). 구 이름을 누르면 js/apt-price.js가 그 파일을 받아 단지 목록을 그린다.
# 셈하는 법은 tools/data/fetch_aptprice.py 머리글에 있고 화면에도 그대로 적는다. 특정 단지나 지역을 추천하지 않는다.
# 저장소에는 자료가 없다(.gitignore). 배포할 때 받은 자료가 있으면 그것으로 그리고, 없으면 안내만 있는 쪽이 되고 검색에서 뺀다.
import datetime, glob, html, json, statistics, sys
import site_core
from site_core import *

RT_HOME = "https://rt.molit.go.kr/"
PAIRS_N = 30   # 요약 문단에서 전세가율이 가장 높고 낮은 곳을 고를 때는 짝이 이만큼 있는 시·군·구만 본다(짝이 몇 개뿐인 군이 끝을 정하지 않게. 지역별 전세가율 글과 같은 기준)
MIN_N = 5   # 계약이 이보다 적은 칸은 가운데값을 적지 않는다(한두 건이 지역 값을 정하지 않게)
BANDS = [("s", "60㎡ 이하"), ("m", "60~85㎡"), ("l", "85㎡ 초과")]
MAIN = ["서울", "경기", "인천"]
SGG = json.load(open(os.path.join(ROOT, "tools", "data", "sgg.json"), encoding="utf-8"))
esc = lambda s: html.escape(str(s), quote=True)

def won(v):   # 만원 → 「12억 3,000만」. js/apt-load.js의 won과 같은 식
    e, m = divmod(int(v), 10000)
    return " ".join(([f"{e:,}억"] if e else []) + ([f"{m:,}만"] if m or not e else []))

def period(a, b):   # 「9월 1일부터 12월 26일까지」. 해를 넘기면 해도 적는다
    a, b = datetime.date.fromisoformat(a), datetime.date.fromisoformat(b); y = a.year != b.year
    f = lambda d: (f"{d.year}년 " if y else "") + f"{d.month}월 {d.day}일"
    return f"{f(a)}부터 {f(b)}까지"

def cells(x):
    """한 면적 구간의 매매, 전세, 전세가율. 건수가 모자라면 「—」"""
    sm, jm = x["sm"] if x["s"] >= MIN_N else None, x["jm"] if x["j"] >= MIN_N else None
    return [sm, x["s"], jm, x["j"], x["r"] if x["p"] >= MIN_N else None]

def region_row(code, rec, band="m"):
    sido, name = SGG[code]; main = sido in MAIN
    v = {b: cells(rec["g"][b]) for b, _ in BANDS}; sm, s, jm, j, r = v[band]
    pack = "|".join(",".join("" if c is None else str(c) for c in v[b]) for b, _ in BANDS)
    label = esc(name) if main or sido == name[:2] else f"<small>{esc(sido)}</small>{esc(name)}"
    return (f'<tr data-r="{sido}" data-v="{pack}"{"" if sido == MAIN[0] else " hidden"}><th scope="row"><a href="#{code}">{label}</a></th>'
            f'<td><b>{won(sm) if sm else "—"}</b><small>{s:,}건</small></td><td><b>{won(jm) if jm else "—"}</b><small>{j:,}건</small></td><td><b>{f"{r}%" if r else "—"}</b></td></tr>')

def chips(id_, label, vals, on=0):
    return f'<div class="chips" id="{id_}" role="group" aria-label="{label}">' + "".join(f'<button type="button" class="chip{" active" if i == on else ""}" data-v="{v}" aria-pressed="{"true" if i == on else "false"}">{t}</button>' for i, (v, t) in enumerate(vals)) + "</div>"

def known(data): return {c: r for c, r in data["regions"].items() if c in SGG}

def sido_rows(regs, band="m"):
    """시·도마다 (이름, 매매, 건수, 새 전세, 건수, 전세가율, 시·군·구 수). 계약 한 건 한 건은 받을 때 셈하고 버리므로,
    단지·면적마다 남긴 가운데값을 그 계약 수만큼 늘어놓고 한가운데를 잡는다. 전세가율은 짝지은 비율이 그대로 남아 있어 시·군·구와 같은 셈이다"""
    out = []
    for sido in MAIN + [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]:
        recs = [r for c, r in regs.items() if SGG[c][0] == sido]
        hs = [h for r in recs for h in r["h"] if h[4] == band]   # [이름, 동, 준공, 면적, 구간, 매매, 매매 수, 새 전세, 새 전세 수, 전세가율]
        if not recs: continue
        if len(recs) == 1:   # 시·군·구가 하나뿐인 시·도(세종)는 시·군·구 표와 같은 값을 쓴다
            a, na, b, nb, r = cells(recs[0]["g"][band]); out.append((sido, a, na, b, nb, r, 1)); continue
        s, j, q = [h[5] for h in hs for _ in range(h[6])], [h[7] for h in hs for _ in range(h[8])], [h[9] for h in hs if h[9]]
        mid = lambda v: statistics.median(v) if len(v) >= MIN_N else None
        out.append((sido, mid(s), len(s), mid(j), len(j), mid(q), len(recs)))
    return out

def summary(regs, start, at):
    """표 위 요약 문단. 기간, 센 계약 수, 수도권 세 곳의 가운데값, 전세가율이 가장 높고 낮은 시·군·구. 자료에서만 뽑고 견주는 말이나 전망은 쓰지 않는다"""
    n = lambda k: sum(r["g"][b][k] for r in regs.values() for b, _ in BANDS)
    d, a = datetime.date.fromisoformat(at), datetime.date.fromisoformat(start)
    out = f"{f'{a.year}년 ' if a.year != d.year else ''}{a.month}월 {a.day}일부터 자료를 받은 {d.year}년 {d.month}월 {d.day}일까지 맺은 아파트 매매 {n('s'):,}건과 새 전세 {n('j'):,}건을 시·군·구 {len(regs)}곳으로 나눠 셌습니다."
    by = {r[0]: r for r in sido_rows(regs)}
    has = [by[x] for x in MAIN if x in by and by[x][1] and by[x][3]]
    if has: out += " 전용 60~85㎡의 가운데값은 " + ", ".join(f"{r[0]} 매매 {won(round(r[1]))}원·새 전세 {won(round(r[3]))}원" for r in has) + "입니다."
    rs = sorted((r["g"]["m"]["r"], i, c) for i, c in enumerate(SGG) if c in regs for r in [regs[c]] if r["g"]["m"]["p"] >= PAIRS_N)
    nm = lambda c: esc(SGG[c][1] if SGG[c][1].startswith(SGG[c][0]) else " ".join(SGG[c]))
    if len(rs) > 1 and rs[0][0] < rs[-1][0]:
        out += f" 같은 면적의 전세가율은 {nm(rs[0][2])} {rs[0][0]:.1f}%부터 {nm(rs[-1][2])} {rs[-1][0]:.1f}%까지 벌어집니다(매매와 새 전세가 둘 다 있는 단지·면적이 {PAIRS_N}곳 이상인 시·군·구 {len(rs)}곳)."
    return f'''
      <p class="ap-sum" id="ap-sum">{out} 전세가율이 지역마다 왜 다른지는 <a href="guide-jeonse-ratio-region.html">지역별 전세가율</a>에 있습니다.</p>'''

def sido_table(regs):
    """시·도별 표(전용 60~85㎡). 시·군·구 표 아래, 같은 상자 안. 지역이 셋보다 적으면(시안 자료의 일부 등) 넣지 않는다"""
    rows = sido_rows(regs)
    if len(rows) < 3: return ""
    tr = "".join(f'<tr><th scope="row">{s}<small>{n}곳</small></th><td><b>{won(round(sm)) if sm else "—"}</b><small>{ns:,}건</small></td><td><b>{won(round(jm)) if jm else "—"}</b><small>{nj:,}건</small></td><td><b>{f"{q:.1f}%" if q else "—"}</b></td></tr>'
                 for s, sm, ns, jm, nj, q, n in rows)
    return f'''
      <h3 id="ap-sido-t">시·도별로 보면 (전용 60~85㎡)</h3>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="ap-sido-tbl"><thead><tr><th scope="col">시·도</th><th scope="col">매매</th><th scope="col">새 전세</th><th scope="col">전세가율</th></tr></thead><tbody>{tr}</tbody></table></div>
      <p class="hint">시·도 값은 단지와 면적마다 낸 가운데값을 계약 수만큼 늘어놓고 그 한가운데를 잡은 것입니다. 이름 아래 숫자는 시·군·구 수입니다.</p>'''

def price_table(data):
    regs = known(data)
    if not regs:
        return f'''
    <section class="card" id="ap-empty">
      <h2>시·군·구별 최근 시세</h2>
      <p>실거래가 자료를 아직 받지 못했습니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
    </section>'''
    at = max(r["at"] for r in regs.values()); start = min(r["from"] for r in regs.values() if r["at"] == at); late = sum(r["at"] < at for r in regs.values())
    others = list(dict.fromkeys(SGG[c][0] for c in SGG if c in regs and SGG[c][0] not in MAIN))
    note = f"{period(start, at)} 맺은 계약입니다. 매매와 전세는 가운데값이고, 전세는 월세가 없는 계약에서 갱신으로 신고된 것과 임대 단지로 보이는 것을 뺐습니다. 계약이 {MIN_N}건보다 적으면, 전세가율은 매매와 새 전세가 둘 다 있는 단지·면적이 {MIN_N}곳보다 적으면 「—」로 둡니다."
    if late: note += f" {late}곳은 며칠 먼저 받은 자료입니다."
    return f'''
    <section class="card ap" id="ap-region" data-at="{at}" aria-labelledby="ap-t">
      <h2 id="ap-t">시·군·구별 최근 시세 <span class="sch-n" id="ap-n" role="status"></span></h2>{summary(regs, start, at)}
      {chips("ap-zone", "지역", [(x, x) for x in MAIN] + [("etc", "그 외 지역")])}
      <div class="field" id="ap-sido-f" hidden><label for="ap-sido">시·도</label><select id="ap-sido" autocomplete="off"><option value="">그 외 지역 모두</option>{"".join(f'<option value="{s}">{s}</option>' for s in others)}</select></div>
      {chips("ap-band", "전용면적", BANDS, 1)}
      <p class="notice" id="ap-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 신고된 계약은 빠져 있습니다.</p>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl"><thead><tr><th scope="col">지역</th><th scope="col">매매</th><th scope="col">새 전세</th><th scope="col">전세가율</th></tr></thead><tbody id="ap-rows">{"".join(region_row(c, regs[c]) for c in SGG if c in regs)}</tbody></table></div>
      <p class="hint">국토교통부 실거래가, {note} 지역 이름을 누르면 단지별로 나옵니다.</p>{sido_table(regs)}
    </section>
    <div id="ap-home" hidden>
      <section class="card ap" aria-labelledby="ah-t">
        <p class="ap-back"><a href="#list">‹ 시·군·구 표로</a></p>
        <h2 id="ah-t" tabindex="-1">전용 60~85㎡</h2>
        <div class="ap-stat"><div><span>매매</span><b id="ah-s">—</b></div><div><span>새 전세</span><b id="ah-j">—</b></div><div><span>전세가율</span><b id="ah-r">—</b></div></div>
        <p class="hint" id="ah-note"></p>
      </section>
      <section class="card ap" aria-labelledby="al-t">
        <h2 id="al-t">단지 찾기 <span class="sch-n" id="al-n" role="status"></span></h2>
        <div class="field"><label for="al-q">단지 이름이나 동</label><div class="input-wrap"><input id="al-q" class="ap-q" type="text" autocomplete="off" enterkeyhint="search"></div></div>
        {chips("al-band", "전용면적", [("", "전체")] + BANDS)}
        <div id="al-list"></div>
        <button type="button" class="btn btn-ghost sch-all" id="al-more" hidden></button>
        <p class="sch-none" id="al-none" hidden></p>
        <p class="hint">같은 단지에서도 층, 동, 수리 상태에 따라 값이 다릅니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
      </section>
    </div>'''

def aptprice_page(data=None):
    data = data or APTPRICE
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == APT_PAGE)
    if known(data):   # 자료를 받은 달을 제목·설명에. 빌드한 날이 아니라 받은 날이라 멱등은 그대로
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f"아파트 실거래가·전세가율 — {ym} 시·군·구별 매매·전세 시세"
        desc = f"{ym} 아파트 실거래가를 시·군·구별로 정리했습니다. 서울·경기·인천과 그 외 지역의 매매·새 전세 가운데값과 전세가율, 단지와 면적마다 최근 시세를 볼 수 있습니다. 국토교통부에 신고된 계약 기준입니다."
    related_ = ["jeonse-insurance.html", "jeonse-fraud-check.html", "dsr.html", "home-buying-cash.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Price</p>
      <h1 id="ap-h1">아파트 실거래가와 전세가율</h1>
      <p class="hero-sub" id="ap-sub">우리 동네 아파트가 요즘 얼마에 팔리고 얼마에 전세로 나가는지 신고된 계약으로 정리했습니다</p>
    </section>{price_table(data)}{INLINE_AD}
    <section class="card">
      <h2>이 표를 읽는 법</h2>
      <div class="prose">
        <ul>
          <li><strong>가운데값</strong> — 계약을 싼 순서로 늘어놓았을 때 한가운데 값입니다. 평균과 달리 아주 비싼 집 몇 건에 끌려가지 않습니다.</li>
          <li><strong>매매</strong> — 해제된 계약과 직거래를 뺐습니다. 직거래에는 가족 사이 거래처럼 시세와 다른 값이 섞입니다.</li>
          <li><strong>새 전세</strong> — 월세가 없는 계약 가운데 「갱신」으로 신고된 것을 뺐습니다. 갱신요구권을 쓴 계약은 5%까지만 올릴 수 있어 새로 구하는 값보다 낮은 때가 많습니다. 갱신인지 적히지 않은 계약은 가려낼 수 없어 새 전세에 넣었고, 군 지역에는 갱신 표시가 거의 없는 곳도 있습니다. 자세한 것은 <a href="guide-jeonse-real-price.html">전세 실거래가 보는 법</a>에 있습니다.</li>
          <li><strong>임대 단지의 전세</strong> — 공공임대나 장기전세는 보증금을 시세와 따로 정하는데, 신고 자료에는 이를 가리는 칸이 없습니다. 이런 단지의 보증금은 4억 9,920만원처럼 끝수가 있는 때가 많아 100만원 단위로 떨어지지 않는 계약을 뺐습니다. 그래도 일부는 남아 있을 수 있으니 매매는 거의 없고 새 전세만 많은 단지는 공고문이나 중개사무소에서 한 번 더 확인하세요.</li>
          <li><strong>전세가율</strong> — 같은 단지, 같은 면적에서 매매와 새 전세가 둘 다 있는 것만 짝지어 비율을 내고, 그 비율들의 가운데값을 적었습니다.</li>
          <li><strong>최근 한 달은 덜 찬 자료</strong> — 매매와 전월세 모두 계약하고 30일 안에 신고하면 되어서, 얼마 전 계약은 아직 빠져 있을 수 있습니다.</li>
        </ul>
        <h3>전세가율이 높으면</h3>
        <p>집을 팔아도 보증금을 돌려주고 남는 돈이 적다는 뜻입니다. 전세보증보험은 보증금과 먼저 잡힌 빚을 더해 집값의 90% 안이어야 가입됩니다. 단지를 고른 뒤 「전세보증보험 되는지」를 누르면 그 값으로 <a href="jeonse-insurance.html">자가진단</a>을 열어 볼 수 있습니다. 전입신고와 확정일자, 공인중개사 계약서는 갖춘 것으로 놓고 여니 아니면 끄세요. 심사에 쓰는 집값은 실거래가와 다를 수 있어 결과도 달라질 수 있습니다. 전세가율을 보는 법은 <a href="guide-jeonse-ratio.html">전세가율 안내</a>, 시·도와 서울 구별로 견준 값은 <a href="guide-jeonse-ratio-region.html">지역별 전세가율</a>에 정리했습니다.</p>
      </div>
      <p class="result-note">빌라와 오피스텔은 들어 있지 않습니다. 지난 계약의 값이고 앞으로의 가격을 뜻하지 않습니다. 단지를 찾아 계산기로 넘기는 순서는 <a href="guide-apt-price-lookup.html">우리 아파트 시세 찾는 법</a>, 매매 실거래가를 볼 때 주의할 점은 <a href="guide-apt-real-price.html">아파트 실거래가 보는 법</a>에 있습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("자료는 어디서 오고 언제 바뀌나요?", ["국토교통부의 아파트 매매 실거래가와 전월세 실거래가를 공공데이터포털에서 하루 한 번 받아 셈합니다. 이번 달과 그 앞 석 달에 맺은 계약을 봅니다. 자료를 받지 못한 날에는 지난번에 받은 값을 그대로 보여 줍니다."]),
        ("전세를 매매로 나눈 값과 전세가율이 왜 다른가요?", ["표의 매매는 팔린 집들의 가운데값이고 전세는 새로 세놓은 집들의 가운데값이라 서로 다른 집입니다. 비싼 단지가 많이 팔린 달이면 그냥 나눈 비율은 낮게 나옵니다. 그래서 같은 단지, 같은 면적끼리 짝지은 비율만 씁니다."]),
        ("찾는 단지가 나오지 않습니다", ["이번 달과 앞 석 달 사이에 신고된 매매나 새 전세가 없으면 목록에 없습니다. 신고된 이름이 부르는 이름과 다를 수도 있으니 이름 일부나 동 이름으로 찾아보세요. 면적은 전용면적이고 소수점 아래를 버린 값이라 84.97㎡는 84㎡로 나옵니다."]),
        ("계산기에 값을 바로 넣을 수 있나요?", ["단지 아래의 「전세보증보험 되는지」「대출 한도」「필요한 현금」을 누르면 그 값이 채워진 계산기가 열립니다. 대출 한도에는 서울이면 LTV 40%, 수도권이면 금액 상한이 함께 들어가고, 경기의 규제지역이면 LTV를 40%(생애최초 70%)로 바꿔야 합니다. 전세보증보험, 전세 사기 위험 체크, 대출 한도, 취득세, 필요한 현금, 매매 vs 전세 계산기 안에서도 「실거래가 불러오기」를 열어 단지를 찾아 넣을 수 있습니다."]),
        ("이 값으로 계약해도 되나요?", ["참고용입니다. 층과 향, 수리 상태가 반영되지 않은 가운데값이고 계약이 한두 건뿐인 단지도 있습니다. 은행과 보증기관은 KB시세나 한국부동산원 시세, 공시가격 같은 다른 값을 씁니다. 특정 단지나 지역을 추천하지 않습니다."]),
    ])
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-load.js", "js/apt-price.js"],
                disclaimer="본 시세는 국토교통부에 신고된 계약을 셈한 참고용입니다. 은행이나 보증기관이 쓰는 시세와 다를 수 있습니다.")

def apt_files(data=None):
    """apt/ 아래에 둘 파일 이름 → 내용. 지역 목록(index.json)과 시·군·구마다 하나"""
    regs = known(data or APTPRICE)
    if not regs: return {}
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"
    out = {"index.json": dump({"at": max(r["at"] for r in regs.values()), "r": [[c, *SGG[c]] for c in SGG if c in regs]})}
    for c, r in regs.items():
        s, n = SGG[c]; out[c + ".json"] = dump({"n": n if n.startswith(s) else f"{s} {n}", "s": s, "at": r["at"], "from": r["from"], "g": r["g"], "h": r["h"]})
    return out

def write_apt_files():
    files = apt_files(); d = os.path.join(ROOT, "apt")
    for p in glob.glob(os.path.join(d, "*.json")):   # 시안 자료로 빌드했다가 그냥 다시 빌드하면 남은 것을 지운다. 이 폴더는 빌드가 만든 것만 있다
        if re.fullmatch(r"index\.json|\d{5}\.json", os.path.basename(p)) and os.path.basename(p) not in files: os.remove(p)
    if files: os.makedirs(d, exist_ok=True)
    for n, t in files.items(): write("apt/" + n, t)

APTPRICE_PAGES = {APT_PAGE: aptprice_page}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽과 json을 시험할 때 쓴다: python3 pages_aptprice.py < 자료.json, 「files」를 붙이면 apt/ 아래 파일
    data = site_core.APTPRICE = json.load(sys.stdin)   # 검색 제외 여부도 넣은 자료로 정하게
    sys.stdout.write(json.dumps(apt_files(data), ensure_ascii=False) if "files" in sys.argv[1:] else aptprice_page(data))
