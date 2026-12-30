# 은행 대출·예금 금리 추이(2026-12-29) — tools/data/bank_rates.json(한국은행 예금은행 가중평균금리, 신규취급액)으로 그린다.
# 자료는 배포할 때 tools/data/fetch_rates.py가 새 달이 나왔는지 보고 바꾼다. 문장 속 달과 금리는 모두 자료에서 나오므로 손으로 고칠 것이 없다.
# 까닭과 풀이는 guide-loan-rate-trend, 앞으로의 전망은 guide-base-rate-outlook이 맡는다. 이 쪽은 숫자만 보인다.
from site_core import *
from pages_tables import sec, tbl, table_page

RATES = json.load(open(os.path.join(ROOT, "tools/data/bank_rates.json"), encoding="utf-8"))
NAMES = {"mortgage": "주택담보대출", "mortgage_fixed": "주담대 고정형", "mortgage_var": "주담대 변동형", "jeonse": "전세자금대출", "credit": "일반 신용대출", "deposit": "정기예금 1년", "installment": "정기적금 1~2년"}
LINES = [("mortgage", "주택담보대출"), ("jeonse", "전세자금대출"), ("deposit", "정기예금 1년"), ("base", "기준금리")]   # 그래프에 그리는 네 줄
HEADS = ["주담대", "전세대출", "예금 1년", "기준금리"]   # 줄이 많은 표의 짧은 제목. 길면 폰에서 표가 세로로 풀려 아주 길어진다
LOAN = 300000000

def back(ym, n):
    i = int(ym[:4]) * 12 + int(ym[4:]) - 1 - n
    return f"{i // 12}{i % 12 + 1:02d}"
def ym_text(ym): return f"{ym[:4]}년 {int(ym[4:])}월"
def dot(ym): return f"{ym[:4]}.{int(ym[4:])}"   # 좁은 폰에서 「2026년 / 11월」로 꺾이지 않게 표에서는 짧게
def base_at(ym):
    """그달 마지막 날의 기준금리"""
    return [r for d, r in RATE_HISTORY if d[:7].replace("-", "") <= ym][-1]
def pct(v): return "—" if v is None else f"{v:.2f}%"
def diff(a, b):
    d = round(a - b, 2)
    return "그대로" if d == 0 else f"{'+' if d > 0 else '−'}{abs(d):.2f}%p"
def pay(p, rate, n=360):
    i = rate / 1200; return round(p * i / (1 - (1 + i) ** -n))

