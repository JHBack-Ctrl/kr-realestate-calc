# 전체 조립: 기존 페이지 재포장, 새 페이지 생성, 부속 파일
import os, re, json, sys, hashlib
sys.path.insert(0, os.path.dirname(__file__))
from site_core import *
from pages_new import NEW_PAGES
from pages_cgt import CGT_PAGES
from pages_tools2 import TOOLS2_PAGES
from pages_tax import TAX_PAGES
from pages_tools3 import TOOLS3_PAGES
from pages_tools4 import TOOLS4_PAGES
from pages_tools5 import TOOLS5_PAGES
NEW_PAGES.update(CGT_PAGES); NEW_PAGES.update(TOOLS2_PAGES); NEW_PAGES.update(TAX_PAGES); NEW_PAGES.update(TOOLS3_PAGES); NEW_PAGES.update(TOOLS4_PAGES); NEW_PAGES.update(TOOLS5_PAGES)
from pages_guides import guide_repayment, guide_brokerage, guide_conversion, guide_jeonse_vs_monthly, guides_index, home, tables_index, forms_index, refs_index
from pages_guides2 import GUIDES2
from pages_guides3 import GUIDES3
from pages_guides4 import GUIDES4
from pages_guides5 import GUIDES5
from pages_guides6 import GUIDES6
from pages_tables import TABLE_PAGES
from pages_schedule import SCHEDULE_PAGES, write_cal_files
from pages_results import RESULT_PAGES
from pages_lh import LH_PAGES
from pages_onbid import onbid_files, onbid_page
from pages_rent import rent_files, rent_page
from pages_weekly import weekly_page
from pages_stats import stats_files, stats_page
from pages_town import town_files, town_page
from pages_rates import RATES_PAGES
from pages_aptprice import APTPRICE_PAGES, write_apt_files
from pages_forms import FORM_PAGES
from pages_glossary import TERMS, term_page, term_path, glossary_index

os.chdir(ROOT)

# ---------- 0) 페이지보다 먼저 써야 하는 js ----------
# 페이지가 css·js 주소에 내용 해시(?v=…)를 붙이므로(site_core.asset), 빌드가 고쳐 쓰는 js는 페이지보다 먼저 확정한다.
# 나중에 쓰면 첫 빌드의 해시가 옛 내용 기준이 되어 두 번째 빌드에서 결과가 달라진다(멱등 깨짐).
analytics = """/* 방문 통계 — ID를 비우면 그 도구는 아무것도 로드하지 않는다.
   GA4: analytics.google.com 의 측정 ID (G-로 시작)
   네이버 애널리틱스: analytics.naver.com 사이트정보의 발급ID
   ID를 바꾸거나 도구를 더하면 privacy.html 6-1 항목도 함께 갱신할 것. */
(function () {
  var GA_ID = 'G-H6LHC9GYQH';
  var NAVER_ID = '1c5c9c6d95dc2d0';
  if (location.protocol === 'file:') return;   // 로컬에서 열었을 때는 집계하지 않는다
  // 두 도구 모두 주소를 통째로 보낸다. js/common.js가 공유 링크의 입력값을 주소에서 지우지 못했으면 아예 싣지 않는다 (2026-12)
  if (!window.Site || window.Site.noStats) return;
  // 우리 주소(구글 번역 화면 포함)에서만 집계. 사이트를 통째로 복제한 곳의 방문이 우리 통계에 섞이지 않게 (2026-12)
  if (location.hostname.indexOf('xn--989anm2s84p8on6teba611m') === -1) return;
  // 없어진 일정 파일(cal/<공고 번호>-<줄의 표>.ics)을 열면 안내 쪽(404)이 그 주소에서 나온다. 고른 공고가 통계에 남지 않게 세지 않는다 (2027-01)
  if (location.pathname.indexOf('/cal/') === 0) return;
  if (GA_ID) {
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.appendChild(s);
    window.dataLayer = window.dataLayer || []; function gtag() { dataLayer.push(arguments); } window.gtag = gtag;
    gtag('js', new Date()); gtag('config', GA_ID, { anonymize_ip: true });
  }
  if (NAVER_ID) {
    // 네이버가 발급한 스니펫과 같은 형태 (wcs.pstatic.net, wcs_add.wa 설정 후 wcs_do)
    window.wcs_add = window.wcs_add || {};
    window.wcs_add.wa = NAVER_ID;
    var n = document.createElement('script'); n.async = true; n.src = 'https://wcs.pstatic.net/wcslog.js';
    n.onload = function () { if (window.wcs_do) window.wcs_do(); };
    document.head.appendChild(n);
  }
})();
"""
write("js/analytics.js", analytics)

