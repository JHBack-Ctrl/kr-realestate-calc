# 아파트 실거래가·전세가율 — tools/data/aptprice.json(국토교통부 매매·전월세 실거래가를 셈한 값)을 시·군·구 표로 그리고,
# 단지별 값은 apt/<시군구 코드>.json으로 나눠 둔다(2026-12-27). 구 이름을 누르면 js/apt-price.js가 그 파일을 받아 단지 목록을 그린다.
# 셈하는 법은 tools/data/fetch_aptprice.py 머리글에 있고 화면에도 그대로 적는다. 특정 단지나 지역을 추천하지 않는다.
# 빌라(villa-price.html)와 오피스텔(officetel-price.html)도 같은 틀이다(2026-12-29). 다른 점은 KINDS와 두 쪽의 글(home_page)에 있다. 파일 이름은 apt/v-<코드>.json, apt/o-<코드>.json.
# 저장소에는 자료가 없다(.gitignore). 배포할 때 받은 자료가 있으면 그것으로 그리고, 없으면 안내만 있는 쪽이 되고 검색에서 뺀다.
import datetime, glob, html, json, statistics, sys
import site_core
from site_core import *

RT_HOME = "https://rt.molit.go.kr/"
PAIRS_N = 30   # 요약 문단에서 전세가율이 가장 높고 낮은 곳을 고를 때는 짝이 이만큼 있는 시·군·구만 본다(짝이 몇 개뿐인 군이 끝을 정하지 않게. 지역별 전세가율 글과 같은 기준)
MIN_N = 5   # 계약이 이보다 적은 칸은 가운데값을 적지 않는다(한두 건이 지역 값을 정하지 않게)
BANDS = [("s", "60㎡ 이하"), ("m", "60~85㎡"), ("l", "85㎡ 초과")]
SMALL = [("s", "40㎡ 이하"), ("m", "40~60㎡"), ("l", "60㎡ 초과")]
# 종류마다 쪽, 이름, 건물을 부르는 말, 파일 앞글자, 면적 구간, 처음 고른 구간, 전세에서 뺀 것
KINDS = {
    "apt": {"page": APT_PAGE, "name": "아파트", "unit": "단지", "pre": "", "bands": BANDS, "band": "m", "cut": "갱신으로 신고된 것과 임대 단지로 보이는 것을"},
    "villa": {"page": VILLA_PAGE, "name": "빌라", "unit": "건물", "pre": "v-", "bands": SMALL, "band": "m", "cut": "갱신으로 신고된 것을"},
    "offi": {"page": OFFI_PAGE, "name": "오피스텔", "unit": "건물", "pre": "o-", "bands": SMALL, "band": "s", "cut": "갱신으로 신고된 것과 임대 건물로 보이는 것을"},
}
DATA = {"apt": APTPRICE, "villa": VILLAPRICE, "offi": OFFIPRICE}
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

def region_row(code, rec, k):
    sido, name = SGG[code]; main = sido in MAIN
    v = {b: cells(rec["g"][b]) for b, _ in BANDS}; sm, s, jm, j, r = v[KINDS[k]["band"]]
    pack = "|".join(",".join("" if c is None else str(c) for c in v[b]) for b, _ in BANDS)
    label = esc(name) if main or sido == name[:2] else f"<small>{esc(sido)}</small>{esc(name)}"
    return (f'<tr data-r="{sido}" data-v="{pack}"{"" if sido == MAIN[0] else " hidden"}><th scope="row"><a href="#{code}">{label}</a></th>'
            f'<td><b>{won(sm) if sm else "—"}</b><small>{s:,}건</small></td><td><b>{won(jm) if jm else "—"}</b><small>{j:,}건</small></td><td><b>{f"{r}%" if r else "—"}</b></td></tr>')

def chips(id_, label, vals, on=0):
    return f'<div class="chips" id="{id_}" role="group" aria-label="{label}">' + "".join(f'<button type="button" class="chip{" active" if i == on else ""}" data-v="{v}" aria-pressed="{"true" if i == on else "false"}">{t}</button>' for i, (v, t) in enumerate(vals)) + "</div>"

