# 주간 아파트 매매(2026-12-31) — 실거래가와 같은 자료(aptprice.json)에서 계약한 주마다의 매매 건수("c")와 새로 신고된 건수("q")를 시·군·구 순서로 놓는다.
# 셈은 tools/data/fetch_aptprice.py의 week_counts·filed에 있다. 신고 기한이 계약 뒤 30일이라 끝난 지 30일이 안 된 주는 「아직 신고 중」으로 가르고, 처음에는 기한이 지난 마지막 주를 보인다.
# 「새로 신고된 매매」는 날마다 늘어난 만큼을 쌓은 값이라 7일이 모여야 순서가 나오고, 14일이 모여야 그 앞 7일과 견준다. 모이기 전에는 고르는 단추가 없다.
# 처음 보이는 순서와 시·도 표만 HTML에 있고, 지역·주를 바꾸거나 시·군·구를 누르면 js/apt-weekly.js가 쪽 안의 자료(wk-conf)로 그린다.
# 저장소에는 자료가 없어 안내만 있는 쪽이고 검색에서 뺀다. 건수만 세고, 오르내림의 까닭이나 전망, 추천은 적지 않는다.
# 변동률은 한국부동산원 주간 아파트가격 동향의 지수(rone_week.json, tools/data/fetch_rone.py)를 앞 주와 견준 값이다. 두 자료 가운데 하나만 있으면 그 화면만 나온다.
import datetime, json, sys
from site_core import *
from pages_aptprice import DATA, MAIN, RT_HOME, SGG, chips, esc
import site_core

WEEKS, DUE, SHOW = 12, 30, 10   # 보여 줄 주, 신고 기한(일), 처음 보이는 줄
D = datetime.date.fromisoformat
day = lambda s, n: (D(s) + datetime.timedelta(days=n)).isoformat()
full = lambda c: SGG[c][1] if SGG[c][1].startswith(SGG[c][0]) else " ".join(SGG[c])

def known():   # 그날 못 받은 지역은 지난번 값을 쓰되(화면에 며칠까지의 값인지 적는다), 7일 넘게 못 받은 곳은 뺀다
    regs = {c: r for c, r in DATA["apt"]["regions"].items() if c in SGG and "c" in r}; at = max((r["at"] for r in regs.values()), default="")
    return {c: r for c, r in regs.items() if r["at"] >= day(at, -7)}

def span(a, b):   # 「11월 16~22일」. js/apt-weekly.js의 span과 같다
    a, b = D(a), D(b)
    return f"{a.month}월 {a.day}~{b.day}일" if a.month == b.month else f"{a.month}월 {a.day}일~{b.month}월 {b.day}일"
def week(w): return span(w, day(w, 6))

