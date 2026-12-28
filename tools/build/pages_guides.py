# 안내 글 4편, 안내 글 목록, 홈 허브
import html
from site_core import *
from pages_schedule import home_upcoming
from guide_keys import GUIDE_KEYS

def _plain(x):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", x)))

def keynums(path, lead, body, cta):
    """글 맨 위 「핵심 숫자」 상자와 계산기 버튼(2026-11). 값은 guide_keys.GUIDE_KEYS, 본문·첫 문단에 똑같이 있어야 한다."""
    items = GUIDE_KEYS.get(path[6:-5], [])
    text = _plain(lead + " " + body)
    bad = [v for v, _l in items if v not in text]
    assert not bad, path + ": 핵심 숫자가 본문에 없습니다 — " + ", ".join(bad)
    cards = "".join(f'<div class="kn"><p class="v">{v}</p><p class="k">{l}</p></div>' for v, l in items)
    grid = f'<div class="kn-grid">{cards}</div>' if items else ""
    return f'''
      <section class="keynums" aria-label="핵심 숫자">{grid}
        <a class="kn-cta" href="{cta[1]}">{cta[2]} →</a>
      </section>'''

def toc(body):
    """소제목이 넷 이상인 글은 「이 글의 차례」를 접어 둔다. 소제목에 s-1, s-2 … id를 붙인다."""
    heads = re.findall(r"<h2>(.*?)</h2>", body)
    n = iter(range(1, 999))
    body = re.sub(r"<h2>", lambda m: f'<h2 id="s-{next(n)}">', body)
    if len(heads) < 4: return body, ""
    items = "".join(f'<li><a href="#s-{i}">{_plain(h).strip()}</a></li>' for i, h in enumerate(heads, 1))
    return body, f'''
      <details class="toc">
        <summary>이 글의 차례 <span class="n">{len(heads)}</span></summary>
        <ol>{items}</ol>
      </details>'''

def article(path, h1, lead, blocks, cta, related_tools):
    cta_html = f'''
        <div class="cta-box"><p>{cta[0]}</p><a class="btn btn-primary" href="{cta[1]}">{cta[2]}</a></div>'''
    rel = "".join(f'<a class="tool-card" href="{f}"><p class="t">{n}</p><p class="d">{d}</p></a>' for (f, n, _t, _d, _c, d) in [t for t in TOOLS if t[0] in related_tools])
    body, toc_html = toc("\n".join(blocks))
    return f'''    <article class="article">
      <section class="hero">
        <p class="eyebrow">Guide</p>
        <h1>{h1}</h1>
        <p class="lead">{lead}</p>
        <p class="meta"><a href="about.html#how">100lab 작성</a> · {DATE_LINE} · 참고용 설명이며 금융·세무·법률 자문이 아닙니다</p>
      </section>{keynums(path, lead, body, cta)}{toc_html}
      <section class="card">
        <div class="prose">
{body}
        </div>{cta_html}
      </section>{sources.card(sources.GUIDE_SOURCES[path[6:-5]])}{INLINE_AD}{body_promo("      ", "promo-page promo-low")}
      <section class="card related" aria-labelledby="rel-title">
        <h2 id="rel-title">이 글과 함께 쓰는 계산기</h2>
        <div class="tool-grid">{rel}</div>
      </section>{topic_guides(path)}
      <p class="hint" style="margin-top:14px"><a href="guides.html">← 안내 글 목록</a></p>
    </article>'''

def guide_repayment():
    g = GUIDES[0]
    blocks = [
        "<p>3억원을 연 4%로 30년 빌리면 첫 달에 원리금균등은 143만 2,246원, 원금균등은 183만 3,333원을 냅니다. 원금균등이 첫 달에 40만원쯤 더 내는 대신, 30년 총 이자는 약 3,510만원 적습니다. 처음에 많이 내고 이자를 줄일지, 매달 같은 금액으로 고르게 낼지를 정하는 것이 상환 방식입니다. 이자만 내다가 만기에 원금을 한꺼번에 갚는 만기일시까지 세 가지가 있습니다.</p>",
        "<h2>같은 조건, 세 가지 결과</h2>",
        "<p>1억원을 연 4.5%로 10년 동안 빌리는 경우입니다.</p>",
        '<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">방식</th><th scope="col">첫 달</th><th scope="col">총 이자</th></tr></thead><tbody>'
        '<tr><th scope="row">원리금균등</th><td>1,036,384원</td><td>약 2,437만원</td></tr>'
        '<tr><th scope="row">원금균등</th><td>1,208,333원</td><td>약 2,269만원</td></tr>'
        '<tr><th scope="row">만기일시</th><td>375,000원</td><td>4,500만원</td></tr></tbody></table></div>',
        "<p>마지막 달은 원리금균등이 첫 달과 같은 1,036,384원, 원금균등이 836,458원, 만기일시는 원금까지 한 번에 갚아 100,375,000원입니다.</p>",
        "<p>총 이자만 보면 원금균등이 가장 적고 만기일시가 가장 많습니다. 첫 달 부담은 정반대입니다.</p>",
        "<h2>원리금균등: 매달 같은 금액</h2>",
        "<p>원금과 이자를 합한 총액이 매달 같습니다. 초반에는 그 안에서 이자 비중이 크고, 갚아갈수록 원금 비중이 커집니다. 매달 나가는 돈이 일정해 생활비 계획을 세우기 쉽습니다.</p>",
        "<p>단점은 초반에 원금이 천천히 줄어 총 이자가 원금균등보다 많다는 점입니다. 위 예시에서는 약 168만원 차이입니다.</p>",
        "<h2>원금균등: 처음이 무겁고 갈수록 가벼움</h2>",
        "<p>매달 갚는 원금이 같습니다. 이자는 남은 원금에 붙으니 매달 조금씩 줄어들어 총 납부액도 매달 줄어듭니다. 원금이 빨리 줄어 총 이자가 가장 적습니다.</p>",
        "<p>대신 첫 달 부담이 원리금균등보다 큽니다. 위 예시에서는 17만 1,949원을 더 냅니다. 갈수록 줄어 57번째 달부터는 원리금균등보다 적게 냅니다.</p>",
        "<h2>만기일시: 이자만 내다 한 번에</h2>",
        "<p>기간 내내 이자만 내고 만기에 원금을 한 번에 갚습니다. 매달 부담이 가장 가볍지만 원금이 전혀 줄지 않아 총 이자가 가장 많습니다. 전세자금대출처럼 만기에 목돈이 돌아오는 상황에 쓰는 방식입니다.</p>",
        "<p>일반 주택담보대출이나 신용대출을 이 방식으로 받으면 만기에 원금을 마련하지 못해 다시 대출을 받는 상황이 생기기 쉽습니다.</p>",
        "<h2>30년 주택담보대출이면 차이가 커진다</h2>",
        "<p>기간이 길수록 두 방식의 차이도 커집니다. 3억원을 연 4%로 30년 빌리는 경우를 <a href='loan.html'>대출이자 계산기</a>에 넣었습니다.</p>",
        '<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">방식</th><th scope="col">첫 달</th><th scope="col">총 이자</th></tr></thead><tbody>'
        '<tr><th scope="row">원리금균등</th><td>1,432,246원</td><td>2억 1,560만</td></tr>'
        '<tr><th scope="row">원금균등</th><td>1,833,333원</td><td>1억 8,050만</td></tr></tbody></table></div>',
        "<p>총 이자는 만원 아래를 버린 값입니다. 원금균등의 월 상환액은 매달 2,778원씩 줄어 마지막 달에는 83만 6,111원입니다. 12년쯤 지난 146번째 달부터는 원리금균등보다 적게 냅니다.</p>",
        "<p>원리금균등 첫 달 143만 2,246원을 뜯어보면 이자가 100만원, 원금은 43만 2,246원입니다. 갚는 돈의 약 70%가 이자입니다. 초반에 원금이 천천히 줄어드는 이유가 이것이고, 몇 년 뒤 중도상환을 생각한다면 그때 남은 원금을 대출이자 계산기의 「회차별 상환표」에서 미리 확인해 두는 것이 좋습니다. 10년을 갚았을 때 남은 원금은 원리금균등이 2억 3,635만원, 원금균등이 2억원입니다. 먼저 갚을 때 드는 돈은 <a href='guide-prepayment.html'>중도상환수수료</a>에 있습니다.</p>",
        "<h2>어떻게 고르나</h2>",
        "<ul><li>매달 지출을 일정하게 유지하는 것이 중요하면 <strong>원리금균등</strong></li><li>초반 부담을 감당할 수 있고 총 이자를 줄이고 싶으면 <strong>원금균등</strong></li><li>만기에 목돈이 들어오는 것이 확실하면 <strong>만기일시</strong></li></ul>",
        "<p>총 이자만 놓고 보면 원금균등이 적지만, 그만큼 초반에 나가는 돈이 많습니다. 3억원·30년이면 첫해에 원리금균등은 1,718만원, 원금균등은 2,181만원을 냅니다. 460만원쯤 되는 이 차이를 첫해에 감당할 수 있는지부터 보면 됩니다.</p>",
        "<h2>거치기간이 있을 때</h2>",
        "<p>거치기간은 원금 상환을 미루고 이자만 내는 기간입니다. 당장 부담은 줄지만 그 기간만큼 원금이 안 줄어 이후 상환액이 커지고 총 이자도 늘어납니다. 거치를 넣을 때는 거치가 끝난 뒤의 월 상환액을 반드시 확인하세요.</p>",
        "<p>처음 예시(1억원, 연 4.5%, 10년, 원리금균등)에 거치 1년을 넣으면 이렇게 바뀝니다. 거치 1년이 전체 10년 안에 들어가, 남은 9년 동안 원금을 갚는 경우입니다.</p>",
        '<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">구분</th><th scope="col">거치 없음</th><th scope="col">거치 1년</th></tr></thead><tbody>'
        '<tr><th scope="row">1~12개월</th><td>1,036,384원</td><td>375,000원</td></tr>'
        '<tr><th scope="row">13개월부터</th><td>1,036,384원</td><td>1,127,759원</td></tr>'
        '<tr><th scope="row">총 이자</th><td>약 2,437만원</td><td>약 2,630만원</td></tr></tbody></table></div>',
        "<p>첫해에는 매달 66만원가량 덜 내지만, 그 뒤 9년 동안은 매달 9만 1,375원을 더 내고, 총 이자는 193만 1,909원 늘어납니다. 상품에 따라 거치기간을 전체 기간에 더해 만기를 늘리기도 하니, 약정서에서 어느 쪽인지 확인하세요.</p>",
    ]
    return page(g[2], g[3], g[0], article(g[0], g[1], "원리금균등, 원금균등, 만기일시로 갚을 때 첫 달과 마지막 달에 내는 돈, 총 이자를 1억원·10년과 3억원·30년으로 견줍니다.", blocks,
                ("내 조건으로 세 방식을 바로 비교해 보세요.", "loan.html", "대출이자 계산기 열기"), ["loan.html", "dsr.html", "prepayment.html", "rate-compare.html"]),
                extra_head=article_ld(g[2], g[3], g[0]) + breadcrumb_ld(g[1], g[0]), og_type="article")

