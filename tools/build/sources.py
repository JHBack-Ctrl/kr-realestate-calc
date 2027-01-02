# 「직접 확인할 곳」 — 안내 글·용어·세율표·계산기마다 규정과 자료의 원래 자리로 가는 링크(2026-12-27, 애드센스 전체 점검)
# 이름을 「출처」로 하지 않는다: 법령 원문은 이 작업 환경에서 열리지 않아 검색 자료로 확인한 항목이 많고, 읽는 사람이 직접 볼 자리를 알려 주는 상자이기 때문.
# 법 조문은 국가법령정보센터의 한글 주소(law.go.kr/법령/<법 이름>/제N조)로 건다. 조 번호는 확실한 것만 적고, 모르면 법 이름만 적는다.
# 새 안내 글을 쓰면 GUIDE_SOURCES에, 새 계산기는 TOOL_SOURCES에, 새 용어는 TERM_SOURCES에 한 줄 넣어야 빌드가 된다.
SITES = {
    "국세청": ("국세청", "https://www.nts.go.kr/"), "홈택스": ("국세청 홈택스", "https://www.hometax.go.kr/"), "위택스": ("위택스", "https://www.wetax.go.kr/"), "이택스": ("서울시 이택스", "https://etax.seoul.go.kr/"),
    "실거래가": ("국토교통부 실거래가 공개시스템", "https://rt.molit.go.kr/"), "공시가격": ("부동산 공시가격 알리미", "https://www.realtyprice.kr/"), "토지이음": ("토지이음", "https://www.eum.go.kr/"),
    "부동산원": ("한국부동산원 부동산통계", "https://www.reb.or.kr/r-one/"), "등기소": ("인터넷등기소", "https://www.iros.go.kr/"), "정부24": ("정부24", "https://www.gov.kr/"), "청약홈": ("청약홈", "https://www.applyhome.co.kr/"),
    "허그": ("주택도시보증공사", "https://www.khug.or.kr/"), "거래신고": ("부동산거래관리시스템", "https://rtms.molit.go.kr/"), "한은": ("한국은행", "https://www.bok.or.kr/"), "금융상품": ("금융감독원 금융상품 한눈에", "https://finlife.fss.or.kr/"),
    "은행연합회": ("은행연합회 소비자포털", "https://portal.kfb.or.kr/"), "금융위": ("금융위원회", "https://www.fsc.go.kr/"), "기금": ("주택도시기금", "https://nhuf.molit.go.kr/"), "주금공": ("한국주택금융공사", "https://www.hf.go.kr/"),
    "LH": ("LH청약플러스", "https://apply.lh.or.kr/"), "마이홈": ("마이홈포털", "https://www.myhome.go.kr/"), "고용24": ("고용24", "https://www.work24.go.kr/"), "노동부": ("고용노동부", "https://www.moel.go.kr/"),
    "최저임금": ("최저임금위원회", "https://www.minimumwage.go.kr/"), "국민연금": ("국민연금공단", "https://www.nps.or.kr/"), "건보": ("국민건강보험공단", "https://www.nhis.or.kr/"), "생활법령": ("찾기쉬운 생활법령정보", "https://www.easylaw.go.kr/"),
    "서금원": ("서민금융진흥원", "https://www.kinfa.or.kr/"), "신복위": ("신용회복위원회", "https://www.ccrs.or.kr/"), "예보": ("예금보험공사", "https://www.kdic.or.kr/"), "통계": ("국가통계포털", "https://kosis.kr/"), "법률구조": ("대한법률구조공단", "https://www.klac.or.kr/"),
}
LAWS = {   # 짧은 이름: 법령 이름(주소에는 빈칸 없이)
    "소": "소득세법", "소령": "소득세법 시행령", "조특": "조세특례제한법", "지": "지방세법", "지령": "지방세법 시행령", "지특": "지방세특례제한법", "종부": "종합부동산세법", "상증": "상속세 및 증여세법",
    "주임": "주택임대차보호법", "주임령": "주택임대차보호법 시행령", "상임": "상가건물 임대차보호법", "상임령": "상가건물 임대차보호법 시행령", "중개": "공인중개사법", "중개칙": "공인중개사법 시행규칙", "신고": "부동산 거래신고 등에 관한 법률",
    "공동": "공동주택관리법", "공동령": "공동주택관리법 시행령", "근기": "근로기준법", "퇴직": "근로자퇴직급여 보장법", "고보": "고용보험법", "고평": "남녀고용평등과 일ㆍ가정 양립 지원에 관한 법률", "최임": "최저임금법",
    "연금": "국민연금법", "건보법": "국민건강보험법", "공급": "주택공급에 관한 규칙", "은행": "은행법", "금소": "금융소비자 보호에 관한 법률", "채무자": "개인금융채권의 관리 및 개인금융채무자의 보호에 관한 법률", "예금자": "예금자보호법",
    "공공": "공공주택 특별법", "민": "민법", "부등": "부동산등기법", "신탁": "신탁법", "도정": "도시 및 주거환경정비법", "국기": "국세기본법", "국징": "국세징수법", "주택": "주택법", "대부": "대부업 등의 등록 및 금융이용자 보호에 관한 법률", "인지": "인지세법", "주기": "주택도시기금법",
}
GUIDE_SOURCES = {
    # 전세·월세
    "conversion": "주임/7의2/월차임 전환율 상한;주임령/9;한은", "conversion-table": "주임/7의2/월차임 전환율 상한;주임령/9;한은", "jeonse-vs-monthly": "주임/7의2/월차임 전환율 상한;금융상품;조특/95의2/월세 세액공제",
    "jeonse-registry": "등기소;부등;주임/3/대항력", "jeonse-fraud-signs": "허그;등기소;국징;실거래가", "jeonse-real-price": "실거래가;주임/6의3/계약갱신 요구권", "jeonse-ratio-region": "실거래가;허그",
    "small-tenant-priority": "주임/8/소액보증금 우선변제;주임령/10/먼저 받는 금액;주임령/11/소액임차인 범위;토지이음", "lh-rental": "LH;마이홈;공공", "public-rental-types": "마이홈;LH;공공",
    "renewal-refusal": "주임/6의3/계약갱신 요구권;생활법령", "renewal-family": "주임/6의3/계약갱신 요구권;법률구조", "renewal-rent-increase": "주임/7/차임 증감;주임령/8;주임/7의2/전환율 상한", "implied-renewal": "주임/6의2/묵시적 갱신의 해지;중개/32/중개보수",
    "jeonse-insurance-fail": "허그;공시가격", "jeonse-ratio": "실거래가;허그", "moving-14days": "주임/3/대항력;정부24;등기소", "deposit-vs-rent": "주임/7의2/월차임 전환율 상한;금융상품", "deposit-return": "주임/3의3/임차권등기명령;민/379/법정이율;허그",
    "repair-reserve-refund": "공동/30/장기수선충당금;공동령/31", "commercial-rent": "상임/11/차임 증감;상임령/2/적용 범위;상임/12/월차임 전환", "rent-report": "신고/6의2/임대차 신고;거래신고", "brokerage": "중개/32/중개보수;중개칙/20", "brokerage-table": "중개/32/중개보수;중개칙/20",
    "jeonse-loan-vs-rent": "금융상품;금융위;조특/95의2/월세 세액공제", "jeonse-loan-interest": "소/52/특별소득공제;금융위;홈택스", "jeonse-loan-one-home": "금융위;주금공;허그",
    # 금리
    "loan-rate-trend": "한은;은행연합회", "base-rate-outlook": "한은", "land-permit-zone": "신고/11/토지거래계약 허가;신고/18/이행강제금;토지이음", "special-supply": "청약홈;공급;LH",
    "health-insurance-dependent": "건보;건보법/5/적용 대상;홈택스", "youth-future-savings": "서금원;금융위;조특", "variable-rate-reset": "은행연합회;한은", "mixed-rate-reset": "은행연합회;금소/20/중도상환수수료", "fixed-vs-variable": "금융상품;은행연합회", "loan-rate-structure": "은행연합회;금융상품", "base-rate-change": "한은;은행연합회",
    "rate-cut-request": "은행/30의2/금리인하요구권;은행연합회", "repay-or-deposit": "소/129/이자소득 원천징수;금소/20/중도상환수수료", "overdraft-interest": "금융상품;은행연합회", "deposit-rate-rise": "금융상품;소/129/이자소득 원천징수", "loan-overdue-help": "신복위;채무자;주금공",
    # 대출
    "policy-loan-compare": "기금;주금공;주기", "dsr-ltv": "금융위;은행연합회", "mortgage-limit": "금융위;은행연합회", "credit-loan-mortgage-limit": "금융위;은행연합회", "repayment": "금융상품", "loan-100m-interest": "금융상품;은행연합회", "loan-interest-by-amount": "금융상품;은행연합회",
    "prepayment": "금소/20/중도상환수수료;은행연합회", "refinance": "금융위;금소/20/중도상환수수료", "loan-30-vs-40": "금융위;금융상품",
    # 집 살 때·팔 때
    "acquisition-tax": "지/11/취득세 세율;위택스", "acquisition-6-9": "지/11/취득세 세율;위택스", "first-home-acquisition": "지특/36의3/생애최초 감면;위택스", "second-home-acquisition": "지/13의2/주택 취득 중과;위택스", "mixed-use-acquisition": "지/11/취득세 세율;지령/19;위택스",
    "officetel-acquisition": "지/11/취득세 세율;지특/36의3/생애최초 감면;위택스", "officetel": "지/11/취득세 세율;소/89/비과세 양도소득;위택스", "buying-costs": "위택스;중개칙/20;등기소", "cash-to-buy-home": "금융위;위택스;기금", "self-registration": "등기소;부등;위택스", "registration-cost-table": "등기소;인지;주기", "down-payment": "민/565/해약금;인지",
    "buy-vs-rent": "부동산원;금융상품", "buy-vs-rent-by-price": "부동산원;금융상품", "selling-costs": "소/97/필요경비;중개칙/20;홈택스", "cgt-exemption": "소/89/비과세 양도소득;소령/154/1세대 1주택;홈택스", "cgt-heavy": "소/104/양도소득세 세율;지/103의3/지방소득세 세율;국세청",
    "2027-real-estate-tax": "소;종부;조특;지/103의3/지방소득세 세율;지/111의2/재산세 1주택 특례;지특/36의3/생애최초 감면;국세청", "cgt-high-price": "소/95/장기보유특별공제;소령/160/고가주택 양도차익;홈택스", "relocation-cgt": "조특/71의3/이주 양도세 감면;지특/167의2/지방소득세 감면;국세청", "joint-ownership-cgt": "소/103/기본공제;종부/10의2/공동명의 1주택 특례", "long-term-deduction": "소/95/장기보유특별공제;소령/159의4",
    "cgt-filing": "소/105/예정신고;지/103의5/지방소득세;홈택스", "presale-right-cgt": "소/104/양도소득세 세율;홈택스", "redevelopment-right-cgt": "소/89/비과세 양도소득;소령/166;도정", "inherited-home-cgt": "소령/155/1세대 1주택의 특례;소/104/양도소득세 세율", "gifted-home-cgt": "소/97의2/이월과세;국세청",
    "temporary-two-homes": "소령/155/1세대 1주택의 특례;국세청", "lh-land-store": "LH;지/11/취득세 세율", "area-84": "주택/2/정의;공급", "yield-vacancy": "부동산원;상임", "yield-leverage": "부동산원;금융상품",
    # 보유세·상속·증여
    "property-tax": "지/114/과세기준일;지/115/납기;위택스", "property-tax-table": "지/111/재산세 세율;지/111의2/1세대 1주택 특례;공시가격", "car-tax-prepay": "지/127/자동차세 세액;지/128/납기와 연납;위택스;이택스", "jongbuse-threshold": "종부/8/과세표준;종부/9/세율;공시가격", "jongbuse-payment": "종부/20/분납;종부/20의2/납부유예;홈택스",
    "rental-income-two-homes": "소/25/간주임대료;소/64의2/분리과세;홈택스", "one-home-rental-tax": "소/12/비과세소득;공시가격", "jeonse-deemed-rent": "소/25/간주임대료;소령/53", "gift-tax-free": "상증/53/증여재산공제;상증/53의2/혼인·출산 공제;홈택스", "family-loan": "상증/41의4/금전 무상대출;국세청",
    "gift-vs-inheritance": "상증/13/상속세 과세가액;상증/28/증여세액공제;상증/53/증여재산공제", "divorce-home-tax": "민/839의2/재산분할;국세청;위택스", "inheritance-threshold": "상증/18/기초공제;상증/21/일괄공제;홈택스", "inheritance-spouse": "상증/19/배우자 상속공제;국세청",
    # 청약
    "subscription-calendar": "청약홈;LH", "subscription-cutoff": "청약홈;공급", "subscription-schedule": "청약홈;공급", "subscription-this-month": "청약홈;LH", "subscription-same-day": "공급/55의2;공급/54/재당첨 제한;청약홈", "subscription-unranked": "공급;청약홈", "subscription-first-rank": "공급/28/민영주택 일반공급;청약홈", "subscription-points": "공급;청약홈",
    "subscription-points-examples": "공급;청약홈", "subscription-notice-date": "공급;청약홈", "subscription-deduction": "조특/87/주택청약종합저축 소득공제;홈택스",
    # 월급·연말정산
    "salary-net": "국민연금;건보;홈택스", "salary-raise": "국민연금;건보;홈택스", "salary-table": "국민연금;건보;홈택스", "salary-2027": "연금/88/연금보험료;건보;노동부", "sme-tax-reduction": "조특/30/중소기업 취업자 감면;홈택스", "year-end-2026-changes": "국세청;홈택스", "year-end-missing-items": "홈택스;소/59의4/특별세액공제",
    "year-end-schedule": "홈택스;국세청", "year-end-correction": "국기/45의2/경정 청구;홈택스", "year-end-december": "조특/126의2/신용카드 소득공제;소/59의3/연금계좌 세액공제", "card-deduction": "조특/126의2/신용카드 소득공제;홈택스", "mortgage-interest-deduction": "소/52/특별소득공제;소령/112;공시가격",
    "year-end-dependents": "소/50/기본공제;소/59의2/자녀세액공제", "dependent-income-limit": "소/50/기본공제;국세청", "year-end-dual-income": "소/50/기본공제;홈택스", "year-end-result": "홈택스;국세청", "year-end-medical": "소/59의4/특별세액공제;홈택스", "year-end-education": "소/59의4/특별세액공제;홈택스", "year-end-job-change": "소/138/재취직자 연말정산;홈택스",
    "rent-tax-credit-who": "조특/95의2/월세 세액공제;홈택스", "rent-tax-credit-2027": "조특/95의2/월세 세액공제;국세청", "rent-credit-refund": "국기/45의2/경정 청구;조특/95의2/월세 세액공제;홈택스", "pension-tax-credit": "소/59의3/연금계좌 세액공제;홈택스", "freelancer-withholding": "소/129/원천징수세율;홈택스", "freelancer-refund": "홈택스;소/70/종합소득 확정신고", "income-tax-brackets": "소/55/세율;홈택스",
    # 퇴직·휴가·저축
    "severance": "퇴직/8/퇴직금 제도;근기/2/정의;노동부", "severance-table": "퇴직/8/퇴직금 제도;노동부", "severance-tax": "소/48/퇴직소득공제;소/55/세율;홈택스", "annual-leave-pay": "근기/60/연차 유급휴가;노동부", "annual-leave-days": "근기/60/연차 유급휴가;노동부", "minimum-wage-2027": "최저임금;최임", "weekly-holiday-pay": "근기/55/휴일;최저임금",
    "hourly-wage-table": "최저임금;근기/55/휴일", "monthly-to-hourly": "최저임금;노동부", "parental-leave-pay": "고보/70/육아휴직 급여;고용24", "parental-leave-vs-salary": "고보/70/육아휴직 급여;고용24", "unemployment-floor": "고보/46/구직급여일액;고용24", "unemployment-days": "고보/50/소정급여일수;고용24",
    "savings-real-rate": "소/129/이자소득 원천징수;금융상품", "savings-monthly-table": "소/129/이자소득 원천징수;금융상품", "deposit-interest-table": "소/129/이자소득 원천징수;금융상품", "deposit-100m": "예금자/32/보험금의 계산;예보",
    # 집값·땅값
    "apt-price-lookup": "실거래가;허그", "apt-real-price": "실거래가;신고/3/거래 신고", "apartment-multiple": "부동산원;통계", "apartment-2026": "부동산원", "seoul-apartment-gu": "부동산원", "gyeonggi-apartment": "부동산원", "land-price-lookup": "공시가격;부동산원", "land-index-sido": "부동산원;통계", "apartment-vs-land": "부동산원", "real-price-multiple": "부동산원;통계",
}
TOOL_SOURCES = {
    "rent": "주임/7의2/월차임 전환율 상한;조특/95의2/월세 세액공제", "conversion": "주임/7의2/월차임 전환율 상한;한은", "rent-tax-credit": "조특/95의2/월세 세액공제;홈택스", "fee": "중개/32/중개보수;중개칙/20", "loan": "금융상품", "dsr": "금융위;은행연합회", "prepayment": "금소/20/중도상환수수료;은행연합회",
    "acquisition-tax": "지/11/취득세 세율;지/13의2/중과;지특/36의3/생애최초 감면;위택스", "capital-gains-tax": "소/95/장기보유특별공제;소/104/세율;홈택스", "yield": "부동산원;지/11/취득세 세율", "subscription": "공급;청약홈", "area": "주택/2/정의;공시가격", "renewal": "주임/6의3/계약갱신 요구권;주임/7/차임 증감", "jeonse-insurance": "허그;공시가격",
    "jeonse-fraud-check": "허그;공시가격;등기소", "moving": "정부24;공동령/31", "rate-compare": "금융상품;은행연합회", "buy-vs-rent": "부동산원;금융상품", "tax-calendar": "홈택스;위택스", "property-tax": "지/111/재산세 세율;공시가격;위택스", "comprehensive-property-tax": "종부/8/과세표준;종부/9/세율;공시가격;홈택스",
    "gift-tax": "상증/53/증여재산공제;상증/56/세율;홈택스", "salary": "국민연금;건보;홈택스", "severance": "퇴직/8/퇴직금 제도;소/48/퇴직소득공제;노동부", "inheritance-tax": "상증/18/기초공제;상증/19/배우자 상속공제;홈택스", "jeonse-loan": "소/52/특별소득공제;금융상품", "savings": "소/129/이자소득 원천징수;금융상품",
    "unemployment-benefit": "고보/46/구직급여일액;고보/50/소정급여일수;고용24", "hourly-wage": "최저임금;근기/55/휴일", "year-end-tax": "소/59의4/특별세액공제;홈택스", "registration-cost": "등기소;공시가격;주기", "pension-tax-credit": "소/59의3/연금계좌 세액공제;홈택스", "parental-leave": "고보/70/육아휴직 급여;고용24",
    "car-tax": "지/127/자동차세 세액;지/128/납기와 징수;위택스", "annual-leave": "근기/60/연차 유급휴가;노동부", "rental-income-tax": "소/64의2/분리과세;소/25/간주임대료;홈택스", "income-tax": "소/55/세율;홈택스", "land-multiple": "부동산원;공시가격;통계", "apartment-multiple": "부동산원;통계", "my-home": "금융위;실거래가;위택스;은행연합회", "home-buying-cash": "위택스;금융위;등기소;공시가격", "holding-tax": "지/111/재산세 세율;종부/9/세율;공시가격", "commercial-rent": "상임/11/차임 증감;상임령/2/적용 범위",
}
TERM_SOURCES = {
    "budambujeungyeo": "소/88/정의;상증/47/증여세 과세가액", "cheongyak-gajeom": "공급;청약홈", "choeuseonbyeonje": "주임/8/소액보증금 우선변제;주임령/10", "chwideukse": "지/11/취득세 세율;위택스", "daehangryeok": "주임/3/대항력", "deunggibu": "등기소;부등", "dsr": "금융위;은행연합회", "dti": "금융위",
    "gaapryu": "등기소;부등", "gaesinyogugwon": "주임/6의3/계약갱신 요구권;주임/7", "geochigigan": "금융상품", "geunjeodanggwon": "민/357/근저당;등기소", "gwallibi": "공동/23/관리비;공동령/31", "hwakjeongilja": "주임/3의2/보증금의 회수;등기소", "ilsegae-iljutaek": "소/89/비과세 양도소득;소령/154/1세대 1주택",
    "ilsijeok-2jutaek": "소령/155/1세대 1주택의 특례", "imchagwondeunggi": "주임/3의3/임차권등기명령", "ipjugwon-bunyanggwon": "소/88/정의;소/104/세율", "iwolgwase": "소/97의2/이월과세", "jaesanse": "지/114/과세기준일;위택스", "jangam-jungdogeum": "민/565/해약금", "jangteukgongje": "소/95/장기보유특별공제", "jeonsegayul": "실거래가;허그",
    "jeonsegwon": "민/303/전세권;등기소", "jeonwolse-jeonhwanyul": "주임/7의2/월차임 전환율 상한;주임령/9", "jeonyongmyeonjeok": "주택/2/정의;정부24", "jojeongdaesangjiyeok": "주택/63의2/조정대상지역;토지이음", "jongbuse": "종부/8/과세표준;홈택스", "jungdosanghwan": "금소/20/중도상환수수료;은행연합회", "junggaebosu": "중개/32/중개보수;중개칙/20",
    "kkangtongjeonse": "허그;실거래가", "ltv": "금융위", "muksijeokgaesin": "주임/6/계약의 갱신;주임/6의2/묵시적 갱신의 해지", "sintak": "신탁;등기소", "stress-dsr": "금융위;은행연합회", "teugyak": "생활법령;주임/10/강행규정", "useonbyeonjegwon": "주임/3의2/보증금의 회수", "wonrigeum-gyundeung": "금융상품", "yangdose": "소/88/정의;소/104/세율;홈택스",
}
TABLE_SOURCES = {
    "table-acquisition-tax": "지/11/취득세 세율;지/13의2/주택 취득 중과;지특/36의3/생애최초 감면;위택스", "table-capital-gains-tax": "소/104/세율;소/95/장기보유특별공제;홈택스", "table-brokerage-fee": "중개칙/20;중개/32/중개보수", "table-subscription-points": "공급;청약홈", "bank-rates": "한은;은행연합회", "base-rate-history": "한은;주임/7의2/월차임 전환율 상한",
}
OPEN, CLOSE = "<!--auto:src-->", "<!--/auto:src-->"   # 이 표시 안은 쪽 수정일 해시에서 뺀다(site_core.page_dates)