def model():
    """{at, w(주마다 월요일, 옛것부터), open(아직 신고 중인 첫 주), new(새 신고 순서를 보일 수 있는지), since, r(줄)}. 줄은 [코드, 시·도, 이름, [주마다 건수], 최근 7일, 그 앞 7일, 그날 못 받은 곳이면 지난번 받은 날]"""
    regs = known(); at = max(r["at"] for r in regs.values()); start = min(r["from"] for r in regs.values() if r["at"] == at)
    last = D(at) - datetime.timedelta(days=D(at).weekday() + 7)   # 일요일까지 다 지난 마지막 주. 받은 날이 일요일이면 그 주는 아직이다
    ws = [w for w in (day(last.isoformat(), -7 * i) for i in range(WEEKS - 1, -1, -1)) if w >= start]
    def new(r, a, b):   # 받은 날이 at에서 b일 전부터 a일 전까지. 그 기간이 다 쌓이지 않았으면 None
        q = r.get("q")
        if not q or q["since"] > day(at, -b - 1) or r["at"] < day(at, -1): return None   # 이틀 넘게 못 받은 지역은 건수가 적어 보이므로 뺀다
        return sum(n for d, n in q["d"].items() if day(at, -b) <= d <= day(at, -a))
    rows = [[c, *SGG[c], [regs[c]["c"].get(w, 0) for w in ws], new(regs[c], 0, 6), new(regs[c], 7, 13), regs[c]["at"] if regs[c]["at"] < at else 0] for c in SGG if c in regs]
    sinces = sorted(r["q"]["since"] for r in regs.values() if r.get("q"))
    return {"at": at, "w": ws, "open": next((i for i, w in enumerate(ws) if day(w, 6 + DUE) >= at), len(ws)), "new": sum(r[4] is not None for r in rows) >= len(rows) * .8,
            "since": sinces[len(sinces) // 2] if sinces else at, "r": rows}

def order(rows, val):   # 많은 순서. 같으면 행정구역 순서이고 순위가 같다
    rs = sorted((r for r in rows if val(r) is not None), key=lambda r: -val(r)); out = []
    for i, r in enumerate(rs): out.append((out[-1][0] if i and val(rs[i - 1]) == val(r) else i + 1, r))
    return out

def settled(M, r, i): return not r[6] or day(M["w"][i], 6 + DUE) < r[6]   # 지난번 값을 쓰는 지역은 그 자료를 받은 날에 신고 기한이 지났어야 한다. js의 openOf와 같다

def gap(n, was, word): return "" if was is None else f"{word}와 같음" if n == was else f"{word}보다 {'+' if n > was else '−'}{abs(n - was):,}"

def line(rank, r, n, was, word, top, done=True):
    name = f"<small>{esc(r[1])}</small> {esc(r[2])}" if not r[2].startswith(r[1]) else esc(r[2])
    return (f'<li><a class="wk-row" href="#{r[0]}"><span class="n">{rank}</span><span class="wk-m"><span class="t">{name}</span><span class="wk-bar"><i style="width:{n / top * 100 if top else 0:.1f}%"></i></span></span>'
            f'<span class="v">{n:,}건<small>{gap(n, was, word) if done else "아직 신고 중"}</small></span></a></li>')

def late(M):   # 그날 자료를 못 받아 지난번 값을 쓰는 시·군·구
    rs = [r for r in M["r"] if r[6]]
    if not rs: return ""
    a = D(min(r[6] for r in rs)); who = "·".join(esc(full(r[0])) for r in rs) if len(rs) <= 3 else f"시·군·구 {len(rs)}곳"
    return f'\n      <p class="hint" id="wk-late">{who}: 이번 자료를 받지 못해 지난번 값({a.month}월 {a.day}일{" 이후에 받은 것" if len({r[6] for r in rs}) > 1 else "까지 신고된 계약"})을 씁니다. 최근 몇 주의 건수가 실제보다 적을 수 있습니다.</p>'

# ---------------- 변동률 ----------------
def pct(a, b):   # 부동산원 발표처럼 소수 둘째 자리까지. js/apt-weekly.js도 이 값을 그대로 받는다
    if a is None or b is None: return None
    v = round((b / a - 1) * 100, 2); return v or 0.0   # -0.0을 0.0으로
def sign(v): return "—" if v is None else f"{'+' if v > 0 else '−' if v < 0 else ''}{abs(v):.2f}%"
def rates(): return {k: {c: [pct(a, b) for a, b in zip(v, v[1:])] for c, v in RONE[k].items()} for k in ("sale", "rent")} if RONE else None
def mon(d): return f"{D(d).month}월 {D(d).day}일"

def rate_line(rank, c, v, was, top):
    s, n = SGG[c]; name = f"<small>{esc(s)}</small> {esc(n)}" if not n.startswith(s) else esc(n)
    w = abs(v) / top * 100 if top else 0
    return (f'<li><a class="wk-row" href="#{c}"><span class="n">{rank}</span><span class="wk-m"><span class="t">{name}</span><span class="wr-bar"><i class="{"up" if v > 0 else "dn"}" style="width:{w:.1f}%"></i></span></span>'
            f'<span class="v">{sign(v)}<small>한 주 전 {sign(was)}</small></span></a></li>')

def rate_cards():
    R = rates(); ws = RONE["weeks"][1:]; at, sale = ws[-1], R["sale"]; got = [(c, sale[c]) for c in SGG if c in sale and sale[c][-1] is not None]
    rows = sorted(got, key=lambda x: -x[1][-1]); top = max((abs(v[-1]) for _, v in rows), default=0); up, dn = sum(v[-1] > 0 for _, v in rows), sum(v[-1] < 0 for _, v in rows)
    body, rank = "", 0
    for i, (c, v) in enumerate(rows[:SHOW]):
        if not i or rows[i - 1][1][-1] != v[-1]: rank = i + 1
        body += rate_line(rank, c, v[-1], v[-2], top)
    tiles = "".join(f'<div><p>{n}</p><b data-k="{n}">{sign(sale[n][-1])}</b><small>한 주 전 {sign(sale[n][-2])}</small></div>' for n in ("전국", "서울", "경기", "인천"))
    others = [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]; sidos = ["수도권", *MAIN, "그 외 지역", *others]
    tb = "".join(f'<tr><th scope="row">{s}</th>' + "".join(f"<td>{sign(v)}</td>" for v in (sale.get(s) or sale.get("36110" if s == "세종" else "") or [None] * 3)[-3:]) + "</tr>" for s in sidos)
    conf = {"w": ws, "g": {c: SGG[c] for c in SGG if c in sale}, **R}
    return f'''
    <section class="card ap" id="wr-list" aria-labelledby="wr-t">
      <p class="ap-sum" id="wr-sum">{D(at).year}년 {mon(at)} 조사 기준입니다. 한 주 전보다 오른 시·군·구가 {up}곳, 내린 곳이 {dn}곳, 그대로인 곳이 {len(rows) - up - dn}곳입니다.</p>
      <div class="segmented" id="wr-kind" role="radiogroup" aria-label="매매와 전세"><label class="seg-option"><input type="radio" name="wr-k" value="sale" checked autocomplete="off"><span>매매가</span></label><label class="seg-option"><input type="radio" name="wr-k" value="rent" autocomplete="off"><span>전세가</span></label></div>
      <div class="wr-tiles" id="wr-tiles">{tiles}</div>
      {chips("wr-zone", "지역", [("all", "전국")] + [(x, x) for x in MAIN] + [("etc", "그 외 지역")])}
      <div class="field" id="wr-sido-f" hidden><label for="wr-sido-s">시·도</label><select id="wr-sido-s" autocomplete="off"><option value="">그 외 지역 모두</option>{"".join(f'<option value="{s}">{s}</option>' for s in others)}</select></div>
      <p class="notice" id="wr-stale" hidden>새 주의 자료를 아직 받지 못했습니다. 지난번에 받은 값입니다.</p>
      <div class="wk-head"><h2 id="wr-t">매매가 변동률</h2><button type="button" class="wr-sort" id="wr-sort" aria-label="순서 바꾸기">높은 순서</button></div>
      <ol class="wk-list" id="wr-rows">{body}</ol>
      <button type="button" class="btn btn-ghost sch-all" id="wr-more"{"" if len(rows) > SHOW else " hidden"}>{max(0, len(rows) - SHOW)}곳 더 보기</button>
      <p class="result-note">자료: 한국부동산원 전국주택가격동향조사(주간 아파트). 한 주 전 지수와 견준 값이고, 지난 움직임이 이어진다는 뜻이 아닙니다.</p>
      <script type="application/json" id="wr-conf">{json.dumps(conf, ensure_ascii=False, separators=(",", ":"))}</script>
    </section>
    <section class="card ap" id="wr-home" aria-labelledby="wrh-t" hidden>
      <p class="ap-back"><a href="#rate">‹ 시·군·구 순서로</a></p>
      <div class="wk-sum"><div><p>매매가 변동률</p><b id="wrh-v0">—</b><small id="wrh-s0"></small></div><div><p>전세가 변동률</p><b id="wrh-v1">—</b><small id="wrh-s1"></small></div></div>
      <div class="wk-head"><h2 id="wrh-t" tabindex="-1">주간 매매가 변동률</h2><span>최근 {len(ws)}주</span></div>
      <p class="rt-when" id="wrh-when" aria-hidden="true"></p>
      <div class="rt-plot" id="wrh-plot"></div>
      <p class="hint" id="wrh-hint"></p>
      <details class="wk-tbl"><summary>숫자로 보기</summary><div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">조사한 날</th><th scope="col">매매가</th><th scope="col">전세가</th></tr></thead><tbody id="wrh-rows"></tbody></table></div></details>
    </section>
    <section class="card ap" id="wr-sido" aria-labelledby="wrs-t">
      <h2 id="wrs-t">시·도별 매매가 변동률</h2>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="wrs-tbl"><thead><tr><th scope="col">시·도</th>{"".join(f'<th scope="col">{mon(d)}</th>' for d in ws[-3:])}</tr></thead><tbody>{tb}</tbody></table></div>
      <p class="hint">날짜는 조사한 월요일입니다. 「그 외 지역」은 서울·경기·인천을 뺀 나머지입니다.</p>
    </section>'''

RATE_PROSE = """
        <h3>가격 변동률은 조사한 값입니다</h3>
        <p>한국부동산원이 정해 둔 표본 아파트의 값을 매주 월요일 기준으로 조사해 지수로 만듭니다. 변동률은 그 지수가 한 주 전보다 몇 % 달라졌는지입니다. 실제로 팔린 값만 모은 것이 아니어서 거래가 거의 없던 주에도 숫자가 나옵니다. 5억원짜리 아파트에 0.10%는 50만원입니다.</p>
        <p>한 주의 숫자는 작아서 여러 주를 이어서 보는 편이 낫습니다. 지역을 누르면 최근 13주가 한 그래프에 나옵니다. 시·군·구의 값은 그 지역 전체의 값이라 단지마다 다를 수 있습니다.</p>
        <h3>변동률과 건수는 날짜가 다릅니다</h3>
        <p>변동률은 마지막으로 조사한 월요일까지의 이야기이고, 매매 건수는 신고 기한 30일이 지나야 다 모입니다. 두 숫자를 나란히 볼 때는 어느 주의 값인지 날짜를 먼저 확인하세요.</p>"""

def tab_row(): return """
    <div class="segmented" id="wk-tab" role="radiogroup" aria-label="볼 것"><label class="seg-option"><input type="radio" name="wk-t" value="rate" checked autocomplete="off"><span>가격 변동률</span></label><label class="seg-option"><input type="radio" name="wk-t" value="count" autocomplete="off"><span>매매 건수</span></label></div>""" if RONE and known() else ""

def first(M):   # 처음 보이는 순서: 새 신고가 모였으면 그것, 아니면 신고 기한이 지난 마지막 주
    i = M["open"] - 1
    if M["new"]: return (lambda r: r[4]), (lambda r: r[5]), "앞 7일", "많이 신고된 순서", span(day(M["at"], -6), M["at"])
    return (lambda r: r[3][i]), (lambda r: r[3][i - 1] if i else None), "한 주 전", "많이 계약한 순서", week(M["w"][i])

def summary(M):
    i, rows = M["open"] - 1, M["r"]; a = D(M["at"]); tot = [sum(r[3][k] for r in rows) for k in range(len(M["w"]))]; w = M["w"][i]
    out = f"{a.year}년 {a.month}월 {a.day}일까지 신고된 계약을 셌습니다. 신고 기한이 지난 마지막 주인 {week(w)}에 맺은 아파트 매매는 시·군·구 {len(rows)}곳에서 {tot[i]:,}건입니다."
    if i and tot[i - 1]:
        d = tot[i] - tot[i - 1]; out += f" 그 앞 주({tot[i - 1]:,}건)" + ("와 같습니다." if not d else f"보다 {abs(d):,}건 {'많습니다' if d > 0 else '적습니다'}.")
    top = [r for _, r in order(rows, lambda r: r[3][i])[:3] if r[3][i]]
    if len(top) == 3: out += " 많은 순서로 " + ", ".join(f"{esc(full(r[0]))} {r[3][i]:,}건" for r in top) + "입니다."
    return f'\n      <p class="ap-sum" id="wk-sum">{out}</p>'

def sido_table(M):
    ks = [k for k in range(M["open"] - 3, M["open"]) if k >= 0]; sidos = MAIN + [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]; body = ""
    for s in sidos:
        rs = [r for r in M["r"] if r[1] == s]
        if rs: body += f'<tr><th scope="row">{s}<small>{len(rs)}곳</small></th>' + "".join(f"<td>{sum(r[3][k] for r in rs):,}건</td>" for k in ks) + "</tr>"
    return f'''
    <section class="card ap" id="wk-sido" aria-labelledby="ws-t">
      <h2 id="ws-t">시·도별로 보면</h2>
      <div class="table-wrap"><table class="tbl nowrap-head ap-tbl" id="ws-tbl"><thead><tr><th scope="col">시·도</th>{"".join(f'<th scope="col">{week(M["w"][k])}</th>' for k in ks)}</tr></thead><tbody>{body}</tbody></table></div>
      <p class="hint">신고 기한이 지난 최근 {len(ks)}주입니다. 이름 아래 숫자는 시·군·구 수입니다.</p>
    </section>'''

def weekly_cards():
    if not known(): return f'''
    <section class="card" id="wk-empty">
      <h2>시·군·구별 매매 건수</h2>
      <p>실거래가 자료를 아직 받지 못했습니다. 계약 한 건 한 건은 <a href="{RT_HOME}" target="_blank" rel="noopener">국토교통부 실거래가 공개시스템</a>에서 볼 수 있습니다.</p>
    </section>'''
    M = model(); val, was, word, head, when = first(M); rs = order(M["r"], val); top = val(rs[0][1]) if rs else 0; n = len(M["w"]); others = [s for s in dict.fromkeys(v[0] for v in SGG.values()) if s not in MAIN]
    mode = f'''
      <div class="segmented" id="wk-mode" role="radiogroup" aria-label="세는 방법"><label class="seg-option"><input type="radio" name="wk-by" value="new" checked autocomplete="off"><span>새로 신고된 매매</span></label><label class="seg-option"><input type="radio" name="wk-by" value="week" autocomplete="off"><span>계약한 주로 보기</span></label></div>''' if M["new"] else ""
    weeks = "".join(f'<option value="{k}"{" selected" if k == M["open"] - 1 else ""}>{week(M["w"][k])}{" (아직 신고 중)" if k >= M["open"] else ""}</option>' for k in range(n - 1, -1, -1))
    soon = "" if M["new"] else f'\n      <p class="hint" id="wk-soon">날마다 새로 신고된 건수도 모으고 있습니다. 7일치가 쌓이면 가장 최근에 신고된 매매가 많은 순서도 이 자리에 나옵니다.</p>'
    return f'''
    <section class="card ap" id="wk-list" data-at="{M["at"]}" aria-labelledby="wk-t">{summary(M)}
      {chips("wk-zone", "지역", [("all", "전국")] + [(x, x) for x in MAIN] + [("etc", "그 외 지역")])}
      <div class="field" id="wk-sido-f" hidden><label for="wk-sido-s">시·도</label><select id="wk-sido-s" autocomplete="off"><option value="">그 외 지역 모두</option>{"".join(f'<option value="{s}">{s}</option>' for s in others)}</select></div>{mode}
      <div class="field" id="wk-week-f"{" hidden" if M["new"] else ""}><label for="wk-week">계약한 주</label><select id="wk-week" autocomplete="off">{weeks}</select></div>
      <p class="notice" id="wk-stale" hidden>자료가 며칠째 새로 받아지지 않았습니다. 그 사이 신고된 계약은 빠져 있습니다.</p>
      <div class="wk-head"><h2 id="wk-t">{head}</h2><span id="wk-when">{when}</span></div>
      <p class="notice" id="wk-open" hidden>신고 기한이 아직 남은 주입니다. 앞으로 더 늘어나니 앞의 주와 견주지 마세요.</p>
      <ol class="wk-list" id="wk-rows">{"".join(line(k, r, val(r), was(r), word, top, M["new"] or settled(M, r, M["open"] - 1)) for k, r in rs[:SHOW])}</ol>
      <button type="button" class="btn btn-ghost sch-all" id="wk-more"{"" if len(rs) > SHOW else " hidden"}>{max(0, len(rs) - SHOW)}곳 더 보기</button>{late(M)}{soon}
      <p class="result-note">지난 계약을 센 값이고 앞으로의 가격이나 거래를 뜻하지 않습니다. 집이 많은 시·군·구일수록 건수도 많습니다.</p>
      <script type="application/json" id="wk-conf">{json.dumps(M, ensure_ascii=False, separators=(",", ":"))}</script>
    </section>
    <section class="card ap" id="wk-home" aria-labelledby="wh-t" hidden>
      <p class="ap-back"><a href="#list">‹ 시·군·구 순서로</a></p>
      <p class="hint" id="wh-norate" hidden>한국부동산원이 주간 변동률을 따로 내지 않는 지역이라 매매 건수만 나옵니다.</p>
      <div class="wk-sum"><div><p id="wh-k0">마지막 주</p><b id="wh-v0">—</b><small id="wh-s0"></small></div><div><p>새로 신고된 매매</p><b id="wh-v1">—</b><small id="wh-s1"></small></div></div>
      <div class="wk-head"><h2 id="wh-t" tabindex="-1">계약한 주별 건수</h2><span>최근 {n}주</span></div>
      <p class="rt-when" id="wh-when" aria-hidden="true"></p>
      <ul class="wk-key" aria-hidden="true"><li><span class="k"></span>신고 기한이 지난 주</li><li><span class="k open"></span>아직 신고 중</li></ul>
      <div class="rt-plot" id="wh-plot"></div>
      <p class="hint">계약하고 30일 안에 신고하면 되어서 빗금 친 주는 앞으로 더 늘어납니다. 지금 적어 보여도 거래가 줄었다는 뜻은 아닙니다.</p>
      <details class="wk-tbl"><summary>숫자로 보기</summary><div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">계약한 주</th><th scope="col">매매</th></tr></thead><tbody id="wh-rows"></tbody></table></div></details>
      <div class="rp-go"><a class="btn btn-primary" id="wh-apt" href="{APT_PAGE}">단지별 실거래가 보기</a><a class="btn btn-ghost" id="wh-town" href="{TOWN_PAGE}">우리 동네 한눈에 보기</a></div>
    </section>{sido_table(M)}'''

def weekly_page():
    f, name, title, desc, _ = next(x for x in TABLES if x[0] == WEEK_PAGE)
    if RONE:
        at = RONE["weeks"][-1]; ym = f"{at[:4]}년 {D(at).month}월 {D(at).day}일"
        title = f"주간 아파트값 변동률 — {ym} 기준 시·군·구 순위" + ("와 매매 건수" if known() else ""); desc = f"{ym} 조사한 시·군·구별 주간 아파트 매매가·전세가 변동률" + ("과 매매 건수" if known() else "") + "입니다. 지역을 누르면 최근 13주를 그래프로 봅니다. 자료는 한국부동산원과 국토교통부."
    elif known():
        at = DATA["apt"]["fetched"]; ym = f"{at[:4]}년 {int(at[5:7])}월"
        title = f"주간 아파트 매매 동향 — {ym} 시·군·구별 매매 건수 순위"; desc = f"{ym} " + desc
    rel = "".join(f'<a class="tool-card" href="{p}"><p class="t">{n}</p><p class="d">{d}</p></a>' for p in ("home-buying-cash.html", "acquisition-tax.html", "dsr.html", "fee.html") for (q, n, _t, _d, _c, d) in TOOLS if q == p)
    main = f'''    <section class="hero">
      <p class="eyebrow">Weekly</p>
      <h1 id="wk-h1">주간 아파트 매매 동향</h1>
      <p class="hero-sub" id="wk-sub">{"시·군·구마다 한 주 동안 값이 얼마나 바뀌고 계약이 몇 건 있었는지 봅니다" if RONE else "어느 지역에서 매매 계약이 많았는지 한 주씩 봅니다"}</p>
    </section>{tab_row()}{rate_cards() if RONE else ""}{weekly_cards() if known() or not RONE else ""}{INLINE_AD}
    <section class="card">
      <h2>{"숫자를 읽는 법" if RONE else "건수를 읽는 법"}</h2>
      <div class="prose">{RATE_PROSE if RONE else ""}
        <h3>지난주 계약은 지금 셀 수 없습니다</h3>
        <p>집을 사고팔면 계약한 날부터 30일 안에 신고합니다. 계약하자마자 신고하는 사람도 있고 기한이 다 되어 신고하는 사람도 있어, 지난주에 맺은 계약을 오늘 세면 일부만 잡힙니다. 그래서 끝난 지 30일이 지난 주를 먼저 보여 주고, 그보다 가까운 주에는 「아직 신고 중」이라고 적었습니다. 최근 몇 주의 건수가 뚝 떨어져 보여도 거래가 그만큼 줄었다는 뜻은 아닙니다.</p>
        <h3>계약한 주와 새로 신고된 매매</h3>
        <ul>
          <li><strong>계약한 주</strong> — 월요일부터 일요일까지 맺은 계약입니다. 주마다 견주기에 맞지만 한 달쯤 지난 이야기입니다.</li>
          <li><strong>새로 신고된 매매</strong> — 최근 7일 동안 신고 자료에 새로 올라온 계약입니다. 가장 가까운 움직임이지만 한 달 전에 맺은 계약도 섞여 있습니다. 날마다 받은 건수가 전날보다 얼마나 늘었는지로 셉니다.</li>
        </ul>
        <h3>무엇을 넣고 뺐나</h3>
        <ul>
          <li><strong>해제된 계약</strong> — 계약한 주의 건수에서 뺐습니다. 나중에 해제가 신고되면 지난 주의 건수가 줄기도 합니다.</li>
          <li><strong>직거래</strong> — 중개사 없이 맺은 계약은 뺐습니다. 가족 사이 거래가 섞여 있어 <a href="{APT_PAGE}">아파트 실거래가</a>의 매매와 같은 기준으로 맞췄습니다. 직거래까지 세는 곳의 거래량보다는 적게 나옵니다.</li>
          <li><strong>분양권과 입주권</strong> — 다른 자료라 들어 있지 않습니다.</li>
        </ul>
        <h3>건수가 많은 곳이 뜻하는 것</h3>
        <p>아파트가 많은 시·군·구는 늘 위쪽에 있습니다. 아파트가 10만 채인 구의 50건과 1만 채인 군의 30건을 나란히 놓고 어느 쪽 거래가 활발한지 말하기는 어렵습니다. 새 단지가 입주할 때처럼 한꺼번에 몰리는 주도 있습니다. 순위보다는 한 지역을 골라 지난 몇 주와 견줘 보는 편이 낫고, 얼마에 팔렸는지는 단지별 실거래가에서 확인하세요.</p>
      </div>
      <p class="result-note">{"" if RONE else "매매가 몇 % 오르고 내렸는지는 이 화면에 없습니다. "}달마다 바뀐 지수는 <a href="guide-apartment-2026.html">2026년 아파트값 변동률</a>, 실거래가를 볼 때 주의할 점은 <a href="guide-apt-real-price.html">아파트 실거래가 보는 법</a>에 있습니다.</p>
    </section>
    <section class="card related" aria-labelledby="rel-title">
      <h2 id="rel-title">함께 쓰는 계산기</h2>
      <div class="tool-grid">{rel}</div>
    </section>
''' + faq_section([
        ("자료는 어디서 오고 언제 바뀌나요?", ["국토교통부의 아파트 매매 실거래가를 공공데이터포털에서 하루 한 번 받습니다. 이번 달과 그 앞 석 달에 맺은 계약을 세고, 자료를 받지 못한 날에는 지난번에 받은 값을 그대로 보여 줍니다."]),
        ("뉴스에 나오는 거래량과 왜 다른가요?", ["세는 날과 기준이 달라서입니다. 이 화면은 해제된 계약과 직거래를 빼고 계약한 날로 셉니다. 한국부동산원의 부동산거래현황은 신고한 날로 셉니다. 같은 때의 거래라도 언제 세었는지에 따라 숫자가 달라집니다."]),
        ("같은 주의 건수가 어제와 다릅니다", ["새로 신고된 계약이 더해지거나 해제된 계약이 빠져서입니다. 신고 기한이 지난 주도 늦은 신고나 해제 때문에 조금씩 바뀝니다."]),
        ("동이나 단지까지 볼 수 있나요?", ["이 화면은 시·군·구까지입니다. 지역을 누른 뒤 「단지별 실거래가 보기」로 가면 단지마다 최근 넉 달의 매매 건수와 가운데값이 나옵니다."]),
        ("거래가 많으면 집값이 오르나요?", ["그렇게 정해져 있지 않습니다. 값을 낮춘 집이 많이 팔려 건수가 느는 때도 있습니다. 이 화면은 지난 계약을 센 값이고 특정 지역을 추천하지 않습니다."]),
    ] + ([
        ("변동률은 언제 새로 나오나요?", ["한국부동산원이 매주 월요일을 기준으로 조사해 그 주 목요일에 발표합니다. 이 화면은 하루에 여러 번 확인해 새로 나온 주를 더합니다. 명절이 낀 주는 발표를 쉬기도 합니다."]),
        ("우리 군은 왜 변동률이 없나요?", [f"주간 조사는 시·군·구 {len(SGG)}곳 가운데 {sum(c in SGG for c in RONE['sale'])}곳만 따로 발표됩니다. 나머지 지역은 매매 건수와 실거래가에서 볼 수 있습니다."]),
    ] if RONE else []))
    return page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), scripts=["js/apt-weekly.js"],
                disclaimer=("변동률은 한국부동산원이 발표한 주간 지수로 냈습니다. " if RONE else "") + "본 건수는 국토교통부에 신고된 계약을 센 참고용입니다. 신고가 이어지는 동안 값이 바뀝니다.")

if __name__ == "__main__":   # verify.js용: python3 pages_weekly.py < 아파트 자료.json (변동률은 RONE_FILE로 준다)
    DATA["apt"] = json.load(sys.stdin); site_core.APTPRICE = DATA["apt"]
    sys.stdout.write(weekly_page())