def guide_brokerage():
    # 금액별 상한은 guide-brokerage-table.html에 있다. 이 글은 누가·언제 내나, 파기, 초과 요구, 적는 곳만 다룬다(공인중개사법 32·33조, 시행령 27조의2)
    g = GUIDES[1]
    blocks = [
        "<p>복비(중개보수)는 <strong>중개를 맡긴 양쪽이 각자 자기 몫만</strong> 냅니다. 요율표의 상한도 한쪽이 내는 금액입니다. 전세 3억원이면 세입자가 낼 상한이 90만원이고, 집주인이 낼 90만원은 따로입니다. 중개사가 양쪽에서 받는 돈을 더하면 180만원까지가 되지만, 한 사람이 그 돈을 다 내는 것은 아닙니다.</p>",
        "<h2>누가 내나</h2>",
        '<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">상황</th><th scope="col">원칙</th></tr></thead><tbody>'
        '<tr><th scope="row">매매</th><td>파는 사람과 사는 사람이 각자</td></tr>'
        '<tr><th scope="row">새 전세·월세 계약</th><td>집주인과 새 세입자가 각자</td></tr>'
        '<tr><th scope="row">만기 전에 나가는 집의 새 계약</th><td>집주인과 새 세입자가 각자. 나가는 세입자가 대신 내는 것은 합의한 때만</td></tr>'
        '<tr><th scope="row">같은 집에서 조건 그대로 연장</th><td>중개가 없었다면 낼 것도 없음</td></tr>'
        '<tr><th scope="row">중개를 맡기지 않은 상대방</th><td>따로 내기로 약속하지 않았다면 내지 않음</td></tr></tbody></table></div>',
        "<p>자주 다투는 것은 세 번째입니다. 법제처는 만기 전에 나가는 세입자가 중개를 맡겼더라도, 중개보수를 낼 의뢰인은 그 세입자가 아니라 집주인이라고 해석했습니다(법령해석 09-0384). 나가는 세입자에게는 새 계약의 보증금과 기간을 정할 권한이 없기 때문입니다. 다만 만기 전에 나가려면 집주인이 동의해야 해서, 동의하는 대신 세입자가 집주인 몫을 내기로 하는 일이 있습니다. 그렇게 정했다면 금액의 기준은 내 계약이 아니라 새 계약입니다. 살던 집이 전세 3억원이었어도 새 세입자가 3억 5,000만원에 들어오면 상한은 105만원입니다.</p>",
        "<p>묵시적으로 갱신된 뒤 나갈 때는 세입자에게 법이 준 해지권이 있어 사정이 다릅니다. 그때의 통지와 복비는 <a href='guide-implied-renewal.html'>묵시적 갱신 뒤 이사 가려면</a>에 따로 적었습니다.</p>",
        "<h2>언제 내나</h2>",
        "<p>내는 날은 중개사와 약속한 날이고, 정하지 않았다면 거래대금을 다 치른 날, 보통 <strong>잔금일</strong>입니다(공인중개사법 시행령 27조의2). 계약서를 쓰는 날 전부 달라거나 절반을 먼저 달라는 요청은 받아들일 수도, 잔금일에 내겠다고 할 수도 있습니다. 먼저 냈다면 계약이 깨졌을 때 돌려받을 수 있는지가 문제로 남으니, 언제 얼마를 낼지는 서명하기 전에 정합니다.</p>",
        "<h2>계약이 깨지면</h2>",
        "<ul><li><strong>중개사의 고의나 과실로</strong> 계약이 무효·취소·해제됐다면 중개사는 보수를 받을 수 없습니다(공인중개사법 32조). 이미 냈다면 돌려 달라고 합니다. 등기부의 근저당을 알리지 않아 계약을 취소한 경우처럼, 중개사의 잘못 때문에 깨졌다는 점을 보여 줄 자료가 있어야 합니다</li>"
        "<li><strong>거래한 사람 쪽 사정으로</strong> 깨졌다면 보수를 내야 할 수 있습니다. 중개는 계약서를 쓴 때에 끝난 것으로 보기 때문입니다. 내가 아니라 상대가 마음을 바꾼 경우에도 내 몫을 청구받을 수 있습니다</li>"
        "<li><strong>계약서를 쓰기 전</strong>에 그만뒀다면 보수도 없습니다. 집을 여러 번 보여 줬다는 것만으로는 청구할 수 없습니다. 가계약금만 보낸 상태는 다툼이 됩니다. 집, 금액, 잔금일 같은 중요한 내용을 문자로 다 정했다면 계약이 됐다고 볼 수 있습니다</li></ul>",
        "<p>전세 3억원에 계약금 3,000만원을 보낸 세입자가 마음을 바꿨다고 해 보겠습니다. 계약금 3,000만원을 돌려받지 못하고, 중개보수 상한 90만원에 부가세 9만원까지 청구받으면 모두 3,099만원입니다. 대출이 나와야 살 수 있는 집이라면 '대출이 거절되면 계약을 없던 것으로 하고 계약금을 돌려준다'는 특약을 넣을 때, 그 경우 중개보수를 어떻게 할지도 중개사와 함께 적어 둡니다.</p>",
        "<h2>상한보다 더 달라고 하면</h2>",
        "<p>요율표의 금액은 정가가 아니라 넘길 수 없는 선입니다. 상한보다 많이 내기로 약속했더라도 <strong>넘는 부분은 무효</strong>이고(대법원 2005다32159), 이미 냈다면 그만큼 돌려 달라고 할 수 있습니다. 수고비, 컨설팅비처럼 이름을 바꿔도 같습니다. 확인은 이렇게 합니다.</p>",
        "<ol><li><a href='fee.html'>중개보수 계산기</a>에 거래 종류와 금액을 넣어 상한을 봅니다. 6억원 아파트 매매는 240만원입니다</li>"
        "<li>부가세를 더합니다. 일반과세자인 중개사무소는 10%를 따로 받을 수 있어 264만원까지입니다. 간이과세자는 10%를 그대로 더해 받는 대상이 아니니, 사업자등록번호를 홈택스 사업자상태 조회에 넣어 과세 유형을 봅니다</li>"
        "<li>300만원을 요구받았다면 264만원을 넘는 36만원이 무엇인지 묻습니다. 등기부 발급처럼 실제로 든 비용이라면 영수증과 함께 따로 적어 달라고 합니다</li></ol>",
        "<p>답이 없으면 중개사무소가 있는 시·군·구청의 부동산 담당 부서에 신고할 수 있습니다. 상한을 넘겨 받으면 중개사무소 등록이 취소될 수 있고, 1년 이하 징역이나 1,000만원 이하 벌금에 해당합니다. 신고할 때는 계약서, 문자, 이체 내역이 필요합니다. 금액별 상한은 <a href='guide-brokerage-table.html'>복비 표</a>에서 바로 찾을 수 있습니다.</p>",
        "<h2>협의한 금액은 어디에 적나</h2>",
        "<p>상한 안에서는 협의한 금액이 내가 낼 돈입니다. 말로만 정하면 잔금일에 다시 상한 이야기로 돌아갑니다. 적을 곳은 세 군데입니다.</p>",
        "<ol><li><strong>문자</strong>: 계약하기로 마음먹고 계약서를 쓸 날을 잡을 때 '중개보수는 얼마, 부가세 포함인지, 잔금일에 내는지' 세 가지를 묻고 답을 받아 둡니다. 서명한 뒤에는 협의할 여지가 거의 없습니다</li>"
        "<li><strong>중개대상물 확인·설명서</strong>: 중개사가 계약 때 주는 서류로, 중개보수 금액과 산출내역을 적는 칸이 있습니다. 협의한 금액이 아니라 상한이 적혀 있으면 서명하기 전에 고쳐 달라고 합니다</li>"
        "<li><strong>계약서</strong>: 뒷부분에 중개보수 조항이 있으면 내는 날을 확인합니다. '계약 체결과 동시에 지급'이라고 적혀 있으면 그날 내기로 약속한 것이 되니, 잔금일에 낼 생각이면 고쳐 적습니다</li></ol>",
        "<h2>낸 뒤에 챙길 것</h2>",
        "<ul><li><strong>현금영수증</strong>: 부동산중개업은 10만원 이상이면 손님이 말하지 않아도 현금영수증을 끊어야 하는 업종입니다. '현금영수증을 하면 부가세를 더 내야 한다'는 말을 들었다면 처음 정한 금액에 부가세가 들어 있었는지부터 확인합니다</li>"
        "<li><strong>집을 산 사람과 판 사람</strong>: 살 때와 팔 때 낸 중개보수는 나중에 양도소득세를 계산할 때 필요경비로 뺍니다. 몇 년 뒤에 필요한 서류라 영수증을 계약서와 함께 보관합니다</li>"
        "<li><strong>확인·설명서와 공제증서</strong>: 중개사의 잘못으로 손해를 봤을 때 배상을 청구하는 근거입니다. 보수를 낸 증빙과 함께 둡니다</li></ul>",
        "<p>이 글은 2026년 12월 공인중개사법과 시행령 기준 참고용이며 법률 자문이 아닙니다. 상한 요율은 시·도 조례로 정하니 계약하는 지역의 기준은 중개사무소에 걸린 요율표로 확인하세요. 다툼이 커지면 대한법률구조공단(132)에 상담할 수 있습니다.</p>",
    ]
    return page(g[2], g[3], g[0], article(g[0], g[1], "만기 전에 나가는 세입자가 새 세입자 복비까지 내야 하는지, 계약이 깨져도 내는지, 상한보다 많이 달라고 하면 어떻게 하는지를 차례로 봅니다.", blocks,
                ("거래 조건을 넣고 내가 낼 상한을 확인하세요.", "fee.html", "중개보수 계산기 열기"), ["fee.html", "renewal.html", "rent.html", "acquisition-tax.html"]),
                extra_head=article_ld(g[2], g[3], g[0]) + breadcrumb_ld(g[1], g[0]), og_type="article")

