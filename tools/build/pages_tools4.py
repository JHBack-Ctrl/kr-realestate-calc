# 계산기 5차(2026-10): 연말정산 환급액, 등기비용, 연금저축·IRP 세액공제, 육아휴직 급여, 연차휴가, 주택임대소득세
# 6차(2026-10): 종합소득세(프리랜서 3.3%)
from site_core import *
from pages_new import money, num, date, check, seg, form_open, form_close, hero, result_hero, layout
from pages_cgt import select
from pages_tools2 import head_for
from pages_tax import _breakdown

def _group(title, inner):
    return f'\n              <details class="field-group"><summary class="details-summary">{title}</summary>\n{inner}\n              </details>'

# ============================================================ 연말정산 환급액
def year_end_tax_page():
    path = "year-end-tax.html"
    faq = [
        ("기납부세액은 어디서 보나요?", ["1년 동안 회사가 월급에서 뗀 소득세 합계입니다. 급여명세서의 소득세를 12달 더하거나, 회사에서 받는 근로소득 원천징수영수증의 '기납부세액' 칸을 보면 됩니다. 지방소득세는 넣지 마세요.", "비워 두면 부양가족·자녀만 반영해 계산한 세금을 회사가 뗐다고 보고 비교합니다. 회사가 간이세액표 80%나 120%를 골랐다면 실제와 달라집니다."]),
        ("신용카드는 얼마나 써야 공제되나요?", ["총급여의 25%를 넘게 쓴 부분부터 공제됩니다. 총급여 5,000만원이면 1,250만원을 넘긴 금액부터입니다. 25%까지는 신용카드부터 채우고 넘는 부분은 체크카드·현금영수증(30%)이 공제율이 높아 유리하게 계산됩니다.", "2026년 사용분부터 기본 한도가 자녀 1명당 50만원(총급여 7,000만원 초과는 25만원), 최대 2명분 늘었습니다."]),
        ("표준세액공제는 무엇인가요?", ["보험료·의료비·교육비·기부금 세액공제, 월세 세액공제, 전세대출 원리금·주택담보대출 이자 공제를 하나도 받지 않으면 대신 13만원을 공제합니다. 계산기는 두 방법 중 세금이 적은 쪽을 고릅니다."]),
        ("주택담보대출 이자도 공제되나요?", ["12월 31일에 집이 없거나 1채인 세대의 세대주가, 취득 당시 기준시가 6억원 이하(2024년 이후 취득분) 주택을 사면서 소유권 이전 등기 뒤 3개월 안에 본인 이름으로 빌린 상환기간 15년 이상(또는 10년 이상) 대출이면 1년 동안 낸 이자를 소득에서 뺍니다.", "한도는 대출 조건에 따라 600만~2,000만원이고, 주택청약·전세대출 공제와 합쳐 그 한도까지입니다. 세금이 줄어드는 금액은 이자 × 내 세율(6~45%)에 지방소득세 10%를 더한 만큼입니다.", "요건과 이자별로 줄어드는 세금은 <a href='guide-mortgage-interest-deduction.html'>주택담보대출 이자 연말정산</a>에 정리했습니다."]),
        ("연말정산은 언제 하나요?", ["2026년 소득은 2027년 1월 15일쯤 홈택스 간소화 자료가 열리고, 회사에 1~2월에 서류를 내면 보통 2월 급여나 3월 급여로 환급(또는 추가 징수)됩니다. 빠뜨린 공제는 5월 종합소득세 신고나 5년 안의 경정청구로 돌려받을 수 있습니다."]),
        ("자녀세액공제 나이가 바뀌었나요?", ["2026년 소득분부터 9세 이상 자녀가 대상입니다(2025년 소득분은 8세 이상). 아동수당 받는 나이가 늘어난 데 맞춘 것으로, 2017년생은 9세가 되어도 아동수당을 계속 받아 빠집니다. 20세 이하 기본공제와 함께 보면 2006~2016년생이 대상이고, 금액은 1명 25만원, 2명 55만원, 3명째부터 1명당 40만원으로 같습니다.", "자녀 출생연도 칸에 「2014, 2017」처럼 넣으면 계산기가 기본공제 자녀와 자녀세액공제 대상을 가려서 두 칸을 채웁니다.", "그 밖에 2026년 소득분에서 달라진 것은 <a href='guide-year-end-2026-changes.html'>2026년 소득 연말정산 달라지는 것</a>에 모았습니다."]),
        ("앞으로 바뀔 수 있나요?", ["2026년 12월 국회를 통과한 세법 개정으로 2027년 소득분부터 월세 세액공제 대상 한도가 연 1,000만원에서 1,400만원으로 오를 예정입니다. 이 계산기는 2026년 소득(2027년 초 연말정산) 기준이라 반영하지 않았습니다. 그 밖의 항목은 시행령이 확정되면 확인해 고칩니다."]),
    ]
    basics = money("salary", "총급여 (1년, 비과세 제외)", "50,000,000", help_="원천징수영수증의 총급여. 식대 등 비과세 수당은 빼고") + \
        num("family", "기본공제 인원 (본인 포함)", "1", "명", step="1", min_="1", help_="연 소득 100만원 이하 배우자·부모(60세 이상)·자녀(20세 이하)") + \
        '''              <div class="field">
                <label for="kidYears">자녀 출생연도 (선택)</label>
                <input id="kidYears" type="text" autocomplete="off" placeholder="예: 2014, 2017">
                <p class="field-help" id="kid-years-out">넣으면 아래 두 칸(자녀 수, 자녀세액공제 대상)을 계산기가 가려서 채웁니다</p>
              </div>''' + \
        num("kids", "그중 자녀 수 (20세 이하)", "0", "명", step="1") + num("kids8", "그중 자녀세액공제 대상 (2006~2016년생)", "0", "명", step="1", help_="9세 이상 20세 이하. 2017년생과 그 뒤에 태어난 자녀는 아동수당을 받아 빠집니다") + \
        money("withheld", "기납부세액 (선택)", "0", help_="1년 동안 뗀 소득세 합계. 비우면 추정합니다") + check("marriage", "2024~2026년 혼인신고 (혼인세액공제 50만원, 1회)")
    cards = money("credit", "신용카드", "0") + money("debit", "체크카드·현금영수증", "0") + money("market", "전통시장·대중교통", "0")
    housing = money("subscription", "주택청약종합저축 납입액", "0", help_="무주택 세대주, 총급여 7,000만원 이하") + money("lease", "전세대출 원리금 상환액", "0", help_="무주택 세대주, 국민주택규모. 청약과 합쳐 공제 400만원까지") + \
        money("mortgage", "주택담보대출 이자 (1년)", "0", help_="장기주택저당차입금 이자상환액. 무주택·1주택 세대주, 취득 당시 기준시가 6억원 이하(2024년 이후 취득) 주택") + \
        select("mortgageCap", "주택담보대출 조건 (공제 한도)", [("20000000", "상환 15년 이상 · 고정금리이면서 비거치 분할상환: 2,000만원"), ("18000000", "상환 15년 이상 · 고정금리 또는 비거치 분할상환: 1,800만원"),
                                                       ("8000000", "상환 15년 이상 · 그 밖: 800만원"), ("6000000", "상환 10년 이상 · 고정금리 또는 비거치 분할상환: 600만원")],
               help_="2015년 이후 빌린 대출 기준. 5년 이상 단위로 금리가 고정되는 혼합형·주기형도 고정금리로 봅니다. 청약·전세대출 공제와 합쳐 이 한도까지")
    credits = money("insurance", "보장성 보험료", "0") + money("medSelf", "의료비: 본인·65세 이상·장애인·6세 이하", "0") + money("medOther", "의료비: 그 밖의 가족", "0") + \
        money("edu", "교육비", "0", help_="1인당 한도(초중고 300만원, 대학 900만원) 안의 금액. 초등 2학년 이하 예체능 학원비도 2026년부터 포함") + money("donation", "기부금", "0") + \
        money("rent", "1년 월세", "0", help_="총급여 8,000만원 이하 무주택 세대주. 1,000만원까지") + \
        money("saving", "연금저축 납입액", "0") + money("irp", "IRP 납입액", "0")
    left = form_open([("single", "4천·혼자·월세"), ("family", "6천·4인 가족"), ("high", "8천·연금 900만"), ("clear", "지우기")]) + basics + \
        _group("신용카드 등 사용액", cards) + _group("주택자금", housing) + _group("보험·의료·교육·기부·월세·연금", credits) + form_close("환급액 계산")
    right = result_hero("예상 환급액", "out-total", "원", [("결정세액", "out-tax", "원"), ("기납부세액", "out-withheld", "원"), ("지방소득세", "out-local", "원")], kicker_id="out-kicker") + \
        _breakdown("계산 내역", [("근로소득금액 (총급여 − 근로소득공제)", '<span id="out-earned">0</span>원', False), ("기본공제", '−<span id="out-personal">0</span>원', False),
                              ("국민연금 보험료", '−<span id="out-pension-ins">0</span>원', False), ("건강·장기요양·고용보험료", '−<span id="out-health-ins">0</span>원', False),
                              ("주택자금 (청약·전세대출·주담대 이자)", '−<span id="out-housing">0</span>원', False), ("신용카드 등", '−<span id="out-card">0</span>원', False),
                              ("과세표준", '<span id="out-base">0</span>원', False), ("산출세액", '<span id="out-computed">0</span>원', False),
                              ("근로소득세액공제", '−<span id="out-c-earned">0</span>원', False), ("자녀세액공제", '−<span id="out-c-child">0</span>원', False),
                              ("연금계좌", '−<span id="out-c-pension">0</span>원', False), ("보험료", '−<span id="out-c-insurance">0</span>원', False),
                              ("의료비", '−<span id="out-c-medical">0</span>원', False), ("교육비", '−<span id="out-c-edu">0</span>원', False),
                              ("기부금", '−<span id="out-c-donation">0</span>원', False), ("월세", '−<span id="out-c-rent">0</span>원', False),
                              ("혼인", '−<span id="out-c-marriage">0</span>원', False), ("표준세액공제", '−<span id="out-c-standard">0</span>원', False),
                              ("결정세액", '<span id="out-tax2">0</span>원', True), ("기납부세액", '<span id="out-withheld2">0</span>원', False)],
                   "참고용 추정이며 실제 환급액은 회사의 연말정산 결과에 따릅니다.")
    guide = prose_section("연말정산 계산 순서", [
        "<ol><li><strong>근로소득금액</strong> = 총급여 − 근로소득공제</li><li><strong>과세표준</strong> = 근로소득금액 − 기본공제(1인당 150만원) − 4대보험료 − 주택자금 − 신용카드 등 공제</li><li><strong>산출세액</strong> = 과세표준 × 세율(6~45%)</li><li><strong>결정세액</strong> = 산출세액 − 근로소득·자녀·연금계좌·보험·의료·교육·기부·월세 세액공제</li><li><strong>환급액</strong> = (1년 동안 뗀 세금 − 결정세액) × 1.1(지방소득세)</li></ol>",
        "<p>총급여 5,000만원인 1인 가구가 공제 없이 연말정산하면 결정세액은 265만 8,716원으로, 회사가 그만큼 뗐다고 보면 돌려받을 돈이 없습니다. 신용카드 1,500만원과 체크카드 500만원을 썼다면 카드 소득공제 187만 5,000원으로 결정세액이 237만 7,466원이 되어 지방소득세를 합쳐 30만 9,370원을 돌려받습니다. 여기에 연금저축 600만원을 넣었다면 결정세액이 147만 7,466원으로 줄어 환급액은 129만 9,370원입니다.</p>",
        "<h3>반영하지 않는 것</h3><ul><li>출산·입양 세액공제, 고향사랑·정치자금 기부금의 별도 공제율</li><li>주택담보대출 이자 공제의 요건(세대주·주택 수·기준시가·차입 시기)은 계산기가 확인하지 않습니다. 2014년 이전에 빌린 대출은 한도 기준이 달라 선택지와 다를 수 있습니다</li><li>문화·체육 사용분(30%)과 소비 증가분 추가공제: 체크카드 칸에 넣으면 비슷하게 계산됩니다</li><li>중소기업 취업 청년 감면, 외국인 단일세율, 중도 입사·퇴사자의 종전 근무지 합산</li></ul>",
        "<p>항목별로 더 자세히 보려면 <a href='rent-tax-credit.html'>월세 세액공제 계산기</a>, <a href='pension-tax-credit.html'>연금저축·IRP 세액공제 계산기</a>, <a href='jeonse-loan.html'>전세자금대출 이자 계산기</a>(소득공제 대상)를 쓰세요. 월급에서 매달 떼는 돈은 <a href='salary.html'>연봉 실수령액 계산기</a>에 있습니다.</p>",
    ])
    main = hero("Year-end Tax", "연말정산 환급액 계산기", "공제 항목을 넣어 보는 13월의 월급",
                "총급여와 부양가족, 신용카드 사용액, 주택청약·전세대출·주택담보대출 이자, 보험·의료·교육·기부·월세, 연금저축·IRP를 넣으면 2026년 귀속 기준 결정세액을 계산하고 이미 낸 세금과 비교해 환급액이나 추가 납부액을 참고용으로 추정합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 등기비용
def registration_cost_page():
    path = "registration-cost.html"
    faq = [
        ("셀프등기를 하면 얼마나 아끼나요?", ["법정 비용(취득세, 국민주택채권, 인지세, 신청수수료)은 같고, 법무사 보수만 줄어듭니다. 법무사 보수는 집값과 지역, 대출 여부에 따라 수십만원 선에서 정해집니다."]),
        ("국민주택채권은 꼭 사야 하나요?", ["주택을 사서 소유권이전등기를 하려면 공시가격(시가표준액)에 따라 정해진 금액만큼 제1종 국민주택채권을 사야 합니다. 대부분 은행에서 사자마자 팔고(즉시 매도) 할인된 만큼만 부담합니다. 공시가격 2,000만원 미만이면 사지 않습니다."]),
        ("할인율은 어디서 보나요?", ["매일 바뀝니다. 주택도시기금 사이트의 '매입대상금액 조회'나 채권을 사는 은행 창구에서 그날 기준으로 확인할 수 있습니다. 시장 금리가 오르면 할인율도 오릅니다."]),
        ("인지세는 누가 내나요?", ["매매계약서에 붙이는 세금으로 매도인과 매수인이 함께 냅니다. 계약서를 한 부 만들어 반씩 내는 경우가 많습니다. 주택은 매매가 1억원 이하면 없습니다. 전자수입인지로 냅니다."]),
        ("등기신청수수료는 왜 방법마다 다른가요?", ["2025년 8월 1일부터 서면(등기소 방문) 18,000원, 전자표준양식(인터넷으로 작성해 방문 제출) 15,000원, 전자신청(공동인증서로 온라인 제출) 10,000원입니다. 매매는 보통 등기소에 서류를 내야 해서 전자표준양식을 많이 씁니다."]),
    ]
    left = form_open([("s6", "서울 6억"), ("s9", "서울 9억"), ("l3", "지방 3억"), ("clear", "지우기")]) + \
        money("price", "매매가격", "600,000,000", help_="계약서 금액. 인지세에 씁니다") + money("std", "공시가격 (시가표준액)", "420,000,000", help_="부동산공시가격 알리미. 채권 매입액에 씁니다") + \
        select("region", "주택 소재지", [("metro", "특별시·광역시"), ("other", "그 밖의 지역")]) + \
        num("discount", "채권 즉시매도 할인율", "10", "%", step="0.01", help_="매일 바뀝니다. 10%는 예시이니 등기하는 날 확인하세요") + \
        select("method", "등기 신청 방법", [("eform", "전자표준양식 (작성 후 방문 제출)"), ("paper", "서면 (등기소 방문)"), ("online", "전자신청 (온라인 제출)")]) + \
        check("split", "인지세를 매도인과 반씩") + \
        money("acq", "취득세·지방교육세·농특세 합계 (선택)", "0", help_="취득세 계산기에서 나온 금액을 넣으면 합계에 더합니다") + money("agent", "법무사 보수 (선택)", "0") + form_close("등기비용 계산")
    right = result_hero("등기비용 합계", "out-total", "원", [("채권 할인 부담", "out-bond-cost", "원"), ("인지세", "out-stamp-mine", "원"), ("신청수수료", "out-fee", "원")]) + \
        _breakdown("계산 내역", [("채권 매입률", '<span id="out-rate">0</span>/1,000', False), ("국민주택채권 매입액", '<span id="out-bond">0</span>원', False),
                              ("즉시 매도 할인 부담", '<span id="out-bond-cost2">0</span>원', False), ("인지세 (전체)", '<span id="out-stamp">0</span>원', False),
                              ("인지세 (내 몫)", '<span id="out-stamp-mine2">0</span>원', False), ("등기신청수수료", '<span id="out-fee2">0</span>원', False),
                              ("법정 비용 소계", '<span id="out-legal">0</span>원', True), ("취득세 등 (입력)", '<span id="out-acq">0</span>원', False),
                              ("법무사 보수 (입력)", '<span id="out-agent">0</span>원', False)],
                   "등기부등본 발급비, 대출 근저당 설정 비용은 넣지 않았습니다.")
    guide = prose_section("등기비용 구성", [
        "<ul><li><strong>국민주택채권</strong>: 공시가격 × 매입률. 주택은 공시가격 구간과 지역에 따라 1,000분의 13~31. 사자마자 팔면 매입액 × 할인율만 부담</li><li><strong>인지세</strong>: 매매가 1억원 초과~10억원 이하 15만원, 10억원 초과 35만원(주택 1억원 이하는 없음)</li><li><strong>등기신청수수료</strong>: 부동산 1개당 서면 18,000원, 전자표준양식 15,000원, 전자신청 10,000원</li><li><strong>취득세</strong>: 등기 전에 내야 하는 가장 큰 비용. <a href='acquisition-tax.html'>취득세 계산기</a>로 따로 계산</li></ul>",
        "<p>서울에서 6억원(공시가격 4억 2,000만원) 아파트를 사면 국민주택채권 1,092만원어치를 사야 하고, 할인율 10%로 바로 팔면 109만 2,000원을 부담합니다. 인지세 15만원을 매도인과 반씩 내면 7만 5,000원, 전자표준양식 수수료 1만 5,000원을 더해 법정 비용은 118만 2,000원입니다. 할인율이 1%p 달라지면 채권 부담이 10만 9,200원씩 달라집니다.</p>",
        "<div class='table-wrap'><table class='tbl'><thead><tr><th scope='col'>공시가격</th><th scope='col'>특별시·광역시</th><th scope='col'>그 밖</th></tr></thead><tbody><tr><th scope='row'>2천만~5천만 미만</th><td>13/1,000</td><td>13/1,000</td></tr><tr><th scope='row'>5천만~1억 미만</th><td>19/1,000</td><td>14/1,000</td></tr><tr><th scope='row'>1억~1억 6천만 미만</th><td>21/1,000</td><td>16/1,000</td></tr><tr><th scope='row'>1억 6천만~2억 6천만 미만</th><td>23/1,000</td><td>18/1,000</td></tr><tr><th scope='row'>2억 6천만~6억 미만</th><td>26/1,000</td><td>21/1,000</td></tr><tr><th scope='row'>6억 이상</th><td>31/1,000</td><td>26/1,000</td></tr></tbody></table></div>",
        "<h3>반영하지 않는 것</h3><ul><li>주택 외 건물·토지, 상속·증여 등기(매입률과 수수료가 다름)</li><li>주택담보대출의 근저당 설정 비용(요즘은 대부분 은행이 부담)과 채권 매입</li><li>등기부등본·주민등록초본 같은 서류 발급비, 교통비</li></ul>",
        "<p>집을 살 때 드는 돈 전체는 <a href='guide-buying-costs.html'>집 살 때 집값 말고 드는 돈</a>에 정리했고, 중개보수는 <a href='fee.html'>중개보수 계산기</a>로 볼 수 있습니다. 잔금 뒤 60일 안에 취득세를 내고 등기를 마쳐야 하는 기한은 <a href='tax-calendar.html'>세금 달력</a>에 있습니다.</p>",
    ])
    main = hero("Registration Cost", "등기비용 계산기", "셀프등기에 드는 국민주택채권·인지세·수수료",
                "주택 매매가격과 공시가격, 지역, 채권 할인율을 넣으면 소유권이전등기 때 사야 하는 국민주택채권과 즉시 매도 부담, 인지세, 등기신청수수료를 계산합니다. 취득세와 법무사 보수를 넣으면 합계에 더합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 연금저축·IRP 세액공제
def pension_tax_credit_page():
    path = "pension-tax-credit.html"
    faq = [
        ("얼마까지 공제되나요?", ["연금저축은 연 600만원, 연금저축과 IRP를 합쳐 900만원까지 납입액이 공제 대상입니다. 연금저축만 900만원 넣으면 600만원만 인정되니, 나머지 300만원은 IRP로 넣어야 합니다. IRP만으로 900만원을 채워도 됩니다."]),
        ("공제율은 얼마인가요?", ["총급여 5,500만원(근로소득만 있으면) 또는 종합소득금액 4,500만원 이하면 15%, 넘으면 12%입니다. 지방소득세 10%가 더해져 실제로는 16.5%, 13.2%입니다. 900만원을 채우면 148만 5,000원 또는 118만 8,000원입니다."]),
        ("언제까지 넣어야 하나요?", ["그해 12월 31일까지 입금된 금액이 그해 공제 대상입니다. 연말에는 은행·증권사 처리가 몰리니 며칠 여유를 두세요."]),
        ("세금을 안 내면 돌려받나요?", ["세액공제는 낸 세금(결정세액)에서 빼는 것이라, 결정세액보다 많이 돌려받을 수는 없습니다. 결정세액을 알면 '결정세액' 칸에 넣어 확인하세요. 공제받지 못한 납입액은 나중에 연금을 받을 때 세금 없이 받을 수 있습니다."]),
        ("중간에 빼면 어떻게 되나요?", ["55세 전에 해지하거나 연금이 아닌 방식으로 찾으면 공제받은 원금과 운용 수익에 기타소득세 16.5%를 냅니다. 공제율 13.2%로 받았다면 해지할 때 더 많이 내는 셈입니다."]),
    ]
    left = form_open([("s6", "5천·연금저축 600만"), ("s9", "5천·900만 채움"), ("h9", "8천·900만 채움"), ("clear", "지우기")]) + \
        select("kind", "소득 종류", [("salary", "근로소득만 (총급여 기준)"), ("income", "그 밖의 소득 (종합소득금액 기준)")]) + \
        money("income", "총급여 또는 종합소득금액", "50,000,000") + money("saving", "올해 연금저축 납입액", "6,000,000") + money("irp", "올해 IRP 납입액", "0") + \
        money("isa", "ISA 만기 자금 연금계좌 이전액 (선택)", "0", help_="이전액의 10%, 최대 300만원 추가 공제") + money("taxLimit", "결정세액 (선택)", "0", help_="공제는 낼 세금까지만. 모르면 비워 두세요") + form_close("세액공제 계산")
    right = result_hero("세액공제 (지방소득세 포함)", "out-total", "원", [("실제 공제율", "out-rate", "%"), ("공제 대상 금액", "out-eligible", "원"), ("900만원까지 남은 한도", "out-room", "원")]) + \
        _breakdown("계산 내역", [("연금저축 인정액 (최대 600만원)", '<span id="out-saving-eligible">0</span>원', False), ("연금저축 + IRP (최대 900만원)", '<span id="out-base">0</span>원', False),
                              ("ISA 이전 추가분", '<span id="out-isa">0</span>원', False), ("소득세 공제", '<span id="out-credit">0</span>원', False),
                              ("지방소득세 공제", '<span id="out-local">0</span>원', False), ("남은 한도를 채우면 더 받는 금액", '<span id="out-room-credit">0</span>원', True)],
                   "공제는 결정세액 범위 안에서만 됩니다.")
    guide = prose_section("연금저축·IRP 세액공제 계산", [
        "<p><strong>세액공제 = min(연금저축, 600만원) + IRP를 합쳐 900만원까지 × 15% 또는 12%</strong>, 여기에 지방소득세 10%가 더해집니다.</p>",
        "<p>총급여 5,000만원인 사람이 연금저축에 600만원을 넣으면 99만원을 돌려받고, IRP에 300만원을 더 넣어 900만원을 채우면 148만 5,000원이 됩니다. 총급여 8,000만원이면 같은 900만원에 118만 8,000원입니다. 공제율 기준선(5,500만원)을 넘으면 같은 돈에 공제가 20% 줄어듭니다.</p>",
        "<h3>넣기 전에 볼 것</h3><ul><li><strong>돈이 묶입니다</strong>: 55세 이후 연금으로 받아야 공제가 유지됩니다. 집 장만이나 전세 보증금에 쓸 돈이면 넣지 않는 게 낫습니다</li><li><strong>IRP 수수료</strong>: 금융사마다 운용·관리 수수료가 다릅니다</li><li><strong>연금 받을 때 세금</strong>: 연금소득세 3.3~5.5%를 냅니다. 사적연금이 연 1,500만원을 넘으면 분리과세 15%나 종합과세를 고릅니다</li></ul>",
        "<p>연금계좌 공제는 <a href='year-end-tax.html'>연말정산 환급액 계산기</a>에도 들어 있습니다. 회사에서 퇴직금을 IRP로 받는 경우는 <a href='severance.html'>퇴직금 계산기</a>와 <a href='guide-severance-tax.html'>퇴직금 세금 글</a>을 보세요.</p>",
    ])
    main = hero("Pension Tax Credit", "연금저축·IRP 세액공제 계산기", "올해 넣은 금액으로 돌려받는 세금과 남은 한도",
                "총급여와 올해 연금저축·IRP 납입액을 넣으면 600만원·900만원 한도와 공제율 16.5%·13.2%를 적용한 세액공제액과, 12월 31일까지 더 넣을 수 있는 금액과 그만큼 늘어나는 공제를 계산합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 육아휴직 급여
def parental_leave_page():
    path = "parental-leave.html"
    faq = [
        ("육아휴직 급여는 얼마인가요?", ["2025년 1월부터 첫 3개월은 통상임금의 100%(월 250만원까지), 4~6개월은 100%(200만원까지), 7개월째부터는 80%(160만원까지)입니다. 하한은 월 70만원입니다. 예전처럼 25%를 복직 후에 주던 사후지급금이 없어져 휴직 중에 매달 전액을 받습니다."]),
        ("6+6 부모육아휴직제는 무엇인가요?", ["생후 18개월 안의 자녀를 둔 부모가 둘 다 육아휴직을 쓰면 각자 첫 6개월을 통상임금 100%로, 상한을 달마다 250만·250만·300만·350만·400만·450만원으로 높여 줍니다. 부모가 동시에 쓰든 차례로 쓰든 됩니다."]),
        ("몇 개월까지 쓸 수 있나요?", ["자녀 1명당 1년이고, 부모가 각각 3개월 이상 쓰면 각자 1년 6개월까지 늘어납니다. 만 8세 이하(초등 2학년 이하) 자녀가 대상입니다."]),
        ("통상임금은 어떻게 넣나요?", ["기본급과 고정적으로 받는 수당을 더한 월 금액입니다. 성과급이나 연장근로수당처럼 달마다 달라지는 돈은 넣지 않습니다. 급여명세서나 회사 인사팀에 확인하세요."]),
        ("신청은 어떻게 하나요?", ["휴직을 시작한 뒤 1개월이 지나면 고용24에서 매달 신청하고, 휴직이 끝난 날부터 12개월 안에 해야 합니다. 고용보험 가입기간이 180일 이상이어야 합니다."]),
    ]
    left = form_open([("w300", "통상임금 300만·1년"), ("w500", "통상임금 500만·1년"), ("s66", "6+6·500만·6개월"), ("clear", "지우기")]) + \
        money("wage", "월 통상임금", "3,000,000", help_="기본급 + 고정 수당. 세전") + num("months", "쓸 개월 수", "12", "개월", step="1", min_="1", max_="18", help_="부모가 각각 3개월 이상 쓰면 18개월까지") + \
        check("sixsix", "6+6 부모육아휴직제 (부모 모두, 생후 18개월 안)") + form_close("육아휴직 급여 계산")
    right = result_hero("받는 금액 합계", "out-total", "원", [("첫 달", "out-first", "원"), ("월 평균", "out-avg", "원"), ("개월 수", "out-months", "개월")]) + '''
        <section class="card">
          <h2>달마다 받는 금액</h2>
          <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">기간</th><th scope="col">기준</th><th scope="col">급여</th></tr></thead><tbody id="table-body"></tbody></table></div>
          <p class="result-note"><span id="rules-date"></span>. 참고용 추정입니다.</p>
        </section>'''
    guide = prose_section("육아휴직 급여 계산", [
        "<div class='table-wrap'><table class='tbl'><thead><tr><th scope='col'>기간</th><th scope='col'>지급률</th><th scope='col'>월 상한</th></tr></thead><tbody><tr><th scope='row'>1~3개월</th><td>통상임금 100%</td><td>250만원</td></tr><tr><th scope='row'>4~6개월</th><td>통상임금 100%</td><td>200만원</td></tr><tr><th scope='row'>7개월~</th><td>통상임금 80%</td><td>160만원</td></tr></tbody></table></div>",
        "<p>통상임금 월 300만원으로 1년을 쓰면 첫 3개월 250만원씩, 다음 3개월 200만원씩, 나머지 6개월 160만원씩 모두 2,310만원입니다. 통상임금이 200만원 이하면 첫 6개월은 통상임금 그대로, 7개월째부터 80%를 받습니다. 6+6을 쓰면 통상임금 500만원인 부모가 첫 6개월에 각자 2,000만원을 받습니다.</p>",
        "<h3>반영하지 않는 것</h3><ul><li>한부모 근로자 특례(첫 3개월 상한 300만원), 육아기 근로시간 단축 급여</li><li>휴직 중 회사에서 받은 금품에 따른 감액</li><li>공무원·교원 육아휴직 수당(별도 기준)</li></ul>",
        "<p>육아휴직 급여는 비과세라 세금을 떼지 않습니다. 복직 뒤 월급은 <a href='salary.html'>연봉 실수령액 계산기</a>로, 휴직 중 연차는 <a href='annual-leave.html'>연차휴가 계산기</a>에서 볼 수 있습니다(육아휴직 기간은 출근한 것으로 봅니다).</p>",
    ])
    main = hero("Parental Leave Pay", "육아휴직 급여 계산기", "통상임금과 개월 수로 보는 달마다 받는 금액",
                "월 통상임금과 쓸 개월 수를 넣으면 2025년 개편 기준(1~3개월 250만원, 4~6개월 200만원, 이후 80%·160만원 상한)으로 달마다 받는 육아휴직 급여와 합계를 계산합니다. 6+6 부모육아휴직제도 반영합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 연차휴가
def annual_leave_page():
    path = "annual-leave.html"
    faq = [
        ("입사 첫해에는 연차가 몇 개인가요?", ["1년이 안 된 동안은 한 달 개근할 때마다 1일씩 생겨 최대 11일입니다. 1년이 되는 날 15일이 따로 생기므로 입사 후 2년 동안 최대 26일을 쓸 수 있습니다. 첫해 11일은 입사 1년이 되는 날까지 써야 합니다."]),
        ("몇 년차에 연차가 늘어나나요?", ["1년 이상 일하고 지난 1년 출근율이 80% 이상이면 15일입니다. 3년이 되는 날부터 2년마다 1일씩 늘어 3년 16일, 5년 17일, 21년 이상이면 최대 25일입니다."]),
        ("연차수당은 어떻게 계산하나요?", ["쓰지 못하고 사라진 연차 일수 × 1일 통상임금입니다. 1일 통상임금은 월 통상임금 ÷ 209시간 × 하루 근무시간입니다. 회사가 법에 정한 방식으로 사용 촉진을 했다면 수당이 없을 수 있습니다."]),
        ("회계연도 기준이면 다른가요?", ["1월 1일을 기준으로 모든 직원 연차를 한꺼번에 주는 회사도 많습니다. 이 경우 입사 연도에는 일한 기간에 비례해 주고, 퇴사할 때 입사일 기준보다 적게 받았으면 차이를 정산해 줍니다. 이 계산기는 입사일 기준입니다."]),
        ("5인 미만 회사도 연차가 있나요?", ["상시 근로자 5인 미만 사업장은 연차휴가 규정이 적용되지 않습니다. 주 15시간 미만 일하는 초단시간 근로자도 없습니다."]),
    ]
    left = form_open([("m6", "입사 6개월"), ("y3", "입사 3년"), ("y10", "입사 10년"), ("clear", "지우기")]) + \
        date("join", "입사일") + date("base", "기준일", help_="비우면 오늘") + \
        money("wage", "월 통상임금 (선택)", "3,000,000", help_="연차수당 계산용. 기본급 + 고정 수당") + num("hours", "하루 근무시간", "8", "시간", step="0.5") + \
        num("unused", "쓰지 못한 연차 (선택)", "", "일", step="1") + form_close("연차 계산")
    right = result_hero("지금 쓸 수 있게 생긴 연차", "out-now", "일", [("근속", "out-service", ""), ("다음 발생", "out-next", ""), ("연차수당", "out-pay", "원")]) + \
        _breakdown("계산 내역", [("기준", '<span id="out-kind">—</span>', False), ("1일 통상임금", '<span id="out-daily">0</span>원', False), ("수당 계산 일수", '<span id="out-unused">0</span>일', False)],
                   "참고용입니다.") + '''
        <section class="card">
          <h2>근속연수별 연차</h2>
          <div class="table-wrap"><table class="tbl nowrap-head"><thead><tr><th scope="col">근속</th><th scope="col">연차</th></tr></thead><tbody id="table-body"></tbody></table></div>
        </section>'''
    guide = prose_section("연차가 생기는 규칙", [
        "<ul><li><strong>1년 미만</strong>: 한 달 개근할 때마다 1일, 최대 11일</li><li><strong>1년 이상</strong>: 지난 1년 출근율 80% 이상이면 15일</li><li><strong>3년 이상</strong>: 처음 1년을 넘긴 근속 2년마다 1일 추가, 최대 25일</li><li><strong>연차수당</strong>: 남은 일수 × (월 통상임금 ÷ 209 × 하루 근무시간)</li></ul>",
        "<p>2023년 9월 21일에 입사했다면 2026년 9월 21일에 근속 3년이 되어 16일이 생기고, 2028년 9월 21일에 17일이 됩니다. 월 통상임금 300만원, 하루 8시간이면 1일 통상임금은 11만 4,832원이라 쓰지 못한 연차 5일의 수당은 57만 4,160원입니다.</p>",
        "<h3>알아둘 것</h3><ul><li>육아휴직, 출산휴가, 업무상 재해로 쉰 기간은 출근한 것으로 봅니다</li><li>1년 계약직이 1년을 채우고 그만두면 15일은 생기지 않고 첫해 11일만 있습니다(대법원 판례)</li><li>퇴사할 때 남은 연차는 수당으로 정산받습니다. 퇴직 전 3개월 평균임금에도 연차수당 일부가 들어갑니다</li></ul>",
        "<p>퇴사를 앞두고 있다면 <a href='severance.html'>퇴직금 계산기</a>와 <a href='unemployment-benefit.html'>실업급여 계산기</a>도 함께 보세요. 시급제라면 <a href='hourly-wage.html'>시급·주휴수당 계산기</a>에서 월급을 확인할 수 있습니다.</p>",
    ])
    main = hero("Annual Leave", "연차휴가 계산기", "입사일로 보는 연차 개수와 연차수당",
                "입사일과 기준일을 넣으면 근로기준법에 따라 지금까지 생긴 연차 개수와 다음 연차가 생기는 날, 근속연수별 연차표를 보여주고, 월 통상임금을 넣으면 쓰지 못한 연차의 수당을 계산합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 주택임대소득세
def rental_income_tax_page():
    path = "rental-income-tax.html"
    faq = [
        ("1주택자도 월세에 세금을 내나요?", ["부부 합산 1주택이고 기준시가 12억원 이하면 월세 수입이 있어도 세금이 없습니다. 기준시가 12억원을 넘는 고가주택이나 국외 주택은 1주택이어도 월세가 과세됩니다. 1주택 전세는 고가주택이어도 과세하지 않습니다."]),
        ("간주임대료는 무엇인가요?", ["전세보증금을 받은 집주인이 그 돈으로 얻었을 이자를 임대료로 보고 세금을 매기는 것입니다. 3주택 이상이고 보증금 합계가 3억원을 넘으면 (보증금 합계 − 3억원) × 60% × 정기예금이자율(2026년 귀속 3.1%)이 수입이 됩니다. 2026년 귀속부터는 두 채 모두 기준시가 12억원을 넘는 2주택자의 보증금 합계가 12억원을 넘어도 대상입니다. 기준시가 12억원 이하인 집은 이때 주택 수에서 빠져, 한 채만 고가주택인 2주택자는 대상이 아닙니다.", "전용 40㎡ 이하이면서 기준시가 2억원 이하인 소형주택은 2026년까지 간주임대료 주택 수에서 빠집니다."]),
        ("분리과세와 종합과세는 무엇이 다른가요?", ["주택임대 총수입이 연 2,000만원 이하면 다른 소득과 합치지 않고 14%로 따로 내는 분리과세와, 다른 소득과 합쳐 내는 종합과세 중 고를 수 있습니다. 2,000만원을 넘으면 종합과세만 됩니다. 다른 소득이 적으면 종합과세가 더 적을 수 있어 홈택스에서 둘 다 계산해 보고 고르세요."]),
        ("등록임대주택이면 무엇이 다른가요?", ["지자체와 세무서에 모두 임대사업자로 등록하고 임대료 증가율 5% 상한 등을 지키면 필요경비율이 50% 대신 60%, 기본공제가 200만원 대신 400만원입니다. 기본공제는 임대소득을 뺀 다른 종합소득금액이 2,000만원 이하일 때만 받습니다. 소형주택 세액감면은 따로 있습니다."]),
        ("언제 신고하나요?", ["다음 해 5월 1일부터 31일까지 종합소득세와 함께 신고합니다. 사업자등록을 하지 않으면 수입의 0.2% 가산세가 붙을 수 있습니다."]),
    ]
    left = form_open([("two", "2주택·월세 100만"), ("tworeg", "2주택·등록"), ("three", "3주택·보증금 8억"), ("clear", "지우기")]) + \
        select("homes", "보유 주택 수 (부부 합산)", [("1", "1주택"), ("2", "2주택"), ("3", "3주택 이상")]) + \
        check("high", "기준시가 12억원 넘는 고가주택이 있음") + check("highBoth", "2주택이고 두 채 모두 기준시가 12억원 초과") + money("rent", "받는 월세 합계 (월)", "1,000,000") + \
        money("deposit", "받은 보증금 합계", "0", help_="전세·월세 보증금을 모두 더한 금액. 간주임대료에 씁니다") + \
        check("reg", "지자체·세무서 모두 임대사업자 등록") + check("otherLow", "임대소득 말고 다른 종합소득금액 2,000만원 이하 (기본공제)") + form_close("임대소득세 계산")
    right = result_hero("분리과세 세액 (지방소득세 포함)", "out-total", "원", [("총수입금액", "out-revenue", "원"), ("간주임대료", "out-deemed", "원"), ("과세 방식", "out-kind", "")]) + \
        _breakdown("계산 내역", [("연 월세 (과세분)", '<span id="out-rent-income">0</span>원', False), ("간주임대료", '<span id="out-deemed2">0</span>원', False),
                              ("총수입금액", '<span id="out-revenue2">0</span>원', False), ("필요경비 (<span id=\"out-expense-rate\">0</span>%)", '−<span id="out-expense">0</span>원', False),
                              ("기본공제", '−<span id="out-basic">0</span>원', False), ("과세표준", '<span id="out-base">0</span>원', False),
                              ("소득세 (14%)", '<span id="out-tax">0</span>원', False), ("지방소득세", '<span id="out-local">0</span>원', False)],
                   "총수입 2,000만원 이하 분리과세만 계산합니다.")
    guide = prose_section("주택임대소득세 계산 순서", [
        "<ol><li><strong>과세 대상</strong>: 1주택(기준시가 12억원 이하) 월세는 비과세. 2주택 이상 월세는 과세</li><li><strong>간주임대료</strong>: 3주택 이상이고 보증금 합계 3억원 초과(2026년 귀속부터 두 채 모두 기준시가 12억원을 넘는 2주택자는 12억원 초과)면 (보증금 − 3억원) × 60% × 3.1%</li><li><strong>분리과세</strong>(총수입 2,000만원 이하): (총수입 − 필요경비 50% 또는 60% − 기본공제 200만원 또는 400만원) × 14%, 지방소득세 1.4% 별도</li></ol>",
        "<p>2주택자가 한 채를 월세 100만원에 놓으면 1년 수입 1,200만원에서 필요경비 600만원과 기본공제 200만원을 빼 과세표준 400만원, 세금은 지방소득세를 합쳐 61만 6,000원입니다. 같은 집을 임대사업자로 등록했다면 필요경비 720만원과 기본공제 400만원을 빼 12만 3,200원입니다. 3주택자가 보증금 8억원을 받았다면 간주임대료만 930만원이라, 월세 100만원까지 더하면 총수입이 2,130만원으로 2,000만원을 넘어 종합과세 대상이 됩니다.</p>",
        "<h3>반영하지 않는 것</h3><ul><li>종합과세 세액(다른 소득에 따라 달라짐)과 장부 작성 시 실제 경비</li><li>등록 소형주택 세액감면(단기 30%·장기 75% 등), 공동명의 지분별 계산</li><li>간주임대료에서 빼는 보증금 운용 수입이자, 소형주택 주택 수 제외 판정</li></ul>",
        "<p>주택을 여러 채 가지고 있으면 <a href='comprehensive-property-tax.html'>종합부동산세 계산기</a>와 <a href='property-tax.html'>재산세 계산기</a>로 보유세도 함께 보세요. 월세와 보증금을 서로 바꿀 때는 <a href='conversion.html'>전월세 전환율 계산기</a>를 쓸 수 있습니다.</p>",
    ])
    main = hero("Rental Income Tax", "주택임대소득세 계산기", "월세·보증금으로 보는 과세 여부와 분리과세 세액",
                "보유 주택 수와 받는 월세·보증금, 임대사업자 등록 여부를 넣으면 비과세 여부와 간주임대료, 총수입 2,000만원 이하일 때 분리과세(14%) 세액을 참고용으로 계산합니다. 2026년 귀속부터 바뀐 고가주택 2주택 기준을 반영했습니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 종합소득세 (6차, 2026-10)
# 본문 숫자는 같은 계산기(940909 기본값, 혼자)로 뽑은 값. 경비율·세율이 바뀌면 다시 뽑을 것.
def income_tax_page():
    path = "income-tax.html"
    faq = [
        ("3.3%는 무엇인가요?", ["프리랜서·강사·배달 라이더처럼 사업자등록 없이 일하고 받는 돈(사업소득)에서 지급하는 쪽이 소득세 3%와 지방소득세 0.3%를 미리 떼는 것입니다. 1년 수입을 모아 다음 해 5월 종합소득세 신고로 실제 세금을 다시 계산하고, 미리 낸 세금이 더 많으면 돌려받습니다."]),
        ("단순경비율은 누가 쓰나요?", ["장부 없이 수입에 업종별 경비율을 곱해 경비를 인정받는 방식입니다. 인적용역 사업자는 직전 해 수입이 3,600만원 미만이면 쓸 수 있고, 일을 처음 시작한 해는 그해 수입이 7,500만원 미만이면 됩니다.",
                                       "경비율은 업종코드마다 다르고 해마다 3월에 고시됩니다. 홈택스의 기준·단순경비율 조회에서 내 업종코드를 찾아 넣으세요. 기본값 64.1%(4,000만원 초과분 49.7%)는 940909(기타자영업) 2025년 귀속 고시값입니다(2024년 귀속과 같음)."]),
        ("직전 해 수입이 3,600만원을 넘었으면요?", ["단순경비율 대신 기준경비율 대상입니다. 매입비·임차료·인건비처럼 증빙이 있는 주요경비 외에는 수입의 10%대만 경비로 인정돼 같은 수입에도 세금이 크게 늘 수 있습니다. 이 계산기는 기준경비율 계산을 하지 않으니, 장부로 정리한 실제 경비를 「실제 경비」 칸에 넣어 비교해 보세요."]),
        ("직장도 다니면서 부업을 했으면요?", ["근로소득과 사업소득을 합쳐 세율을 매기므로 이 계산기보다 세금이 많아지는 경우가 대부분입니다. 이 계산기는 사업소득만 있는 사람을 기준으로 합니다. 연말정산한 근로소득은 <a href='year-end-tax.html'>연말정산 환급액 계산기</a>로 따로 보세요."]),
        ("언제 신고하고 언제 돌려받나요?", ["2026년 수입은 2027년 5월 1일부터 31일까지 홈택스나 손택스로 신고합니다. 단순경비율 대상자는 국세청이 미리 채워 둔 신고서로 간단히 낼 수 있습니다. 환급금은 보통 6월 말에서 7월 사이에 들어옵니다.", "기한을 놓쳤어도 5년 안에는 기한 후 신고나 경정청구로 돌려받을 수 있습니다."]),
    ]
    simple = f'''            <div id="simple-fields">
{num("rateBase", "단순경비율 (기본율)", "64.1", "%", step="0.1", max_="100", help_="홈택스 기준·단순경비율 조회에서 업종코드로 확인. 940909 기타자영업 64.1%")}
{num("rateOver", "4,000만원 초과분 경비율 (초과율)", "49.7", "%", step="0.1", max_="100")}
            </div>'''
    book = f'''            <div id="book-fields" hidden>
{money("expense", "실제 경비 (1년)", "0", help_="장부로 정리한 필요경비. 지역가입자 건강보험료도 여기에 넣습니다")}
            </div>'''
    left = form_open([("r1", "수입 1천만"), ("r3", "수입 3천만"), ("r5", "수입 5천만"), ("clear", "지우기")]) + \
        money("revenue", "1년 수입 (3.3% 떼기 전)", "30,000,000", help_="지급명세서·홈택스 「지급명세서 등 제출 내역」의 지급액 합계") + \
        select("method", "경비 계산 방법", [("simple", "단순경비율 (장부 없이)"), ("book", "실제 경비 (장부)")]) + simple + "\n" + book + "\n" + \
        num("family", "기본공제 인원 (본인 포함)", "1", "명", step="1", min_="1", help_="연 소득 100만원 이하 배우자·부모(60세 이상)·자녀(20세 이하)") + \
        num("kids8", "그중 8세 이상 자녀", "0", "명", step="1") + \
        _group("국민연금·연금저축 (선택)", money("pension", "국민연금 보험료 (1년, 지역가입자)", "0") + money("saving", "연금저축 납입액", "0") + money("irp", "IRP 납입액", "0") +
               money("paid", "기납부세액 (선택)", "0", help_="이미 뗀 소득세(3%분) 합계. 비우면 수입의 3%로 계산합니다")) + form_close("종합소득세 계산")
    right = result_hero("5월 신고 때 돌려받는 돈", "out-total", "원", [("결정세액", "out-tax", "원"), ("기납부세액", "out-paid", "원"), ("지방소득세", "out-local", "원")], kicker_id="out-kicker") + \
        _breakdown("계산 내역", [("수입금액", '<span id="out-revenue">0</span>원', False), ("필요경비 (수입의 <span id=\"out-expense-rate\">0</span>%)", '−<span id="out-expense">0</span>원', False),
                              ("사업소득금액", '<span id="out-income">0</span>원', False), ("기본공제", '−<span id="out-personal">0</span>원', False),
                              ("국민연금 보험료", '−<span id="out-pension-ins">0</span>원', False), ("과세표준", '<span id="out-base">0</span>원', False),
                              ("산출세액 (6~45%)", '<span id="out-computed">0</span>원', False), ("자녀세액공제", '−<span id="out-c-child">0</span>원', False),
                              ("연금계좌 세액공제", '−<span id="out-c-pension">0</span>원', False), ("표준세액공제", '−<span id="out-c-standard">0</span>원', False),
                              ("결정세액", '<span id="out-tax2">0</span>원', True), ("기납부세액 (소득세 3%)", '<span id="out-paid2">0</span>원', False),
                              ("지방소득세: 낼 금액 / 이미 낸 금액", '<span id="out-local2">0</span> / <span id="out-paid-local">0</span>원', False)],
                   "참고용 추정이며 실제 세액은 홈택스 신고 결과에 따릅니다.")
    guide = prose_section("종합소득세 계산 순서", [
        "<ol><li><strong>사업소득금액</strong> = 1년 수입 − 필요경비(단순경비율이면 수입 × 경비율)</li><li><strong>과세표준</strong> = 사업소득금액 − 기본공제(1인당 150만원) − 국민연금 보험료</li><li><strong>산출세액</strong> = 과세표준 × 세율(6~45%)</li><li><strong>결정세액</strong> = 산출세액 − 자녀·연금계좌 세액공제 − 표준세액공제 7만원</li><li><strong>환급액</strong> = (미리 뗀 3% − 결정세액) × 1.1(지방소득세)</li></ol>",
        "<p>다른 소득 없이 3.3%를 떼고 1년에 3,000만원을 받은 사람이 단순경비율 64.1%로 신고하면 경비 1,923만원, 사업소득금액 1,077만원, 과세표준 927만원입니다. 결정세액은 48만 6,200원이고 미리 뗀 세금이 90만원(지방소득세 포함 99만원)이라 45만 5,180원을 돌려받습니다. 같은 수입이라도 실제 경비 500만원으로 장부 신고를 하면 결정세액이 219만 5,000원이 되어 오히려 142만 4,500원을 더 냅니다.</p>",
        "<h3>반영하지 않는 것</h3><ul><li>기준경비율과 비교과세, 기장세액공제·무기장가산세</li><li>노란우산공제 소득공제, 보험료·의료비·교육비·기부금(근로소득자만 받는 공제가 많음)</li><li>근로·연금·금융소득 등 다른 종합소득의 합산, 청년 창업 등 세액감면</li><li>8.8%를 떼는 기타소득(일시적인 강연료·원고료 등)</li></ul>",
        "<p>수입별 환급액과 신고 방법은 <a href='guide-freelancer-refund.html'>프리랜서 3.3% 환급 글</a>에 정리했습니다. 연금저축·IRP 공제만 따로 보려면 <a href='pension-tax-credit.html'>연금저축·IRP 세액공제 계산기</a>를 쓰세요.</p>",
    ])
    main = hero("Income Tax", "종합소득세 계산기", "3.3% 떼고 받은 수입, 5월에 얼마나 돌려받나",
                "프리랜서·강사·배달 라이더처럼 3.3%를 떼고 받은 1년 수입과 경비 계산 방법, 부양가족, 국민연금·연금저축을 넣으면 2026년 귀속 기준 결정세액을 계산하고 미리 뗀 세금과 비교해 5월 신고 때 돌려받거나 더 낼 금액을 참고용으로 추정합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 땅값 몇 배 (7차 시안, 2026-11)
# 지역 지가지수(한국부동산원)는 tools/data/land_index.json에 정리해 두고, 빌드가 지역 목록(select)과 js/land-index-data.js를 만든다.
# 자료가 없으면 지역 고르기는 「자료 준비 중」으로 나오고 공시지가 직접 입력만 쓸 수 있다.
LAND_INDEX_FILE = os.environ.get("LAND_INDEX_FILE") or os.path.join(ROOT, "tools", "data", "land_index.json")
# 아파트값 몇 배: 한국부동산원 아파트 매매가격지수(tools/data/apt_index.json → js/apt-index-data.js). 시안을 볼 때만 APT_INDEX_FILE로 가짜 자료
APT_INDEX_FILE = os.environ.get("APT_INDEX_FILE") or os.path.join(ROOT, "tools", "data", "apt_index.json")

def _load_index(path):
    return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else None

def land_index(): return _load_index(LAND_INDEX_FILE)
def apt_index(): return _load_index(APT_INDEX_FILE)

def _index_js(d, var, src):
    head = f"/* 생성 파일 — tools/data/{src}에서 build.py가 만든다. 손으로 고치지 말 것 */\n"
    if not d: return head + f"window.{var} = null;\n"
    m = d["meta"]
    data = {"source": m["source"], "base": m["base"], "latest": m["latest"], "latestYear": m.get("latest_year"), "latestMonth": m.get("latest_month"),
            "cpi": d.get("cpi"), "regions": {r["key"]: r["series"] for r in d["regions"]}}
    if any("avg" in r for r in d["regions"]):     # 지역 평균 매매가(원). 아파트만 있다 — 지역을 고르면 「지금 시세」에 넣어 둔다
        data["avg"] = {r["key"]: r["avg"] for r in d["regions"] if r.get("avg")}
        data["avgM2"] = {r["key"]: r["avg_m2"] for r in d["regions"] if r.get("avg_m2")}   # ㎡당 평균 매매가(원)
        data["avgLabel"] = m.get("avg_label", "")
    return head + f"window.{var} = " + json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + ";\n"

def land_index_js(): return _index_js(land_index(), "LAND_INDEX", "land_index.json")
def apt_index_js(): return _index_js(apt_index(), "APT_INDEX", "apt_index.json")

def _year_options(d, first=None, fallback_first=1987):
    """연도 드롭다운의 처음 목록(전체 연도). 지역을 고르면 js가 그 지역 자료가 있는 해로 줄인다.
    first를 주면 자료와 상관없이 그해부터(직접 입력에서 자료보다 이른 해도 고를 수 있게).
    d는 그 계산기의 자료(없으면 None). 다른 계산기 자료로 대신 채우지 않는다 — 아파트 자료가 없을 때
    땅값 지역 목록이 아파트 계산기에 들어가 고를 수는 있는데 계산이 안 되던 일이 있었다(2026-11)."""
    if first is None:
        first = min(int(y) for r in d["regions"] for y in r["series"]) if d else fallback_first
    last = d["meta"]["latest_year"] if d else 2026
    return [(str(y), f"{y}년") for y in range(first, last + 1)]

def _region_select(d, help_="시·군·구 평균이라 내 땅의 공시지가 배수와는 다를 수 있습니다"):
    if not d:
        return '''              <div class="field">
                <label for="region">지역</label>
                <select id="region" disabled><option value="">지역 자료 준비 중</option></select>
              </div>'''
    opts, group = ['<option value="">지역을 고르세요</option>'], None
    for r in d["regions"]:
        if r["sido"] != group:
            if group: opts.append("</optgroup>")
            group = r["sido"]
            if group: opts.append(f'<optgroup label="{group}">')
        opts.append(f'<option value="{r["key"]}">{r["key"]}</option>')   # 고른 뒤에도 시·도가 보이게 전체 이름으로
    if group: opts.append("</optgroup>")
    return f'''              <div class="field">
                <label for="region">지역</label>
                <select id="region">{"".join(opts)}</select>
                <p class="field-help">{d["meta"]["source"]}. {help_}</p>
              </div>'''

# 「그때 그 땅값」 쇼츠에서 넘어오는 사람용. 예시는 특정 동네처럼 보이지 않는 값(100만원 → 2,000만원, 1990→2026).
def land_multiple_page():
    path = "land-multiple.html"
    faq = [
        ("지역 고르기는 무엇으로 계산하나요?", ["한국부동산원이 매달 조사해 내는 시·군·구별 지가지수입니다. 지역 안의 표본 땅값 변동을 평균한 지수라, 같은 지역이라도 내 땅의 공시지가가 몇 배가 됐는지와는 다를 수 있습니다.",
                                               "해마다 12월 지수로 비교하고, 올해는 가장 최근 달 지수를 씁니다. 내 땅을 정확히 보려면 「공시지가 직접 입력」에 그 땅의 개별공시지가를 넣으세요."]),
        ("공시지가는 어디서 찾나요?", ["부동산 공시가격 알리미(realtyprice.kr)에서 개별공시지가를 고르고 땅의 주소(지번)를 넣으면 연도별 공시지가가 나옵니다. 1㎡당 금액이니 그대로 넣으면 됩니다.", "개별공시지가는 1990년부터 있습니다. 오래된 연도가 안 보이면 땅이 있는 시·군·구청에 문의하세요."]),
        ("공시지가와 시세는 왜 다른가요?", ["공시지가는 정부가 해마다 1월 1일 기준으로 정해 세금과 부담금의 기준으로 쓰는 가격입니다. 실제 거래 가격(시세)을 얼마나 반영하는지(현실화율)가 해마다, 지역마다 달라 공시지가 배수와 시세 배수는 다를 수 있습니다."]),
        ("개별공시지가와 표준지공시지가는 뭐가 다른가요?", ["표준지공시지가는 국토교통부가 전국에서 대표로 고른 땅에 매기는 가격이고, 개별공시지가는 그 표준지를 바탕으로 시·군·구가 모든 필지에 매기는 가격입니다. 내 땅의 값을 보려면 개별공시지가를 쓰세요."]),
        ("평당 가격은 어떻게 환산하나요?", ["1평은 400/121㎡, 약 3.3058㎡입니다. 1㎡당 공시지가에 3.3058을 곱하면 평당 공시지가입니다. 넓이 환산은 <a href='area.html'>평수 변환기</a>에서도 할 수 있습니다."]),
        ("물가 비교는 무엇을 기준으로 하나요?", ["통계청(지금 국가데이터처) 소비자물가지수 연간 총지수(2020=100)입니다. 2026년 12월 18일 기준연도가 2025=100으로 바뀌었지만 두 해를 나눈 배수는 거의 같습니다. 같은 기간 물가가 몇 배 올랐는지 구하고, 땅값 배수를 그 값으로 나눠 물가를 뺀 배수를 보여 줍니다. 1990~2025년 연간값이 있고, 올해 연간값은 12월 지수와 함께 연말·연초에 나옵니다."]),
        ("지역 고르기에서도 1㎡당 금액을 볼 수 있나요?", ["지가지수는 가격이 아니라 변동 비율이라, 지수만으로는 그 지역 땅이 1㎡당 얼마인지 알 수 없습니다. 「지금 1㎡당 가격」에 내 땅의 지금 공시지가나 시세를 넣으면 같은 지역 지수 비율로 그때 가격을 거꾸로 추정해, 1㎡당·평당 얼마에서 얼마로 올랐는지 보여 줍니다.",
                                                    "예를 들어 서울 강남구에서 지금 1㎡당 1,000만원인 땅은 지수 비율로 보면 1990년에 약 394만원이었던 셈입니다. 지역 평균 변동을 적용한 추정이라 그 땅의 실제 그때 가격과는 다를 수 있습니다."]),
        ("영상이나 기사에서 본 배수와 왜 다른가요?", ["영상·기사는 대개 특정 땅 한 필지의 공시지가를 비교하고, 지역 고르기는 그 지역 땅값의 평균 변동(지가지수)을 씁니다. 개발로 쓰임새가 바뀐 땅은 지역 평균보다 훨씬 크게 오르고, 공시지가는 시세를 반영하는 비율도 해마다 달라 왔기 때문에 같은 동네라도 두 숫자가 크게 다를 수 있습니다.",
                                                   "어느 해부터 비교하느냐도 큰 차이를 냅니다. 1980년대 말에는 땅값이 짧은 기간에 크게 올라, 같은 지역도 1987년부터 보느냐 1990년부터 보느냐에 따라 배수가 몇 배씩 달라집니다."]),
    ]
    left = form_open([("ex", "예시: 100만 → 2,000만"), ("clear", "지우기")]) + \
        seg("mode", "계산 방식", [("region", "지역 고르기"), ("direct", "공시지가 직접 입력")]) + \
        '\n            <div id="region-fields">\n' + _region_select(land_index()) + '\n' + \
        money("regionPrice", "지금 1㎡당 가격 (선택)", "10,000,000", unit="원/㎡", help_="내 땅의 지금 공시지가나 시세(1㎡당)를 넣으면 지역 지수 비율로 그때 가격을 추정해 1㎡당·평당 얼마에서 얼마로 올랐는지 보여 줍니다") + \
        '\n            </div>\n            <div id="direct-fields" hidden>\n' + \
        money("priceThen", "그때 공시지가 (1㎡당)", "1,000,000", unit="원/㎡", help_="부동산 공시가격 알리미의 개별공시지가") + \
        money("priceNow", "지금 공시지가 (1㎡당)", "20,000,000", unit="원/㎡") + \
        num("area", "면적 (선택)", "", "", step="0.01", help_="넣으면 땅 전체 공시가격이 얼마에서 얼마로 바뀌었는지 보여 줍니다") + \
        seg("areaUnit", "면적 단위", [("m2", "㎡"), ("py", "평")]) + '\n            </div>\n' + \
        select("yearThen", "그때 연도", _year_options(land_index())) + select("yearNow", "지금 연도", _year_options(land_index()), help_="지역을 고르면 그 지역 자료가 있는 해만 나옵니다") + \
        form_close("몇 배인지 계산")
    right = result_hero("땅값 지수가 몇 배가 됐나", "out-big", "배", [("연평균 상승률", "out-cagr", "%"), ("기간", "out-years", ""),
                                                     ('<span id="out-s3-label">지금 지가지수</span>', "out-s3", '<span id="out-s3-unit"></span>')], kicker_id="out-kicker") + \
        f'''
        <section class="card">
          <h2>계산 내역</h2>
          <div class="table-wrap"><table class="tbl"><tbody id="region-rows">
            <tr><th scope="row">지역</th><td><span id="out-region-name">—</span></td></tr>
            <tr><th scope="row">그때 지가지수</th><td><span id="out-idx-then">—</span></td></tr>
            <tr><th scope="row">지금 지가지수</th><td><span id="out-idx-now">—</span></td></tr>
            <tr><th scope="row">지수 기준</th><td><span id="out-idx-base">—</span></td></tr>
          </tbody><tbody id="region-price-rows" hidden>
            <tr><th scope="row">그때 1㎡당 (추정)</th><td><span id="out-rp-then-m2">—</span></td></tr>
            <tr><th scope="row">그때 평당 (추정)</th><td><span id="out-rp-then-py">—</span></td></tr>
            <tr><th scope="row">지금 1㎡당</th><td><span id="out-rp-now-m2">—</span></td></tr>
            <tr><th scope="row">지금 평당</th><td><span id="out-rp-now-py">—</span></td></tr>
            <tr><th scope="row">평당 오른 금액</th><td><span id="out-rp-diff-py">—</span></td></tr>
          </tbody><tbody id="direct-rows" hidden>
            <tr><th scope="row">그때 1㎡당</th><td><span id="out-then-m2">0</span>원</td></tr>
            <tr><th scope="row">그때 평당</th><td><span id="out-then-py">0</span>원</td></tr>
            <tr><th scope="row">지금 1㎡당</th><td><span id="out-now-m2">0</span>원</td></tr>
            <tr><th scope="row">지금 평당</th><td><span id="out-now-py">0</span>원</td></tr>
          </tbody><tbody id="area-rows" hidden>
            <tr><th scope="row">면적</th><td><span id="out-area-m2">0</span>㎡</td></tr>
            <tr><th scope="row">땅 전체: 그때</th><td><span id="out-total-then">0</span>원</td></tr>
            <tr><th scope="row">땅 전체: 지금</th><td><span id="out-total-now">0</span>원</td></tr>
            <tr><th scope="row">늘어난 금액</th><td><span id="out-total-diff">0</span>원</td></tr>
          </tbody><tbody>
            <tr><th scope="row">같은 기간 물가</th><td><span id="out-cpi">—</span></td></tr>
            <tr class="total"><th scope="row">물가를 뺀 배수</th><td><span id="out-real">—</span></td></tr>
          </tbody></table></div>
          <p class="result-note" id="out-cpi-note"></p>
          <p class="result-note"><span id="rules-date"></span>. 본 계산기는 참고용이며 금융·세무·법률 자문이 아닙니다.</p>
        </section>'''
    guide = prose_section("계산 방법과 공시지가 찾는 법", [
        "<p>두 가지로 계산할 수 있습니다. <strong>지역 고르기</strong>는 한국부동산원 시·군·구별 지가지수(지역 평균)로, <strong>공시지가 직접 입력</strong>은 같은 땅의 개별공시지가로 비교합니다. 공시지가는 시세가 아닙니다.</p>",
        "<ul><li><strong>몇 배</strong> = 지금 값 ÷ 그때 값 (지가지수 또는 공시지가)</li><li><strong>연평균 상승률</strong> = 몇 배 ^ (1 ÷ 기간) − 1. 해마다 같은 비율로 올랐다고 볼 때의 비율입니다</li><li><strong>평당 공시지가</strong> = 1㎡당 공시지가 × 3.3058</li><li><strong>물가를 뺀 배수</strong> = 몇 배 ÷ 같은 기간 소비자물가 배수</li></ul>",
        "<p>예를 들어 1990년 1㎡당 100만원이던 땅이 2026년 2,000만원이면 36년 동안 20배, 연평균 약 8.7%씩 오른 셈입니다. 같은 20배라도 20년 만이면 연평균 약 16.2%입니다. 기간이 길수록 같은 배수의 연평균 상승률은 낮아집니다.</p>",
        "<h3>공시지가 찾는 법</h3>",
        "<ol><li>부동산 공시가격 알리미(realtyprice.kr)에 들어갑니다</li><li>개별공시지가를 고르고 땅의 주소(지번)를 넣습니다</li><li>연도별 공시지가(1㎡당)가 나오면 비교할 두 해의 값을 계산기에 넣습니다</li></ol>",
        "<h3>알아둘 것</h3>",
        "<ul><li>공시지가는 시세를 반영하는 비율(현실화율)이 해마다, 지역마다 달라 공시지가 배수와 실제 땅값 배수는 다를 수 있습니다</li><li>땅이 나뉘거나 합쳐졌거나 지목·용도지역이 바뀌었다면 같은 땅으로 비교하기 어렵습니다</li><li>세금, 거래 비용, 그동안의 보유 비용은 반영하지 않습니다</li><li>물가 비교는 통계청 소비자물가지수 연간 총지수(2020=100)를 씁니다(1990~2025년)</li></ul>",
        "<h3>지역 지수와 내 땅의 공시지가 배수</h3>",
        "<p>지역 고르기로 보면 1990년부터 2026년 10월까지 전국 지가지수는 1.94배, 서울 강남구는 2.54배입니다. 특정 땅의 공시지가는 같은 기간 이보다 훨씬 크게 오른 경우가 많습니다. 지가지수는 지역 안 여러 땅의 평균 변동이고, 논밭이 도시로 바뀐 땅처럼 개발된 곳은 평균보다 크게 오르며, 공시지가는 시세를 반영하는 비율도 해마다 달라 왔기 때문입니다.</p>",
        "<p>출발 연도도 숫자를 크게 바꿉니다. 서울 강남구를 1987년부터 보면 7.07배인데, 1990년부터 보면 2.54배입니다. 1987~1990년 사이 땅값이 짧은 기간에 크게 올랐기 때문입니다. 어느 숫자가 맞다기보다 무엇을 기준으로 언제부터 셌는지가 다릅니다.</p>",
        "<p>아파트값은 <a href='apartment-multiple.html'>아파트값 몇 배 계산기</a>에서 지역 아파트 매매가격지수나 산 가격과 지금 시세로 따로 볼 수 있습니다.</p>",
        "<p>본 계산기는 참고용이며 금융·세무·법률 자문이 아닙니다. 특정 지역이나 투자를 권하지 않습니다.</p>",
    ])
    main = hero("Land · Price Index", "땅값 몇 배 계산기", "우리 동네 땅값은 그때보다 몇 배가 됐나",
                "지역과 연도를 고르면 한국부동산원 지가지수로 그 지역 땅값이 몇 배가 됐는지와 연평균 상승률을 계산합니다. 내 땅의 개별공시지가(1㎡당)를 직접 넣으면 같은 땅의 공시지가 배수와 평당 가격, 면적별 총액 변화도 볼 수 있습니다. 지역 지수는 평균이고, 공시지가는 시세가 아닙니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

# ============================================================ 아파트값 몇 배 (8차, 2026-11)
# 땅값 몇 배의 짝. 지역 고르기는 한국부동산원 시·군·구별 아파트 매매가격지수(월간, 12월 값), 직접 입력은 그때 산 가격과 지금 시세.
# 직접 입력에서 지역을 고르면 같은 기간 지역 평균 배수와 나란히 보여 준다. 직접 입력은 지수 자료보다 이른 해도 고를 수 있다.
APT_DIRECT_FIRST = 1986

def apartment_multiple_page():
    path = "apartment-multiple.html"
    d = apt_index()
    faq = [
        ("지역 고르기는 무엇으로 계산하나요?", ["한국부동산원 전국주택가격동향조사의 시·군·구별 아파트 매매가격지수(월간)입니다. 지역 안 표본 아파트들의 시세 변동을 평균한 지수라, 같은 지역이라도 우리 아파트가 몇 배가 됐는지와는 다를 수 있습니다.",
                                               "해마다 12월 지수로 비교하고, 올해는 가장 최근 달 지수를 씁니다. 우리 집을 정확히 보려면 「매매가 직접 입력」에 산 가격과 지금 시세를 넣으세요."]),
        ("지금 시세를 넣으면 그때 시세는 어떻게 나오나요?", ["매매가격지수는 가격이 아니라 변동 비율이라, 지수만으로는 아파트가 얼마였는지 알 수 없습니다. 「지금 시세」를 넣으면 지금 시세 × (그때 지수 ÷ 지금 지수)로 그때 시세를 거꾸로 추정합니다.",
                                                         "지역을 고르면 「지금 시세」에 한국부동산원이 조사한 그 지역 아파트 평균 매매가를 먼저 넣어 둡니다. 이때 결과는 그 지역 평균 아파트가 얼마에서 얼마로 올랐는지에 대한 추정이고, 우리 집 시세로 바꿔 넣으면 우리 집 기준으로 다시 계산합니다.",
                                                         "지역 평균 변동을 적용한 추정이라, 그 단지의 실제 그때 거래가와는 다를 수 있습니다. 실제 거래가는 국토교통부 실거래가 공개시스템에서 단지별로 볼 수 있습니다(2006년부터)."]),
        ("우리 아파트 배수가 지역 평균과 왜 다른가요?", ["단지의 입지, 면적, 층, 재건축 기대감 같은 사정에 따라 같은 지역 안에서도 오른 정도가 크게 다릅니다. 지역 지수는 그 차이를 평균한 값이라, 평균보다 많이 오른 단지도 덜 오른 단지도 있습니다.",
                                                      "「매매가 직접 입력」에서 지역을 함께 고르면 우리 집 배수와 같은 기간 지역 평균 배수를 나란히 볼 수 있습니다."]),
        ("평균 매매가로 보면 훨씬 많이 올랐는데 왜 배수가 작나요?", ["한국부동산원이 발표하는 전국 아파트 평균 매매가는 2012년 12월 2억 5,146만원에서 2026년 11월 5억 2,631만원으로 약 2.09배인데, 같은 기간 매매가격지수는 1.23배입니다. 평균 매매가는 비싼 새 아파트가 늘거나 조사 표본이 바뀌면 같이 오르고, 매매가격지수는 같은 표본 아파트의 가격 변동을 이어 붙인 값이라서입니다.",
                                                           "한국부동산원도 평균가격은 가격 변동률을 계산하는 데 쓰지 말고 같은 달 지역 사이의 가격 수준을 비교하는 데 쓰라고 안내합니다. 이 계산기는 매매가격지수로 배수를 계산하고, 평균 매매가는 지금 시세 칸의 기본값으로만 씁니다. 조사 방식이 달라 KB국민은행 시세 지수나 실거래가격지수와도 숫자가 다를 수 있습니다."]),
        ("연평균 상승률은 무슨 뜻인가요?", ["몇 배를 기간으로 나눠, 해마다 같은 비율로 올랐다고 볼 때의 비율입니다. 같은 3배라도 10년 만이면 연평균 약 11.6%, 20년 만이면 약 5.6%입니다. 실제로는 오른 해와 내린 해가 섞여 있습니다."]),
        ("물가 비교는 무엇을 기준으로 하나요?", ["통계청(지금 국가데이터처) 소비자물가지수 연간 총지수(2020=100)입니다. 2026년 12월 18일 기준연도가 2025=100으로 바뀌었지만 두 해를 나눈 배수는 거의 같습니다. 같은 기간 물가가 몇 배 올랐는지 구하고, 아파트값 배수를 그 값으로 나눠 물가를 뺀 배수를 보여 줍니다. 1990~2025년 연간값이 있고, 올해 연간값은 12월 지수와 함께 연말·연초에 나옵니다."]),
        ("세금이나 대출 이자도 반영하나요?", ["반영하지 않습니다. 사고팔 때의 취득세·양도소득세, 중개보수, 보유하는 동안의 재산세·대출 이자는 빠져 있어 실제로 손에 남는 돈과는 다릅니다. 팔 때 세금은 <a href='capital-gains-tax.html'>양도소득세 계산기</a>, 사는 것과 전월세를 비교하려면 <a href='buy-vs-rent.html'>매매 vs 전월세 계산기</a>를 쓰세요."]),
    ]
    left = form_open([("ex", "예시: 3억 → 9억"), ("clear", "지우기")]) + \
        seg("mode", "계산 방식", [("region", "지역 고르기"), ("direct", "매매가 직접 입력")]) + '\n' + \
        _region_select(d, "시·군·구 평균이라 우리 아파트 시세 변동과는 다를 수 있습니다. 매매가 직접 입력에서 고르면 같은 기간 지역 평균과 비교합니다") + \
        '\n            <div id="region-fields">\n' + \
        money("regionPrice", "지금 시세", "800,000,000", help_='<span id="region-price-help">지역을 고르면 그 지역 아파트 평균 매매가가 들어갑니다. 우리 집 시세로 바꿔 넣으면 지역 지수 비율로 그때 시세를 추정합니다</span>') + \
        '\n            </div>\n            <div id="direct-fields" hidden>\n' + \
        money("priceThen", "그때 산 가격", "300,000,000", help_="매매 계약서의 매매가격") + \
        money("priceNow", "지금 시세", "900,000,000", help_="최근 같은 단지·같은 면적의 실거래가나 시세") + '\n            </div>\n' + \
        select("yearThen", "그때 연도", _year_options(d, first=APT_DIRECT_FIRST)) + \
        select("yearNow", "지금 연도", _year_options(d, first=APT_DIRECT_FIRST), help_="지역 고르기에서는 그 지역 자료가 있는 해만 나옵니다") + \
        form_close("몇 배인지 계산")
    right = result_hero("아파트값이 몇 배가 됐나", "out-big", "배", [("연평균 상승률", "out-cagr", "%"), ("기간", "out-years", ""),
                                                    ('<span id="out-s3-label">지금 매매지수</span>', "out-s3", "")], kicker_id="out-kicker").replace('class="card result-hero"', 'class="card result-hero wide-s3"', 1) + \
        '''
        <section class="card">
          <h2>계산 내역</h2>
          <div class="table-wrap"><table class="tbl"><tbody id="region-rows">
            <tr><th scope="row">지역</th><td><span id="out-region-name">—</span></td></tr>
            <tr><th scope="row">그때 매매지수</th><td><span id="out-idx-then">—</span></td></tr>
            <tr><th scope="row">지금 매매지수</th><td><span id="out-idx-now">—</span></td></tr>
            <tr><th scope="row">지수 기준</th><td><span id="out-idx-base">—</span></td></tr>
            <tr id="avg-py-row" hidden><th scope="row">평당 평균 매매가</th><td><span id="out-avg-py">—</span></td></tr>
          </tbody><tbody id="region-price-rows" hidden>
            <tr><th scope="row" id="out-rp-then-label">그때 시세 (추정)</th><td><span id="out-rp-then">—</span></td></tr>
            <tr><th scope="row" id="out-rp-now-label">지금 시세</th><td><span id="out-rp-now">—</span></td></tr>
            <tr><th scope="row">오른 금액</th><td><span id="out-rp-diff">—</span></td></tr>
          </tbody><tbody id="direct-rows" hidden>
            <tr><th scope="row">그때 산 가격</th><td><span id="out-then">—</span></td></tr>
            <tr><th scope="row">지금 시세</th><td><span id="out-now">—</span></td></tr>
            <tr><th scope="row">오른 금액</th><td><span id="out-diff">—</span></td></tr>
            <tr id="cmp-row" hidden><th scope="row">같은 기간 지역 평균</th><td><span id="out-cmp">—</span></td></tr>
          </tbody><tbody>
            <tr><th scope="row">같은 기간 물가</th><td><span id="out-cpi">—</span></td></tr>
            <tr class="total"><th scope="row">물가를 뺀 배수</th><td><span id="out-real">—</span></td></tr>
          </tbody></table></div>
          <p class="result-note" id="out-cmp-note" hidden></p>
          <p class="result-note" id="out-cpi-note"></p>
          <p class="result-note"><span id="rules-date"></span>. 본 계산기는 참고용이며 금융·세무·법률 자문이 아닙니다.</p>
        </section>'''
    guide = prose_section("계산 방법과 알아둘 것", [
        "<p>두 가지로 계산할 수 있습니다. <strong>지역 고르기</strong>는 한국부동산원 시·군·구별 아파트 매매가격지수(지역 평균)로, <strong>매매가 직접 입력</strong>은 우리 집을 산 가격과 지금 시세로 비교합니다.</p>",
        "<ul><li><strong>몇 배</strong> = 지금 값 ÷ 그때 값 (매매가격지수 또는 매매가)</li><li><strong>연평균 상승률</strong> = 몇 배 ^ (1 ÷ 기간) − 1. 해마다 같은 비율로 올랐다고 볼 때의 비율입니다</li><li><strong>그때 시세 (추정)</strong> = 지금 시세 × 그때 지수 ÷ 지금 지수</li><li><strong>물가를 뺀 배수</strong> = 몇 배 ÷ 같은 기간 소비자물가 배수</li></ul>",
        "<p>예를 들어 2006년에 3억원에 산 아파트가 2026년 9억원이면 20년 동안 3배, 연평균 약 5.6%씩 오른 셈입니다. 같은 3배라도 10년 만이면 연평균 약 11.6%입니다. 기간이 길수록 같은 배수의 연평균 상승률은 낮아집니다.</p>",
        "<h3>알아둘 것</h3>",
        "<ul><li>지역 지수는 표본 아파트들의 평균 변동이라 단지마다 오른 정도가 다릅니다</li><li>오래된 아파트는 시간이 지나며 낡는 만큼의 변화도 시세에 섞여 있습니다. 같은 아파트를 오래 보유하면 새 아파트 시세와 다르게 움직일 수 있습니다</li><li>취득세·양도소득세·중개보수, 보유하는 동안의 재산세와 대출 이자는 반영하지 않습니다</li><li>물가 비교는 통계청 소비자물가지수 연간 총지수(2020=100)를 씁니다(1990~2025년)</li></ul>",
        "<h3>지역 지수로 본 배수</h3>",
        "<p>지역 고르기로 보면 2006년 12월부터 2026년 11월까지 전국 아파트 매매가격지수는 1.48배(연평균 1.99%), 서울 전체는 1.7배입니다. 자료가 시작되는 2003년 12월부터 보면 전국 1.77배, 서울 전체 2.25배입니다. 같은 지역이라도 어느 해부터 세느냐에 따라 배수가 크게 달라집니다.</p>",
        "<p>지역을 고르면 「지금 시세」에 그 지역 아파트 평균 매매가(가장 최근 달)가 들어가, 그 가격대 아파트가 지수만큼 움직였다면 그때 얼마였는지 추정합니다. 전국 평균 매매가 5억 2,600만원 수준이면 2006년에는 약 3억 5,500만원이었던 셈입니다. 이것은 지수로 거꾸로 계산한 값이라, 그해 실제로 발표된 평균 매매가와는 다릅니다.</p>",
        "<p>평균 매매가끼리 비교하면 배수가 훨씬 크게 나옵니다. 전국 평균 매매가는 2012년 12월 2억 5,146만원에서 2026년 11월 5억 2,631만원으로 약 2.09배지만, 같은 기간 매매가격지수는 1.23배입니다. 평균 매매가는 새 아파트가 늘거나 조사 표본이 바뀌면 함께 오르기 때문입니다. 한국부동산원도 평균가격은 변동률 계산에 쓰지 말라고 안내해, 이 계산기의 배수는 매매가격지수로 계산합니다.</p>",
        "<p>땅값은 <a href='land-multiple.html'>땅값 몇 배 계산기</a>에서 지역 지가지수나 개별공시지가로 따로 볼 수 있습니다.</p>",
        "<p>본 계산기는 참고용이며 금융·세무·법률 자문이 아닙니다. 특정 지역·단지나 투자를 권하지 않습니다.</p>",
    ])
    main = hero("Apartment · Price Index", "아파트값 몇 배 계산기", "우리 동네 아파트값은 그때보다 몇 배가 됐나",
                "지역과 연도를 고르면 한국부동산원 아파트 매매가격지수로 그 지역 아파트값이 몇 배가 됐는지와 연평균 상승률을 계산합니다. 지금 시세를 넣으면 그때 시세를 추정하고, 산 가격과 지금 시세를 직접 넣으면 우리 집 배수를 지역 평균과 나란히 비교합니다.") + \
        layout(left, right) + INLINE_AD + guide + faq_section(faq) + related(path)
    return main, head_for(path, faq)

TOOLS4_PAGES = {
    "year-end-tax.html": (year_end_tax_page, "js/year-end-tax.js", "예상 환급액"),
    "registration-cost.html": (registration_cost_page, "js/registration-cost.js", "등기비용 합계"),
    "pension-tax-credit.html": (pension_tax_credit_page, "js/pension-tax-credit.js", "세액공제"),
    "parental-leave.html": (parental_leave_page, "js/parental-leave.js", "육아휴직 급여 합계"),
    "annual-leave.html": (annual_leave_page, "js/annual-leave.js", "지금 연차"),
    "rental-income-tax.html": (rental_income_tax_page, "js/rental-income-tax.js", "임대소득세"),
    "income-tax.html": (income_tax_page, "js/income-tax.js", "종합소득세"),
    "land-multiple.html": (land_multiple_page, ["js/land-index-data.js", "js/price-index.js", "js/land-multiple.js"], "몇 배"),
    "apartment-multiple.html": (apartment_multiple_page, ["js/apt-index-data.js", "js/price-index.js", "js/apartment-multiple.js"], "몇 배"),
}