# 땅값·아파트값 몇 배 계산기의 지역 지수 (tools/data/*_index.json → js/*-index-data.js). 자료가 없으면 null
from pages_tools4 import land_index_js, apt_index_js
write("js/find-data.js", find_data_js())   # 돋보기 검색 목록과 메뉴 아이콘. 쪽마다 이 파일의 주소(내용 해시)가 들어가므로 쪽을 쓰기 전에 만든다
write("js/land-index-data.js", land_index_js())
write("js/apt-index-data.js", apt_index_js())

# 기준금리 상수는 site_core.RATE_HISTORY 마지막 값을 js에 주입한다. 손으로 고치지 말 것.
for jsf in ["js/conversion.js", "js/renewal.js", "js/commercial-rent.js"]:
    js = read(jsf)
    js = re.sub(r"var BASE_RATE_DEFAULT = [\d.]+", f"var BASE_RATE_DEFAULT = {BASE_RATE:.2f}", js, count=1)
    js = re.sub(r"var BASE_RATE_DATE = '[^']*'", f"var BASE_RATE_DATE = '{BASE_RATE_LABEL}'", js, count=1)
    write(jsf, js)

# ---------- 1) 기존 계산기 4개: 본문 추출 → 새 틀로 재포장 ----------
OLD_CALC = {  # 파일: (스크립트, 하단 요약 라벨) — 등록부는 파일명으로 찾는다(번호로 찾으면 TOOLS 순서가 바뀔 때 어긋남)
    "rent.html": ("js/rent.js", "월 실부담"),
    "loan.html": ("js/loan.js", "첫 달 상환액"),
    "yield.html": ("js/yield.js", "자기자본 수익률"),
    "fee.html": ("js/fee.js", "예상 최대 중개보수"),
}
for src, (script, sticky) in OLD_CALC.items():
    html = read(src)
    entry = [t for t in TOOLS if t[0] == src]
    assert entry, src + ": TOOLS 등록부에 없습니다"
    f, name, title, desc, cat, short = entry[0]
    main = extract_main(html)
    ld = extract_ld(html)
    assert 'id="calc-form"' in main, src + ": 계산기 본문이 아닙니다"
    main = with_related_guides(f, patch_calc_main(main))
    main = re.sub(r'\s*<section class="card related" aria-labelledby="rel-title">.*?</section>', "", main, flags=re.S) + related(f)
    if 'BreadcrumbList' not in ld: ld += breadcrumb_ld(name, f)
    write(f, page(title, desc, f, main, extra_head=ld, scripts=[script], sticky=sticky))

# ---------- 2) 참고·문서 페이지: 본문만 유지하고 틀 교체 ----------
for (f, name, title, desc, cat, short) in REFS[:2]:
    html = read(f); main = extract_main(html)
    write(f, page(title, desc, f, main, extra_head=breadcrumb_ld(name, f), disclaimer="본 페이지는 참고용이며 금융·세무·법률 자문이 아닙니다."))