def _one(tok):
    p = tok.split("/")
    if p[0] in SITES: assert len(p) == 1, tok; return SITES[p[0]]
    name = LAWS[p[0]]; url = "https://www.law.go.kr/법령/" + name.replace(" ", "")
    if len(p) == 1: return name, url
    no = p[1].split("의"); art = f"제{no[0]}조" + (f"의{no[1]}" if len(no) > 1 else "")
    return f"{name} {art}" + (f"({p[2]})" if len(p) > 2 else ""), f"{url}/{art}"

def links(spec):
    return [f'<a href="{u}" target="_blank" rel="noopener">{n}</a>' for n, u in map(_one, spec.split(";"))]

def card(spec, indent="      "):
    """안내 글·용어·표: 본문 카드 다음의 작은 상자"""
    return (OPEN + f'\n{indent}<section class="card src-box" aria-labelledby="src-title">\n{indent}  <h2 id="src-title">직접 확인할 곳</h2>\n'
            f'{indent}  <p class="src-links">{" · ".join(links(spec))}</p>\n{indent}  <p class="hint">법과 기준은 바뀔 수 있습니다. 계약하거나 신고하기 전에 원문과 담당 기관에서 한 번 더 확인하세요.</p>\n{indent}</section>' + CLOSE)

def line(spec):
    """계산기 「이 계산기는」 칸의 한 줄"""
    return OPEN + f'\n      <p class="calc-src">직접 확인할 곳: {" · ".join(links(spec))}</p>' + CLOSE

def check(guides, tools, terms):
    """빠지거나 남는 줄이 있으면 빌드를 멈춘다"""
    for label, have, want in (("GUIDE_SOURCES", GUIDE_SOURCES, guides), ("TOOL_SOURCES", TOOL_SOURCES, tools), ("TERM_SOURCES", TERM_SOURCES, terms)):
        miss, extra = [k for k in want if k not in have], [k for k in have if k not in want]
        assert not miss and not extra, f"sources.{label}: 빠짐 {miss} 남음 {extra}"
    for d in (GUIDE_SOURCES, TOOL_SOURCES, TERM_SOURCES, TABLE_SOURCES):
        for v in d.values(): links(v)