def guide_conversion():
    # 전환율 숫자는 지금 기준금리(BASE_RATE)로 계산한다. 금리가 바뀌면 다시 빌드하면 된다. 90만원·5.4%·6%는 예시로 고정
    g = GUIDES[2]
    cap, now = LEGAL_CONV, conv_monthly(BASE_RATE)
    monthly = lambda amount, rate: int(Fraction(amount * round(rate * 100), 120000) + Fraction(1, 2))          # 계산기와 같은 반올림
    jeonse = lambda rate: int(100000000 + Fraction(900000 * 12 * 10000, round(rate * 100)) + Fraction(1, 2))   # 보증금 1억·월세 90만원 → 전세
    keep = "".join(f'<tr><th scope="row">{won_text(d) if d else "0원"}</th><td>{monthly(300000000 - d, cap):,}원</td><td>{monthly(300000000 - d, 6):,}원</td></tr>' for d in (250000000, 200000000, 100000000, 0))
    rates = "".join(f'<tr><th scope="row">{r:.2f}%{" (지금)" if r == BASE_RATE else ""}</th><td>{min(10.0, r + 2):g}%</td><td>{conv_monthly(r):,}원</td></tr>' for r in (BASE_RATE - 0.25, BASE_RATE, BASE_RATE + 0.25))
    if now < 900000:
        ask = f"갱신하면서 보증금만 월세로 바꾸는데 90만원(5.4%)을 요구하면 지금 상한 {man_won(now)}을 {man_won(900000 - now)} 넘고, 넘는 {man_won(900000 - now)}은 효력이 없습니다. 기준금리가 3.50%라면 상한이 91만 6,667원이라 같은 90만원이 상한 안에 들어갑니다."
    else:
        ask = f"갱신하면서 보증금만 월세로 바꾸는데 90만원(5.4%)을 요구하면 지금 상한 {man_won(now)} 안이라 그대로 유효합니다. 기준금리가 3.00%라면 상한이 83만 3,333원이라 넘는 6만 6,667원은 효력이 없습니다."
    blocks = [
        "<p>전월세 전환율은 보증금을 월세로 바꿀 때 그 보증금에 1년 단위로 매기는 비율입니다. 집주인이 '전세 3억원을 보증금 1억원에 월세 90만원으로 바꾸자'고 하면, 보증금 2억원을 월세로 바꾸면서 <strong>5.4%</strong>를 매긴 것입니다. 이 숫자가 있어야 법정 상한이나 동네 시세와 견줄 수 있습니다.</p>",
        "<h2>계산 방법</h2>",
        f"<p>줄어드는 보증금에 전환율을 곱하고 12로 나누면 월세입니다. 전세 3억원을 보증금 1억원으로 낮추면 줄어드는 보증금은 2억원이고, 전환율 {cap:g}%면 1년에 {man_won(200000000 * Fraction(round(cap * 100), 10000))}, 한 달에 {man_won(now)}입니다. 반대로 제안받은 월세에서 전환율을 구하려면 월세에 12를 곱해 줄어드는 보증금으로 나눕니다. 90만원 × 12 ÷ 2억원 = 5.4%입니다.</p>",
        f"<p>보증금을 얼마나 남기느냐에 따라 월세가 이렇게 달라집니다. 전세 3억원 기준이고, <a href='conversion.html'>전월세 전환율 계산기</a>에 넣은 결과입니다. {cap:g}%는 지금 법정 상한, 6%는 비교를 위해 가정한 값입니다.</p>",
        f'<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">남기는 보증금</th><th scope="col">전환율 {cap:g}%</th><th scope="col">전환율 6%</th></tr></thead><tbody>{keep}</tbody></table></div>',
        "<p>전환율이 1%포인트 다르면 2억원을 바꿀 때 월세가 16만 6,667원 달라집니다. 작아 보이는 비율 차이가 2년이면 400만원입니다.</p>",
        "<h2>법정 전환율</h2>",
        f"<p>주택임대차보호법은 전환율에 상한을 둡니다. 연 10%와 한국은행 기준금리에 2%포인트를 더한 값 중 낮은 쪽입니다. 지금 기준금리는 {BASE_RATE:.2f}%({BASE_RATE_LABEL})라 상한은 {cap:g}%입니다.</p>",
        f'<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">기준금리</th><th scope="col">상한</th><th scope="col">2억 전환 시 월세</th></tr></thead><tbody>{rates}</tbody></table></div>',
        "<p>기준금리가 0.25%포인트 바뀌면 상한도 같이 움직이고, 2억원을 전환할 때 월세 상한은 4만 1,667원쯤 달라집니다. 기준금리는 금융통화위원회가 1년에 8번 정하며, 지난 변동은 <a href='base-rate-history.html'>기준금리 변동 이력</a>에서 볼 수 있습니다. 보증금 1,000만원 단위로 전환율별 월세를 보려면 <a href='guide-conversion-table.html'>전환율별 월세 표</a>가 빠릅니다.</p>",
        "<h2>90만원을 부르면 갱신과 새 계약에서 답이 다르다</h2>",
        f"<p>상한은 계약 기간 중이거나 계약을 갱신하면서 보증금을 월세로 바꿀 때 적용됩니다. {ask}</p>",
        f"<p>집주인이 바꾸기만 하는 것이 아니라 갱신 때 올릴 수 있는 5%까지 함께 요구하면 따질 금액이 달라집니다. 이때는 보증금 1억원에 월 {man_won(renewal_case(300000000, 0)[2](100000000))}까지가 상한이고, 셈하는 법은 <a href='guide-renewal-rent-increase.html'>갱신 때 반전세·월세로 올리자고 하면</a>에 있습니다.</p>",
        "<p>처음 맺는 계약에는 이 상한이 없습니다. 새 세입자가 '보증금 1억원에 월세 90만원'으로 계약하면 5.4%든 6%든 그대로 유효합니다. 그래서 같은 집이라도 살던 사람이 갱신하는 조건과 새로 들어오는 사람의 조건이 다를 수 있습니다.</p>",
        "<h2>시장 전환율</h2>",
        "<p>실제 거래에서 쓰이는 전환율은 지역과 집 종류, 시기에 따라 다릅니다. 한국부동산원이 매달 지역별·주택 유형별 전월세전환율을 발표하니, 새 계약 조건은 이 숫자와 비교합니다. 전국 평균이 아니라 계약하는 시·군·구와 아파트·빌라 구분을 맞춰 봐야 합니다.</p>",
        f"<p>계산기의 시장 전환율 칸에 그 숫자를 넣으면 법정 상한과 나란히 나옵니다. 위 예시에 6%를 넣으면 월 100만원으로, 법정 상한보다 {man_won(abs(1000000 - now))} {'높습니다' if now < 1000000 else '낮거나 같습니다'}. 6%는 예시일 뿐 어느 지역의 값이 아닙니다.</p>",
        "<h2>월세를 전세로 바꿀 때</h2>",
        "<p>반대 방향은 월세에 12를 곱해 연 월세를 구하고 전환율로 나눈 뒤 지금 보증금을 더합니다. 보증금 1억원, 월세 90만원이면 연 월세 1,080만원입니다.</p>",
        f"<ul><li>전환율 {cap:g}%: 1,080만 ÷ {cap:g}%에 보증금을 더해 <strong>전세 {won_text(jeonse(cap))}</strong></li><li>전환율 6%: 1,080만 ÷ 6% = 1억 8,000만원, 보증금을 더해 <strong>전세 2억 8,000만원</strong></li></ul>",
        f"<p>이 방향에서는 전환율이 낮을수록 전세금이 커집니다. 같은 월세를 두고도 두 비율에 따라 {won_text(abs(jeonse(cap) - 280000000))}이 달라집니다. 월세를 보증금으로 바꾸는 쪽에는 법정 상한이 없으니, 집주인이 부른 전세금이 몇 %로 계산한 것인지 거꾸로 구해 보면 됩니다.</p>",
        "<h2>전환율과 내 기회비용은 다르다</h2>",
        f"<p>전환율은 계약 조건을 바꾸는 비율이고, 내가 전세와 월세 중 무엇을 택할지는 <strong>내 돈의 기회비용</strong>과 따로 비교해야 합니다. 보증금을 예금하면 3%를 받는 사람에게 {cap:g}% 전환율의 월세는 예금 이자보다 큰돈입니다. 반대로 보증금을 연 {cap + 1:g}% 대출로 마련해야 하는 사람에게는 같은 월세가 대출 이자보다 작습니다.</p>",
        "<p>그래서 전환율 계산기로 조건이 법정 상한 안인지 확인하고, <a href='rent.html'>월세 실부담 계산기</a>로 내 금리에서의 월 부담을 따로 보는 순서가 맞습니다. 보증금을 올리고 월세를 낮추는 반대 방향의 계산은 <a href='guide-deposit-vs-rent.html'>보증금 올리고 월세 내리기</a>에 있습니다.</p>",
    ]
    return page(g[2], g[3], g[0], article(g[0], g[1], "집주인이 부른 월세가 보증금에 견줘 몇 %인지 구하고, 그 비율에 법정 상한이 걸리는 계약과 걸리지 않는 계약을 가립니다.", blocks,
                ("법정 전환율과 시장 전환율을 나란히 비교해 보세요.", "conversion.html", "전월세 전환율 계산기 열기"), ["conversion.html", "rent.html", "renewal.html", "rent-tax-credit.html"]),
                extra_head=article_ld(g[2], g[3], g[0]) + breadcrumb_ld(g[1], g[0]), og_type="article")