for f, name in DOCS:
    html = read(f); main = extract_main(html)
    t = re.search(r"<title>(.*?)</title>", html, re.S).group(1).strip()
    d = re.search(r'<meta name="description" content="(.*?)">', html).group(1)
    # 문서 페이지는 광고 레일 없이 담백하게
    write(f, page(t, d, f, main, with_rails=False, disclaimer="본 사이트는 참고용이며 금융·세무·법률 자문이 아닙니다."))
# 404: 없는 하위 주소(/foo/bar)에서 떠도 css와 링크가 살아 있게, 주소에 폴더가 있으면 기준 주소를 맨 위로 둔다. 파일로 열 때(검증)는 그대로
BASE_FIX = """  <script>(function(){if(location.protocol==='file:'||location.pathname.split('/').length<3)return;document.write('<base href="/">');document.addEventListener('DOMContentLoaded',function(){[].forEach.call(document.querySelectorAll('a[href^="#"]'),function(a){a.href=location.pathname+a.getAttribute('href');});});})();</script>
"""
write("404.html", page("페이지를 찾을 수 없습니다 — 전국부동산계산기", "요청하신 페이지가 없습니다. 전국부동산계산기의 계산기 목록에서 원하시는 도구를 찾아보세요.", "404.html", extract_main(read("404.html")), noindex=True, with_rails=False).replace("  <meta charset=\"UTF-8\">\n", "  <meta charset=\"UTF-8\">\n" + BASE_FIX, 1))

# ---------- 3) 새 계산기 7개 ----------
for f, (fn, script, sticky) in NEW_PAGES.items():
    main, extra = fn()
    t = [x for x in TOOLS if x[0] == f][0]
    scripts = script if isinstance(script, list) else [script]   # 자료 파일이 따로 있는 계산기는 목록으로 준다(land-multiple, apartment-multiple)
    write(f, page(t[2], t[3], f, with_related_guides(f, main), extra_head=extra, scripts=scripts, sticky=sticky))

# ---------- 4) 안내 글, 목록, 홈 ----------
write("guide-repayment.html", guide_repayment())
write("guide-brokerage.html", guide_brokerage())
write("guide-conversion.html", guide_conversion())
write("guide-jeonse-vs-monthly.html", guide_jeonse_vs_monthly())
for f, fn in GUIDES2 + GUIDES3 + GUIDES4 + GUIDES5 + GUIDES6: write(f, fn())
write("guides.html", guides_index())
write("tables.html", tables_index()); write("forms.html", forms_index()); write("refs.html", refs_index())
write("index.html", home())

# ---------- 4b) 표·자료, 서식, 용어 사전 ----------
for f, fn in TABLE_PAGES.items(): write(f, fn())
for f, fn in SCHEDULE_PAGES.items(): write(f, fn())
for f, fn in RESULT_PAGES.items(): write(f, fn())
for f, fn in LH_PAGES.items(): write(f, fn())
write(ONBID_PAGE, onbid_page()); write(RENT_PAGE, rent_page()); write(TOWN_PAGE, town_page()); write(WEEK_PAGE, weekly_page()); write(STATS_PAGE, stats_page())
for f, fn in RATES_PAGES.items(): write(f, fn())
for f, fn in APTPRICE_PAGES.items(): write(f, fn())
write_apt_files({**onbid_files(), **rent_files(), **town_files(), **stats_files()})   # 단지별 값 apt/<시군구 코드>.json, 공매 목록 apt/onbid.json, 월세 계약 apt/r-….json, 동네마다 모은 값 apt/t-….json, 통계 apt/s-….json. 배포할 때만 생기고 저장소에는 없다
write_cal_files()   # 청약 달력 「캘린더에 넣기」의 일정 파일 cal/<공고 번호>-<줄의 표>.ics. 자료가 있을 때만 생기고 저장소에는 없다
for f, fn in FORM_PAGES.items(): write(f, fn())
for t in TERMS: write(term_path(t[0]), term_page(t))
write("glossary.html", glossary_index())

