# 부동산 블로그 운영 안내

블로그 글은 「부동산 블로그」 세션이 씁니다. 그 세션은 이 문서와 `HANDOFF.md`(지금까지 논의한 내용, 쓴 글, 다음 차례)를 먼저 읽습니다.

전국부동산계산기를 꾸준히 알리기 위한 네이버 블로그 계획입니다(2026-11-28 시작).
`tools/`는 사이트 배포에서 빠지므로 이 문서는 사이트에 올라가지 않습니다.

## 왜 블로그인가

- 2026-11 서치콘솔: 검색 대상 185쪽 중 구글 색인 80쪽, 안내 글은 101편 중 18편.
  색인 안 된 87쪽 중 76쪽이 「발견됨 - 현재 색인이 생성되지 않음」(구글이 아직 가져가지 않음)이었다.
  새 사이트라 우선순위가 밀린 것이고, 바깥에서 들어오는 링크가 가장 큰 해결책이다
- 2026-11 네이버 애널리틱스: 검색 유입의 99%가 네이버. 블로그도 네이버에서 시작한다

## 블로그 기본 설정

- **플랫폼**: 네이버 블로그. 구글 쪽 링크가 더 필요해지면 티스토리를 나중에 더한다
- **블로그 이름 후보**: 「숫자로 보는 부동산」, 「계산해 보는 부동산」, 「전국부동산계산기 블로그」
- **소개글**(프로필):
  > 전세·월세, 대출, 집 살 때와 팔 때의 세금을 계산기로 뽑은 숫자로 정리합니다.
  > 전국부동산계산기(https://전국부동산계산기.com)를 만들고 있습니다.
  > 모든 숫자는 참고용이며 특정 상품·지역을 권하지 않습니다.
- **카테고리**: 아래 「시리즈」의 10개 묶음 그대로
- **맨 위 고정 글**: 사이트 소개 한 편(계산기 38개, 회원가입 없음, 입력값을 보내지 않음, 홈 링크)
- 운영자 개인 이름·연락처는 블로그에도 적지 않는다(사이트 문의 메일만)

## 글 쓰는 원칙

1. **사이트 글을 복사하지 않는다.** 네이버는 같은 글이 여러 곳에 있으면 「유사 문서」로 보고 한쪽만 노출한다.
   블로그 글은 새로 쓰고, 핵심 숫자 1~2개와 계산 방법 한 줄만 옮긴 뒤 자세한 표는 사이트 글로 넘긴다
2. **숫자는 사이트 글·계산기와 똑같이.** 조건을 바꾸고 싶으면 계산기로 새로 뽑는다. 글과 계산기가 다른 숫자를 말하면 신뢰가 깨진다
3. **링크는 2~3개**: 관련 안내 글 1편 + 계산기 1개(+ 이어지는 블로그 글). 많으면 광고 글로 보인다
4. **단정하지 않는다.** 「이득」 「무조건」 「꼭 하세요」 대신 「경계는 연 4%」처럼 숫자로. 「참고용 계산」 한 줄을 끝에 둔다
5. **사진**: 계산기의 「이미지 저장」 결과, 또는 그 글의 공유 카드(`https://전국부동산계산기.com/og/<글 파일 이름>.jpg`)를 대표 이미지로 쓴다. 직접 만든 이미지라 유사 문서 걱정이 없다
6. **속도**: 주 2~3편. 한꺼번에 몰아 올리지 않는다
7. **글 초안을 이 공개 저장소에 올리지 않는다.** 깃허브에 같은 글이 먼저 있으면 블로그가 복사본으로 보일 수 있다. 초안은 작업 세션에서 받아 바로 블로그에 올린다

## 한 편의 틀 (1,000~1,500자)

1. 상황 2~3줄 (누가 어떤 고민을 하는지)
2. 계산 방법 2~3줄
3. 핵심 숫자 + 이미지 1장
4. 내 경우에 넣어 보려면 → 계산기 링크, 자세한 표 → 안내 글 링크
5. 다음 편 예고 1줄, 기준일·참고용 1줄
6. 해시태그 5~8개

링크는 한글 주소를 쓰고, 블로그 편집기에서 깨지면 퓨니코드 주소(`https://xn--989anm2s84p8on6teba611m.com/...`)로 바꾼다. 올리기 전 미리보기에서 눌러 본다.

## 시리즈 (48편)

부동산 블로그라 월급·퇴직·저축 글은 넣지 않았다(월세 세액공제만 전세·월세 묶음에). 괄호는 함께 링크할 수 있는 글.

| 묶음 | 편 | 연결할 안내 글 |
|---|---|---|
| A. 보유세 | 1 종부세 고지서 공시가격별 금액 | `guide-jongbuse-threshold` |
| | 2 종부세 나눠 내기·납부유예 | `guide-jongbuse-payment` |
| | 3 재산세 공시가격별 금액 | `guide-property-tax-table` |
| | 4 6월 1일, 잔금일에 따라 누가 내나 | `guide-property-tax` |
| B. 전세·월세 실부담 | 1 전세 vs 월세, 매달 실제로 나가는 돈 | `guide-jeonse-vs-monthly` |
| | 2 보증금 올리고 월세 깎기 | `guide-deposit-vs-rent` |
| | 3 전세대출 끼고 전세 vs 월세 | `guide-jeonse-loan-vs-rent` (`guide-jeonse-loan-interest`) |
| | 4 월세 세액공제, 누가 얼마 받나 | `guide-rent-tax-credit-who` |
| | 5 놓친 월세 공제 5년 안에 돌려받기 | `guide-rent-credit-refund` |
| | 6 2026년 소득 연말정산 달라지는 것 (자녀세액공제 9세·카드 한도) | `guide-year-end-2026-changes` |
| | 7 연말정산 간소화에 안 나오는 것 (월세·안경·교복·학원비) | `guide-year-end-missing-items` |
| | 8 2027년 1월부터 월급에서 더 빠지는 돈 (국민연금 5%) | `guide-salary-2027` |
| | 9 연말정산 일정과 환급 받는 달 | `guide-year-end-schedule` |
| | 10 연말정산에서 놓친 공제, 5년 안에 돌려받기 (경정청구) | `guide-year-end-correction` |
| | 11 주택담보대출 이자 연말정산, 얼마나 돌려받나 | `guide-mortgage-interest-deduction` |
| | 12 2027년에 내는 월세 세액공제 1,400만원 | `guide-rent-tax-credit-2027` |
| | 13 부양가족 소득 기준 300만원, 언제부터 | `guide-dependent-income-limit` |
| | 14 중소기업 취업자 소득세 감면, 청년은 얼마나 줄어드나 (1월 연말정산 전에) | `guide-sme-tax-reduction` |
| C. 전세 안전 | 1 계약 전 등기부에서 볼 세 가지 | `guide-jeonse-registry` |
| | 2 전세가율 몇 %부터 위험한가 | `guide-jeonse-ratio` |
| | 3 전세보증보험 가입이 안 되는 집 | `guide-jeonse-insurance-fail` |
| | 4 이사 후 14일, 전입신고와 확정일자 | `guide-moving-14days` |
| | 5 만기에 보증금을 못 받을 때 | `guide-deposit-return` |
| | 6 전세 사기 위험 신호 열 가지 | `guide-jeonse-fraud-signs` |
| | 7 이사 나갈 때 장기수선충당금 돌려받는 법 | `guide-repair-reserve-refund` |
| D. 갱신·전환 | 1 기준금리 인상, 전환율 상한 5.25% | `guide-conversion` (`guide-base-rate-change`) |
| | 2 갱신 때 월세로 올리자고 하면 | `guide-renewal-rent-increase` |
| | 3 갱신 거절, 실거주는 누가 들어와야 하나 | `guide-renewal-refusal` (`guide-renewal-family`) |
| | 4 전월세 신고, 누가 언제까지 | `guide-rent-report` |
| | 5 보증금 1,000만원을 월세로 바꾸면 (전환율별 표) | `guide-conversion-table` |
| | 6 묵시적 갱신 뒤 이사, 3개월 통보와 복비 | `guide-implied-renewal` |
| E. 대출 | 1 기준금리 0.25%p, 내 대출 이자 | `guide-base-rate-change` |
| | 2 2억·3억·5억 대출 이자 | `guide-loan-interest-by-amount` (`guide-loan-100m-interest`) |
| | 3 연봉별 주택담보대출 한도 | `guide-mortgage-limit` (`guide-credit-loan-mortgage-limit`) |
| | 4 DSR과 LTV | `guide-dsr-ltv` |
| | 5 대출 갈아타기, 수수료를 넘는 금리 차 | `guide-refinance` (`guide-prepayment`) |
| | 6 1주택자 전세대출, 2027년 1월부터 막히는 경우 (1월 전에) | `guide-jeonse-loan-one-home` |
| | 7 전세 시세, 갱신 계약을 빼고 봐야 하는 이유 | `guide-jeonse-real-price` |
| | 8 지역별 전세가율, 집값이 비슷하면 거의 같다 | `guide-jeonse-ratio-region` |
| F. 집 살 때 | 1 집값 말고 드는 돈 | `guide-buying-costs` (`guide-registration-cost-table`, `guide-brokerage-table`) |
| | 2 취득세, 주택 수에 따라 | `guide-acquisition-tax` (`guide-acquisition-6-9`) |
| | 3 생애최초 취득세 감면 | `guide-first-home-acquisition` |
| | 4 두 번째 집 취득세 | `guide-second-home-acquisition` |
| | 5 오피스텔은 주택인가 | `guide-officetel` |
| | 5-1 오피스텔·상가·토지 취득세 4.6% | `guide-officetel-acquisition` |
| | 6 아파트 계약금 몇 프로, 깨면 얼마 | `guide-down-payment` |
| | 7 5억·7억·10억 집, 내 돈이 얼마 있어야 하나 | `guide-cash-to-buy-home` (`home-buying-cash`) |
| G. 집 팔 때 | 1 1세대 1주택 비과세 2년 | `guide-cgt-exemption` |
| | 2 일시적 2주택 3년 | `guide-temporary-two-homes` |
| | 3 12억 넘는 집, 거주 기간이 가른다 | `guide-cgt-high-price` (`guide-long-term-deduction`) |
| | 4 2주택 양도세 중과 | `guide-cgt-heavy` |
| | 5 분양권 팔 때 양도세 | `guide-presale-right-cgt` |
| | 6 부부 공동명의로 팔면 양도세 | `guide-joint-ownership-cgt` |
| | 7 집 팔 때 집값에서 빠지는 돈 | `guide-selling-costs` |
| | 8 2027년부터 달라지는 부동산 세금 | `guide-2027-real-estate-tax` |
| | 9 상가 임대료 5% 상한, 적용되는 가게와 아닌 가게 | `guide-commercial-rent` (`commercial-rent`) |
| | 10 수도권 집 팔고 비수도권으로 이사하면 양도세 감면 | `guide-relocation-cgt` |
| | 11 입주권 팔 때 양도세, 원조합원과 중간에 산 사람 | `guide-redevelopment-right-cgt` |
| H. 상속·증여 | 1 자녀 증여, 세금 없이 줄 수 있는 돈 | `guide-gift-tax-free` (`guide-family-loan`) |
| | 2 상속세 얼마부터 | `guide-inheritance-threshold` (`guide-inheritance-spouse`) |
| | 3 증여와 상속, 세금 차이 | `guide-gift-vs-inheritance` |
| | 4 상속받은 집 팔 때 양도세 | `guide-inherited-home-cgt` |
| | 5 증여받은 집, 10년 안에 팔면 | `guide-gifted-home-cgt` |
| | 6 이혼하면서 집을 나눌 때 세금, 재산분할과 위자료 | `guide-divorce-home-tax` |
| I. 청약 | 1 청약 가점 예시 | `guide-subscription-points-examples` (`guide-subscription-points`) |
| | 2 청약 1순위 조건 | `guide-subscription-first-rank` (`guide-subscription-deduction`) |
| | 3 청약 일정 순서 (청약 달력) | `guide-subscription-schedule` (`subscription-schedule`) |
| | 4 당첨자 발표일이 같은 단지, 두 곳에 넣으면 | `guide-subscription-same-day` |
| | 5 무순위 청약 누가 넣나 | `guide-subscription-unranked` |
| | 6 청약 달력으로 이번 주 접수할 곳 찾기 | `guide-subscription-calendar` (`subscription-schedule`) |
| | 7 당첨 가점 커트라인, 2026년 9~12월 아파트 | `guide-subscription-cutoff` (`subscription-results`) |
| | 8 LH 토지와 상가 공고, 입찰·추첨·수의계약 | `guide-lh-land-store` |
| | 9 LH 임대주택, 당첨자 발표까지 얼마나 걸리나 | `guide-lh-rental` |
| J. 집값 흐름 | 1 서울 25개 구 아파트값 | `guide-seoul-apartment-gu` |
| | 2 경기도 시·군별 아파트값 | `guide-gyeonggi-apartment` |
| | 3 물가를 빼면 집값은 올랐나 | `guide-real-price-multiple` |
| | 4 2026년 아파트값, 시·도별로 몇 % (1월에 12월 지수로 고침) | `guide-apartment-2026` |
| | 5 아파트 실거래가 볼 때 여섯 가지 | `guide-apt-real-price` |
| | 6 우리 아파트 시세 찾는 법, 전세가율까지 | `guide-apt-price-lookup` (`apt-price`) |
| K. 금리 | 1 대출금리 1년 동향, 4.17%에서 4.96%로 (달마다 고침) | `guide-loan-rate-trend` |
| | 2 2027년 기준금리 전망, 한은과 기관들은 뭐라고 했나 (금통위 뒤 고침) | `guide-base-rate-outlook` |
| | 3 변동금리 대출, 내 이자는 언제 얼마나 오르나 | `guide-variable-rate-reset` |
| | 4 5년 고정이 끝나면 한 달에 얼마를 더 내나 | `guide-mixed-rate-reset` |
| | 5 여윳돈으로 대출 갚기와 예금 | `guide-repay-or-deposit` |
| | 6 금리가 올랐는데 예금을 깨고 다시 넣을까 | `guide-deposit-rate-rise` |
| | 7 마이너스통장 이자, 하루에 얼마씩 붙나 | `guide-overdraft-interest` |
| | 8 금리인하요구권, 되면 이자가 얼마나 줄어드나 | `guide-rate-cut-request` |
| | 9 대출 이자를 못 낼 것 같을 때 | `guide-loan-overdue-help` |
| L. 생활 | 1 자동차세 연납, 1월에 내면 얼마 줄어드나 (1월 16~31일) | `guide-car-tax-prepay` |
| | 2 프리랜서 3.3%가 2.2%로 | `guide-freelancer-withholding` |
| | 3 디딤돌·신생아 특례·보금자리론 비교 | `guide-policy-loan-compare` |
| | 4 국민임대·행복주택·영구임대 차이 | `guide-public-rental-types` (`guide-lh-rental`) |
| | 5 최우선변제금 표 | `guide-small-tenant-priority` |
| | 6 청년미래적금, 3년 부으면 얼마를 받나 (1월 8일 전) | `guide-youth-future-savings` |
| | 7 집이나 월세가 있으면 건강보험 피부양자에서 빠질까 | `guide-health-insurance-dependent` |
| | 8 특별공급, 신혼부부·생애최초·신생아 중 어디에 | `guide-special-supply` |
| | 9 토지거래허가구역에서 아파트 사는 순서 | `guide-land-permit-zone` |
| | 10 이번 달 청약, 발표일이 겹치는 단지와 계약금 내는 날 (매달 1일 고침) | `guide-subscription-this-month` |

**올리는 순서**(시즌 우선): A1·A2(종부세 12월 15일 마감) → D1·E1(금리 인상) → B4~B7(연말정산, 1월 15일 간소화 전) → A3·A4 →
B1~B3 → F → G → C → D2~D4 → E2~E5 → H → I → J. 주 3편이면 석 달 남짓.

- 1월에 요율·최저임금이 바뀌면 사이트 글을 먼저 고치고, 이미 올린 블로그 글은 숫자가 달라진 편만 「○년 ○월 기준」을 덧붙이거나 고친다
- 새 안내 글을 쓰면 이 표에 한 줄 더한다

## 효과 보기

- 네이버 애널리틱스 「유입분석 → 유입상세URL」에서 `blog.naver.com`으로 들어온 방문을 본다
- 서치콘솔 「색인 생성 → 페이지」에서 색인 수가 늘어나는지 2주마다 본다. 안내 글 50편 이상 색인되면 애드센스 재신청을 검토한다