def guide_jeonse_vs_monthly():
    g = GUIDES[3]
    blocks = [
        "<p>전세 2억원과 보증금 2,000만원·월세 60만원은 내 돈의 금리가 <strong>연 4%</strong>일 때 한 달 부담이 같습니다. 금리가 그보다 낮으면 전세가, 높으면 월세가 덜 듭니다. 같은 집을 두고도 사람마다 답이 다른 까닭입니다. 이 4%를 내 매물에서 구하는 법을 차례로 봅니다.</p>",
        "<h2>보증금도 비용이다</h2>",
        "<p>보증금은 돌려받는 돈이라 비용이 아니라고 생각하기 쉽습니다. 하지만 그 돈이 묶여 있는 동안 얻을 수 있었던 이자를 포기한 것입니다. 이것을 기회비용이라고 합니다. 보증금 2억을 예금하면 연 3%로 600만원, 월 50만원을 받을 수 있는데 이걸 포기한 셈입니다.</p>",
        "<p>보증금을 대출로 마련했다면 더 분명합니다. 실제로 이자를 내니까요. 이때는 대출금리가 기회비용입니다.</p>",
        "<h2>계산 순서</h2>",
        "<ol><li>전세 조건: 보증금 × 연금리 ÷ 12 = 월 기회비용. 여기에 관리비를 더합니다.</li><li>월세 조건: 월세 + 관리비 + (보증금 × 연금리 ÷ 12).</li><li>두 값을 나란히 놓습니다.</li></ol>",
        "<p>전세 2억(3%)은 월 50만원 + 관리비, 보증금 2천만 월세 60만원은 월 60만 + 5만 + 관리비입니다. 관리비가 같다면 전세가 월 15만원 적습니다. 대출로 보증금을 마련해 금리가 5%라면 전세는 월 83만원이 되어 순서가 바뀝니다.</p>",
        "<h2>금리별로 놓고 보면</h2>",
        "<p>위 두 조건에 관리비를 양쪽 다 10만원으로 넣고, <a href='rent.html'>월세 실부담 계산기</a>의 전세 비교에 금리만 바꿔 넣었습니다. 아래는 관리비까지 포함한 월 부담입니다.</p>",
        '<div class="table-wrap"><table class="tbl"><thead><tr><th scope="col">금리</th><th scope="col">전세 2억</th><th scope="col">2천 / 60만</th></tr></thead><tbody>'
        '<tr><th scope="row">연 2%</th><td>43만 3,333원</td><td>73만 3,333원</td></tr>'
        '<tr><th scope="row">연 3%</th><td>60만원</td><td>75만원</td></tr>'
        '<tr><th scope="row">연 4%</th><td>76만 6,667원</td><td>76만 6,667원</td></tr>'
        '<tr><th scope="row">연 5%</th><td>93만 3,333원</td><td>78만 3,333원</td></tr></tbody></table></div>',
        "<p>금리 2%에서는 전세가 월 30만원, 3%에서는 15만원 적습니다. 4%에서 두 값이 같아지고, 5%에서는 월세 쪽이 15만원 적습니다. 계약 기간 2년으로 늘리면 차이도 24배라 3%에서는 전세가 360만원, 5%에서는 월세가 360만원 덜 듭니다.</p>",
        "<p>갈림길이 4%인 이유는 간단합니다. 월세 쪽은 매달 60만원, 1년에 720만원을 더 내는 대신 보증금을 1억 8,000만원 덜 맡깁니다. 720만원 ÷ 1억 8,000만원 = 4%입니다. 내 돈의 금리가 이보다 낮으면 전세 쪽 월 부담이, 높으면 월세 쪽 월 부담이 적습니다.</p>",
        "<h2>같아지는 전세금</h2>",
        "<p>계산기는 반대 방향의 숫자도 보여줍니다. 이 월세 조건과 월 부담이 같아지는 전세금입니다. 금리 3%면 2억 6,000만원, 5%면 1억 6,400만원입니다.</p>",
        "<p>금리 3%를 쓰는 사람에게 '보증금 2천만원에 월세 60만원'은 전세 2억 6,000만원과 같은 무게라는 뜻입니다. 같은 동네 전세 시세가 그보다 낮으면 전세 쪽 월 부담이 적고, 높으면 월세 쪽이 적습니다. 매물 두 개를 놓고 고민할 때 이 숫자 하나로 비교가 쉬워집니다.</p>",
        "<h2>금리를 하나로 정하기 어려울 때</h2>",
        "<p>보증금을 일부는 내 돈, 일부는 대출로 마련하면 두 금리를 섞어야 합니다. 전세 2억 중 1억은 예금(연 3%)에서 꺼내고 1억은 전세대출(연 4.5%)로 마련하면 평균 금리는 3.75%입니다.</p>",
        "<p>계산기의 전세 쪽 금리에 3.75%를, 월세 쪽 금리에 3%를 넣으면(보증금 2천만원은 예금에서 꺼낸다고 보고) 전세 72만 5,000원, 월세 75만원입니다. 전부 예금으로 마련할 때보다 차이가 15만원에서 2만 5,000원으로 줄었습니다.</p>",
        "<p>보증금 대부분을 전세대출로 마련한다면 대출 이자와 연말정산 소득공제, 1주택자 대출 한도까지 넣어 따로 계산한 <a href='guide-jeonse-loan-vs-rent.html'>전세대출 이자 vs 월세, 한 달에 실제로 나가는 돈</a>을 함께 보세요.</p>",
        "<h2>월세 세액공제를 넣으면</h2>",
        "<p>월세는 요건을 갖추면 연말정산에서 세액공제를 받습니다. <a href='rent-tax-credit.html'>월세 세액공제 계산기</a>에 총급여 5,000만원, 월세 60만원, 12개월을 넣으면 공제율 17%로 세액공제가 122만 4,000원이고, 함께 줄어드는 지방소득세까지 더하면 134만 6,400원입니다. 한 달로 나누면 11만 2,200원입니다. 총급여 7,000만원이면 공제율이 15%라 세액공제 108만원, 지방소득세까지 118만 8,000원입니다.</p>",
        "<p>이 돈을 뺀 월세 48만 7,800원으로 다시 넣으면 금리 3%에서 전세 60만원, 월세 63만 7,800원입니다. 차이가 15만원에서 3만 7,800원으로 줄고, 두 값이 같아지는 금리는 4%에서 약 3.3%로 내려옵니다. 다만 돌려받는 돈은 그해 결정세액을 넘지 못합니다. 다른 공제가 많아 낼 세금이 적은 사람은 이보다 덜 받습니다. 공제 요건은 <a href='guide-rent-tax-credit-who.html'>월세 세액공제 조건</a>에 있습니다.</p>",
        "<h2>흔한 착각</h2>",
        "<ul><li><strong>전세는 공짜다.</strong> 기회비용을 빼먹은 계산입니다.</li><li><strong>보증금을 올리면 무조건 이득이다.</strong> 전환율이 내 기회비용보다 높을 때만 그렇습니다.</li><li><strong>월세는 버리는 돈이다.</strong> 전세 이자도 똑같이 사라지는 돈입니다. 다만 월세는 눈에 보이고 이자는 안 보일 뿐입니다.</li></ul>",
        "<h2>숫자 밖의 것들</h2>",
        "<p>계산이 비슷하게 나오면 다음이 결정적입니다.</p>",
        "<ul><li><strong>보증금 회수 위험.</strong> 전세는 보증금이 크니 돌려받지 못할 때 손실이 큽니다. 등기부등본, 선순위 채권, 보증보험 가입 가능 여부를 확인하세요.</li><li><strong>목돈이 묶이는 부담.</strong> 그 돈으로 할 수 있는 다른 일이 있는지.</li><li><strong>이사 계획.</strong> 2년 안에 옮길 생각이면 큰 보증금을 맡기는 것이 번거롭습니다.</li><li><strong>세액공제.</strong> 월세는 요건이 맞으면 연말정산 세액공제를 받을 수 있어 실부담이 줄어듭니다.</li></ul>",
        "<p>계산기는 어느 쪽이 유리한지 판정하지 않습니다. 같은 기준의 숫자를 보여줄 뿐이고, 위 항목까지 넣어 판단하는 것은 본인의 몫입니다.</p>",
    ]
    return page(g[2], g[3], g[0], article(g[0], g[1], "보증금이 크고 월세가 없는 집과, 보증금이 작고 매달 돈이 나가는 집을 한 줄에 놓고 보는 법입니다. 내 돈으로 낼 때와 대출로 낼 때, 둘을 섞을 때를 나눠 계산했습니다.", blocks,
                ("두 조건을 넣고 월 부담을 나란히 비교해 보세요.", "rent.html", "월세 실부담 계산기 열기"), ["rent.html", "conversion.html", "rent-tax-credit.html", "loan.html"]),
                extra_head=article_ld(g[2], g[3], g[0]) + breadcrumb_ld(g[1], g[0]), og_type="article")