def known(data): return {c: r for c, r in data["regions"].items() if c in SGG and r["h"]}   # 넉 달 동안 계약이 한 건도 없는 곳(오피스텔이 없는 군 등)은 줄을 두지 않는다

def tabs(k):
    """집 종류 고르기. 자료를 받은 종류만 나오고, 둘은 되어야 띄운다"""
    has = [x for x in KINDS if known(DATA[x])]
    if len(has) < 2: return ""
    return '\n      <nav class="ap-kind" aria-label="집 종류">' + "".join(f'<a href="{KINDS[x]["page"]}"' + (' class="on" aria-current="page"' if x == k else "") + f'>{KINDS[x]["name"]}</a>' for x in has) + "</nav>"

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

def summary(regs, start, at, k="apt"):
    """표 위 요약 문단. 기간, 센 계약 수, 수도권 세 곳의 가운데값, 전세가율이 가장 높고 낮은 시·군·구. 자료에서만 뽑고 견주는 말이나 전망은 쓰지 않는다"""
    K = KINDS[k]; band = K["band"]; bname = dict(K["bands"])[band]
    n = lambda k: sum(r["g"][b][k] for r in regs.values() for b, _ in BANDS)
    d, a = datetime.date.fromisoformat(at), datetime.date.fromisoformat(start)
    out = f"{f'{a.year}년 ' if a.year != d.year else ''}{a.month}월 {a.day}일부터 자료를 받은 {d.year}년 {d.month}월 {d.day}일까지 맺은 {K['name']} 매매 {n('s'):,}건과 새 전세 {n('j'):,}건을 시·군·구 {len(regs)}곳으로 나눠 셌습니다."
    by = {r[0]: r for r in sido_rows(regs, band)}
    has = [by[x] for x in MAIN if x in by and by[x][1] and by[x][3]]
    if has: out += f" 전용 {bname}의 가운데값은 " + ", ".join(f"{r[0]} 매매 {won(round(r[1]))}원·새 전세 {won(round(r[3]))}원" for r in has) + "입니다."
    least = PAIRS_N if k == "apt" else 10   # 빌라·오피스텔은 계약이 적어 짝이 30곳인 시·군·구가 거의 없다
    rs = sorted((r["g"][band]["r"], i, c) for i, c in enumerate(SGG) if c in regs for r in [regs[c]] if r["g"][band]["p"] >= least)
    nm = lambda c: esc(SGG[c][1] if SGG[c][1].startswith(SGG[c][0]) else " ".join(SGG[c]))
    if len(rs) > 1 and rs[0][0] < rs[-1][0]:
        if k != "apt": out += f" 같은 건물, 같은 면적끼리 견준 전세가율은 {nm(rs[0][2])} {rs[0][0]:.1f}%부터 {nm(rs[-1][2])} {rs[-1][0]:.1f}%까지 벌어집니다(짝이 {least}곳 이상인 시·군·구 {len(rs)}곳)."
        else: out += f" 같은 면적의 전세가율은 {nm(rs[0][2])} {rs[0][0]:.1f}%부터 {nm(rs[-1][2])} {rs[-1][0]:.1f}%까지 벌어집니다(매매와 새 전세가 둘 다 있는 {K['unit']}·면적이 {least}곳 이상인 시·군·구 {len(rs)}곳)."
    return f'''
      <p class="ap-sum" id="ap-sum">{out} 전세가율이 지역마다 왜 다른지는 <a href="guide-jeonse-ratio-region.html">지역별 전세가율</a>에 있습니다.</p>'''