# ---------- 5) 부속 파일 ----------
manifest = {
    "name": "전국부동산계산기", "short_name": "전국부동산계산기", "description": "월세 실부담부터 양도세, 연봉 실수령액까지 계산기 모음",
    "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#f6f4ee", "theme_color": "#0e6b52", "lang": "ko",
    "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]
}
write("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
for f, name in ADD_PAGES.items(): write(manifest_of(f), json.dumps({**manifest, "id": "./" + f, "start_url": "./" + f, "name": name + " — 전국부동산계산기", "short_name": name}, ensure_ascii=False, indent=2) + "\n")

# ads.txt — 애드센스 게시자 ID는 site_core.ADSENSE_PUB 한 곳에서. 파일에는 "ca-" 없이 pub-만 쓴다.
# f08c47fec0942fa0는 구글의 공인 인증기관 ID(고정값).
write("ads.txt", "google.com, " + ADSENSE_PUB.replace("ca-", "", 1) + ", DIRECT, f08c47fec0942fa0\n")
write(INDEXNOW_KEY + ".txt", INDEXNOW_KEY)   # IndexNow 열쇠 파일. 주소와 내용이 같아야 한다

# 「직접 확인할 곳」이 빠진 안내 글·계산기·용어가 있으면 멈춘다(tools/build/sources.py)
import sources
sources.check([g[0][6:-5] for g in GUIDES], [t[0][:-5] for t in TOOLS], [t[0] for t in TERMS])

# ---------- 4c) 공유 카드: 숫자가 본문에 있는지 확인하고 카드 명세를 쓴다(그림은 tools/og/make_cards.py) ----------
from og_cards import check_og_cards, write_specs
check_og_cards(read)
write_specs("tools/og/cards.json")

TERM_HTML = [term_path(t[0]) for t in TERMS]
ALL_HTML = [t[0] for t in TOOLS] + [r[0] for r in REFS] + [h[0] for h in HUBS] + [g[0] for g in GUIDES] + [d[0] for d in DOCS] + [x[0] for x in TABLES] + [x[0] for x in FORMS] + ["glossary.html", "index.html", "404.html"]
assets = ["css/site.css", "js/common.js", "js/analytics.js", "js/forms.js", "js/home.js", "favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "manifest.json"] + \
         [f"js/{n}.js" for n in ["rent", "loan", "yield", "fee", "area", "conversion", "subscription", "rent-tax-credit", "dsr", "prepayment", "acquisition-tax", "capital-gains-tax",
                                 "renewal", "tax-calendar", "moving", "rate-compare", "buy-vs-rent", "jeonse-insurance", "jeonse-fraud-check", "salary", "severance",
                                 "property-tax", "comprehensive-property-tax", "gift-tax",
                                 "inheritance-tax", "jeonse-loan", "savings", "unemployment-benefit", "hourly-wage", "car-tax",
                                 "year-end-tax", "registration-cost", "pension-tax-credit", "parental-leave", "annual-leave", "rental-income-tax",
                                 "income-tax", "land-multiple", "land-index-data", "price-index", "apartment-multiple", "apt-index-data", "subscription-schedule", "cal-add", "subscription-results", "lh-rental", "bank-rates", "apt-price", "apt-load", "gong-load", "rent-price", "my-town", "price-trend", "apt-weekly", "housing-stats", "find-data", "home-buying-cash", "holding-tax", "commercial-rent", "my-home"]]