# 주제마다 처음 온 사람이 먼저 읽을 글과 그 까닭 한 줄(2026-12). 묶음을 더하면 여기에도 넣어야 빌드가 된다
FIRST_READ = {
    "rent": ("jeonse-registry", "보증금을 돌려받을 수 있는 집인지부터 가려야 금액을 견주는 뜻이 있습니다."),
    "rate": ("loan-rate-trend", "은행 평균금리가 1년 사이 얼마나 올랐고 같은 대출의 월 상환액이 얼마가 됐는지부터 봅니다."),
    "loan": ("dsr-ltv", "얼마까지 빌리는지를 정하는 두 기준이라 나머지 대출 글이 이 숫자를 씁니다."),
    "buy": ("cash-to-buy-home", "취득세·중개보수·등기비용이 언제 얼마씩 나가는지 한 번에 나옵니다."),
    "hold": ("property-tax", "재산세와 종부세가 누구에게, 언제, 어떤 순서로 매겨지는지 먼저 잡아 둡니다."),
    "sub": ("subscription-schedule", "공고부터 계약까지 날짜 순서를 알면 1순위와 가점 글이 어디에 쓰이는지 보입니다."),
    "pay": ("salary-net", "월급에서 빠지는 항목을 알아야 연말정산에서 돌려받는 돈도 읽힙니다."),
    "work": ("severance", "퇴직금이 생기는 조건과 평균임금을 여기서 풀고, 금액별 표와 세금은 다음 글로 이어집니다."),
    "price": ("apt-price-lookup", "우리 단지의 최근 값을 먼저 찾은 뒤 지역과 물가로 넓혀 봅니다."),
}

def guides_index():
    r = REFS[2]; by = {g[0]: g for g in GUIDES}
    def first_read(k):
        f = f"guide-{FIRST_READ[k][0]}.html"
        return f'<p class="hint">먼저 읽을 글 <a href="{f}">{by[f][1]}</a> — {FIRST_READ[k][1]}</p>'
    card = lambda g: f'<a class="tool-card" href="{g[0]}"><p class="t">{g[1]}</p><p class="d">{g[3]}</p></a>'
    topics = guide_topics()
    newest = "".join(card(g) for g in GUIDES[::-1][:GUIDE_NEW_COUNT])
    jump = "".join(f'<a class="chip" href="#t-{k}">{label} <span class="n">{len(gs)}</span></a>' for (k, label, gs) in topics)
    # 주제마다 4편만 보이고 나머지는 「n편 더 보기」로 접는다(2026-11: 폰에서 15,151px, 화면 18장 분량이었다).
    # 접힌 글도 링크는 HTML에 그대로 있다(검색 로봇이 따라간다). guides.html#t-주제로 들어오면 common.js가 펼친다
    SHOW = 4
    more = lambda k, gs: (f'''
      <details class="more-cards" id="t-{k}-more">
        <summary>{len(gs) - SHOW}편 더 보기</summary>
        <div class="tool-grid">{"".join(card(g) for g in gs[SHOW:])}</div>
      </details>''' if len(gs) > SHOW else "")
    secs = "".join(f'''
    <section class="card guide-topic" id="t-{k}" aria-labelledby="t-{k}-h">
      <div class="sec-head"><h2 id="t-{k}-h">{label}</h2><span class="n">{len(gs)}편</span></div>
      {first_read(k)}
      <div class="tool-grid">{"".join(card(g) for g in gs[:SHOW])}</div>{more(k, gs)}
    </section>''' for (k, label, gs) in topics)
    main = f'''    <section class="hero">
      <p class="eyebrow">Guides</p>
      <h1>안내 글</h1>
      <p class="hero-sub">부동산 숫자를 읽는 법</p>
      <p class="hero-body">지금 필요한 주제로 바로 내려가면 맨 위에 먼저 읽을 글이 있습니다. 세금과 요율은 글마다 기준이 되는 해를 적어 두었고, 내 금액은 글 안의 계산기 링크에서 바꿔 넣으면 됩니다.</p>
    </section>
    <nav class="guide-jump" aria-label="주제별 바로가기">{jump}</nav>
    <section class="card guide-topic" aria-labelledby="t-new-h">
      <div class="sec-head"><h2 id="t-new-h">새로 올린 글</h2><span class="n">전체 {len(GUIDES)}편</span></div>
      <div class="tool-grid">{newest}</div>
    </section>{INLINE_AD}{secs}
    <section class="card">
      <h2>계산기로 바로 가기</h2>
      <div class="tool-grid">{"".join(f'<a class="tool-card" href="{f}"><p class="t">{n}</p><p class="d">{d}</p></a>' for (f, n, _t, _d, _c, d) in TOOLS[:6])}</div>
    </section>'''
    return page(r[2], r[3], r[0], main, extra_head=breadcrumb_ld("안내 글", "guides.html"))

def _hub(path, eyebrow, h1, sub, body, sections):
    h = [x for x in HUBS if x[0] == path][0]
    secs = ""
    for (title, note, cards) in sections:
        note_html = f'<p class="hub-sub">{note}</p>' if note else ""
        # 바깥 사이트 카드는 새 창으로 연다(이름 끝에 ↗)
        ext = lambda f: ' target="_blank" rel="noopener"' if f.startswith("http") else ""
        cards_html = "".join(f'<a class="tool-card" href="{f}"{ext(f)}><p class="t">{n}{" ↗" if ext(f) else ""}</p><p class="d">{d}</p></a>' for (f, n, d) in cards)
        secs += f'''
    <section class="card">
      <h2>{title}</h2>{note_html}
      <div class="tool-grid">{cards_html}</div>
    </section>'''
    main = f'''    <section class="hero">
      <p class="eyebrow">{eyebrow}</p>
      <h1>{h1}</h1>
      <p class="hero-sub">{sub}</p>
      <p class="hero-body">{body}</p>
    </section>{secs}'''
    return page(h[2], h[3], path, main, extra_head=breadcrumb_ld(h[1], path))

def tables_index():
    return _hub("tables.html", "Tables", "표·자료", "계산기 속 세율표와 요율표를 표 하나로",
                "세율과 요율은 바뀝니다. 각 표에는 기준일이 붙어 있고, 계산기의 상수와 같은 값입니다.",
                [("세율표·요율표", None, [(f, n, d) for (f, n, _t, _d, d) in TABLES])])

def forms_index():
    return _hub("forms.html", "Forms · Glossary", "서식·용어", "계약할 때 바로 쓰는 서식과 용어 설명",
                "입력하면 완성되는 영수증, 복사해서 쓰는 통지문과 특약 문구, 한 페이지에 하나씩 설명한 용어 사전입니다. 입력값은 저장하지 않습니다.",
                [("서식", None, [(f, n, d) for (f, n, _t, _d, d) in FORMS]),
                 ("용어 사전", "대항력, 확정일자, 근저당, DSR… 계약·등기·세금·대출 용어를 쉬운 말로.", [("glossary.html", "부동산 용어 사전", "39개 용어, 항목마다 관련 계산기 연결")])])

# 「참고 자료」의 공공 사이트 링크 모음 (2026-11-25). 모두 공공기관이고, 이 사이트와 제휴 관계가 없다.
# 주소가 바뀌면 여기만 고친다. 2026-11-25에 열어 본 곳: 공시가격 알리미·R-ONE·정부24·청약홈·HUG·금융상품 한눈에·한국은행.
# 실거래가·토지이음·인터넷등기소·부동산거래관리시스템·홈택스·위택스는 작업 환경(해외 접속)에서 응답이 없어 열어 보지 못했다
PUBLIC_LINKS = [
    ("https://rt.molit.go.kr/", "국토교통부 실거래가 공개시스템", "아파트·연립·단독·토지의 실제 거래 가격과 전월세 가격", "실거래가 조회"),
    ("https://www.realtyprice.kr/", "부동산 공시가격 알리미", "공동주택·단독주택 공시가격, 개별공시지가", "공시가격·공시지가"),
    ("https://www.eum.go.kr/", "토지이음", "토지이용계획, 용도지역, 개발 규제 확인", "토지이용계획 (토지이음)"),
    ("https://www.reb.or.kr/r-one/", "한국부동산원 부동산통계 (R-ONE)", "매매·전세 가격지수, 지가지수, 거래량 통계", "부동산원 통계"),
    ("https://www.iros.go.kr/", "대법원 인터넷등기소", "등기부등본(등기사항증명서) 열람·발급, 확정일자", "등기부등본 (인터넷등기소)"),
    ("https://www.gov.kr/", "정부24", "건축물대장, 토지대장, 전입신고, 주민등록등본", "정부24 (건축물대장)"),
    ("https://www.applyhome.co.kr/", "청약홈", "분양 일정, 청약 신청, 당첨 조회, 청약 자격 확인", "청약홈"),
    ("https://www.khug.or.kr/", "주택도시보증공사 (HUG)", "전세보증금 반환보증, 안심전세 정보", "전세보증 (HUG)"),
    ("https://rtms.molit.go.kr/", "부동산거래관리시스템", "부동산 거래 신고, 주택 임대차(전월세) 신고", "거래·전월세 신고"),
    ("https://www.hometax.go.kr/", "국세청 홈택스", "양도소득세·증여세·종합소득세 신고, 연말정산 간소화", "홈택스"),
    ("https://www.wetax.go.kr/", "위택스", "취득세·재산세 등 지방세 신고와 납부", "위택스 (취득세·재산세)"),
    ("https://finlife.fss.or.kr/", "금융감독원 금융상품 한눈에", "은행별 예금·적금·주택담보대출·전세대출 금리 비교", "은행 금리 비교 (금감원)"),
    ("https://www.bok.or.kr/", "한국은행", "기준금리와 금융통화위원회 일정", "한국은행 기준금리"),
]