def sido_table(regs, k="apt"):
    """시·도별 표(처음 고른 면적 구간). 시·군·구 표 아래, 같은 상자 안. 지역이 셋보다 적으면(시안 자료의 일부 등) 넣지 않는다"""
    K = KINDS[k]; rows = sido_rows(regs, K["band"])
    if len(rows) < 3: return ""
    tr = "".join(f'<tr><th scope="row">{s}<small>{n}곳</small></th><td><b>{won(round(sm)) if sm else "—"}</b><small>{ns:,}건</small></td><td><b>{won(round(jm)) if jm else "—"}</b><small>{nj:,}건</small></td><td><b>{f"{q:.1f}%" if q else "—"}</b></td></tr>'
                 for s, sm, ns, jm, nj, q, n in rows)
    return f'''
      <h3 id="ap-sido-t">시·도별로 보면 (전용 {dict(K["bands"])[K["band"]]})</h3>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="ap-sido-tbl"><thead><tr><th scope="col">시·도</th><th scope="col">매매</th><th scope="col">새 전세</th><th scope="col">전세가율</th></tr></thead><tbody>{tr}</tbody></table></div>
      <p class="hint">시·도 값은 {K["unit"]}{"와" if k == "apt" else "과"} 면적마다 낸 가운데값을 계약 수만큼 늘어놓고 그 한가운데를 잡은 것입니다. 이름 아래 숫자는 시·군·구 수입니다.</p>'''

def price_table(data, k="apt"):
    K = KINDS[k]; u = K["unit"]; B = K["bands"]; regs = known(data)
    if not regs:
        return f'''
    <section class="card" id="ap-empty">
      <h2>시·군·구별 최근 시세</h2>
      <p>실거래가 자료를 아직 받지 못했습니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
    </section>'''
    dongs = "" if k == "apt" else '''
        <h3 id="ad-t">동별로 보면</h3>
        <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="ad-tbl"><thead><tr><th scope="col">동</th><th scope="col">매매</th><th scope="col">새 전세</th><th scope="col">전세가율</th></tr></thead><tbody id="ad-rows"></tbody></table></div>
        <button type="button" class="btn btn-ghost sch-all" id="ad-more" hidden></button>
        <p class="hint">계약이 많은 동부터 놓았고, 3건보다 적으면 「—」로 둡니다. 건물 하나로는 계약이 한두 건뿐인 때가 많아 같은 동의 값과 함께 보세요.</p>'''
    at = max(r["at"] for r in regs.values()); start = min(r["from"] for r in regs.values() if r["at"] == at); late = sum(r["at"] < at for r in regs.values())
    others = list(dict.fromkeys(SGG[c][0] for c in SGG if c in regs and SGG[c][0] not in MAIN))
    note = f"{period(start, at)} 맺은 계약입니다. 매매와 전세는 가운데값이고, 전세는 월세가 없는 계약에서 {K['cut']} 뺐습니다. 계약이 {MIN_N}건보다 적으면, 전세가율은 매매와 새 전세가 둘 다 있는 {u}·면적이 {MIN_N}곳보다 적으면 「—」로 둡니다."
    if late: note += f" {late}곳은 며칠 먼저 받은 자료입니다."
    return f'''
    <section class="card ap" id="ap-region" data-at="{at}" data-pre="{K["pre"]}" data-band="{K["band"]}" data-name="{K["name"]}" data-unit="{u}" aria-labelledby="ap-t">{tabs(k)}
      <h2 id="ap-t">시·군·구별 최근 시세 <span class="sch-n" id="ap-n" role="status"></span></h2>{summary(regs, start, at, k)}
      {chips("ap-zone", "지역", [(x, x) for x in MAIN] + [("etc", "그 외 지역")])}
      <div class="field" id="ap-sido-f" hidden><label for="ap-sido">시·도</label><select id="ap-sido" autocomplete="off"><option value="">그 외 지역 모두</option>{"".join(f'<option value="{s}">{s}</option>' for s in others)}</select></div>
      {chips("ap-band", "전용면적", B, [b for b, _ in B].index(K["band"]))}
      <p class="notice" id="ap-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 신고된 계약은 빠져 있습니다.</p>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl"><thead><tr><th scope="col">지역</th><th scope="col">매매</th><th scope="col">새 전세</th><th scope="col">전세가율</th></tr></thead><tbody id="ap-rows">{"".join(region_row(c, regs[c], k) for c in SGG if c in regs)}</tbody></table></div>
      <p class="hint">국토교통부 실거래가, {note} 지역 이름을 누르면 {"단지별로" if k == "apt" else "동과 건물별로"} 나옵니다.</p>{sido_table(regs, k)}
    </section>
    <div id="ap-home" hidden>
      <section class="card ap" aria-labelledby="ah-t">{tabs(k)}
        <p class="ap-back"><a href="#list">‹ 시·군·구 표로</a></p>
        <h2 id="ah-t" tabindex="-1">전용 {dict(B)[K["band"]]}</h2>
        <div class="ap-stat"><div><span>매매</span><b id="ah-s">—</b></div><div><span>새 전세</span><b id="ah-j">—</b></div><div><span>전세가율</span><b id="ah-r">—</b></div></div>
        <p class="hint" id="ah-note"></p>
        <p class="mt-more"><a id="ah-town" href="{TOWN_PAGE}">이 동네 월세와 청약, 공매까지 한눈에</a></p>{dongs}
      </section>
      <section class="card" id="ap-trend" aria-labelledby="at-t" hidden>
        <h2 id="at-t">달마다 본 값 <span class="sch-n" id="at-band"></span></h2>
        <p class="rt-when" id="at-when" role="status"></p>
        <ul class="rt-keys two"><li class="rk-0"><span class="k" aria-hidden="true"></span>매매 <b id="at-v0"><span></span> <small></small></b></li><li class="rk-1"><span class="k" aria-hidden="true"></span>새 전세 <b id="at-v1"><span></span> <small></small></b></li></ul>
        <div class="rt-plot" id="at-plot"></div>
        <p class="hint">계약한 달마다 신고된 값의 가운데값입니다. 그래프를 누르면 그달의 값이 나옵니다. 달마다 팔린 집이 달라서 오르내리는 것이라 같은 집의 값이 그만큼 움직였다는 뜻은 아닙니다. 계약이 {MIN_N}건보다 적은 달은 비웠고, 이번 달과 지난달은 신고가 덜 들어와 값이 바뀔 수 있습니다.</p>
      </section>
      <section class="card ap" aria-labelledby="al-t">
        <h2 id="al-t">{u} 찾기 <span class="sch-n" id="al-n" role="status"></span></h2>
        <div class="field"><label for="al-q">{"단지 이름이나 동" if k == "apt" else "건물 이름이나 동, 번지"}</label><div class="input-wrap"><input id="al-q" class="ap-q" type="text" autocomplete="off" enterkeyhint="search"></div></div>
        {chips("al-band", "전용면적", [("", "전체")] + B)}
        <div id="al-list"></div>
        <button type="button" class="btn btn-ghost sch-all" id="al-more" hidden></button>
        <p class="sch-none" id="al-none" hidden></p>
        <p class="hint">같은 {u}에서도 층, {"동, " if k == "apt" else ""}수리 상태에 따라 값이 다릅니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
      </section>
    </div>'''