# 서비스 워커 버전은 캐시 대상 파일 내용의 해시로 만든다. 어떤 파일이든 바뀌면 버전이 바뀌어
# 방문자 브라우저의 옛 캐시가 버려진다. 손으로 올리는 번호는 빼먹기 쉬워서(#20에서 실제로 빼먹음) 없앴다.
# 그래서 sw.js는 다른 산출물이 전부 쓰인 뒤 맨 마지막에 만든다.
def sw_version():
    h = hashlib.sha1()
    for f in assets + ALL_HTML + TERM_HTML:
        fp = os.path.join(ROOT, f)
        # 청약 일정은 날마다 바뀌는 자료라 버전에 넣지 않는다. 넣으면 방문자가 날마다 css·js를 통째로 다시 받는다(HTML은 네트워크 우선이라 옛 내용이 남지 않음)
        if f in (SCHEDULE_PAGE, RESULT_PAGE, LH_PAGE, SALE_PAGE, APT_PAGE, VILLA_PAGE, OFFI_PAGE, RATES_PAGE, ONBID_PAGE, RENT_PAGE, TOWN_PAGE, WEEK_PAGE, STATS_PAGE) or not os.path.exists(fp): continue
        b = open(fp, "rb").read()
        # 홈에서 자료에 따라 달라지는 두 묶음(청약 일정, 「새로 나온 기능」 줄)도 뺀다. 빼지 않으면 배포 때 sw.js가 바뀌어 refresh_schedule.sh가 자료를 통째로 버린다(2026-12-30 겪음)
        h.update(re.sub(SCHEDULE_HOME_RE + "|" + NEWS_RE, "", b.decode("utf-8"), flags=re.S).encode("utf-8") if f == "index.html" else b)
    return h.hexdigest()[:10]

sw = """/* 전국부동산계산기 서비스 워커: 정적 자산은 캐시 우선, HTML은 네트워크 우선(오프라인 시 캐시) */
var VERSION = 'jipcalc-%s';
var ASSETS = %s;
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ASSETS.map(function (a) { return new Request(a, { cache: 'reload' }); })).catch(function () {}); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (/\\/apt\\/[^/]+\\.json$|\\/cal\\/[^/]+\\.ics$/.test(new URL(req.url).pathname)) return;   // 실거래가 자료는 날마다 바뀌어 담아 두지 않는다. 담으면 버전이 바뀔 때까지 옛 값이 나온다. 캘린더 일정 파일도 같다
  var isHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').indexOf('text/html') !== -1;
  if (isHTML) {
    var key = new URL(req.url).pathname;   // ? 뒤는 빼고 담는다(새 Response로 감싸면 그 안의 주소도 빠진다). 예전 공유 링크(?칸=값)의 숫자가 이 기기의 캐시에 남지 않게
    e.respondWith(fetch(req).then(function (res) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(key, new Response(copy.body, copy)); }); return res; })
      .catch(function () { return caches.match(key).then(function (r) { return r || caches.match('404.html'); }); }));
  } else {
    e.respondWith(caches.match(req).then(function (r) { return r || fetch(req).then(function (res) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); return res; }); }));
  }
});
""" % (sw_version(), json.dumps([asset(a) for a in assets] + ALL_HTML, ensure_ascii=False))
write("sw.js", sw)

# sitemap
SITEMAP_FILES = []   # 사이트맵에 넣은 쪽. rss.xml도 이 쪽만 싣는다
def url(f, freq, pri):
    if is_noindex(f): return ""   # 검색 제외 쪽은 사이트맵에도 넣지 않는다 (site_core.is_noindex)
    SITEMAP_FILES.append(f)
    return f"  <url>\n    <loc>{BASE + ('' if f == 'index.html' else f)}</loc>\n    <lastmod>{PAGE_DATES[f]['modified']}</lastmod>\n    <changefreq>{freq}</changefreq>\n    <priority>{pri}</priority>\n  </url>\n"
sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
sm += url("index.html", "weekly", "1.0")
for t in TOOLS: sm += url(t[0], "monthly", "0.9")
for r in REFS: sm += url(r[0], "monthly", "0.6")
for h in HUBS: sm += url(h[0], "monthly", "0.6")
for g in GUIDES: sm += url(g[0], "monthly", "0.7")
for x in TABLES: sm += url(x[0], "daily" if x[0] in (SCHEDULE_PAGE, RESULT_PAGE, LH_PAGE, SALE_PAGE, APT_PAGE, VILLA_PAGE, OFFI_PAGE, ONBID_PAGE, RENT_PAGE, TOWN_PAGE, WEEK_PAGE, STATS_PAGE) else "monthly", "0.8")
for x in FORMS: sm += url(x[0], "monthly", "0.7")
sm += url("glossary.html", "weekly", "0.8")
for f in TERM_HTML: sm += url(f, "monthly", "0.6")
for d in DOCS: sm += url(d[0], "yearly", "0.3")
sm += "</urlset>\n"
write("sitemap.xml", sm)