def refs_index():
    return _hub("refs.html", "References", "참고 자료", "계약과 세금 전에 확인할 것",
                "세율이나 법령을 해석하지 않습니다. 무엇을 어디서 확인해야 하는지, 숫자를 어떻게 읽어야 하는지 안내합니다.",
                [("확인 목록·확인처", None, [(f, n, d) for (f, n, _t, _d, _c, d) in REFS if f != "guides.html"]),
                 ("자주 쓰는 공공 사이트", "실거래가, 공시가격, 등기부, 청약, 세금 신고처럼 직접 확인해야 하는 곳입니다. 모두 공공기관 사이트이고 새 창으로 열립니다.", [(f, n, d) for (f, n, d, _s) in PUBLIC_LINKS]),
                 ("안내 글", f"부동산 숫자를 읽는 법 {len(GUIDES)}편.", [(f, n, "") for (f, n, _t, _d) in GUIDES] + [("guides.html", "안내 글 목록 전체 보기", "")])])

# 홈 제철 묶음: (시작 월-일, 끝 월-일, 제목, 쪽들). 끝이 시작보다 앞이면 해를 넘기는 기간. 기간이 겹치면 둘 다 보인다
# 홈 「지금 읽을 글」 세 편: (글, 보일 핵심 숫자의 순번). 철이 바뀌면 여기만 바꾼다
HOME_READS = [("loan-rate-trend", 2), ("year-end-schedule", 0), ("cash-to-buy-home", 0)]
SEASONS = [
    ("11-20", "12-15", "종합부동산세 · 12월 15일까지", "comprehensive-property-tax guide-jongbuse-threshold guide-jongbuse-payment property-tax"),
    ("12-10", "02-28", "연말정산 · 월세 세액공제", "year-end-tax rent-tax-credit pension-tax-credit guide-year-end-schedule guide-rent-tax-credit-who guide-year-end-2026-changes guide-year-end-missing-items guide-year-end-result guide-year-end-december guide-card-deduction guide-year-end-dual-income"),
    ("02-15", "04-30", "봄 이사철", "moving jeonse-fraud-check jeonse-insurance fee guide-jeonse-fraud-signs guide-moving-14days"),
    ("05-01", "05-31", "종합소득세 · 5월 신고", "income-tax rental-income-tax guide-freelancer-refund guide-rental-income-two-homes"),
    ("06-01", "07-31", "재산세 · 7월 납부", "property-tax tax-calendar guide-property-tax guide-property-tax-table"),
    ("09-01", "09-30", "재산세 · 9월 납부", "property-tax tax-calendar guide-property-tax-table"),
]