def aptprice_page(data=None):
    data = data or DATA["apt"]
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == APT_PAGE)
    if known(data):   # 자료를 받은 달을 제목·설명에. 빌드한 날이 아니라 받은 날이라 멱등은 그대로
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f"아파트 실거래가·전세가율 — {ym} 시·군·구별 매매·전세 시세"
        desc = f"{ym} 아파트 실거래가를 시·군·구별로 정리했습니다. 서울·경기·인천과 그 외 지역의 매매·새 전세 가운데값과 전세가율, 단지와 면적마다 최근 시세를 볼 수 있습니다. 국토교통부에 신고된 계약 기준입니다."
    related_ = ["jeonse-insurance.html", "jeonse-fraud-check.html", "dsr.html", "home-buying-cash.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    also = [KINDS[x] for x in ("villa", "offi") if known(DATA[x])]
    others = f'{"와 ".join(f"""<a href="{x["page"]}">{x["name"]}</a>""" for x in also)}은 따로 있습니다. '.replace("빌라</a>은", "빌라</a>는") if also else "빌라와 오피스텔은 들어 있지 않습니다. "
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
      <p class="result-note">{others}월세는 <a href="rent-price.html">월세 시세</a>, 한 주에 몇 건씩 팔렸는지는 <a href="apt-weekly.html">주간 아파트 매매</a>에 따로 있습니다. 지난 계약의 값이고 앞으로의 가격을 뜻하지 않습니다. 단지를 찾아 계산기로 넘기는 순서는 <a href="guide-apt-price-lookup.html">우리 아파트 시세 찾는 법</a>, 매매 실거래가를 볼 때 주의할 점은 <a href="guide-apt-real-price.html">아파트 실거래가 보는 법</a>에 있습니다.</p>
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
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-load.js", "js/price-trend.js", "js/apt-price.js"],
                disclaimer="본 시세는 국토교통부에 신고된 계약을 셈한 참고용입니다. 은행이나 보증기관이 쓰는 시세와 다를 수 있습니다.")