# rss.xml — 네이버 서치어드바이저 「요청 → RSS 제출」용 (2026-11-30)
# 네이버 색인이 11/03 뒤로 약 120쪽에서 멈춰 그 뒤에 올린 글이 수집되지 않아 넣었다. 네이버는 RSS로 새 글을 빨리 가져간다.
# 사이트맵과 같은 쪽을 수정일 최신순으로 싣는다. 날짜는 사이트맵 lastmod와 같은 PAGE_DATES의 수정일이고,
# lastBuildDate도 그중 가장 늦은 날이라 빌드를 다시 돌려도 결과가 같다(멱등). 빌드한 시각을 넣으면 멱등이 깨진다.
import html as _html
from datetime import date as _date
from xml.sax.saxutils import escape as _esc
def rfc822(d):
    y, m, dd = map(int, d.split("-"))
    wd = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][_date(y, m, dd).weekday()]
    mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]
    return f"{wd}, {dd:02d} {mon} {y} 00:00:00 +0900"
def head_text(f, src, pat):
    m = re.search(pat, src, re.S)
    assert m, f + ": rss.xml에 넣을 제목·설명이 없습니다"
    return _esc(_html.unescape(m.group(1).strip()))
rss_files = sorted(sorted(SITEMAP_FILES), key=lambda f: (PAGE_DATES[f]["modified"], PAGE_DATES[f]["published"]), reverse=True)
rss = ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n'
       '  <title>전국부동산계산기</title>\n'
       f'  <link>{BASE}</link>\n'
       '  <description>월세 실부담부터 양도세, 연봉 실수령액까지 계산기와 안내 글</description>\n'
       '  <language>ko</language>\n'
       f'  <lastBuildDate>{rfc822(PAGE_DATES[rss_files[0]]["modified"])}</lastBuildDate>\n'
       f'  <atom:link href="{BASE}rss.xml" rel="self" type="application/rss+xml"/>\n')
for f in rss_files:
    src = read(f); link = BASE + ('' if f == 'index.html' else f)
    title = head_text(f, src, r'<title>(.*?)</title>')
    desc = head_text(f, src, r'<meta name="description" content="(.*?)">')
    pub = rfc822(PAGE_DATES[f]["modified"])
    rss += (f'  <item>\n    <title>{title}</title>\n    <link>{link}</link>\n    <guid isPermaLink="true">{link}</guid>\n'
            f'    <description>{desc}</description>\n    <pubDate>{pub}</pubDate>\n  </item>\n')
rss += "</channel>\n</rss>\n"
write("rss.xml", rss)

# ---------- 클라우드플레어용 주소 규칙(2027-01-02). 깃허브는 /rent처럼 .html을 뗀 주소도 열어 주므로, 거기서는 .html 주소로 넘긴다 ----------
# 「/」는 html_handling이 none이면 404가 되어 첫 줄이 꼭 있어야 한다. 쪽 목록에만 달려 있어 자료를 받은 빌드에서도 바뀌지 않는다
PAGE_FILES = sorted(f for f in os.listdir(ROOT) if f.endswith(".html"))
write("tools/cloudflare/_redirects", "# 빌드가 만든다(tools/build/build.py). 손으로 고치지 말 것\n/ /index.html 200\n/index / 301\n"
      + "".join(f"/{f[:-5]} /{f} 301\n" for f in PAGE_FILES if f != "index.html"))
save_page_dates()
print("완료")