def home():
    """타일형 홈. 등록부에서 직접 만들기 때문에 계산기를 추가하면 홈에도 자동으로 붙는다."""
    def tile(f, name, desc, extra_cls="", show_desc=True):
        k = TILE_KEYS.get(f, "") + ("" if show_desc or not desc else " " + desc)   # 설명을 숨긴 타일도 검색은 설명 낱말로 찾는다
        d = f'<span class="d">{desc}</span>' if desc and show_desc else ""
        pub = PAGE_DATES.get(f, {}).get("published", "")
        return (f'<a class="tile{extra_cls}" href="{f}" data-k="{name} {k}" data-pub="{pub}">'
                f'{tile_icon(f)}<span class="t">{name}</span>{d}</a>')

    POPULAR = ["rent.html", "loan.html", "acquisition-tax.html", "capital-gains-tax.html", "salary.html", "subscription.html"]
    pop = "".join(tile(f, n, d) for (f, n, _t, _d, _c, d) in sorted(
        [t for t in TOOLS if t[0] in POPULAR], key=lambda t: POPULAR.index(t[0])))

    def section(title, inner, count, cls="", sid=""):
        n_ = f'<span class="n">{count}개</span>' if count else ""
        i_ = f' id="{sid}"' if sid else ""
        return f'''
    <section class="sec"{i_} data-sec>
      <div class="sec-head"><h2>{title}</h2>{n_}</div>
      <div class="tiles{cls}" data-group>{inner}</div>
    </section>'''

    cat_secs = []
    for cat in CATS[:4]:
        items = [t for t in tools_by_cat(cat) if t[0] != "guides.html"]
        # 분류별 목록은 아이콘과 이름만 있는 촘촘한 타일(2026-11: 큰 카드 38장이 폰에서 화면 8장 분량이었다). 설명은 「많이 찾는 계산기」와 각 쪽에
        cat_secs.append(section(cat, "".join(tile(f, n, d, show_desc=False) for (f, n, _t, _d, _c, d) in items), len(items), cls=" mini", sid="c-" + CAT_IDS[cat]))
    # 광고는 첫 두 묶음 뒤에
    cats_html = "".join(cat_secs[:2]) + INLINE_AD + "".join(cat_secs[2:])

    mini = ("".join(tile(f, n, "") for (f, n, _t, _d, _d2) in TABLES)
            + "".join(tile(f, n, "") for (f, n, _t, _d, _d2) in FORMS)
            + tile(GLOSSARY_INDEX[0], GLOSSARY_INDEX[1], ""))
    mini_sec = section("표 · 서식 · 용어", mini, len(TABLES) + len(FORMS) + 1, cls=" mini")

    # 안내 글 제목은 기사 제목이라 타일에는 짧은 이름으로 건다
    GUIDE_SHORT = {"guide-repayment.html": "상환 방식 차이", "guide-brokerage.html": "복비, 누가 언제 내나",
                   "guide-conversion.html": "전월세 전환율이란", "guide-jeonse-vs-monthly.html": "전세 vs 월세 읽는 법",
                   "guide-acquisition-tax.html": "취득세, 왜 달라지나", "guide-cgt-exemption.html": "양도세 비과세 2년",
                   "guide-subscription-points.html": "청약 가점이 안 오르는 이유", "guide-dsr-ltv.html": "DSR과 LTV 차이",
                   "guide-salary-net.html": "연봉 실수령액 구조", "guide-severance.html": "퇴직금 요건과 계산",
                   "guide-jeonse-registry.html": "전세 전 등기부 보는 법",
                   "guide-renewal-refusal.html": "갱신 거절되는 경우", "guide-jeonse-insurance-fail.html": "보증보험 안 되는 집",
                   "guide-area-84.html": "84㎡가 34평이 아닌 이유", "guide-rent-tax-credit-who.html": "월세 세액공제 조건",
                   "guide-fixed-vs-variable.html": "고정 vs 변동 고르기",
                   "guide-loan-rate-structure.html": "대출금리 정해지는 구조",
                   "guide-officetel.html": "오피스텔은 주택인가",
                   "guide-property-tax.html": "재산세·종부세와 6월 1일",
                   "guide-prepayment.html": "중도상환수수료와 3년",
                   "guide-moving-14days.html": "이사 후 14일",
                   "guide-yield-vacancy.html": "상가 수익률과 공실",
                   "guide-buy-vs-rent.html": "매매 vs 전세 손익분기",
                   "guide-deposit-vs-rent.html": "보증금 올리고 월세 내리기",
                   "guide-subscription-notice-date.html": "청약 가점과 공고일",
                   "guide-cgt-heavy.html": "2주택 양도세 중과",
                   "guide-severance-tax.html": "퇴직금 세금과 근속연수",
                   "guide-buying-costs.html": "집 살 때 드는 돈",
                   "guide-mortgage-limit.html": "연봉별 대출 한도", "guide-cgt-high-price.html": "12억 넘는 집 양도세",
                   "guide-base-rate-change.html": "기준금리와 내 대출", "guide-deposit-return.html": "보증금 못 받을 때",
                   "guide-renewal-rent-increase.html": "갱신 5% 상한 계산", "guide-rent-credit-refund.html": "월세 공제 돌려받기",
                   "guide-acquisition-6-9.html": "6억~9억 취득세", "guide-salary-raise.html": "연봉 인상과 실수령",
                   "guide-refinance.html": "대출 갈아타기 손익분기", "guide-temporary-two-homes.html": "일시적 2주택 처분 기한",
                   "guide-jeonse-ratio.html": "전세가율과 집값 하락", "guide-cgt-filing.html": "양도세 신고 기한",
                   "guide-jongbuse-threshold.html": "종부세 얼마부터", "guide-year-end-december.html": "12월 연말정산 준비",
                   "guide-gift-vs-inheritance.html": "증여 vs 상속 세금", "guide-savings-real-rate.html": "적금 실제 이자",
                   "guide-jeonse-loan-vs-rent.html": "전세대출 vs 월세 비용", "guide-self-registration.html": "셀프등기 비용",
                   "guide-annual-leave-pay.html": "연말 연차수당", "guide-minimum-wage-2027.html": "2027 최저임금 월급",
                   "guide-rental-income-two-homes.html": "2주택 월세 세금", "guide-parental-leave-pay.html": "육아휴직 급여 합계",
                   "guide-unemployment-floor.html": "실업급여 하한 구조",
                   "guide-mixed-use-acquisition.html": "상가주택 취득세", "guide-renewal-family.html": "실거주 거절 가족 범위",
                   "guide-year-end-dependents.html": "부양가족 공제 범위", "guide-year-end-result.html": "연말정산 결과 읽는 법", "guide-freelancer-refund.html": "프리랜서 3.3% 환급",
                   "guide-year-end-medical.html": "의료비 공제 3% 문턱", "guide-year-end-job-change.html": "퇴사·이직 연말정산",
                   "guide-gift-tax-free.html": "증여세 없이 줄 수 있는 돈", "guide-jongbuse-payment.html": "종부세 납부·분납",
                   "guide-apartment-multiple.html": "시·도별 아파트값 배수", "guide-land-price-lookup.html": "공시지가 조회하는 법",
                   "guide-inheritance-threshold.html": "상속세 얼마부터 내나", "guide-deposit-100m.html": "1억 예금 이자",
                   "guide-seoul-apartment-gu.html": "서울 구별 아파트값", "guide-land-index-sido.html": "시·도별 땅값 상승률",
                   "guide-apartment-vs-land.html": "아파트값 vs 땅값", "guide-real-price-multiple.html": "물가 뺀 집값·땅값",
                   "guide-salary-table.html": "연봉별 실수령액 표", "guide-subscription-deduction.html": "청약통장 연말정산",
                   "guide-first-home-acquisition.html": "생애최초 취득세 감면", "guide-subscription-first-rank.html": "청약 1순위·예치금",
                   "guide-subscription-schedule.html": "청약 일정 순서", "guide-subscription-same-day.html": "청약 중복 신청", "guide-subscription-unranked.html": "무순위 청약 조건", "guide-commercial-rent.html": "상가 임대료 5% 상한",
                   "guide-rent-report.html": "전월세 신고제", "guide-pension-tax-credit.html": "연금저축·IRP 세액공제",
                   "guide-property-tax-table.html": "재산세 공시가격별 표", "guide-loan-30-vs-40.html": "주담대 30년 vs 40년",
                   "guide-annual-leave-days.html": "연차 개수 계산", "guide-weekly-holiday-pay.html": "주휴수당 계산법",
                   "guide-loan-100m-interest.html": "1억 대출 이자", "guide-card-deduction.html": "신용카드 소득공제",
                   "guide-family-loan.html": "부모님께 빌린 돈", "guide-jeonse-deemed-rent.html": "전세 간주임대료",
                   "guide-severance-table.html": "퇴직금 계산 표",
                   "guide-unemployment-days.html": "실업급여 수급 기간", "guide-hourly-wage-table.html": "시급별 월급 표",
                   "guide-year-end-education.html": "교육비 공제", "guide-income-tax-brackets.html": "소득세 세율 구간",
                   "guide-loan-interest-by-amount.html": "2억·3억·5억 대출 이자",
                   "guide-savings-monthly-table.html": "적금 이자 표", "guide-jeonse-loan-interest.html": "전세대출 이자 표", "guide-second-home-acquisition.html": "두 번째 집 취득세",
                   "guide-long-term-deduction.html": "장기보유특별공제 표", "guide-gyeonggi-apartment.html": "경기도 시별 아파트값", "guide-monthly-to-hourly.html": "월급을 시급으로",
                   "guide-deposit-interest-table.html": "예금 이자 표", "guide-credit-loan-mortgage-limit.html": "신용대출과 주담대 한도", "guide-yield-leverage.html": "대출 낀 상가 수익률",
                   "guide-one-home-rental-tax.html": "1주택 월세 세금", "guide-inheritance-spouse.html": "배우자 있을 때 상속세", "guide-subscription-points-examples.html": "청약 가점 예시", "guide-buy-vs-rent-by-price.html": "집값별 매수 vs 전세", "guide-year-end-dual-income.html": "맞벌이 연말정산",
                   "guide-brokerage-table.html": "복비 표", "guide-presale-right-cgt.html": "분양권 양도세", "guide-inherited-home-cgt.html": "상속받은 집 양도세",
                   "guide-gifted-home-cgt.html": "증여받은 집 양도세", "guide-registration-cost-table.html": "등기비용 표", "guide-down-payment.html": "아파트 계약금",
                   "guide-jeonse-fraud-signs.html": "전세 사기 신호", "guide-joint-ownership-cgt.html": "공동명의 양도세", "guide-selling-costs.html": "집 팔 때 드는 돈",
                   "guide-parental-leave-vs-salary.html": "육아휴직 vs 월급", "guide-2027-real-estate-tax.html": "2027 부동산 세금", "guide-year-end-2026-changes.html": "2026 연말정산 달라진 점", "guide-year-end-missing-items.html": "간소화에 없는 것", "guide-year-end-schedule.html": "연말정산 일정·환급 달", "guide-officetel-acquisition.html": "오피스텔 취득세 4.6%", "guide-conversion-table.html": "전환율별 월세 표", "guide-implied-renewal.html": "묵시적 갱신 해지", "guide-apartment-2026.html": "2026 아파트값 변동", "guide-mortgage-interest-deduction.html": "주담대 이자 연말정산", "guide-year-end-correction.html": "놓친 공제 5년 안에", "guide-salary-2027.html": "2027 월급 공제", "guide-rent-tax-credit-2027.html": "2027 월세 공제 한도", "guide-dependent-income-limit.html": "부양가족 소득 300만원", "guide-relocation-cgt.html": "비수도권 이주 양도세", "guide-jeonse-loan-one-home.html": "1주택자 전세대출",
                   "guide-redevelopment-right-cgt.html": "입주권 양도세", "guide-cash-to-buy-home.html": "집 살 때 내 돈", "guide-repair-reserve-refund.html": "장기수선충당금 받기",
                   "guide-divorce-home-tax.html": "이혼 재산분할 세금", "guide-sme-tax-reduction.html": "중소기업 청년 감면",
                   "guide-subscription-calendar.html": "청약 접수 시간·취소", "guide-subscription-cutoff.html": "당첨 가점 커트라인", "guide-lh-land-store.html": "LH 토지·상가",
                   "guide-lh-rental.html": "LH 임대 발표까지", "guide-apt-real-price.html": "실거래가 보는 법", "guide-jeonse-real-price.html": "전세 실거래가",
                   "guide-apt-price-lookup.html": "우리 아파트 시세 찾기", "guide-jeonse-ratio-region.html": "지역별 전세가율",
                   "guide-freelancer-withholding.html": "3.3%가 2.2%로", "guide-small-tenant-priority.html": "최우선변제금 표", "guide-public-rental-types.html": "공공임대 종류 비교",
                   "guide-policy-loan-compare.html": "디딤돌·보금자리론 비교", "guide-car-tax-prepay.html": "자동차세 연납", "guide-loan-overdue-help.html": "이자가 밀리기 전에",
                   "guide-deposit-rate-rise.html": "예금 깨고 다시 넣기", "guide-repay-or-deposit.html": "대출 갚기 vs 예금", "guide-overdraft-interest.html": "마이너스통장 이자",
                   "guide-rate-cut-request.html": "금리인하요구권", "guide-mixed-rate-reset.html": "5년 고정이 끝나면", "guide-variable-rate-reset.html": "변동금리 언제 오르나",
                   "guide-loan-rate-trend.html": "대출금리 1년 동향", "guide-base-rate-outlook.html": "2027 기준금리 전망"}
    gtile = lambda g: (f'<a class="tile" href="{g[0]}" data-k="{g[1]}" data-pub="{PAGE_DATES.get(g[0], {}).get("published", "")}">'
                       f'{tile_icon(g[0])}<span class="t">{GUIDE_SHORT.get(g[0], g[1])}</span></a>')
    # 안내 글은 새 글 몇 편만 먼저 보이고 나머지는 접어 둔다(2026-11: 타일 78개가 폰에서 화면 4개 분량이었다).
    # 접힌 글도 링크는 그대로 있어 검색 로봇이 따라가고, 홈 검색창에 낱말을 넣으면 js/home.js가 펼쳐서 찾는다
    newest_first = GUIDES[::-1]
    ref = ("".join(gtile(g) for g in newest_first[:GUIDE_NEW_COUNT])
           + "".join(tile(f, n, "") for (f, n, _t, _d, _c, _s) in REFS if f != "guides.html"))
    rest = "".join(gtile(g) for g in newest_first[GUIDE_NEW_COUNT:])
    ref_sec = f'''
    <section class="sec" data-sec>
      <div class="sec-head"><h2>안내 글 · 참고</h2><a class="n" href="guides.html">주제별로 보기</a></div>
      <div class="tiles mini" data-group>{ref}</div>
      <details class="more-tiles" id="more-guides">
        <summary>안내 글 {len(GUIDES)}편 모두 보기</summary>
        <div class="tiles mini" data-group>{rest}</div>
      </details>
    </section>'''

    # 자주 쓰는 공공 사이트(2026-11-26): 참고 자료 쪽에만 넣었더니 홈에서 보이지 않는다는 말이 있어 홈에도 둔다. 새 창으로 열린다
    ext_icon = '<span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></span>'
    # 2026-12-20: 어느 사이트로 나가는지 보이게 이름 아래 주소(도메인)를 적고, 새 창으로 열린다는 것을 화면낭독기에도 알린다.
    # 바깥 링크 표시는 아이콘(네모에서 나가는 화살표)이 한다. 주소 뒤에 ↗를 붙였더니 좁은 칸에서 화살표만 다음 줄로 떨어졌다
    dom = lambda u: u.split("//", 1)[1].split("/", 1)[0].removeprefix("www.")
    links = "".join(f'<a class="tile ext" href="{f}" target="_blank" rel="noopener" data-k="{n} {d} {sn}">{ext_icon}'
                    f'<span class="tx"><span class="t">{sn}</span><span class="dom">{dom(f)}</span></span><span class="sr-only">(새 창)</span></a>' for (f, n, d, sn) in PUBLIC_LINKS)
    links_sec = f'''
    <section class="sec" id="c-links" data-sec>
      <div class="sec-head"><h2>자주 쓰는 공공 사이트</h2><a class="n" href="refs.html">설명 보기</a></div>
      <div class="tiles mini" data-group>{links}</div>
    </section>'''

    # 제철 묶음(2026-12-07): 방문의 95%가 네이버 검색이고 1위 랜딩이 종부세 글이라 12월 15일 뒤 빠질 것에 대비해, 그때그때 찾는 쪽을 첫 화면에 둔다.
    # 묶음은 모두 HTML에 넣어 두고 오늘(월-일)이 기간 안인 것만 js/home.js가 보인다 — 빌드한 날에 따라 결과가 달라지지 않게 판단은 브라우저에서.
    tool_map = {t[0]: t for t in TOOLS}; guide_map = {g[0]: g for g in GUIDES}
    def stile(f):
        if f in tool_map: return tile(f, tool_map[f][1], tool_map[f][5], show_desc=False)
        assert f in guide_map, "SEASONS에 없는 쪽: " + f
        return gtile(guide_map[f])
    # 2026-12-20: 「많이 찾는 계산기」를 제철 묶음보다 위로 올리면서, 제철 묶음은 앞 4개만 보이고 나머지는 접는다(연말정산 11개가 폰에서 460px였다)
    SEASON_SHOW = 4
    def season_sec(a_, b_, title, files):
        fs = [f + ".html" for f in files.split()]
        rest = fs[SEASON_SHOW:]
        more_ = (f'''
      <details class="more-tiles">
        <summary>{len(rest)}개 더 보기</summary>
        <div class="tiles mini">{"".join(stile(f) for f in rest)}</div>
      </details>''' if rest else "")
        return f'''
    <section class="sec season-sec" data-from="{a_}" data-to="{b_}" hidden>
      <div class="sec-head"><h2>{title}</h2><span class="n">이맘때</span></div>
      <div class="tiles mini">{"".join(stile(f) for f in fs[:SEASON_SHOW])}</div>{more_}
    </section>'''
    season_html = "".join(season_sec(*s_) for s_ in SEASONS)
    # 광고 배너(site_core.PROMO): 넓은 화면은 머리 오른쪽(#promo-top), 폰은 제철 묶음 아래(#promo). 둘 중 하나만 CSS가 보인다
    promo_html, promo_top = promo_block("promo", "promo-low", "    "), promo_block("promo-top", "promo-top", "      ")

    # 지금 적용 중인 기준(2026-11): 사이트가 숫자 기준을 공개하고 제때 고친다는 것을 첫 화면에서 보여 준다.
    # 2026-12-21: 운영자 결정으로 다시 검색창 바로 아래(즐겨찾기·「많이 찾는 계산기」보다 위)에 둔다. 12-20에는 제철 묶음 아래로 내렸었다
    # 2026-12-29 운영자 요청: 칸을 낮게 줄이고, 그 아래를 「다가오는 분양·청약 일정」 → 「지금 읽을 글」 → (즐겨찾기) → 「많이 찾는 계산기」 순서로 둔다
    # 값은 계산기와 같은 곳에서 읽는다(기준금리는 RATE_HISTORY, 나머지는 계산기 js 상수). 손으로 적지 말 것
    fmt_rate = lambda x: (f"{x:.2f}".rstrip("0").rstrip(".") if x != int(x) else str(int(x)))
    mw, mw_y = js_const("js/hourly-wage.js", "MIN_WAGE"), js_const("js/hourly-wage.js", "MIN_WAGE_YEAR")
    nmw, nmw_y = js_const("js/hourly-wage.js", "NEXT_MIN_WAGE"), js_const("js/hourly-wage.js", "NEXT_YEAR")
    pen = js_const("js/salary.js", "PENSION_RATE")
    # 연봉 계산기의 「2027년 1월부터」 미리 보기(NEXT_ON)가 켜져 있으면 국민연금 칸에 내년 보험료율도 적는다. 1월에 NEXT_ON을 0으로 하면 빠진다
    pen_next = f"{mw_y + 1}년 {fmt_rate(js_const('js/salary.js', 'NEXT_PENSION_RATE') * 2)}%" if js_const("js/salary.js", "NEXT_ON") else ""
    facts = [("base-rate-history.html", "기준금리", f"{BASE_RATE:.2f}%", BASE_RATE_LABEL),
             ("conversion.html", "전월세 전환율 상한", f"{fmt_rate(min(BASE_RATE + 2, 10))}%", "기준금리 + 2%p"),
             ("hourly-wage.html", f"{mw_y}년 최저임금", f"{mw:,}원", f"{nmw_y}년 {nmw:,}원"),
             ("salary.html", "국민연금 보험료율", f"{fmt_rate(pen * 2)}%", f"근로자 부담 {fmt_rate(pen)}%", pen_next)]
    facts_html = "".join(f'<a class="fact" href="{x[0]}"><span class="k">{x[1]}</span><span class="v">{x[2]}</span><span class="s">{x[3]}</span>'
                         + (f'<span class="s">{x[4]}</span>' if len(x) > 4 and x[4] else "") + '</a>' for x in facts)
    n_tools = len(TOOLS)
    # 지금 읽을 글(2026-12-27): 홈이 링크 모음으로만 보인다는 점검 지적으로 넣은 세 편. 숫자는 그 글의 핵심 숫자 첫 칸, 요약은 검색 설명의 첫 문장
    def read_card(slug, k_):
        g_ = guide_map["guide-" + slug + ".html"]; v_, l_ = GUIDE_KEYS[slug][k_]
        first = re.split(r"(?<=[다요]\.) ", g_[3])[0]
        return f'<a class="read" href="{g_[0]}"><span class="t">{g_[1]}</span><span class="v">{v_}</span><span class="k">{l_}</span><span class="d">{first}</span></a>'
    reads_html = f'''
    <section class="reads-sec" id="reads" aria-labelledby="reads-title">
      <div class="sec-head"><h2 id="reads-title">지금 읽을 글</h2><span class="head-r"><a class="n" href="guides.html">안내 글 모두 보기</a>{fold_btn("reads", "지금 읽을 글")}</span></div>
      <div class="reads">{"".join(read_card(*x) for x in HOME_READS)}</div>
    </section>'''
    main = f'''    <section class="hero tile-hero">
      <div class="hero-text">
        <p class="kicker">부동산·생활 계산기</p>
        <h1>전국부동산계산기</h1>
        <p class="hero-sub">가입 없이 바로 보는 부동산 계산기와 핵심 정보</p>
      </div>{promo_top}
    </section>
    <div class="tool-search-wrap">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <label class="sr-only" for="q">계산기 검색</label>
      <input class="tool-search" id="q" type="search" placeholder="무엇을 계산하시나요?  예: 취득세, 연봉, 전세" autocomplete="off">
    </div>
    <p class="tile-count" id="tile-count" aria-live="polite"></p>
    <section class="facts-sec" id="facts-sec" aria-labelledby="facts-title">
      <div class="sec-head"><h2 id="facts-title">지금 적용 중인 기준</h2><span class="n">바뀌면 계산기와 함께 고칩니다</span></div>
      <div class="facts">{facts_html}</div>
    </section>{home_upcoming()}{reads_html}
    <section class="sec fav-sec" id="fav-sec" hidden>
      <div class="sec-head"><h2>즐겨찾기</h2><span class="n">이 기기에만 저장</span></div>
      <div class="tiles mini" id="fav-tiles"></div>
    </section>{section("많이 찾는 계산기", pop, 0, cls=" hot")}
{season_html}{promo_html}{cats_html}{mini_sec}{ref_sec}{links_sec}
    <section class="card" id="principles" style="margin-top:28px">
      <h2>이 사이트의 원칙</h2>
      <div class="prose">
        <ul>
          <li><strong>판단하지 않고 숫자만 보여줍니다.</strong> 어느 쪽이 이득이라고 단정하지 않습니다.</li>
          <li><strong>계산 기준을 숨기지 않습니다.</strong> 공식과 반영하지 않는 항목을 각 페이지에 적어두었습니다.</li>
          <li><strong>세율표에는 기준일을 붙입니다.</strong> 법이 바뀌면 그 값과 기준일을 함께 고칩니다.</li>
          <li><strong>입력값을 수집하지 않습니다.</strong> 최근 계산 기억 기능을 켜도 이 기기 브라우저에만 저장됩니다.</li>
        </ul>
        <p>자세한 내용은 <a href="about.html">사이트 소개</a>에 있습니다.</p>
      </div>
    </section>'''
    ld = jsonld({"@context": "https://schema.org", "@type": "WebSite", "name": "전국부동산계산기", "url": BASE, "inLanguage": "ko-KR",
                 "description": "부동산 계산기 모음. 월세 실부담, 대출이자, 취득세, 청약 가점, 평수 변환 등을 브라우저에서만 계산합니다.",
                 "publisher": {"@type": "Organization", "name": "전국부동산계산기", "url": BASE}})
    # 예전 공유 링크(index.html?r=…)는 월세 계산기로 넘김. 넘어가는 사이 방문 통계가 이 주소를 읽지 않게 값부터 지운다
    redirect = '''  <script>(function(){var q=location.search;if(/[?&](r|m|d|rent|deposit)=/.test(q)){try{history.replaceState(null,'',location.pathname);}catch(e){}location.replace('rent.html#v='+q.slice(1));}})();</script>
'''
    return page("전국부동산계산기 — 월세 실부담부터 양도세, 연봉 실수령액까지 계산기 모음",
                f"월세 실부담, 계약 갱신 청구권, 대출이자, DSR·LTV 한도, 취득세, 양도소득세, 청약 가점, 연봉 실수령액, 퇴직금 등 계산기 {n_tools}개와 세율표, 부동산 용어 사전, 계약 서식. 회원가입 없이 브라우저에서만 계산하며 입력값을 저장하지 않습니다.",
                "index.html", main, extra_head=ld + redirect, scripts=("js/home.js",))