def rates_page(data=None):
    s = (data or RATES)["series"]; m = s["mortgage"]; now = max(m); prev, year = back(now, 1), back(now, 12)
    s = {**s, "base": {k: base_at(k) for k in m}}
    rows = [[NAMES.get(k, "한국은행 기준금리"), pct(s[k][now]), diff(s[k][now], s[k][prev]), diff(s[k][now], s[k][year])] for k in [*NAMES, "base"]]
    move = lambda a, b, w: f"{w}과 같습니다" if round(a - b, 2) == 0 else f"{w}보다 {abs(a - b):.2f}%포인트 {'높습니다' if a > b else '낮습니다'}"
    hi, lo = max(m, key=lambda k: (m[k], k)), min(m, key=lambda k: (m[k], k))
    months = [[dot(k), *(pct(s[x].get(k)) for x, _ in LINES)] for k in (back(now, i) for i in range(13))]
    years = [[f"{y}년", *(pct(s[x].get(f"{y}12")) for x, _ in LINES)] for y in range(int(now[:4]) - (now[4:] != "12"), 2009, -1)]
    a, b = pay(LOAN, m[now]), pay(LOAN, m[year]); fx, vr = s["mortgage_fixed"][now], s["mortgage_var"][now]
    gap = round(fx - vr, 2)
    order = "고정형과 변동형이 같습니다" if gap == 0 else f"{'고정형' if gap > 0 else '변동형'}이 {abs(gap):.2f}%포인트 높습니다"
    pays = [[f"{dot(k)} ({m[k]:.2f}%)", man_won(pay(LOAN, m[k])), man_won(pay(LOAN, m[k]) * 12)] for k in (now, year, lo)]
    start = min(m); chart = {"from": start, "lines": [[n, [s[k].get(back(now, i)) for i in range(len(m) - 1, -1, -1)]] for k, n in LINES]}
    keys = "".join(f'<li class="rk-{i}"><span class="k" aria-hidden="true"></span><span class="n">{n}</span><b>{pct(s[k][now])}</b></li>' for i, (k, n) in enumerate(LINES))
    body = f'''
    <section class="card result-hero">
      <p class="result-kicker">{ym_text(now)} 새 주택담보대출 평균금리</p>
      <p class="result-big"><span>{m[now]:.2f}</span><span class="won">%</span></p>
      <div class="stat-row"><div class="stat"><p class="k">한 달 전과 견주면</p><p class="v">{diff(m[now], m[prev])}</p></div><div class="stat"><p class="k">1년 전과 견주면</p><p class="v">{diff(m[now], m[year])}</p></div></div>
      <p class="result-note">은행이 그달에 새로 내준 대출의 평균입니다. 이미 빌린 사람의 금리나 은행이 지금 내거는 금리와는 다릅니다.</p>
    </section>
    <section class="card" id="rt-card" aria-labelledby="rt-t">
      <h2 id="rt-t">그래프로 보기</h2>
      <div class="chips" role="group" aria-label="기간" id="rt-range" hidden><button type="button" class="chip" data-m="12" aria-pressed="false">1년</button><button type="button" class="chip" data-m="36" aria-pressed="false">3년</button><button type="button" class="chip" data-m="60" aria-pressed="true">5년</button><button type="button" class="chip" data-m="0" aria-pressed="false">전체</button></div>
      <p class="rt-when" id="rt-when" role="status">{ym_text(now)}</p>
      <ul class="rt-keys" id="rt-keys">{keys}</ul>
      <div class="rt-plot" id="rt-plot" hidden></div>
      <noscript><p class="hint">그래프는 자바스크립트를 켜야 보입니다. 같은 숫자가 아래 표에 있습니다.</p></noscript>
      <p class="hint">그래프를 누르거나 손가락으로 옮기면 그달의 금리가 위에 나옵니다.</p>
      <script type="application/json" id="rt-data">{json.dumps(chart, ensure_ascii=False, separators=(",", ":"))}</script>
    </section>''' + \
    sec(f"{ym_text(now)} 금리 한눈에", tbl(["무엇의 금리", ym_text(now), "한 달 전보다", "1년 전보다"], rows) + f'<div class="prose"><p>주택담보대출 평균은 {move(m[now], m[prev], "한 달 전")}. {ym_text(now)}에는 {order}.</p></div>',
        "한국은행 「금융기관 가중평균금리」 가운데 예금은행, 신규취급액 기준입니다. 고정형에는 처음 몇 해만 금리가 고정된 대출도 들어갑니다. 기준금리는 그달 마지막 날의 값입니다.") + \
    sec("3억원을 30년 빌리면 한 달에 얼마", tbl(["그달 평균금리", "한 달에 내는 돈", "1년에 내는 돈"], pays) + f'''<div class="prose">
        <p>원리금균등으로 빌렸을 때입니다. {ym_text(year)}에 빌린 사람과 {ym_text(now)}에 빌린 사람은 한 달에 {"같은 금액을 냅니다" if a == b else man_won(abs(a - b)) + " 차이가 납니다"}. 맨 아래는 {start[:4]}년부터 지금까지 평균금리가 가장 낮았던 달입니다.</p>
        <p class="try"><a href="loan.html#v=principal={LOAN}&amp;rate={m[now]:.2f}&amp;months=360&amp;method=annuity">이 금리로 대출이자 계산기 열기 →</a></p>
      </div>''') + \
    sec("최근 1년, 달마다", tbl(["달", *HEADS], months)) + \
    sec("해마다 12월 금리", tbl(["해", *HEADS], years) + f'''<div class="prose">
        <p>{start[:4]}년부터 지금까지 주택담보대출 평균금리가 가장 높았던 달은 {ym_text(hi)} {m[hi]:.2f}%, 가장 낮았던 달은 {ym_text(lo)} {m[lo]:.2f}%입니다.</p>
      </div>''', "전세자금대출은 2015년, 정기예금 1년은 2012년부터 통계가 있습니다.") + \
    sec("이 숫자를 볼 때 알아 둘 것", '''<div class="prose">
        <ul>
          <li><strong>내가 받을 금리가 아닙니다</strong> — 신용점수와 담보, 대출 기간, 우대 조건에 따라 달라집니다. 은행별로 실제 내준 금리는 은행연합회 소비자포털에서 신용점수 구간별로 볼 수 있습니다</li>
          <li><strong>기준금리와 폭도 때도 다릅니다</strong> — 고정금리는 은행채 5년물, 변동금리는 코픽스를 주로 따라갑니다. 기준금리가 바뀌기 전에 먼저 움직이는 일도 많습니다</li>
          <li><strong>한 달쯤 늦은 숫자입니다</strong> — 한국은행이 매달 말에 앞달의 평균을 냅니다. 새 달이 나오면 이 쪽도 바뀝니다</li>
        </ul>
        <p>요즘 금리가 움직인 까닭은 <a href="guide-loan-rate-trend.html">대출금리 1년 동향</a>에, 기준금리를 정한 날짜는 <a href="base-rate-history.html">기준금리 변동 이력</a>에 있습니다.</p>
      </div>''')
    title = f"주택담보대출 금리 추이 — {ym_text(now)} 은행 평균 {m[now]:.2f}%, 전세대출·예금 금리 그래프"
    desc = f"{ym_text(now)} 은행 평균금리는 주택담보대출 {m[now]:.2f}%, 전세자금대출 {s['jeonse'][now]:.2f}%, 1년 정기예금 {s['deposit'][now]:.2f}%입니다. {start[:4]}년부터 달마다 어떻게 바뀌었는지 그래프와 표로 볼 수 있습니다. 한국은행 통계입니다."
    return table_page(RATES_PAGE, "Table · Bank Rates", "주담대·전세대출·신용대출·예금의 은행 평균금리", body, ["loan.html", "rate-compare.html", "jeonse-loan.html", "savings.html",
        ("guide-variable-rate-reset.html", "내 변동금리가 바뀌는 날"), ("guide-mixed-rate-reset.html", "5년 고정이 끝난 뒤의 월 상환액")], title=title, desc=desc, scripts=["js/bank-rates.js"])

RATES_PAGES = {RATES_PAGE: rates_page}

if __name__ == "__main__":   # verify.js가 다른 자료로 그린 쪽을 시험할 때 쓴다: python3 pages_rates.py < 자료.json
    import sys
    sys.stdout.write(rates_page(json.load(sys.stdin)))