def trend(r):
    """{"t": {from, s, m, l}}: 끝 달부터 거꾸로 이어지는 달만. 중간에 못 받은 달이 있으면 그 뒤부터 그린다"""
    t = r.get("t") or {}; ks = sorted(t)[::-1]; run = ks[:1]
    for k in ks[1:]:
        y, m = int(run[-1][:4]), int(run[-1][4:])
        if k != (f"{y}{m - 1:02d}" if m > 1 else f"{y - 1}12"): break
        run.append(k)
    return {"t": {"from": run[-1], **{b: [t[k][b] for k in run[::-1]] for b in "sml"}}} if len(run) > 1 else {}
def apt_files(data=None, k="apt"):
    """apt/ 아래에 둘 파일 이름 → 내용. 지역 목록(index.json)과 시·군·구마다 하나. 빌라는 v-, 오피스텔은 o-로 시작한다"""
    regs, pre = known(data or DATA[k]), KINDS[k]["pre"]
    if not regs: return {}
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"
    idx = {"at": max(r["at"] for r in regs.values()), "r": [[c, *SGG[c]] for c in SGG if c in regs]}
    if k == "apt": idx["k"] = [[KINDS[x]["pre"], KINDS[x]["name"]] for x in KINDS if x == "apt" or known(DATA[x])]   # 전세 계산기의 「실거래가 불러오기」에서 고를 수 있는 종류
    out = {pre + "index.json": dump(idx)}
    for c, r in regs.items():
        s, n = SGG[c]; out[f"{pre}{c}.json"] = dump({"n": n if n.startswith(s) else f"{s} {n}", "s": s, "at": r["at"], "from": r["from"], "g": r["g"], "h": [h[:10] for h in r["h"]] if k == "apt" else r["h"], **trend(r)})   # 아파트의 번지(h[10])는 공매와 짝지을 때만 쓴다(pages_onbid.deal_of)
    return out

def write_apt_files(more=None):
    """more: 다른 쪽이 같은 폴더에 두는 파일(공매 목록 onbid.json, 월세 계약 r-….json)"""
    files = {**{f: t for k in KINDS for f, t in apt_files(k=k).items()}, **(more or {})}; d = os.path.join(ROOT, "apt")
    for p in glob.glob(os.path.join(d, "*.json")):   # 시안 자료로 빌드했다가 그냥 다시 빌드하면 남은 것을 지운다. 이 폴더는 빌드가 만든 것만 있다
        if re.fullmatch(r"(?:[vo]-)?(?:index|\d{5})\.json|r-[avo](?:-\d{5})?\.json|t-\d{5}\.json|onbid\.json", os.path.basename(p)) and os.path.basename(p) not in files: os.remove(p)
    if files: os.makedirs(d, exist_ok=True)
    for n, t in files.items(): write("apt/" + n, t)

# 빌라·오피스텔 쪽의 글. 틀은 아파트와 같고, 읽는 법과 자주 묻는 질문만 다르다
def home_page(k, data=None):
    data = data or DATA[k]; K = KINDS[k]; villa = k == "villa"
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == K["page"])
    if known(data):
        ym = f'{data["fetched"][:4]}년 {int(data["fetched"][5:7])}월'
        title = f'{K["name"]} 실거래가·전세가율 — {ym} 시·군·구별 ' + ("연립·다세대 매매·전세 시세" if villa else "매매·전세 시세")
        desc = f"{ym} " + desc
    related_ = ["jeonse-insurance.html", "jeonse-fraud-check.html", "home-buying-cash.html" if villa else "acquisition-tax.html", "conversion.html"]
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in related_ for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    if villa:
        sub_ = "연립·다세대가 요즘 얼마에 팔리고 얼마에 전세로 나가는지 신고된 계약으로 정리했습니다"
        read = [
            ("건물마다 계약이 적습니다", "아파트와 달리 넉 달 동안 매매가 한 건도 없는 건물이 많습니다. 그래서 동별 값을 함께 두었습니다. 건물 하나의 값이 한두 건에서 나온 것이면 같은 동, 비슷한 면적의 값과 나란히 보세요."),
            ("가운데값", "계약을 싼 순서로 늘어놓았을 때 한가운데 값입니다. 지은 지 얼마 안 된 집과 오래된 집, 지하층이 섞여 있어 우리 집의 값과는 차이가 날 수 있습니다. 준공 연도를 함께 보세요."),
            ("매매", "해제된 계약과 직거래를 뺐습니다. 직거래에는 가족 사이 거래처럼 시세와 다른 값이 섞입니다."),
            ("새 전세", "월세가 없는 계약 가운데 「갱신」으로 신고된 것을 뺐습니다. 갱신인지 적히지 않은 계약은 가려낼 수 없어 새 전세에 넣었습니다."),
            ("전세가율", "같은 건물, 같은 면적에서 매매와 새 전세가 둘 다 있는 것만 짝지어 비율을 내고 그 가운데값을 적었습니다. 짝이 적은 지역이 많아 「—」로 비운 곳이 아파트보다 많습니다."),
            ("최근 한 달은 덜 찬 자료", "계약하고 30일 안에 신고하면 되어서 얼마 전 계약은 아직 빠져 있을 수 있습니다."),
        ]
        more = '''
        <h3>전세 계약 전에 확인할 것</h3>
        <p>전세보증보험은 빌라의 집값을 대체로 공시가격의 140%로 보고, 그 90%까지만 보증합니다. 실거래가로는 여유가 있어 보여도 공시가격으로 따지면 한도를 넘을 수 있습니다. 공시가격을 찾아 140%를 곱한 값을 <a href="jeonse-insurance.html">전세보증보험 자가진단</a>의 주택가격에 넣어 보세요. 건물 아래의 「보증보험 되는지」는 실거래가를 넣어 여는 것이라 결과가 다를 수 있습니다.</p>
        <p>새로 지은 빌라는 매매 기록이 아예 없는 때가 많습니다. 이런 집은 전세가율을 비워 두었으니 같은 동의 매매 값과 견줘 보고, 보증금이 매매보다 비싸거나 비슷하면 <a href="guide-jeonse-fraud-signs.html">전세 사기 신호</a>와 <a href="term-kkangtongjeonse.html">깡통전세</a>를 읽어 보세요.</p>'''
        note = "단독주택과 다가구주택은 들어 있지 않습니다."
        faq = [
            ("자료는 어디서 오고 언제 바뀌나요?", ["국토교통부의 연립·다세대 매매와 전월세 실거래가를 공공데이터포털에서 하루 한 번 받아 셈합니다. 이번 달과 그 앞 석 달에 맺은 계약을 봅니다. 자료를 받지 못한 날에는 지난번에 받은 값을 그대로 보여 줍니다."]),
            ("찾는 빌라가 나오지 않습니다", ["이번 달과 앞 석 달 사이에 신고된 매매나 새 전세가 없으면 목록에 없습니다. 신고된 이름이 간판과 다르거나 이름 없이 번지만 적힌 건물도 많으니 동 이름과 번지로 찾아보세요. 다가구주택은 건물 전체가 한 채라 이 자료에 들어 있지 않습니다."]),
            ("매매가 없는데 시세를 어떻게 보나요?", ["같은 동에서 준공 연도와 면적이 비슷한 건물의 매매를 여러 건 찾아 견줍니다. 공시가격은 <a href='https://www.realtyprice.kr/' target='_blank' rel='noopener'>부동산공시가격알리미</a>에서 볼 수 있고, 등기부에서 그 집이 마지막으로 팔린 값도 확인할 수 있습니다."]),
            ("전세가율이 몇 %면 위험한가요?", ["정해진 선은 없습니다. 보증금과 먼저 잡힌 빚을 더한 금액이 집값에 가까울수록 집을 팔아도 보증금을 다 돌려받지 못할 가능성이 커집니다. 전세보증보험은 집값의 90%를 한도로 봅니다. 보는 법은 <a href='guide-jeonse-ratio.html'>전세가율 안내</a>에 정리했습니다."]),
            ("이 값으로 계약해도 되나요?", ["참고용입니다. 층과 방향, 수리 상태, 주차, 엘리베이터가 반영되지 않은 값이고 계약이 한두 건뿐인 건물이 많습니다. 은행과 보증기관은 공시가격이나 감정가 같은 다른 값을 씁니다. 특정 건물이나 지역을 추천하지 않습니다."]),
        ]
    else:
        sub_ = "오피스텔이 요즘 얼마에 팔리고 얼마에 전세로 나가는지 신고된 계약으로 정리했습니다"
        read = [
            ("전세가율이 100%를 넘기도 합니다", "새 전세 보증금이 같은 건물, 같은 면적의 매매보다 비싸다는 뜻입니다. 오피스텔에는 이런 건물이 드물지 않아 비율을 고치지 않고 그대로 적었습니다."),
            ("면적은 전용면적", "오피스텔은 복도와 주차장까지 더한 계약면적으로 부르는 때가 많아 광고의 평수보다 훨씬 작게 보입니다. 전용면적은 계약서나 건축물대장에서 확인하세요."),
            ("가운데값", "계약을 싼 순서로 늘어놓았을 때 한가운데 값입니다. 원룸과 방이 여럿인 집은 값이 크게 달라 면적을 셋으로 나눴습니다."),
            ("매매", "해제된 계약과 직거래를 뺐습니다. 짓거나 분양한 회사가 여러 호실을 직접 파는 건물도 있어, 직거래로 신고된 계약이 많은 지역이 있습니다."),
            ("새 전세", "월세가 없는 계약 가운데 「갱신」으로 신고된 것을 뺐습니다. 보증금이 100만원 단위로 떨어지지 않는 계약도 뺐는데, 임대용으로 지은 건물 몇 곳에 몰려 있어서입니다. 오피스텔은 월세가 훨씬 많아 전세만 센 건수는 적습니다."),
            ("최근 한 달은 덜 찬 자료", "계약하고 30일 안에 신고하면 되어서 얼마 전 계약은 아직 빠져 있을 수 있습니다."),
        ]
        more = '''
        <h3>전세가 매매와 비슷하거나 더 비싸면</h3>
        <p>집을 팔아도 보증금을 다 돌려주지 못할 수 있습니다. 전세보증보험은 보증금과 먼저 잡힌 빚을 더해 집값의 90% 안이어야 가입되니, 건물을 고른 뒤 「보증보험 되는지」를 눌러 <a href="jeonse-insurance.html">자가진단</a>에 넣어 보세요. 심사에 쓰는 집값은 실거래가와 다를 수 있습니다. 주거용으로 쓰고 전입신고가 되는 집인지도 계약 전에 확인해야 합니다.</p>
        <h3>살 때와 세놓을 때의 세금</h3>
        <p>오피스텔의 취득세는 주택과 달리 4.6%입니다. 2억원이면 920만원입니다. 주거용으로 쓰면 나중에 다른 집의 세금을 정할 때 주택 수에 들어갈 수 있습니다. 주택 수에서 빠지는 경우는 <a href="guide-officetel.html">오피스텔과 주택 수</a>, 세율은 <a href="guide-officetel-acquisition.html">오피스텔·상가 취득세</a>에 정리했습니다.</p>'''
        note = "생활숙박시설은 들어 있지 않고, 도시형생활주택은 대개 빌라나 아파트 자료에 들어 있습니다."
        faq = [
            ("자료는 어디서 오고 언제 바뀌나요?", ["국토교통부의 오피스텔 매매와 전월세 실거래가를 공공데이터포털에서 하루 한 번 받아 셈합니다. 이번 달과 그 앞 석 달에 맺은 계약을 봅니다. 자료를 받지 못한 날에는 지난번에 받은 값을 그대로 보여 줍니다."]),
            ("전세가율이 100%를 넘으면 잘못된 값인가요?", ["아닙니다. 매매보다 비싼 값에 전세가 나간 건물이 실제로 있습니다. 다만 짝지은 매매와 전세의 층이나 방향이 다를 수 있고 계약이 한두 건뿐인 건물도 많으니 건수를 함께 보세요."]),
            ("월세 시세는 없나요?", ["<a href='rent-price.html'>월세 시세</a>에 따로 정리했습니다. 보증금이 제각각인 월세를 같은 보증금으로 맞춰 시·군·구와 동, 건물별로 견줘 볼 수 있습니다."]),
            ("찾는 오피스텔이 나오지 않습니다", ["이번 달과 앞 석 달 사이에 신고된 매매나 새 전세가 없으면 목록에 없습니다. 신고된 이름이 부르는 이름과 다를 수도 있으니 이름 일부나 동 이름, 번지로 찾아보세요. 아파트 단지 안의 오피스텔은 단지 이름으로 나오기도 합니다."]),
            ("이 값으로 계약해도 되나요?", ["참고용입니다. 층과 방향, 수리 상태가 반영되지 않은 가운데값이고 계약이 한두 건뿐인 건물도 있습니다. 은행과 보증기관은 다른 값을 씁니다. 특정 건물이나 지역을 추천하지 않습니다."]),
        ]
    main = f'''    <section class="hero">
      <p class="eyebrow">Price</p>
      <h1 id="ap-h1">{K["name"]} 실거래가와 전세가율</h1>
      <p class="hero-sub" id="ap-sub">{sub_}</p>
    </section>{price_table(data, k)}{INLINE_AD}
    <section class="card">
      <h2>이 표를 읽는 법</h2>
      <div class="prose">
        <ul>
''' + "".join(f"          <li><strong>{a}</strong> — {b}</li>\n" for a, b in read) + f'''        </ul>{more}
      </div>
      <p class="result-note">{note} 월세는 <a href="rent-price.html">월세 시세</a>에 따로 있습니다. 지난 계약의 값이고 앞으로의 가격을 뜻하지 않습니다. 매매 실거래가를 볼 때 주의할 점은 <a href="guide-apt-real-price.html">실거래가 보는 법</a>, 전세는 <a href="guide-jeonse-real-price.html">전세 실거래가 보는 법</a>에 있습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section(faq)
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-load.js", "js/price-trend.js", "js/apt-price.js"],
                disclaimer="본 시세는 국토교통부에 신고된 계약을 셈한 참고용입니다. 은행이나 보증기관이 쓰는 시세와 다를 수 있습니다.")

APTPRICE_PAGES = {APT_PAGE: aptprice_page, VILLA_PAGE: lambda: home_page("villa"), OFFI_PAGE: lambda: home_page("offi")}

if __name__ == "__main__":   # verify.js가 가짜 자료로 그린 쪽과 json을 시험할 때 쓴다: python3 pages_aptprice.py < 자료.json, 「files」를 붙이면 apt/ 아래 파일
    data = json.load(sys.stdin)   # 아파트 자료 하나이거나 {"apt": …, "villa": …, "offi": …}
    for k, v in (data.items() if "apt" in data else [("apt", data)]): DATA[k] = v
    site_core.APTPRICE, site_core.VILLAPRICE, site_core.OFFIPRICE = DATA["apt"], DATA["villa"], DATA["offi"]   # 검색 제외 여부도 넣은 자료로 정하게
    kind = next((x for x in sys.argv[1:] if x in KINDS), "apt")
    sys.stdout.write(json.dumps({f: t for k in KINDS for f, t in apt_files(k=k).items()}, ensure_ascii=False) if "files" in sys.argv[1:] else aptprice_page() if kind == "apt" else home_page(kind))
