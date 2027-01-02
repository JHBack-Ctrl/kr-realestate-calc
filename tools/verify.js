// 사이트 전체 검증 — 커밋 전에 돌린다.
//
//   node tools/verify.js              저장소 루트를 검사
//   node tools/verify.js <사이트폴더>   다른 폴더(예: 배포 재현본)를 검사
//   --shots <폴더>   스크린샷 저장 위치 (기본: 시스템 임시 폴더)
//   --no-shots      스크린샷 생략
//
// 스크린샷은 검사 대상 폴더 안에 저장하지 않는다. 한 번 저장소에 떨어져서 커밋되고
// 사이트에까지 올라간 적이 있다(2026-09). 폴더 안을 가리키면 거부한다.
//
// 날짜: 브라우저 시계를 REF_DATE로 고정해서 돌린다. D-day·"다음 기한"처럼 오늘에 따라
// 바뀌는 값이 있어서, 고정하지 않으면 날짜가 지나면서 사이트는 멀쩡한데 실패가 뜬다.
//
// 기대값: 연봉·퇴직금은 js/salary.js·js/severance.js의 요율로 계산한 값이다.
// 1월에 요율 상수를 바꾸면 여기 기대값도 새 요율로 다시 뽑아서 바꿔야 한다.
//
// 종료 코드: 실패가 있으면 1, Playwright가 없으면 2.

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* 로컬에 없으면 전역 설치를 찾는다 */ }
  try {
    const root = require('child_process').execSync('npm root -g', { encoding: 'utf8' }).trim();
    return require(path.join(root, 'playwright'));
  } catch (e) {
    console.error('Playwright를 찾을 수 없습니다. `npm i -g playwright` 후 `npx playwright install chromium`을 실행하세요.');
    process.exit(2);
  }
}

// ---------------------------------------------------------------- 인자
const args = process.argv.slice(2);
let shots = path.join(os.tmpdir(), 'site-verify-shots');
let rootArg = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--no-shots') shots = null;
  else if (args[i] === '--shots') shots = path.resolve(args[++i]);
  else rootArg = args[i];
}
const ROOT = path.resolve(rootArg || path.join(__dirname, '..'));
if (shots && (shots === ROOT || shots.startsWith(ROOT + path.sep))) {
  console.error('스크린샷 폴더가 검사 대상 안에 있습니다: ' + shots + '\n다른 폴더를 --shots로 주거나 --no-shots를 쓰세요.');
  process.exit(2);
}
if (shots) fs.mkdirSync(shots, { recursive: true });

const BASE = pathToFileURL(ROOT).href + '/';
const PAGES = fs.readdirSync(ROOT).filter(f => f.endsWith('.html')).sort();
const TOOL_PAGES = PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('id="sticky-monthly"'));   // 하단 결과 막대가 있는 계산기
// 사이트맵에 있는 쪽 = 검색에 넣는 쪽. 나머지는 noindex여야 한다 (site_core.is_noindex 한 곳에서 정함)
const SITEMAP = new Set((fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').match(/<loc>[^<]+<\/loc>/g) || [])
  .map(l => l.replace(/<\/?loc>/g, '').replace(/^https?:\/\/[^/]+\//, '') || 'index.html'));

// 기대값을 만든 날. 브라우저의 "오늘"이 이 날로 고정된다.
const REF_DATE = new Date(2026, 8, 21);                       // 2026-09-21
const dday = (y, m, d) => 'D-' + Math.round((new Date(y, m - 1, d) - REF_DATE) / 86400000);

let fails = 0;
function expect(label, got, want) {
  const ok = String(got).trim() === String(want); if (!ok) fails++;
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}: ${got}${ok ? '' : '  (기대값 ' + want + ')'}`);
}
function near(label, got, want, tol) {
  const g = Number(String(got).replace(/[^\d.-]/g, '')); const ok = Math.abs(g - want) <= tol; if (!ok) fails++;
  console.log(`${ok ? '  ok ' : '  FAIL'} ${label}: ${got}${ok ? '' : '  (기대값 약 ' + want + ')'}`);
}

(async () => {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
  await ctx.route('**ads-partners.coupang.com/**', r => r.fulfill({ contentType: 'text/html', body: '' }));   // 광고 iframe — 검사할 때 쿠팡에 접속하지 않게
  await ctx.route('**cdn.jsdelivr.net/**', r => r.abort());   // 웹폰트 — 검사와 무관, 오프라인에서도 돌게
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(page.url().split('/').pop() + ': ' + e.message));
  const get = async id => (await page.textContent('#' + id)).trim();
  const type = async (id, v) => { await page.fill('#' + id, ''); await page.type('#' + id, v); };
  const toggle = async id => page.click(`#${id} ~ .knob`);
  // 라디오는 숨겨진 input이라 page.check({force})가 가끔 다른 요소를 눌러 실패한다(#40에서 한 번 겪음). 값을 직접 바꾸고 change를 보낸다.
  const radio = async (name, value) => page.evaluate(([n, v]) => { const r = document.querySelector(`input[name="${n}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }, [name, value]);
  // 같은 주소를 이어서 열면 브라우저가 앞 검사의 history.state(공유 링크 값)를 되살린다. 빈 쪽을 한 번 거쳐 새로 연다(2027-01-02 겪음)
  const fresh = async p => { await page.goto(BASE + p); await page.evaluate(() => localStorage.clear()); await page.goto('about:blank'); await page.goto(BASE + p); };

  console.log(`검사 대상: ${ROOT}`);
  console.log(`기준일: 2026-09-21 (브라우저 시계 고정)`);

  // ------------------------------------------------------------ 구조
  console.log('--- 페이지 구조 (' + PAGES.length + '쪽) ---');
  for (const f of PAGES) {
    await page.goto(BASE + f);
    const r = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('script[type="application/ld+json"]').forEach(s => { try { JSON.parse(s.textContent); } catch (e) { bad.push('JSON-LD'); } });
      if (document.querySelectorAll('h1').length !== 1) bad.push('h1=' + document.querySelectorAll('h1').length);
      // SVG 안의 <title>도 센다. 네이버 진단이 "<title> 요소가 2개 이상"으로 잡는다(rent.html 그래프, 2026-10)
      if (document.querySelectorAll('title').length !== 1) bad.push('title=' + document.querySelectorAll('title').length);
      if (!document.querySelector('#theme-toggle')) bad.push('theme-btn');
      if (!document.querySelector('link[rel=canonical]')) bad.push('canonical');
      const links = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && !/^(https?:|#|mailto:)/.test(h));
      const ids = [...document.querySelectorAll('[id]')].map(e => e.id); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
      if (dup.length) bad.push('dup-id:' + [...new Set(dup)].join(','));
      // 입력칸 오른쪽 단위(원/㎡, 개월 등)가 숫자와 겹치지 않는지: 오른쪽 여백 ≥ 단위 폭 + 오른쪽 12px + 간격 4px.
      // 숨은 칸도 재려고 단위 글자 폭은 같은 글꼴의 보이지 않는 span으로 잰다(site_core.fit_suffixes, 2026-11)
      document.querySelectorAll('.input-wrap .suffix').forEach(s => {
        const inp = s.parentNode.querySelector('input'); if (!inp || !s.textContent.trim()) return;
        const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:' + getComputedStyle(s).fontSize;
        probe.textContent = s.textContent; document.body.appendChild(probe);
        const need = probe.getBoundingClientRect().width + 12 + 4; probe.remove();
        if (parseFloat(getComputedStyle(inp).paddingRight) < need) bad.push('단위 겹침:' + (inp.id || '?') + '(' + s.textContent + ')');
      });
      const robots = document.querySelector('meta[name=robots]');
      const desc = document.querySelector('meta[name=description]');
      return { bad, links, noindex: !!(robots && /noindex/.test(robots.content)), sw: document.documentElement.scrollWidth, text: document.body.innerText.length, desc: desc ? desc.content.length : 0,
               relGuides: document.querySelectorAll('.related-guides .tool-card').length };
    });
    // 계산기 쪽마다 결과 아래 「함께 읽는 안내 글」이 있어야 한다(site_core.TOOL_GUIDES, 2026-10)
    if (TOOL_PAGES.includes(f) && !r.relGuides) r.bad.push('관련 안내 글 없음');
    if (r.sw > 391) r.bad.push('overflow390=' + r.sw);
    if (r.desc > 160) r.bad.push('description=' + r.desc + '자');   // 검색 결과에서 잘리지 않게 160자 이내
    // 사이트맵과 noindex가 엇갈리면 안 된다. 안내 글과 홈은 반드시 검색에 들어가야 한다.
    if (SITEMAP.has(f) === r.noindex) r.bad.push(r.noindex ? 'noindex인데 사이트맵에 있음' : '사이트맵에 없는데 noindex 아님');
    if ((f.startsWith('guide-') || f === 'index.html') && r.noindex) r.bad.push('안내 글·홈이 noindex');
    for (const l of new Set(r.links)) {
      const target = l.split('#')[0].split('?')[0];
      if (target !== '' && !fs.existsSync(path.join(ROOT, target))) r.bad.push('link:' + l);
    }
    if (r.bad.length) { fails++; console.log(`FAIL ${f.padEnd(34)} ${String(r.text).padStart(5)}자  ${r.bad.join(' ')}`); }
  }

  // 폰 폭 세 가지(320·360·412px)에서 페이지 전체가 옆으로 밀리는지, 표가 자기 상자 밖으로 잘리는지.
  // 표는 글자 칸 줄바꿈(site_core.fit_tables) → 좁은 글자(css) → 줄마다 세로로 풀기(common.js fitTables) 순서로 상자 안에 넣는다.
  // 2026-11: 「상자 안에서 옆으로 밀리면 통과」였을 때 표 76개가 폰에서 오른쪽이 잘려 있었다(사용자 제보, guide-officetel)
  const tableOver = () => page.evaluate(() => [...document.querySelectorAll('.table-wrap')].map((w, i) => ({ i, over: w.clientWidth ? w.scrollWidth - w.clientWidth : 0 })).filter(x => x.over > 1).map(x => '#' + x.i + '(+' + x.over + 'px)'));
  for (const w of [320, 360, 412]) {
    await page.setViewportSize({ width: w, height: 844 });
    for (const f of PAGES) {
      await page.goto(BASE + f);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w + 1) { fails++; console.log(`FAIL ${f.padEnd(34)} overflow${w}=${sw}`); }
      await page.waitForFunction(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));   // 계산기가 그린 표를 fitTables가 다시 잴 때까지
      const cut = await tableOver();
      if (cut.length) { fails++; console.log(`FAIL ${f.padEnd(34)} ${w}px에서 표가 잘림 ${cut.join(' ')}`); }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  // 표 처리 방식이 실제로 먹는지: 글자 칸 줄바꿈, 세로로 풀기, 넓어지면 다시 표로
  await page.goto(BASE + 'guide-officetel.html');
  expect('표 글자 칸 줄바꿈(오피스텔 글)', await page.$eval('.table-wrap td.tx', e => getComputedStyle(e).whiteSpace), 'normal');
  expect('열 여섯인 표는 폰에서 세로로', await page.$$eval('.table-wrap table', ts => ts.filter(t => t.classList.contains('stack')).length >= 1), true);
  expect('세로로 푼 칸에 열 제목', await page.$eval('.tbl.stack td[data-th]', e => e.getAttribute('data-th').length > 0), true);
  await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForFunction(() => !document.querySelector('.tbl.stack'));
  expect('넓은 화면에서는 다시 표', await page.$$eval('.tbl.stack', e => e.length), 0);
  await page.setViewportSize({ width: 360, height: 844 }); await page.goto(BASE + 'guide-salary-table.html');
  expect('표 숫자 칸은 한 줄(연봉 표 글, 360px)', await page.$$eval('.table-wrap table:not(.stack) td:not(.tx):not(.wr)', es => es.length > 40 && es.every(e => getComputedStyle(e).whiteSpace === 'nowrap')), true);
  expect('줄 많은 숫자 표는 360px에서도 표 그대로', await page.$$eval('.tbl.stack', e => e.length), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(`  구조 검사 끝 (390px·320px·360px·412px) — 검색 대상 ${SITEMAP.size}쪽, 검색 제외 ${PAGES.length - SITEMAP.size}쪽`);
  // rss.xml(네이버 RSS 제출용)은 빌드가 사이트맵과 같은 쪽으로 만든다. 어긋나면 빌드를 다시 돌리지 않은 것
  const rssItems = fs.readFileSync(path.join(ROOT, 'rss.xml'), 'utf8').match(/<item>[\s\S]*?<\/item>/g) || [];
  const rssLinks = new Set(rssItems.map(i => ((i.match(/<link>([^<]+)<\/link>/) || [])[1] || '').replace(/^https?:\/\/[^/]+\//, '') || 'index.html'));
  expect('rss.xml 쪽 = 사이트맵 쪽', rssItems.length === SITEMAP.size && [...SITEMAP].every(f => rssLinks.has(f)), true);
  expect('rss.xml 항목마다 제목·설명·날짜', rssItems.every(i => /<title>[^<]+<\/title>/.test(i) && /<description>[^<]+<\/description>/.test(i) && /<pubDate>[^<]+<\/pubDate>/.test(i)), true);

  // 용어·표 쪽(2026-12-27): 검색 제목·설명이 쪽마다 다르고, 문장이 중간에서 잘리지 않으며, 규제지역 이름은 상수 하나(site_core.REG_*)와 글이 같다
  { const raw = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), strip = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    const terms = PAGES.filter(f => /^term-/.test(f)), ti = f => (raw(f).match(/<title>([^<]*)/) || [])[1] || '', de = f => (raw(f).match(/<meta name="description" content="([^"]*)/) || [])[1] || '';
    expect('용어 제목·설명: 틀에 박힌 말이나 잘린 문장 없음', terms.filter(f => /뜻과 확인 방법/.test(ti(f) + de(f)) || /…/.test(de(f)) || !/[.다요]$/.test(de(f))).join(',') || '없음', '없음');
    expect('용어 제목·설명이 서로 다름', [new Set(terms.map(ti)).size, new Set(terms.map(de)).size].join(' '), `${terms.length} ${terms.length}`);
    const gl = raw('glossary.html'); expect('용어 사전: 용어마다 뜻과 헷갈리는 점', [(gl.match(/헷갈리는 점/g) || []).length >= terms.length, terms.every(f => gl.includes(f))].join(' '), 'true true');
    const jo = strip(raw('term-jojeongdaesangjiyeok.html')), cash = strip(raw('guide-cash-to-buy-home.html'));
    for (const n of ['과천', '광명', '하남', '의왕', '구리', '분당', '수정', '중원', '장안', '팔달', '영통', '동안', '수지', '기흥', '동탄']) expect(`조정대상지역 표에 ${n}`, jo.includes(n), true);
    expect('조정대상지역 수가 글과 용어에서 같음', [/경기 12곳/.test(jo), /경기 3곳/.test(jo), /경기 15곳/.test(cash), /경기 15곳/.test(strip(raw('term-ltv.html')))].join(' '), 'true true true true');
    for (const f of ['table-acquisition-tax.html', 'table-capital-gains-tax.html', 'table-brokerage-fee.html', 'table-subscription-points.html', 'base-rate-history.html']) expect(`${f} 함께 보는 계산기와 글`, raw(f).includes('함께 보는 계산기와 글'), true);
    expect('세율표의 기준 달', ['table-acquisition-tax.html', 'table-capital-gains-tax.html'].filter(f => /2026년 1월 기준/.test(raw(f))).join(',') || '없음', '없음');
    // 안내 글에서 자료 쪽으로 가는 한 줄(site_core.GUIDE_NOW): 글마다 하나, 링크 하나, 표나 목록 안이 아니라 소제목 끝
    { const now = PAGES.filter(f => /^guide-/.test(f)).map(f => [f, raw(f).match(/<p class="see-now">[\s\S]*?<\/p>(?=\s*(<h2|<\/div>))/g) || [], (raw(f).match(/class="see-now"/g) || []).length]).filter(x => x[2]);
      expect('안내 글의 자료 쪽 한 줄', [now.length >= 39, now.every(x => x[2] === 1 && x[1].length === 1 && (x[1][0].match(/<a href="/g) || []).length === 1)].join(' '), 'true true');
      for (const p of ['rent-price', 'my-town', 'villa-price', 'officetel-price', 'public-auction', 'bank-rates']) expect(`안내 글에서 ${p}로 가는 길`, now.some(x => x[1][0].includes(`href="${p}.html"`)), true); }
    const gi = raw('guides.html'); expect('안내 글 목록: 묶음마다 먼저 읽을 글 하나', (gi.match(/먼저 읽을 글 <a /g) || []).length, 9);
    // 검색 결과에 보이는 설명의 금액은 본문에도 있어야 한다(만원 단위로 줄여 적은 것은 앞자리로 본다)
    const bad = []; for (const f of PAGES) { const h = raw(f); if (/name="robots" content="noindex/.test(h)) continue; const d = (h.match(/name="description" content="(.*?)"/) || [])[1] || '', b = (h.match(/<main[\s\S]*?<\/main>/) || [''])[0].replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '');
      for (const x of d.match(/\d[\d,]*(?:억(?: [\d,]+만)?|만)(?: [\d,]+)?원/g) || []) if (!b.includes(x.replace(/원$/, '').replace(/\s/g, ''))) bad.push(`${f} ${x}`); }
    expect('검색 설명의 금액이 본문에 있음', bad.join(' / '), ''); }

  // ------------------------------------------------------------ 계산기 값
  console.log('--- 계산기 ---');
  await fresh('renewal.html');
  await page.fill('#start', '2025-03-01'); await page.fill('#months', '24'); await type('deposit', '50000000'); await type('rent', '600000');
  expect('갱신 상태', await get('out-status'), '가능'); expect('갱신 만기', await get('out-end'), '2027-03-01');
  expect('갱신 시작', await get('out-wstart'), '2026-09-01'); expect('갱신 마감', await get('out-wend'), '2026-12-31');
  expect('갱신 D-day', await get('out-big'), dday(2026, 12, 31));
  await page.fill('#baseRate', '3');   // term-gaesinyogugwon.html은 「기준금리 3%면」으로 적은 예시. 기본값(지금 기준금리)이 바뀌어도 그 금리로 대조한다(2026-11-26 인상)
  expect('보증금 5%', await get('out-dep-cap'), '52,500,000'); expect('월세 5%', await get('out-rent-cap'), '630,000'); expect('환산 상한', await get('out-equiv-cap'), '203,700,000');
  expect('환산 보증금', await get('out-equiv'), '194,000,000');   // term-gaesinyogugwon.html
  expect('묵시적 갱신 해지 효력일', await get('out-terminate'), '2026-12-21');   // term-muksijeokgaesin.html (시계 9/21 + 3개월)
  await type('deposit', '10000000'); await type('rent', '500000'); expect('갱신 월세 50만 상한', await get('out-rent-cap'), '525,000');   // term-gwallibi.html
  await type('deposit', '300000000'); await type('rent', '0'); expect('전세 3억 갱신 상한', await get('out-dep-cap'), '315,000,000');
  // 계약갱신 계산기: 기준금리 3%(전환율 5%)에서 보증금·월세를 섞어 바꿀 때의 환산 보증금. guide-renewal-rent-increase.html은 지금 기준금리로 빌드가 계산하므로 아래 「전세·월세 글」 블록에서 대조
  await page.fill('#baseRate', '3');
  await type('rent', '62500'); expect('전세3억+월6.25만 환산', await get('out-equiv'), '315,000,000');
  await type('rent', '100000'); expect('전세3억+월10만 환산', await get('out-equiv'), '324,000,000');
  await type('deposit', '200000000'); await type('rent', '500000'); expect('2억/50만 환산', await get('out-equiv'), '320,000,000'); expect('2억/50만 환산 상한', await get('out-equiv-cap'), '336,000,000');
  for (const [d, r, want] of [['210000000', '525000', '336,000,000'], ['200000000', '566666', '335,999,840'], ['200000000', '570000', '336,800,000'], ['100000000', '983333', '335,999,920'], ['100000000', '1000000', '340,000,000']]) {
    await type('deposit', d); await type('rent', r); expect(`갱신 제안 ${d}/${r}`, await get('out-equiv'), want);
  }
  await type('deposit', '200000000'); await type('rent', '500000');
  for (const [br, eq, cap] of [['2.75', '326,315,789', '342,631,579'], ['3.25', '314,285,714', '330,000,000']]) { await page.fill('#baseRate', br); expect(`갱신 기준 ${br} 환산`, await get('out-equiv'), eq); expect(`갱신 기준 ${br} 상한`, await get('out-equiv-cap'), cap); }

  await fresh('tax-calendar.html');
  await page.fill('#acqDate', '2026-08-15'); await page.fill('#saleDate', '2026-08-15');
  expect('세금달력 다음', await get('out-next-name'), '취득세 신고·납부 마감'); expect('세금달력 날짜', await get('out-next-date'), '2026-10-14');
  expect('세금달력 D', await get('out-big'), dday(2026, 10, 14)); expect('세금달력 건수', await get('out-count'), '4');
  const rows = await page.$$eval('#event-body tr th', ths => ths.map(t => t.textContent)); expect('양도세 예정신고', rows.includes('2026-10-31'), true);
  // '말일부터 N개월'은 N개월 뒤 달의 말일. 말일에 월을 더하면 30·31일이 엇갈려 틀리던 것(2026-10 수정) 회귀 방지
  const evDates = async () => page.$$eval('#event-body tr th', ths => ths.map(t => t.textContent));
  await page.fill('#saleDate', '2026-06-15'); expect('예정신고 6월 양도 → 8/31', (await evDates()).includes('2026-08-31'), true);
  await page.fill('#saleDate', '2026-11-02'); expect('예정신고 11월 양도 → 1/31', (await evDates()).includes('2027-01-31'), true);
  await page.fill('#saleDate', '2026-12-10'); expect('예정신고 12월 양도 → 2/28', (await evDates()).includes('2027-02-28'), true);
  await page.selectOption('#acqCause', 'gift'); await page.fill('#acqDate', '2026-08-15'); expect('증여 취득세 8월 → 11/30', (await evDates()).includes('2026-11-30'), true);
  await page.selectOption('#acqCause', 'inherit'); await page.fill('#acqDate', '2026-08-15'); expect('상속 취득세 8월 → 2/28', (await evDates()).includes('2027-02-28'), true);
  expect('상속 취득세 외국 주소 9개월 안내', /6개월\. 돌아가신 분이나 상속인의 주소가 외국이면 9개월/.test(await page.textContent('#event-body')), true);   // 지방세법 20조 1항(2027-01-01 시행)
  // guide-cgt-filing.html — 양도일별 예정·확정신고 기한(취득일을 비워 양도 쪽 날짜만 보이게), 매수인 취득세 60일
  await page.fill('#acqDate', '');
  for (const [sd, pre, fin] of [['2026-06-01', '2026-08-31', '2027-05-31'], ['2026-06-30', '2026-08-31', '2027-05-31'], ['2026-08-31', '2026-10-31', '2027-05-31'], ['2026-11-02', '2027-01-31', '2027-05-31'],
                                ['2026-12-31', '2027-02-28', '2027-05-31'], ['2027-01-01', '2027-03-31', '2028-05-31'], ['2027-02-10', '2027-04-30', '2028-05-31'], ['2027-03-10', '2027-05-31', '2028-05-31'], ['2027-12-15', '2028-02-29', '2028-05-31']]) {
    await page.fill('#saleDate', sd); expect(`신고기한 ${sd} → ${pre} / ${fin}`, (await evDates()).join(' '), `${pre} ${fin}`);
  }
  await page.fill('#saleDate', ''); await page.selectOption('#acqCause', 'sale'); await page.fill('#acqDate', '2026-11-02'); expect('매매 취득세 11/2 → 1/1', (await evDates()).includes('2027-01-01'), true);

  await fresh('moving.html');
  await page.fill('#moveDate', '2026-10-01');
  expect('이사 D', await get('out-big'), dday(2026, 10, 1)); expect('전입신고 기한', await get('out-report'), '2026-10-15'); expect('자동차', await get('out-car'), '2026-10-31');
  await page.check('#m1'); await page.check('#m2'); expect('이사 진행', (await get('out-done')).startsWith('2 /'), true);

  await fresh('rate-compare.html');
  await type('principal', '100000000'); await page.fill('#years', '10'); await page.fill('#fixedRate', '5'); await page.fill('#varRate', '5'); await page.fill('#varChange', '0');
  expect('고정 월상환', await get('out-fixed-pay'), '1,060,655'); expect('변동 첫달', await get('out-var-first'), '1,060,655'); expect('총이자 차이 0', await get('out-big'), '0');
  await page.fill('#varChange', '1'); expect('상승 시 고정 유리', (await get('out-kicker')).startsWith('고정'), true);

  // 8억 예시 버튼 — 취득세율을 8억 1주택 실효세율(2.56%)로 채워야 한다. 지우기는 기본값 1.1%로 되돌린다.
  await fresh('buy-vs-rent.html');
  await page.click('.chip[data-preset="flat"]');
  expect('8억 예시 취득세율', await page.inputValue('#acqRate'), '2.56');
  expect('매매 총비용', await get('out-buy-total'), '172,880,000'); expect('전세 총비용', await get('out-j-total'), '81,500,000'); expect('차이', await get('out-big'), '91,380,000'); expect('손익분기', await get('out-be'), '2.19%');
  await page.click('.chip[data-preset="clear"]');
  expect('지우기 후 취득세율', await page.inputValue('#acqRate'), '1.1');

  // guide-buy-vs-rent.html 본문 숫자 — 6억 매매 / 4억 전세, 나머지는 기본 비율
  await fresh('buy-vs-rent.html');
  await type('price', '600000000'); await type('loan', '300000000'); await page.fill('#loanRate', '4.0');
  await type('jeonse', '400000000'); await type('jLoan', '160000000'); await page.fill('#jRate', '3.5');
  expect('6억 매매 총비용', await get('out-buy-total'), '120,900,000'); expect('4억 전세 총비용', await get('out-j-total'), '65,200,000'); expect('6억/4억 손익분기', await get('out-be'), '1.79%');

  // guide-deposit-vs-rent.html 본문 숫자 — 두 매물 비교, 대출금리 4.5%에서 두 값이 같아짐
  await fresh('rent.html');
  if (!(await page.isChecked('#ab-toggle'))) await toggle('ab-toggle');
  await type('rent', '700000'); await type('maint', '100000'); await type('deposit', '10000000');
  await type('b-rent', '550000'); await type('b-maint', '100000'); await type('b-deposit', '50000000');
  await page.fill('#months', '24');
  await radio('mode', 'loan'); await page.fill('#rate', '4.5');
  expect('보증금 A 4.5%', await get('ab-a-total'), '837,500'); expect('보증금 B 4.5%', await get('ab-b-total'), '837,500');
  await page.fill('#rate', '3');
  expect('보증금 A 3%', await get('ab-a-total'), '825,000'); expect('보증금 B 3%', await get('ab-b-total'), '775,000'); expect('보증금 2년 차이', await get('ab-d-cum'), '1,200,000');

  // guide-jeonse-vs-monthly.html 본문 표 — 전세 2억 vs 보증금 2천/월세 60만, 관리비 10만. 4%에서 같아짐
  await fresh('rent.html');
  await type('rent', '600000'); await type('maint', '100000'); await type('deposit', '20000000'); await type('jeonse', '200000000');
  for (const [r, j, m] of [['2', '433,333', '733,333'], ['3', '600,000', '750,000'], ['4', '766,667', '766,667'], ['5', '933,333', '783,333']]) {
    await page.fill('#rate', r); await page.fill('#jeonseRate', r);
    expect(`전세vs월세 ${r}% 전세`, await get('cv-jeonse-total'), j); expect(`전세vs월세 ${r}% 월세`, await get('cv-rent-total'), m);
  }
  await page.fill('#rate', '3'); await page.fill('#jeonseRate', '3'); expect('같아지는 전세금 3%', await get('cv-needed-jeonse'), '260,000,000');
  await page.fill('#jeonseRate', '3.75'); expect('혼합 금리 전세', await get('cv-jeonse-total'), '725,000');
  await type('rent', '487800'); await page.fill('#rate', '3'); await page.fill('#jeonseRate', '3'); expect('세액공제 반영 월세 3%', await get('cv-rent-total'), '637,800');
  await page.fill('#rate', '3.252'); await page.fill('#jeonseRate', '3.252');
  expect('세액공제 반영 갈림길 3.252% 전세', await get('cv-jeonse-total'), '642,000'); expect('세액공제 반영 갈림길 3.252% 월세', await get('cv-rent-total'), '642,000');

  // 전월세 전환율 계산기 — 전세 3억 → 보증금 1억, 기준금리별 법정 상한(guide-conversion.html은 지금 기준금리로 빌드가 계산, 아래 「전세·월세 글」 블록에서 대조)
  await fresh('conversion.html');
  await type('jeonse', '300000000'); await type('deposit', '100000000'); await page.fill('#marketRate', '6');
  for (const [br, want] of [['2.5', '750,000'], ['3', '833,333'], ['3.5', '916,667']]) { await page.fill('#baseRate', br); expect(`전환 기준 ${br}% 법정`, await get('out-big'), want); }
  await page.fill('#baseRate', '3'); expect('전환 시장 6%', (await get('out-market')).replace(/\s/g, ''), '1,000,000원/월');
  await radio('mode', 'm2j'); await type('rent', '900000');
  expect('역전환 5%', await get('out-big'), '316,000,000');
  await page.fill('#marketRate', '6'); expect('역전환 시장 6%', (await get('out-market')).replace(/[^\d,]/g, ''), '280,000,000');

  // 중개보수 계산기 — 구간 경계, 70배 환산, 오피스텔(금액별 표는 guide-brokerage-table.html, 6억 부가세 포함 264만원은 guide-brokerage.html)
  await fresh('fee.html');
  for (const [v, want] of [['600000000', '2,400,000'], ['890000000', '3,560,000'], ['900000000', '4,500,000'], ['1200000000', '7,200,000'], ['1500000000', '10,500,000']]) { await type('price', v); expect(`복비 매매 ${v}`, await get('out-fee'), want); }
  await radio('deal', 'jeonse');
  for (const [v, want] of [['400000000', '1,200,000'], ['600000000', '2,400,000']]) { await type('price', v); expect(`복비 전세 ${v}`, await get('out-fee'), want); }
  await radio('deal', 'monthly'); await type('deposit', '5000000'); await type('rent', '400000');
  expect('복비 월세 70배', await get('out-fee'), '165,000');
  await radio('kind', 'officetel'); await radio('deal', 'sale'); await type('price', '300000000');
  expect('복비 오피스텔 3억', await get('out-fee'), '1,500,000');
  // guide-buying-costs.html — 주택 매매 상한과 부가세
  await radio('kind', 'house'); await radio('deal', 'sale');
  for (const [v, fee, vat] of [['600000000', '2,400,000', '240,000'], ['750000000', '3,000,000', '300,000'], ['900000000', '4,500,000', '450,000']]) { await type('price', v); expect(`복비 ${v}`, await get('out-fee'), fee); expect(`복비 부가세 ${v}`, await get('out-vat'), vat); }
  // table-brokerage-fee.html 계산 예시 중 한도액 행
  await radio('kind', 'house'); await type('price', '45000000'); expect('복비 매매 4,500만 한도', await get('out-fee'), '250,000');
  await type('price', '150000000'); expect('복비 매매 1.5억', await get('out-fee'), '750,000');
  await radio('deal', 'jeonse'); await type('price', '80000000'); expect('복비 전세 8천 한도', await get('out-fee'), '300,000');

  // table-acquisition-tax.html 계산 예시
  await fresh('acquisition-tax.html');
  const acq = async (label, price, sit, large, first, want, hi = false) => {   // hi: 생애최초 한도 300만원
    await page.selectOption('#situation', sit);
    if ((await page.isChecked('#large')) !== large) await toggle('large');
    if ((await page.isChecked('#firstHome')) !== first) await toggle('firstHome');
    if (first && (await page.isChecked('#first300')) !== hi) await toggle('first300');
    await type('price', price); expect(label, await get('out-total'), want);
  };
  await acq('취득세 6억', '600000000', 'one', false, false, '6,600,000');
  await acq('취득세 7.5억', '750000000', 'one', false, false, '16,500,000');
  await acq('취득세 9억', '900000000', 'one', false, false, '29,700,000');
  await acq('취득세 10억 85초과', '1000000000', 'one', true, false, '35,000,000');
  await acq('취득세 8억 조정2', '800000000', 'adj2', false, false, '67,200,000');
  await acq('취득세 8억 조정3', '800000000', 'adj3', false, false, '99,200,000');
  await acq('취득세 3억 생애최초', '300000000', 'one', false, true, '1,300,000');
  await acq('취득세 3억 생애최초 한도 300만원', '300000000', 'one', false, true, '300,000', true); expect('취득세 3억 생애최초 한도 300만원 실효세율', await get('out-effective'), '0.10');
  { const ex = fs.readFileSync(path.join(ROOT, 'table-acquisition-tax.html'), 'utf8').replace(/<[^>]+>/g, ''); for (const x of ['3억 · 생애최초 (한도 200만원)0.43%130만원', '3억 · 생애최초 (한도 300만원)0.10%30만원']) expect(`취득세율표 예시 「${x}」`, ex.includes(x), true); }
  // term-jojeongdaesangjiyeok.html — 6억 두 번째 집
  await acq('취득세 6억 비조정 2주택', '600000000', 'nonadj2', false, false, '6,600,000');
  await acq('취득세 6억 조정 2주택', '600000000', 'adj2', false, false, '50,400,000');
  // guide-buying-costs.html
  await acq('취득세 9억 85초과', '900000000', 'one', true, false, '31,500,000');
  await acq('취득세 6억 생애최초', '600000000', 'one', false, true, '4,600,000');
  await acq('취득세 4억 생애최초', '400000000', 'one', false, true, '2,400,000');
  // term-jeonyongmyeonjeok.html — 85㎡ 초과 농특세 0.2% (8억이면 160만원 차이)
  await acq('취득세 8억 85이하', '800000000', 'one', false, false, '20,504,000'); const small = Number((await get('out-total')).replace(/,/g, ''));
  await acq('취득세 8억 85초과', '800000000', 'one', true, false, '22,104,000'); expect('85㎡ 농특세 차이', Number((await get('out-total')).replace(/,/g, '')) - small, 1600000);
  // guide-acquisition-6-9.html — 6~9억 세율은 %로 소수점 둘째 자리까지 반올림(지방세법 제11조 제1항 제8호 나목).
  // 반올림 없이 2.333…%를 곱하던 것(2026-10 수정) 회귀 방지. 6.7575억은 1.505% → 1.51%가 되는 경계
  for (const [v, want] of [['610000000', '7,179,700'], ['650000000', '9,509,500'], ['700000000', '12,859,000'], ['850000000', '24,964,500'], ['890000000', '28,684,700'], ['910000000', '30,030,000']]) await acq(`취득세 ${v}`, v, 'one', false, false, want);
  await acq('취득세 8억 세율', '800000000', 'one', false, false, '20,504,000'); expect('8억 취득세율', await get('out-tax-rate'), '2.33');
  await type('price', '675750000'); expect('6.7575억 취득세율', await get('out-tax-rate'), '1.51');
  await acq('취득세 7억 85초과', '700000000', 'one', true, false, '14,259,000');
  await acq('취득세 7억 생애최초', '700000000', 'one', false, true, '10,859,000');
  await acq('취득세 8억 생애최초', '800000000', 'one', false, true, '18,504,000');
  // guide-mixed-use-acquisition.html — 상가주택 12억(1주택, 주택 부분 85㎡ 이하) 주택 비율별, 주택 부분만 중과
  await fresh('acquisition-tax.html'); await radio('kind', 'mixed');
  for (const [sh, want] of [['30', '42,600,000'], ['50', '34,200,000'], ['60', '36,336,000'], ['70', '40,584,000'], ['90', '41,160,000'], ['100', '39,600,000']]) {
    await type('houseShare', sh); await acq(`상가주택 12억 주택 ${sh}%`, '1200000000', 'one', false, false, want);
  }
  await type('houseShare', '60'); await type('price', '1200000000');
  expect('상가주택 주택분', await get('out-house-sum'), '14,256,000'); expect('상가주택 상가분', await get('out-shop-sum'), '22,080,000');
  expect('상가주택 세율 표시', await get('out-tax-rate'), '1.8 / 4'); expect('상가주택 실효세율', await get('out-effective'), '3.03');
  await acq('상가주택 조정 2주택', '1200000000', 'adj2', false, false, '82,560,000'); expect('상가주택 조정2 주택분', await get('out-house-sum'), '60,480,000');
  await acq('상가주택 조정 3주택', '1200000000', 'adj3', false, false, '111,360,000'); expect('상가주택 조정3 주택분', await get('out-house-sum'), '89,280,000');
  await radio('kind', 'house'); await acq('주택 12억', '1200000000', 'one', false, false, '39,600,000');
  await radio('kind', 'nonhouse'); await type('price', '1200000000'); expect('상가 12억', await get('out-total'), '55,200,000');
  await page.click('.chip[data-preset="mixed12"]'); expect('상가주택 예시 버튼', await get('out-total'), '36,336,000');

  // guide-repayment.html 본문 — 30년 3억, 거치 1년
  await fresh('loan.html');
  await type('principal', '300000000'); await page.fill('#rate', '4'); await page.fill('#months', '360'); await page.fill('#grace', '0');
  expect('30년 원리금 첫달', await get('c-an-first'), '1,432,246'); expect('30년 원금 첫달', await get('c-pr-first'), '1,833,333'); expect('30년 원금 총이자', await get('c-pr-int'), '180,500,000');
  // term-wonrigeum-gyundeung.html — 상환 스케줄의 잔액
  const sched = async n => page.$$eval('#schedule tr', (rs, n) => { const r = rs.find(r => r.children[0] && r.children[0].textContent.trim() === String(n)); return r ? [...r.children].map(c => c.textContent.trim()) : []; }, n);
  await radio('method', 'annuity'); expect('원리금 60회 잔액', (await sched(60))[4], '271,342,539'); expect('원리금 120회 잔액', (await sched(120))[4], '236,351,878'); expect('원리금 120회 이자', (await sched(120))[3], '789,980');
  await radio('method', 'principal'); expect('원금 60회 잔액', (await sched(60))[4], '250,000,000'); expect('원금 120회 납입', (await sched(120))[1], '1,502,778');
  expect('만기일시 총이자', await get('c-bu-int'), '360,000,000');
  // guide-buying-costs.html — 상환 스케줄 1~12회 합계
  const year1 = async () => page.$$eval('#schedule tr', rs => { let i = 0, pay = 0; for (const r of rs) { const c = r.children; const k = parseInt(c[0] && c[0].textContent); if (k >= 1 && k <= 12) { i += Number(c[3].textContent.replace(/,/g, '')); pay += Number(c[1].textContent.replace(/,/g, '')); } } return i + '/' + pay; });
  await radio('method', 'annuity'); expect('첫해 원리금균등 이자/납입', await year1(), '11903842/17186952');
  await radio('method', 'principal'); expect('첫해 원금균등 이자/납입', await year1(), '11816666/21816667');
  await radio('method', 'bullet'); expect('첫해 만기일시', await year1(), '12000000/12000000');
  await radio('method', 'annuity');
  await type('principal', '420000000'); expect('4.2억 월 상환', await get('c-an-first'), '2,005,144'); expect('4.2억 첫해 이자', (await year1()).split('/')[0], '16665378');
  await type('principal', '300000000');
  // term-geochigigan.html — 3억 4% 30년 거치 1년·3년
  await page.fill('#grace', '12'); expect('거치1년 후 상환', await get('c-an-last'), '1,457,920'); expect('거치1년 총이자', await get('c-an-int'), '219,356,298');
  await page.fill('#grace', '36'); expect('거치3년 후 상환', await get('c-an-last'), '1,515,625'); expect('거치3년 총이자', await get('c-an-int'), '227,062,355');
  await page.fill('#grace', '0');
  await radio('method', 'principal'); expect('원금 120회 잔액', (await sched(120))[4], '200,000,000'); expect('원금 145회 납입', (await sched(145))[1], '1,433,333'); expect('원금 146회 납입(원리금보다 적어짐)', (await sched(146))[1], '1,430,556');
  await radio('method', 'annuity');
  await type('principal', '100000000'); await page.fill('#rate', '4.5'); await page.fill('#months', '120'); await page.fill('#grace', '12');
  expect('거치 후 원리금', await get('c-an-last'), '1,127,759'); expect('거치 총이자', await get('c-an-int'), '26,298,000');
  await page.fill('#grace', '0'); await radio('method', 'principal'); expect('1억 원금균등 56·57회 납입', [(await sched(56))[1], (await sched(57))[1]].join('/'), '1,036,458/1,033,333');   // 원리금균등 1,036,384원보다 적어지는 달

  // guide-area-84.html 본문 — 같은 단지 59㎡·84㎡ 평당가, 오피스텔 전용 42㎡
  await fresh('area.html');
  await radio('priceUnit', 'sqm');
  await type('price', '600000000'); await page.fill('#area', '59'); near('59㎡ 6억 평당', await get('out-per-pyeong'), 33618153, 1);
  await type('price', '800000000'); await page.fill('#area', '84'); near('84㎡ 8억 평당', await get('out-per-pyeong'), 31483667, 1);
  await page.fill('#sqm', '42'); expect('42㎡ 평', await get('out-pyeong'), '12.71');
  // term-jeonyongmyeonjeok.html
  for (const [m2, py] of [['59', '17.85'], ['84', '25.41'], ['114', '34.49']]) { await page.fill('#sqm', m2); expect(`${m2}㎡ 평`, await get('out-pyeong'), py); }
  await radio('priceUnit', 'pyeong'); await type('price', '800000000'); await page.fill('#area', '34'); near('8억 공급34평 평당', await get('out-per-pyeong'), 23529412, 1);

  // term-gwallibi.html — 월세·관리비 나누기: 실부담은 같고 세액공제는 다름
  await fresh('rent.html');
  for (const [r, m] of [['600000', '100000'], ['500000', '200000']]) { await type('rent', r); await type('maint', m); await type('deposit', '10000000'); await page.fill('#rate', '3'); expect(`실부담 ${r}+${m}`, await get('out-monthly'), '725,000'); }
  await fresh('rent-tax-credit.html');
  for (const id of ['homeless', 'housing', 'moved']) if (!(await page.isChecked('#' + id))) await page.evaluate(i => { const e = document.getElementById(i); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); }, id);
  await type('income', '50000000'); await page.fill('#months', '12');
  await type('rent', '600000'); expect('세액공제 월세 60만', await get('out-credit'), '1,224,000');
  await type('rent', '500000'); expect('세액공제 월세 50만', await get('out-credit'), '1,020,000');
  { const h = fs.readFileSync(path.join(ROOT, 'term-gwallibi.html'), 'utf8'), t = (h.match(/<table[\s\S]*?<\/table>/) || [''])[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    for (const w of ['72만 5,000원 72만 5,000원', '122만 4,000원 102만원', '63만원 52만 5,000원']) expect('관리비 용어 표 ' + w, t.includes(w), true); }
  // guide-rent-credit-refund.html — 총급여·월세별 1년 공제액, 한도 1,000만원, 8천 초과, 7개월, 전입 안 함
  for (const [inc, r, want] of [['50000000', '400000', '816,000'], ['50000000', '900000', '1,700,000'], ['70000000', '600000', '1,080,000'], ['70000000', '900000', '1,500,000'], ['81000000', '600000', '0']]) {
    await type('income', inc); await type('rent', r); expect(`세액공제 ${inc}/${r}`, await get('out-credit'), want);
  }
  await type('income', '50000000'); await type('rent', '600000'); await page.fill('#months', '7'); expect('세액공제 7개월', await get('out-credit'), '714,000');
  await page.fill('#months', '12'); await toggle('moved'); expect('세액공제 전입 안 함', await get('out-credit'), '0');
  { // 같은 글의 해별 표: 그해 공제율·한도로 셈한 공제액과 다섯 해 합계, 지방소득세를 더한 환급
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    await page.goto(BASE + 'guide-rent-credit-refund.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' '), sum = [0, 0];
    for (const [y, rate, cap, due] of [[2021, 12, 750, 2027], [2022, 17, 750, 2028], [2023, 17, 750, 2029], [2024, 17, 1000, 2030], [2025, 17, 1000, 2031]]) {
      const c = [60, 70].map((m, i) => { const x = Math.min(m * 12, cap) * rate * 100; sum[i] += x; return krw(x); }); expect(`놓친 월세 글 ${y}년`, t.includes(`${y}년${c.join('')}${due}년 3월 10일`), true);
    }
    expect('놓친 월세 글 다섯 해 합계', t.includes(`공제액은 모두 ${krw(sum[0])}, 70만원이면 ${krw(sum[1])}`), true);
    for (const [label, x] of [['5,000만원 · 40만원', 816000], ['5,000만원 · 60만원', 1224000], ['5,000만원 · 90만원', 1700000], ['7,000만원 · 60만원', 1080000], ['7,000만원 · 90만원', 1500000]]) expect(`놓친 월세 글 ${label} 지방소득세`, t.includes(`${label}${krw(x)}${krw(Math.round(x * 1.1))}`), true);
  }

  // guide-subscription-notice-date.html 본문 숫자 — 공고일만 바꿔 점수 변화
  await fresh('subscription.html');
  await page.fill('#birth', '1995-11-15'); await page.fill('#dependents', '0'); await page.fill('#account', '2020-11-20');
  await page.fill('#notice', '2027-11-10'); expect('청약 11/10 총점', await get('out-total'), '17');
  await page.fill('#notice', '2027-11-15'); expect('청약 11/15 무주택', await get('out-homeless'), '6'); expect('청약 11/15 총점', await get('out-total'), '19');
  await page.fill('#notice', '2027-11-20'); expect('청약 11/20 총점', await get('out-total'), '20');
  await page.fill('#notice', '2035-11-19'); expect('청약 통장 만점 전날', await get('out-total'), '43'); await page.fill('#notice', '2035-11-20'); expect('청약 통장 만점', await get('out-total'), '44');
  await page.fill('#notice', '2040-11-15'); expect('청약 혼자 최대', await get('out-total'), '54');
  await page.fill('#birth', '1993-03-10'); await page.fill('#account', '2016-09-01');   // 두 기념일이 떨어진 예
  for (const [d, h, a, t] of [['2027-03-09', '8', '12', '25'], ['2027-03-10', '10', '12', '27'], ['2027-08-31', '10', '12', '27'], ['2027-09-01', '10', '13', '28']]) { await page.fill('#notice', d); expect(`청약 기념일 ${d}`, [await get('out-homeless'), await get('out-account'), await get('out-total')].join('/'), [h, a, t].join('/')); }
  await page.fill('#birth', '1995-11-15'); await page.fill('#account', '2020-11-20');
  if (!(await page.isChecked('#married'))) await toggle('married');
  await page.fill('#marriage', '2023-11-15'); await page.fill('#dependents', '1'); await page.fill('#notice', '2027-11-20');
  expect('청약 28세 혼인 무주택', await get('out-homeless'), '10'); expect('청약 28세 혼인 총점', await get('out-total'), '29');
  // table-subscription-points.html 계산 예시 — 30세 전 혼인, 부양가족 3명
  await page.fill('#birth', '1986-03-10'); await page.fill('#marriage', '2014-05-20'); await page.fill('#dependents', '3'); await page.fill('#account', '2014-06-01');
  await page.fill('#notice', '2026-11-20'); expect('가점표 예시 무주택', await get('out-homeless'), '26'); expect('가점표 예시 통장', await get('out-account'), '14'); expect('가점표 예시 총점', await get('out-total'), '60');
  await page.fill('#notice', '2027-06-01'); expect('가점표 예시 반년 뒤', await get('out-total'), '63');

  // guide-yield-vacancy.html 본문의 '반영 후' 값 — 계산기 PRESETS.small
  await fresh('yield.html');
  await page.click('.chip[data-preset="small"]');
  expect('상가 총투자', await get('out-cap'), '5.34'); expect('상가 자기자본', await get('out-coc'), '5.59'); expect('상가 순영업', await get('out-noi'), '25,500,000');
  // 예시 버튼의 부대비용은 상가 취득세 4.6% + 중개보수 상한 0.9%(부가세 별도). 글의 공실률 표도 계산기와 대조
  for (const pre of ['small', 'mid']) { await page.click(`.chip[data-preset="${pre}"]`); const n = async id => Number((await page.inputValue('#' + id)).replace(/,/g, '')); expect(`상가 예시 ${pre} 부대비용 5.5%`, await n('cost'), Math.round(await n('price') * 0.055)); }
  await page.click('.chip[data-preset="small"]');
  for (const [v, cap, coc] of [['0', '5.65', '6.13'], ['10', '5.03', '5.05'], ['10.4', '5.00', '5.00'], ['15', '4.71', '4.50'], ['20', '4.40', '3.96'], ['30', '3.77', '2.88']]) { await page.fill('#vacancy', v); await page.dispatchEvent('#vacancy', 'input'); expect(`상가 공실 ${v}% 총투자`, await get('out-cap'), cap); expect(`상가 공실 ${v}% 자기자본`, await get('out-coc'), coc); }
  { await page.goto(BASE + 'guide-yield-vacancy.html'); const yt = (await page.textContent('main')).replace(/\s+/g, ''); for (const row of ['5.65%6.13%', '5.34%5.59%', '5.03%5.05%', '4.71%4.50%', '4.40%3.96%', '3.77%2.88%']) expect('상가 공실 글 표 ' + row, yt.includes(row), true);
    for (const [stay, gap, v, cap] of [[24, 1, '4.0', '5.40'], [24, 3, '11.1', '4.96'], [24, 6, '20.0', '4.40'], [60, 3, '4.8', '5.35'], [60, 6, '9.1', '5.08'], [60, 12, '16.7', '4.61']]) {   // 빈 달을 공실률로 바꾼 표
      expect(`상가 공실 글 ${stay}개월 살고 ${gap}개월 빔`, (gap / (stay + gap) * 100).toFixed(1), v); await fresh('yield.html'); await page.click('.chip[data-preset="small"]'); await page.fill('#vacancy', v); await page.dispatchEvent('#vacancy', 'input'); expect(`상가 공실 ${v}% 총투자`, await get('out-cap'), cap); expect('상가 공실 글 표 ' + v, yt.includes(`${v}%${cap}%`), true); } }

  // 공익사업 수용 감면: 2025년 양도분부터 15·45%와 한 해 2억원, 그 전은 10·40%와 1억원. 자경농지는 1억원 그대로
  for (const [d, r, want, note] of [['2024-11-02', 'exp_cash', '462,393,150', '감면 10% 적용, 연 1억원'], ['2024-11-02', 'exp_bond5', '413,596,500', '감면 40% 적용, 연 1억원'], ['2026-11-02', 'exp_cash', '427,721,775', '감면 15% 적용, 연 2억원'], ['2026-11-02', 'exp_bond5', '308,048,325', '감면 45% 적용, 연 2억원'], ['2026-11-02', 'farmland', '377,558,500', '감면 100% 적용, 연 1억원']]) {
    await fresh('capital-gains-tax.html'); await type('salePrice', '3000000000'); await type('acqPrice', '300000000'); await page.fill('#acqDate', '2010-05-01'); await page.fill('#saleDate', d); await page.selectOption('#reduction', r);
    expect(`감면 ${d} ${r}`, await get('out-total'), want); expect(`감면 ${d} ${r} 안내`, (await page.textContent('#judge-list')).includes(note), true); expect(`감면 ${d} ${r} 5년 한도 안내`, (await page.textContent('#judge-list')).includes('5년 동안 합쳐 ' + (note.includes('2억원') ? '3억원' : '2억원')), true); }
  // guide-prepayment.html 본문 표의 '1년' 행과 같은 값
  await fresh('prepayment.html'); expect('중도상환 처음 수수료율', await page.inputValue('#feeRate'), '0.6');
  await type('amount', '100000000'); await page.fill('#feeRate', '1.2'); await page.fill('#period', '36');
  await page.fill('#start', '2025-09-21'); await page.fill('#pay', '2026-09-21');
  expect('중도상환 1년 비율', await get('out-ratio'), '66.70'); expect('중도상환 1년 수수료', await get('out-fee'), '800,365');
  // term-jungdosanghwan.html 계산 예시 — 3억, 0.6%, 3년, 2025-03-01 실행
  await type('amount', '300000000'); await page.fill('#feeRate', '0.6'); await page.fill('#start', '2025-03-01');
  for (const [d, want] of [['2025-09-01', '1,497,810'], ['2026-03-01', '1,200,547'], ['2027-03-01', '601,095'], ['2028-02-01', '47,628'], ['2028-03-01', '0']]) { await page.fill('#pay', d); expect(`중도상환 3억 ${d}`, await get('out-fee'), want); }
  await page.fill('#feeRate', '1.2'); await page.fill('#pay', '2026-03-01'); expect('중도상환 3억 1.2% 1년', await get('out-fee'), '2,401,095');
  // guide-refinance.html — 3억, 실행 2025-03-01, 경과 6개월~2년 6개월
  for (const [fr, d, want] of [['1.2', '2025-09-01', '2,995,620'], ['1.2', '2026-09-01', '1,796,715'], ['1.2', '2027-03-01', '1,202,190'], ['1.2', '2027-09-01', '597,810'], ['0.6', '2026-09-01', '898,358'], ['0.6', '2027-09-01', '298,905']]) {
    await page.fill('#feeRate', fr); await page.fill('#pay', d); expect(`갈아타기 수수료 ${fr}% ${d}`, await get('out-fee'), want);
  }
  await type('amount', '200000000'); await page.fill('#feeRate', '1.2'); await page.fill('#pay', '2026-03-01'); expect('갈아타기 수수료 2억 1.2% 1년', await get('out-fee'), '1,600,730');

  await fresh('jeonse-insurance.html');
  await page.click('.chip[data-preset="ok"]'); expect('보증 ok', await get('out-big'), '가입 가능성 높음'); expect('보증 상한', await get('out-max'), '450,000,000');
  await page.click('.chip[data-preset="risky"]'); expect('보증 risky', await get('out-big'), '가입 어려움'); expect('보증 상한2', await get('out-max'), '350,000,000');

  await fresh('jeonse-fraud-check.html');
  await page.click('.chip[data-preset="risky"]'); expect('위험 전세가율', await get('out-ratio'), '100.00'); await toggle('r1'); expect('위험 점수', await get('out-score'), '60'); expect('위험 등급', await get('out-big'), '높음');

  // term-jeonsegayul.html 계산 예시
  await fresh('jeonse-fraud-check.html');
  await type('price', '300000000'); await type('deposit', '240000000'); await type('senior', '0'); expect('전세가율 80', await get('out-ratio'), '80.00');
  await type('senior', '30000000'); expect('전세가율 선순위 포함', await get('out-ratio'), '90.00');
  await type('senior', '0'); await type('price', '270000000'); expect('전세가율 집값 하락', await get('out-ratio'), '88.89');
  // term-kkangtongjeonse.html · term-geunjeodanggwon.html
  await type('price', '300000000'); await type('deposit', '280000000'); expect('깡통 93.33', await get('out-ratio'), '93.33');
  await type('price', '250000000'); expect('깡통 112', await get('out-ratio'), '112.00');
  await type('price', '500000000'); await type('deposit', '200000000'); await type('senior', '240000000'); expect('근저당 88', await get('out-ratio'), '88.00');
  // guide-jeonse-ratio.html — 시세 3억에서 10·20·30% 하락, 보증금 2.1·2.4·2.7억
  await type('senior', '0');
  for (const [pr, ratios] of [['300000000', ['70.00', '80.00', '90.00']], ['270000000', ['77.78', '88.89', '100.00']], ['240000000', ['87.50', '100.00', '112.50']], ['210000000', ['100.00', '114.29', '128.57']]]) {
    await type('price', pr); for (const [k, dep] of ['210000000', '240000000', '270000000'].entries()) { await type('deposit', dep); expect(`전세가율 ${pr}/${dep}`, await get('out-ratio'), ratios[k]); }
  }
  await type('price', '300000000'); await type('deposit', '210000000'); expect('전세가율 70% 점수', await get('out-score'), '15');
  await type('senior', '30000000'); expect('2.1억+근저당 3천', await get('out-ratio'), '80.00'); expect('전세가율 80% 점수', await get('out-score'), '35');
  await type('senior', '60000000'); expect('2.1억+근저당 6천', await get('out-ratio'), '90.00');
  await type('senior', '0'); await type('price', '280000000'); expect('공시 2억 빌라 2.1억', await get('out-ratio'), '75.00'); await type('deposit', '260000000'); expect('공시 2억 빌라 2.6억', await get('out-ratio'), '92.86');
  await fresh('jeonse-insurance.html');
  await page.selectOption('#region', 'metro'); await type('price', '500000000'); await type('multi', '0'); await page.fill('#term', '24'); await page.fill('#elapsed', '0');
  for (const id of ['registered', 'broker']) if (!(await page.isChecked('#' + id))) await toggle(id);
  const ins = async (label, dep, sen, verdict, max) => { await type('deposit', dep); await type('senior', sen); expect(label + ' 판정', await get('out-big'), verdict); if (max) expect(label + ' 상한', await get('out-max'), max); };
  await ins('보험 근저당2.4억 보증금2억', '200000000', '240000000', '가입 가능성 높음', '210,000,000');
  await ins('보험 근저당2.4억 보증금2.5억', '250000000', '240000000', '가입 어려움');
  await ins('보험 근저당3.2억', '200000000', '320000000', '가입 어려움', '0');
  await ins('보험 4.5억', '450000000', '0', '가입 가능성 높음', '450,000,000');
  await ins('보험 4.6억', '460000000', '0', '가입 어려움');
  // guide-jeonse-ratio.html — 주택가격 3억 기준 상한, 집값 하락, 빌라 공시가격 2억 × 140%(상한은 그 90%)
  await type('price', '300000000');
  await ins('보험 3억 근저당0', '210000000', '0', '가입 가능성 높음', '270,000,000');
  await ins('보험 3억 2.8억', '280000000', '0', '가입 어려움');
  await ins('보험 3억 근저당3천', '240000000', '30000000', '가입 가능성 높음', '240,000,000');
  await ins('보험 3억 근저당6천', '210000000', '60000000', '가입 가능성 높음', '210,000,000');
  await ins('보험 3억 근저당1.9억', '100000000', '190000000', '가입 어려움'); expect('근저당1.9억 미충족 2', await get('out-fail'), '2');
  for (const [pr, max] of [['270000000', '243,000,000'], ['240000000', '216,000,000'], ['280000000', '252,000,000']]) { await type('price', pr); await ins(`보험 ${pr} 상한`, '210000000', '0', '가입 가능성 높음', max); }
  await ins('보험 빌라 2.3억', '230000000', '0', '가입 가능성 높음');
  await ins('보험 빌라 2.6억', '260000000', '0', '가입 어려움');
  // guide-jeonse-insurance-fail.html — 공시가격 3억 빌라 × 140% = 4억 2,000만원, 상한 3억 7,800만원
  await type('price', '420000000'); await ins('보험 공시 3억 빌라', '300000000', '0', '가입 가능성 높음', '378,000,000');

  // term-dsr.html · term-ltv.html 숫자 — 연소득 5천, 시세 6억, LTV 70%, 4.5%, 30년, DSR 40%
  await fresh('dsr.html');
  await type('income', '50000000'); await type('value', '600000000'); await page.fill('#ltv', '70'); await type('senior', '0'); await type('existing', '0');
  await page.fill('#rate', '4.5'); await page.fill('#years', '30'); await page.fill('#dsr', '40');
  await page.fill('#stress', '0'); expect('DSR 스트레스 0', await get('out-dsr'), '328,935,265');
  for (const [st, want] of [['0.38', '314,755,367'], ['0.75', '301,820,987'], ['1.2', '287,158,070']]) { await page.fill('#stress', st); expect(`DSR 스트레스 ${st}`, await get('out-dsr'), want); }   // term-stress-dsr.html
  await page.fill('#stress', '1.5'); expect('DSR 스트레스 1.5', await get('out-dsr'), '277,986,024'); expect('DSR 월 상환', await get('out-monthly'), '1,408,514');
  await page.fill('#years', '40'); expect('DSR 40년', await get('out-dsr'), '302,912,640'); await page.fill('#years', '30');
  await type('existing', '6000000'); expect('DSR 기존 대출', await get('out-dsr'), '194,590,217'); await type('existing', '0');
  await type('value', '397000000'); expect('경계 아래 LTV', (await get('out-binding')).startsWith('LTV'), true);
  await type('value', '398000000'); expect('경계 위 DSR', (await get('out-binding')).startsWith('DSR'), true);
  await type('value', '600000000'); await type('income', '80000000'); expect('연8천 한도', await get('out-limit'), '420,000,000'); expect('연8천 DSR', await get('out-dsr'), '444,777,638');
  await type('income', '100000000'); await type('senior', '50000000'); expect('선순위 5천', await get('out-limit'), '370,000,000');
  await type('senior', '0'); await page.fill('#ltv', '50'); expect('LTV 50%', await get('out-limit'), '300,000,000');

  // guide-cgt-heavy.html 본문 숫자 — 2016-06-01 취득 5억, 2026-11-02 양도. 중과 가산·유예 종료일이 바뀌면 여기와 글을 같이 고칠 것
  const cgt = async (label, { homes, adj, salePrice = '900000000', acq = '2016-06-01', res = '0', adjAcq = false, special = 'none', newHome = '', sale = '2026-11-02', newAdj = false, newPre = false }, want) => {
    await fresh('capital-gains-tax.html');
    await page.selectOption('#kind', 'house'); await page.selectOption('#dealType', 'sale'); await page.selectOption('#acqCause', 'buy');
    await page.fill('#acqDate', acq); await type('acqPrice', '500000000'); await page.fill('#saleDate', sale); await type('salePrice', salePrice);
    await page.selectOption('#homes', homes); await page.fill('#resMonths', res);
    await page.selectOption('#special', special); if (newHome) await page.fill('#newHomeDate', newHome);
    for (const [id, on] of [['newAdj', newAdj], ['newPreContract', newPre]]) if ((await page.isChecked('#' + id)) !== on) await page.evaluate(i => { const e = document.getElementById(i); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); }, id);
    if ((await page.isChecked('#adjAcquired')) !== adjAcq) await page.evaluate(() => { const e = document.getElementById('adjAcquired'); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); });
    if ((await page.isChecked('#adjArea')) !== adj) await page.evaluate(() => { const e = document.getElementById('adjArea'); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(label, await get('out-total'), want);
  };
  await cgt('양도세 비조정 2주택 차익4억', { homes: '2', adj: false }, '111,166,000');
  expect('양도세 예정신고 기한 11/2 양도', (await page.textContent('#judge-list')).includes('2027-01-31'), true);
  await cgt('양도세 조정 2주택 중과', { homes: '2', adj: true }, '233,816,000');
  await cgt('양도세 조정 3주택 중과', { homes: '3', adj: true }, '277,541,000');
  expect('양도세 2026 중과 신고 시점 부칙 경고', (await page.textContent('#judge-list')).includes('2027년 1월 1일 이후에 예정·확정신고'), true);
  expect('양도세 2026 중과 부칙 경고에 지방소득세', (await page.textContent('#judge-list')).includes('지방소득세 예정·확정신고를 2027년 1월 1일 이후에 하면 0.5%p·1.0%p입니다'), true);
  // 2027·2028년 한시 완화(2026-12-22 공포): 같은 집을 그해 11월 2일에 양도. guide-cgt-heavy.html 「2027·2028년에 팔면」 표
  const cgtY = async (label, homes, adj, sale, want, acq = '2016-06-01') => {
    await fresh('capital-gains-tax.html');
    await page.selectOption('#kind', 'house'); await page.selectOption('#dealType', 'sale'); await page.selectOption('#acqCause', 'buy');
    await page.fill('#acqDate', acq); await type('acqPrice', '500000000'); await page.fill('#saleDate', sale); await type('salePrice', '900000000');
    await page.selectOption('#homes', homes); await page.fill('#resMonths', '0');
    if ((await page.isChecked('#adjArea')) !== adj) await page.evaluate(() => { const e = document.getElementById('adjArea'); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(label, await get('out-total'), want);
  };
  for (const [sale, two, three] of [['2027-11-02', '168,228,500', '190,091,000'], ['2028-11-02', '190,091,000', '211,953,500'], ['2029-11-02', '233,816,000', '277,541,000']]) {
    // 지방소득세를 지방세법 세율로 따로 셈해 견준다: 92조 1항(3억~5억원 4%, 누진공제 259만 4,000원) + 103조의3 10·11항의 가산(천분율)
    const LADD = { 2027: [5, 10], 2028: [10, 15], 2029: [20, 30] }[sale.slice(0, 4)], local = k => Math.round(397500000 * (40 + LADD[k]) / 1000 - 2594000).toLocaleString('en-US');
    await cgtY(`양도세 ${sale.slice(0, 4)} 조정 2주택`, '2', true, sale, two); expect(`지방소득세 ${sale.slice(0, 4)} 조정 2주택`, await get('out-local'), local(0));
    await cgtY(`양도세 ${sale.slice(0, 4)} 조정 3주택`, '3', true, sale, three); expect(`지방소득세 ${sale.slice(0, 4)} 조정 3주택`, await get('out-local'), local(1));
  }
  await cgtY('양도세 2027 조정 2주택 완화 문구', '2', true, '2027-11-02', '168,228,500'); expect('양도세 2027 완화 문구', (await page.textContent('#judge-list')).includes('2027년 양도분 한시 완화'), true);
  expect('중과 글 2027년 지방소득세(국세의 10%)', await get('out-local'), '15,293,500'); expect('중과 글 2027년 과세표준', await get('out-base'), '397,500,000');
  expect('양도세 2027 완화에 지방소득세 가산', (await page.textContent('#judge-list')).includes('2026년 12월 31일 공포된 지방세법으로 0.5%p(원래 2.0%p)로 함께 낮아져'), true);
  { const at = async f => { await page.goto(BASE + f); return (await page.textContent('main')).replace(/\s+/g, ' '); };
    // 2026-12-31 공포된 지방세법(법률 제22177호)·지방세특례제한법(제22178호)을 반영한 문장. 공포 전 문장이 되살아나지 않는지도 본다
    for (const [f, ...want] of [
      ['guide-cgt-heavy.html', `1억 6,822만원 가운데 ${Math.floor((397500000 * 0.045 - 2594000) / 1e4).toLocaleString('en-US')}만원이 지방소득세`, '2027년 양도분은 2주택 0.5%포인트·3주택 이상 1%포인트, 2028년 양도분은 1%포인트·1.5%포인트', '지방세법 시행령에는 그 기준이 아직 없습니다', '양도세와 지방소득세를 모두 2026년 안에 신고한 경우', '지방세법 부칙 제10조 제2항'],
      ['guide-divorce-home-tax.html', '소득세법과 지방세법 부칙에 정해져 있습니다'], ['inheritance-tax.html', '6개월 안입니다(돌아가신 분이나 상속인의 주소가 외국이면 9개월)'],
      ['guide-2027-real-estate-tax.html', '2주택은 2%p에서 2027년 0.5%p, 2028년 1%p가 되고, 3주택 이상은 3%p에서 1%p, 1.5%p', '2029년분까지 3년 늘었습니다', '지방주거복지세는 담배소비세에만'],
      ['guide-relocation-cgt.html', '지방세특례제한법 제167조의2', '2029년 말까지 늘었습니다', '파는 날 6개월 전부터 6개월 뒤까지', '이사 가려고 먼저 산 집은 시행령에서 정하는 집이면 갖고 있어도', '그 일이 생긴 달의 말일부터 2개월'],
      ['capital-gains-tax.html', '2027년 양도분은 +0.5/+1.0%p, 2028년은 +1.0/+1.5%p', '지방소득세도 감면받은 양도소득세의 10%만큼', '지방세법 부칙 제10조 제2항', '지방세법 시행령에는 그 기준이 아직 없습니다'],
      ['guide-property-tax.html', '2026년 12월 31일 공포된 지방세법으로 2029년분까지'], ['guide-property-tax-table.html', '2026년 12월 31일 공포된 지방세법으로 2029년분까지'], ['property-tax.html', '2026년 12월 31일 공포된 지방세법으로 2029년분까지'],
      ['guide-car-tax-prepay.html', '2026년 12월 31일 공포된 지방세법', '2029년 6월 30일까지(렌터카 회사가 중소기업이면 2031년 6월 30일까지)', '배기량으로 세금을 매기는 승용차면'],
      ['tax-calendar.html', '상속 취득세 기한은 9개월', '그날 6개월 기한이 아직 지나지 않은 상속에도'], ['term-chwideukse.html', '6개월(돌아가신 분이나 상속인의 주소가 외국이면 9개월)'], ['table-acquisition-tax.html', '6개월(돌아가신 분이나 상속인의 주소가 외국이면 9개월)']]) {
      const t = await at(f); for (const w of want) expect(`${f} 지방세 개정: ${w.slice(0, 24)}`, t.includes(w), true);
      expect(`${f} 공포 전 문장이 없음`, /지방세법 개정안|들어갔는지는 확인하지|그대로 남았는지는|공포된 조문을 보지|10%로 어림한/.test(t), false); } }
  await cgtY('양도세 2027 보유 1년 반은 완화 없음', '2', true, '2027-11-02', '262,350,000', '2026-05-01');
  await cgt('양도세 1주택 비과세', { homes: '1', adj: false }, '0');
  await cgt('양도세 차익1억 비조정', { homes: '2', adj: false, salePrice: '600000000' }, '14,124,000'); expect('차익1억 양도소득세', await get('out-tax'), '12,840,000');   // guide-cgt-filing.html 가산세·분납
  await cgt('양도세 차익1억 중과', { homes: '2', adj: true, salePrice: '600000000' }, '42,003,500');
  await cgt('양도세 차익1억 3주택', { homes: '3', adj: true, salePrice: '600000000' }, '52,728,500');
  await cgt('양도세 차익2억 비조정', { homes: '2', adj: false, salePrice: '700000000' }, '43,901,000'); expect('차익2억 양도소득세', await get('out-tax'), '39,910,000');
  await cgt('양도세 차익2억 중과', { homes: '2', adj: true, salePrice: '700000000' }, '104,071,000');
  await cgt('양도세 차익2억 3주택', { homes: '3', adj: true, salePrice: '700000000' }, '125,796,000');
  await cgt('양도세 5년 보유 비조정', { homes: '2', adj: false, acq: '2021-06-01' }, '128,766,000');
  await cgt('양도세 5년 보유 중과', { homes: '2', adj: true, acq: '2021-06-01' }, '233,816,000');
  // term-jangteukgongje.html — 15억 1주택 고가주택, 거주 기간별
  await cgt('장특공 표2 거주10년', { homes: '1', adj: false, salePrice: '1500000000', res: '120' }, '4,801,500');
  await cgt('장특공 표2 거주2년', { homes: '1', adj: false, salePrice: '1500000000', res: '24' }, '22,093,500');
  await cgt('장특공 거주없음 표1', { homes: '1', adj: false, salePrice: '1500000000', res: '0' }, '43,901,000');
  await cgt('장특공 2주택 15억', { homes: '2', adj: false, salePrice: '1500000000' }, '328,911,000');
  // term-ilsegae-iljutaek.html · term-ilsijeok-2jutaek.html
  await cgt('비과세 보유 1.5년', { homes: '1', adj: false, acq: '2025-05-01' }, '262,350,000');
  await cgt('비과세 조정취득 거주0', { homes: '1', adj: true, adjAcq: true, acq: '2018-06-01' }, '118,206,000');
  await cgt('비과세 조정취득 거주2년', { homes: '1', adj: true, adjAcq: true, acq: '2018-06-01', res: '24' }, '0');
  await cgt('일시적2 3년 안', { homes: '2', adj: false, special: 'temp2', newHome: '2024-06-01' }, '0');
  await cgt('일시적2 3년 넘음', { homes: '2', adj: false, special: 'temp2', newHome: '2023-06-01' }, '111,166,000');
  await cgt('일시적2 1년 안 지나 취득', { homes: '2', adj: false, acq: '2024-01-01', special: 'temp2', newHome: '2024-06-01' }, '146,366,000');
  // guide-temporary-two-homes.html — 기한을 넘긴 조정지역, 차익별, 12억 초과, 거주 요건, 보유 2년 미만
  const t2 = { homes: '2', special: 'temp2' };
  await cgt('일시적2 1년 지나 취득', { ...t2, adj: false, acq: '2024-01-01', newHome: '2025-01-02' }, '0');
  await cgt('일시적2 3년 안 조정', { ...t2, adj: true, newHome: '2024-06-01' }, '0');
  await cgt('일시적2 넘김 조정 중과', { ...t2, adj: true, newHome: '2023-06-01' }, '233,816,000');
  for (const [sp, a, want] of [['600000000', false, '14,124,000'], ['600000000', true, '42,003,500'], ['700000000', false, '43,901,000'], ['700000000', true, '104,071,000']]) await cgt(`일시적2 넘김 ${sp} ${a ? '조정' : '비조정'}`, { ...t2, adj: a, newHome: '2023-06-01', salePrice: sp }, want);
  await cgt('일시적2 15억 3년 안 거주0', { ...t2, adj: false, newHome: '2024-06-01', salePrice: '1500000000' }, '43,901,000');
  await cgt('일시적2 15억 3년 안 거주10년', { ...t2, adj: false, newHome: '2024-06-01', salePrice: '1500000000', res: '120' }, '4,801,500');
  await cgt('일시적2 15억 넘김', { ...t2, adj: false, newHome: '2023-06-01', salePrice: '1500000000' }, '328,911,000');
  await cgt('일시적2 조정취득 거주0', { ...t2, adj: true, adjAcq: true, acq: '2018-06-01', newHome: '2024-06-01' }, '118,206,000');
  await cgt('일시적2 조정취득 거주2년', { ...t2, adj: true, adjAcq: true, acq: '2018-06-01', newHome: '2024-06-01', res: '24' }, '0');
  await cgt('일시적2 종전 1.5년 보유', { ...t2, adj: false, acq: '2025-05-01', newHome: '2026-06-01' }, '262,350,000');
  // 주택 수를 처음 값(1주택)으로 둔 채 골라도 두 채로 보고, 세 채 이상이거나 신주택을 판 뒤에 샀으면 일시적 2주택으로 보지 않는다
  await cgt('일시적2 넘김, 주택 수 1주택', { ...t2, homes: '1', adj: false, newHome: '2023-06-01' }, '111,166,000');
  await cgt('일시적2 신주택 취득일 빈칸, 주택 수 1주택', { ...t2, homes: '1', adj: false }, '111,166,000');
  await cgt('일시적2 3년 안, 3주택', { ...t2, homes: '3', adj: false, newHome: '2025-06-01' }, '111,166,000'); expect('일시적2 3주택 안내', (await page.textContent('#judge-list')).includes('세 채 이상이라'), true);
  await cgt('신주택이 양도일보다 뒤, 2주택', { ...t2, adj: false, newHome: '2026-12-01' }, '111,166,000'); expect('신주택 뒤 안내', (await page.textContent('#judge-list')).includes('신주택 취득일이 양도일보다 뒤라'), true);
  await cgt('신주택이 양도일보다 뒤, 1주택', { ...t2, homes: '1', adj: false, newHome: '2026-12-01' }, '0');
  await cgt('일시적2 2027년 15억 거주10년', { ...t2, adj: false, newHome: '2025-06-01', salePrice: '1500000000', res: '120', sale: '2027-05-03' }, '1,089,000');
  expect('일시적2 2027년 기본공제는 시행령 확인', (await page.textContent('#judge-list')).includes('특례로 1주택이 된 경우에도'), true);
  // 두 집 모두 조정대상지역이면 처분 기한 2년(2026-10-01 양도분부터, 2026-08-04 이후 신주택 취득분)
  await cgt('일시적2 조정 두 집 2년 넘김', { ...t2, adj: true, newAdj: true, newHome: '2026-09-01', sale: '2028-11-02' }, '190,091,000');
  expect('일시적2 조정 두 집 2년 안내', (await page.textContent('#judge-list')).includes('처분 기한은 2년'), true);
  // guide-temporary-two-homes.html 「새 집을 산 날별 마지막 양도일」 표: 기한 날에는 0원, 다음 날에는 세금
  for (const [label, o, lastDay, nextDay, tax] of [['3년', { adj: false, newHome: '2024-06-01' }, '2027-06-01', '2027-06-02', '107,646,000'], ['3년 2월 말', { adj: false, newHome: '2025-02-28' }, '2028-02-28', '2028-02-29', '107,646,000'],
      ['조정 두 집 8/3', { adj: true, newAdj: true, newHome: '2026-08-03' }, '2029-08-03', '2029-08-04', '233,816,000'], ['조정 두 집 8/4', { adj: true, newAdj: true, newHome: '2026-08-04' }, '2028-08-04', '2028-08-05', '190,091,000'],
      ['조정 두 집 11/20', { adj: true, newAdj: true, newHome: '2026-11-20' }, '2028-11-20', '2028-11-21', '190,091,000'], ['종전만 조정 11/20', { adj: true, newHome: '2026-11-20' }, '2029-11-20', '2029-11-21', '233,816,000'],
      ['8/3 이전 계약', { adj: true, newAdj: true, newPre: true, newHome: '2026-09-10' }, '2029-09-10', '2029-09-11', '233,816,000']]) {
    await cgt(`일시적2 기한 ${label} 마지막 날`, { ...t2, ...o, sale: lastDay }, '0'); await cgt(`일시적2 기한 ${label} 다음 날`, { ...t2, ...o, sale: nextDay }, tax);
  }
  await cgt('일시적2 신주택 비조정 3년 안', { ...t2, adj: true, newAdj: false, newHome: '2026-09-01', sale: '2028-11-02' }, '0');
  await cgt('일시적2 조정 두 집 8/3 이전 계약(취득은 9월)', { ...t2, adj: true, newAdj: true, newPre: true, newHome: '2026-09-01', sale: '2028-11-02' }, '0');
  expect('일시적2 8/3 이전 계약 3년 안내', (await page.textContent('#judge-list')).includes('처분 기한 3년을 적용'), true);
  await cgt('일시적2 조정 두 집 8/3 이전 취득', { ...t2, adj: true, newAdj: true, newHome: '2026-07-01', sale: '2028-11-02' }, '0');
  await cgt('일시적2 조정 두 집 2년 안', { ...t2, adj: true, newAdj: true, newHome: '2026-09-01', sale: '2028-08-01' }, '0');

  // term-budambujeungyeo · term-iwolgwase · term-ipjugwon-bunyanggwon — 부담부증여·증여 취득·분양권
  const cgt2 = async (label, o, want) => {
    await fresh('capital-gains-tax.html');
    await page.selectOption('#kind', o.kind || 'house'); await page.selectOption('#dealType', o.deal || 'sale'); await page.selectOption('#acqCause', o.cause || 'buy');
    await page.fill('#acqDate', o.acq); await type('acqPrice', o.acqPrice); await page.fill('#saleDate', o.sale || '2026-11-02'); await type('salePrice', o.salePrice);
    if (o.deal === 'gift_debt') { await type('giftValue', o.giftValue); await type('debt', o.debt); }
    if (o.cause === 'gift') { await page.selectOption('#donorRel', o.rel); await page.fill('#donorDate', o.donorDate); await type('donorPrice', o.donorPrice); }
    if (!o.kind) await page.selectOption('#homes', o.homes || '2');
    if (o.res) await page.fill('#resMonths', o.res);
    expect(label, await get('out-total'), want);
  };
  await cgt2('일반 매매 10억', { acq: '2016-06-01', acqPrice: '500000000', salePrice: '1000000000' }, '146,366,000');
  await cgt2('부담부증여 채무 4억', { deal: 'gift_debt', acq: '2016-06-01', acqPrice: '500000000', salePrice: '1000000000', giftValue: '1000000000', debt: '400000000' }, '43,901,000');
  expect('부담부증여 신고기한 3개월', (await page.textContent('#judge-list')).includes('2027-02-28'), true);
  // 1주택 부담부증여의 12억원은 빚이 아니라 집 전체 값으로(집행기준 89-156-4). 용어 쪽의 두 금액
  const gd = { deal: 'gift_debt', acq: '2016-06-01', acqPrice: '900000000', salePrice: '1500000000', giftValue: '1500000000', debt: '500000000', homes: '1' };
  await cgt2('1주택 부담부증여 15억 빚 5억 거주 10년', { ...gd, res: '120' }, '363,000');
  await cgt2('1주택 부담부증여 15억 빚 5억 거주 없음', gd, '3,481,500');
  await cgt2('1주택 부담부증여 12억은 비과세', { ...gd, salePrice: '1200000000', giftValue: '1200000000' }, '0');
  // 거주 공제율은 공제 보유기간 안에서 산 기간만, 입주권의 인가 전 차익은 과세되는 몫만, 미등기 환산취득가액은 개산공제 0.3%, 이주 감면은 새 집을 판 뒤에 샀어도 비수도권이어야
  { const jl = async () => page.textContent('#judge-list'), set = async (o) => { for (const [k, v] of Object.entries(o)) await page.evaluate(([k, v]) => { const e = document.getElementById(k); if (typeof v === 'boolean') e.checked = v; else e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]); };
    const own = { cause: 'gift', acq: '2023-07-01', acqPrice: '1500000000', salePrice: '2000000000', rel: 'spouse_lineal', donorDate: '2014-03-01', donorPrice: '600000000', homes: '1', res: '150' };
    await cgt2('증여받은 1주택 거주 공제율은 증여 뒤만', { ...own, sale: '2026-12-01' }, '40,573,500'); expect('증여받은 1주택 거주 공제율 안내', (await jl()).includes('안에서 산 기간만 셌습니다'), true);
    await cgt2('증여받은 지 4년 된 1주택 2027년 기본공제 250만원', { ...own, sale: '2027-12-01' }, '34,413,500'); expect('증여받은 1주택 기본공제 안내', (await jl()).includes('가진 기간이 10년이 되지 않아'), true);
    // 동일세대 상속도 공제 보유기간은 상속개시일부터: 거주 공제율 16%, 기본공제 250만원
    await cgt2('동일세대 상속 1주택 2027년', { cause: 'inherit', acq: '2023-01-01', acqPrice: '1200000000', salePrice: '1500000000', homes: '1', res: '150', sale: '2027-11-01' }, '4,933,500'); await set({ sameHousehold: true, decedentDate: '2010-01-01' });
    expect('동일세대 상속 1주택 2027년, 합산', await get('out-total'), '4,933,500'); expect('동일세대 상속 안내', (await jl()).includes('상속을 받기 전에 산 기간까지 10년으로'), true); await set({ basicUsed: true }); expect('기본공제를 이미 썼으면 없이 계산했다고', (await jl()).includes('이미 써서 기본공제 없이'), true);
    const ra = { kind: 'right_assoc', acq: '2010-01-04', acqPrice: '500000000', salePrice: '2000000000', res: '120' }, mp = { mpDate: '2020-01-10', mpValue: '1000000000' };
    await cgt2('1입주권 20억, 인가일 없음', ra, '236,511,000'); await set(mp); expect('1입주권 20억, 인가 전 차익도 과세분만', await get('out-total'), '163,966,000');
    await cgt2('1입주권 부담부증여, 인가일 없음', { ...ra, deal: 'gift_debt', giftValue: '2000000000', debt: '1000000000' }, '102,421,000'); await set(mp); expect('1입주권 부담부증여 20억 빚 10억', await get('out-total'), '68,981,000');
    // 조합원입주권(2026-12-25): 인가 뒤에 산 승계조합원은 비과세·공제 없음, 2년은 인가일까지(이사 나간 날이 있으면 그날까지), 다른 집은 산 날부터 3년, 중과 없음, 분담금은 인가 뒤 차익에서, 환산은 인가일 평가액 기준
    const rt = async (label, want, o, note) => { await fresh('capital-gains-tax.html'); await set({ kind: 'right_assoc', saleDate: '2026-11-02', homes: '1', ...o }); expect('입주권 ' + label, await get('out-total'), want); if (note) expect('입주권 안내 ' + label, (await page.textContent('#out-note')).includes(note) || (await jl()).includes(note), true); };
    const e8 = n => String(Math.round(n * 1e8)), late = { acqDate: '2023-01-10', acqPrice: e8(7), mpDate: '2022-03-10', mpValue: e8(5), salePrice: e8(10) }, og = { acqDate: '2014-05-10', acqPrice: e8(5), mpDate: '2024-05-10', mpValue: e8(8), salePrice: e8(10) };
    await rt('승계 1주택은 비과세 없음', '102,421,000', late, '관리처분인가 뒤에'); await rt('승계 10억 → 15억', '190,366,000', { ...late, acqPrice: e8(10), salePrice: e8(15) }); await rt('승계, 다른 집 1채', '102,421,000', { ...late, homes: '2', special: 'temp2', newHomeDate: '2025-01-10' });
    const y1 = { acqDate: '2023-01-10', acqPrice: e8(5), mpDate: '2024-06-10', mpValue: e8(7), salePrice: e8(10) }; await rt('인가일까지 2년이 안 됨', '190,366,000', y1); await rt('인가 뒤 계속 살아 2년', '0', { ...y1, liveUntil: '2025-02-10' });
    await rt('원조합원 1주택', '0', og); for (const h of ['2', '3']) await rt(`${h}주택 조정이어도 중과 없음`, '163,966,000', { ...og, homes: h, adjArea: true }, '다주택 중과가 붙지 않습니다');
    await rt('다른 집 3년 안, 두 집 조정이어도', '0', { ...og, homes: '2', special: 'temp2', newHomeDate: '2026-09-01', adjArea: true, newAdj: true, saleDate: '2028-11-02' }); await rt('다른 집 3년 넘음', '163,966,000', { ...og, homes: '2', special: 'temp2', newHomeDate: '2023-09-01' });
    await rt('다른 집을 1년 안에 샀어도', '0', { acqDate: '2023-10-10', acqPrice: e8(5), mpDate: '2025-12-10', mpValue: e8(7), salePrice: e8(10), homes: '2', special: 'temp2', newHomeDate: '2024-03-10' });
    for (const sp of ['inherit', 'marriage', 'care', 'rental']) await rt(`특례 ${sp}는 넣지 않음`, '163,966,000', { ...og, homes: '2', special: sp });
    await rt('2027년 기본공제는 250만원', '163,966,000', { acqDate: '2010-01-04', acqPrice: e8(5), mpDate: '2020-01-10', mpValue: e8(10), salePrice: e8(20), resMonths: '120', saleDate: '2027-11-02' }, '2,500만원');
    const st = { ...og, homes: '2', salePrice: e8(13) }, est = { useEstimated: true, stdAcq: e8(3), stdSale: e8(6) }; await rt('환산취득가액은 인가일 평가액으로', '334,824,600', { ...st, ...est }); await rt('환산 + 분담금 2억', '242,424,600', { ...st, ...est, settlePaid: e8(2) }); await rt('환산 + 양도 비용 1,000만원', '330,204,600', { ...st, ...est, saleCost: '10000000' });
    await rt('승계, 다른 집 3년 넘어도 비과세 안내 없음', '102,421,000', { ...late, homes: '2', special: 'temp2', newHomeDate: '2020-01-10' }); expect('입주권 승계 안내에 3년 문구 없음', (await jl() + await page.textContent('#out-note')).includes('안에 입주권을 팔아야 비과세'), false);
    await rt('분담금 2억', '208,791,000', { ...st, settlePaid: e8(2) }); await rt('예전 집 자본적 지출 1억', '128,766,000', { ...og, homes: '2', capex: e8(1) }); await rt('인가일이 양도일보다 뒤', '0', { ...og, mpDate: '2027-05-10', homes: '2' }, '관리처분인가일이 양도일보다 뒤입니다');
    expect('입주권은 중과 칸 숨김', await page.isVisible('#heavy-fields'), false); await set({ kind: 'house' }); expect('주택이면 중과 칸 보임', await page.isVisible('#heavy-fields'), true);
    await cgt2('취득가액 모르는 집', { acq: '2016-01-04', acqPrice: '0', salePrice: '500000000', homes: '1' }, '0'); await set({ unregistered: true, useEstimated: true, stdAcq: '100000000', stdSale: '300000000' }); expect('미등기 환산취득가액', await get('out-total'), '256,435,667'); expect('미등기 개산공제 0.3%', (await jl()).includes('개산공제 0.3%'), true);
    await cgt2('새 집을 판 뒤에 산 1주택', { acq: '2016-06-01', acqPrice: '900000000', salePrice: '2000000000', sale: '2027-06-15', homes: '1', res: '120' }, '10,296,000');
    await set({ special: 'temp2', newHomeDate: '2027-08-01', reduction: 'move60' }); expect('이주 감면, 판 뒤에 산 집 표시 없음', await get('out-total'), '10,296,000');
    await set({ newOutMetro: true }); expect('이주 감면, 판 뒤에 산 집 비수도권', await get('out-total'), '6,084,000'); await set({ newAdj: true }); expect('이주 감면, 판 뒤에 산 집 조정대상지역', await get('out-total'), '10,296,000');
    await set({ reduction: 'none', special: 'inherit' }); expect('상속주택 특례도 기본공제 2,500만원은 시행령 확인', (await jl()).includes('특례로 1주택이 된 경우에도'), true); await set({ special: 'none' }); expect('특례가 없으면 그 안내 없음', (await jl()).includes('특례로 1주택이 된 경우에도'), false);
  }
  await fresh('gift-tax.html'); const gt = {}; for (const a of ['600000000', '1000000000']) { await type('amount', a); gt[a] = Number((await get('out-tax')).replace(/,/g, '')); }
  await page.goto(BASE + 'term-budambujeungyeo.html');
  { const t = (await page.textContent('main')).replace(/\s+/g, ' '), w = (n) => { const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), r = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', r ? r.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    for (const [k, n] of [['증여세 6억', gt['600000000']], ['양도세 합계', gt['600000000'] + 43901000], ['모두 증여', gt['1000000000']], ['1주택 거주 10년', 363000], ['1주택 거주 없음', 3481500], ['남에게 매매', 146366000]]) expect('부담부증여 용어 ' + k + ' ' + w(n), t.includes(w(n)), true); }
  await cgt2('이월과세 배우자', { cause: 'gift', acq: '2024-06-01', acqPrice: '600000000', salePrice: '900000000', rel: 'spouse_lineal', donorDate: '2018-06-01', donorPrice: '300000000' }, '192,159,000');
  await cgt2('이월과세 아님', { cause: 'gift', acq: '2024-06-01', acqPrice: '600000000', salePrice: '900000000', rel: 'other', donorDate: '2018-06-01', donorPrice: '300000000' }, '102,421,000');
  await cgt2('분양권 10개월', { kind: 'right_sale', acq: '2026-01-10', acqPrice: '500000000', salePrice: '600000000' }, '75,075,000');
  await cgt2('분양권 1년10개월', { kind: 'right_sale', acq: '2025-01-10', acqPrice: '500000000', salePrice: '600000000' }, '64,350,000');

  // guide-mortgage-limit.html — 연봉별 DSR 한도 (4.5%, 30년, DSR 40%, LTV에 안 걸리게 시세 30억)
  await fresh('dsr.html');
  await type('value', '3000000000'); await page.fill('#ltv', '70'); await type('senior', '0'); await type('existing', '0'); await page.fill('#rate', '4.5'); await page.fill('#years', '30'); await page.fill('#dsr', '40');
  for (const [inc, s0, s15, mon] of [['40000000', '263,148,212', '222,388,819', '1,126,811'], ['50000000', '328,935,265', '277,986,024', '1,408,514'], ['60000000', '394,722,318', '333,583,229', '1,690,217'],
                                     ['80000000', '526,296,424', '444,777,638', '2,253,623'], ['100000000', '657,870,530', '555,972,048', '2,817,029']]) {
    await type('income', inc); await page.fill('#stress', '0'); expect(`연봉 ${inc} 가산0`, await get('out-dsr'), s0);
    await page.fill('#stress', '1.5'); expect(`연봉 ${inc} 가산1.5`, await get('out-dsr'), s15); expect(`연봉 ${inc} 월상환`, await get('out-monthly'), mon);
  }
  await type('income', '50000000'); await page.fill('#rate', '4'); expect('5천 금리4%', await get('out-dsr'), '293,536,272'); await page.fill('#rate', '4.5');
  await page.fill('#dsr', '50'); expect('5천 DSR50%', await get('out-dsr'), '347,482,530'); await page.fill('#dsr', '40');
  // guide-base-rate-change.html — 금리 ±0.25%p의 DSR 한도
  await page.fill('#rate', '4.25'); expect('5천 금리4.25 한도', await get('out-dsr'), '285,597,016');
  await page.fill('#rate', '4.75'); expect('5천 금리4.75 한도', await get('out-dsr'), '270,687,040');

  // 2025-10-15 대책 이후 가산: 지방 0.75%p, 수도권·규제지역 3.0%p. guide-mortgage-limit·guide-dsr-ltv·guide-base-rate-change·guide-refinance,
  // term-dsr·term-ltv·term-stress-dsr 본문 숫자. 1.5%p를 '현재'로 쓰던 것(2026-10 수정) 회귀 방지
  await page.fill('#rate', '4.5'); await page.fill('#years', '30'); await page.fill('#dsr', '40'); await type('existing', '0');
  for (const [inc, s075, s3, mon3] of [['40000000', '241,456,790', '190,690,170', '966,199'], ['50000000', '301,820,987', '238,362,712', '1,207,749'], ['60000000', '362,185,185', '286,035,255', '1,449,299'],
                                       ['80000000', '482,913,580', '381,380,340', '1,932,398'], ['100000000', '603,641,975', '476,725,424', '2,415,498']]) {
    await type('income', inc); await page.fill('#stress', '0.75'); expect(`연봉 ${inc} 지방`, await get('out-dsr'), s075);
    await page.fill('#stress', '3'); expect(`연봉 ${inc} 수도권`, await get('out-dsr'), s3); expect(`연봉 ${inc} 수도권 월상환`, await get('out-monthly'), mon3);
  }
  await type('income', '50000000');
  await page.fill('#years', '40'); expect('5천 수도권 40년', await get('out-dsr'), '253,265,583'); await page.fill('#years', '30');
  for (const [rt, want] of [['4', '250,512,613'], ['4.25', '244,316,127'], ['4.75', '232,640,728']]) { await page.fill('#rate', rt); expect(`5천 수도권 ${rt}%`, await get('out-dsr'), want); }
  await page.fill('#stress', '0.75'); await page.fill('#rate', '4'); expect('5천 지방 4%', await get('out-dsr'), '319,500,657'); await page.fill('#rate', '4.5'); await page.fill('#stress', '3');
  await page.fill('#dsr', '50'); expect('5천 수도권 DSR50', await get('out-dsr'), '297,953,390'); await page.fill('#dsr', '40');
  await type('existing', '6000000'); expect('5천 수도권 기존 600만', await get('out-dsr'), '166,853,899'); await type('existing', '0');
  // LTV가 먼저 걸리는 경우와 규제지역 LTV 40%
  await type('value', '600000000');
  await type('income', '100000000'); expect('6억 1억 수도권 → LTV', await get('out-limit'), '420,000,000'); expect('6억 1억 수도권 기준', (await get('out-binding')).startsWith('LTV'), true);
  await type('income', '80000000'); expect('6억 8천 수도권 → DSR', (await get('out-binding')).startsWith('DSR'), true);
  await page.fill('#stress', '0.75'); expect('6억 8천 지방 → LTV', (await get('out-binding')).startsWith('LTV'), true); await page.fill('#stress', '3');
  await page.fill('#ltv', '40'); expect('6억 규제지역 8천', await get('out-limit'), '240,000,000');
  await type('income', '60000000'); await type('value', '800000000'); expect('8억 규제지역 LTV', await get('out-ltv'), '320,000,000'); expect('8억 6천 수도권 DSR', await get('out-dsr'), '286,035,255');
  // 금액 상한 칸: 연봉 2억, 시가 20억, 상한 4억이면 상한이 한도
  await type('income', '200000000'); await type('value', '2000000000'); await type('cap', '400000000');
  expect('금액 상한 한도', await get('out-limit'), '400,000,000'); expect('금액 상한 기준', (await get('out-binding')).startsWith('금액 상한'), true); expect('연봉 2억 수도권 DSR', await get('out-dsr'), '953,450,849');
  await page.fill('#cap', ''); await page.fill('#ltv', '70');
  // 기본값과 예시 버튼
  await fresh('dsr.html'); expect('스트레스 기본값', await page.inputValue('#stress'), '3.0');
  await page.click('.chip[data-preset="local"]'); expect('그 밖 지역 예시 가산', await page.inputValue('#stress'), '0.75'); expect('그 밖 지역 예시 한도', await get('out-limit'), '316,912,037');
  await page.click('.chip[data-preset="reg"]'); expect('규제지역 예시 LTV', await page.inputValue('#ltv'), '40'); expect('규제지역 예시 상한', await page.inputValue('#cap'), '600,000,000'); expect('규제지역 예시 한도', await get('out-limit'), '381,380,340');

  // guide-base-rate-change.html — 30년 원리금균등 월 상환과 총이자, 만기일시 이자
  await fresh('loan.html');
  await radio('method', 'annuity'); await page.fill('#months', '360'); await page.fill('#grace', '0');
  for (const [pr, rows] of [['100000000', [['3.75', '463,116'], ['4', '477,415'], ['4.25', '491,940']]], ['300000000', [['3.75', '1,389,347'], ['4', '1,432,246'], ['4.25', '1,475,820']]], ['500000000', [['3.75', '2,315,578'], ['4', '2,387,076'], ['4.25', '2,459,699']]]]) {
    await type('principal', pr); for (const [rt, want] of rows) { await page.fill('#rate', rt); expect(`대출 ${pr} ${rt}% 월`, await get('c-an-first'), want); }
  }
  await type('principal', '300000000'); await page.fill('#rate', '4.25'); expect('3억 4.25% 총이자', await get('c-an-int'), '231,295,082');
  for (const [rt, want] of [['3.75', '937,500'], ['4', '1,000,000'], ['4.25', '1,062,500']]) { await page.fill('#rate', rt); expect(`만기일시 3억 ${rt}%`, await get('c-bu-first'), want); }

  // guide-refinance.html — 남은 원금 3억·348개월 원리금균등, 금리별 월 상환과 첫해 이자. 만기 30년으로 늘릴 때 총이자
  await radio('method', 'annuity'); await page.fill('#months', '348');
  for (const [rt, mon, y1] of [['4.5', '1,544,980', '13394743'], ['4.25', '1,501,127', '12646250'], ['4', '1,457,920', '11898131'], ['3.5', '1,373,493', '10403101']]) {
    await page.fill('#rate', rt); expect(`갈아타기 3억 ${rt}% 월`, await get('c-an-first'), mon); expect(`갈아타기 3억 ${rt}% 첫해 이자`, (await year1()).split('/')[0], y1);
  }
  await page.fill('#rate', '4'); expect('3억 4% 29년 총이자', await get('c-an-int'), '207,356,298');
  await page.fill('#months', '360'); expect('3억 4% 30년 총이자', await get('c-an-int'), '215,608,519');
  await type('principal', '200000000'); await page.fill('#months', '348');
  for (const [rt, mon] of [['4.5', '1,029,987'], ['4', '971,947']]) { await page.fill('#rate', rt); expect(`갈아타기 2억 ${rt}% 월`, await get('c-an-first'), mon); }

  // guide-base-rate-change.html — 기준금리별 전환 월세 상한
  await fresh('conversion.html');
  await type('jeonse', '300000000'); await type('deposit', '100000000');
  for (const [br, want] of [['2.75', '791,667'], ['3.25', '875,000']]) { await page.fill('#baseRate', br); expect(`전환 기준 ${br}%`, await get('out-big'), want); }

  // guide-cgt-high-price.html — 1주택 고가 양도, 거주 기간별
  const cgt3 = async (label, { sale, res, acq = '2016-06-01', acqPrice = '500000000', adj = false, saleDate = '2026-11-02' }, want) => {
    await fresh('capital-gains-tax.html');
    await page.selectOption('#kind', 'house'); await page.selectOption('#acqCause', 'buy');
    await page.fill('#acqDate', acq); await type('acqPrice', acqPrice); await page.fill('#saleDate', saleDate); await type('salePrice', sale);
    await page.selectOption('#homes', '1'); await page.fill('#resMonths', res);
    for (const id of ['adjArea', 'adjAcquired']) if ((await page.isChecked('#' + id)) !== adj) await page.evaluate(i => { const e = document.getElementById(i); e.checked = !e.checked; e.dispatchEvent(new Event('change', { bubbles: true })); }, id);
    expect(label, await get('out-total'), want);
  };
  for (const [sale, rows] of [['1500000000', [['0', '43,901,000'], ['24', '22,093,500'], ['60', '14,124,000'], ['120', '4,801,500']]], ['2000000000', [['0', '181,566,000'], ['24', '107,646,000'], ['60', '77,341,000'], ['120', '28,253,500']]]]) {
    for (const [res, want] of rows) await cgt3(`고가 ${sale} 거주${res}`, { sale, res }, want);
  }
  // 2027년 양도분부터 10년 거주 1주택(30억 이하) 기본공제 2,500만원 — guide-cgt-high-price 「2027년에 팔면」, guide-2027-real-estate-tax
  for (const [sale, res, want] of [['1500000000', '120', '1,089,000'], ['1500000000', '108', '6,121,500'], ['2000000000', '120', '19,591,000']]) await cgt3(`고가 2027 ${sale} 거주${res}`, { sale, res, saleDate: '2027-11-02' }, want);
  expect('2027 기본공제 2,500만원 안내 (20억 10년 거주)', (await page.textContent('#judge-list')).includes('기본공제가 2,500만원'), true);
  await cgt3('고가 2027 31억 거주10년(30억 초과)', { sale: '3100000000', res: '120', saleDate: '2027-11-02' }, '110,598,258');
  expect('30억 초과는 2,500만원 공제 없음', (await page.textContent('#judge-list')).includes('기본공제가 2,500만원'), false);
  // 같은 해 다른 양도에 250만원을 썼으면 이 집에서 2,250만원까지(재정경제부 문답자료 예시), 비거주자는 2,500만원 대상이 아님, 미등기는 기본공제 없음
  const cgtTick = async (label, id, want, sale = '2000000000', year = '2027') => {
    await cgt3(label + ' (켜기 전)', { sale, res: '120', saleDate: year + '-11-02' }, year === '2027' ? '19,591,000' : '28,253,500');
    await page.evaluate(i => { const e = document.getElementById(i); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); }, id);
    expect(label, await get('out-total'), want);
  };
  await cgtTick('2027 10년 거주 + 올해 다른 양도에 250만원 사용', 'basicUsed', '20,553,500');
  expect('2,250만원 안내', (await page.textContent('#judge-list')).includes('2,250만원까지 공제했습니다'), true);
  await cgtTick('2026 10년 거주 + 올해 다른 양도에 250만원 사용', 'basicUsed', '29,216,000', '2000000000', '2026');
  await cgtTick('2027 10년 거주 비거주자는 250만원', 'nonresident', '505,378,500');
  expect('비거주자는 2,500만원 안내 없음', (await page.textContent('#judge-list')).includes('기본공제가 2,500만원'), false);
  await cgtTick('미등기는 기본공제 없음', 'unregistered', '1,155,000,000');
  await page.selectOption('#reduction', 'farmland'); expect('미등기는 감면도 없음', await get('out-total'), '1,155,000,000');
  expect('미등기 감면 안내', (await page.textContent('#judge-list')).includes('제129조'), true);
  // 부담부증여는 특수관계인 양도로 보고 250만원(집값 40억은 30억 기준도 넘음), 공제로 과세표준이 0이면 「비과세」라고 하지 않음, 미등기는 감면도 없음
  await cgt2('2027 부담부증여 10년 거주는 기본공제 250만원', { deal: 'gift_debt', acq: '2012-06-01', acqPrice: '1000000000', salePrice: '3000000000', giftValue: '3000000000', debt: '1500000000', sale: '2027-11-02', homes: '1', res: '120' }, '28,253,500');
  expect('부담부증여 기본공제 안내', (await page.textContent('#judge-list')).includes('부담부증여는 250만원으로 계산했습니다'), true);
  await page.evaluate(() => { const e = document.getElementById('giftStranger'); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); });
  expect('2027 부담부증여 받는 사람이 남이면 2,500만원', await get('out-total'), '19,591,000');
  expect('일반 매매에서는 받는 사람 칸이 안 보임', await page.evaluate(() => { const d = document.getElementById('dealType'); d.value = 'sale'; d.dispatchEvent(new Event('change', { bubbles: true })); return document.getElementById('giftStranger').closest('.field').offsetParent === null; }), true);
  await cgt3('2027 14억 공제로 과세표준 0', { sale: '1400000000', res: '120', acqPrice: '800000000', saleDate: '2027-11-02' }, '0');
  expect('과세표준 0은 비과세라고 하지 않음', (await page.textContent('#out-note')).includes('과세표준이 0원'), true);
  await cgt3('12억 이하 비과세 문구', { sale: '1100000000', res: '120', saleDate: '2027-11-02' }, '0');
  expect('12억 이하는 비과세 문구', (await page.textContent('#out-note')).startsWith('비과세로'), true);
  await cgt3('차익 없음', { sale: '1300000000', res: '120', acqPrice: '1400000000' }, '0');
  expect('차익이 없을 때 문구', (await page.textContent('#out-note')).startsWith('양도차익이 없어'), true);
  await cgt3('고가 2021취득 5년', { sale: '1500000000', res: '60', acq: '2021-06-01', acqPrice: '1000000000' }, '8,844,000');
  await cgt3('고가 12억1천', { sale: '1210000000', res: '120' }, '0');
  await cgt3('고가 조정취득 거주0', { sale: '1500000000', res: '0', acq: '2018-06-01', adj: true }, '347,391,000');
  await cgt3('고가 조정취득 거주2년', { sale: '1500000000', res: '24', acq: '2018-06-01', adj: true }, '28,253,500');

  // guide-deposit-return.html — 날짜(2025-11-01 시작 2년, 계약서 만기일이 하루 앞일 때)
  await fresh('renewal.html');
  for (const [s, end, wend] of [['2025-11-01', '2027-11-01', '2027-08-31'], ['2025-10-31', '2027-10-31', '2027-08-30']]) { await page.fill('#start', s); await page.fill('#months', '24'); expect(`보증금 반환 글 ${s} 만기`, await get('out-end'), end); expect(`보증금 반환 글 ${s} 통지 기한`, await get('out-wend'), wend); }
  await page.fill('#start', '2024-11-15'); await page.fill('#months', '24'); await type('deposit', '200000000'); await type('rent', '0');
  expect('만기 지난 계약 상태', await get('out-status'), '지남'); expect('묵시적 갱신 해지일', await get('out-terminate'), '2026-12-21');
  await fresh('moving.html'); await page.fill('#moveDate', '2027-03-01'); expect('2027-03-01 이사 전입기한', await get('out-report'), '2027-03-15');
  // guide-renewal-family.html — 2025-05-20 시작 2년의 거절 기간, 손해배상 예시(기준금리 3.25% → 전환율 5.25%), 전세 2.4억 중개보수
  await fresh('renewal.html'); await page.fill('#start', '2025-05-20'); await page.fill('#months', '24');
  expect('실거주 거절 만기', await get('out-end'), '2027-05-20'); expect('실거주 거절 시작', await get('out-wstart'), '2026-11-20'); expect('실거주 거절 마감', await get('out-wend'), '2027-03-19');
  await page.fill('#start', '2025-05-19'); expect('실거주 거절 하루 앞 만기', [await get('out-end'), await get('out-wstart'), await get('out-wend')].join(' '), '2027-05-19 2026-11-19 2027-03-18');
  // guide-renewal-refusal.html — 2025-10-01 시작 2년과 만기일이 하루 앞(9월 30일)일 때의 요구 기간
  for (const [s, w] of [['2025-10-01', '2027-10-01 2027-04-01 2027-07-31'], ['2025-09-30', '2027-09-30 2027-03-30 2027-07-29']]) { await page.fill('#start', s); expect(`거절 사유 글 요구 기간 ${s}`, [await get('out-end'), await get('out-wstart'), await get('out-wend')].join(' '), w); }
  await fresh('conversion.html'); await page.fill('#baseRate', '3.25'); await type('deposit', '0');
  for (const [j, want] of [['240000000', '1,050,000'], ['300000000', '1,312,500']]) { await type('jeonse', j); expect(`환산월차임 전세 ${j}`, await get('out-big'), want); }
  await fresh('fee.html'); await radio('deal', 'jeonse'); await type('price', '240000000'); expect('복비 전세 2.4억', await get('out-fee'), '720,000');

  // 요율 의존 — 1월에 요율을 바꾸면 아래 기대값도 바꿀 것
  await fresh('salary.html');
  await type('salary', '50000000');
  // 2027년: 국민연금 5.0%(상·하한 659만·41만, 2026.7~2027.6), 장기요양 건보료의 13.90%, 고용보험 1.0%. 지난해 요율이 남아 있으면 여기서 실패한다
  expect('연봉 국민연금', await get('out-pension'), '198,330'); expect('연봉 건강', await get('out-health'), '142,600'); expect('연봉 장기요양', await get('out-ltc'), '19,820'); expect('연봉 고용', await get('out-employ'), '39,660');
  expect('연봉 소득세', await get('out-tax'), '193,730'); expect('연봉 실수령', await get('out-net'), '3,553,157');   // guide-salary-net.html
  expect('연봉 표 행수', await page.$$eval('#table-body tr', r => r.length), 14);
  // guide-salary-raise.html — 기본값(비과세 20만, 본인 1명)에서 연봉별 월 실수령과 인상분
  for (const [s, want] of [['40000000', '2,914,493'], ['43000000', '3,106,153'], ['45000000', '3,233,930'], ['53000000', '3,742,917'], ['55000000', '3,869,403'], ['60000000', '4,185,620'], ['63000000', '4,375,360'], ['65000000', '4,501,877'],
                           ['70000000', '4,818,113'], ['71000000', '4,881,347'], ['75000000', '5,116,430'], ['76000000', '5,172,673'], ['80000000', '5,397,647'], ['83000000', '5,571,037'], ['85000000', '5,689,653'],
                           ['100000000', '6,579,273'], ['103000000', '6,756,803'], ['105000000', '6,874,100'], ['110000000', '7,167,347']]) { await type('salary', s); expect(`실수령 ${s}`, await get('out-net'), want); }
  await type('salary', '53000000'); expect('5,300만 국민연금', await get('out-pension'), '210,830'); expect('5,300만 건강', await get('out-health'), '151,580'); expect('5,300만 소득세', await get('out-tax'), '225,570');
  await type('salary', '80000000'); expect('8,000만 국민연금', await get('out-pension'), '323,330'); expect('8,000만 소득세', await get('out-tax'), '560,230');   // 근로소득세액공제 한도 '× 1/2'(0.005로 잘못 넣었던 것 2026-10 수정)
  await type('salary', '83000000'); expect('8,300만 국민연금 상한', await get('out-pension'), '329,500'); expect('8,300만 소득세', await get('out-tax'), '612,690');
  await page.fill('#family', '4'); await type('salary', '50000000'); expect('5천 가족 4명 소득세', await get('out-tax'), '137,480'); await page.fill('#family', '1');   // guide-salary-net.html 「약 6만원」

  await fresh('severance.html');
  await page.fill('#join', '2016-09-17'); await page.fill('#leave', '2026-09-17'); await type('monthly', '3500000');
  expect('퇴직 일수', await get('out-days'), '3,652일'); near('퇴직금', await get('out-sev'), 34257892, 2); expect('근속연수', await get('out-service-years'), '10년'); near('퇴직소득세', await get('out-tax'), 302189, 50);   // 정확히 10년(퇴직일 = 입사 기념일)은 10년. 윤일로 11년이 되던 버그(2026-10) 회귀 방지
  // guide-severance-tax.html — 퇴직일은 입사 기념일(정확히 N년)
  for (const [join, m, want] of [['2021-09-17', '3500000', '211,095'], ['2006-09-17', '3500000', '364,604'], ['1996-09-17', '3500000', '306,793'],
                                 ['2021-09-17', '7000000', '1,031,158'], ['2016-09-17', '7000000', '1,760,947'], ['2011-09-17', '7000000', '2,342,546'], ['2023-09-17', '3000000', '91,497']]) {
    await page.fill('#join', join); await page.fill('#leave', '2026-09-17'); await type('monthly', m); expect(`퇴직소득세 ${join.slice(0, 4)} 월${Number(m) / 1e4}만`, await get('out-tax'), want);
  }
  await page.fill('#leave', '2026-09-18'); await page.fill('#join', '2016-09-17'); expect('10년 하루 더 → 11년', await get('out-service-years'), '11년');
  await page.fill('#leave', '2026-05-31'); expect('퇴직금 3개월 일수(5/31)', await get('out-period3'), '92일');
  await type('monthly', '3500000');
  await page.fill('#join', '2026-03-01'); expect('1년 미만', await get('out-sev'), '0');

  // 용어·표·서식 쪽을 다시 쓰며 넣은 숫자(2026-12-27). 계산기에서 뽑아 쪽의 글자와 견준다
  { const txt = f => ((fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<main[\s\S]*?<\/main>/) || [''])[0]).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
    const num = v => Number(String(v).replace(/[^\d]/g, ''));
    const manwon = n => { const m = Math.round(n / 1e4), e = Math.floor(m / 1e4), r = m % 1e4; return (e ? e + '억' + (r ? ' ' : '') : '') + (r ? r.toLocaleString('en-US') + '만' : '') + '원'; };   // 2억 1,561만원
    const wonFull = n => { const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };   // 143만 2,246원
    const hasIn = (f, w) => expect(`${f}에 ${w}`, txt(f).includes(w), true);
    // 거치기간: 3억원·연 4%·360개월
    await fresh('loan.html'); await type('principal', '300000000'); await page.fill('#rate', '4'); await page.fill('#months', '360'); await radio('method', 'annuity');
    const left60 = async () => page.$$eval('#schedule tr', rs => { const r = rs.find(r => r.children[0] && r.children[0].textContent.trim() === '60'); return r.children[4].textContent.trim(); });
    for (const [g, pay, int, left] of [['0', '1,432,246', '215,608,519', '271,342,539'], ['12', '1,457,920', '219,356,298', '276,206,639'], ['36', '1,515,625', '227,062,355', '287,138,835']]) {
      await page.fill('#grace', g); expect(`거치 ${g}개월 마지막 달 상환액·총이자·60회 잔액`, [await get(g === '0' ? 'c-an-first' : 'c-an-last'), await get('c-an-int'), await left60()].join(' '), [pay, int, left].join(' '));
      hasIn('term-geochigigan.html', wonFull(num(pay))); hasIn('term-geochigigan.html', manwon(num(int))); hasIn('term-geochigigan.html', manwon(num(left))); }
    // DSR·스트레스 DSR: 연소득 5,000만원, 4.5%, 30년. 단계마다 가산만 바꾼다. 한도는 다른 글(guide-mortgage-limit)처럼 만원 아래를 버리고 적는다
    const limOf = s => manwon(Math.floor(num(s) / 1e4) * 1e4);
    await fresh('dsr.html'); for (const [k, v] of [['value', '600000000'], ['ltv', '70'], ['income', '50000000'], ['rate', '4.5'], ['years', '30'], ['dsr', '40'], ['cap', '']]) await page.fill('#' + k, v);
    for (const [st, lim, pay] of [['0', '328,935,265', '1,666,667'], ['0.38', '314,755,367', ''], ['0.75', '301,820,987', '1,529,283'], ['1.2', '287,158,070', ''], ['1.5', '277,986,024', ''], ['3.0', '238,362,712', '1,207,749']]) {
      await page.fill('#stress', st); expect(`DSR 5,000만원 가산 ${st}%p`, await get('out-dsr'), lim); hasIn('term-stress-dsr.html', limOf(lim));
      if (pay) { expect(`DSR 5,000만원 가산 ${st}%p 월 상환액`, await get('out-monthly'), pay); hasIn('term-dsr.html', wonFull(num(pay))); hasIn('term-dsr.html', limOf(lim)); } }
    // 취득세: 6억원 집에 붙는 세 가지 세금
    await fresh('acquisition-tax.html');
    for (const [name, sit, large, total, parts] of [['85㎡ 이하 1주택', 'one', false, '6,600,000', ['600만원', '60만원', '0원']], ['85㎡ 초과 1주택', 'one', true, '7,800,000', ['600만원', '60만원', '120만원']], ['85㎡ 초과 조정 2주택', 'adj2', true, '54,000,000', ['4,800만원', '240만원', '360만원']]]) {
      await acq('용어 취득세 6억 ' + name, '600000000', sit, large, false, total);
      const outs = await page.$$eval('[id^="out"]', e => e.map(x => x.textContent.replace(/[^\d]/g, '')).filter(Boolean).map(Number)); for (const q of parts) if (q !== '0원') expect(`용어 취득세 6억 ${name} ${q}`, outs.includes(num(q) * 1e4), true);
      const i = ['85㎡ 이하 1주택', '85㎡ 초과 1주택', '85㎡ 초과 조정 2주택'].indexOf(name), rows = await (async () => { const h = fs.readFileSync(path.join(ROOT, 'term-chwideukse.html'), 'utf8'), t = h.match(/<table[\s\S]*?<\/table>/)[0]; return [...t.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].slice(1).map(m => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(x => x[1].replace(/<[^>]*>/g, ''))); })();
      expect(`용어 취득세 표 ${name}`, rows.map(r => r[i + 1]).join(' '), [...parts, wonFull(num(total))].join(' ')); }
    // 양도세율표 「땅과 상가는 두 가지를 견줘야」: 1년 6개월 보유한 땅, 과세표준 20억원과 뒤집히는 경계(약 13억 2,000만원)
    const land = async gain => { await fresh('capital-gains-tax.html'); await page.selectOption('#kind', 'land'); await page.fill('#acqDate', '2025-05-02'); await type('acqPrice', '1000000000'); await page.fill('#saleDate', '2026-11-02'); await type('salePrice', String(1e9 + gain)); return [await get('out-base'), await get('out-tax'), (await get('out-note')).match(/(\d+)%를 적용/)[1]].join(' '); };
    expect('단기 보유 땅 과세표준 20억', await land(2002500000), '2,000,000,000 834,060,000 45'); expect('단기 보유 땅 과세표준 13억 1,650만', await land(1319000000), '1,316,500,000 526,600,000 40'); expect('단기 보유 땅 과세표준 13억 2,250만', await land(1325000000), '1,322,500,000 529,185,000 45');
    for (const w of ['8억 3,406만원', '약 13억 2,000만원', '1억 106만원', '1억 1,116만 6,000원', '2억 3,381만 6,000원', '2억 6,235만원', '480만 1,500원']) hasIn('table-capital-gains-tax.html', w);
    // 갱신요구권: 말일에 시작한 계약의 기간. 해지 통지 서식의 「닿은 날 → 끝나는 날」 표
    await fresh('renewal.html'); await page.fill('#start', '2025-08-31'); await page.fill('#months', '24');
    expect('8월 31일 시작 계약의 요구 기간', [await get('out-end'), await get('out-wstart'), await get('out-wend')].join(' '), '2027-08-31 2027-02-28 2027-06-29'); hasIn('term-gaesinyogugwon.html', '2027년 2월 28일부터 6월 29일까지');
    expect('해지 통지가 닿고 석 달 뒤', await page.evaluate(() => [[2026, 8, 22], [2026, 8, 1], [2026, 11, 1]].map(a => { const d = Site.termEnd(new Date(...a), 3);   // 받은 다음 날부터 센다(js/renewal.js와 같음)
      return d instanceof Date ? (d.getMonth() + 1) + '/' + d.getDate() : String(d); }).join(' ')), '12/21 11/30 2/28');
    { const t = txt('form-notice.html'); for (const w of ['9월 21일 12월 21일', '8월 31일 11월 30일', '11월 30일 다음 해 2월 28일']) expect(`해지 통지 표 ${w}`, t.includes(w), true); }
  }

  // ------------------------------------------------------------ 보유·증여 세금 (2026-10 추가)
  const setChk = async (id, on) => page.evaluate(([i, v]) => { const e = document.getElementById(i); if (e.checked !== v) { e.checked = v; e.dispatchEvent(new Event('change', { bubbles: true })); } }, [id, on]);
  // 재산세: 공정시장가액비율 43~45%(1주택)·60%, 특례세율(공시 9억 이하), 도시지역분 0.14%, 지방교육세 20%
  await fresh('property-tax.html');
  expect('재산세 빈 화면', await get('sticky-monthly'), '—'); expect('재산세 기본 1주택', await page.isChecked('#oneHome'), true);
  for (const [pr, one, urban, total] of [['300000000', true, true, '299,400'], ['500000000', true, true, '620,000'], ['600000000', true, true, '787,200'], ['900000000', true, true, '1,512,000'],
                                         ['1000000000', true, true, '2,034,000'], ['600000000', false, true, '1,476,000'], ['300000000', true, false, '118,800']]) {
    await setChk('oneHome', one); await setChk('urban', urban); await type('price', pr); expect(`재산세 ${pr} ${one ? '1주택' : '일반'}${urban ? '' : ' 비도시'}`, await get('out-total'), total);
  }
  await setChk('oneHome', true); await setChk('urban', true); await type('price', '300000000');
  expect('재산세 3억 7월 일괄', await get('out-july'), '299,400'); expect('재산세 3억 9월', await get('out-sept'), '0'); expect('재산세 3억 과표', await get('out-base'), '129,000,000');
  await type('price', '600000000'); expect('재산세 6억 7월', await get('out-july'), '393,600');
  // 종부세: 공제 12억·9억, 60%, 2주택 이하 0.5~2.7%, 3주택 이상 12억 초과 2.0~5.0%, 재산세 공제(약식), 1주택 세액공제 최대 80%, 농특세 20%
  await fresh('comprehensive-property-tax.html');
  expect('종부세 빈 화면', await get('sticky-monthly'), '—');
  for (const [pr, kind, age, hold, total] of [['1500000000', 'one', 'a0', 'h0', '691,200'], ['1500000000', 'two', 'a0', 'h0', '1,267,200'], ['3000000000', 'three', 'a0', 'h0', '9,331,200'], ['3000000000', 'two', 'a0', 'h0', '8,827,200'],
                                              ['2000000000', 'one', 'a65', 'h10', '682,560'], ['2000000000', 'one', 'a70', 'h15', '455,040'], ['1200000000', 'one', 'a0', 'h0', '0'], ['1000000000', 'two', 'a0', 'h0', '187,200']]) {
    await page.selectOption('#kind', kind); if (kind === 'one') { await page.selectOption('#age', age); await page.selectOption('#hold', hold); }
    await type('price', pr); expect(`종부세 ${pr} ${kind} ${age} ${hold}`, await get('out-total'), total);
  }
  await page.selectOption('#kind', 'two'); await type('price', '1500000000'); expect('종부세 2주택 15억 산출(부동소수 오차 없음)', await get('out-computed'), '1,920,000'); expect('1주택 칸 숨김', await page.isHidden('#one-fields'), true);
  // 증여세: 공제(배우자 6억, 성년 5천만, 미성년 2천만), 혼인·출산 1억, 10년 합산, 세대생략 30%, 신고세액공제 3%
  await fresh('gift-tax.html');
  expect('증여세 빈 화면', await get('sticky-monthly'), '—'); expect('증여세 기본 신고공제', await page.isChecked('#filing'), true);
  for (const [amt, rel, prior, marriage, skip, filing, want] of [['100000000', 'adult', '', false, false, true, '4,850,000'], ['100000000', 'minor', '', false, false, true, '7,760,000'], ['300000000', 'adult', '', false, false, true, '38,800,000'],
                                                                 ['700000000', 'spouse', '', false, false, true, '9,700,000'], ['100000000', 'adult', '', true, false, true, '0'], ['200000000', 'adult', '', true, false, true, '4,850,000'],
                                                                 ['100000000', 'adult', '', false, true, true, '6,305,000'], ['100000000', 'adult', '50000000', false, false, true, '9,700,000'], ['100000000', 'adult', '', false, false, false, '5,000,000'],
                                                                 ['30000000', 'adult', '', false, false, true, '0'], ['100000000', 'other', '', false, false, true, '9,700,000']]) {
    await page.selectOption('#rel', rel); await page.fill('#prior', ''); if (prior) await type('prior', prior); await setChk('marriage', marriage); await setChk('skip', skip); await setChk('filing', filing);
    await type('amount', amt); expect(`증여세 ${amt} ${rel}${prior ? ' 합산' + prior : ''}${marriage ? ' 혼인' : ''}${skip ? ' 세대생략' : ''}${filing ? '' : ' 무신고'}`, await get('out-tax'), want);
  }

  // ------------------------------------------------------------ 상속·전세대출·저축·실업급여·시급 (2026-10 추가). 계산기 본문 예시 숫자 포함
  // 상속세: 일괄 5억, 배우자 5억~30억(법정상속분 한도), 금융재산 20%, 장례비 500만 기본, 사전증여 합산, 신고세액공제 3%
  await fresh('inheritance-tax.html');
  expect('상속세 빈 화면', await get('sticky-monthly'), '—'); expect('상속세 기본 배우자', await page.isChecked('#spouse'), true);
  for (const [est, spouse, kids, fin, want] of [['1000000000', true, '2', '', '0'], ['1000000000', false, '2', '', '86,330,000'], ['2000000000', true, '2', '', '128,040,000'],
                                                 ['3000000000', true, '2', '500000000', '276,034,286'], ['1000000000', true, '0', '', '0']]) {
    await setChk('spouse', spouse); await type('kids', kids); await page.fill('#fin', ''); if (fin) await type('fin', fin);
    await type('estate', est); expect(`상속세 ${est} ${spouse ? '배우자+' : ''}자녀${kids}${fin ? ' 금융' + fin : ''}`, await get('out-tax'), want);
  }
  await setChk('spouse', true); await type('kids', '2'); await page.fill('#fin', ''); await type('estate', '2000000000');
  expect('상속세 20억 배우자공제(법정상속분, 1원 밀림 없음)', await get('out-spouse'), '855,000,000'); expect('상속세 20억 과표', await get('out-base'), '640,000,000');
  await setChk('spouse', false); await type('estate', '1000000000'); await type('prior', '300000000'); await type('priorTax', '38800000');
  expect('상속세 사전증여 3억 합산', await get('out-tax'), '135,509,000'); expect('사전증여 과세가액', await get('out-taxable'), '1,295,000,000');
  // 전세자금대출: 보증금 × 비율(상한), 만기일시 월 이자, 기회비용, 소득공제 40%(최대 400만)
  await fresh('jeonse-loan.html');
  expect('전세대출 빈 화면', await get('sticky-monthly'), '—');
  await type('deposit', '300000000'); expect('전세대출 3억 월 이자', await get('out-monthly'), '800,000'); expect('전세대출 2년 이자', await get('out-total'), '19,200,000');
  expect('전세대출 월 주거비', await get('out-housing'), '950,000'); expect('전세대출 소득공제 대상', await get('out-deduct'), '3,840,000');
  await type('cap', '200000000'); expect('전세대출 상한 2억 월 이자', await get('out-monthly'), '666,667'); expect('상한 2억 월 주거비', await get('out-housing'), '916,667'); expect('상한 2억 2년 이자(달마다 반올림한 값을 더하지 않음)', await get('out-total'), '16,000,000'); expect('상한 2억 1년 이자', await get('out-yearly'), '8,000,000');
  await page.fill('#cap', ''); await type('rate', '4.5'); expect('전세대출 4.5%', await get('out-monthly'), '900,000');
  // 예금·적금: 적금 단리 n(n+1)/2, 월복리, 이자소득세 14% + 지방 1.4%(10원 미만 버림)
  await fresh('savings.html');
  expect('예적금 빈 화면', await get('sticky-monthly'), '—');
  await type('amount', '1000000'); expect('적금 100만 1년 3% 만기', await get('out-maturity'), '12,164,970'); expect('적금 세금', await get('out-tax'), '30,030'); expect('적금 원금 대비', await get('out-gross-yield'), '1.63');
  await type('months', '36'); await type('rate', '3.5'); await type('amount', '500000'); expect('적금 50만 3년 3.5% 세후 이자', await get('out-net'), '821,690');
  await radio('kind', 'deposit'); await type('months', '12'); await type('rate', '3'); await type('amount', '10000000'); expect('예금 1천만 1년 세후 이자', await get('out-net'), '253,800');
  await radio('method', 'compound'); expect('예금 월복리 이자', await get('out-interest'), '304,159');
  // 실업급여: 평균임금 60%에 퇴직한 해의 상·하한(8시간). 2026년 68,100·66,048, 2027년(퇴직일을 비워도) 70,568·68,480. 나이·가입기간별 120~270일
  await fresh('unemployment-benefit.html');
  expect('실업급여 빈 화면', await get('sticky-monthly'), '—');
  for (const [leave, w, age, yrs, want] of [['', '2500000', 'under50', '1', '10,272,000'], ['', '3000000', 'under50', '2', '12,326,400'], ['', '4000000', 'over50', '4', '19,053,360'],
                                            ['2026-06-30', '2500000', 'under50', '1', '9,907,200'], ['2026-06-30', '3000000', 'under50', '2', '11,888,640'], ['2026-06-30', '4000000', 'over50', '4', '18,387,000']]) {
    await page.fill('#leave', leave); await radio('age', age); await page.selectOption('#years', yrs); await type('wage', w); expect(`실업급여 ${leave || '퇴직일 비움'} 월${Number(w) / 1e4}만 ${age} ${yrs}`, await get('out-total'), want);
  }
  await type('wage', '3400000'); expect('실업급여 2026년 상·하한 사이', await get('out-daily'), '67,252');
  await page.fill('#leave', '2026-05-31'); expect('실업급여 3개월 일수(5/31)', await get('out-d3'), '92'); for (const [d, want] of [['2026-05-29', '91'], ['2026-05-30', '92'], ['2026-12-30', '92'], ['2026-07-30', '92']]) { await page.fill('#leave', d); expect(`실업급여 3개월 일수(${d})`, await get('out-d3'), want); }
  // 상·하한은 퇴직한 해로 고른다: 12월 31일과 1월 1일에서 갈리고, 넣어 두지 않은 해는 가까운 해로 계산하고 알린다
  for (const [leave, want] of [['2026-12-31', '66,048 68,100 2026년에 퇴직한'], ['2027-01-01', '68,480 70,568 2027년에 퇴직한'], ['', '68,480 70,568 2027년에 퇴직한'], ['2025-12-31', '66,048 68,100 2026년에 퇴직한'], ['2028-01-31', '68,480 70,568 2027년에 퇴직한']]) {
    await page.fill('#leave', leave); expect(`실업급여 상·하한 해 ${leave || '퇴직일 비움'}`, `${await get('out-floor')} ${await get('out-max')} ${(await get('rules-date')).split(' ').slice(0, 2).join(' ')}`, want);
    expect(`실업급여 다른 해 안내 ${leave || '퇴직일 비움'}`, /년 값으로 계산했습니다/.test(await get('out-note')), leave.startsWith('2025') || leave.startsWith('2028')); }
  await page.fill('#leave', '');
  await type('wage', '3500000'); expect('실업급여 2027년 월 350만', `${await get('out-daily')} ${await get('out-kind')}`, '69,230 평균임금의 60%');
  await type('wage', '4000000'); expect('실업급여 2027년 월 400만', `${await get('out-daily')} ${await get('out-kind')}`, '70,568 상한액'); expect('실업급여 2027년 월 400만 안내', (await get('out-note')).includes('원이라 상한 70,568원을'), true);
  await type('hours', '6'); expect('실업급여 2027년 6시간 월 400만', `${await get('out-daily')} ${await get('out-kind')}`, '70,568 상한액'); await type('wage', '3000000'); expect('실업급여 2027년 6시간 월 300만', `${await get('out-daily')} ${await get('out-kind')}`, '59,340 평균임금의 60%'); await type('hours', '8');
  // 시급·주휴수당: 주휴 = 주 시간 ÷ 40 × 8(15시간 이상), 월 = (주 + 주휴) × 365/7/12 반올림
  await fresh('hourly-wage.html');
  expect('시급 빈 화면', await get('sticky-monthly'), '—');
  await type('wage', '10700'); expect('최저임금 주 40시간 월급', await get('out-monthly'), '2,236,300'); expect('최저임금 주휴수당', await get('out-holiday'), '85,600');
  expect('시급 계산기 최저임금 이름표', await page.$$eval('main .tbl tr', t => t.map(r => [...r.cells].map(c => c.textContent.trim()).join(' ')).filter(x => /년 최저임금/.test(x)).join('/')), '2027년 최저임금 10,700원');   // 고시된 내년 값이 없으면 한 줄
  for (const [d, n, want] of [['5', '4', '1,112,800'], ['7', '2', '652,700'], ['3', '5', '834,600'], ['9', '5', '2,589,400']]) {
    await type('daily', d); await type('days', n); expect(`시급 10,700 ${d}시간×${n}일`, await get('out-monthly'), want);
  }

  // ------------------------------------------------------------ 연말정산·등기비용·연금계좌·육아휴직·연차·임대소득세 (2026-10 추가). 본문 예시 포함
  const openGroups = async () => page.evaluate(() => document.querySelectorAll('#calc-form details').forEach(d => { d.open = true; }));
  // 연말정산: 근로소득공제·기본공제·4대보험, 카드 25% 초과(15·30·40%, 한도 300만+자녀), 근로소득세액공제 한도 '× 1/2', 연금계좌 12·15%, 표준 13만(건강·고용보험료 공제 없음) vs 항목별 중 작은 세금
  await fresh('year-end-tax.html');
  expect('연말정산 빈 화면', await get('sticky-monthly'), '—');
  await type('salary', '50000000'); expect('연말정산 5천 결정세액', await get('out-tax'), '2,788,716'); expect('연말정산 5천 환급 0', await get('out-total'), '0');
  await openGroups(); await type('credit', '15000000'); await type('debit', '5000000'); expect('연말정산 카드 공제', await get('out-card'), '1,875,000'); expect('연말정산 카드 환급', await get('out-total'), '309,370');
  await type('saving', '6000000'); expect('연말정산 연금저축 환급', await get('out-total'), '1,299,370');
  await type('withheld', '500000'); expect('연말정산 추가 납부', await get('sticky-monthly'), '추가 납부 1,218,200원');
  await page.click('[data-preset="family"]'); expect('연말정산 6천 4인 결정세액', await get('out-tax'), '1,035,452'); expect('연말정산 의료비(3% 초과)', await get('out-c-medical'), '180,000');
  await page.click('[data-preset="high"]'); expect('연말정산 8천 근로소득세액공제 한도', await get('out-c-earned'), '500,000'); expect('연말정산 8천 표준세액공제', await get('out-c-standard'), '0');
  // 등기비용: 국민주택채권(공시가격 × 1,000분의 13~31) × 할인율, 인지세 1억~10억 15만, 수수료 2025-08 인상분
  await fresh('registration-cost.html');
  expect('등기비용 빈 화면', await get('sticky-monthly'), '—');
  for (const [pr, total, bond] of [['s6', '1,182,000', '10,920,000'], ['s9', '2,043,000', '19,530,000'], ['l3', '468,000', '3,780,000']]) {
    await page.click(`[data-preset="${pr}"]`); expect(`등기비용 ${pr}`, await get('out-total'), total); expect(`채권 매입 ${pr}`, await get('out-bond'), bond);
  }
  // 연금저축·IRP: 600만·900만, 16.5%·13.2%
  await fresh('pension-tax-credit.html');
  expect('연금계좌 빈 화면', await get('sticky-monthly'), '—');
  for (const [pr, want] of [['s6', '990,000'], ['s9', '1,485,000'], ['h9', '1,188,000']]) { await page.click(`[data-preset="${pr}"]`); expect(`연금계좌 ${pr}`, await get('out-total'), want); }
  await page.click('[data-preset="s6"]'); expect('연금계좌 남은 한도 공제', await get('out-room-credit'), '495,000');
  // 육아휴직: 250·200·160만(80%), 하한 70만, 6+6 250·250·300·350·400·450
  await fresh('parental-leave.html');
  expect('육아휴직 빈 화면', await get('sticky-monthly'), '—');
  await page.click('[data-preset="w300"]'); expect('육아휴직 300만 1년', await get('out-total'), '23,100,000');
  await page.click('[data-preset="s66"]'); expect('육아휴직 6+6 500만', await get('out-total'), '20,000,000');
  await setChk('sixsix', false); await type('months', '12'); await type('wage', '1800000'); expect('육아휴직 180만 1년', await get('out-total'), '19,440,000');
  // 연차: 1년 미만 월 1일(최대 11), 15일 + 2년마다 1일(최대 25), 수당 = 월 통상임금 ÷ 209 × 8
  await fresh('annual-leave.html');
  expect('연차 빈 화면', await get('sticky-monthly'), '—');
  await page.fill('#join', '2023-09-21'); await page.fill('#base', '2026-09-21'); await type('wage', '3000000'); await type('unused', '5');
  expect('연차 3년', await get('out-now'), '16'); expect('연차수당 5일', await get('out-pay'), '574,160'); expect('연차 다음 발생', await get('out-next'), '2027-09-21 · 16일'); await page.fill('#join', '2026-01-31'); await page.fill('#base', '2026-02-10'); expect('연차 1월 31일 입사 첫 발생', await get('out-next'), '2026-03-01 · 1일'); await page.fill('#base', '2026-09-21');
  await page.fill('#join', '2026-03-21'); expect('연차 6개월', await get('out-now'), '6');
  await page.fill('#join', '2005-01-01'); expect('연차 최대 25일', await get('out-now'), '25');
  // 주택임대소득세: 1주택 비과세, 분리과세 (수입 − 50·60% − 200·400만) × 14% + 1.4%, 간주임대료 (보증금 − 3억) × 60% × 3.1%
  await fresh('rental-income-tax.html');
  expect('임대소득세 빈 화면', await get('sticky-monthly'), '—');
  await page.click('[data-preset="two"]'); expect('임대소득세 2주택 미등록', await get('out-total'), '616,000');
  await page.click('[data-preset="tworeg"]'); expect('임대소득세 2주택 등록', await get('out-total'), '123,200');
  await page.click('[data-preset="three"]'); expect('간주임대료 8억', await get('out-deemed'), '9,300,000'); expect('3주택 종합과세', await get('sticky-monthly'), '종합과세 대상');
  await page.selectOption('#homes', '1'); expect('1주택 비과세', await get('out-kind'), '비과세');

  // ------------------------------------------------------------ 안내 글 4편 (2026-10) 본문 숫자
  // guide-jongbuse-threshold.html — 1주택 공시가격별, 세액공제, 2·3주택, 공동명의(각 9억), 같은 집 재산세
  await fresh('comprehensive-property-tax.html');
  for (const [kind, age, hold, pr, want] of [['one', 'a0', 'h0', '1300000000', '230,400'], ['one', 'a0', 'h0', '1800000000', '1,526,400'], ['one', 'a0', 'h0', '2000000000', '2,275,200'], ['one', 'a0', 'h0', '2500000000', '4,795,200'],
                                             ['one', 'a0', 'h0', '3000000000', '7,747,200'], ['one', 'a60', 'h5', '2000000000', '1,365,120'], ['one', 'a65', 'h10', '1800000000', '457,920'],
                                             ['two', 'a0', 'h0', '2000000000', '3,139,200'], ['three', 'a0', 'h0', '2000000000', '3,139,200'], ['two', 'a0', 'h0', '900000000', '0']]) {
    await page.selectOption('#kind', kind); if (kind === 'one') { await page.selectOption('#age', age); await page.selectOption('#hold', hold); }
    await type('price', pr); expect(`종부세 글 ${kind} ${age} ${hold} ${pr}`, await get('out-total'), want);
  }
  // 2026-11-28 보강: 1주택 표 14~40억, 세액공제 표, 2·3주택 합계 12~40억, 고지서 금액 예시(13억 2,300만원, 2주택 합계 34억 5,900만원)
  for (const [kind, age, hold, pr, want] of [['one', 'a0', 'h0', '1400000000', '460,800'], ['one', 'a0', 'h0', '1600000000', '921,600'], ['one', 'a0', 'h0', '1700000000', '1,152,000'], ['one', 'a0', 'h0', '2200000000', '3,024,000'],
      ['one', 'a0', 'h0', '2800000000', '6,566,400'], ['one', 'a0', 'h0', '3500000000', '11,347,200'], ['one', 'a0', 'h0', '4000000000', '15,379,200'], ['one', 'a0', 'h0', '1323000000', '283,392'],
      ['one', 'a60', 'h5', '1500000000', '414,720'], ['one', 'a65', 'h10', '1500000000', '207,360'], ['one', 'a70', 'h15', '1500000000', '138,240'], ['one', 'a65', 'h10', '2000000000', '682,560'], ['one', 'a70', 'h15', '2000000000', '455,040'],
      ['one', 'a60', 'h5', '2500000000', '2,877,120'], ['one', 'a65', 'h10', '2500000000', '1,438,560'], ['one', 'a70', 'h15', '2500000000', '959,040'], ['one', 'a60', 'h5', '3000000000', '4,648,320'], ['one', 'a65', 'h10', '3000000000', '2,324,160'], ['one', 'a70', 'h15', '3000000000', '1,549,440'],
      ['two', 'a0', 'h0', '1000000000', '187,200'], ['two', 'a0', 'h0', '1200000000', '561,600'], ['three', 'a0', 'h0', '1200000000', '561,600'], ['two', 'a0', 'h0', '1500000000', '1,267,200'], ['two', 'a0', 'h0', '1800000000', '2,260,800'], ['three', 'a0', 'h0', '1800000000', '2,260,800'],
      ['two', 'a0', 'h0', '2500000000', '5,875,200'], ['three', 'a0', 'h0', '2500000000', '5,875,200'], ['two', 'a0', 'h0', '3000000000', '8,827,200'], ['three', 'a0', 'h0', '3000000000', '9,331,200'],
      ['two', 'a0', 'h0', '3500000000', '12,643,200'], ['three', 'a0', 'h0', '3500000000', '15,667,200'], ['two', 'a0', 'h0', '4000000000', '16,459,200'], ['three', 'a0', 'h0', '4000000000', '22,003,200'],
      ['two', 'a0', 'h0', '3459000000', '12,330,288'], ['three', 'a0', 'h0', '3459000000', '15,147,648']]) {
    await page.selectOption('#kind', kind); if (kind === 'one') { await page.selectOption('#age', age); await page.selectOption('#hold', hold); }
    await type('price', pr); expect(`종부세 글 보강 ${kind} ${age} ${hold} ${pr}`, await get('out-total'), want);
  }
  await page.selectOption('#kind', 'one'); await page.selectOption('#age', 'a0'); await page.selectOption('#hold', 'h0'); await type('price', '1323000000'); expect('종부세 글 13억 2,300만 과세표준', await get('out-base'), '73,800,000');
  await page.selectOption('#kind', 'two'); await type('price', '3459000000'); expect('종부세 글 2주택 34억 5,900만 과세표준', await get('out-base'), '1,535,400,000');
  await fresh('property-tax.html'); await type('price', '1500000000'); expect('재산세 1주택 15억', await get('out-total'), '3,429,000');
  // guide-year-end-december.html — 총급여 5천·본인 1명, 기납부세액 추정
  await fresh('year-end-tax.html'); await openGroups(); await type('salary', '50000000');
  for (const [credit, debit, want] of [['20000000', '', '185,620'], ['', '20000000', '371,250'], ['12500000', '7500000', '371,250']]) {
    await page.fill('#credit', ''); await page.fill('#debit', ''); if (credit) await type('credit', credit); if (debit) await type('debit', debit);
    expect(`연말정산 글 카드 ${credit}/${debit}`, await get('out-total'), want);
  }
  await page.fill('#debit', ''); await type('credit', '15000000'); await type('debit', '5000000'); await type('saving', '6000000'); await type('irp', '3000000'); expect('연말정산 글 연금 900만', await get('out-total'), '1,794,370');
  await page.fill('#saving', ''); await page.fill('#irp', ''); await setChk('marriage', true); expect('연말정산 글 혼인', await get('out-total'), '859,370'); await setChk('marriage', false);
  await page.fill('#credit', ''); await page.fill('#debit', ''); await type('salary', '30000000'); expect('연말정산 글 3천 결정세액', await get('out-tax'), '482,125');
  await type('saving', '3300000'); expect('연말정산 글 3천 연금 330만', await get('out-total'), '530,330'); await type('saving', '6000000'); await type('irp', '3000000'); expect('연말정산 글 3천 연금 900만', await get('out-total'), '530,330');
  // guide-gift-vs-inheritance.html
  await fresh('gift-tax.html'); await type('amount', '1000000000'); expect('증여 글 10억 성년', await get('out-tax'), '218,250,000');
  for (const [a, w] of [['500000000', '77,600,000'], ['250000000', '29,100,000']]) { await type('amount', a); expect(`증여 글 나눠 주기 ${a}`, await get('out-tax'), w); }
  await page.goto(BASE + 'guide-gift-vs-inheritance.html'); expect('증여 글 나눠 주기 표', await page.$$eval('main tr', t => ['1억 5,520만원', '1억 1,640만원'].every(w => t.some(r => r.textContent.includes(w)))), true);
  await page.goto(BASE + 'guide-gift-vs-inheritance.html'); expect('증여 글 10년 안 상속 합계 = 증여 안 함', await page.$$eval('main tr', t => t.some(r => r.textContent.includes('1억 3,434만 5,000원') && r.textContent.includes('1억 7,314만 5,000원'))), true);
  await fresh('inheritance-tax.html');
  for (const [est, spouse, kids, prior, priorTax, want] of [['1300000000', false, '2', '', '', '173,145,000'], ['1000000000', false, '2', '300000000', '40000000', '134,345,000'], ['1000000000', false, '1', '', '', '86,330,000'], ['1300000000', true, '2', '', '', '36,860,000']]) {
    await setChk('spouse', spouse); await type('kids', kids); await page.fill('#prior', ''); await page.fill('#priorTax', ''); if (prior) { await type('prior', prior); await type('priorTax', priorTax); }
    await type('estate', est); expect(`상속 글 ${est} ${spouse ? '배우자' : ''} 자녀${kids}${prior ? ' 증여' + prior : ''}`, await get('out-tax'), want);
  }
  // guide-savings-real-rate.html — 단리, 15.4%
  await fresh('savings.html');
  for (const [kind, amt, m, r, method, id, want] of [['deposit', '12000000', '12', '3', 'simple', 'out-net', '304,560'], ['deposit', '6500000', '12', '3', 'simple', 'out-interest', '195,000'], ['installment', '100000', '12', '10', 'simple', 'out-net', '54,990'],
                                                     ['installment', '300000', '12', '7', 'simple', 'out-net', '115,480'], ['installment', '1000000', '24', '3', 'simple', 'out-interest', '750,000'], ['installment', '1000000', '36', '3', 'simple', 'out-interest', '1,665,000'],
                                                     ['installment', '1000000', '12', '3', 'compound', 'out-interest', '196,798'], ['deposit', '100000000', '12', '3', 'simple', 'out-net', '2,538,000']]) {
    await radio('kind', kind); await radio('method', method); await type('months', m); await type('rate', r); await type('amount', amt); expect(`적금 글 ${kind} ${amt} ${m}개월 ${r}% ${method}`, await get(id), want);
  }

  // ------------------------------------------------------------ 안내 글 7편 (2026-10 2차) 본문 숫자
  // guide-jeonse-loan-vs-rent.html — 전세 3억·80%·24개월·기회비용 3%, 월세 보증금 5천·100만, 연말정산 총급여 5천
  await fresh('jeonse-loan.html'); await type('deposit', '300000000');
  for (const [rate, want] of [['3.5', '850,000'], ['4.875', '1,125,000'], ['4', '950,000']]) { await type('rate', rate); expect(`전세대출 글 ${rate}%`, await get('out-housing'), want); }
  await fresh('rent.html'); await type('rent', '1000000'); await page.fill('#maint', ''); await type('deposit', '50000000'); await type('rate', '3');
  expect('전세대출 글 월세 월 실부담', await get('out-monthly'), '1,125,000'); expect('전세대출 글 월세 1년', await get('out-yearly'), '13,500,000');
  await fresh('year-end-tax.html'); await openGroups(); await type('salary', '50000000');
  await type('rent', '12000000'); expect('전세대출 글 월세 세액공제 환급', await get('out-total'), '1,870,000'); await page.fill('#rent', '');
  await type('lease', '9600000'); expect('전세대출 글 전세대출 소득공제 환급', await get('out-total'), '633,600');
  // registration-cost.html — 할인율·지역·집값별, 취득세 포함 합계(등기비용 표 글의 숫자. 등기비용 계산기에는 6억원 합계만)
  await fresh('registration-cost.html'); await page.click('[data-preset="s6"]');
  for (const [d, want] of [['8', '873,600'], ['12', '1,310,400']]) { await type('discount', d); expect(`등기비용 계산기 할인율 ${d}%`, await get('out-bond-cost'), want); }
  await type('discount', '10'); await type('acq', '6600000'); expect('등기비용 계산기 6억 + 취득세', await get('out-total'), '7,782,000');
  await page.selectOption('#region', 'other'); await page.fill('#acq', ''); expect('등기비용 계산기 그 밖 지역 4.2억', await get('out-bond-cost'), '882,000');
  await page.click('[data-preset="l3"]'); await type('acq', '3300000'); expect('등기비용 계산기 그 밖 지역 3억 + 취득세', await get('out-total'), '3,768,000');
  await page.selectOption('#region', 'metro'); await page.fill('#acq', ''); expect('등기비용 계산기 광역시 2.1억', await get('out-bond-cost'), '483,000');
  await page.click('[data-preset="s9"]'); await type('acq', '29700000'); expect('등기비용 계산기 9억 + 취득세', await get('out-total'), '31,743,000');
  await fresh('acquisition-tax.html'); await page.selectOption('#situation', 'one'); await type('price', '300000000'); expect('등기비용 계산기 취득세 3억', await get('out-total'), '3,300,000');
  // guide-annual-leave-pay.html — 입사일 기준
  await fresh('annual-leave.html');
  for (const [join, base, wage, unused, now, pay] of [['2025-03-02', '2026-03-02', '2500000', '10', '15', '956,930'], ['2021-01-04', '2026-12-31', '4000000', '3', '17', '459,330'],
                                                      ['2016-01-04', '2026-12-31', '5000000', '7', '19', '1,339,709'], ['2026-03-02', '2026-12-31', '2500000', '0', '9', '0']]) {
    await page.fill('#join', join); await page.fill('#base', base); await type('wage', wage); await type('unused', unused);
    expect(`연차 글 ${join} 연차`, await get('out-now'), now); expect(`연차 글 ${join} 수당`, await get('out-pay'), pay);
  }
  // guide-minimum-wage-2027.html — 시급 칸에 10,700원·9,630원
  await fresh('hourly-wage.html');
  for (const [w, d, n, want] of [['10700', '8', '5', '2,236,300'], ['10700', '6', '5', '1,669,200'], ['10700', '5', '4', '1,112,800'], ['10700', '3', '5', '834,600'], ['10700', '7', '2', '652,700'], ['10700', '4', '3', '556,400'], ['9630', '8', '5', '2,012,670']]) {
    await type('wage', w); await type('daily', d); await type('days', n); expect(`최저임금 글 ${w} ${d}×${n}`, await get('out-monthly'), want);
  }
  await type('wage', '10700'); await type('daily', '8'); await type('days', '5'); await setChk('biz', true); expect('최저임금 글 2.2%', await get('out-net'), '2,187,110'); expect('최저임금 글 2.2% 떼는 돈', await get('out-tax'), '49,190');
  // guide-rental-income-two-homes.html
  await fresh('rental-income-tax.html');
  for (const [homes, high, rent, dep, reg, other, want] of [['2', false, '500000', '', false, true, '154,000'], ['2', false, '500000', '', true, true, '0'], ['2', false, '1500000', '', false, true, '1,078,000'], ['2', false, '1500000', '', true, true, '492,800'],
                                                           ['2', false, '1660000', '', false, true, '1,225,840'], ['2', false, '1000000', '', false, false, '924,000'], ['2', true, '', '1300000000', false, true, '1,124,200'], ['1', true, '1000000', '', false, true, '616,000'],
                                                           ['2', false, '1660000', '', true, true, '611,072'], ['2', false, '1660000', '', false, false, '1,533,840'], ['2', false, '500000', '', false, false, '462,000'], ['2', false, '1500000', '', false, false, '1,386,000']]) {
    await page.selectOption('#homes', homes); await setChk('high', high); await setChk('highBoth', high && homes === '2'); await page.fill('#rent', ''); await page.fill('#deposit', ''); if (rent) await type('rent', rent); if (dep) await type('deposit', dep); await setChk('reg', reg); await setChk('otherLow', other);
    expect(`임대소득 글 ${homes}주택${high ? ' 고가' : ''} ${rent || dep}${reg ? ' 등록' : ''}${other ? '' : ' 기본공제X'}`, await get('out-total'), want);
  }
  await page.selectOption('#homes', '2'); await setChk('high', false); await setChk('reg', false); await type('rent', '1700000'); expect('임대소득 글 월 170만 종합과세', await get('out-kind'), '종합과세');
  await page.fill('#rent', ''); await setChk('high', true); await type('deposit', '1500000000'); expect('임대소득 글 한 채만 고가 2주택 15억 비과세', await get('out-kind'), '비과세'); await setChk('highBoth', true); expect('임대소득 글 고가 2주택 15억 종합과세', await get('out-kind'), '종합과세');
  await type('deposit', '1200000000'); expect('임대소득 글 고가 2주택 12억 비과세', await get('out-kind'), '비과세');
  // 월세를 월급과 합칠 때: 근로소득 과세표준(year-end-tax.html, 본인 1명) + 월세 × 12 × (1 − 42.6%) → income-tax.html 산출세액의 차이 × 1.1
  { const bases = {}; await fresh('year-end-tax.html'); await openGroups();
    for (const sal of [50000000, 70000000, 100000000, 120000000]) { await type('salary', String(sal)); bases[sal] = Number((await get('out-base')).replace(/,/g, '')); }
    await fresh('income-tax.html'); await openGroups(); await page.selectOption('#method', 'book');
    const comp = async b => { await type('revenue', String(b + 1500000)); return Number((await get('out-computed')).replace(/,/g, '')); };   // 본인 기본공제 150만원을 더해 과세표준을 b로 맞춘다
    const won = async (b, rent) => Math.floor(((await comp(b + Math.round(rent * 12 * 0.574))) - (b ? await comp(b) : 0)) * 1.1 + 1e-6).toLocaleString('en-US');
    for (const [sal, a, b] of [[50000000, '1,897,988', '2,273,040'], [70000000, '2,883,137', '3,483,219'], [100000000, '3,036,781', '3,733,964'], [120000000, '4,428,639', '5,303,760']]) expect(`임대소득 글 종합과세 총급여 ${sal}`, [await won(bases[sal], 1670000), await won(bases[sal], 2000000)].join(' / '), a + ' / ' + b);
    const alone = async rent => { await type('revenue', String(Math.round(rent * 12 * 0.574))); return Math.floor(Number((await get('out-tax')).replace(/,/g, '')) * 1.1 + 1e-6).toLocaleString('en-US'); };   // 다른 소득이 없으면 본인 기본공제와 표준세액공제 7만원까지 뺀다
    expect('임대소득 글 월세가 전부일 때 종합과세', [await alone(1000000), await alone(1660000)].join(' / '), '278,608 / 578,648'); }
  // income-tax.html 본문 + guide-freelancer-refund.html — 혼자, 단순경비율 940909(64.1%·초과 49.7%)
  await fresh('income-tax.html');
  for (const [v, want] of [['10000000', '269,060'], ['20000000', '362,120'], ['30000000', '455,180'], ['40000000', '548,240'], ['50000000', '161,150']]) { await type('revenue', v); expect(`종소세 수입 ${v} 환급`, await get('out-total'), want); }
  await type('revenue', '30000000'); expect('종소세 3천 경비', await get('out-expense'), '19,230,000'); expect('종소세 3천 과세표준', await get('out-base'), '9,270,000'); expect('종소세 3천 결정세액', await get('out-tax'), '486,200');
  await type('family', '3'); expect('종소세 3천 부양 2명', await get('out-total'), '653,180'); await type('family', '1');
  await openGroups(); await type('saving', '3000000'); expect('종소세 3천 연금저축 300만', await get('out-total'), '950,180'); await type('saving', '0');
  { // guide-freelancer-refund.html — 업종별 단순경비율(2025년 귀속 고시)과 수입 2,000만·3,000만원 환급, 2027년 2.2%
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    await page.goto(BASE + 'guide-freelancer-refund.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' ');
    await fresh('income-tax.html');
    for (const [code, rate, r2, r3] of [['940903', '61.7', '330,440', '407,660'], ['940909', '64.1', '362,120', '455,180'], ['940913', '73.7', '488,840', '645,260'], ['940918', '79.4', '564,080', '758,120']]) {
      await page.fill('#rateBase', rate); for (const [v, want] of [['20000000', r2], ['30000000', r3]]) { await type('revenue', v); expect(`프리랜서 글 ${code} 수입 ${Number(v) / 1e4}만`, await get('out-total'), want); }
      expect(`프리랜서 글 ${code} 표`, t.includes(`(${code})${rate}%${krw(r2)}${krw(r3)}`), true);
    }
    expect('프리랜서 글 3.3%와 2.2%', [`떼는 돈이 ${krw(3e7 * .033)}에서 ${krw(3e7 * .022)}으로 ${krw(3e7 * .011)} 줄어`, '2027년 5월에 신고하는 2026년 수입은 대부분 3.3%로 뗀 돈'].every(s => t.includes(s)), true);
    await fresh('income-tax.html'); await type('revenue', '30000000'); await openGroups();
  }
  await page.selectOption('#method', 'book'); await type('expense', '5000000');
  expect('종소세 장부 경비 500만 결정세액', await get('out-tax'), '2,195,000'); expect('종소세 장부 추가 납부', await get('out-total'), '1,424,500'); expect('종소세 장부 추가 납부 문구', (await get('out-kicker')).includes('더 내는'), true);
  await fresh('income-tax.html'); await page.click('.chip[data-preset="r5"]'); expect('종소세 5천 예시 버튼', await get('out-total'), '161,150');
  // land-multiple.html — 예시 100만 → 2,000만원(1990→2026) 20배·연 8.68%, 같은 20배를 20년이면 16.16%, 물가는 2015~2025년만
  await fresh('land-multiple.html'); await page.click('.chip[data-preset="ex"]');
  expect('땅값 예시 배수', await get('out-big'), '20'); expect('땅값 예시 연평균', await get('out-cagr'), '8.68'); expect('땅값 예시 기간', await get('out-years'), '36년');
  expect('땅값 예시 평당', await get('out-s3'), '66,115,702'); expect('땅값 1990→2026 물가', await get('out-cpi'), '3.11배'); expect('땅값 직접 입력은 지역 지수 안내 없음', (await get('out-cpi-note')).includes('월 값입니다'), false);
  await page.selectOption('#yearThen', '2006'); expect('땅값 20배 20년 연평균', await get('out-cagr'), '16.16');
  await page.selectOption('#yearThen', '2015'); await page.selectOption('#yearNow', '2025'); await type('priceNow', '2000000');
  expect('땅값 2015→2025 물가 배수', await get('out-cpi'), '1.23배'); expect('땅값 물가 뺀 배수', await get('out-real'), '1.63배');
  await type('area', '100'); await radio('areaUnit', 'py');
  expect('땅값 100평 ㎡', await get('out-area-m2'), '330.58'); expect('땅값 100평 그때', await get('out-total-then'), '330,578,512'); expect('땅값 100평 지금', await get('out-total-now'), '661,157,025');
  // 지역 고르기 — 한국부동산원 지가지수(tools/data/land_index.json). 올해는 9월 지수라 기간이 9개월 짧다
  await fresh('land-multiple.html'); expect('땅값 지역 처음 빈 화면', await get('sticky-monthly'), '—');
  await page.selectOption('#region', '서울 강남구');
  // 본문 「지역 지수와 내 땅의 공시지가 배수」 절의 숫자도 여기서 확인 (강남구 1990→2026, 1987→2026, 전국 1990→2026)
  expect('땅값 강남구 1990→2026 배수', await get('out-big'), '2.54'); expect('땅값 강남구 연평균', await get('out-cagr'), '2.64'); expect('땅값 강남구 기간', await get('out-years'), '35년 10개월');
  // 「지금 1㎡당 가격」을 넣으면 그때 가격을 지수 비율로 거꾸로 추정 (FAQ: 강남구 1,000만원/㎡ → 1990년 약 394만원)
  await type('regionPrice', '10000000'); expect('땅값 강남구 그때 1㎡당 추정', await get('out-rp-then-m2'), '394만원'); expect('땅값 강남구 지금 평당', await get('out-rp-now-py'), '3,306만원'); expect('땅값 강남구 평당 오른 금액(보이는 값끼리 셈)', await get('out-rp-diff-py'), '2,004만원');
  expect('땅값 강남구 그때 평당 결과 칸', await get('out-s3'), '1,302만원'); await type('regionPrice', '');
  await page.selectOption('#yearThen', '1987'); expect('땅값 강남구 1987→2026 배수', await get('out-big'), '7.07'); await page.selectOption('#yearThen', '1990');
  await page.selectOption('#region', '전국'); expect('땅값 전국 1990→2026 배수', await get('out-big'), '1.94'); expect('땅값 전국 물가 기준', /2025=100.*2026년 102\.74.*2026년 지역 지수는 10월 값/.test(await get('out-cpi-note')), true);
  await page.selectOption('#yearNow', '2025');
  expect('땅값 전국 1990→2025', await get('out-big'), '1.9'); expect('땅값 전국 물가 배수', await get('out-cpi'), '3.03배'); expect('땅값 전국 물가 뺀 배수', await get('out-real'), '0.63배');
  // 연도는 그 지역 자료가 있는 해만 고를 수 있다. 해운대는 1994년부터라 1990이 1994로 옮겨지고, 다른 지역으로 바꾸면 1990으로 돌아온다
  await page.selectOption('#region', '부산 해운대구'); expect('땅값 해운대 그때 연도 옮김', await page.inputValue('#yearThen'), '1994');
  expect('땅값 해운대 연도 목록 첫 해', await page.$eval('#yearThen option', o => o.value), '1994'); expect('땅값 해운대 안내', (await get('out-note')).includes('1994년부터'), true);
  await page.selectOption('#region', '서울 강남구'); expect('땅값 지역 바꾸면 고른 해로', await page.inputValue('#yearThen'), '1990');
  // 공유 링크의 연도가 살아야 한다(2026-11 버그: 그때 연도가 1990으로 돌아가 34년이 36년으로 계산됨). 지역 고르기·목록 밖 연도도
  await fresh('land-multiple.html?mode=direct&priceThen=10800000&priceNow=46220000&yearThen=1992&yearNow=2026');
  expect('땅값 공유 링크 그때 연도', await page.inputValue('#yearThen'), '1992'); expect('땅값 공유 링크 기간', await get('out-years'), '34년');
  expect('땅값 공유 링크 배수', await get('out-big'), '4.28'); expect('땅값 공유 링크 연평균', await get('out-cagr'), '4.37');
  await fresh('land-multiple.html?mode=region&region=' + encodeURIComponent('서울 강남구') + '&yearThen=1992&yearNow=2020');
  expect('땅값 공유 링크 지역 연도', (await page.inputValue('#yearThen')) + '→' + (await page.inputValue('#yearNow')), '1992→2020'); expect('땅값 공유 링크 지역 기간', await get('out-years'), '28년');
  await fresh('land-multiple.html?mode=direct&priceThen=1000000&priceNow=2000000&yearThen=1970&yearNow=2026');
  expect('땅값 목록 밖 연도는 처음 값', await page.inputValue('#yearThen'), '1990'); expect('땅값 목록 밖 연도 기간', await get('out-years'), '36년');
  // apartment-multiple.html — 예시 3억 → 9억(2006→2026) 3배·연 5.65%, 같은 3배를 10년이면 11.61% (FAQ·본문 숫자)
  // 지역 고르기(한국부동산원 아파트 매매가격지수)는 tools/data/apt_index.json이 들어오면 기대값을 더할 것
  await fresh('apartment-multiple.html'); expect('아파트 처음 빈 화면', await get('sticky-monthly'), '—');
  await page.click('.chip[data-preset="ex"]');
  expect('아파트 예시 배수', await get('out-big'), '3'); expect('아파트 예시 연평균', await get('out-cagr'), '5.65'); expect('아파트 예시 기간', await get('out-years'), '20년');
  expect('아파트 예시 오른 금액', await get('out-s3'), '6억원'); expect('아파트 예시 표 오른 금액', await get('out-diff'), '6억원');
  await page.selectOption('#yearThen', '2016'); expect('아파트 3배 10년 연평균', await get('out-cagr'), '11.61');
  // 지역 고르기 — 한국부동산원 아파트 매매가격지수(tools/data/apt_index.json, 2026년 9월까지). 본문 「지역 지수로 본 배수」 절·FAQ 숫자
  await fresh('apartment-multiple.html'); expect('아파트 지역 처음 빈 화면', await get('sticky-monthly'), '—');
  await page.selectOption('#region', '전국');
  expect('아파트 전국 2006→2026', await get('out-big'), '1.48'); expect('아파트 전국 연평균', await get('out-cagr'), '1.99'); expect('아파트 전국 기간', await get('out-years'), '19년 11개월');
  expect('아파트 전국 평균 매매가 자동', await page.inputValue('#regionPrice'), '526,000,000'); expect('아파트 전국 2006 시세 추정', await get('out-s3'), '3억 5,500만원');
  await page.selectOption('#yearNow', '2025'); expect('아파트 평균가는 최신 달 기준이라 2006 추정 그대로', await get('out-s3'), '3억 5,500만원');
  expect('아파트 전국 2006→2025 물가', await get('out-cpi'), '1.53배'); expect('아파트 전국 물가 뺀 배수', await get('out-real'), '0.93배'); await page.selectOption('#yearNow', '2026');
  await page.selectOption('#yearThen', '2012'); expect('아파트 전국 2012→2026', await get('out-big'), '1.23');
  await page.selectOption('#yearThen', '2003'); expect('아파트 전국 2003→2026', await get('out-big'), '1.77');
  await page.selectOption('#region', '서울 전체'); expect('아파트 서울 2003→2026', await get('out-big'), '2.25');
  await page.selectOption('#yearThen', '2006'); expect('아파트 서울 2006→2026', await get('out-big'), '1.7');
  await page.selectOption('#region', '세종 전체'); expect('아파트 세종은 2012년부터', await page.inputValue('#yearThen'), '2012');
  await page.fill('#regionPrice', '500000000'); await page.dispatchEvent('#regionPrice', 'input'); await page.selectOption('#region', '전국');
  expect('아파트 직접 넣은 시세는 지역을 바꿔도 그대로', await page.inputValue('#regionPrice'), '500,000,000');
  // 자료보다 이른 해를 고른 뒤 지역을 고르면 그 지역 첫 해로 옮기고 알려 준다(2026-11 「계산이 안 돼」 — 1992 → 수정구 2003)
  await fresh('apartment-multiple.html'); await page.selectOption('#yearThen', '1992'); await page.selectOption('#region', '경기 성남시 수정구');
  expect('아파트 수정구 1992 → 2003', await page.inputValue('#yearThen'), '2003'); expect('아파트 수정구 배수', await get('out-big'), '2.3');
  expect('아파트 연도 옮김 안내', (await get('out-note')).includes('1992년은 이 지역 자료가 없어'), true);
  // 지역 목록과 설명은 아파트 자료여야 한다(자료가 없을 때 땅값 목록이 들어간 적 있음)
  expect('아파트 지역 설명은 아파트 지수', (await page.textContent('#region-fields') + await page.evaluate(() => document.getElementById('region').parentNode.textContent)).includes('아파트 매매가격지수'), true);
  // 직접 입력 + 지역 비교: 3억 → 9억(2006→2026)은 3배, 같은 기간 전국 지수 1.47배
  await fresh('apartment-multiple.html'); await page.click('.chip[data-preset="ex"]'); await page.selectOption('#region', '전국');
  expect('아파트 직접 입력 지역 비교', await get('out-cmp'), '1.48배');
  await fresh('apartment-multiple.html?mode=direct&priceThen=300000000&priceNow=900000000&yearThen=2010&yearNow=2026');
  expect('아파트 공유 링크 연도', await page.inputValue('#yearThen'), '2010'); expect('아파트 공유 링크 기간', await get('out-years'), '16년'); expect('아파트 공유 링크 연평균', await get('out-cagr'), '7.11');
  // ------------------------------------------------------------ 안내 글 6편 (2026-11) 본문 숫자
  // guide-gift-tax-free.html — 신고세액공제 3% 넣음
  await fresh('gift-tax.html');
  for (const [amt, rel, prior, marriage, skip, want] of [['10000000', 'other', '', false, false, '970,000'], ['10000000', 'kin', '', false, false, '0'], ['50000000', 'adult', '50000000', false, false, '4,850,000'],
      ['150000000', 'adult', '', false, false, '9,700,000'], ['200000000', 'adult', '', false, false, '19,400,000'], ['500000000', 'adult', '', false, false, '77,600,000'],
      ['150000000', 'adult', '', true, false, '0'], ['300000000', 'adult', '', true, false, '19,400,000'], ['50000000', 'minor', '', false, false, '2,910,000'],
      ['100000000', 'minor', '', false, false, '7,760,000'], ['300000000', 'minor', '', false, false, '44,620,000'], ['500000000', 'minor', '', false, false, '83,420,000'], ['1000000000', 'minor', '', false, false, '226,980,000'], ['1000000000', 'adult', '', false, false, '218,250,000'],
      ['800000000', 'spouse', '', false, false, '29,100,000'], ['1000000000', 'spouse', '', false, false, '67,900,000'], ['200000000', 'adult', '', false, true, '25,220,000']]) {
    await page.selectOption('#rel', rel); await page.fill('#prior', ''); if (prior) await type('prior', prior); await setChk('marriage', marriage); await setChk('skip', skip);
    await type('amount', amt); expect(`증여 면제 글 ${amt} ${rel}${prior ? ' 합산' + prior : ''}${marriage ? ' 혼인' : ''}${skip ? ' 세대생략' : ''}`, await get('out-tax'), want);
  }
  // guide-jongbuse-payment.html — 분납은 종부세(out-tax) 기준: 250만 초과~500만 이하는 250만 넘는 금액, 500만 초과는 절반. 농특세는 같은 비율
  await fresh('comprehensive-property-tax.html');
  for (const [kind, age, hold, pr, tax, rural] of [['one', 'a0', 'h0', '2000000000', '1,896,000', '379,200'], ['one', 'a0', 'h0', '2500000000', '3,996,000', '799,200'], ['one', 'a0', 'h0', '3000000000', '6,456,000', '1,291,200'],
      ['two', 'a0', 'h0', '2000000000', '2,616,000', '523,200'], ['two', 'a0', 'h0', '3000000000', '7,356,000', '1,471,200'], ['one', 'a60', 'h10', '2000000000', '758,400', '151,680']]) {
    await page.selectOption('#kind', kind); if (kind === 'one') { await page.selectOption('#age', age); await page.selectOption('#hold', hold); }
    await type('price', pr); expect(`종부세 납부 글 ${kind} ${age} ${hold} ${pr} 종부세`, await get('out-tax'), tax); expect(`종부세 납부 글 ${kind} ${pr} 농특세`, await get('out-rural'), rural);
  }
  // guide-apartment-multiple.html — 시·도별 2006·2012·2020년부터 배수와 평균 매매가(자동으로 넣는 값)
  await fresh('apartment-multiple.html');
  for (const [r, a06, a12, a20, avg] of [['전국', '1.48', '1.23', '1.05', '526,000,000'], ['서울 전체', '1.7', '1.59', '1.21', '1,364,000,000'], ['부산 전체', '1.65', '1.07', '0.94', '371,000,000'], ['대구 전체', '1.28', '1.12', '0.79', '322,000,000'], ['인천 전체', '1.58', '1.29', '1.05', '388,000,000'], ['광주 전체', '1.51', '1.12', '0.95', '270,000,000'], ['대전 전체', '1.64', '1.28', '0.95', '337,000,000'], ['울산 전체', '1.48', '1.04', '1.02', '318,000,000'], ['세종 전체', '', '1.17', '0.75', '531,000,000'], ['경기 전체', '1.46', '1.43', '1.13', '613,000,000'], ['강원 전체', '1.34', '1.06', '1.07', '188,000,000'], ['충북 전체', '1.43', '1.05', '1.09', '215,000,000'], ['충남 전체', '1.27', '1.02', '1.01', '199,000,000'], ['전북 전체', '1.58', '1.04', '1.09', '203,000,000'], ['전남 전체', '1.5', '0.97', '0.93', '179,000,000'], ['경북 전체', '1.2', '1.01', '1.01', '168,000,000'], ['경남 전체', '1.36', '0.89', '0.99', '231,000,000'], ['제주 전체', '1.77', '1.2', '1.04', '284,000,000']]) {
    await page.selectOption('#region', r); expect(`아파트 표 ${r} 평균 매매가`, await page.inputValue('#regionPrice'), avg);
    for (const [y, want] of [['2006', a06], ['2012', a12], ['2020', a20]]) { if (!want) continue; await page.selectOption('#yearThen', y); expect(`아파트 표 ${r} ${y}→2026`, await get('out-big'), want); }
  }
  for (const [r, want] of [['전국', '0.92'], ['서울 전체', '1.12'], ['대구 전체', '0.73'], ['세종 전체', '0.75']]) { await page.selectOption('#region', r); await page.selectOption('#yearThen', '2021'); expect(`아파트 글 ${r} 2021→2026`, await get('out-big'), want); }
  for (const [r, want] of [['부산 전체', '1.54'], ['서울 전체', '1.07']]) {   // 세종(2012년부터) 다음이라 지역을 먼저 고른다
    await page.selectOption('#region', r); await page.selectOption('#yearThen', '2006'); await page.selectOption('#yearNow', '2012'); expect(`아파트 글 ${r} 2006→2012`, await get('out-big'), want);
  }
  await page.selectOption('#region', '전국'); await page.selectOption('#yearNow', '2025'); expect('아파트 글 전국 2006→2025', await get('out-big'), '1.43');
  // guide-land-price-lookup.html — 직접 입력 30만 → 120만(2006→2026), 330㎡, 지역 고르기 전국
  await fresh('land-multiple.html'); await radio('mode', 'direct'); await type('priceThen', '300000'); await type('priceNow', '1200000'); await page.selectOption('#yearThen', '2006');
  expect('공시지가 글 4배', await get('out-big'), '4'); expect('공시지가 글 연평균', await get('out-cagr'), '7.18'); expect('공시지가 글 지금 평당', await get('out-s3'), '3,966,942');
  await type('area', '330'); expect('공시지가 글 330㎡ 그때', await get('out-total-then'), '99,000,000'); expect('공시지가 글 330㎡ 지금', await get('out-total-now'), '396,000,000'); expect('공시지가 글 늘어난 금액', await get('out-total-diff'), '297,000,000');
  expect('공시지가 글 물가', await get('out-cpi'), '1.57배'); expect('공시지가 글 물가 뺀 배수', await get('out-real'), '2.54배');
  await fresh('land-multiple.html'); await page.selectOption('#yearThen', '2006'); await page.selectOption('#region', '전국');
  expect('공시지가 글 전국 지가 2006→2026', await get('out-big'), '1.58'); expect('공시지가 글 전국 연평균', await get('out-cagr'), '2.32');
  await type('regionPrice', '1200000'); expect('공시지가 글 120만 → 2006 추정', await get('out-rp-then-m2'), '76만 1,700원');
  // guide-inheritance-threshold.html — 자녀 2명, 장례비 기본 500만
  await fresh('inheritance-tax.html');
  for (const [est, spouse, kids, fin, want] of [['500000000', false, '2', '', '0'], ['505000000', false, '2', '', '0'], ['510000000', false, '2', '', '485,000'], ['1500000000', false, '2', '', '231,345,000'],
      ['2000000000', false, '2', '', '424,860,000'], ['3000000000', false, '2', '', '812,860,000'], ['1500000000', true, '2', '', '59,031,429'], ['3000000000', true, '2', '', '314,834,286'],
      ['1000000000', false, '3', '', '86,330,000'], ['1364000000', false, '2', '', '191,769,000'], ['1364000000', true, '2', '', '43,954,857'], ['1500000000', false, '2', '300000000', '213,885,000']]) {
    await setChk('spouse', spouse); await type('kids', kids); await page.fill('#fin', ''); await page.fill('#prior', ''); await page.fill('#priorTax', ''); if (fin) await type('fin', fin);
    await type('estate', est); expect(`상속 기준 글 ${est} ${spouse ? '배우자+' : ''}자녀${kids}${fin ? ' 금융' + fin : ''}`, await get('out-tax'), want);
  }
  await setChk('spouse', true); await type('kids', '2'); await page.fill('#fin', ''); await type('estate', '1500000000'); expect('상속 기준 글 15억 배우자공제', await get('out-spouse'), '640,714,285');
  // 0원 경계가 움직이는 표와 10년 안 증여, 자녀만 재산별. [재산, 배우자, 빚, 재산 중 예금, 10년 안 증여, 그 산출세액, 상속세]
  for (const [est, sp, debt, fin, prior, ptax, want] of [['605000000', false, '100000000', '', '', '', '0'], ['705000000', false, '200000000', '', '', '', '0'], ['525000000', false, '', '100000000', '', '', '0'], ['565000000', false, '', '300000000', '', '', '0'],
      ['455000000', false, '', '', '50000000', '', '0'], ['505000000', false, '', '', '50000000', '', '4,850,000'], ['455000000', false, '', '', '200000000', '20000000', '0'], ['505000000', false, '', '', '200000000', '20000000', '9,700,000'],
      ['1005000000', true, '', '', '', '', '0'], ['1010000000', true, '', '', '', '', '485,000'], ['955000000', true, '', '', '200000000', '20000000', '0'],
      ['600000000', false, '', '', '', '', '9,215,000'], ['700000000', false, '', '', '', '', '28,130,000'], ['800000000', false, '', '', '', '', '47,530,000'], ['1000000000', false, '', '', '', '', '86,330,000'],
      ['700000000', false, '100000000', '', '', '', '9,215,000'], ['1000000000', false, '300000000', '', '', '', '28,130,000'], ['700000000', false, '', '200000000', '', '', '20,370,000']]) {
    await setChk('spouse', sp); await type('kids', '2'); for (const [id, x] of [['debt', debt], ['fin', fin], ['prior', prior], ['priorTax', ptax]]) { await page.fill('#' + id, ''); if (x) await type(id, x); }
    await type('estate', est); expect(`상속 경계 ${est}${sp ? ' 배우자' : ''}${debt ? ' 빚' + debt : ''}${fin ? ' 예금' + fin : ''}${prior ? ' 증여' + prior : ''}`, await get('out-tax'), want);
  }
  // guide-deposit-100m.html — 정기예금 단리, 15.4%
  await fresh('savings.html');
  for (const [amt, m, r, method, id, want] of [['100000000', '12', '2.5', 'simple', 'out-net', '2,115,000'], ['100000000', '12', '3', 'simple', 'out-tax', '462,000'], ['100000000', '12', '3.5', 'simple', 'out-net', '2,961,000'],
      ['100000000', '12', '4', 'simple', 'out-net', '3,384,000'], ['100000000', '6', '3', 'simple', 'out-net', '1,269,000'], ['100000000', '24', '3', 'simple', 'out-net', '5,076,000'],
      ['100000000', '12', '3', 'compound', 'out-interest', '3,041,595'], ['50000000', '12', '3', 'simple', 'out-net', '1,269,000'], ['300000000', '12', '3', 'simple', 'out-net', '7,614,000'],
      ['667000000', '12', '3', 'simple', 'out-interest', '20,010,000']]) {
    await radio('kind', 'deposit'); await radio('method', method); await type('months', m); await type('rate', r); await type('amount', amt); expect(`예금 글 ${amt} ${m}개월 ${r}% ${method}`, await get(id), want);
  }
  // ------------------------------------------------------------ 땅값·아파트값 글 4편 (2026-11) 본문 숫자
  const pick = async (r, y, z) => { await page.selectOption('#region', r); await page.selectOption('#yearThen', String(y)); await page.selectOption('#yearNow', String(z)); };
  // guide-seoul-apartment-gu.html — 구별 2006·2012·2020·2021년부터 배수와 평균가(자동으로 넣는 값)
  await fresh('apartment-multiple.html');
  for (const [r, a06, a12, a20, a21, avg] of [['서울 전체', '1.7', '1.59', '1.21', '1.12', '1,364,000,000'], ['서울 종로구', '1.68', '1.39', '1.14', '1.09', '1,152,000,000'], ['서울 중구', '1.53', '1.46', '1.16', '1.1', '1,259,000,000'], ['서울 용산구', '1.61', '1.51', '1.29', '1.2', '2,172,000,000'], ['서울 성동구', '1.93', '1.9', '1.42', '1.36', '1,881,000,000'], ['서울 광진구', '1.55', '1.57', '1.25', '1.2', '1,508,000,000'], ['서울 동대문구', '1.86', '1.48', '1.16', '1.1', '1,014,000,000'], ['서울 중랑구', '1.74', '1.29', '1.11', '1.05', '710,000,000'], ['서울 성북구', '1.77', '1.45', '1.18', '1.1', '974,000,000'], ['서울 강북구', '1.85', '1.3', '1.04', '0.99', '690,000,000'], ['서울 도봉구', '1.56', '1.22', '1.01', '0.93', '646,000,000'], ['서울 노원구', '1.91', '1.42', '1.11', '0.99', '724,000,000'], ['서울 은평구', '1.48', '1.34', '1.09', '1.02', '853,000,000'], ['서울 서대문구', '1.79', '1.46', '1.16', '1.1', '1,065,000,000'], ['서울 마포구', '1.9', '1.77', '1.33', '1.22', '1,498,000,000'], ['서울 양천구', '1.5', '1.68', '1.26', '1.19', '1,519,000,000'], ['서울 강서구', '1.59', '1.57', '1.16', '1.08', '980,000,000'], ['서울 구로구', '1.73', '1.5', '1.15', '1.08', '770,000,000'], ['서울 금천구', '1.6', '1.3', '1.04', '0.99', '666,000,000'], ['서울 영등포구', '1.78', '1.68', '1.27', '1.19', '1,432,000,000'], ['서울 동작구', '1.68', '1.72', '1.25', '1.15', '1,324,000,000'], ['서울 관악구', '1.61', '1.49', '1.15', '1.07', '839,000,000'], ['서울 서초구', '1.64', '1.73', '1.35', '1.22', '2,686,000,000'], ['서울 강남구', '1.55', '1.8', '1.27', '1.15', '2,664,000,000'], ['서울 송파구', '1.69', '2.01', '1.43', '1.29', '2,267,000,000'], ['서울 강동구', '1.59', '1.78', '1.26', '1.17', '1,238,000,000']]) {
    for (const [y, want] of [[2006, a06], [2012, a12], [2020, a20], [2021, a21]]) { await pick(r, y, 2026); expect(`서울 구 글 ${r} ${y}→2026`, await get('out-big'), want); }
    expect(`서울 구 글 ${r} 평균가`, await page.inputValue('#regionPrice'), avg);
  }
  await pick('서울 전체', 2006, 2026); expect('서울 구 글 서울 연평균', await get('out-cagr'), '2.69');
  await pick('서울 노원구', 2006, 2012); expect('서울 구 글 노원 2006→2012', await get('out-big'), '1.34'); await pick('서울 강남구', 2006, 2012); expect('서울 구 글 강남 2006→2012', await get('out-big'), '0.86');
  await page.selectOption('#yearNow', '2026'); expect('서울 구 글 강남 평당', await get('out-avg-py'), '9,330만원 (2026년 11월)'); await page.selectOption('#region', '서울 도봉구'); expect('서울 구 글 도봉 평당', await get('out-avg-py'), '2,990만원 (2026년 11월)');
  // guide-apartment-vs-land.html (아파트 쪽) — 구·시 2006년부터, 2012년부터 뒤집히는 곳
  for (const [r, want] of [['서울 강남구', '1.55'], ['서울 서초구', '1.64'], ['서울 송파구', '1.69'], ['서울 용산구', '1.61'], ['서울 마포구', '1.9'], ['서울 성동구', '1.93'], ['서울 노원구', '1.91'], ['서울 강서구', '1.59'], ['부산 해운대구', '2.07'], ['대구 수성구', '1.57'], ['경기 성남시 분당구', '1.63'], ['경기 과천시', '1.39'], ['경기 화성시', '1.47'], ['경기 김포시', '1.03'], ['인천 연수구', '1.64'], ['대전 유성구', '1.54']]) {
    await pick(r, 2006, 2026); expect(`아파트vs땅 글 아파트 ${r}`, await get('out-big'), want);
  }
  for (const [r, want] of [['경기 성남시 분당구', '2.1'], ['서울 송파구', '2.01'], ['경기 과천시', '1.88'], ['부산 전체', '1.07']]) { await pick(r, 2012, 2026); expect(`아파트vs땅 글 아파트 ${r} 2012`, await get('out-big'), want); }
  // guide-real-price-multiple.html (아파트 쪽) — 2006→2025 배수와 물가 뺀 배수, 2012→2025
  for (const [r, m, real] of [['전국', '1.43', '0.93'], ['서울 전체', '1.56', '1.01'], ['부산 전체', '1.65', '1.08'], ['대구 전체', '1.29', '0.84'], ['인천 전체', '1.57', '1.02'], ['광주 전체', '1.53', '1배'],
      ['대전 전체', '1.64', '1.07'], ['울산 전체', '1.42', '0.93'], ['경기 전체', '1.36', '0.89'], ['강원 전체', '1.34', '0.87'], ['충북 전체', '1.41', '0.92'], ['충남 전체', '1.29', '0.84'],
      ['전북 전체', '1.53', '1배'], ['전남 전체', '1.48', '0.97'], ['경북 전체', '1.21', '0.79'], ['경남 전체', '1.34', '0.87'], ['제주 전체', '1.82', '1.19']]) {
    await pick(r, 2006, 2025); expect(`물가 글 아파트 ${r} 배수`, await get('out-big'), m); expect(`물가 글 아파트 ${r} 물가 뺀`, await get('out-real'), real.endsWith('배') ? real : real + '배');
  }
  expect('물가 글 2006→2025 물가', await get('out-cpi'), '1.53배');
  await pick('서울 전체', 2012, 2025); expect('물가 글 서울 아파트 2012', await get('out-big'), '1.45'); expect('물가 글 서울 아파트 2012 물가 뺀', await get('out-real'), '1.14배'); expect('물가 글 2012→2025 물가', await get('out-cpi'), '1.27배');
  await pick('경남 전체', 2012, 2025); expect('물가 글 경남 아파트 2012', await get('out-big'), '0.88'); expect('물가 글 경남 아파트 2012 물가 뺀', await get('out-real'), '0.69배');
  await fresh('apartment-multiple.html'); await page.click('.chip[data-preset="ex"]'); await page.selectOption('#yearNow', '2025'); expect('물가 글 3억→9억 2006→2025 물가 뺀', await get('out-real'), '1.96배');
  // guide-land-index-sido.html — 시·도 1987·1990·2006·2012·2020년부터(자료 없는 해는 건너뜀)
  await fresh('land-multiple.html');
  for (const [r, l87, l90, l06, l12, l20] of [['전국', '3.93', '1.94', '1.58', '1.46', '1.15'], ['서울 전체', '5.1', '2.27', '1.78', '1.64', '1.22'], ['부산 전체', '', '', '1.61', '1.5', '1.11'], ['대구 전체', '', '', '1.59', '1.48', '1.1'], ['인천 전체', '', '', '1.52', '1.37', '1.12'], ['광주 전체', '', '', '1.45', '1.41', '1.09'], ['대전 전체', '', '', '1.51', '1.44', '1.12'], ['울산 전체', '', '', '1.34', '1.26', '1.07'], ['세종 전체', '', '', '', '1.89', '1.17'], ['경기 전체', '4.98', '2.26', '1.58', '1.45', '1.16'], ['강원 전체', '2.81', '1.65', '1.43', '1.34', '1.09'], ['충북 전체', '2.6', '1.77', '1.35', '1.31', '1.1'], ['충남 전체', '3.08', '1.86', '1.32', '1.26', '1.09'], ['전북 전체', '2.7', '1.47', '1.35', '1.27', '1.06'], ['전남 전체', '3.07', '1.53', '1.44', '1.36', '1.08'], ['경북 전체', '2.43', '1.46', '1.37', '1.3', '1.07'], ['경남 전체', '2.44', '1.43', '1.31', '1.22', '1.05'], ['제주 전체', '', '', '1.39', '1.32', '1.01']]) {
    for (const [y, want] of [[1987, l87], [1990, l90], [2006, l06], [2012, l12], [2020, l20]]) { if (!want) continue; await pick(r, y, 2026); expect(`땅값 시·도 글 ${r} ${y}→2026`, await get('out-big'), want); }
  }
  // 같은 글의 연평균 상승률 표(2026-11, 서치콘솔 색인 개선 때 추가)
  for (const [r, c06, c12, c20] of [['전국', '2.32', '2.77', '2.43'], ['서울 전체', '2.95', '3.66', '3.54'], ['부산 전체', '2.42', '3', '1.84'], ['대구 전체', '2.37', '2.89', '1.67'], ['인천 전체', '2.13', '2.28', '1.93'], ['광주 전체', '1.88', '2.49', '1.5'], ['대전 전체', '2.1', '2.65', '2.01'], ['울산 전체', '1.5', '1.68', '1.21'], ['세종 전체', '', '4.7', '2.73'], ['경기 전체', '2.34', '2.71', '2.61'], ['강원 전체', '1.83', '2.16', '1.55'], ['충북 전체', '1.54', '1.96', '1.7'], ['충남 전체', '1.43', '1.69', '1.51'], ['전북 전체', '1.54', '1.76', '1.08'], ['전남 전체', '1.85', '2.27', '1.4'], ['경북 전체', '1.61', '1.9', '1.2'], ['경남 전체', '1.37', '1.44', '0.91'], ['제주 전체', '1.68', '2.04', '0.19']]) {
    for (const [y, want] of [[2006, c06], [2012, c12], [2020, c20]]) { if (!want) continue; await pick(r, y, 2026); expect(`땅값 시·도 글 ${r} ${y}→2026 연평균`, await get('out-cagr'), want); }
  }
  await pick('전국', 2006, 2026); expect('땅값 시·도 글 2006→2026 기간', await get('out-years'), '19년 10개월');
  await pick('전국', 1987, 2026); expect('땅값 시·도 글 전국 1987 연평균', await get('out-cagr'), '3.59');
  await pick('전국', 1990, 2026); expect('땅값 시·도 글 전국 1990 연평균', await get('out-cagr'), '1.86');
  await pick('전국', 1987, 1990); expect('땅값 시·도 글 전국 1987→1990', await get('out-big'), '2.03'); expect('땅값 시·도 글 1987→1990 연평균', await get('out-cagr'), '26.58');
  await pick('서울 전체', 1987, 1990); expect('땅값 시·도 글 서울 1987→1990', await get('out-big'), '2.24');
  // guide-apartment-vs-land.html·guide-land-index-sido.html (땅값 쪽) — 구·시 2006년부터, 2012년부터
  for (const [r, want] of [['서울 강남구', '2.04'], ['서울 서초구', '1.89'], ['서울 송파구', '1.83'], ['서울 용산구', '2'], ['서울 마포구', '1.87'], ['서울 성동구', '2.02'], ['서울 노원구', '1.55'], ['서울 강서구', '1.72'], ['부산 해운대구', '1.86'], ['대구 수성구', '1.77'], ['경기 성남시 분당구', '1.57'], ['경기 과천시', '1.68'], ['경기 화성시', '1.71'], ['경기 김포시', '1.52'], ['인천 연수구', '1.55'], ['대전 유성구', '1.66']]) {
    await pick(r, 2006, 2026); expect(`아파트vs땅 글 땅값 ${r}`, await get('out-big'), want);
  }
  for (const [r, want] of [['경기 성남시 분당구', '1.49'], ['서울 송파구', '1.7'], ['경기 과천시', '1.62'], ['부산 전체', '1.5']]) { await pick(r, 2012, 2026); expect(`아파트vs땅 글 땅값 ${r} 2012`, await get('out-big'), want); }
  // guide-real-price-multiple.html (땅값 쪽) — 2006→2025, 2012→2025 세종, 1990→2025
  for (const [r, real] of [['전국', '1.01'], ['서울 전체', '1.12'], ['부산 전체', '1.04'], ['대구 전체', '1.03'], ['인천 전체', '0.98'], ['광주 전체', '0.94'], ['대전 전체', '0.97'], ['울산 전체', '0.87'],
      ['경기 전체', '1.01'], ['강원 전체', '0.93'], ['충북 전체', '0.87'], ['충남 전체', '0.86'], ['전북 전체', '0.88'], ['전남 전체', '0.94'], ['경북 전체', '0.89'], ['경남 전체', '0.85'], ['제주 전체', '0.92']]) {
    await pick(r, 2006, 2025); expect(`물가 글 땅값 ${r} 물가 뺀`, await get('out-real'), real + '배');
  }
  await pick('전국', 2006, 2025); expect('물가 글 땅값 전국 2006→2025', await get('out-big'), '1.54');
  await pick('세종 전체', 2012, 2025); expect('물가 글 세종 땅값 2012', await get('out-big'), '1.86'); expect('물가 글 세종 땅값 2012 물가 뺀', await get('out-real'), '1.46배');
  for (const [r, real] of [['서울 전체', '0.72'], ['경기 전체', '0.73'], ['경남 전체', '0.47']]) { await pick(r, 1990, 2025); expect(`물가 글 땅값 ${r} 1990 물가 뺀`, await get('out-real'), real + '배'); }
  await fresh('land-multiple.html'); await radio('mode', 'direct'); await type('priceThen', '1000000'); await type('priceNow', '3000000'); await page.selectOption('#yearThen', '1990'); await page.selectOption('#yearNow', '2025');
  expect('물가 글 공시지가 100만→300만 1990→2025 물가 뺀', await get('out-real'), '0.99배');
  // guide-year-end-dependents.html — 기납부 비움, 공제 없음. 결정세액
  for (const [sal, fam, want] of [['30000000', '1', '482,125'], ['30000000', '2', '371,188'], ['40000000', '1', '1,560,480'], ['40000000', '2', '1,335,480'], ['50000000', '1', '2,788,716'], ['50000000', '2', '2,563,716'],
                                  ['60000000', '1', '4,067,952'], ['60000000', '2', '3,842,952'], ['80000000', '1', '7,424,790'], ['80000000', '2', '7,064,790']]) {
    await fresh('year-end-tax.html'); await type('family', fam); await type('salary', sal); expect(`부양가족 글 ${sal} ${fam}명`, await get('out-tax'), want);
  }
  for (const [fam, k, want] of [['3', '1', '3,367,952'], ['4', '2', '2,842,952']]) {
    await fresh('year-end-tax.html'); await type('family', fam); await type('kids', k); await type('kids8', k); await type('salary', '60000000'); expect(`부양가족 글 6천 자녀 ${k}명`, await get('out-tax'), want);
  }
  // guide-year-end-result.html — 총급여 5천, 신용 1,500만·체크 500만, 기납부세액만 바꿈
  for (const [w, want, add] of [['3000000', '541,780', false], ['2600000', '101,780', false], ['2000000', '558,200', true]]) {
    await fresh('year-end-tax.html'); await openGroups(); await type('credit', '15000000'); await type('debit', '5000000'); await type('withheld', w); await type('salary', '50000000');
    expect(`결과 글 기납부 ${w}`, await get('out-total'), want); expect(`결과 글 기납부 ${w} 결정세액`, await get('out-tax'), '2,507,466'); expect(`결과 글 기납부 ${w} 추가 납부 여부`, (await get('out-kicker')).includes('더 내는'), add);
  }
  await fresh('year-end-tax.html'); await type('withheld', '2000000'); await type('salary', '50000000'); expect('결과 글 카드 없이 추가 납부', await get('out-total'), '867,580');
  {   // 검색 설명의 금액도 본문과 같은지(본문만 다시 뽑고 설명에 옛 금액이 남아 있었음, 2026-12)
    const h = fs.readFileSync(path.join(ROOT, 'guide-year-end-result.html'), 'utf8'), d = h.match(/name="description" content="([^"]*)"/)[1], m = h.match(/<main[\s\S]*?<\/main>/)[0];
    expect('결과 글 검색 설명의 금액이 본문에 있는지', (d.match(/\d+만 [\d,]+원/g) || ['금액 없음']).filter(x => !m.includes(x)).join(','), '');
  }
  // guide-year-end-medical.html — 1인, 기납부 비움. 총급여 3천은 의료비가 작으면 표준세액공제 쪽이라 결정세액 그대로
  const ye = async (sal, fields) => { await fresh('year-end-tax.html'); await openGroups(); for (const [k, v] of fields) await type(k, v); await type('salary', sal); };
  for (const [label, sal, fields, tax, total] of [
    ['본인 200만', '50000000', [['medSelf', '2000000']], '2,713,716', '82,500'], ['본인 200만+보험 100만', '50000000', [['medSelf', '2000000'], ['insurance', '1000000']], '2,593,716', '214,500'],
    ['부모 500만', '50000000', [['medOther', '5000000']], '2,263,716', '577,500'], ['부모 1,000만', '50000000', [['medOther', '10000000']], '1,738,716', '1,155,000'],
    ['본인 1,000만', '50000000', [['medSelf', '10000000']], '1,513,716', '1,402,500'],
    ['3천 부양 100만', '30000000', [['medOther', '1000000']], '482,125', '0'], ['3천 부양 150만', '30000000', [['medOther', '1500000']], '411,860', '77,280'],
    ['3천 부양 300만', '30000000', [['medOther', '3000000']], '186,860', '324,780'], ['4천 부양 300만', '40000000', [['medOther', '3000000']], '1,290,480', '297,000'],
    ['6천 부양 300만', '60000000', [['medOther', '3000000']], '3,887,952', '198,000']]) {
    await ye(sal, fields); expect(`의료비 글 ${label} 결정세액`, await get('out-tax'), tax); expect(`의료비 글 ${label} 환급`, await get('out-total'), total);
  }
  // guide-year-end-job-change.html — 6월 퇴사 총급여 2,500만원(회사 정산 = 기납부 비움), 이직 두 곳 합산 5,000만원
  for (const [label, sal, fields, tax, total] of [
    ['퇴사 2,500만', '25000000', [], '229,441', '0'], ['퇴사 신용 1,000만', '25000000', [['credit', '10000000']], '214,253', '16,690'],
    ['퇴사 체크 1,000만', '25000000', [['debit', '10000000']], '199,066', '33,400'], ['퇴사 신용+연금저축', '25000000', [['credit', '10000000'], ['saving', '3000000']], '0', '252,380'],
    ['이직 합산 5,000만', '50000000', [], '2,788,716', '0']]) {
    await ye(sal, fields); expect(`퇴사 글 ${label} 결정세액`, await get('out-tax'), tax); expect(`퇴사 글 ${label} 환급`, await get('out-total'), total);
  }
  // guide-parental-leave-pay.html
  await fresh('parental-leave.html');
  for (const [w, m, six, want] of [['800000', '12', false, '9,000,000'], ['1500000', '12', false, '16,200,000'], ['2000000', '12', false, '21,600,000'], ['2500000', '12', false, '23,100,000'], ['5000000', '12', false, '23,100,000'],
                                   ['3000000', '6', false, '13,500,000'], ['3000000', '6', true, '17,000,000'], ['2000000', '6', true, '12,000,000'], ['3000000', '18', false, '32,700,000'], ['3000000', '12', true, '26,600,000'], ['3000000', '18', true, '36,200,000'], ['2500000', '6', false, '13,500,000'], ['2500000', '6', true, '15,000,000']]) {
    await setChk('sixsix', six); await type('months', m); await type('wage', w); expect(`육아휴직 글 ${w} ${m}개월${six ? ' 6+6' : ''}`, await get('out-total'), want);
  }
  // guide-unemployment-floor.html — 91일(퇴직일 비움은 2027년, 2026-06-30은 2026년), 8시간
  await fresh('unemployment-benefit.html');
  for (const [leave, w, age, yrs, hours, want] of [['2026-06-30', '2000000', 'under50', '1', '8', '9,907,200'], ['2026-06-30', '3400000', 'under50', '2', '8', '12,105,360'], ['2026-06-30', '3500000', 'under50', '2', '8', '12,258,000'],
                                            ['2026-06-30', '3000000', 'under50', '4', '8', '15,851,520'], ['2026-06-30', '3000000', 'over50', '4', '8', '17,832,960'], ['2026-06-30', '1500000', 'under50', '0', '4', '3,962,880'],
                                            ['', '2000000', 'under50', '1', '8', '10,272,000'], ['', '3500000', 'under50', '2', '8', '12,461,400'], ['', '5000000', 'over50', '4', '8', '19,053,360'], ['', '1500000', 'under50', '0', '4', '4,108,800']]) {
    await page.fill('#leave', leave); await radio('age', age); await page.selectOption('#years', yrs); await type('hours', hours); await type('wage', w); expect(`실업급여 글 ${leave || '퇴직일 비움'} ${w} ${age} ${yrs} ${hours}h`, await get('out-total'), want);
  }

  // ------------------------------------------------------------ guide-year-end-dual-income.html (2026-12) — 두 사람을 따로 넣고 결정세액·지방소득세 확인
  for (const [label, f, tax, local] of [
      ['A 8천 기본', { salary: '80000000' }, '7,424,790', '742,470'], ['B 4천 기본', { salary: '40000000' }, '1,560,480', '156,040'],
      ['A 자녀2', { salary: '80000000', family: '3', kids: '2', kids8: '2' }, '6,154,790', '615,470'], ['B 자녀2', { salary: '40000000', family: '3', kids: '2', kids8: '2' }, '560,480', '56,040'],
      ['A 자녀1', { salary: '80000000', family: '2', kids: '1', kids8: '1' }, '6,814,790', '681,470'], ['B 자녀1', { salary: '40000000', family: '2', kids: '1', kids8: '1' }, '1,085,480', '108,540'],
      ['A 부모1', { salary: '80000000', family: '2' }, '7,064,790', '706,470'], ['B 부모1', { salary: '40000000', family: '2' }, '1,335,480', '133,540'],
      ['B 의료비 본인 500', { salary: '40000000', medSelf: '5000000' }, '990,480', '99,040'], ['A 의료비 배우자 500', { salary: '80000000', medOther: '5000000' }, '7,034,790', '703,470'],
      ['A 카드 2,400', { salary: '80000000', credit: '24000000' }, '7,280,790', '728,070'], ['B 카드 2,400', { salary: '40000000', credit: '24000000' }, '1,245,480', '124,540'],
      ['A 카드 1,200', { salary: '80000000', credit: '12000000' }, '7,424,790', '742,470'], ['B 카드 1,200', { salary: '40000000', credit: '12000000' }, '1,515,480', '151,540'],
      ['B 카드+의료비', { salary: '40000000', credit: '24000000', medSelf: '5000000' }, '675,480', '67,540'],
      ['B 전부', { salary: '40000000', family: '3', kids: '2', kids8: '2', credit: '24000000', medSelf: '5000000' }, '0', '0'],
      ['A 전부', { salary: '80000000', family: '3', kids: '2', kids8: '2', credit: '24000000', medOther: '5000000' }, '5,620,790', '562,070'],
      ['A 7천 기본', { salary: '70000000' }, '5,347,206', '534,720'], ['A 7천 자녀2', { salary: '70000000', family: '3', kids: '2', kids8: '2' }, '4,347,206', '434,720']]) {
    await fresh('year-end-tax.html'); await openGroups();
    for (const [k, v] of Object.entries(f)) if (k !== 'salary') await type(k, v);
    await type('salary', f.salary);
    expect(`맞벌이 글 ${label} 결정세액`, await get('out-tax'), tax); expect(`맞벌이 글 ${label} 지방소득세`, await get('out-local'), local);
  }

  // ------------------------------------------------------------ guide-year-end-2026-changes.html (2026-12) — 2026년 귀속 자녀세액공제 9세 이상·카드 자녀 한도
  // kids8 = 자녀세액공제 대상(2006~2016년생) 수. 카드 예시는 자녀세액공제 대상 0명으로 카드 한도만 비교
  for (const [label, f, tax, local, id, want] of [
      ['자녀 2명 대상', { salary: '50000000', family: '4', kids: '2', kids8: '2' }, '1,563,716', '156,370'],
      ['자녀 1명 대상', { salary: '50000000', family: '4', kids: '2', kids8: '1' }, '1,863,716', '186,370'],
      ['자녀 0명 대상', { salary: '50000000', family: '4', kids: '2', kids8: '0' }, '2,113,716', '211,370'],
      ['자녀 1명뿐, 대상', { salary: '50000000', family: '2', kids: '1', kids8: '1' }, '2,313,716', '231,370'],
      ['자녀 1명뿐, 2017년생', { salary: '50000000', family: '2', kids: '1', kids8: '0' }, '2,563,716', '256,370'],
      ['카드 자녀 없음', { salary: '50000000', family: '4', kids: '0', credit: '25000000', debit: '15000000' }, '1,663,716', '166,370', 'out-card', '3,000,000'],
      ['카드 자녀 1명', { salary: '50000000', family: '4', kids: '1', credit: '25000000', debit: '15000000' }, '1,588,716', '158,870', 'out-card', '3,500,000'],
      ['카드 자녀 2명', { salary: '50000000', family: '4', kids: '2', credit: '25000000', debit: '15000000' }, '1,513,716', '151,370', 'out-card', '4,000,000'],
      ['교육비 300만', { salary: '50000000', edu: '3000000' }, '2,338,716', '233,870', 'out-c-edu', '450,000']]) {
    await fresh('year-end-tax.html'); await openGroups();
    for (const [k, v] of Object.entries(f)) if (k !== 'salary') await type(k, v);
    await type('salary', f.salary);
    expect(`2026 연말정산 글 ${label} 결정세액`, await get('out-tax'), tax); expect(`2026 연말정산 글 ${label} 지방소득세`, await get('out-local'), local);
    if (id) expect(`2026 연말정산 글 ${label} ${id}`, await get(id), want);
  }
  await fresh('year-end-tax.html');
  expect('연말정산 계산기 자녀세액공제 칸 = 2006~2016년생', (await page.textContent('label[for="kids8"]')).includes('2006~2016년생'), true);
  // 자녀 출생연도 칸(2026-12): 출생연도로 자녀 수·자녀세액공제 대상·기본공제 인원을 채운다(2026년 귀속: 20세 이하, 9세 이상, 2017년생 제외)
  {
    const kidState = async () => page.evaluate(() => ['family', 'kids', 'kids8'].map(id => document.getElementById(id).value).join('/'));
    await type('salary', '50000000'); await type('kidYears', '2014, 2017, 2020');
    expect('출생연도 2014·2017·2020 → 인원/자녀/대상', await kidState(), '4/3/1'); expect('출생연도 2014·2017·2020 결정세액', await get('out-tax'), '1,863,716');
    expect('출생연도 설명에 2017년생 제외', (await page.textContent('#kid-years-out')).includes('2017년생 기본공제만'), true);
    await type('kidYears', '2004, 2016'); expect('출생연도 2004·2016 → 인원/자녀/대상 (20세 초과 빠짐)', await kidState(), '2/1/1');
    await page.fill('#kidYears', ''); await page.dispatchEvent('#kidYears', 'input'); expect('출생연도를 지우면 원래대로', await kidState(), '1/0/0');
    await page.fill('#family', '4'); await page.dispatchEvent('#family', 'input'); await type('kidYears', '2012');
    expect('기본공제 인원이 넉넉하면 그대로', await kidState(), '4/1/1');
    // 출생연도로 인원을 올린 뒤 4인 가족 예시를 누르면 4명 그대로여야 한다(PR #101 Codex 리뷰: 자동 인원 기록이 남아 3명으로 줄던 버그)
    await page.fill('#family', '1'); await page.dispatchEvent('#family', 'input'); await page.fill('#kidYears', ''); await page.dispatchEvent('#kidYears', 'input');
    await type('kidYears', '2014, 2017, 2020'); expect('예시 전 자동 인원', await kidState(), '4/3/1');
    await page.click('.chip[data-preset="family"]'); expect('그 뒤 4인 가족 예시 → 인원/자녀/대상', await kidState(), '4/2/2');
    await page.goto('about:blank'); await page.goto(BASE + 'year-end-tax.html#v=salary=50000000&family=4&kids=2&kids8=1&kidYears=2015,2017');
    expect('공유 링크의 출생연도는 칸 값을 덮지 않음', await kidState(), '4/2/1');
  }

  // ------------------------------------------------------------ guide-year-end-missing-items.html (2026-12) — 간소화에 없는 월세·안경·교복·학원비
  {
    const fam = { salary: '60000000', family: '4', kidYears: '2012, 2018', insurance: '1000000', medOther: '2000000', edu: '1000000', credit: '20000000', debit: '5000000' };
    for (const [label, f, tax, total, id, want] of [
        ['4천 월세 60만', { salary: '40000000', rent: '7200000' }, '336,480', '1,346,400', 'out-c-rent', '1,224,000'],
        ['4천 월세 없음', { salary: '40000000' }, '1,560,480', '0', 'out-c-standard', '0'],
        ['4천 월세 60만 표준세액공제', { salary: '40000000', rent: '7200000' }, '336,480', '1,346,400', 'out-c-standard', '0'],
        ['3천 월세 50만', { salary: '30000000', rent: '6000000' }, '0', '530,330', 'out-c-rent', '1,020,000'],
        ['4인 간소화만', fam, '2,505,452', '701,250', 'out-c-medical', '30,000'],
        ['4인 안경만', Object.assign({}, fam, { medSelf: '250000', medOther: '2250000' }), '2,430,452', '783,750', 'out-c-medical', '105,000'],
        ['4인 교복·학원비만', Object.assign({}, fam, { edu: '2700000' }), '2,250,452', '981,750', 'out-c-edu', '405,000'],
        ['4인 셋 다', Object.assign({}, fam, { medSelf: '250000', medOther: '2250000', edu: '2700000' }), '2,175,452', '1,064,250']]) {
      await fresh('year-end-tax.html'); await openGroups();
      for (const [k, v] of Object.entries(f)) if (k !== 'salary') await type(k, v);
      await type('salary', f.salary);
      expect(`간소화 글 ${label} 결정세액`, await get('out-tax'), tax); expect(`간소화 글 ${label} 환급액`, await get('out-total'), total);
      if (id) expect(`간소화 글 ${label} ${id}`, await get(id), want);
    }
  }

  // ------------------------------------------------------------ guide-year-end-schedule.html · guide-year-end-correction.html (2026-12)
  // 총급여 5,000만원 1인 기준. 일정 글: 기납부세액별 정산 결과. 경정청구 글: 빠뜨린 부모 기본공제·의료비·기부금
  {   // 2027년 연말정산 날짜는 이 글과 다른 글·계산기가 같은 말을 한다
    const day = '1월 15일'; for (const g of ['guide-year-end-schedule.html', 'guide-year-end-december.html', 'guide-year-end-medical.html', 'guide-year-end-missing-items.html', 'guide-year-end-2026-changes.html', 'year-end-tax.html']) {
      await page.goto(BASE + g); const t = await page.textContent('main'); expect(`간소화 여는 날 ${g}`, t.includes(day) && !/1월 15일 ?(쯤|전후)|1월 중순/.test(t), true); }
  }
  for (const [label, f, tax, local, total] of [
      ['일정 글 뗀 세금 300만', { salary: '50000000', withheld: '3000000' }, '2,788,716', '278,870', '232,400'],
      ['결과 글 뗀 세금 200만(공제 없음)', { salary: '50000000', withheld: '2000000' }, '2,788,716', '278,870', '867,580'],
      ['결과 글 뗀 세금 150만(공제 없음)', { salary: '50000000', withheld: '1500000' }, '2,788,716', '278,870', '1,417,580'],
      ['경정청구 글 5천 공제 없음', { salary: '50000000' }, '2,788,716', '278,870', null],
      ['경정청구 글 5천 부모 1명', { salary: '50000000', family: '2' }, '2,563,716', '256,370', null],
      ['경정청구 글 5천 부모 의료비 300만', { salary: '50000000', medSelf: '3000000' }, '2,563,716', '256,370', null],
      ['경정청구 글 5천 부모+의료비', { salary: '50000000', family: '2', medSelf: '3000000' }, '2,338,716', '233,870', null],
      ['경정청구 글 5천 기부금 50만', { salary: '50000000', donation: '500000' }, '2,713,716', '271,370', null],
      ['경정청구 글 4천 공제 없음', { salary: '40000000' }, '1,560,480', null, null], ['경정청구 글 4천 부모 1명', { salary: '40000000', family: '2' }, '1,335,480', null, null],
      ['경정청구 글 7천 공제 없음', { salary: '70000000' }, '5,347,206', null, null], ['경정청구 글 7천 부모 1명', { salary: '70000000', family: '2' }, '5,122,206', null, null]]) {
    await fresh('year-end-tax.html'); await openGroups();
    for (const [k, v] of Object.entries(f)) if (k !== 'salary') await type(k, v);
    await type('salary', f.salary);
    expect(`${label} 결정세액`, await get('out-tax'), tax); if (local) expect(`${label} 지방소득세`, await get('out-local'), local); if (total) expect(`${label} 정산액`, await get('out-total'), total);
  }
  expect('경정청구 글 의료비 넣으면 표준세액공제 0', await (async () => { await fresh('year-end-tax.html'); await openGroups(); await type('medSelf', '3000000'); await type('salary', '50000000'); return get('out-c-standard'); })(), '0');

  // ------------------------------------------------------------ 색인 보강 (2026-12-14): 계산기 → 용어·안내 글 링크
  // 구글 서치콘솔: 검색 대상 용어 19쪽이 「발견됨」에 머물고 안내 글 6편은 구글이 몰랐다. 자주 크롤링되는 계산기에서 바로 잇는다
  {
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const mainOf = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<main[\s\S]*?<\/main>/) || [''])[0];
    const rows = PAGES.map(f => [f, (mainOf(f).match(/<p class="calc-terms">([\s\S]*?)<\/p>/) || [])[1]]).filter(([, r]) => r);
    expect('계산기 용어 줄이 있는 계산기 수(20개 이상)', rows.length >= 20, true);
    const badTerm = rows.flatMap(([f, r]) => [...r.matchAll(/href='(term-[a-z0-9-]+\.html)'/g)].map(m => m[1]).filter(h => !sitemap.includes('/' + h)).map(h => f + '→' + h));
    expect('계산기 용어 줄은 검색 대상 용어만', badTerm.join(',') || '전부', '전부');
    const tools = PAGES.filter(f => mainOf(f).includes('id="calc-form"'));
    for (const g of ['guide-loan-30-vs-40.html', 'guide-family-loan.html', 'guide-renewal-family.html', 'guide-moving-14days.html', 'guide-apartment-vs-land.html', 'guide-real-price-multiple.html', 'guide-gift-tax-free.html']) {
      const n = tools.filter(f => mainOf(f).includes(`href='${g}'`) || mainOf(f).includes(`href="${g}"`)).length;
      expect(`${g}로 가는 계산기 2곳 이상`, n >= 2, true);
    }
  }

  // ------------------------------------------------------------ guide-salary-2027.html (2026-12, 2027-01 고침) — 2026년과 2027년 월급 비교
  // 2027년 값은 연봉 계산기 그대로, 2026년 값은 같은 계산기에 2026년 요율을 끼워 다시 셈한다(계산기의 미리 보기 표는 2027년 1월에 껐음)
  {
    const salaryWith = async (rates, list) => {
      const swap = r => { let s = fs.readFileSync(path.join(ROOT, 'js/salary.js'), 'utf8'); for (const [k, x] of Object.entries(rates)) s = s.replace(new RegExp('(  var ' + k + ' = )[\\d.]+'), '$1' + x); return r.fulfill({ contentType: 'text/javascript', body: s }); };
      await page.route('**/js/salary.js*', swap); await fresh('salary.html'); const o = {};
      for (const s of list) { await type('salary', String(s * 1e4)); o[s] = {}; for (const k of ['pension', 'health', 'ltc', 'employ', 'tax', 'local', 'net']) o[s][k] = Number((await get('out-' + k)).replace(/,/g, '')); }
      await page.unroute('**/js/salary.js*', swap); return o; };
    const krw = n => [Math.floor(n / 1e4) ? Math.floor(n / 1e4).toLocaleString('en-US') + '만' : '', n % 1e4 ? (n % 1e4).toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원';
    const LIST = [2400, 3000, 4000, 5000, 6000, 7000, 8000, 10000, 12000], old = await salaryWith({ PENSION_RATE: 4.75, LTC_RATE: 13.14, EMPLOY_RATE: 0.9 }, LIST), now = await salaryWith({}, [...LIST, 5300]);
    expect('2027 월급 글 2026년 요율 실수령(기록)', LIST.map(s => old[s].net).join(' '), '1813480 2253610 2924343 3565667 4200750 4835853 5415607 6599013 7740850');
    expect('2027 월급 글 2027년 실수령', LIST.map(s => now[s].net).join(' '), '1806890 2245300 2914493 3553157 4185620 4818113 5397647 6579273 7723040');
    await fresh('salary.html'); expect('연봉 계산기 다음 해 미리 보기 표는 꺼 둠', (await page.$('#next-body')) === null, true);
    await page.goto(BASE + 'guide-salary-2027.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' '), has = (l, s) => expect(`2027 월급 글 ${l}`, t.includes(s), true);
    for (const s of LIST) has(`${s}만원 줄`, `${s === 10000 ? '1억' : s === 12000 ? '1억 2천만' : s.toLocaleString('en-US') + '만'}${krw(old[s].net)} → ${krw(now[s].net)}${krw(old[s].net - now[s].net)}`);
    const a = now[5000], o = old[5000], d = k => a[k] - o[k], up = d('pension') + d('ltc') + d('employ');
    for (const [l, k] of [['국민연금', 'pension'], ['건강보험', 'health'], ['장기요양보험', 'ltc'], ['고용보험', 'employ'], ['월 실수령액', 'net']]) has(`5천 ${l}`, l + krw(o[k]) + krw(a[k]));
    has('5천 세금', '소득세·지방소득세' + krw(o.tax + o.local) + krw(a.tax + a.local));
    has('5천 늘어난 보험료와 줄어든 세금', `국민연금 ${krw(d('pension'))}, 장기요양 ${krw(d('ltc'))}, 고용보험 ${krw(d('employ'))}을 합쳐 ${krw(up)}이 늘었지만, 소득세·지방소득세는 ${krw(o.tax + o.local - a.tax - a.local)} 줄었습니다`);
    has('첫 문단', `${krw(o.net)}에서 ${krw(a.net)}으로 ${krw(o.net - a.net)} 줄었고, 1년이면 ${krw((o.net - a.net) * 12)}입니다`);
    has('국민연금 상한', `국민연금 증가분이 월 ${krw(now[12000].pension - old[12000].pension)}에서 멈춥니다. 그래서 연봉 1억원은 월 ${krw(old[10000].net - now[10000].net)}이 줄었고, 1억 2,000만원은 소득세가 더 많이 줄어 ${krw(old[12000].net - now[12000].net)}으로`);
    // 2026년 값과 견준 문장이 있는 다른 두 글
    await page.goto(BASE + 'guide-salary-net.html'); expect('연봉 net 글 2026년 실수령', (await page.textContent('main')).includes(`월 실수령액이 ${krw(o.net)}이었습니다`), true);
    // 연봉 계산기(2027년 요율)와 연말정산 계산기(2026년 귀속)의 결정세액 차이. 연말정산 계산기를 2027년 귀속으로 바꾸면 이 문장과 salary.html FAQ를 함께 고칠 것
    { const num = s => parseInt(s.replace(/\D/g, ''), 10); await fresh('salary.html'); await type('salary', '50000000'); const sal = num(await get('out-income-tax'));
      await fresh('year-end-tax.html'); await openGroups(); await type('salary', '47600000'); const yet = num(await get('out-tax'));
      await page.goto(BASE + 'guide-salary-net.html'); expect('연봉 net 글 연말정산 계산기와 차이', (await page.textContent('main')).includes(`결정세액이 ${krw(yet - sal)} 많은 ${krw(yet)}으로`), true); }
    await page.goto(BASE + 'guide-salary-raise.html'); expect('연봉 raise 글 12월 월급과 견주기', (await page.textContent('main')).includes(`12월보다 월 ${krw(now[5300].net - o.net)} 많습니다`), true);
  }

  // ------------------------------------------------------------ 네이버 애널리틱스 분석 반영 (2026-12-07): 다음 계산·값 채운 링크·제철 묶음·제목
  {
    // 계산기마다 결과 아래 「다음 계산」 3개(site_core.TOOL_FLOW). 자기 자신이나 없는 쪽을 가리키면 안 된다
    const badNext = TOOL_PAGES.filter(f => { const m = fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<nav class="next-calcs"[\s\S]*?<\/nav>/);
      const hrefs = m ? [...m[0].matchAll(/href="([^"]+)"/g)].map(x => x[1]) : []; return hrefs.length !== 3 || hrefs.includes(f) || hrefs.some(h => !TOOL_PAGES.includes(h)); });
    expect('「다음 계산」 3개가 없는 계산기', badNext.join(',') || '없음', '없음');
    // 안내 글의 「이 조건 그대로 계산기에서 열기」(#v=…): 링크를 그대로 열었을 때 계산기 결과가 글의 숫자와 같아야 한다
    const tryLinks = {};
    for (const f of PAGES.filter(f => f.startsWith('guide-'))) for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<p class="try"><a href='([^']+)'/g)) (tryLinks[f] = tryLinks[f] || []).push(m[1].replace(/&amp;/g, '&'));
    const TRY = [['guide-car-tax-prepay.html', 0, 'out-pre', '371,780'], ['guide-jongbuse-threshold.html', 0, 'out-total', '691,200'], ['guide-officetel.html', 0, 'out-total', '67,200,000'], ['guide-renewal-rent-increase.html', 0, 'out-dep-cap', '315,000,000'],
                 ['guide-renewal-rent-increase.html', 1, 'out-equiv-cap', Math.round((2e8 + 5e5 * 1200 / Math.min(10, Number(/BASE_RATE_DEFAULT = ([\d.]+)/.exec(fs.readFileSync(path.join(ROOT, 'js/conversion.js'), 'utf8'))[1]) + 2)) * 1.05).toLocaleString('en-US')], ['guide-mortgage-limit.html', 0, 'out-dsr', '238,362,712'], ['guide-cgt-high-price.html', 0, 'out-total', '4,801,500'],
                 ['guide-year-end-2026-changes.html', 0, 'out-tax', '1,863,716'], ['guide-year-end-missing-items.html', 0, 'out-total', '1,346,400'],
                 ['guide-year-end-schedule.html', 0, 'out-total', '232,400'], ['guide-year-end-correction.html', 0, 'out-tax', '2,563,716'],
                 ['guide-officetel-acquisition.html', 0, 'out-total', '13,800,000'], ['guide-conversion-table.html', 0, 'out-market', '1,000,000원 / 월'], ['guide-implied-renewal.html', 0, 'out-fee', '600,000'],
                 ['guide-mortgage-interest-deduction.html', 0, 'out-total', '825,000'], ['guide-subscription-unranked.html', 0, 'out-first', '1,621,393'], ['guide-commercial-rent.html', 0, 'out-rent-cap', '3,150,000'],
                 ['guide-relocation-cgt.html', 0, 'out-total', '29,893,500'], ['guide-dependent-income-limit.html', 0, 'out-total', '247,500'], ['guide-rent-tax-credit-2027.html', 0, 'out-credit', '2,040,000'],
                 ['guide-redevelopment-right-cgt.html', 0, 'out-total', '47,579,400'], ['guide-cash-to-buy-home.html', 0, 'out-total', '642,319,000'],
                 ['guide-divorce-home-tax.html', 0, 'out-total', '111,166,000'], ['guide-sme-tax-reduction.html', 0, 'out-tax', '169,976'],
                 ['guide-lh-land-store.html', 0, 'out-total', '23,000,000'], ['guide-jeonse-real-price.html', 0, 'out-ratio', '71.43'],
                 ['guide-apt-price-lookup.html', 0, 'out-max', '216,000,000'], ['guide-apt-price-lookup.html', 1, 'out-limit', '360,000,000'], ['guide-apt-price-lookup.html', 2, 'out-total', '578,103,600'],
                 ['guide-jeonse-ratio-region.html', 0, 'out-max', '144,000,000'],
                 ['guide-variable-rate-reset.html', 0, 'out-first', '1,590,245'], ['guide-mixed-rate-reset.html', 0, 'out-first', '1,550,567'],
                 ['guide-youth-future-savings.html', 0, 'out-maturity', '19,942,500'], ['guide-health-insurance-dependent.html', 0, 'out-total', '6,160'], ['guide-land-permit-zone.html', 0, 'out-total', '772,169,800']];
    expect('값 채운 계산기 링크 수', Object.values(tryLinks).reduce((n, a) => n + a.length, 0), TRY.length);
    for (const [g, i, id, want] of TRY) {
      const href = (tryLinks[g] || [])[i] || '';
      await page.goto('about:blank'); await page.goto(BASE + href);   // 같은 쪽을 #만 바꿔 열면 다시 읽지 않으므로 빈 쪽을 거친다
      expect(`값 채운 링크 ${g} #${i + 1} (${id})`, href ? await get(id) : '링크 없음', want);
    }
    expect('값 채운 링크로 열면 하단 결과 막대가 뜸', await page.evaluate(() => getComputedStyle(document.getElementById('sticky-summary')).display !== 'none'), true);
    // 홈 제철 묶음: 고정 시계 2026-09-21에는 「재산세 · 9월 납부」 하나만 보이고, 검색 중에는 숨는다
    await page.goto(BASE + 'index.html');
    expect('홈 제철 묶음(9월 21일)', (await page.$$eval('.season-sec:not([hidden]) h2', h => h.map(x => x.textContent))).join('|'), '재산세 · 9월 납부');
    await page.fill('#q', '취득세'); expect('홈 제철 묶음 검색 중 숨김', await page.$$eval('.season-sec:not([hidden])', h => h.length), 0); await page.fill('#q', '');
    expect('홈 제철 묶음 쪽 링크', [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<section class="sec season-sec"[\s\S]*?<\/section>/g)].flatMap(m => [...m[0].matchAll(/href="([^"]+)"/g)].map(x => x[1])).filter(h => !PAGES.includes(h)).join(',') || '없음', '없음');
    // 네이버 검색어에 맞춘 제목(반전세·상가 취득세·1가구 2주택): 다시 빠지지 않게
    const titleOf = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<title>(.*?)<\/title>/) || [])[1] || '';
    const h1Of = f => ((fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '').replace(/<[^>]+>/g, '');
    expect('갱신 5% 글 제목에 반전세', titleOf('guide-renewal-rent-increase.html').includes('반전세') && h1Of('guide-renewal-rent-increase.html').includes('반전세'), true);
    expect('갱신 계산기 제목에 월세', titleOf('renewal.html').includes('월세'), true);
    expect('취득세 계산기 제목에 상가 취득세', titleOf('acquisition-tax.html').includes('상가 취득세'), true);
    expect('오피스텔 글 h1에 1가구 2주택', h1Of('guide-officetel.html').includes('1가구 2주택'), true);
  }

  // ------------------------------------------------------------ 새 안내 글 5편 (2026-12): 전세 사기 신호·공동명의 양도세·집 팔 때 빠지는 돈·육아휴직 vs 월급·2027 부동산 세금
  {
    const won = n => Number(n).toLocaleString('en-US'); const N = s => +String(s).replace(/,/g, '');
    // guide-jeonse-fraud-signs.html — 항목 가중치와 네 집·다가구 점수
    expect('전세 사기 글 가중치', (await (async () => { await fresh('jeonse-fraud-check.html'); return page.$$eval('.risk-item input', a => a.map(x => x.getAttribute('data-weight')).join(',')); })()), '25,20,15,15,15,10,10,10,10,10');
    for (const [label, pr, dep, sen, rs, ratio, score, level] of [
        ['아파트 신호 없음', '400000000', '260000000', '0', [], '65.00', '0', '낮음'], ['아파트 근저당 1.2억', '500000000', '250000000', '120000000', ['r1'], '74.00', '40', '주의'],
        ['같은 아파트 10% 하락', '450000000', '250000000', '120000000', ['r1'], '82.22', '60', '높음'],
        ['신축 빌라 동시진행', '250000000', '230000000', '0', ['r3', 'r4', 'r8'], '92.00', '75', '높음'], ['신탁 오피스텔', '200000000', '160000000', '0', ['r2'], '80.00', '55', '주의'],
        ['신탁 오피스텔 다른 계좌', '200000000', '160000000', '0', ['r2', 'r10'], '80.00', '65', '높음'],
        ['다가구 선순위 미확인', '1200000000', '150000000', '300000000', ['r1', 'r5'], '37.50', '40', '주의'], ['다가구 선순위 6억 확인', '1200000000', '150000000', '900000000', ['r1'], '87.50', '60', '높음']]) {
      await fresh('jeonse-fraud-check.html'); await type('price', pr); await type('deposit', dep); await type('senior', sen); for (const r of rs) await setChk(r, true);
      expect(`전세 사기 글 ${label} 전세가율`, await get('out-ratio'), ratio); expect(`전세 사기 글 ${label} 점수`, await get('out-score'), score); expect(`전세 사기 글 ${label} 등급`, await get('out-big'), level);
    }
    // 양도세 계산기 공통(공동명의·집 팔 때). 공동명의는 금액을 반씩 넣은 한 사람 세금 × 2
    const cgtS = async o => {
      await fresh('capital-gains-tax.html');
      await page.selectOption('#kind', 'house'); await page.selectOption('#dealType', 'sale'); await page.selectOption('#acqCause', 'buy');
      await page.fill('#acqDate', o.acq || '2016-06-01'); await type('acqPrice', String(o.acqPrice)); await page.fill('#saleDate', o.sale || '2026-11-02'); await type('salePrice', String(o.salePrice));
      if (o.saleCost) await type('saleCost', String(o.saleCost));
      await page.selectOption('#homes', o.homes || '2'); await page.fill('#resMonths', o.res || '0'); await setChk('adjArea', !!o.adj);
      return N(await get('out-total'));
    };
    // guide-joint-ownership-cgt.html — 2016-06-01 5억 취득, 2026-11-02 양도
    for (const [g, single, joint, adj] of [[1, 14124000, 9603000, false], [2, 43901000, 28248000, false], [4, 111166000, 87802000, false], [6, 181566000, 154682000, false], [2, 104071000, 84007000, true], [4, 233816000, 208142000, true]]) {
      expect(`공동명의 글 차익 ${g}억${adj ? ' 중과' : ''} 단독`, await cgtS({ acqPrice: 5e8, salePrice: (5 + g) * 1e8, adj }), single);
      expect(`공동명의 글 차익 ${g}억${adj ? ' 중과' : ''} 공동 합계`, 2 * await cgtS({ acqPrice: 2.5e8, salePrice: (5 + g) * 1e8 / 2, adj }), joint);
    }
    expect('공동명의 글 1년 미만 단독', await cgtS({ acq: '2025-12-01', acqPrice: 5e8, salePrice: 6e8 }), 75075000);
    expect('공동명의 글 1년 미만 공동 합계', 2 * await cgtS({ acq: '2025-12-01', acqPrice: 2.5e8, salePrice: 3e8 }), 73150000);
    expect('공동명의 글 1주택 9억 비과세', await cgtS({ acqPrice: 5e8, salePrice: 9e8, homes: '1', res: '24' }), 0);
    // guide-selling-costs.html — 중개보수(부가세 포함)·인지세 반·양도세(집값의 60%에 취득, 중개보수를 양도비로)·합계
    const SELL = { 5: [2200000, 75000, 0, 43165320], 7: [3080000, 75000, 0, 69623048], 9: [4950000, 75000, 0, 95749720], 12: [7920000, 175000, 0, 136538160], 15: [11550000, 175000, 2085270, 177500400] };
    const SUM = { 5: [2275000, 45440320], 7: [3155000, 72778048], 9: [5025000, 100774720], 12: [8095000, 144633160], 15: [13810270, 189225400] };
    for (const [p, [fee, stamp, one, two]] of Object.entries(SELL)) {
      await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', 'sale'); await type('price', String(p * 1e8));
      expect(`집 팔 때 글 ${p}억 중개보수(부가세 포함)`, N(await get('out-fee')) + N(await get('out-vat')), fee);
      await fresh('registration-cost.html'); await type('price', String(p * 1e8)); await type('std', String(p * 0.7e8)); expect(`집 팔 때 글 ${p}억 인지세 반`, await get('out-stamp-mine'), won(stamp));
      expect(`집 팔 때 글 ${p}억 1주택 양도세`, await cgtS({ acqPrice: p * 0.6e8, salePrice: p * 1e8, homes: '1', res: '120', saleCost: fee }), one);
      expect(`집 팔 때 글 ${p}억 2주택 양도세`, await cgtS({ acqPrice: p * 0.6e8, salePrice: p * 1e8, saleCost: fee }), two);
      expect(`집 팔 때 글 ${p}억 합계`, [fee + stamp + one, fee + stamp + two].join('/'), SUM[p].join('/'));
    }
    { const s27 = await cgtS({ acqPrice: 9e8, salePrice: 15e8, homes: '1', res: '120', saleCost: 11550000, sale: '2027-01-04' }); expect('집 팔 때 글 15억 1주택 2027년', s27, 0);   // 기본공제 2,500만원
      expect('집 팔 때 글 2027년 합계', 11550000 + 175000 + s27, 11725000); await page.goto(BASE + 'guide-selling-costs.html'); expect('집 팔 때 글 2027년 문장', (await page.textContent('main')).includes('1,381만 270원에서 1,172만 5,000원으로 줄어듭니다'), true); for (const p of [5, 9]) expect(`집 팔 때 글 ${p}억 2주택 2027년도 같음`, await cgtS({ acqPrice: p * 0.6e8, salePrice: p * 1e8, saleCost: SELL[p][0], sale: '2027-01-04' }), SELL[p][3]); }
    expect('집 팔 때 글 9억 2주택 양도비 없이', await cgtS({ acqPrice: 5.4e8, salePrice: 9e8 }), 97405000);
    await fresh('prepayment.html'); await page.fill('#period', '36'); await page.fill('#start', '2025-03-01'); await page.fill('#pay', '2026-11-02'); await type('amount', '300000000');
    await page.fill('#feeRate', '0.6'); expect('집 팔 때 글 중도상환 0.6%', await get('out-fee'), '796,533'); expect('집 팔 때 글 남은 기간 비율', await get('out-ratio'), '44.25');
    expect('집 팔 때 글 손에 남는 돈', 900000000 - 300000000 - 5025000 - N(await get('out-fee')), 594178467);
    await page.fill('#feeRate', '1.2'); for (const [d, want] of [['2025-03-01', '1,593,066'], ['2024-10-01', '1,094,795'], ['2024-03-01', '391,233'], ['2023-11-01', '0']]) { await page.fill('#start', d); expect(`집 팔 때 글 중도상환 1.2% ${d}`, await get('out-fee'), want); }
    { await page.goto(BASE + 'guide-selling-costs.html'); const st = (await page.textContent('main')).replace(/\s+/g, ' ');
      for (const w of ['5억 9,417만 8,467원', '2025년 3월 1일0.6%79만 6,533원', '2024년 10월 1일1.2%109만 4,795원', '2024년 3월 1일1.2%39만 1,233원', '2023년 11월 1일1.2%0원']) expect(`집 팔 때 글 「${w}」 본문에 있음`, st.includes(w), true); }
    // guide-parental-leave-vs-salary.html — 연봉 실수령(비과세 20만, 1명)과 육아휴직 12개월(통상임금 = 연봉 ÷ 12)
    for (const [sal, net, netY, leave, m1, m4, m7] of [['24000000', '1,806,890', '21,682,680', '21,600,000', '2,000,000원', '2,000,000원', '1,600,000원'], ['30000000', '2,245,300', '26,943,600', '23,100,000'],
        ['36000000', '2,658,920', '31,907,040', '23,100,000'], ['48000000', '3,426,660', '41,119,920', '23,100,000', '2,500,000원', '2,000,000원', '1,600,000원'], ['60000000', '4,185,620', '50,227,440', '23,100,000']]) {
      await fresh('salary.html'); await type('salary', sal); expect(`육아휴직 글 연봉 ${sal} 월 실수령`, await get('out-net'), net); expect(`육아휴직 글 연봉 ${sal} 1년 실수령`, await get('out-net-year'), netY);
      await fresh('parental-leave.html'); await type('months', '12'); await type('wage', String(+sal / 12)); expect(`육아휴직 글 연봉 ${sal} 1년 급여`, await get('out-total'), leave);
      if (m1) { const rows = await page.$$eval('#table-body tr td:last-child', t => t.map(x => x.textContent.trim())); expect(`육아휴직 글 연봉 ${sal} 1·4·7개월째`, [rows[0], rows[3], rows[6]].join('/'), [m1, m4, m7].join('/')); }
    }
    // guide-2027-real-estate-tax.html — 2026년분 종부세(1주택, 공제 없음). 양도세 연도별 숫자는 위 guide-cgt-heavy 검사(cgtY)와 같다
    await fresh('comprehensive-property-tax.html'); await page.selectOption('#kind', 'one'); await page.selectOption('#age', 'a0'); await page.selectOption('#hold', 'h0');
    for (const [pr, want] of [['1300000000', '230,400'], ['1400000000', '460,800']]) { await type('price', pr); expect(`2027 세금 글 종부세 ${pr}`, await get('out-total'), want); }
    expect('2027 세금 글 2주택 차익 4억 2026→2027 차이', 233816000 - await cgtS({ acqPrice: 5e8, salePrice: 9e8, adj: true, sale: '2027-11-02' }), 65587500);
  }

  // ------------------------------------------------------------ guide-mortgage-limit.html 다시 쓴 표 (2026-12, 서치콘솔 「크롤링됨 - 색인 안 됨」 대응)
  // 연봉 열 가지 × 지방(0.75%p)·수도권(3.0%p), 지방 30년 월 상환액, 지방 40년, 자기 돈 3억원으로 살 수 있는 집값(= 3억 + min(DSR 한도, 집값 × LTV))
  {
    await fresh('dsr.html');
    await type('value', '3000000000'); await page.fill('#ltv', '70'); await type('senior', '0'); await type('existing', '0'); await page.fill('#rate', '4.5'); await page.fill('#years', '30'); await page.fill('#dsr', '40');
    for (const [inc, local, metro] of [['30000000', '181,092,592', '143,017,627'], ['70000000', '422,549,382', '333,707,797'], ['90000000', '543,277,777', '429,052,882'],
                                       ['120000000', '724,370,370', '572,070,509'], ['150000000', '905,462,962', '715,088,137']]) {
      await type('income', inc); await page.fill('#stress', '0.75'); expect(`한도 표 글 연봉 ${inc} 지방`, await get('out-dsr'), local);
      await page.fill('#stress', '3'); expect(`한도 표 글 연봉 ${inc} 수도권`, await get('out-dsr'), metro);
    }
    await page.fill('#stress', '0.75');
    for (const [inc, mon, y40] of [['40000000', '1,223,426', '267,270,518'], ['50000000', '1,529,283', '334,088,147'], ['60000000', '1,835,139', '400,905,777'], ['80000000', '2,446,852', '534,541,035'], ['100000000', '3,058,565', '668,176,294']]) {
      await type('income', inc); await page.fill('#years', '30'); expect(`한도 표 글 연봉 ${inc} 지방 월 상환액`, await get('out-monthly'), mon);
      await page.fill('#years', '40'); expect(`한도 표 글 연봉 ${inc} 지방 40년`, await get('out-dsr'), y40);
    }
    await page.fill('#years', '30');
    // 자기 돈 3억원: [연봉, 가산, LTV, 집값, 대출 한도, 한도를 정하는 쪽]
    for (const [inc, st, ltv, price, limit, by] of [
        ['30000000', '3', '40', '443010000', '143,017,627', 'DSR'], ['40000000', '3', '40', '490690000', '190,690,170', 'DSR'], ['50000000', '3', '40', '500000000', '200,000,000', 'LTV'], ['100000000', '3', '40', '500000000', '200,000,000', 'LTV'],
        ['30000000', '0.75', '70', '481090000', '181,092,592', 'DSR'], ['40000000', '0.75', '70', '541450000', '241,456,790', 'DSR'], ['50000000', '0.75', '70', '601820000', '301,820,987', 'DSR'],
        ['70000000', '0.75', '70', '722540000', '422,549,382', 'DSR'], ['100000000', '0.75', '70', '903640000', '603,641,975', 'DSR'], ['120000000', '0.75', '70', '1000000000', '700,000,000', 'LTV']]) {
      await type('income', inc); await page.fill('#stress', st); await page.fill('#ltv', ltv); await type('value', price);
      expect(`한도 표 글 자기 돈 3억 연봉 ${inc} LTV ${ltv}% 대출`, await get('out-limit'), limit); expect(`한도 표 글 자기 돈 3억 연봉 ${inc} LTV ${ltv}% 기준`, (await get('out-binding')).startsWith(by), true);
      const loan = +limit.replace(/,/g, ''); expect(`한도 표 글 자기 돈 3억 연봉 ${inc} LTV ${ltv}% 집값`, 300000000 + Math.floor(loan / 1e4) * 1e4, +price);
    }
  }

  // ------------------------------------------------------------ 새 안내 글 6편 (2026-12): 복비 표·분양권·상속받은 집·증여 이월과세·등기비용 표·계약금
  {
    const man = n => Math.round(n * 1e4).toLocaleString('en-US'); const eok = n => String(Math.round(n * 1e8));
    // guide-brokerage-table.html — 주택, 부가세 별도. 요율·한도액이 바뀌면 글의 표 세 개를 다시 뽑을 것
    await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', 'sale');
    for (const [p, want] of [[1, 50], [1.5, 75], [1.9, 80], [2, 80], [3, 120], [4, 160], [5, 200], [6, 240], [7, 280], [8, 320], [8.9, 356], [9, 450], [10, 500], [11.9, 595], [12, 720], [15, 1050], [20, 1400]]) {
      await type('price', eok(p)); expect(`복비 표 글 매매 ${p}억`, await get('out-fee'), man(want));
    }
    await radio('deal', 'jeonse');
    for (const [p, want] of [[0.5, 20], [0.9, 30], [1, 30], [2, 60], [3, 90], [4, 120], [5, 150], [5.9, 177], [6, 240], [7, 280], [10, 400]]) {
      await type('price', eok(p)); expect(`복비 표 글 전세 ${p}억`, await get('out-fee'), man(want));
    }
    await radio('deal', 'monthly');
    for (const [d, r, base, want] of [[500, 40, 3300, 16.5], [1000, 50, 6000, 24], [1000, 70, 8000, 30], [2000, 80, 10000, 30], [5000, 100, 15000, 45], [10000, 150, 25000, 75], [30000, 100, 40000, 120]]) {
      await type('deposit', String(d * 1e4)); await type('rent', String(r * 1e4));
      expect(`복비 표 글 월세 ${d}/${r} 환산`, await get('out-base'), man(base)); expect(`복비 표 글 월세 ${d}/${r}`, await get('out-fee'), man(want));
    }
    // 양도세 계산기 공통 입력(분양권·상속·증여 글)
    const cgtG = async (label, o, want) => {
      await fresh('capital-gains-tax.html');
      await page.selectOption('#kind', o.kind || 'house'); await page.selectOption('#dealType', 'sale'); await page.selectOption('#acqCause', o.cause || 'buy');
      await page.fill('#acqDate', o.acq); await type('acqPrice', eok(o.acqPrice)); await page.fill('#saleDate', o.sale); await type('salePrice', eok(o.salePrice));
      if (o.decedent) await page.fill('#decedentDate', o.decedent);
      if (o.same) await setChk('sameHousehold', true);
      if (o.cause === 'gift') { await page.selectOption('#donorRel', o.donorRel || 'spouse_lineal'); await page.fill('#donorDate', o.donorDate); await type('donorPrice', eok(o.donorPrice)); if (o.giftTax) await type('giftTax', o.giftTax); }
      if (!['right_sale', 'land'].includes(o.kind)) { await page.selectOption('#homes', o.homes || '2'); await page.fill('#resMonths', '0'); }
      expect(label, await get('out-total'), want);
    };
    // guide-presale-right-cgt.html — 분양권 취득 2025-03-02 5억원. 1년 미만(2026-01-05 양도) 70%, 1년 이상(2026-11-02 양도) 60%
    for (const [g, short, long] of [[0.3, '21,175,000', '18,150,000'], [0.5, '36,575,000', '31,350,000'], [1, '75,075,000', '64,350,000'], [2, '152,075,000', '130,350,000'], [3, '229,075,000', '196,350,000']]) {
      await cgtG(`분양권 글 차익 ${g}억 1년 미만`, { kind: 'right_sale', acq: '2025-03-02', acqPrice: 5, sale: '2026-01-05', salePrice: 5 + g }, short);
      await cgtG(`분양권 글 차익 ${g}억 1년 이상`, { kind: 'right_sale', acq: '2025-03-02', acqPrice: 5, sale: '2026-11-02', salePrice: 5 + g }, long);
    }
    await cgtG('분양권 글 3년 5개월 보유도 60%', { kind: 'right_sale', acq: '2023-06-01', acqPrice: 5, sale: '2026-11-02', salePrice: 6 }, '64,350,000');
    for (const [l, sale, want] of [['9개월', '2025-03-03', '75,075,000'], ['1년 8개월', '2026-02-02', '64,350,000'], ['2년 5개월', '2026-11-02', '20,553,500']])
      await cgtG(`분양권 글 준공 뒤 주택 ${l}`, { acq: '2024-06-03', acqPrice: 5, sale, salePrice: 6 }, want);
    // guide-inherited-home-cgt.html — 취득 원인 상속, 피상속인 취득 2010-03-02
    const INH = { cause: 'inherit', decedent: '2010-03-02' };
    await cgtG('상속 글 평가액 6억 → 8억 (2주택)', { ...INH, acq: '2023-05-02', acqPrice: 6, sale: '2026-11-02', salePrice: 8 }, '55,605,000');
    await cgtG('상속 글 평가액 4억 → 8억 (2주택)', { ...INH, acq: '2023-05-02', acqPrice: 4, sale: '2026-11-02', salePrice: 8 }, '135,806,000');
    await cgtG('상속 글 6개월 안 같은 값', { ...INH, acq: '2026-05-04', acqPrice: 6, sale: '2026-10-05', salePrice: 6 }, '0');
    await cgtG('상속 글 1년 1개월, 피상속인 취득일 있음', { ...INH, acq: '2025-10-01', acqPrice: 6, sale: '2026-11-02', salePrice: 7 }, '20,553,500');
    await cgtG('상속 글 1년 1개월, 피상속인 취득일 비움', { cause: 'inherit', acq: '2025-10-01', acqPrice: 6, sale: '2026-11-02', salePrice: 7 }, '64,350,000');
    await cgtG('상속 글 1주택 별도세대 3년 6개월', { ...INH, acq: '2023-05-02', acqPrice: 6, sale: '2026-11-02', salePrice: 8, homes: '1' }, '0');
    await cgtG('상속 글 1주택 별도세대 1년 1개월', { ...INH, acq: '2025-10-01', acqPrice: 6, sale: '2026-11-02', salePrice: 7, homes: '1' }, '20,553,500');
    await cgtG('상속 글 1주택 동일세대 1년 1개월', { ...INH, acq: '2025-10-01', acqPrice: 6, sale: '2026-11-02', salePrice: 7, homes: '1', same: true }, '0');
    // guide-gifted-home-cgt.html — 부모 취득 2015-03-02 3억원, 증여 2023-06-01 시가 7억원(증여세 1억 3,095만원), 양도 9억원
    await fresh('gift-tax.html'); await page.selectOption('#rel', 'adult'); await type('amount', eok(7)); expect('증여 이월과세 글 7억 증여세', await get('out-tax'), '130,950,000'); expect('증여 이월과세 글 7억 산출세액', await get('out-computed'), '135,000,000');
    const GIFT = { cause: 'gift', acq: '2023-06-01', acqPrice: 7, donorDate: '2015-03-02', donorPrice: 3, giftTax: '135000000', sale: '2026-11-02', salePrice: 9 };
    await cgtG('증여 이월과세 글 3년 5개월 뒤 양도', GIFT, '129,954,000');
    await cgtG('증여 이월과세 글 증여세 칸 비움', { ...GIFT, giftTax: '' }, '176,286,000');
    await cgtG('증여 이월과세 글 이월과세 없다면', { ...GIFT, donorRel: 'other' }, '55,605,000');
    await cgtG('증여 이월과세 글 10년 지난 뒤', { ...GIFT, sale: '2033-07-01' }, '43,901,000');
    await cgtG('증여 이월과세 글 2021-12 증여 5년 안', { ...GIFT, acq: '2021-12-01' }, '129,954,000');
    await cgtG('증여 이월과세 글 2021-12 증여 5년 지남', { ...GIFT, acq: '2021-12-01', sale: '2026-12-02' }, '52,261,000');
    await cgtG('증여 이월과세 글 부모가 직접 양도', { acq: '2015-03-02', acqPrice: 3, sale: '2026-11-02', salePrice: 9 }, '176,286,000');
    await cgtG('증여 이월과세 글 배우자 6억 증여', { cause: 'gift', acq: '2024-06-03', acqPrice: 6, donorDate: '2018-06-01', donorPrice: 3, sale: '2026-11-02', salePrice: 9 }, '192,159,000');
    await cgtG('증여 이월과세 글 10년 뒤 공제가 없다면(차익 2억, 보유 2년)', { acq: '2024-06-03', acqPrice: 7, sale: '2026-11-02', salePrice: 9 }, '60,621,000');
    // 증여세 산출세액은 양도차익까지만 필요경비. 부모가 6억 5,000만원에 산 집을 7억원에 팔면 차익 5,000만원이라 산출세액 1억 3,500만원 중 5,000만원만 빠진다
    await cgtG('이월과세 증여세 한도(차익까지만)', { ...GIFT, donorPrice: 6.5, salePrice: 7 }, '0');
    expect('이월과세 증여세 한도 뒤 양도차익', await get('out-gain'), '0'); expect('이월과세 증여세 한도 안내', (await page.textContent('#judge-list')).includes('50,000,000원까지만 뺐습니다'), true);
    // 이월과세를 적용하지 않는 두 경우(소득세법 97조의2 2항)를 계산기가 스스로 가른다
    await cgtG('이월과세 예외: 적용하면 1주택 비과세(증여 1년 5개월)', { ...GIFT, acq: '2025-06-01', homes: '1' }, '130,350,000');
    expect('이월과세 예외 안내(비과세)', (await page.textContent('#judge-list')).includes('이월과세를 적용하지 않았습니다. 적용하면 1세대 1주택 비과세'), true);
    await cgtG('이월과세 예외: 1주택, 증여 뒤 2년 지남', { ...GIFT, homes: '1' }, '0');
    await cgtG('이월과세 예외: 적용한 세금이 더 적음', { ...GIFT, donorPrice: 6 }, '55,605,000');
    expect('이월과세 예외 안내(세금 비교)', (await page.textContent('#judge-list')).includes('이월과세를 적용하지 않았습니다. 적용한 세금이'), true);
    await cgtG('이월과세 예외: 증여 평가액을 비우면 이월과세 그대로', { ...GIFT, acqPrice: 0, homes: '1' }, '0');
    expect('이월과세 예외: 평가액 넣으라는 안내', (await page.textContent('#judge-list')).includes('증여받을 때의 평가액을 「취득가액」 칸에 넣으세요'), true);
    // 2028년 이후 장기보유특별공제 개편 안내, 지방소득세 신고기한(양도세 기한 + 2개월)
    await cgtG('2주택 2028년 양도(지금 공제율)', { acq: '2016-06-01', acqPrice: 5, sale: '2028-11-02', salePrice: 9 }, '104,126,000');
    expect('2028년 양도 안내(1주택이 아닌 집)', (await page.textContent('#judge-list')).includes('2029년부터는 거주 공제만 남습니다'), true);
    // 2년 이상 살지 않은 1주택(표1)과 거주가 보유보다 짧은 1주택(표2)도 「확인 필요」로 알린다. 비사업용 토지는 보유 3년 미만이어도 알린다
    await cgtG('1주택 거주 없음 2029년 양도(지금 공제율 28%)', { acq: '2015-03-02', acqPrice: 5, sale: '2029-08-02', salePrice: 20, homes: '1' }, '160,446,000');
    expect('2029년 양도 안내(살지 않은 1주택)', (await page.textContent('#judge-list')).includes('1주택이라도 2년 이상 살지 않은 집'), true);
    await page.fill('#resMonths', '36'); expect('2029년 양도 안내(거주가 보유보다 짧은 1주택)', /확인 필요\s*2028년 양도분부터 1세대 1주택 장기보유특별공제가 거주기간 중심으로 바뀝니다/.test(await page.textContent('#judge-list')), true);
    await page.fill('#resMonths', '170'); expect('2029년 양도 안내(거주와 보유가 같은 1주택은 참고)', /참고\s*2028년 양도분부터 1세대 1주택 장기보유특별공제를 거주기간 중심으로 바꾸는 개정/.test(await page.textContent('#judge-list')), true);
    await cgtG('비사업용 토지 보유 2년 7개월 2028년 양도', { kind: 'land', acq: '2026-01-02', acqPrice: 3, sale: '2028-08-02', salePrice: 5 }, '60,621,000');
    await setChk('nonbusiness', true); expect('비사업용 토지 가산 10%p(지금 규정)', await get('out-total'), '82,346,000');
    expect('비사업용 토지 2028년 가산 안내', (await page.textContent('#judge-list')).includes('10%p에서 20%p로 오른다고'), true);
    await cgtG('2주택 2027년 양도', { acq: '2016-06-01', acqPrice: 5, sale: '2027-11-02', salePrice: 9 }, '107,646,000');
    { const j = await page.textContent('#judge-list'); expect('2027년 양도에는 개편 안내 없음', j.includes('거주 공제만 남습니다'), false);
      expect('지방소득세 신고기한', j.includes('예정신고 2028-01-31') && j.includes('2028-03-31까지'), true); }
    // guide-registration-cost-table.html·guide-down-payment.html — 공시가격 = 매매가의 70%, 할인율 10%, 전자표준양식, 인지세 반씩. 취득세는 85㎡ 이하 1주택
    const ACQ = { 3: 330, 4: 440, 5: 550, 6: 660, 7: 1285.9, 8: 2050.4, 9: 2970, 10: 3300, 12: 3960 };
    await fresh('acquisition-tax.html'); await page.selectOption('#situation', 'one');
    for (const [p, want] of Object.entries(ACQ)) { await type('price', eok(+p)); expect(`등기비용 표 글 취득세 ${p}억`, await get('out-total'), man(want)); }
    const REG = { metro: { 3: [57.3, 387.3], 4: [81.8, 521.8], 5: [100, 650], 6: [118.2, 778.2], 7: [136.4, 1422.3], 8: [154.6, 2205], 9: [204.3, 3174.3], 10: [226, 3526], 12: [279.4, 4239.4] },
                  other: { 3: [46.8, 376.8], 4: [67.8, 507.8], 5: [82.5, 632.5], 6: [97.2, 757.2], 7: [111.9, 1397.8], 8: [126.6, 2177], 9: [172.8, 3142.8], 10: [191, 3491], 12: [237.4, 4197.4] } };
    for (const region of ['metro', 'other']) for (const [p, [legal, total]] of Object.entries(REG[region])) {
      await fresh('registration-cost.html'); await type('price', eok(+p)); await type('std', eok(+p * 0.7)); await page.selectOption('#region', region); await type('acq', String(Math.round(ACQ[p] * 1e4)));
      expect(`등기비용 표 글 ${region} ${p}억 채권·인지세·수수료`, await get('out-legal'), man(legal)); expect(`등기비용 표 글 ${region} ${p}억 합계`, await get('out-total'), man(total));
    }
    await fresh('registration-cost.html'); await type('price', eok(6)); await type('std', eok(4.2));
    expect('등기비용 표 글 6억 채권 매입액', await get('out-bond'), '10,920,000'); expect('등기비용 표 글 6억 채권 부담 10%', await get('out-bond-cost'), '1,092,000');
    for (const [d, want] of [['8', '873,600'], ['12', '1,310,400']]) { await page.fill('#discount', d); expect(`등기비용 표 글 6억 할인율 ${d}%`, await get('out-bond-cost'), want); }
    // guide-down-payment.html — 잔금 때 따로 드는 돈 = 등기비용 합계(특별시·광역시) + 중개보수 상한 × 1.1
    await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', 'sale');
    for (const [p, fee, sum] of [[3, 120, 519.3], [5, 200, 870], [6, 240, 1042.2], [8, 320, 2557], [10, 500, 4076]]) {
      await type('price', eok(p)); const f = +(await get('out-fee')).replace(/,/g, ''); const v = +(await get('out-vat')).replace(/,/g, '');
      expect(`계약금 글 ${p}억 중개보수`, f, fee * 1e4); expect(`계약금 글 ${p}억 잔금 때 따로 드는 돈`, Math.round(REG.metro[p][1] * 1e4) + f + v, Math.round(sum * 1e4));
    }
  }

  // ------------------------------------------------------------ 짧은 글 5편 보강 (2026-12) 본문 숫자
  // guide-rent-tax-credit-who.html — 연말정산 계산기, 본인 1명, 기납부 비움, 1년 월세만. 공제액 × 1.1, 결정세액이 한도
  for (const [sal, rent, want] of [['30000000', '4800000', '530,330'], ['40000000', '6000000', '1,122,000'], ['50000000', '6000000', '1,122,000'], ['70000000', '8400000', '1,386,000']]) {
    await fresh('year-end-tax.html'); await openGroups(); await type('salary', sal); await type('rent', rent); expect(`월세공제 글 ${sal} 월세 ${rent}`, await get('out-total'), want);
  }
  await fresh('year-end-tax.html'); await type('salary', '30000000'); expect('월세공제 글 3천 월세 없을 때 결정세액', await get('out-tax'), '482,125');
  // guide-fixed-vs-variable.html — 3억 30년 손익분기, 대출이자 3억 30년 4·5·6%
  await fresh('rate-compare.html'); await type('principal', '300000000'); await page.fill('#years', '30'); await page.fill('#fixedRate', '4.5'); await page.fill('#varRate', '4'); await page.fill('#varChange', '0');
  expect('고정변동 글 30년 손익분기', await get('out-be'), '+0.05%p'); expect('고정변동 글 30년 고정 월', await get('out-fixed-pay'), '1,520,056'); expect('고정변동 글 30년 변동 첫 달', await get('out-var-first'), '1,432,246');
  // 고정 4.5%와 변동 4.0·4.8·3.5% — 기간별 손익분기, 10년 총이자(변동폭별)
  for (const [vr, bes] of [['4', { 3: '+0.64%p', 5: '+0.34%p', 10: '+0.16%p', 20: '+0.07%p', 30: '+0.05%p' }], ['4.8', { 3: '-0.38%p', 5: '-0.21%p', 10: '-0.09%p', 20: '-0.04%p', 30: '-0.03%p' }], ['3.5', { 10: '+0.32%p' }]]) {
    await page.fill('#varRate', vr); for (const [y, want] of Object.entries(bes)) { await page.fill('#years', y); expect(`고정변동 글 변동 ${vr}% ${y}년 손익분기`, await get('out-be'), want); } }
  { const fvText = await page.context().newPage(); await fvText.goto(BASE + 'guide-fixed-vs-variable.html'); const t = (await fvText.textContent('main')).replace(/\s+/g, ' '); await fvText.close();
    const man = v => { const m = Math.floor(Number(v.replace(/[^\d]/g, '')) / 10000); return m >= 10000 ? `${Math.floor(m / 10000)}억 ${(m % 10000).toLocaleString('en-US')}만원` : `${m.toLocaleString('en-US')}만원`; };
    await page.fill('#years', '10');
    for (const [vr, ch, label] of [['4', '0', '그대로'], ['4', '0.25', '0.25%p씩 오름'], ['4', '0.5', '0.5%p씩 오름'], ['4', '-0.5', '0.5%p씩 내림'], ['4.8', '0', '그대로'], ['4.8', '0.25', '0.25%p씩 오름'], ['4.8', '-0.1', '0.1%p씩 내림'], ['4.8', '-0.25', '0.25%p씩 내림']]) {
      await page.fill('#varRate', vr); await page.fill('#varChange', ch); const fx = await get('out-fixed-int'), va = await get('out-var-int'); const n = s => Number(s.replace(/,/g, '')); const diff = Math.floor(Math.abs(n(fx) - n(va)) / 10000).toLocaleString('en-US');
      expect(`고정변동 글 표 ${vr}% ${ch}`, t.includes(`${label}${man(va)}${man(fx)}${n(va) < n(fx) ? '변동' : '고정'}, ${diff}만원`), true); }
    await page.fill('#varChange', '0'); expect('고정변동 글 10년 고정 월', await get('out-fixed-pay'), '3,109,152'); expect('고정변동 글 10년 변동 4.8% 첫 달', await get('out-var-first'), '3,152,719');
    await page.fill('#years', '30'); expect('고정변동 글 30년 변동 4.8% 첫 달', await get('out-var-first'), '1,573,996'); }
  await fresh('loan.html');
  for (const [r, want] of [['4', '1,432,246'], ['5', '1,610,465'], ['6', '1,798,652']]) { await type('principal', '300000000'); await page.fill('#rate', r); await page.fill('#months', '360'); expect(`고정변동 글 3억 30년 ${r}%`, await get('out-first'), want); }
  // guide-prepayment.html — 1억, 실행 1년 뒤 상환, 요율·부과 기간별
  await fresh('prepayment.html');
  for (const [rate, per, fee, ratio] of [['1.2', '24', '600,000', '50.00'], ['0.6', '36', '400,182', '66.70'], ['0.6', '24', '300,000', '50.00'], ['1.2', '12', '0', '0.00']]) {
    await type('amount', '100000000'); await page.fill('#feeRate', rate); await page.fill('#period', per); await page.fill('#start', '2025-09-21'); await page.fill('#pay', '2026-09-21');
    expect(`중도상환 글 ${rate}% ${per}개월 수수료`, await get('out-fee'), fee); expect(`중도상환 글 ${rate}% ${per}개월 비율`, await get('out-ratio'), ratio);
  }
  // 기다릴 때 줄어드는 수수료, 2,000만원만 갚을 때(만기 유지·월 상환액 유지). 글의 문장도 대조
  await type('amount', '20000000'); await page.fill('#feeRate', '1.2'); await page.fill('#period', '36'); expect('중도상환 글 2,000만원 1년 수수료', await get('out-fee'), '160,073');
  await fresh('loan.html');
  for (const [pr, m, first, interest] of [['100000000', '240', '632,649', '51,835,850'], ['80000000', '240', '506,120', '41,468,680'], ['80000000', '172', '631,973', '28,699,283']]) {
    await type('principal', pr); await page.fill('#rate', '4.5'); await page.fill('#months', m); expect(`중도상환 글 ${pr} ${m}개월`, (await get('out-first')) + ' ' + (await get('out-interest')), first + ' ' + interest); }
  { await page.goto(BASE + 'guide-prepayment.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' ');
    for (const x of ['1년째 → 2년째39만 9,635원450만원', '하루1,095원1만 2,329원', '196만 2,000원이 남습니다', '수수료는 16만 73원입니다', '63만 2,649원 → 50만 6,120원1,036만 7,170원', '63만 1,973원, 만기 5년 8개월 단축2,313만 6,567원', '고정금리 0.56%, 변동금리 0.55%', '2026년에는 오른 은행이 많았습니다']) expect(`중도상환 글 「${x}」`, t.includes(x), true);
    expect('중도상환 글 기다리라는 문장 없음', /기다릴수록 유리|몇 달만 기다려도/.test(t), false); }
  // guide-refinance.html — 1년 기다릴 때 더 내는 이자와 줄어드는 수수료(3억, 남은 29년)
  { await fresh('loan.html'); await type('principal', '300000000'); await page.fill('#months', '348'); const y1 = {};
    for (const r of ['4.5', '4.25', '4', '3.5']) { await page.fill('#rate', r); y1[r] = await page.$$eval('#schedule tr', rs => rs.reduce((x, tr) => { const k = parseInt(tr.children[0] && tr.children[0].textContent); return k >= 1 && k <= 12 ? x + Number(tr.children[3].textContent.replace(/,/g, '')) : x; }, 0)); }
    await page.goto(BASE + 'guide-refinance.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' '); const w = n => `${Math.floor(n / 10000)}만 ${(n % 10000).toLocaleString('en-US')}원`;
    for (const [d, r] of [['0.25%p', '4.25'], ['0.5%p', '4'], ['1%p', '3.5']]) { const n = y1['4.5'] - y1[r]; expect(`갈아타기 글 ${d} 1년 이자 차이`, [-1, 0, 1].some(k => t.includes(`${d}${w(n + k)}119만 8,905원`)), true); }
    expect('갈아타기 글 1년 줄어드는 수수료', 2401095 - 1202190, 1198905); expect('갈아타기 글 0.6% 줄어드는 수수료', t.includes('59만 9,452원') && 1200547 - 601095 === 599452, true); }
  // guide-severance.html — 하루 차이, 마지막 3개월 수당, 상여금
  await fresh('severance.html');
  for (const [j, l, m, bonus, want] of [['2025-09-21', '2026-09-21', '3000000', '', '2,934,783'], ['2025-09-21', '2026-09-20', '3000000', '', '0'],
      ['2021-09-21', '2026-09-21', '3500000', '', '17,128,946'], ['2021-09-21', '2026-09-21', '3000000', '', '14,681,954'], ['2021-09-21', '2026-09-21', '3000000', '6000000', '17,128,946']]) {
    await page.fill('#join', j); await page.fill('#leave', l); await type('monthly', m); await page.fill('#bonus', ''); if (bonus) await type('bonus', bonus);
    expect(`퇴직금 글 ${j}~${l} 월${Number(m) / 1e4}만 상여${bonus || 0}`, await get('out-sev'), want);
  }
  // guide-acquisition-tax.html — 1주택 집값별 합계(85㎡ 이하·초과)
  await fresh('acquisition-tax.html'); await page.selectOption('#situation', 'one');
  for (const [large, rows] of [[false, [['300000000', '3,300,000'], ['500000000', '5,500,000'], ['600000000', '6,600,000'], ['700000000', '12,859,000'], ['800000000', '20,504,000'], ['900000000', '29,700,000'], ['1000000000', '33,000,000'], ['1200000000', '39,600,000'], ['1500000000', '49,500,000']]],
                               [true, [['300000000', '3,900,000'], ['500000000', '6,500,000'], ['600000000', '7,800,000'], ['700000000', '14,259,000'], ['800000000', '22,104,000'], ['900000000', '31,500,000'], ['1000000000', '35,000,000'], ['1200000000', '42,000,000'], ['1500000000', '52,500,000']]]]) {
    if ((await page.isChecked('#large')) !== large) await toggle('large');
    for (const [pr, want] of rows) { await type('price', pr); expect(`취득세 글 ${pr} ${large ? '85초과' : '85이하'}`, await get('out-total'), want); }
  }
  await type('price', '700000000'); await page.click('#large ~ .knob'); expect('취득세 글 7억 실효세율', await get('out-effective'), '1.84');

  // ------------------------------------------------------------ 안내 글 5편 (2026-11) 본문 숫자
  // guide-salary-table.html — 기본값(비과세 20만, 본인 1명). 요율이 바뀌면 표 전체를 다시 뽑을 것
  await fresh('salary.html');
  for (const [s, net, ded, ratio] of [['24000000', '1,806,890', '193,110', '90.34'], ['28000000', '2,099,173', '234,160', '89.96'], ['30000000', '2,245,300', '254,700', '89.81'], ['32000000', '2,386,167', '280,500', '89.48'],
      ['35000000', '2,594,757', '321,910', '88.96'], ['38000000', '2,786,717', '379,950', '88.00'], ['40000000', '2,914,493', '418,840', '87.43'], ['42000000', '3,042,260', '457,740', '86.92'],
      ['45000000', '3,233,930', '516,070', '86.24'], ['48000000', '3,426,660', '573,340', '85.67'], ['50000000', '3,553,157', '613,510', '85.28'], ['55000000', '3,869,403', '713,930', '84.42'],
      ['60000000', '4,185,620', '814,380', '83.71'], ['65000000', '4,501,877', '914,790', '83.11'], ['70000000', '4,818,113', '1,015,220', '82.60'], ['75000000', '5,116,430', '1,133,570', '81.86'],
      ['80000000', '5,397,647', '1,269,020', '80.96'], ['85000000', '5,689,653', '1,393,680', '80.32'], ['90000000', '5,986,190', '1,513,810', '79.82'], ['95000000', '6,282,737', '1,633,930', '79.36'],
      ['100000000', '6,579,273', '1,754,060', '78.95']]) {
    await type('salary', s); expect(`연봉 표 글 ${s} 실수령`, await get('out-net'), net); expect(`연봉 표 글 ${s} 공제`, await get('out-deduct'), ded); expect(`연봉 표 글 ${s} 비율`, await get('out-ratio'), ratio);
  }
  await type('salary', '40000000');
  for (const [id, want] of [['out-pension', '156,660'], ['out-health', '112,640'], ['out-ltc', '15,650'], ['out-employ', '31,330'], ['out-tax', '93,240'], ['out-local', '9,320']]) expect(`연봉 표 글 4천 ${id}`, await get(id), want);
  await type('salary', '24000000'); expect('연봉 표 글 2,400만 소득세', await get('out-tax'), '10,380');
  await type('salary', '85000000'); expect('연봉 표 글 8,500만 국민연금', await get('out-pension'), '329,500');
  await type('salary', '100000000'); expect('연봉 표 글 1억 국민연금', await get('out-pension'), '329,500'); expect('연봉 표 글 1억 소득세', await get('out-tax'), '918,370');
  for (const [fam, kids, s, want] of [['2', '0', '40000000', '2,935,123'], ['2', '0', '60000000', '4,206,240'], ['4', '2', '40000000', '3,017,053'], ['4', '2', '60000000', '4,297,920'], ['4', '2', '80000000', '5,547,057'], ['4', '2', '100000000', '6,728,683']]) {
    await fresh('salary.html'); await type('family', fam); await type('children', kids); await type('salary', s); expect(`연봉 표 글 ${s} 가족${fam} 자녀${kids}`, await get('out-net'), want);
  }
  await fresh('salary.html'); await type('family', '4'); await type('children', '2'); await type('salary', '40000000'); expect('연봉 표 글 4천 4인 소득세 0', await get('out-tax'), '0');
  { // 연봉 글 세 편의 표를 글에서 읽어 계산기와 대조(2026-12-27): 보험료·세금, 비과세 수당, 퇴직금 포함 제안, 명세서 표, 성과급 포함
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    const num = async id => Number((await get(id)).replace(/[^0-9]/g, '')), text = {};
    for (const g of ['net', 'raise', 'table']) { await page.goto(BASE + `guide-salary-${g}.html`); text[g] = (await page.textContent('main')).replace(/\s+/g, ' '); }
    const has = (g, label, s) => expect(`연봉 ${g} 글 ${label}`, text[g].includes(s), true), sign = d => (d < 0 ? '−' : '+') + krw(Math.abs(d));
    const base = {}; await fresh('salary.html');
    for (const s of [24e6, 30e6, 40e6, 50e6, 60e6, 80e6, 100e6]) {
      await type('salary', String(s)); base[s] = await num('out-net'); if (s === 50e6) continue;
      let ins = 0; for (const id of ['out-pension', 'out-health', 'out-ltc', 'out-employ']) ins += await num(id);
      has('table', `${s / 1e4}만 보험료·세금`, `${(s / 1e8 >= 1 ? '1억원' : (s / 1e4).toLocaleString('en-US') + '만원')}${krw(ins)}${krw(await num('out-tax') + await num('out-local'))}`);
    }
    for (const s of [30e6, 40e6, 50e6, 60e6, 80e6]) {
      const d = []; await type('salary', String(s)); for (const e of ['0', '400000']) { await type('exempt', e); d.push(sign(await num('out-net') - base[s])); }
      has('table', `${s / 1e4}만 비과세 0·40만원`, `${(s / 1e4).toLocaleString('en-US')}만원${d.join('')}`);
    }
    await type('salary', '50000000'); await type('exempt', '0'); expect('연봉 net 글 식대까지 과세할 때 고용보험', await get('out-employ'), '41,660'); has('net', '식대가 없을 때', krw(await num('out-net'))); has('net', '고용보험 줄', '4만 1,660원');
    await fresh('salary.html'); await type('salary', '50000000'); await type('family', '4'); has('net', '4명·자녀 8세 미만', krw(await num('out-net')) + sign(await num('out-net') - base[50e6])); await type('children', '2'); has('net', '4명·자녀 2명', krw(await num('out-net')) + sign(await num('out-net') - base[50e6]));
    await fresh('salary.html'); await toggle('includeSeverance');
    for (const [s, label] of [[50e6, '5,000만원'], [54e6, '5,400만원']]) { await type('salary', String(s)); has('raise', `퇴직금 포함 ${label}`, `${label}, 퇴직금 포함${krw(Math.round(s / 13))}${krw(await num('out-net'))}`); if (s === 50e6) has('net', '퇴직금 포함', krw(await num('out-net')) + sign(await num('out-net') - base[s])); }
    await fresh('salary.html'); await type('salary', '44000000'); has('raise', '성과급 600만원 포함', `${krw(await num('out-net'))}이고, 성과급 없이 5,000만원을 나눠 받는 사람보다 한 달에 ${krw(base[50e6] - await num('out-net'))} 적습니다`);
    await type('salary', '82000000'); const gap = async () => { let ins = 0; for (const id of ['out-pension', 'out-health', 'out-ltc', 'out-employ']) ins += await num(id); return ins > await num('out-tax') + await num('out-local'); };
    expect('연봉 table 글 8,200만원까지는 보험료가 많음', await gap(), true); await type('salary', '83000000'); expect('연봉 table 글 8,300만원부터 세금이 많음', await gap(), false);
  }
  // guide-subscription-deduction.html — 1인, 기납부 비움(청약 없을 때 세금). 줄어드는 세금 = out-total
  for (const [sal, fields, want] of [['30000000', [['subscription', '1200000']], '46,280'], ['30000000', [['subscription', '2400000']], '81,920'], ['30000000', [['subscription', '3000000']], '99,740'],
      ['30000000', [['subscription', '6000000']], '99,740'], ['40000000', [['subscription', '1200000']], '79,200'], ['40000000', [['subscription', '2400000']], '158,400'],
      ['40000000', [['subscription', '3000000']], '198,000'], ['70000000', [['subscription', '3000000']], '198,000'], ['70000000', [['subscription', '6000000']], '198,000'], ['70100000', [['subscription', '3000000']], '0'],
      ['50000000', [['subscription', '3000000']], '198,000'], ['50000000', [['lease', '7000000']], '462,000'], ['50000000', [['subscription', '3000000'], ['lease', '5000000']], '528,000'],
      ['50000000', [['subscription', '3000000'], ['lease', '7000000']], '660,000'], ['50000000', [['lease', '10000000']], '660,000'], ['50000000', [['subscription', '3000000'], ['lease', '10000000']], '660,000']]) {
    await ye(sal, fields); expect(`청약 공제 글 ${sal} ${fields.map(f => f.join(' ')).join(' + ')}`, await get('out-total'), want);
  }
  await ye('30000000', [['subscription', '3000000']]); expect('청약 공제 글 3천 결정세액', await get('out-tax'), '391,438'); expect('청약 공제 글 3천 기납부(청약 없을 때)', await get('out-withheld'), '482,125');
  // guide-first-home-acquisition.html — 1주택, 생애최초 켜고 끔(취득세 + 지방교육세, 85㎡ 초과는 농특세 포함)
  await fresh('acquisition-tax.html');
  for (const [p, before, after] of [['100000000', '1,100,000', '100,000'], ['150000000', '1,650,000', '150,000'], ['200000000', '2,200,000', '200,000'], ['300000000', '3,300,000', '1,300,000'],
      ['400000000', '4,400,000', '2,400,000'], ['500000000', '5,500,000', '3,500,000'], ['600000000', '6,600,000', '4,600,000'], ['700000000', '12,859,000', '10,859,000'],
      ['800000000', '20,504,000', '18,504,000'], ['900000000', '29,700,000', '27,700,000'], ['1000000000', '33,000,000', '31,000,000'], ['1200000000', '39,600,000', '37,600,000'], ['1210000000', '39,930,000', '39,930,000']]) {
    await acq(`생애최초 글 ${p} 감면 전`, p, 'one', false, false, before); await acq(`생애최초 글 ${p} 감면 후`, p, 'one', false, true, after);
  }
  // 한도가 300만원인 집(지방세특례제한법 36조의3 1항 1호). 세 계산기가 같은 금액인지는 아래 「필요한 현금」·「내 집 마련」 묶음에서
  for (const [p, after] of [['100000000', '100,000'], ['200000000', '200,000'], ['300000000', '300,000'], ['400000000', '1,400,000'], ['500000000', '2,500,000'], ['600000000', '3,600,000'], ['700000000', '9,859,000'],
      ['800000000', '17,504,000'], ['900000000', '26,700,000'], ['1000000000', '30,000,000'], ['1200000000', '36,600,000'], ['1210000000', '39,930,000']]) await acq(`생애최초 한도 300만원 ${p}`, p, 'one', false, true, after, true);
  {
    const seen = async () => page.isVisible('#first300-field'), note = async () => page.textContent('#out-note');
    await fresh('acquisition-tax.html'); expect('취득세: 처음에는 300만원 칸이 숨고 꺼져 있음', [await seen(), await page.isChecked('#first300')].join(' '), 'false false');
    await type('price', '300000000'); await toggle('firstHome'); expect('취득세: 생애최초를 켜면 300만원 칸이 보임', await seen(), true); await toggle('first300'); expect('취득세: 300만원 칸을 켜면 감면액', await get('out-reduction'), '3,000,000');
    await toggle('firstHome'); expect('취득세: 생애최초를 끄면 300만원 칸은 숨고 감면도 없음', [await seen(), await page.isChecked('#first300'), await get('out-total')].join(' '), 'false true 3,300,000');
    await toggle('firstHome'); await page.click('.chip[data-preset="house7"]'); expect('취득세: 예시 버튼은 두 칸을 모두 끔', [await page.isChecked('#firstHome'), await page.isChecked('#first300'), await seen(), await get('out-total')].join(' '), 'false false false 12,859,000');
    await toggle('firstHome'); await toggle('first300'); await page.click('.chip[data-preset="clear"]'); expect('취득세: 지우기는 300만원 칸을 끔', await page.isChecked('#first300'), false);
    // 공유 링크로 열어도 켜진 채로
    await type('price', '400000000'); await toggle('first300'); const q = await page.evaluate(() => Site.buildShareUrl(Site.formState(document.getElementById('calc-form')))); await page.goto('about:blank'); await page.goto(q);
    expect('취득세: 공유 링크로 다시 열어도 한도 300만원', [/first300=1/.test(q), await page.isChecked('#first300'), await seen(), await get('out-total')].join(' '), 'true true true 1,400,000');
    await page.goto('about:blank'); await page.goto(BASE + 'acquisition-tax.html#v=price=400000000&firstHome=1'); expect('취득세: 300만원 칸이 없던 예전 링크는 200만원 한도', await get('out-total'), '2,400,000');
    // 전용 85㎡ 초과: 감면액의 20%는 안내만 하고 합계에는 넣지 않는다
    await acq('취득세 5억 85초과 한도 300만원', '500000000', 'one', true, true, '3,500,000', true); expect('취득세: 85㎡ 초과 감면의 농특세 안내(300만원)', /감면받은 취득세의 20%인 60만원이 농어촌특별세로 더 붙을 수 있습니다\. 위 금액에는 넣지 않았으니/.test(await note()), true);
    await acq('취득세 5억 85초과 한도 200만원', '500000000', 'one', true, true, '4,500,000'); expect('취득세: 85㎡ 초과 감면의 농특세 안내(200만원)', /20%인 40만원이/.test(await note()), true);
    await acq('취득세 5억 85이하 한도 200만원', '500000000', 'one', false, true, '3,500,000'); expect('취득세: 85㎡ 이하는 감면의 농특세 안내가 없음', /20%인/.test(await note()), false);
    await acq('취득세 13억 85초과 생애최초', '1300000000', 'one', true, true, '45,500,000'); expect('취득세: 감면이 없으면 농특세 안내도 없음', /20%인/.test(await note()), false);
    const OFFI = /2026년까지 산 오피스텔만 있으면 집을 가진 적이 없는 것으로 보고 중과세율도 쓰지 않습니다/;
    for (const [sit, p, want] of [['adj2', '800000000', true], ['nonadj3', '800000000', true], ['one', '800000000', false], ['corp', '800000000', false], ['adj2', '1300000000', false]]) { await page.selectOption('#situation', sit); await type('price', p); expect(`취득세: 오피스텔만 있을 때의 안내 ${sit} ${p}`, OFFI.test(await note()), want); }
    // 뒤로 가기: 브라우저가 늦게 되살린 스위치대로 다시 셈한다(링크로 연 금액은 남음)
    await page.goto('about:blank'); await page.goto(BASE + 'acquisition-tax.html#v=price=600000000'); await toggle('firstHome'); await page.goto(BASE + 'guide-first-home-acquisition.html'); await page.goBack(); await page.waitForTimeout(150);
    expect('취득세: 뒤로 돌아와도 켜진 생애최초대로 셈함', [await page.isChecked('#firstHome'), await seen(), await get('out-total')].join(' '), 'true true 4,600,000');
    // 300만원 한도는 시작한 때가 셋으로 나뉜다. 나이·미성년 조건은 「취득하는 사람」으로(「사는 집」은 거주하는 집으로도 읽힘)
    const tx = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/<script[\s\S]*?<\/script>|<[^>]+>/g, ''), FG = tx('guide-first-home-acquisition.html');
    for (const x of ['40세 미만과 오피스텔은 2026년 12월 31일 공포된 개정으로 들어가, 2027년 1월 1일 이후에 취득한 것부터 적용합니다', '아파트가 아닌 작은 집은 2025년, 인구감소지역의 집은 2026년에 취득한 것부터', '취득하는 본인이 대한민국 국민이고', '취득하는 사람이 미성년자이면', '다가구주택은 3억원(수도권 6억원) 이하이고']) expect(`생애최초 글 「${x}」`, FG.includes(x), true);
    for (const f of ['acquisition-tax.html', 'home-buying-cash.html', 'my-home.html']) expect(`${f}: 2027년 조건은 40세 미만에만`, tx(f).includes('취득하는 사람이 40세 미만(2027년 1월 1일 이후 취득분), 전용 60㎡ 이하이고'), true);
    for (const f of PAGES) { const m = /(40세 미만(인 사람)?이|미성년자가) 사는/.exec(tx(f)); if (m) expect(`${f}: 나이 조건은 「취득하는」으로`, m[0], ''); }
  }
  await acq('생애최초 글 3억 실효', '300000000', 'one', false, true, '1,300,000'); expect('생애최초 글 3억 실효세율', await get('out-effective'), '0.43');
  await acq('생애최초 글 9억 실효', '900000000', 'one', false, true, '27,700,000'); expect('생애최초 글 9억 실효세율', await get('out-effective'), '3.08');
  await fresh('acquisition-tax.html');
  await acq('생애최초 글 5억 85초과', '500000000', 'one', true, true, '4,500,000'); await acq('생애최초 글 9억 85초과', '900000000', 'one', true, true, '29,500,000');

  // ------------------------------------------------------------ 안내 글 5편 (2026-11, 2차) 본문 숫자
  // guide-pension-tax-credit.html — 근로소득, ISA 없음(마지막 두 줄만 ISA 3,000만원)
  for (const [inc, sav, irp, isa, want] of [['50000000', '1200000', '0', '', '198,000'], ['50000000', '2400000', '0', '', '396,000'], ['50000000', '4800000', '0', '', '792,000'], ['50000000', '6000000', '0', '', '990,000'],
      ['50000000', '6000000', '3000000', '', '1,485,000'], ['50000000', '0', '9000000', '', '1,485,000'], ['50000000', '9000000', '0', '', '990,000'], ['55000000', '6000000', '3000000', '', '1,485,000'],
      ['55100000', '6000000', '3000000', '', '1,188,000'], ['80000000', '1200000', '0', '', '158,400'], ['80000000', '2400000', '0', '', '316,800'], ['80000000', '4800000', '0', '', '633,600'],
      ['80000000', '6000000', '0', '', '792,000'], ['80000000', '6000000', '3000000', '', '1,188,000'], ['50000000', '6000000', '3000000', '30000000', '1,980,000'], ['80000000', '6000000', '3000000', '30000000', '1,584,000']]) {
    await fresh('pension-tax-credit.html'); await page.selectOption('#kind', 'salary'); await type('income', inc); await type('saving', sav); await type('irp', irp); if (isa) await type('isa', isa);
    expect(`연금저축 글 ${inc} 저축${sav} IRP${irp}${isa ? ' ISA' + isa : ''}`, await get('out-total'), want);
  }
  for (const [sal, six, nine] of [['25000000', '252,380', '252,380'], ['30000000', '530,330', '530,330'], ['35000000', '990,000', '1,051,440'], ['40000000', '990,000', '1,485,000'],
      ['50000000', '990,000', '1,485,000'], ['60000000', '792,000', '1,188,000'], ['100000000', '792,000', '1,188,000']]) {
    await ye(sal, [['saving', '6000000']]); expect(`연금저축 글 연말정산 ${sal} 600만`, await get('out-total'), six);
    await ye(sal, [['saving', '6000000'], ['irp', '3000000']]); expect(`연금저축 글 연말정산 ${sal} 900만`, await get('out-total'), nine);
  }
  await ye('40000000', [['saving', '6000000'], ['irp', '3000000']]); expect('연금저축 글 4천 900만 남는 결정세액', await get('out-tax'), '210,480');
  await ye('35000000', [['saving', '6000000']]); expect('연금저축 글 3,500만 600만 남는 결정세액', await get('out-tax'), '55,862');
  // guide-property-tax-table.html — 도시지역, 1세대 1주택 켜고 끔
  await fresh('property-tax.html');
  for (const [pr, one, other] of [['100000000', '86,000', '156,000'], ['200000000', '187,600', '348,000'], ['300000000', '299,400', '576,000'], ['400000000', '452,800', '840,000'], ['500000000', '620,000', '1,104,000'],
      ['600000000', '787,200', '1,476,000'], ['700000000', '1,008,000', '1,848,000'], ['800000000', '1,260,000', '2,220,000'], ['900000000', '1,512,000', '2,592,000'], ['1000000000', '2,034,000', '2,964,000'],
      ['1200000000', '2,592,000', '3,708,000'], ['1500000000', '3,429,000', '4,824,000']]) {
    await setChk('urban', true); await setChk('oneHome', true); await type('price', pr); expect(`재산세 표 글 ${pr} 1주택`, await get('out-total'), one);
    await setChk('oneHome', false); await type('price', pr); expect(`재산세 표 글 ${pr} 그 밖`, await get('out-total'), other);
  }
  await setChk('oneHome', true); await type('price', '600000000');
  for (const [id, want] of [['out-base', '264,000,000'], ['out-tax', '348,000'], ['out-urban', '369,600'], ['out-edu', '69,600']]) expect(`재산세 표 글 6억 ${id}`, await get(id), want);
  await type('price', '400000000'); expect('재산세 표 글 4억 본세', await get('out-tax'), '172,000'); expect('재산세 표 글 4억 7월 한 번', await get('out-sept'), '0');
  await type('price', '500000000'); expect('재산세 표 글 5억 7월', await get('out-july'), '310,000'); expect('재산세 표 글 5억 9월', await get('out-sept'), '310,000');
  await setChk('urban', false); expect('재산세 표 글 5억 도시지역 아님', await get('out-total'), '312,000'); await setChk('urban', true);
  await setChk('oneHome', false); await type('price', '300000000'); expect('재산세 표 글 3억 그 밖 9월', await get('out-sept'), '288,000');
  // guide-loan-30-vs-40.html — 원리금균등·원금균등, DSR(LTV 넉넉, 상한 비움)
  for (const [method, pr, r, m, first, interest] of [['annuity', '300000000', '4', '360', '1,432,246', '215,608,519'], ['annuity', '300000000', '4', '480', '1,253,815', '301,831,396'],
      ['annuity', '500000000', '4', '360', '2,387,076', '359,347,532'], ['annuity', '500000000', '4', '480', '2,089,692', '503,052,327'], ['annuity', '300000000', '3.5', '360', '1,347,134', '184,968,263'],
      ['annuity', '300000000', '3.5', '480', '1,162,173', '257,842,983'], ['annuity', '300000000', '4.5', '360', '1,520,056', '247,220,135'], ['annuity', '300000000', '4.5', '480', '1,348,689', '347,370,486'],
      ['principal', '300000000', '4', '360', '1,833,333', '180,500,000'], ['principal', '300000000', '4', '480', '1,625,000', '240,500,000']]) {
    await fresh('loan.html'); await radio('method', method); await type('rate', r); await type('months', m); await type('principal', pr);
    expect(`30vs40 글 ${method} ${pr} ${r}% ${m}개월 월`, await get('out-first'), first); expect(`30vs40 글 ${method} ${pr} ${r}% ${m}개월 이자`, await get('out-interest'), interest);
  }
  for (const [inc, yrs, stress, want] of [['50000000', '30', '0', '349,102,067'], ['50000000', '40', '0', '398,782,785'], ['50000000', '30', '0.75', '319,500,657'], ['50000000', '40', '0.75', '357,839,733'],
      ['50000000', '30', '1.5', '293,536,272'], ['50000000', '40', '1.5', '323,141,276'], ['50000000', '30', '3', '250,512,613'], ['70000000', '30', '0', '488,742,894'], ['70000000', '40', '0', '558,295,899'], ['70000000', '30', '0.75', '447,300,920'], ['70000000', '40', '0.75', '500,975,627']]) {
    await fresh('dsr.html'); await type('rate', '4'); await type('years', yrs); await type('stress', stress); await type('ltv', '70'); await page.fill('#cap', ''); await type('value', '2000000000'); await type('income', inc);
    expect(`30vs40 글 DSR ${inc} ${yrs}년 가산${stress}`, await get('out-limit'), want);
  }
  // guide-dsr-ltv.html — 규제지역 8억원 집(LTV 40%, 가산 3.0%p)에서 연소득별로 먼저 걸리는 쪽
  for (const [inc, dsr, lim, bind] of [['60000000', '286,035,255', '286,035,255', 'DSR'], ['67000000', '319,406,034', '319,406,034', 'DSR'], ['68000000', '324,173,289', '320,000,000', 'LTV'], ['100000000', '476,725,424', '320,000,000', 'LTV']]) {
    await fresh('dsr.html'); await type('rate', '4.5'); await type('years', '30'); await type('stress', '3'); await type('ltv', '40'); await page.fill('#cap', ''); await type('value', '800000000'); await type('income', inc);
    expect(`DSR 글 8억 연소득 ${inc} DSR`, await get('out-dsr'), dsr); expect(`DSR 글 8억 연소득 ${inc} 한도`, await get('out-limit'), lim); expect(`DSR 글 8억 연소득 ${inc} 걸리는 쪽`, (await get('out-binding')).startsWith(bind), true);
  }
  { const txt = async g => { await page.goto(BASE + g); return (await page.textContent('main')).replace(/\s+/g, ' ') + ' ' + await page.$eval('meta[name="description"]', m => m.content); };
    const has = async (g, yes, no) => { const t = await txt(g); for (const x of yes) expect(`${g} 「${x}」`, t.includes(x), true); for (const x of no) expect(`${g} 「${x}」 없음`, t.includes(x), false); };
    await has('guide-dsr-ltv.html', ['6,700만원3억 1,940만원3억 1,940만원 (DSR)', '6,800만원3억 2,417만원3억 2,000만원 (LTV)', '시행 예정이고, 2026년 12월 현재 확정 전입니다'], ['대부분 DSR', '지방']);
    await has('guide-loan-30-vs-40.html', ['7,000만원 · 0.75%p4억 4,730만원5억 97만원', '한도가 3,833만원, 7,000만원이면 5,367만원'], ['1.5%p', '지방']);
    await has('guide-base-rate-change.html', ['4%에서 2억 1,560만원, 4.25%에서 2억 3,129만원으로 1,568만 6,563원 차이', '약 572만원 감소', '약 595만원 증가', '약 572만원,'], ['700만원대']);
    await has('guide-loan-rate-structure.html', ['5만 2,368원', '약 1,885만원', '약 6,415만원'], ['2,400만원이 넘습니다', '유리합니다']);
    await has('guide-fixed-vs-variable.html', ['고정금리가 더 높게 시작하는 때도 있고, 변동금리가 더 높게 시작하는 때도 있습니다'], ['지금 당장은 변동이']);
    for (const g of ['guide-mortgage-limit.html', 'guide-credit-loan-mortgage-limit.html', 'guide-refinance.html']) { const t = await txt(g); expect(`${g} 「지방」이라고 부르지 않음`, t.includes('지방'), false); }
    await has('guide-repayment.html', ['약 3,510만원 적습니다', '146번째 달'], ['가장 많이 고르는']);
    await has('guide-subscription-first-rank.html', ['1순위 신청이 예비입주자 몫까지 채우면 2순위 접수를 받지 않습니다', '6배에 못 미치면'], []);
    await has('guide-subscription-schedule.html', ['하루에 받기도, 이틀로 나누기도 합니다'], ['하루씩 접수']);
    await has('guide-subscription-points-examples.html', ['지역별 당첨 가점은'], ['이 글에서 다루지 않습니다']); }
  // guide-annual-leave-days.html — 입사일·기준일
  const leave = async (join, base) => { await fresh('annual-leave.html'); await page.fill('#base', base); await page.dispatchEvent('#base', 'input'); await page.fill('#join', join); await page.dispatchEvent('#join', 'input'); };
  for (const [join, base, now, next] of [['2026-03-02', '2026-11-10', '8', '2026-12-02 · 1일'], ['2025-11-10', '2026-11-10', '15', '2027-11-10 · 15일'], ['2025-11-10', '2026-11-09', '11', '2026-11-10 · 15일'],
      ['2024-11-10', '2026-11-10', '15', '2027-11-10 · 16일'], ['2023-11-10', '2026-11-10', '16', null], ['2021-11-10', '2026-11-10', '17', null], ['2016-11-10', '2026-11-10', '19', null], ['2005-11-10', '2026-11-10', '25', null], ['2000-11-10', '2026-11-10', '25', null]]) {
    await leave(join, base); expect(`연차 글 ${join}→${base} 연차`, await get('out-now'), now); if (next) expect(`연차 글 ${join}→${base} 다음`, await get('out-next'), next);
  }
  expect('연차 글 근속 표', await page.$$eval('#table-body tr', r => r.map(x => x.textContent).join('/')), '1~2년15일/3~4년16일/5~6년17일/7~8년18일/9~10년19일/11~12년20일/13~14년21일/15~16년22일/17~18년23일/19~20년24일/21년 이상25일');
  await leave('2016-11-10', '2026-11-10'); await type('wage', '3000000'); await type('unused', '5'); expect('연차 글 1일 통상임금', await get('out-daily'), '114,832'); expect('연차 글 5일 수당', await get('out-pay'), '574,160');
  // guide-weekly-holiday-pay.html — 주휴 포함, 사업소득 2.2% 끔
  const hw = async (w, d, n, big) => { await fresh('hourly-wage.html'); await setChk('holiday', true); await setChk('big', big); await setChk('biz', false); await type('daily', d); await type('days', n); await type('wage', w); };
  for (const [w, d, n, holiday, weekly] of [['10320', '7', '2', '0', '144,480'], ['10320', '3', '5', '30,960', '185,760'], ['10320', '4', '5', '41,280', '247,680'], ['10320', '5', '5', '51,600', null], ['10320', '6', '5', '61,920', null],
      ['10320', '7', '5', '72,240', null], ['10320', '8', '5', '82,560', '495,360'], ['10320', '9', '5', '82,560', '572,760'], ['10700', '7', '2', '0', '149,800'], ['10700', '3', '5', '32,100', '192,600'], ['10700', '4', '5', '42,800', '256,800'], ['10700', '5', '5', '53,500', null],
      ['10700', '6', '5', '64,200', null], ['10700', '7', '5', '74,900', null], ['10700', '8', '5', '85,600', '513,600'], ['10700', '9', '5', '85,600', '593,850'], ['12000', '8', '5', '96,000', null], ['12000', '4', '5', '48,000', null]]) {
    await hw(w, d, n, true); expect(`주휴 글 ${w} ${d}h×${n} 주휴`, await get('out-holiday'), holiday); if (weekly) expect(`주휴 글 ${w} ${d}h×${n} 주급`, await get('out-weekly'), weekly);
  }
  await hw('10700', '9', '5', false); expect('주휴 글 5인 미만 9h×5 주급', await get('out-weekly'), '567,100'); expect('주휴 글 5인 미만 주휴', await get('out-holiday'), '85,600');

  // ------------------------------------------------------------ 안내 글 5편 (2026-11, 3차) 본문 숫자
  // guide-loan-100m-interest.html — 만기일시(이자만)·원리금균등·원금균등
  const loanCase = async (method, pr, r, m) => { await fresh('loan.html'); await radio('method', method); await type('rate', r); await type('months', m); await type('principal', pr); };
  for (const [r, mon] of [['3', '250,000'], ['3.5', '291,667'], ['4', '333,333'], ['4.5', '375,000'], ['5', '416,667'], ['5.5', '458,333'], ['6', '500,000']]) { await loanCase('bullet', '100000000', r, '12'); expect(`1억 이자 글 ${r}% 한 달 이자`, await get('out-first'), mon); }
  for (const [pr, r, m, first, interest] of [['100000000', '3', '240', '554,598', null], ['100000000', '3', '360', '421,604', null], ['100000000', '4', '120', '1,012,451', '21,494,166'], ['100000000', '4', '240', '605,980', '45,435,279'],
      ['100000000', '4', '360', '477,415', '71,869,506'], ['100000000', '5', '240', '659,956', null], ['100000000', '5', '360', '536,822', null], ['100000000', '6', '240', '716,431', null], ['100000000', '6', '360', '599,551', '115,838,189'],
      ['200000000', '4', '360', '954,831', null], ['100000000', '5', '12', '8,560,748', '2,728,978'], ['100000000', '5', '36', '2,997,090', '7,895,230'], ['100000000', '5', '60', '1,887,123', '13,227,402']]) {
    await loanCase('annuity', pr, r, m); expect(`1억 이자 글 원리금 ${pr} ${r}% ${m}개월 월`, await get('out-first'), first); if (interest) expect(`1억 이자 글 원리금 ${pr} ${r}% ${m}개월 이자`, await get('out-interest'), interest);
  }
  // 만기 1~30년, 5·10년 금리별, 거치기간별, 연소득 대비 비율 — 값과 글의 표를 함께 대조
  { const t = await (async () => { await page.goto(BASE + 'guide-loan-100m-interest.html'); return (await page.textContent('main')).replace(/\s+/g, ' '); })();
    const w = s => { const n = Number(String(s).replace(/,/g, '')); const m = Math.floor(n / 10000), r = n % 10000; return (m >= 10000 ? `${Math.floor(m / 10000)}억 ${m % 10000 ? (m % 10000).toLocaleString('en-US') + '만' : ''}` : m.toLocaleString('en-US') + '만') + (r ? ' ' + r.toLocaleString('en-US') : '') + '원'; };
    for (const [y, first, interest] of [[1, '8,514,990', '2,179,885'], [3, '2,952,399', '6,286,346'], [5, '1,841,652', '10,499,132'], [10, '1,012,451', '21,494,166'], [15, '739,688', '33,143,827'], [20, '605,980', '45,435,279'], [30, '477,415', '71,869,506']]) {
      await loanCase('annuity', '100000000', '4', String(y * 12)); expect(`1억 이자 글 ${y}년`, (await get('out-first')) + ' ' + (await get('out-interest')), first + ' ' + interest); expect(`1억 이자 글 표 ${y}년`, t.includes(`${y}년${w(first)}${w(interest)}`), true); }
    for (const [r, five, ten] of [['4', '1,841,652', '1,012,451'], ['5', '1,887,123', '1,060,655'], ['6', '1,933,280', '1,110,205'], ['7', '1,980,120', '1,161,085']]) {
      await loanCase('annuity', '100000000', r, '60'); expect(`1억 이자 글 5년 ${r}%`, await get('out-first'), five); await loanCase('annuity', '100000000', r, '120'); expect(`1억 이자 글 10년 ${r}%`, await get('out-first'), ten); expect(`1억 이자 글 표 ${r}% 5·10년`, t.includes(`${r}%${w(five)}${w(ten)}`), true); }
    for (const [y, last, interest] of [[1, '485,973', '73,118,766'], [3, '505,208', '75,687,452'], [5, '527,837', '78,351,052'], [10, '605,980', '85,435,279']]) {
      await loanCase('annuity', '100000000', '4', '360'); await type('grace', String(y * 12)); expect(`1억 이자 글 거치 ${y}년`, (await get('c-an-last')) + ' ' + (await get('c-an-int')), last + ' ' + interest); expect(`1억 이자 글 표 거치 ${y}년`, t.includes(`${y}년${w(last)}${w(interest)}`), true); }
    const pmt = { a: 477415.295 * 12, b: 1933280.153 * 12 }; for (const [inc, lab] of [[3e7, '3,000만원'], [4e7, '4,000만원'], [5e7, '5,000만원'], [7e7, '7,000만원'], [1e8, '1억원']]) expect(`1억 이자 글 소득 ${lab} 비율`, t.includes(`${lab}${(pmt.a / inc * 100).toFixed(1)}%${(pmt.b / inc * 100).toFixed(1)}%`), true); }
  await loanCase('principal', '100000000', '4', '360'); expect('1억 이자 글 원금균등 첫 달', await get('out-first'), '611,111'); expect('1억 이자 글 원금균등 마지막 달', await get('c-pr-last'), '278,704'); expect('1억 이자 글 원금균등 이자', await get('out-interest'), '60,166,667');
  for (const [pr, want] of [['50000000', '166,667'], ['200000000', '666,667'], ['300000000', '1,000,000']]) { await loanCase('bullet', pr, '4', '12'); expect(`1억 이자 글 ${pr} 4% 한 달 이자`, await get('out-first'), want); }
  // guide-card-deduction.html — 본인 1명, 기납부 비움(카드 없을 때 세금). 환급 = out-total
  for (const [sal, c20, c30] of [['30000000', '149,870', '233,390'], ['40000000', '247,500', '495,000'], ['50000000', '185,620', '433,120'], ['60000000', '123,750', '371,250'], ['70000000', '61,870', '309,370'], ['80000000', '0', '396,000'], ['100000000', '0', '198,000']]) {
    await ye(sal, [['credit', '20000000']]); expect(`카드 글 ${sal} 신용 2,000만`, await get('out-total'), c20); await ye(sal, [['credit', '30000000']]); expect(`카드 글 ${sal} 신용 3,000만`, await get('out-total'), c30);
  }
  for (const [sal, want] of [['40000000', '495,000'], ['50000000', '371,250'], ['60000000', '247,500'], ['70000000', '123,750'], ['80000000', '0']]) { await ye(sal, [['debit', '20000000']]); expect(`카드 글 ${sal} 체크 2,000만`, await get('out-total'), want); }
  for (const [label, sal, fields, card, total] of [['5천 체크 2,250만 한도', '50000000', [['debit', '22500000']], '3,000,000', '495,000'], ['5천 신용 3,250만 한도', '50000000', [['credit', '32500000']], '3,000,000', '495,000'],
      ['5천 신용 3,200만 한도 전', '50000000', [['credit', '32000000']], '2,925,000', '482,620'], ['7천 신용 4,000만 한도', '70000000', [['credit', '40000000']], '3,000,000', '495,000'],
      ['8천 체크 3,000만 한도 250만', '80000000', [['debit', '30000000']], '2,500,000', '660,000'], ['3천 신용 3,000만 한도', '30000000', [['credit', '30000000']], '3,000,000', '233,390'],
      ['5천 신용 2,000만 + 전통시장 300만', '50000000', [['credit', '20000000'], ['market', '3000000']], '2,325,000', '383,620'], ['5천 자녀 2명 체크 4,000만', '50000000', [['family', '4'], ['kids', '2'], ['debit', '40000000']], '4,000,000', '660,000']]) {
    await ye(sal, fields); expect(`카드 글 ${label} 공제`, await get('out-card'), card); expect(`카드 글 ${label} 환급`, await get('out-total'), total);
  }
  // guide-family-loan.html — 증여로 볼 때 세금(성년 자녀), 적정 이자율 4.6% 한 달 이자
  for (const [amt, want] of [['200000000', '19,400,000'], ['300000000', '38,800,000']]) { await fresh('gift-tax.html'); await page.selectOption('#rel', 'adult'); await type('amount', amt); expect(`가족 간 대여 글 증여 ${amt}`, await get('out-tax'), want); }
  await loanCase('bullet', '200000000', '4.6', '12'); expect('가족 간 대여 글 2억 4.6% 한 달 이자', await get('out-first'), '766,667'); expect('가족 간 대여 글 2억 4.6% 1년 이자', await get('out-interest'), '9,200,000');
  await loanCase('bullet', '300000000', '4.6', '12'); expect('가족 간 대여 글 3억 4.6% 1년 이자', await get('out-interest'), '13,800,000');
  // guide-jeonse-deemed-rent.html — 3주택 이상, 월세 없음. 이자율 3.1%가 바뀌면 전부 다시 뽑을 것
  const deemed = async (homes, high, dep, rent, reg, low) => { await fresh('rental-income-tax.html'); await page.selectOption('#homes', homes); await setChk('high', high); await setChk('highBoth', high && homes === '2'); await setChk('reg', reg); await setChk('otherLow', low); await type('rent', rent); await type('deposit', dep); };
  for (const [dep, d, tax, kind] of [['300000000', '0', '0', '비과세'], ['500000000', '3,720,000', '0', '분리과세 선택 가능'], ['515000000', '3,999,000', '0', '분리과세 선택 가능'], ['700000000', '7,440,000', '264,880', '분리과세 선택 가능'],
      ['1000000000', '13,020,000', '694,540', '분리과세 선택 가능'], ['1200000000', '16,740,000', '980,980', '분리과세 선택 가능'], ['1375000000', '19,995,000', '1,231,615', '분리과세 선택 가능'],
      ['1376000000', '20,013,600', '0', '종합과세'], ['1500000000', '22,320,000', '0', '종합과세'], ['2000000000', '31,620,000', '0', '종합과세']]) {
    await deemed('3', false, dep, '0', false, true); expect(`간주임대료 글 ${dep} 간주임대료`, await get('out-deemed'), d); expect(`간주임대료 글 ${dep} 세금`, await get('out-total'), tax); expect(`간주임대료 글 ${dep} 구분`, await get('out-kind'), kind);
  }
  await deemed('3', false, '1000000000', '0', true, true); expect('간주임대료 글 10억 등록', await get('out-total'), '186,032');
  await deemed('3', false, '700000000', '0', true, true); expect('간주임대료 글 7억 등록', await get('out-total'), '0');
  await deemed('3', false, '1000000000', '0', false, false); expect('간주임대료 글 10억 기본공제 없음', await get('out-total'), '1,002,540');
  await deemed('3', false, '1000000000', '500000', false, true); expect('간주임대료 글 10억 + 월세 50만 수입', await get('out-revenue'), '19,020,000'); expect('간주임대료 글 10억 + 월세 50만 세금', await get('out-total'), '1,156,540');
  await deemed('2', false, '1000000000', '0', false, true); expect('간주임대료 글 2주택 일반', await get('out-deemed'), '0');
  await deemed('2', true, '1500000000', '0', false, true); await setChk('highBoth', false); expect('간주임대료 글 한 채만 고가 2주택 15억', await get('out-deemed'), '0');
  await deemed('2', true, '1200000000', '0', false, true); expect('간주임대료 글 고가 2주택 12억', await get('out-deemed'), '0');
  await deemed('2', true, '1500000000', '0', false, true); expect('간주임대료 글 고가 2주택 15억', await get('out-deemed'), '22,320,000'); expect('간주임대료 글 고가 2주택 15억 구분', await get('out-kind'), '종합과세');
  // guide-severance-table.html — 퇴직일 2026-09-17, 입사는 N년 전 같은 날(3개월 92일). 세율이 바뀌면 세후 금액을 다시 뽑을 것
  const sev = async (years, m, bonus) => { await fresh('severance.html'); await page.fill('#join', (2026 - years) + '-09-17'); await page.fill('#leave', '2026-09-17'); if (bonus) await type('bonus', bonus); await type('monthly', m); };
  for (const [y, m, want] of [[1, '3000000', '2,934,783'], [3, '3000000', '8,812,388'], [5, '3000000', '14,681,954'], [10, '3000000', '29,363,907'], [20, '3000000', '58,735,855'],
      [1, '4000000', '3,913,043'], [3, '4000000', '11,749,851'], [5, '4000000', '19,575,938'], [10, '4000000', '39,151,876'], [20, '4000000', '78,314,473']]) { await sev(y, m); expect(`퇴직금 표 글 ${m} ${y}년`, await get('out-sev'), want); }
  for (const [m, s, net] of [['2500000', '24,469,923', '24,395,917'], ['3000000', '29,363,907', '29,160,700'], ['3500000', '34,257,892', '33,925,483'], ['4000000', '39,151,876', '38,690,267'], ['5000000', '48,939,845', '48,219,833'], ['6000000', '58,727,814', '57,436,778']]) {
    await sev(10, m); expect(`퇴직금 표 글 10년 ${m} 퇴직금`, await get('out-sev'), s); expect(`퇴직금 표 글 10년 ${m} 세후`, await get('out-net'), net);
  }
  await sev(10, '3000000'); expect('퇴직금 표 글 300만 10년 소득세', await get('out-tax'), '184,734'); expect('퇴직금 표 글 300만 10년 지방소득세', await get('out-local'), '18,473');
  await sev(1, '3000000'); expect('퇴직금 표 글 1일 평균임금', await get('out-avg'), '97,826');
  await sev(5, '3000000', '6000000'); expect('퇴직금 표 글 상여 600만', await get('out-sev'), '17,128,946');
  await fresh('severance.html'); await page.fill('#join', '2025-09-18'); await page.fill('#leave', '2026-09-17'); await type('monthly', '3000000'); expect('퇴직금 표 글 364일', await get('out-sev'), '0');
  // ------------------------------------------------------------ 안내 글 5편 (2026-11, 4차) 본문 숫자
  // guide-unemployment-days.html — 하루 8시간. 2026년 퇴직(2026-06-30)은 월급 200만원 = 하한 66,048원, 400만원 = 상한 68,100원. 2027년 퇴직(비움)은 68,480원과 70,568원
  for (const [leave, w, age, list] of [['2026-06-30', '2000000', 'under50', ['120:7,925,760', '150:9,907,200', '180:11,888,640', '210:13,870,080', '240:15,851,520']], ['2026-06-30', '2000000', 'over50', ['120:7,925,760', '180:11,888,640', '210:13,870,080', '240:15,851,520', '270:17,832,960']],
      ['2026-06-30', '4000000', 'under50', ['120:8,172,000', '150:10,215,000', '180:12,258,000', '210:14,301,000', '240:16,344,000']], ['2026-06-30', '4000000', 'over50', ['120:8,172,000', '180:12,258,000', '210:14,301,000', '240:16,344,000', '270:18,387,000']],
      ['', '2000000', 'under50', ['120:8,217,600', '150:10,272,000', '180:12,326,400', '210:14,380,800', '240:16,435,200']], ['', '4000000', 'over50', ['120:8,468,160', '180:12,702,240', '210:14,819,280', '240:16,936,320', '270:19,053,360']]]) {
    for (let y = 0; y < 5; y++) { await fresh('unemployment-benefit.html'); await page.fill('#leave', leave); await radio('age', age); await page.selectOption('#years', String(y)); await type('wage', w); expect(`수급 기간 글 ${leave || '퇴직일 비움'} ${w} ${age} ${y}`, (await get('out-days')) + ':' + (await get('out-total')), list[y]); }
  }
  await fresh('unemployment-benefit.html');
  for (const [leave, w, daily, month] of [['2026-06-30', '2000000', '66,048', '1,981,440'], ['2026-06-30', '4000000', '68,100', '2,043,000'], ['', '2000000', '68,480', '2,054,400'], ['', '4000000', '70,568', '2,117,040']]) {
    await page.fill('#leave', leave); await type('wage', w); expect(`수급 기간 글 ${leave || '퇴직일 비움'} ${w} 하루·30일`, `${await get('out-daily')} ${await get('out-month')}`, `${daily} ${month}`); }
  // guide-hourly-wage-table.html — 주휴 포함·5인 이상. 4대보험 뗀 금액은 그 연봉을 salary.html 기본값에 넣은 것
  for (const [w, mon, year, netBiz, h4, h6, salNet] of [['10700', '2,236,300', '26,835,600', '2,187,110', '1,112,800', '1,669,200', '2,014,090'], ['11000', '2,299,000', '27,588,000', null, null, null, null],
      ['12000', '2,508,000', '30,096,000', '2,452,830', '1,248,000', '1,872,000', '2,252,310'], ['13000', '2,717,000', '32,604,000', null, null, null, null], ['14000', '2,926,000', '35,112,000', null, null, null, null],
      ['15000', '3,135,000', '37,620,000', '3,066,030', '1,560,000', '2,340,000', '2,762,430'], ['17000', '3,553,000', '42,636,000', null, null, null, null], ['20000', '4,180,000', '50,160,000', '4,088,040', '2,080,000', '3,120,000', '3,563,280']]) {
    await hw(w, '8', '5', true); expect(`시급 표 글 ${w} 월급`, await get('out-monthly'), mon); expect(`시급 표 글 ${w} 연봉`, await get('out-yearly'), year);
    if (netBiz) { await setChk('biz', true); expect(`시급 표 글 ${w} 2.2% 뗀 금액`, await get('out-net'), netBiz); await hw(w, '4', '5', true); expect(`시급 표 글 ${w} 4h×5`, await get('out-monthly'), h4); await hw(w, '6', '5', true); expect(`시급 표 글 ${w} 6h×5`, await get('out-monthly'), h6);
      await fresh('salary.html'); await type('salary', year.replace(/,/g, '')); expect(`시급 표 글 ${w} 4대보험 뗀 금액`, await get('out-net'), salNet); }
  }
  await hw('12000', '8', '5', true); await setChk('holiday', false); expect('시급 표 글 12,000 주휴 빼면', await get('out-monthly'), '2,088,000');
  await hw('12000', '5', '3', true); expect('시급 표 글 12,000 주 15시간', await get('out-monthly'), '936,000'); await hw('12000', '7', '2', true); expect('시급 표 글 12,000 주 14시간', await get('out-monthly'), '732,000'); expect('시급 표 글 주 14시간 주휴', await get('out-holiday'), '0');
  // guide-year-end-education.html — 본인 1명, 기납부 비움. 줄어드는 세금 = out-total
  for (const [e, c, total] of [['1000000', '150,000', '165,000'], ['3000000', '450,000', '495,000'], ['5000000', '750,000', '825,000'], ['9000000', '1,350,000', '1,485,000'], ['12000000', '1,800,000', '1,980,000']]) {
    await ye('50000000', [['edu', e]]); expect(`교육비 글 5천 ${e} 공제`, await get('out-c-edu'), c); expect(`교육비 글 5천 ${e} 줄어드는 세금`, await get('out-total'), total); expect(`교육비 글 5천 ${e} 표준세액공제`, await get('out-c-standard'), '0');
  }
  await ye('30000000', []); expect('교육비 글 3천 결정세액', await get('out-tax'), '482,125'); expect('교육비 글 3천 표준세액공제', await get('out-c-standard'), '130,000');
  await ye('30000000', [['edu', '1000000']]); expect('교육비 글 3천 100만', await get('out-total'), '143,280');
  for (const e of ['5000000', '12000000']) { await ye('30000000', [['edu', e]]); expect(`교육비 글 3천 ${e}`, await get('out-total'), '530,330'); }
  await ye('40000000', [['edu', '12000000']]); expect('교육비 글 4천 1,200만 결정세액', await get('out-tax'), '0'); expect('교육비 글 4천 1,200만 줄어드는 세금', await get('out-total'), '1,716,520');
  await ye('60000000', [['family', '3']]); expect('교육비 글 6천 3인 결정세액', await get('out-tax'), '3,617,952'); await ye('60000000', [['family', '3'], ['edu', '9000000']]); expect('교육비 글 6천 3인 등록금 900만', await get('out-tax'), '2,267,952');
  // guide-income-tax-brackets.html — 장부·경비 0·본인 1명이라 과세표준 = 수입 − 150만원. 총급여별 과세표준은 연말정산 계산기
  for (const [base, want] of [[10e6, '600,000'], [14e6, '840,000'], [20e6, '1,740,000'], [30e6, '3,240,000'], [50e6, '6,240,000'], [51e6, '6,480,000'], [70e6, '11,040,000'], [88e6, '15,360,000'], [89e6, '15,710,000'], [100e6, '19,560,000'],
      [150e6, '37,060,000'], [151e6, '37,440,000'], [200e6, '56,060,000'], [300e6, '94,060,000'], [500e6, '174,060,000'], [1000e6, '384,060,000']]) {
    await fresh('income-tax.html'); await page.selectOption('#method', 'book'); await type('expense', '0'); await type('revenue', String(base + 1500000));
    expect(`세율 구간 글 과세표준 ${base / 1e4}만`, (await get('out-base')).replace(/,/g, ''), String(base)); expect(`세율 구간 글 ${base / 1e4}만 산출세액`, await get('out-computed'), want);
  }
  for (const [sal, base] of [['40000000', '23,363,200'], ['50000000', '31,391,440'], ['70000000', '48,448,040'], ['80000000', '57,019,960'], ['100000000', '75,026,480'], ['150000000', '121,542,840']]) { await ye(sal, []); expect(`세율 구간 글 총급여 ${sal} 과세표준`, await get('out-base'), base); }
  // guide-loan-interest-by-amount.html
  for (const [pr, r, want] of [['200000000', '4', '666,667'], ['200000000', '5', '833,333'], ['300000000', '3', '750,000'], ['300000000', '4', '1,000,000'], ['300000000', '5', '1,250,000'], ['300000000', '6', '1,500,000'], ['400000000', '4', '1,333,333'], ['400000000', '5', '1,666,667'],
      ['500000000', '4', '1,666,667'], ['500000000', '5', '2,083,333']]) { await loanCase('bullet', pr, r, '12'); expect(`대출 금액별 글 ${pr} ${r}% 한 달 이자`, await get('out-first'), want); }
  for (const [pr, r, m, first, interest] of [['200000000', '3', '360', '843,208', null], ['200000000', '3.5', '360', '898,089', null], ['200000000', '4', '360', '954,831', null], ['200000000', '4.5', '360', '1,013,371', null], ['200000000', '5', '360', '1,073,643', null], ['200000000', '6', '360', '1,199,101', null],
      ['300000000', '3', '360', '1,264,812', null], ['300000000', '3.5', '360', '1,347,134', null], ['300000000', '4', '360', '1,432,246', '215,608,519'], ['300000000', '4.5', '360', '1,520,056', '247,220,135'], ['300000000', '5', '360', '1,610,465', null], ['300000000', '6', '360', '1,798,652', null],
      ['500000000', '3', '360', '2,108,020', '258,887,261'], ['500000000', '4', '360', '2,387,076', '359,347,532'], ['500000000', '4.5', '360', '2,533,427', null], ['500000000', '5', '360', '2,684,108', '466,278,921'], ['500000000', '6', '360', '2,997,753', '579,190,945'],
      ['300000000', '4', '240', '1,817,941', '136,305,837'], ['300000000', '4', '480', '1,253,815', '301,831,396']]) {
    await loanCase('annuity', pr, r, m); expect(`대출 금액별 글 ${pr} ${r}% ${m}개월 월`, await get('out-first'), first); if (interest) expect(`대출 금액별 글 ${pr} ${r}% ${m}개월 이자`, await get('out-interest'), interest);
  }
  // 1억~6억 표, 총이자(만원 버림), 한 달 상환액에서 거꾸로 본 대출금, 5년·10년 뒤 잔액 — 글의 표와 대조
  { await page.goto(BASE + 'guide-loan-interest-by-amount.html'); const t = (await page.textContent('main')).replace(/\s+/g, ' ');
    const num = s => Number(String(s).replace(/,/g, '')); const w = s => { const n = num(s), m = Math.floor(n / 10000), r = n % 10000; return m.toLocaleString('en-US') + '만' + (r ? ' ' + r.toLocaleString('en-US') : '') + '원'; };
    const man = s => { const m = Math.floor(num(s) / 10000); return m >= 10000 ? `${Math.floor(m / 10000)}억 ${(m % 10000).toLocaleString('en-US')}만원` : m.toLocaleString('en-US') + '만원'; };
    for (let k = 1; k <= 6; k++) { const pr = String(k * 1e8); await loanCase('bullet', pr, '4', '12'); const io = await get('out-first'); await loanCase('annuity', pr, '4', '360'); const p4 = await get('out-first'), i4 = await get('out-interest'); await loanCase('annuity', pr, '5', '360'); const i5 = await get('out-interest');
      expect(`대출 금액별 글 표 ${k}억 월`, t.includes(`${k}억원${w(io)}${w(p4)}`), true); expect(`대출 금액별 글 표 ${k}억 총이자`, t.includes(`${k}억원${man(i4)}${man(i5)}`), true); }
    for (const [m, a, b] of [[100, 209460000, 186280000], [150, 314190000, 279420000], [200, 418920000, 372560000], [250, 523650000, 465700000]]) {   // 만원을 버린 대출금은 상환액이 그 아래, 만원을 더하면 넘어야 한다
      for (const [pr, r] of [[a, '4'], [b, '5']]) { await loanCase('annuity', String(pr), r, '360'); expect(`대출 금액별 글 월 ${m}만원 ${r}% 이하`, num(await get('out-first')) <= m * 10000, true); await loanCase('annuity', String(pr + 20000), r, '360'); expect(`대출 금액별 글 월 ${m}만원 ${r}% 넘음`, num(await get('out-first')) > m * 10000, true); }
      expect(`대출 금액별 글 표 월 ${m}만원`, t.includes(`${m}만원${man(a)}${man(b)}`), true); }
    for (const pr of [2, 3, 5]) { await loanCase('annuity', String(pr * 1e8), '4', '360'); const bal = n => page.$$eval('#schedule tr', (rs, n) => { const r = rs.find(r => r.children[0] && r.children[0].textContent.trim() === String(n)); return r.children[4].textContent.trim(); }, n); expect(`대출 금액별 글 표 ${pr}억 잔액`, t.includes(`${pr}억원${man(await bal(60))}${man(await bal(120))}`), true); } }
  await loanCase('principal', '300000000', '4', '360'); expect('대출 금액별 글 원금균등 첫 달', await get('out-first'), '1,833,333'); expect('대출 금액별 글 원금균등 마지막 달', await get('c-pr-last'), '836,111'); expect('대출 금액별 글 원금균등 이자', await get('out-interest'), '180,500,000');
  // ------------------------------------------------------------ 안내 글 6편 (2026-11-24) 본문 숫자
  // guide-savings-monthly-table.html — [종류, 방식, 금액, 개월, 금리, 과세, 세전 이자, 세금, 세후 이자, 만기]
  for (const [kind, method, amt, m, r, tax, gross, taxAmt, net, mat] of [
      ['installment', 'simple', '300000', '12', '3', 'general', null, null, '49,500', '3,649,500'], ['installment', 'simple', '500000', '12', '3', 'general', '97,500', '15,010', '82,490', '6,082,490'],
      ['installment', 'simple', '1000000', '12', '3', 'general', null, null, '164,970', '12,164,970'], ['installment', 'simple', '2000000', '12', '3', 'general', null, null, '329,940', '24,329,940'],
      ['installment', 'simple', '300000', '24', '3', 'general', null, null, null, '7,390,350'], ['installment', 'simple', '300000', '36', '3', 'general', null, null, null, '11,222,580'],
      ['installment', 'simple', '500000', '24', '3', 'general', null, null, '317,250', '12,317,250'], ['installment', 'simple', '500000', '36', '3', 'general', null, null, '704,300', '18,704,300'],
      ['installment', 'simple', '1000000', '24', '3', 'general', null, null, null, '24,634,500'], ['installment', 'simple', '1000000', '36', '3', 'general', null, null, null, '37,408,590'],
      ['installment', 'simple', '2000000', '24', '3', 'general', null, null, null, '49,269,000'], ['installment', 'simple', '2000000', '36', '3', 'general', null, null, null, '74,817,180'],
      ['installment', 'simple', '500000', '12', '2.5', 'general', null, null, '68,750', null], ['installment', 'simple', '500000', '12', '3.5', 'general', null, null, '96,240', null],
      ['installment', 'simple', '500000', '12', '4', 'general', null, null, '109,980', null], ['installment', 'simple', '500000', '12', '5', 'general', null, null, '137,480', null],
      ['installment', 'simple', '1000000', '12', '2.5', 'general', null, null, '137,480', null], ['installment', 'simple', '1000000', '12', '3.5', 'general', null, null, '192,470', null],
      ['installment', 'simple', '1000000', '12', '4', 'general', null, null, '219,960', null], ['installment', 'simple', '1000000', '12', '5', 'general', null, null, '274,950', null],
      ['installment', 'simple', '1000000', '36', '3.5', 'general', '1,942,500', null, '1,643,360', null], ['installment', 'compound', '1000000', '36', '3.5', 'general', '2,010,269', null, '1,700,699', null],
      ['installment', 'simple', '500000', '12', '3', 'none', '97,500', '0', '97,500', '6,097,500'], ['deposit', 'simple', '6000000', '12', '3', 'general', '180,000', null, '152,280', null]]) {
    await fresh('savings.html'); await radio('kind', kind); await radio('method', method); await page.selectOption('#taxKind', tax); await type('months', m); await type('rate', r); await type('amount', amt);
    const lab = `적금 표 글 ${kind} ${method} ${amt} ${m}개월 ${r}% ${tax}`;
    if (gross) expect(lab + ' 세전', await get('out-interest'), gross); if (taxAmt) expect(lab + ' 세금', await get('out-tax'), taxAmt);
    if (net) expect(lab + ' 세후', await get('out-net'), net); if (mat) expect(lab + ' 만기', await get('out-maturity'), mat);
    if (amt === '500000' && m === '12' && r === '3' && tax === 'general') { expect('적금 표 글 원금 대비 세전', await get('out-gross-yield'), '1.63'); expect('적금 표 글 원금 대비 세후', await get('out-yield'), '1.37'); }
  }
  // guide-jeonse-loan-interest.html — [보증금, 비율, 상한, 금리, 대출금, 월 이자, 2년 이자, 1년 이자, 소득공제, 자기자금]
  for (const [dep, ratio, cap, r, loan, mon, tot, yr, ded, own] of [
      ['100000000', '100', '', '3', null, '250,000', null, null, null, null], ['100000000', '100', '', '4', null, '333,333', '8,000,000', '4,000,000', '1,600,000', null], ['100000000', '100', '', '5', null, '416,667', null, null, null, null],
      ['150000000', '100', '', '3', null, '375,000', null, null, null, null], ['150000000', '100', '', '4', null, '500,000', '12,000,000', '6,000,000', null, null], ['150000000', '100', '', '5', null, '625,000', null, null, null, null],
      ['200000000', '100', '', '3', null, '500,000', null, null, null, null], ['200000000', '100', '', '3.5', null, '583,333', null, null, null, null], ['200000000', '100', '', '4', null, '666,667', '16,000,000', '8,000,000', '3,200,000', null],
      ['200000000', '100', '', '5', null, '833,333', null, null, null, null], ['250000000', '100', '', '4', null, null, null, '10,000,000', '4,000,000', null],
      ['300000000', '100', '', '3', null, '750,000', null, null, null, null], ['300000000', '100', '', '3.5', null, '875,000', null, null, null, null], ['300000000', '100', '', '4', null, '1,000,000', '24,000,000', '12,000,000', '4,000,000', null],
      ['300000000', '100', '', '4.5', null, '1,125,000', null, null, null, null], ['300000000', '100', '', '5', null, '1,250,000', null, null, null, null],
      ['400000000', '100', '', '3', null, '1,000,000', null, null, null, null], ['400000000', '100', '', '4', null, '1,333,333', '32,000,000', '16,000,000', null, null], ['400000000', '100', '', '5', null, '1,666,667', null, null, null, null],
      ['300000000', '80', '', '4', '240,000,000', '800,000', null, null, null, '60,000,000'], ['500000000', '80', '', '4', '400,000,000', '1,333,333', null, null, null, null],
      ['400000000', '80', '200000000', '4', '200,000,000', '666,667', null, null, null, '200,000,000'],
      ['300000000', '60', '', '4', '180,000,000', '600,000', null, null, null, '120,000,000'], ['300000000', '40', '', '4', '120,000,000', '400,000', null, null, null, '180,000,000'], ['300000000', '100', '', '4.5', null, null, null, '13,500,000', null, null]]) {
    await fresh('jeonse-loan.html'); await type('ratio', ratio); await type('rate', r); await type('months', '24'); if (cap) await type('cap', cap); await type('deposit', dep);
    const lab = `전세대출 이자 글 ${dep} ${ratio}% ${r}%`;
    if (loan) expect(lab + ' 대출금', await get('out-loan'), loan); if (mon) expect(lab + ' 월', await get('out-monthly'), mon); if (tot) expect(lab + ' 2년', await get('out-total'), tot);
    if (yr) expect(lab + ' 1년', await get('out-yearly'), yr); if (ded) expect(lab + ' 공제', await get('out-deduct'), ded); if (own) expect(lab + ' 자기자금', await get('out-own'), own);
  }
  // guide-second-home-acquisition.html
  await fresh('acquisition-tax.html');
  for (const [pr, non, adj] of [['300000000', '3,300,000', '25,200,000'], ['500000000', '5,500,000', '42,000,000'], ['600000000', '6,600,000', '50,400,000'], ['800000000', '20,504,000', '67,200,000'],
      ['1000000000', '33,000,000', '84,000,000'], ['1200000000', '39,600,000', '100,800,000']]) { await acq(`두 번째 집 글 ${pr} 비조정`, pr, 'nonadj2', false, false, non); await acq(`두 번째 집 글 ${pr} 조정`, pr, 'adj2', false, false, adj); }
  await acq('두 번째 집 글 8억 비조정 3주택', '800000000', 'nonadj3', false, false, '67,200,000'); await acq('두 번째 집 글 8억 조정 3주택', '800000000', 'adj3', false, false, '99,200,000');
  await acq('두 번째 집 글 8억 조정 85초과', '800000000', 'adj2', true, false, '72,000,000'); await acq('두 번째 집 글 10억 조정 85초과', '1000000000', 'adj2', true, false, '90,000,000');
  await acq('두 번째 집 글 8억 1주택 85초과', '800000000', 'one', true, false, '22,104,000'); await acq('두 번째 집 글 10억 1주택 85초과', '1000000000', 'one', true, false, '35,000,000');
  // guide-long-term-deduction.html — 2026-11-02 양도. 일반(2주택 비조정, 5억→10억)과 1세대 1주택(10억→20억)
  const ltd = async (label, homes, acqDate, acqPrice, sale, res, want) => {
    await fresh('capital-gains-tax.html'); await page.selectOption('#kind', 'house'); await page.selectOption('#dealType', 'sale'); await page.selectOption('#acqCause', 'buy');
    await page.fill('#acqDate', acqDate); await type('acqPrice', acqPrice); await page.fill('#saleDate', '2026-11-02'); await type('salePrice', sale); await page.selectOption('#homes', homes); await page.fill('#resMonths', res);
    expect(label, await get('out-total'), want);
  };
  for (const [y, d, want] of [[2, '2024-06-01', '190,366,000'], [3, '2023-06-01', '177,166,000'], [5, '2021-06-01', '168,366,000'], [10, '2016-06-01', '146,366,000'], [15, '2011-06-01', '124,366,000'], [20, '2006-06-01', '124,366,000']])
    await ltd(`장특공 글 일반 ${y}년`, '2', d, '500000000', '1000000000', '0', want);
  for (const [d, res, want] of [['2016-06-01', '0', '111,166,000'], ['2016-06-01', '24', '63,965,000'], ['2016-06-01', '60', '43,901,000'], ['2016-06-01', '120', '14,124,000'], ['2021-06-01', '60', '77,341,000'], ['2021-06-01', '0', '128,766,000'], ['2023-06-01', '36', '104,126,000']])
    await ltd(`장특공 글 1주택 ${d} 거주 ${res}개월`, '1', d, '1000000000', '2000000000', res, want);
  // 같은 글의 「2027년까지 · 2028년 · 2029년부터」 표: 2028년 보유 2% + 거주 6%, 2029년 거주 8%(2년 이상 살았을 때). 살지 않았으면 일반 2%, 2028년 보유 1%, 2029년 없음
  await page.goto(BASE + 'guide-long-term-deduction.html');
  { const rows = await page.$$eval('main table', ts => ts.map(t => [...t.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim()))).find(t => t[0] && t[0][0] === '10년 · 10년') || []); expect('장특공 글 바뀌는 공제율 표 줄 수', rows.length, 5);
    for (const [k, ...w] of rows) { const [h, l] = k.split(' · ').map(x => parseInt(x) || 0), pct = n => n ? n + '%' : '없음'; expect(`장특공 글 ${k}`, w.join(' '), (l ? [h * 4 + l * 4, h * 2 + l * 6, l * 8] : [h * 2, h, 0]).map(pct).join(' ')); } }
  // guide-gyeonggi-apartment.html — 시·구별 2006·2012·2020·2021년부터 배수와 평균가
  await fresh('apartment-multiple.html');
  for (const [r, a06, a12, a20, a21, avg] of [['경기 전체', '1.46', '1.43', '1.13', '0.92', '613,000,000'], ['경기 과천시', '1.39', '1.88', '1.27', '1.16', '2,194,000,000'], ['경기 성남시', '1.57', '1.93', '1.41', '1.26', '1,447,000,000'], ['경기 하남시', '1.7', '1.83', '1.23', '1.12', '1,182,000,000'], ['경기 광명시', '2.37', '2.16', '1.25', '1.07', '909,000,000'], ['경기 안양시', '1.75', '1.93', '1.38', '1.05', '788,000,000'], ['경기 용인시', '1.31', '1.62', '1.23', '1.04', '762,000,000'], ['경기 의왕시', '1.58', '1.71', '1.26', '0.91', '765,000,000'], ['경기 구리시', '1.89', '1.84', '1.19', '1.04', '749,000,000'], ['경기 화성시', '1.47', '1.52', '1.21', '1', '667,000,000'], ['경기 수원시', '1.74', '1.75', '1.23', '1.01', '669,000,000'], ['경기 군포시', '1.49', '1.59', '1.22', '0.91', '544,000,000'], ['경기 남양주시', '1.54', '1.35', '1.1', '0.87', '523,000,000'], ['경기 고양시', '1.13', '1.26', '1', '0.81', '516,000,000'], ['경기 부천시', '1.58', '1.47', '1.14', '0.92', '516,000,000'], ['경기 김포시', '1.03', '1.2', '0.89', '0.82', '442,000,000'], ['경기 광주시', '1.03', '1.13', '1.02', '0.86', '450,000,000'], ['경기 안산시', '1.77', '1.41', '1.17', '0.85', '438,000,000'], ['경기 시흥시', '1.86', '1.33', '1.11', '0.81', '373,000,000'], ['경기 오산시', '1.48', '1.17', '1.1', '0.83', '356,000,000'], ['경기 파주시', '0.91', '1.06', '0.96', '0.82', '341,000,000'], ['경기 의정부시', '1.74', '1.11', '0.99', '0.81', '342,000,000'], ['경기 양주시', '1.44', '1.01', '0.97', '0.77', '283,000,000'], ['경기 평택시', '1.33', '0.98', '1.02', '0.79', '276,000,000'], ['경기 이천시', '1.4', '1.02', '0.96', '0.81', '208,000,000'], ['경기 여주시', '', '0.96', '1', '0.92', '179,000,000'], ['경기 안성시', '1.31', '1.05', '1.07', '0.83', '178,000,000'], ['경기 동두천시', '1.45', '0.87', '0.91', '0.76', '171,000,000'], ['경기 포천시', '', '1.01', '1.01', '0.87', '168,000,000'], ['경기 수원시 영통구', '1.97', '2.02', '1.34', '1.08', '921,000,000'], ['경기 수원시 팔달구', '1.79', '1.78', '1.19', '0.99', '583,000,000'], ['경기 수원시 권선구', '1.7', '1.69', '1.22', '0.99', '516,000,000'], ['경기 수원시 장안구', '1.46', '1.44', '1.11', '0.96', '554,000,000'], ['경기 성남시 분당구', '1.63', '2.1', '1.51', '1.37', '1,834,000,000'], ['경기 성남시 수정구', '1.55', '1.61', '1.21', '1.09', '1,120,000,000'], ['경기 성남시 중원구', '1.55', '1.57', '1.21', '1.03', '809,000,000'], ['경기 안양시 동안구', '1.84', '2.15', '1.5', '1.1', '927,000,000'], ['경기 안양시 만안구', '1.63', '1.55', '1.16', '0.96', '566,000,000'], ['경기 용인시 수지구', '1.34', '1.87', '1.28', '1.11', '1,041,000,000'], ['경기 용인시 기흥구', '1.33', '1.58', '1.21', '1.01', '701,000,000'], ['경기 용인시 처인구', '1.31', '1.2', '1.16', '0.99', '346,000,000'], ['경기 안산시 상록구', '1.75', '1.43', '1.19', '0.86', '410,000,000'], ['경기 안산시 단원구', '1.79', '1.39', '1.15', '0.84', '459,000,000'], ['경기 고양시 덕양구', '1.46', '1.42', '1.06', '0.84', '546,000,000'], ['경기 고양시 일산동구', '1.06', '1.22', '0.99', '0.82', '567,000,000'], ['경기 고양시 일산서구', '0.89', '1.11', '0.94', '0.78', '439,000,000']]) {
    for (const [y, want] of [[2006, a06], [2012, a12], [2020, a20], [2021, a21]]) { if (!want) continue; await pick(r, y, 2026); expect(`경기 글 ${r} ${y}→2026`, await get('out-big'), want); }
    await page.selectOption('#region', r); expect(`경기 글 ${r} 평균가`, await page.inputValue('#regionPrice'), avg);
  }
  // 집값·땅값 지수 글 7편에 넣은 표와 문장 (2026-12-27). 글의 표 줄을 읽어 tools/data 자료로 다시 셈한 값과 견준다.
  // 자료(아파트·땅값 지수, 물가)를 새로 받으면 여기서 실패한 줄을 글에서 고치면 된다
  {
    const J = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', f), 'utf8')), A0 = J('apt_index.json'), L0 = J('land_index.json');
    const byKey = d => Object.fromEntries(d.regions.map(r => [r.key, r.series])), A = byKey(A0), L = byKey(L0), cpi = A0.cpi || L0.cpi;
    const f2 = x => String(Math.floor(x * 100 + 0.5 + 1e-9) / 100), ys = s => Object.keys(s).map(Number).sort((a, b) => a - b), R = (s, y, z = 2026) => f2(s[z] / s[y]);
    const plain = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), src = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), body = f => plain(src(f).match(/<main[\s\S]*?<\/main>/)[0]);
    const table = (f, head) => { for (const m of src(f).matchAll(/<table[\s\S]*?<\/table>/g)) { const rows = [...m[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r => [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(c => plain(c[1])));
      if (rows[0].join('|') === head) return rows.slice(1); } return [['표를 찾지 못함: ' + head]]; };
    const maxY = (s, list) => list.reduce((p, y) => s[y] > s[p] ? y : p), minY = (s, list) => list.reduce((p, y) => s[y] < s[p] ? y : p), back = (s, p, from) => ys(s).find(y => y > from && s[y] >= s[p]);
    // 2003~2011년 12월 가운데 꼭대기 → 2019년까지 바닥 → 되찾은 해 → 지금(2026년 11월)
    const cycle = s => { const p = maxY(s, ys(s).filter(y => y <= 2011)), lo = minY(s, ys(s).filter(y => y >= p && y <= 2019)), b = back(s, p, lo); return [`${p}년`, `${lo}년 (${f2(s[lo] / s[p])})`, b ? `${b}년` : '아직', R(s, p)].join(' | '); };
    const SIDO = Object.keys(A).filter(k => k === '전국' || k.endsWith(' 전체')), nm = k => k.replace(' 전체', ''), WHEN = y => y === 2026 ? '2026년 11월' : `${y}년 12월`, sortJoin = l => l.slice().sort().join(', ');
    const saysAll = (f, label, list) => { const t = body(f); expect(`${label} 문장`, list.filter(x => !t.includes(x)).join(' / ') || '모두 있음', '모두 있음'); };
    // guide-apartment-multiple.html — 가장 높았던 때
    { const want = {}; for (const k of SIDO) { const p = maxY(A[k], ys(A[k])); (want[WHEN(p)] = want[WHEN(p)] || []).push(p === 2026 ? nm(k) : `${nm(k)} ${R(A[k], p)}배`); }
      const rows = table('guide-apartment-multiple.html', '가장 높았던 때|지역과 배수'); expect('아파트 배수 글 꼭대기 표 줄 수', rows.length, Object.keys(want).length);
      for (const [w, l] of rows) expect(`아파트 배수 글 꼭대기 ${w}`, sortJoin(l.split(', ')), sortJoin(want[w] || []));
      expect('아파트 배수 글 경남·경북 2021년이 2015년 아래', ['경남 전체', '경북 전체'].every(k => A[k][2021] < A[k][2015]), true); }
    // guide-seoul-apartment-gu.html — 첫 꼭대기 표, 2021년 말을 되찾은 해
    const GU = Object.keys(A).filter(k => k.startsWith('서울 ') && k !== '서울 전체'), S = 'guide-seoul-apartment-gu.html';
    for (const [n, ...c] of table(S, '구|첫 꼭대기|바닥 (꼭대기 = 1)|되찾은 해|지금')) expect(`서울 구 글 첫 꼭대기 ${n}`, c.join(' | '), cycle(A[n === '서울 전체' ? n : '서울 ' + n]));
    { const want = {}; for (const k of GU) { const b = back(A[k], 2021, 2021), n = k.slice(3), w = b ? WHEN(b) : '아직 (2021년 말 대비)'; (want[w] = want[w] || []).push(b ? n : `${n} ${R(A[k], 2021)}배`); }
      const rows = table(S, '2021년 말 지수를 넘은 때|구'); expect('서울 구 글 되찾은 때 줄 수', rows.length, Object.keys(want).length); for (const [w, l] of rows) expect(`서울 구 글 되찾은 때 ${w}`, sortJoin(l.split(', ')), sortJoin(want[w] || [])); }
    { const low = k => f2(Math.min(...ys(A[k]).filter(y => y > 2021).map(y => A[k][y])) / A[k][2021]); const s = A['서울 전체'];
      saysAll(S, '서울 구 글 2021년 뒤 바닥', [`서울 전체는 2023년 말 ${f2(s[2023] / s[2021])}배까지 내렸다가 ${back(s, 2021, 2021)}년에 되찾았고`, `바닥이 서초구 ${low('서울 서초구')}배, 강남구·성동구 ${low('서울 강남구')}배`, `도봉구는 ${low('서울 도봉구')}배, 노원구는 ${low('서울 노원구')}배, 강북구는 ${low('서울 강북구')}배`,
        `성동구가 ${R(A['서울 성동구'], 2021)}배, 송파구가 ${R(A['서울 송파구'], 2021)}배로 가장 많이`]);
      expect('서울 구 글 성동 바닥 = 강남 바닥', low('서울 성동구'), low('서울 강남구')); expect('서울 구 글 25개 구 모두 2021년 말 아래로', GU.every(k => Number(low(k)) < 1), true);
      expect('서울 구 글 2021년부터 많이 오른 두 구', GU.slice().sort((x, y) => A[y][2026] / A[y][2021] - A[x][2026] / A[x][2021]).slice(0, 2).join(','), '서울 성동구,서울 송파구');
      expect('서울 구 글 2025년 12월이 가장 높은 구', GU.filter(k => maxY(A[k], ys(A[k])) === 2025).sort().join(','), '서울 강남구,서울 서초구');
      expect('서울 구 글 종로·마포·서대문 5% 안쪽', ['서울 종로구', '서울 마포구', '서울 서대문구'].every(k => { const x = A[k], p = maxY(x, ys(x).filter(y => y <= 2011)); return Math.min(...ys(x).filter(y => y >= p && y <= 2019).map(y => x[y])) / x[p] > 0.95; }), true); }
    // guide-gyeonggi-apartment.html — 첫 꼭대기 표, 2021년 말을 되찾은 시
    const G = 'guide-gyeonggi-apartment.html', SI = Object.keys(A).filter(k => /^경기 \S+$/.test(k) && k !== '경기 전체' && A[k][2021]), ggKey = n => n === '경기 전체' ? n : A['경기 ' + n] ? '경기 ' + n : '경기 ' + n.replace(' ', '시 ');
    for (const [n, ...c] of table(G, '지역|첫 꼭대기|바닥 (꼭대기 = 1)|되찾은 해|지금')) expect(`경기 글 첫 꼭대기 ${n}`, c.join(' | '), cycle(A[ggKey(n)]));
    { const rows = table(G, '2021년 말 지수를 넘은 때|시 (2021년 말 대비)'), lab = k => `${k.slice(3)} ${R(A[k], 2021)}배`, got = SI.filter(k => A[k][2026] >= A[k][2021]);
      for (const [w, l] of rows) { const want = w === '지금 0.81배 이하' ? SI.filter(k => !got.includes(k) && A[k][2026] / A[k][2021] < 0.815) : got.filter(k => WHEN(back(A[k], 2021, 2021)) === w); expect(`경기 글 되찾은 때 ${w}`, sortJoin(l.split(', ')), sortJoin(want.map(lab))); }
      expect('경기 글 2022년에 더 오른 시', SI.filter(k => A[k][2022] > A[k][2021]).map(k => `${k.slice(3)} ${f2(A[k][2022] / A[k][2021])}`).join(','), '이천시 1.02');
      saysAll(G, '경기 글 되찾은 시', [`2021년 말 지수를 되찾은 시는 ${SI.length}곳 중 ${got.length}곳`, `2026년 11월까지 경기 전체는 ${R(A['경기 전체'], 2021)}배입니다. 서울은 같은 기간 ${R(A['서울 전체'], 2021)}배`,
        `수원 영통구는 ${R(A['경기 수원시 영통구'], 2021)}배지만 장안구는 ${R(A['경기 수원시 장안구'], 2021)}배, 안양 동안구는 ${R(A['경기 안양시 동안구'], 2021)}배지만 만안구는 ${R(A['경기 안양시 만안구'], 2021)}배`]);
      expect('경기 글 지금이 2021년 뒤 가장 낮은 시', SI.filter(k => ys(A[k]).filter(y => y >= 2021 && y < 2026).every(y => A[k][y] > A[k][2026])).map(k => k.slice(3, -1)).sort().join('·'), '고양·동두천·시흥·안성·여주·이천·파주·평택'); }
    // guide-land-index-sido.html — 땅값이 내린 해, 1997년 지수를 되찾은 해, 제주
    { const M = 'guide-land-index-sido.html', chg = (s, y) => { const v = Math.round((s[y] / s[y - 1] - 1) * 10000) / 100; return `${v < 0 ? '−' : ''}${Math.abs(v)}%`; }, c = L['전국'], down = s => ys(s).filter(y => s[y - 1] && s[y] < s[y - 1]);
      expect('땅값 글 내린 해 표', table(M, '해|전국|서울').map(r => r.join(' ')).join(' / '), down(c).map(y => `${y}년 ${chg(c, y)} ${chg(L['서울 전체'], y)}`).join(' / '));
      expect('땅값 글 1997년 지수를 되찾은 해', ['서울', '경기', '인천', '전국', '대구', '울산', '광주'].map(n => back(L[L[n] ? n : n + ' 전체'], 1997, 1997)).join(','), '2002,2002,2002,2003,2007,2011,2014');
      const j = L['제주 전체']; expect('땅값 글 제주 꼭대기', maxY(j, ys(j)), 2018); expect('땅값 글 제주 2018년 뒤 내린 해', down(j).filter(y => y > 2018).join(','), '2019,2020,2023,2024,2025,2026'); saysAll(M, '땅값 글 제주', [`지금은 그때의 ${R(j, 2018)}배`]); }
    // guide-apartment-vs-land.html — 시·도 표(2012·2020년부터), 시·군·구 세기, 2006년부터 아파트가 앞선 곳
    { const V = 'guide-apartment-vs-land.html', sgg = Object.keys(A).filter(k => !SIDO.includes(k) && L[k]);
      const rows = table(V, '지역|아파트 2012~|땅값 2012~|아파트 2020~|땅값 2020~'); expect('아파트vs땅 글 시·도 줄 수', rows.length, SIDO.length);
      for (const [n, ...c] of rows) { const k = n === '전국' ? n : n + ' 전체'; expect(`아파트vs땅 글 시·도 ${n}`, c.join(' '), [R(A[k], 2012), R(L[k], 2012), R(A[k], 2020), R(L[k], 2020)].join(' ')); }
      expect('아파트vs땅 글 시·군·구 세기', table(V, '출발|아파트가 앞선 곳|땅값이 앞선 곳|같은 곳').map(r => r.join(' ')).join(' / '), [2006, 2012, 2020].map(y => { const l = sgg.filter(k => A[k][y] && L[k][y]), d = l.map(k => Number(R(A[k], y)) - Number(R(L[k], y))); return `${y}년부터 (${l.length}곳) ${d.filter(x => x > 0).length}곳 ${d.filter(x => x < 0).length}곳 ${d.filter(x => x === 0).length}곳`; }).join(' / '));
      const up = y => SIDO.filter(k => k !== '전국' && A[k][y] && L[k][y] && Number(R(A[k], y)) > Number(R(L[k], y))).map(nm).join('·'); expect('아파트vs땅 글 2012년부터 아파트가 앞선 시·도', up(2012), ''); expect('아파트vs땅 글 2020년부터', up(2020), '전북·제주');
      expect('아파트vs땅 글 2006년부터', up(2006).split('·').sort().join('·'), '경남·광주·대전·부산·울산·인천·전남·전북·제주·충북'); }
    // guide-real-price-multiple.html — 해마다 물가를 뺀 배수
    { const f = cpi[2026] / cpi[2006], m = s => s[2026] / s[2006], tr = x => String(Number(x.toFixed(2))), a = A['전국'], sA = A['서울 전체'], l = L['전국'], sL = L['서울 전체'];
      saysAll('guide-real-price-multiple.html', '물가 글 2026년', [`2025년보다 ${tr((cpi[2026] / cpi[2025] - 1) * 100)}% 올라, 2006년의 ${tr(f)}배`, `지수로 ${tr(m(a))}배라 물가를 빼면 ${tr(m(a) / f)}배, 서울 아파트는 ${tr(m(sA))}배라 ${tr(m(sA) / f)}배`, `전국 ${tr(m(l))}배, 서울 ${tr(m(sL))}배이고 물가를 빼면 각각 ${tr(m(l) / f)}배, ${tr(m(sL) / f)}배`]);
      saysAll('guide-apartment-multiple.html', '아파트 배수 글 2026년 물가', [`물가는 ${tr(f)}배, 전국 아파트는 11월 지수로 ${tr(m(a))}배라 물가를 빼면 ${tr(m(a) / f)}배`]);
      saysAll('guide-land-price-lookup.html', '공시지가 글 2026년 물가', [`소비자물가는 ${tr(f)}배라, 4배를 물가로 나누면 ${tr(4 / f)}배`]); }
    { const P = 'guide-real-price-multiple.html', real = (s, z) => f2(s[z] / s[2006] / (cpi[z] / cpi[2006])), cols = [A['전국'], A['서울 전체'], L['전국'], L['서울 전체']];
      for (const [y, ...c] of table(P, '해|전국 아파트|서울 아파트|전국 땅값|서울 땅값')) expect(`물가 뺀 배수 글 ${y}`, c.join(' '), cols.map(s => real(s, parseInt(y, 10))).join(' '));
      const under = (s, from, to) => { const l = []; for (let y = from; y <= to; y++) if (s[y] / s[2006] / (cpi[y] / cpi[2006]) < 1) l.push(y); return `${l[0]}~${l[l.length - 1]} ${l.length}`; };
      expect('물가 뺀 배수 글 서울 아파트 1배 아래', under(A['서울 전체'], 2007, 2021), '2011~2017 7'); expect('물가 뺀 배수 글 전국 땅값 1배 아래', under(L['전국'], 2007, 2025), '2008~2018 11'); }
    // 퇴직·휴가·저축·최저임금 글에 넣은 표. 글의 줄을 읽어 계산기에 넣은 결과와 견준다. 2027년 1월에 최저임금·상한·요율을 바꾸면 여기서도 실패한다
    {
      const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return ([e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') || '0') + '원'; };
      const num = s => { const m = /^(?:([\d,]+)억)? ?(?:([\d,]+)만)? ?([\d,]+)?원/.exec(s) || [], n = x => Number((x || '0').replace(/,/g, '')); return n(m[1]) * 1e8 + n(m[2]) * 1e4 + n(m[3]); }, c = n => n.toLocaleString('en-US');
      const put = async o => { for (const [k, v] of Object.entries(o)) await page.fill('#' + k, String(v)); }, near10 = (l, g, w) => expect(l, Math.abs(g - w) <= 10, true);
      // guide-severance-table.html — 근속별·월급별·퇴직 달별 표, 통상임금, 연차수당
      const Q = 'guide-severance-table.html', sv = async (join, leave, monthly, more) => { await fresh('severance.html'); await put({ join, leave, monthly, ...more }); return krw(await get('out-sev')); };
      const JOIN = { '1년': '2025-09-17', '1년 6개월': '2025-03-17', '2년': '2024-09-17', '3년': '2023-09-17', '5년': '2021-09-17', '7년': '2019-09-17', '10년': '2016-09-17', '15년': '2011-09-17', '20년': '2006-09-17' };
      { const rows = table(Q, '근속|월급 200만원|월급 300만원|월급 400만원'); expect('퇴직금 표 글 근속 줄', rows.map(r => r[0]).join(), Object.keys(JOIN).join());
        for (const [y, ...cells] of rows) for (const [n, m] of [2000000, 3000000, 4000000].entries()) expect(`퇴직금 표 글 ${y} ${m}`, cells[n], await sv(JOIN[y], '2026-09-17', m)); }
      for (const [m, s, net] of table(Q, '월급|퇴직금|세금 뺀 금액')) { expect(`퇴직금 표 글 10년 ${m}`, s, await sv('2016-09-17', '2026-09-17', num(m))); expect(`퇴직금 표 글 10년 ${m} 세금 뺀 금액`, net, krw(await get('out-net'))); }
      { const rows = table(Q, '퇴직일(2026년)|3개월 날수|퇴직금'), named = rows.slice(0, 3).flatMap(r => r[0].match(/\d+(?=월)/g).map(Number)); expect('퇴직금 표 글 퇴직 달 줄', rows.length, 4);
        for (const [when, d, s] of rows) for (const mo of when.startsWith('그 밖') ? [...Array(12)].map((_, i) => i + 1).filter(x => !named.includes(x)) : when.match(/\d+(?=월)/g).map(Number)) { const mm = String(mo).padStart(2, '0'), got = await sv(`2021-${mm}-01`, `2026-${mm}-01`, 3000000); expect(`퇴직금 표 글 ${mo}월 1일 퇴직`, `${await get('out-period3')} ${got} ${await get('out-days')}`, `${d} ${s} 1,826일`); } }
      { const [avg, ord] = table(Q, '월급 300만원 · 주 40시간|1일 임금|5년 퇴직금'); const g1 = await sv('2021-09-17', '2026-09-17', 3000000); expect('퇴직금 표 글 평균임금 줄', `${await get('out-avg')}원 ${g1}`, `${avg[1]} ${avg[2]}`);
        const g2 = await sv('2021-09-17', '2026-09-17', 3000000, { ordinary: 3000000 }); expect('퇴직금 표 글 통상임금 줄', `${await get('out-avg')}원 ${g2}`, `${ord[1]} ${ord[2]}`); expect('퇴직금 계산기 통상임금 표시', (await get('out-avg-kind')).startsWith('통상임금'), true);
        await sv('2021-09-17', '2026-09-17', 3000000, { ordinary: 2000000 }); expect('퇴직금 계산기 통상임금이 낮으면 평균임금', await get('out-avg-kind'), '평균임금'); }
      saysAll(Q, '퇴직금 표 글 연차수당', [`${krw(num(await sv('2021-09-17', '2026-09-17', 3000000, { leavePay: 1148320 })) - num(await sv('2021-09-17', '2026-09-17', 3000000)))} 늘어납니다`]);
      // guide-annual-leave-pay.html — 남은 일수별 연차수당, 상여금을 넣은 통상임금
      const LP = 'guide-annual-leave-pay.html', lv = async (wage, unused) => { await fresh('annual-leave.html'); await put({ join: '2023-09-01', wage, unused }); return krw(await get('out-pay')); };
      for (const [w, ...cells] of table(LP, '월 통상임금|5일|10일|15일')) for (const [n, d] of [5, 10, 15].entries()) expect(`연차수당 글 ${w} ${d}일`, cells[n], await lv(num(w), d));
      { const rows = table(LP, '월급 300만원 · 정기 상여 연 600만원|월 통상임금|10일 수당'); for (const [l, w, s] of rows) expect(`연차수당 글 ${l}`, s, await lv(num(w), 10)); saysAll(LP, '연차수당 글 상여금 차이', [`${krw(num(rows[1][2]) - num(rows[0][2]))} 차이`]); }
      // guide-unemployment-floor.html·guide-unemployment-days.html — 퇴직한 해별 월급별·근무시간별·퇴직 달별 하루 금액, 날수별 총액, 늦게 신청한 날수
      const U = 'guide-unemployment-floor.html', ub = async o => { await fresh('unemployment-benefit.html'); await put(o); return `${await get('out-daily')}원`; };
      const Y26 = '2026-06-30', Y27 = '', kindOf = async () => { const k = await get('out-kind'); return k === '하한액' ? ' (하한)' : k === '상한액' ? ' (상한)' : ''; };   // 둘 다 3개월 91일
      for (const [w, raw, d27] of table(U, '퇴직 전 월급|평균임금 60%|하루 받는 돈')) { expect(`실업급여 하한 글 2027년 월급 ${w}`, d27, `${await ub({ wage: num(w), leave: Y27 })}${await kindOf()}`); expect(`실업급여 하한 글 월급 ${w} 평균임금 60%`, raw, `${await get('out-raw')}원`); }
      for (const [w, want] of [[3400000, '67,252원'], [3600000, '68,100원 (상한)']]) expect(`실업급여 2026년 퇴직 월급 ${w}`, `${await ub({ wage: w, leave: Y26 })}${await kindOf()}`, want);
      for (const [y, leave, head] of [[2027, Y27, '하루 근무|하루 하한|30일|하한을 받는 월급'], [2026, Y26, '2026년 퇴직 · 하루 근무|하루 하한|하한을 받는 월급']]) { const rows = table(U, head); expect(`실업급여 하한 글 ${y}년 근무시간 줄`, rows.map(r => r[0]).join(), '3시간,4시간,5시간,6시간,7시간,8시간');
        for (const [h, d, ...rest] of rows) { const cap = rest.pop(), hours = parseInt(h, 10), kind = async wage => { await ub({ hours, wage, leave }); return (await get('out-kind')).includes('하한'); }; const day = await ub({ hours, wage: 1000000, leave }), month = krw(await get('out-month')); expect(`실업급여 하한 글 ${y}년 ${h}`, [d, ...rest].join(' '), rest.length ? `${day} ${month}` : day);
          const top = Number(/[\d,]+/.exec(cap)[0].replace(/,/g, '')) * 1e4; expect(`실업급여 하한 글 ${y}년 ${h} 하한이 끝나는 월급 ${cap}`, `${await kind(top - 1e4)} ${await kind(top + 1e4)}`, 'true false'); } }
      { const rows = table(U, '마지막 근무일|3개월 날수|하루 받는 돈'); expect('실업급여 하한 글 퇴직 달 줄', rows.length, 4);
        for (const [when, d3, d] of rows) { const [y, m, dd] = when.match(/\d+/g); expect(`실업급여 하한 글 ${when}`, `${await ub({ leave: `${y}-${m.padStart(2, '0')}-${dd.padStart(2, '0')}`, wage: 3500000 })}${await kindOf()} ${parseInt(await get('out-d3'), 10)}일`, `${d} ${d3}`); } }
      // 문장 속 금액: 상한이 시작되는 월급, 최저임금으로 하루 4시간, 조기재취업수당 예시, 60%가 하한을 넘는 월급
      { const kind = async (hours, wage, leave) => { await ub({ hours, wage, leave }); return get('out-kind'); }; for (const [y, top, leave] of [[2027, 357, Y27], [2026, 344, Y26]]) expect(`실업급여 하한 글 ${y}년 상한은 약 ${top}만원부터`, `${(await kind(8, (top - 1) * 1e4, leave)) === '상한액'} ${(await kind(8, (top + 1) * 1e4, leave)) === '상한액'}`, 'false true');
        await fresh('hourly-wage.html'); await put({ daily: 4, days: 5, wage: 10700 }); const part = num(`${await get('out-monthly')}원`), pd = await ub({ hours: 4, wage: part }); near10('실업급여 하한 글 4시간 최저임금의 60%', 22010, num(`${await get('out-raw')}원`));
        const day = num(await ub({ wage: 3000000 })); const over = []; for (const w of [3450000, 3470000]) { await ub({ wage: w }); over.push(num(`${await get('out-raw')}원`) > day); } expect('실업급여 하한 글 60%가 하한을 넘는 월급 약 346만원', over.join(), 'false,true');
        const lim = {}; for (const [k, wage] of [['low', 2000000], ['top', 5000000]]) { await ub({ wage, leave: Y26 }); lim[k] = `${await get('out-daily')}원(30일 ${krw(await get('out-month'))})`; }
        await ub({ wage: 5000000 }); const c27 = num(`${await get('out-daily')}원`);
        saysAll(U, '실업급여 하한 글', [`하루 ${c(c27)}원(30일 ${krw(c27 * 30)})`, `두 금액의 차이는 ${c(c27 - day)}원뿐`, '월 평균 임금 약 346만원까지는 모두 하한, 약 357만원부터는 모두 상한', `하한은 하루 ${lim.low}, 상한은 ${lim.top}입니다`, `최저임금 월급 ${krw(part)}을 받던 사람은 평균임금의 60%가 약 2만 2,010원이지만 하한이 있어 ${pd}을`, `남은 120일분 ${krw(day * 120)}의 절반인 ${krw(day * 60)}`, `1시간에 ${c(day / 8)}원씩`]); }
      { const rows = table('guide-unemployment-days.html', '받는 날수|하루 6만 8,480원|하루 7만 568원'); expect('실업급여 날수 글 총액 줄', rows.map(r => r[0]).join(), '120일,150일,180일,210일,240일,270일'); const day = {}; for (const [k, leave, wage] of [['27', Y27, 2000000], ['27max', Y27, 5000000], ['26', Y26, 2000000], ['26max', Y26, 5000000]]) day[k] = num(await ub({ leave, wage }));
        for (const [n, ...cells] of rows) expect(`실업급여 날수 글 ${n} 총액`, cells.join(' '), [day['27'], day['27max']].map(x => krw(x * parseInt(n, 10))).join(' '));
        saysAll('guide-unemployment-days.html', '실업급여 날수 글', [`하한 ${krw(day['27'])}과 상한 ${krw(day['27max'])} 사이`, [120, 180, 270].map(n => `${n}일에 ${krw(day['26'] * n)}에서 ${krw(day['26max'] * n)}`).join(', '), `하루 ${krw(day['27'])} 기준 ${krw(day['27'] * 30)}`, `하루 ${krw(day['27'])}이면 ${krw(day['27'] * 94)}`]);
        saysAll('unemployment-benefit.html', '실업급여 계산기 본문', [`하루 ${krw(day['27'])}씩 180일, 모두 ${krw(day['27'] * 180)}`, `상한 ${krw(day['27max'])}씩 270일, ${krw(day['27max'] * 270)}`, `30일로 치면 ${krw(day['27'] * 30)}에서 ${krw(day['27max'] * 30)} 사이`, `30일로 치면 ${krw(day['26'] * 30)}에서 ${krw(day['26max'] * 30)} 사이`, `하루 8시간 하한이 ${krw(day['27'])}, 상한이 ${krw(day['27max'])}이라 그 사이가 ${c(day['27max'] - day['27'])}원뿐`, '약 346만원 이하면 모두 하한, 약 357만원 이상이면 모두 상한']); }
      for (const [n, ...cells] of table('guide-unemployment-days.html', '정해진 날수|석 달 뒤 신청|여섯 달 뒤 신청|아홉 달 뒤 신청')) expect(`실업급여 날수 글 늦은 신청 ${n}`, cells.join(' '), [92, 183, 274].map(d => `${Math.min(parseInt(n, 10), 365 - (d - 1) - 7)}일`).join(' '));
      // 시급 글 네 편 — 근무시간별 월급(최저임금 2026·2027), 요일 조합, 결근한 주, 월급을 시급으로
      const HW = async (wage, daily, days, holiday = true) => { await fresh('hourly-wage.html'); await setChk('holiday', holiday); await setChk('big', true); await setChk('biz', false); await put({ daily, days, wage }); return krw(await get('out-monthly')); }, shift = s => s.match(/(\d+)시간 × (\d+)일/).slice(1);
      for (const [w, a, b, d] of table('guide-minimum-wage-2027.html', '주 근무|2026년|2027년|늘어난 돈')) { const x = await HW(10320, ...shift(w)), y = await HW(10700, ...shift(w)); expect(`최저임금 글 ${w}`, `${a} ${b} ${d}`, `${x} ${y} ${krw(num(y) - num(x))}`); }
      for (const [w, h, d] of table('guide-minimum-wage-2027.html', '지금 월급 (주 40시간)|시급으로|모자라는 금액')) expect(`최저임금 글 지금 월급 ${w}`, `${h} ${d}`, `${c(Math.floor(num(w) / 209))}원 ${num(w) < 2236300 ? krw(2236300 - num(w)) : '없음'}`);
      for (const [w, h, a, b] of table('guide-weekly-holiday-pay.html', '주 근무|주휴|2027년|2026년')) { const n = parseInt(w, 10) / 5, x = []; if (n === 2.8) { expect(`주휴수당 글 ${w}`, `${h} ${a} ${b}`, '없음 0원 0원'); await HW(10700, 7, 2); expect('주휴수당 글 14시간 계산기', await get('out-holiday'), '0'); continue; }
        for (const p of [10700, 10320]) { await HW(p, n, 5); x.push(krw(await get('out-holiday'))); } expect(`주휴수당 글 ${w}`, `${parseFloat(h)} ${a} ${b}`, `${parseFloat(await get('out-holiday-hours'))} ${x.join(' ')}`); }
      for (const [w, ...cells] of table('guide-weekly-holiday-pay.html', '그 주에 나온 날|하루 8시간|하루 4시간')) for (const [n, h] of [8, 4].entries()) { await HW(10700, h, parseInt(w, 10), w === '5일 모두'); expect(`주휴수당 글 ${w} ${h}시간`, cells[n], krw(await get('out-weekly'))); }
      for (const [w, ...cells] of table('guide-hourly-wage-table.html', '근무 (월 환산 시간)|10,700원|12,000원|15,000원')) for (const [n, p] of [10700, 12000, 15000].entries()) { expect(`시급표 글 ${w} ${p}`, cells[n], await HW(p, ...shift(w))); if (!n) expect(`시급표 글 ${w} 시간`, `(${await get('out-month-hours')}시간)`, w.match(/\(.*\)/)[0]); }
      for (const [w, h] of table('guide-monthly-to-hourly.html', '월급 (세전)|시급|비고')) { await fresh('hourly-wage.html'); await put({ daily: 8, days: 5, monthlyPay: num(w) }); expect(`월급→시급 글 ${w}`, h, `${await get('out-rev-wage')}원`.replace('원원', '원')); }
      for (const [w, h, s] of table('guide-monthly-to-hourly.html', '근무시간 (월급 150만원)|월 환산 시간|시급')) { const [d, n] = w.match(/\d+/g); await fresh('hourly-wage.html'); await put({ daily: d, days: n, monthlyPay: 1500000 }); expect(`월급→시급 글 ${w}`, `${h} ${s}`, `${parseInt(await get('out-rev-hours'), 10)}시간 ${await get('out-rev-wage')}원`.replace('원원', '원')); }
      saysAll('guide-monthly-to-hourly.html', '월급→시급 글 명세서 예시', [`210만원으로 나누면 ${c(Math.floor(2100000 / 209))}원`, `${krw(2236300 - 2100000)}이 모자랍니다`]);
      { const [a, b, v, w] = [await HW(10700, 8, 5) && await get('out-weekly'), await HW(10700, 8, 4, false) && await get('out-weekly'), await HW(10700, 3, 5) && await get('out-weekly'), await HW(10700, 7, 2) && await get('out-weekly')].map(x => Number(x.replace(/,/g, '')));   // 주휴수당 글 문장
        saysAll('guide-weekly-holiday-pay.html', '주휴수당 글 예시', [`첫 결근에는 ${krw(a - b)}, 둘째 결근에는 ${krw(b - 10700 * 24)}이 줄어듭니다`, `주급 ${krw(w)}`, `주휴 3시간이 붙어 ${krw(v)}`, `주급은 ${krw(v - w)} 달라집니다`, `일한 시간당 ${c(a / 40)}원(2026년 ${c(10320 * 48 / 40)}원)`, '주급 59만 3,850원, 5명 미만은 가산 없이 56만 7,100원']); }
      saysAll('guide-hourly-wage-table.html', '시급표 글 주말 이틀', [`한 달 ${krw(num(await HW(10700, 8, 2)) - num(await HW(10700, 7, 2)))}이 벌어집니다`]);
      // 예금·적금 글 세 편 — 한도 안에 드는 원금, 2,000만원이 되는 원금, 매달 이자, 나눠 맡기기, 목표 금액
      const DP = async (kind, amount, months, rate, method = 'simple') => { await fresh('savings.html'); await radio('kind', kind); await radio('method', method); await put({ months, rate, amount }); return { gross: num(`${await get('out-interest')}원`), net: num(`${await get('out-net')}원`), mat: num(`${await get('out-maturity')}원`) }; }, D1 = 'guide-deposit-100m.html';
      for (const [r, ...cells] of table(D1, '연 금리|1년 만기 원금|2년 만기 원금')) for (const [n, m] of [12, 24].entries()) { const p = num(cells[n]), ok = async a => a + (await DP('deposit', a, m, parseFloat(r))).gross <= 1e8; expect(`1억 예금 글 보호 원금 ${r} ${m}개월`, `${await ok(p)} ${await ok(p + 1e4)}`, 'true false'); }
      for (const [r, ...cells] of table(D1, '연 금리|1년 만기|2년 만기 (이자를 만기에 한꺼번에)')) for (const [n, y] of [1, 2].entries()) { const p = 2e7 / (parseFloat(r) / 100) / y, t = cells[n]; expect(`1억 예금 글 금융소득 2,000만원 ${r} ${y}년`, num(t.replace('약 ', '')), t.startsWith('약') ? Math.round(p / 1e6) * 1e6 : Math.round(p)); }
      for (const [w, p, g] of table(D1, '한 달에 쓸 돈 (세후)|필요한 원금|1년 세전 이자')) { const need = num(w) * 12 / 0.846; expect(`1억 예금 글 매달 ${w}`, `${p} ${g}`, `약 ${krw(Math.ceil(need / 0.03 / 1e4) * 1e4)} 약 ${krw(Math.round(need / 1e4) * 1e4)}`); expect(`1억 예금 글 매달 ${w} 계산기`, (await DP('deposit', num(p.replace('약 ', '')), 12, 3)).net >= num(w) * 12, true); }
      { const [cut, rest, sum] = table('guide-deposit-interest-table.html', '1년 동안 받는 세후 이자|5,000만원 하나|1,000만원 다섯 개'), n = async (a, m, r) => (await DP('deposit', a, m, r)).net, one = [await n(5e7, 6, 1), await n(4e7, 6, 3)], five = [await n(1e7, 6, 1), await n(4e7, 12, 3)];
        expect('예금표 글 하나로 맡길 때', [cut[1], rest[1], sum[1]].map(num).join(), [...one, one[0] + one[1]].join()); expect('예금표 글 나눠 맡길 때', [cut[2], rest[2], sum[2]].map(num).join(), [...five, five[0] + five[1]].join()); saysAll('guide-deposit-interest-table.html', '예금표 글 차이', [`이자는 ${krw(five[0] + five[1] - one[0] - one[1])} 차이`]);
        for (const m of [24, 36]) { const a = await n(5e7, m, 3), b = (await DP('deposit', 5e7, m, 3, 'compound')).net; saysAll('guide-deposit-interest-table.html', `예금표 글 월복리 ${m}개월`, [krw(a), krw(b), `${krw(b - a)} 차이`]); } }
      for (const [t, ...cells] of table('guide-savings-monthly-table.html', '목표 금액|1년|2년|3년')) for (const [n, m] of [12, 24, 36].entries()) { const a = num(cells[n]), ok = async x => (await DP('installment', x, m, 3)).mat >= num(t); expect(`적금표 글 목표 ${t} ${m}개월`, `${await ok(a)} ${await ok(a - 100)}`, 'true false'); }
    }
  }
  // ------------------------------------------------------------ 안내 글 4편 (2026-12-21) 본문 숫자
  {
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    const gtext = async g => { await page.goto(BASE + g); return (await page.textContent('main')).replace(/\s+/g, ' '); };
    const has = (txt, label, s) => expect(`${label} 「${s}」 본문에 있음`, txt.includes(s), true);
    // guide-officetel-acquisition.html — 토지·상가 4.6%와 주택 1주택(85㎡ 이하) 가격별, 6억 주택 수별
    let t = await gtext('guide-officetel-acquisition.html');
    await fresh('acquisition-tax.html');
    for (const [p, non, house] of [[1, '4,600,000', '1,100,000'], [2, '9,200,000', '2,200,000'], [3, '13,800,000', '3,300,000'], [5, '23,000,000', '5,500,000'], [6, '27,600,000', '6,600,000'], [7, '32,200,000', '12,859,000'], [10, '46,000,000', '33,000,000'], [15, '69,000,000', '49,500,000']]) {
      await radio('kind', 'nonhouse'); await type('price', String(p * 1e8)); expect(`오피스텔 취득세 글 ${p}억 토지·상가`, await get('out-total'), non); has(t, '오피스텔 취득세 글', krw(non));
      await radio('kind', 'house'); await page.selectOption('#situation', 'one'); expect(`오피스텔 취득세 글 ${p}억 1주택`, await get('out-total'), house); has(t, '오피스텔 취득세 글', `${p}억원${krw(non)}${krw(+non.replace(/,/g, '') - +house.replace(/,/g, ''))}`);
    }
    await type('price', '600000000');
    for (const [sit, want] of [['one', '6,600,000'], ['nonadj2', '6,600,000'], ['adj2', '50,400,000']]) { await page.selectOption('#situation', sit); expect(`오피스텔 취득세 글 6억 주택 ${sit}`, await get('out-total'), want); has(t, '오피스텔 취득세 글', krw(want)); }
    await radio('kind', 'nonhouse'); expect('오피스텔 취득세 글 6억 토지·상가', await get('out-total'), '27,600,000'); has(t, '오피스텔 취득세 글', krw('27,600,000'));
    // 집 살 때 글 (2026-12-27 고침) — 본문 표가 계산기 값과 같은지
    { const E = n => String(Math.round(n * 1e8)), num = async id => Number((await get(id)).replace(/[^0-9]/g, '')), KO = n => krw(n);
      const tax = async (p, sit = 'one', large = false, first = false, hi = false) => { await radio('kind', 'house'); await page.selectOption('#situation', sit); if ((await page.isChecked('#large')) !== large) await toggle('large'); if ((await page.isChecked('#firstHome')) !== first) await toggle('firstHome'); if (first && (await page.isChecked('#first300')) !== hi) await toggle('first300'); await type('price', E(p)); return num('out-total'); };
      await fresh('acquisition-tax.html');
      const T = {}; for (const p of [3, 4, 5, 6, 7, 7.5, 8, 9, 10, 12, 15]) T[p] = await tax(p);
      // guide-second-home-acquisition.html — 조정대상지역 두 번째 집과 1주택의 차이, 분양권 예시(조정 3주택 6억)
      t = await gtext('guide-second-home-acquisition.html'); await fresh('acquisition-tax.html');
      for (const p of [3, 5, 6, 8, 10, 12]) { const a = await tax(p, 'adj2'); has(t, '두 번째 집 글 표', `${p}억원${KO(a)}${KO(a - T[p])}`); }
      has(t, '두 번째 집 글 분양권', KO(await tax(6, 'adj3')));
      // guide-first-home-acquisition.html — 감면 뒤 금액(한도 200만원·300만원), 12억 경계, 85㎡ 초과
      t = await gtext('guide-first-home-acquisition.html'); await fresh('acquisition-tax.html');
      for (const p of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12]) { const a = await tax(p, 'one', false, true), b = await tax(p, 'one', false, true, true); has(t, '생애최초 글 표', `${p}억원${KO(a)}${KO(b)}`); }
      { const over = await tax(12.1, 'one', false, true); has(t, '생애최초 글 12억 경계', `세금 ${KO(over - await tax(12, 'one', false, true))}이 갈립니다. 한도가 300만원이면 ${KO(over - await tax(12, 'one', false, true, true))}이 갈립니다`);
        has(t, '생애최초 글 85㎡ 초과', `한도 200만원으로 5억원 집은 ${KO(await tax(5, 'one', true, true))}, 9억원 집은 ${KO(await tax(9, 'one', true, true))}입니다`);
        has(t, '생애최초 글 3억원', `${KO(await tax(3))}이 ${KO(await tax(3, 'one', false, true))}이나 ${KO(await tax(3, 'one', false, true, true))}이 됩니다`); }
      // guide-acquisition-tax.html — 8억 상황별, 85㎡ 이하·초과
      t = await gtext('guide-acquisition-tax.html'); await fresh('acquisition-tax.html');
      for (const [sits, a, b] of [[['one', 'nonadj2'], 20504000, 22104000], [['adj2', 'nonadj3'], 67200000, 72000000], [['adj3', 'nonadj4', 'corp'], 99200000, 107200000]]) { for (const x of sits) { expect(`취득세 글 8억 ${x}`, await tax(8, x), a); expect(`취득세 글 8억 ${x} 85초과`, await tax(8, x, true), b); } has(t, '취득세 글 8억 표', KO(a) + KO(b)); }
      // guide-acquisition-6-9.html — 1,000만원 차이 표, 0.01%p 계단, 확장비
      t = await gtext('guide-acquisition-6-9.html'); await fresh('acquisition-tax.html');
      for (const [p, lab] of [[6.1, '6억 1,000만원'], [6.5, '6억 5,000만원'], [7, '7억원'], [7.5, '7억 5,000만원'], [8, '8억원'], [8.5, '8억 5,000만원'], [9, '9억원'], [9.1, '9억 1,000만원']]) { const a = await tax(p), b = await tax(p - 0.1); has(t, '6~9억 글 1,000만원 차이', lab + KO(a) + KO(a - b)); }
      for (const [p, rate, lab] of [[7.98740000, '2.32', null], [7.9875, '2.33', null], [8.0024, '2.33', '8억 24만원'], [8.0025, '2.34', '8억 25만원']]) { const a = await tax(p); expect(`6~9억 글 ${p}억 세율`, await get('out-tax-rate'), rate); if (lab) has(t, '6~9억 글 계단', `${lab}${rate}%${KO(a)}`); }
      has(t, '6~9억 글 1만원 차이', KO(await tax(8.0025) - await tax(8.0024))); has(t, '6~9억 글 확장비', KO(await tax(6.05))); has(t, '6~9억 글 확장비 없이', KO(await tax(5.9)));
      // guide-officetel.html — 사는 순서별 취득세
      t = await gtext('guide-officetel.html'); await fresh('acquisition-tax.html');
      { const a2 = await tax(8, 'adj2'), a1 = await tax(8); await radio('kind', 'nonhouse'); await type('price', E(3)); const o = await num('out-total'); has(t, '오피스텔 글 오피스텔 먼저', KO(o) + KO(a2) + KO(o + a2)); has(t, '오피스텔 글 아파트 먼저', KO(o) + KO(a1) + KO(o + a1)); }
      // guide-registration-cost-table.html — 공시가격 비율별 채권 부담, 대출금별로 더 드는 돈
      t = await gtext('guide-registration-cost-table.html');
      const bond = async (p, ratio) => { await fresh('registration-cost.html'); await type('price', E(p)); await type('std', E(p * ratio)); return num('out-bond-cost'); };
      for (const ratio of [0.5, 0.6, 0.7, 0.8]) has(t, '등기비용 표 글 공시가격 비율', `${ratio * 100}%${KO(await bond(6, ratio))}${KO(await bond(9, ratio))}`);
      const cash = async (p, loan, disc) => { await fresh('home-buying-cash.html'); await type('price', E(p)); await type('loan', E(loan)); await page.$eval('#discount', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(disc)); return [await num('out-bank'), await num('out-cost')]; };
      for (const l of [1, 2, 3, 4, 6]) has(t, '등기비용 표 글 대출', `${l}억원${KO((await cash(10, l, 10))[0])}${KO((await cash(10, l, 14))[0])}`);
      // guide-buying-costs.html — 취득세 + 중개보수(부가세 포함) + 채권 + 인지세 절반·수수료, 조건별 합계, 대출을 낄 때
      t = await gtext('guide-buying-costs.html');
      const S = {}; const cols = { tax: [], fee: [], bond: [], stamp: [], sum: [], pct: [] };
      for (const p of [6, 7.5, 9]) { await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', 'sale'); await type('price', E(p)); const fee = await num('out-fee') + await num('out-vat'), b = await bond(p, 0.7), legal = await num('out-legal');
        S[p] = T[p] + fee + legal; cols.tax.push(KO(T[p])); cols.fee.push(KO(fee)); cols.bond.push(KO(b)); cols.stamp.push(KO(legal - b)); cols.sum.push(KO(S[p])); cols.pct.push((S[p] / p / 1e6).toFixed(2) + '%'); }
      for (const [k, v] of Object.entries(cols)) has(t, '집 살 때 드는 돈 글 ' + k, v.join(''));
      await fresh('acquisition-tax.html');
      has(t, '집 살 때 드는 돈 글 생애최초', `(한도 200만원)취득세 200만원 감소${KO(S[6] - T[6] + await tax(6, 'one', false, true))}`); has(t, '집 살 때 드는 돈 글 생애최초 300만원', `(한도 300만원)취득세 300만원 감소${KO(S[6] - T[6] + await tax(6, 'one', false, true, true))}`);
      has(await gtext('guide-first-home-acquisition.html'), '생애최초 글 6억 합계', `${KO(S[6] - 2e6)}(한도가 300만원이면 ${KO(S[6] - 3e6)})이 듭니다`); await fresh('acquisition-tax.html');
      has(t, '집 살 때 드는 돈 글 85㎡ 초과', KO(S[9] - T[9] + await tax(9, 'one', true))); has(t, '집 살 때 드는 돈 글 조정 두 번째', KO(S[6] - T[6] + await tax(6, 'adj2')));
      has(t, '집 살 때 드는 돈 글 3억 대출 10%', KO((await cash(6, 3, 10))[1])); has(t, '집 살 때 드는 돈 글 3억 대출 14%', KO((await cash(6, 3, 14))[1])); expect('집 살 때 드는 돈 글 대출 합계', (await cash(6, 3, 10))[1], S[6] + 405000);
      has(t, '집 살 때 드는 돈 글 첫해 합계', `약 ${Math.round((S[6] + 17186952) / 1e4).toLocaleString('en-US')}만원`);
      has(await gtext('guide-down-payment.html'), '계약금 글 대출 2억원', KO((await cash(5, 2, 14))[1]));
      has(await gtext('guide-self-registration.html'), '셀프등기 글 6억 법정 비용', `${KO(S[6] - 2640000)}(그중 취득세 ${KO(T[6])})`);
      has(await gtext('guide-mixed-use-acquisition.html'), '상가주택 글 첫 문단', '12억원짜리 상가주택에서 주택 부분이 60%라면 취득세는 3,633만 6,000원');
    }
    // guide-conversion-table.html — 보증금 → 월세(시장 전환율 칸)와 법정 상한(기본 기준금리라 금리가 바뀌어도 글이 빌드로 따라감), 월세 → 보증금
    t = await gtext('guide-conversion-table.html');
    await fresh('conversion.html'); await type('deposit', '0');
    for (const [a, r, want] of [[1e7, 3, '25,000'], [1e7, 3.5, '29,167'], [1e7, 4, '33,333'], [1e7, 4.5, '37,500'], [1e7, 5, '41,667'], [1e7, 5.5, '45,833'], [1e7, 6, '50,000'], [1e7, 7, '58,333'], [1e7, 8, '66,667'],
        [1e8, 3, '250,000'], [1e8, 3.5, '291,667'], [1e8, 4, '333,333'], [1e8, 4.5, '375,000'], [1e8, 5, '416,667'], [1e8, 5.5, '458,333'], [1e8, 6, '500,000'], [1e8, 7, '583,333'], [1e8, 8, '666,667'],
        [2e7, 6, '100,000'], [3e7, 6, '150,000'], [5e7, 6, '250,000'], [2e8, 6, '1,000,000']]) {
      await type('jeonse', String(a)); await type('marketRate', String(r));
      expect(`전환율 표 글 ${a / 1e4}만원 ${r}%`, await get('out-market'), want + '원 / 월'); has(t, '전환율 표 글', krw(want));
    }
    for (const a of [1e7, 2e7, 3e7, 5e7, 1e8, 2e8]) { await type('jeonse', String(a)); has(t, '전환율 표 글 법정 상한', krw(await get('out-legal'))); }
    await type('jeonse', '100000000'); await type('deposit', '70000000'); await type('marketRate', '5'); expect('전환율 표 글 1억 → 7,000만원 5%', await get('out-market'), '125,000원 / 월'); has(t, '전환율 표 글', '12만 5,000원');
    await type('jeonse', '300000000'); await type('deposit', '250000000'); has(t, '전환율 표 글 갱신 때 5,000만원', krw(await get('out-legal')));
    await radio('mode', 'm2j'); await type('deposit', '0'); await type('marketRate', '6');
    for (const [m, want] of [[100000, '20,000,000'], [300000, '60,000,000'], [500000, '100,000,000']]) {
      await type('rent', String(m)); expect(`전환율 표 글 월세 ${m / 1e4}만원 → 보증금 6%`, await get('out-market'), want + '원'); has(t, '전환율 표 글', krw(want)); has(t, '전환율 표 글 월세 → 보증금 법정 상한', krw(await get('out-legal')));
    }
    // guide-implied-renewal.html — 새 세입자 계약 중개보수(주택, 부가세 별도)
    t = await gtext('guide-implied-renewal.html');
    await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', 'jeonse');
    for (const [p, want] of [[1e8, '300,000'], [2e8, '600,000'], [3e8, '900,000'], [5e8, '1,500,000']]) { await type('price', String(p)); expect(`묵시적 갱신 글 전세 ${p / 1e8}억 복비`, await get('out-fee'), want); has(t, '묵시적 갱신 글', krw(want)); }
    await radio('deal', 'monthly');
    for (const [d, r, want] of [[1e7, 6e5, '280,000'], [5e7, 1e6, '450,000']]) { await type('deposit', String(d)); await type('rent', String(r)); expect(`묵시적 갱신 글 월세 ${d / 1e4}/${r / 1e4} 복비`, await get('out-fee'), want); has(t, '묵시적 갱신 글', krw(want)); }
    // 생활·금리 글 열네 편(2026-12-27, pages_guides4.py) — 글은 파이썬 식으로 숫자를 만들므로 여기서 계산기(js/loan.js·prepayment.js·savings.js·income-tax.js)와 따로 맞춰 본다
    const tables = async g => { await page.goto(BASE + g); return page.$$eval('main .tbl', ts => ts.map(x => [...x.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())))); };
    const NW = {}; for (const g of ['variable-rate-reset', 'mixed-rate-reset', 'repay-or-deposit', 'overdraft-interest', 'deposit-rate-rise', 'loan-rate-trend', 'base-rate-outlook', 'rate-cut-request', 'loan-overdue-help', 'freelancer-withholding', 'policy-loan-compare', 'small-tenant-priority', 'public-rental-types', 'car-tax-prepay', 'youth-future-savings', 'health-insurance-dependent', 'special-supply', 'land-permit-zone'])
      NW[g] = { tb: await tables(`guide-${g}.html`), t: (await page.textContent('main')).replace(/\s+/g, ' ') };
    const wonR = x => krw(String(Math.round(x))), manR = x => krw(String(Math.round(x / 1e4) * 1e4)), eok = P => krw(String(P));
    await page.goto(BASE + 'loan.html');
    const LS = (P, r, n, k = 0, m = 'annuity') => page.evaluate(([P, r, n, k, m]) => { const s = window.LoanSchedule(P, r, n, 0, m); return { pay: s.rows[0].pay, bal: k ? s.rows[k - 1].balance : P, int: s.totalInterest, y1: s.rows.slice(0, 12).reduce((a, x) => a + x.interest, 0) }; }, [P, r, n, k, m]);
    { const G = NW['variable-rate-reset'], C = (a, b) => (b - a).toFixed(2);   // 오른 폭 = 새 값 − 여섯 달 전 값, 이자만 내는 대출은 원금 × 폭 ÷ 12
      for (const r of G.tb[0]) expect(`변동금리 글 ${r[0]} 오른 폭`, r[3], `+${C(parseFloat(r[1]), parseFloat(r[2]))}%p`);
      for (const [i, r] of G.tb[1].entries()) { expect(`변동금리 글 ${r[0]} 지금 쓰는 값은 앞 표의 새 값`, r[1], G.tb[0][i][2]); expect(`변동금리 글 ${r[0]} 앞으로 폭`, r[2], `+${C(parseFloat(r[1]), 3.74)}%p`); }
      for (const [i, P] of [5e7, 1e8, 2e8, 3e8, 5e8].entries()) expect(`변동금리 글 ${eok(P)} 한 달 이자`, G.tb[2][i].slice(1).join('/'), [0.5, 0.84, 1].map(d => wonR(P * d / 1200)).join('/'));
      const a = await LS(3e8, 4.06, 360, 6), b = await LS(a.bal, 4.90, 354); for (const x of [a.pay, b.pay, b.pay - a.pay]) has(G.t, '변동금리 글 3억 예시', wonR(x)); }
    { const G = NW['mixed-rate-reset'];
      for (const [i, r0] of [2.5, 2.7, 3, 3.5, 4, 4.5].entries()) { const a = await LS(3e8, r0, 360, 60), got = [`${r0}% (${manR(a.pay)})`];
        for (const r1 of [4.5, 5, 5.5]) { const b = await LS(a.bal, r1, 300); const up = Math.round(b.pay / 1e4) - Math.round(a.pay / 1e4); got.push(`${manR(b.pay)} (${up ? '+' + up + '만원' : '그대로'})`); } expect(`혼합형 글 표 ${r0}%`, G.tb[0][i].join('/'), got.join('/')); }
      for (const [i, P] of [1e8, 2e8, 3e8, 5e8].entries()) { const a = await LS(P, 2.7, 360, 60), b = await LS(a.bal, 5, 300); expect(`혼합형 글 ${eok(P)}`, G.tb[1][i].join('/'), [eok(P), manR(a.bal), wonR(a.pay), wonR(b.pay), '+' + wonR(Math.round(b.pay) - Math.round(a.pay))].join('/')); }   // 차이는 화면에 보이는 두 금액의 뺄셈
      const a = await LS(3e8, 2.7, 360, 60), keep = await LS(a.bal, 5, 300), long = await LS(a.bal, 5, 360), cut = await LS(a.bal - 3e7, 5, 300), wait = await LS(a.bal, 5, 288);
      expect('혼합형 글 방법별 월 상환액', G.tb[2].map(r => r[1]).join('/'), [keep.pay, long.pay, cut.pay, a.bal * 5 / 1200].map(wonR).join('/'));
      for (const [i, x] of [keep, long, cut].entries()) has(G.tb[2][i][2], '혼합형 글 총이자', manR(x.int)); has(G.tb[2][3][2], '혼합형 글 이자만 낸 뒤', wonR(wait.pay)); has(G.tb[2][3][2], '혼합형 글 이자만 낼 때 총이자', manR(wait.int + a.bal * 0.05)); }
    { const G = NW['repay-or-deposit'], N = 0.846;
      for (const r of G.tb[0]) { const x = parseFloat(r[0].replace('연 ', '')); expect(`대출 갚기 글 ${r[0]}`, r.slice(1).join('/'), `연 ${(x / N).toFixed(2)}%/${eok(x * 1e5)}`); }
      await page.goto(BASE + 'loan.html');
      const base = await LS(3e8, 5, 360), P0 = 3e8;   // 3억원·연 5%·30년을 막 빌렸을 때 일부를 갚는 경우
      for (const [i, c] of [1e7, 3e7, 5e7].entries()) { const same = await LS(P0 - c, 5, 360), n = Math.ceil(Math.log(base.pay / (base.pay - (P0 - c) * 5 / 1200)) / Math.log(1 + 5 / 1200) - 1e-9), less = 360 - n;
        const it = await page.evaluate(([b, p]) => { let s = 0; while (b > 0.5) { const x = b * 5 / 1200; s += x; b = b + x - p; } return s; }, [P0 - c, base.pay]);
        expect(`대출 갚기 글 일부 상환 ${eok(c)}`, G.tb[2][i].join('/'), [eok(c), `${Math.floor(less / 12)}년 ${less % 12}개월`, manR(base.int - it), wonR(base.pay - same.pay), manR(base.int - same.int)].join('/')); } }
    { const G = NW['overdraft-interest'];
      for (const [i, P] of [5e6, 1e7, 3e7, 5e7, 1e8].entries()) expect(`마이너스통장 글 30일 ${eok(P)}`, G.tb[0][i].slice(1).join('/'), [5.5, 6.5, 7.5].map(r => wonR(P * r / 100 * 30 / 365)).join('/'));
      for (const [i, P] of [1e6, 5e6, 1e7, 3e7].entries()) expect(`마이너스통장 글 며칠 ${eok(P)}`, G.tb[1][i].slice(1).join('/'), [5, 10, 20].map(d => wonR(P * 0.065 * d / 365)).join('/'));
      for (const [i, y] of [1, 3, 5].entries()) { const s = 3e7 * 0.065 * y, c = 3e7 * (Math.pow(1 + 0.065 / 12, 12 * y) - 1); expect(`마이너스통장 글 ${y}년`, G.tb[2][i].slice(1).join('/'), [s, c, c - s].map(wonR).join('/')); } }
    { const G = NW['deposit-rate-rise'];   // 세금은 두 쪽에 같이 붙으므로 세전으로 견준다
      for (const r of G.tb[0]) { const m = parseInt(r[0], 10), brk = parseFloat(r[1].replace('연 ', '')), first = 1 + brk / 100 * m / 12 * 0.846, need = ((1 + 0.026 * 0.846) / first - 1) / 0.846 * 12 / (12 - m) * 100; expect(`예금 다시 넣기 글 ${r[0]}`, Math.abs(parseFloat(r[2].replace('연 ', '')) - need) < 0.006, true); }
      for (const r of G.tb[1]) { const [y, h] = r.slice(0, 2).map(x => parseFloat(x.replace('연 ', '')) / 100), need = ((1 + y * 0.846) / (1 + h / 2 * 0.846) - 1) / 0.846 * 2 * 100; expect(`예금 6개월 두 번 글 ${r[0]}·${r[1]}`, Math.abs(parseFloat(r[2].replace('연 ', '')) - need) < 0.006, true); }
      await fresh('savings.html'); await page.check('input[name="kind"][value="deposit"]', { force: true }); await type('amount', '50000000'); await page.fill('#months', '12'); await page.fill('#rate', '3.6'); has(G.t, '예금 다시 넣기 글 5,000만원 세후 이자', krw(await get('out-net'))); }
    { const G = NW['loan-rate-trend'], R = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'bank_rates.json'), 'utf8')).series, ym = s => s.replace(/(\d+)년 (\d+)월/, (_, y, m) => y + m.padStart(2, '0'));
      for (const [i, k] of ['mortgage', 'mortgage_fixed', 'mortgage_var', 'jeonse', 'credit', 'deposit'].entries()) expect(`대출금리 동향 글 ${G.tb[0][i][0]} = 한국은행 자료`, G.tb[0][i].slice(1, 3).join(' '), ['202511', '202611'].map(m => R[k][m].toFixed(2) + '%').join(' '));
      expect('대출금리 동향 글 달마다 = 한국은행 자료', G.tb[1].every(r => R.mortgage[ym(r[0])].toFixed(2) + '%' === r[1]), true);
      for (const r of G.tb[0]) expect(`대출금리 동향 글 ${r[0]} 폭`, r[3], `+${(parseFloat(r[2]) - parseFloat(r[1])).toFixed(2)}%p`);
      await page.goto(BASE + 'loan.html'); for (const r of G.tb[1]) expect(`대출금리 동향 글 ${r[0]}`, r[2], wonR((await LS(3e8, parseFloat(r[1]), 360)).pay)); }
    { const G = NW['base-rate-outlook'], now = parseFloat(/지금 기준금리는 연 ([\d.]+)%/.exec(G.t)[1]), conv = (await gtext('guide-conversion.html')).match(/지금 기준금리[^%]*?([\d.]+)%/);
      expect('전망 글의 지금 기준금리가 다른 글과 같음(금통위 뒤 OUTLOOK_BASE와 표를 고칠 것)', String(now), conv ? String(parseFloat(conv[1])) : '못 읽음');
      await page.goto(BASE + 'loan.html'); const b = (await LS(3e8, 5, 360)).pay;
      for (const r of G.tb[2]) { const v = parseFloat(r[0]), p = (await LS(3e8, 5 + v - now, 360)).pay, d = p - b; expect(`전망 글 ${r[0]}`, r.slice(1).join('/'), [wonR(p), Math.round(d) === 0 ? '그대로' : (d > 0 ? '+' : '−') + wonR(Math.abs(d)), (v + 2).toFixed(2) + '%'].join('/')); } }
    { const G = NW['rate-cut-request']; for (const [i, P] of [1e7, 3e7, 5e7, 1e8, 3e8].entries()) expect(`금리인하요구권 글 ${eok(P)}`, G.tb[0][i].slice(1).join('/'), [0.1, 0.3, 0.5].map(d => wonR(P * d / 100)).join('/')); }
    { const G = NW['loan-overdue-help'], p = (await LS(3e8, 5, 360)).pay; has(G.t, '연체 글 월 상환액', wonR(p)); expect('연체 글 30일 이자', G.tb[0].map(r => r[2]).join('/'), [p, 2 * p, 3e8].map(x => wonR(x * 0.08 * 30 / 365)).join('/') + `(원래 이자 ${wonR(3e8 * 0.05 * 30 / 365)} 포함)`); }
    { const G = NW['policy-loan-compare']; for (const r of G.tb[1]) expect(`정책대출 글 ${r[0]}`, r[1], wonR((await LS(2e8, parseFloat(r[0].replace('연 ', '')), 360)).pay)); has(G.t, '정책대출 글 서울 3억 5천', '1억 9,000만원'); }
    { const G = NW['freelancer-withholding'];
      for (const [i, P] of [5e5, 1e6, 2e6, 3e6, 5e6].entries()) expect(`2.2% 글 ${eok(P)}`, G.tb[0][i].join('/'), [eok(P), wonR(P * 0.967), wonR(P * 0.978), wonR(P * 0.011)].join('/'));
      await fresh('income-tax.html'); await page.evaluate(() => document.querySelectorAll('main details').forEach(d => { d.open = true; }));   // 계산기의 기납부세액 칸은 지방소득세를 뺀 금액(수입의 3%·2%)
      for (const [i, R] of [1e7, 2e7, 3e7, 4e7, 5e7].entries()) { await type('revenue', String(R)); const tax = krw(String(Number((await get('out-tax')).replace(/,/g, '')) + Number((await get('out-local')).replace(/,/g, '')))); expect(`2.2% 글 1년 세금 ${eok(R)}`, G.tb[2][i][1], tax);
        for (const [c, w] of [[2, 0.03], [3, 0.02]]) { await type('paid', String(R * w)); expect(`2.2% 글 5월 ${eok(R)} ${w * 100}%`, G.tb[2][i][c].replace(/^(환급|더 냄) /, ''), krw(await get('out-total'))); } } }
    { const G = NW['small-tenant-priority'], num = x => { const m = /(?:(\d+)억)?\s*(?:([\d,]+)만)?원/.exec(x); return (Number(m[1] || 0) * 1e4 + Number((m[2] || '0').replace(/,/g, ''))); };
      // 앞 표(지금)와 날짜 표 첫 줄이 같고, 구간이 하루도 비지 않고 이어지며, 금액은 뒤로 갈수록 줄거나 같다
      expect('최우선변제 글 지금 표 = 날짜 표 첫 줄', G.tb[0].map(r => `${r[1]} 이하 / ${r[2]}`).join('|'), [...G.tb[1][0].slice(1), ...G.tb[2][0].slice(1)].join('|'));
      const day = s => { const [y, m, d] = s.trim().split('.').map(Number); return Date.UTC(y, m - 1, d) / 864e5; }, sp = G.tb[1].map(r => r[0].split('~'));
      expect('최우선변제 글 날짜가 이어짐', sp.slice(1).every((x, i) => day(x[1]) + 1 === day(sp[i][0])), true); expect('최우선변제 글 두 표의 날짜가 같음', G.tb[1].map(r => r[0]).join() === G.tb[2].map(r => r[0]).join(), true);
      expect('최우선변제 글 금액이 줄어드는 순서', [G.tb[1], G.tb[2]].every(tb => [1, 2].every(c => tb.slice(1).every((r, i) => [0, 1].every(k => num(r[c].split('/')[k]) <= num(tb[i][c].split('/')[k]))))), true);
      const term = await gtext('term-choeuseonbyeonje.html'); for (const r of G.tb[0].slice(0, 2)) for (const x of [r[1], r[2]]) expect(`최우선변제 용어 쪽에도 ${x}`, term.includes(x.replace(/원$/, '')), true);
      for (const r of G.tb[4]) expect(`최우선변제 배당 예시 ${r[0]}`, num(r[2]) + num(r[3]) + 100, 24600); }
    { const G = NW['public-rental-types'], AVG = [3813363, 5866270, 8168429, 8802202]; for (const [i, a] of AVG.entries()) expect(`공공임대 글 ${i + 1}인 소득`, G.tb[1][i].slice(1).join('/'), [50, 70, 100].map(p => wonR(Math.floor(a * (p + (i === 0 ? 20 : i === 1 ? 10 : 0)) / 100 + 0.5))).join('/')); has(await gtext('guide-lh-rental.html'), 'LH 임대 글과 국민임대 1인 소득이 같음', '343만 2,027원');
      const MID = [2564238, 4199292]; for (const [n, x] of [['1인 170%', MID[0] * 1.7], ['2인 160%', MID[1] * 1.6], ['2인 맞벌이 190%', MID[1] * 1.9]]) has(G.t, `공공임대 글 중위소득 ${n}`, wonR(x)); }
    { const G = NW['car-tax-prepay'], f10 = x => Math.floor(x / 10 + 1e-7) * 10, tax = (cc, age = 1) => { const m = f10(cc * (cc <= 1000 ? 80 : cc <= 1600 ? 140 : 200) * (1 - Math.min(Math.max(age - 2, 0), 10) * 0.05)), k = m - f10(m * 334 / 365 * 0.05); return [m + f10(m * 0.3), k + f10(k * 0.3)]; };
      for (const [i, cc] of [998, 1598, 1998, 2497, 3342].entries()) { const [a, b] = tax(cc); expect(`자동차세 글 ${cc}cc`, G.tb[0][i].slice(1).join('/'), [a, b, a - b].map(wonR).join('/')); }
      for (const [i, y] of [1, 3, 5, 7, 10, 12].entries()) { const [a, b] = tax(1998, y); expect(`자동차세 글 차 나이 ${y}`, G.tb[1][i].slice(1).join('/'), [a, b, a - b].map(wonR).join('/')); }
      { const m = 998 * 80, h = m - f10(m / 2 * 0.05), j = h + f10(h * 0.3); has(G.t, '자동차세 글 경차 6월에 1년치', `6월에 약 ${wonR(j)}을`); has(G.t, '자동차세 글 경차 1월 차이', `약 ${wonR(j - tax(998)[1])}입니다`); }
      expect('자동차세 글 달마다 비율', G.tb[2].map(r => r[2]).join('/'), [334 / 365, 275 / 365, 1 / 2, 92 / 184 / 2].map(x => (x * 5).toFixed(2) + '%').join('/')); }
    // 이번 달 청약(2027-01-01, pages_guides6.py) — 날짜·세대수·날수를 자료(tools/data/month_subs.json)에서 따로 셈해 맞춘다
    { const M = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'month_subs.json'), 'utf8')), A = M.rows.filter(r => r.src === 'apt'), P = A.filter(r => r.kind === '민영'), T = await tables('guide-subscription-this-month.html'), t = (await page.textContent('main')).replace(/\s+/g, ' ');
      const md = s => `${+s.slice(5, 7)}월 ${+s.slice(8)}일`, sp = ([a, b]) => a === b ? md(a) : a.slice(0, 7) === b.slice(0, 7) ? `${md(a)}~${+b.slice(8)}일` : `${md(a)}~${md(b)}`, gap = r => Math.round((Date.parse(r.contract[0]) - Date.parse(r.winner)) / 864e5);
      has(t, '이번 달 청약 글 건수와 세대수', `${A.length}건, ${A.reduce((n, r) => n + r.units, 0).toLocaleString('en-US')}세대`);
      expect('이번 달 청약 글 민영 표', T[0].map(r => r.slice(1).join('/')).join(' | '), P.map(r => [r.special ? sp(r.special) : '없음', r.r1.local[0] === r.r1.etc[0] ? sp(r.r1.local) : `해당지역 ${md(r.r1.local[0])}, 기타지역 ${md(r.r1.etc[0])}`, sp(r.r2.local)].join('/')).join(' | '));
      const by = {}; for (const r of P) (by[r.winner] = by[r.winner] || []).push(r.name.slice(0, 2)); const D = Object.keys(by).filter(k => by[k].length > 1).sort();
      expect('이번 달 청약 글 발표일이 겹치는 날', T[1].map(r => r[0] + ':' + r[1].split(', ').map(x => x.slice(0, 2)).sort().join(',')).join('/'), D.map(k => md(k) + ':' + by[k].sort().join(',')).join('/'));
      const W = A.concat(M.rows.filter(r => r.src === 'remndr'));
      expect('이번 달 청약 글 발표부터 계약까지', T[3].map(r => r.slice(1).join('/')).sort().join(' | '), W.map(r => [md(r.winner), md(r.contract[0]), gap(r) + '일'].join('/')).sort().join(' | '));
      const first = P.map(r => Math.round((Date.parse(r.rcpt[0]) - Date.parse(r.notice)) / 864e5)); has(t, '이번 달 청약 글 공고부터 접수까지', `짧으면 ${Math.min(...first)}일, 길면 ${Math.max(...first)}일`);
      expect('이번 달 청약 글 투기과열지구 다섯 곳', P.filter(r => (r.flags || []).includes('투기과열지구')).length, 5);
      expect('이번 달 청약 글 LH 임대', T[5].map(r => r[2]).join('/'), M.rows.filter(r => r.src === 'lh06').map(r => sp(r.rcpt)).join('/')); }
    // 생활 글 네 편(2026-12-29, pages_guides5.py)
    { const num = s => { const m = /(?:([\d,]+)억)?\s*(?:([\d,]+)만)?\s*([\d,]+)?원/.exec(s) || [], n = x => Number((x || '0').replace(/,/g, '')); return n(m[1]) * 1e8 + n(m[2]) * 1e4 + n(m[3]); }, G = NW['youth-future-savings'], k = 36 * 37 / 2 / 1200, tot = (m, r, g) => m * 36 * (1 + g / 100) + m * r * k + m * g / 100 * 5 * k, man = x => Math.round(x / 1e4).toLocaleString('en-US') + '만원';
      for (const [i, m] of [1e5, 2e5, 3e5, 4e5, 5e5].entries()) expect(`청년미래적금 글 월 ${m / 1e4}만원`, G.tb[1][i].slice(1).join('/'), [tot(m, 7, 6), tot(m, 7, 15), tot(m, 7, 25)].map(man).join('/'));
      for (const [i, g] of [0, 6, 15, 25].entries()) expect(`청년미래적금 글 기여금 ${g}%`, num(G.tb[2][i][3]), Math.round(tot(5e5, 7, g)));
      for (const [i, r] of [5, 6, 7, 8].entries()) expect(`청년미래적금 글 금리 ${r}%`, num(G.tb[3][i][2]), Math.round(tot(5e5, r, 6)));
      has(G.t, '청년미래적금 글 정부 예시와 같음', '일반형 6%는 2,138만원, 우대형 12%는 2,255만원');
      await fresh('savings.html'); for (const [k2, v] of [['amount', 500000], ['months', 36], ['rate', 3.5]]) await page.fill('#' + k2, String(v)); has(G.t, '청년미래적금 글 보통 적금 3.5%', krw((await get('out-maturity')).replace(/원$/, ''))); }
    { const num = s => { const m = /(?:([\d,]+)억)?\s*(?:([\d,]+)만)?\s*([\d,]+)?원/.exec(s) || [], n = x => Number((x || '0').replace(/,/g, '')); return n(m[1]) * 1e8 + n(m[2]) * 1e4 + n(m[3]); }, dig = v => Number(String(v).replace(/[^\d]/g, '')), G = NW['health-insurance-dependent'], f10 = x => Math.floor(x / 10 + 1e-7) * 10, PT = { 2: 439, 3: 586, 4: 681, 5.4: 785 };
      for (const [i, m] of [33, 34, 50, 83, 84, 100].entries()) { const y = m * 12e4; expect(`피부양자 글 월세 ${m}만원`, G.tb[1][i].slice(1).map(num).join('/'), [y, Math.max(0, y * 0.5 - 2e6), Math.max(0, Math.round(y * 0.4) - 4e6)].join('/')); }
      const one = v => page.$eval('#oneHome', (e, v) => { e.checked = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
      await page.goto(BASE + 'property-tax.html'); for (const [i, b] of [[0, 5.4e8], [1, 9e8]]) { await page.fill('#price', String(num(G.tb[2][i][1]))); await one(true); expect(`피부양자 글 1주택 과세표준 ${b}`, dig(await get('out-base')), b); await page.fill('#price', String(num(G.tb[2][i][2]))); await one(false); expect(`피부양자 글 그 밖의 집 과세표준 ${b}`, dig(await get('out-base')), b); }
      for (const [i, b] of [2, 3, 4, 5.4].entries()) { const v = f10(PT[b] * 211.5); expect(`피부양자 글 보험료 과세표준 ${b}억`, G.tb[3][i + 1].slice(1).map(num).join('/'), [v, v + f10(v * 0.9994 / 7.19)].join('/')); }
      has(G.t, '피부양자 글 연금 보험료', wonR(f10(21e6 / 2 / 12 * 0.0719))); has(G.t, '피부양자 글 1년 재산 몫', wonR(f10(586 * 211.5) * 12)); }
    { const num = s => { const m = /(?:([\d,]+)억)?\s*(?:([\d,]+)만)?\s*([\d,]+)?원/.exec(s) || [], n = x => Number((x || '0').replace(/,/g, '')); return n(m[1]) * 1e8 + n(m[2]) * 1e4 + n(m[3]); }, G = NW['special-supply']; for (const [i, p] of [100, 120, 130, 140, 160].entries()) expect(`특별공급 글 소득 ${p}%`, G.tb[2][i].slice(1).map(num).join('/'), [7533763, 8802202].map(a => Math.floor(a * p / 100 + 0.5)).join('/')); }
    { const num = s => { const m = /(?:([\d,]+)억)?\s*(?:([\d,]+)만)?\s*([\d,]+)?원/.exec(s) || [], n = x => Number((x || '0').replace(/,/g, '')); return n(m[1]) * 1e8 + n(m[2]) * 1e4 + n(m[3]); }, G = NW['land-permit-zone']; expect('토지거래허가 글 이행강제금', G.tb[3].map(r => num(r[2])).join('/'), [10, 7, 5].map(p => 12e6 * p).join('/'));
      await fresh('home-buying-cash.html'); await page.fill('#price', '1200000000'); await page.fill('#loan', '480000000'); has(G.t, '토지거래허가 글 필요한 내 돈', krw((await get('out-total')).replace(/원$/, ''))); has(G.t, '토지거래허가 글 허가 뒤 마련할 돈', krw((await get('out-rest')).replace(/원$/, ''))); has(G.t, '토지거래허가 글 취득세', krw((await get('out-acq')).replace(/원$/, ''))); }
    // 계산기 설명에 넣은 예시 표(2026-12-27) — 그 계산기에 같은 값을 넣어 대조
    { const put = async o => { for (const [k, v] of Object.entries(o)) await page.fill('#' + k, String(v)); }, g = async (...ids) => { const o = []; for (const i of ids) o.push(krw((await get(i)).replace(/원$/, ''))); return o; };
      const tb = id => page.$$eval(`#${id} tbody tr`, rs => rs.map(r => [...r.children].map(c => c.textContent.trim())));
      await fresh('loan.html'); { const T = await tb('method-table'); for (const [i, m] of ['annuity', 'principal', 'bullet'].entries()) expect(`대출이자 설명 ${T[i][0]}`, T[i].slice(1).join('/'), (await page.evaluate(m => { const s = window.LoanSchedule(3e8, 4, 360, 0, m); return [s.rows[0].pay, s.rows[359].pay, s.totalInterest]; }, m)).map(wonR).join('/'));
        const t = await gtext('loan.html'); for (const k of [12, 36]) { const [a, b] = await page.evaluate(k => { const s = window.LoanSchedule(3e8, 4, 360, k, 'annuity'); return [s.rows[k].pay, s.totalInterest]; }, k); has(t, `대출이자 설명 거치 ${k}개월`, wonR(a)); has(t, `대출이자 설명 거치 ${k}개월 총이자`, wonR(b)); }
        expect('대출이자 설명 원금균등이 적어지는 달', await page.evaluate(() => { const a = window.LoanSchedule(3e8, 4, 360, 0, 'annuity').rows, p = window.LoanSchedule(3e8, 4, 360, 0, 'principal').rows; return p.findIndex((r, i) => r.pay < a[i].pay) + 1; }), 146); }
      await fresh('rate-compare.html'); { const T = await tb('be-table'); for (const [i, y] of [3, 5, 10, 20, 30].entries()) { await put({ principal: 3e8, years: y, fixedRate: 4.2, varRate: 3.8, varChange: 0 }); expect(`금리 비교 설명 ${y}년`, T[i].slice(1).join('/'), `${krw(await get('out-big'))}/${await get('out-be')}`); }
        await put({ principal: 3e8, years: 30, fixedRate: 4.6, varRate: 4.9, varChange: 0 }); const t = await gtext('rate-compare.html'); has(t, '금리 비교 설명 변동이 높을 때', '1,952만 8,941원'); }
      await fresh('rate-compare.html'); await put({ principal: 3e8, years: 30, fixedRate: 4.6, varRate: 4.9, varChange: 0 }); expect('금리 비교 변동이 높을 때', `${await get('out-big')} ${(await get('out-be')).replace('−', '-')}`, '19,528,941 -0.03%p');
      await fresh('buy-vs-rent.html'); { const T = await tb('growth-table'); for (const [i, r] of [-3, 0, 2, 3].entries()) { await put({ price: 8e8, loan: 4e8, loanRate: 4, acqRate: 2.56, buyFee: 0.4, propTax: 0.15, growth: r, jeonse: 5e8, jLoan: 2e8, jRate: 3.5, jFee: 0.3, years: 5, opp: 3 }); expect(`매매 vs 전세 설명 ${r}%`, T[i].slice(1).join('/'), (await g('out-buy-total', 'out-j-total')).join('/')); }
        has(await page.textContent('main'), '매매 vs 전세 설명 손익분기', `해마다 ${(await get('out-be')).replace('+', '')}`); }
      await fresh('parental-leave.html'); { const T = await tb('wage-table'); for (const [i, w] of [2e6, 2.5e6, 3e6, 4.5e6].entries()) { const o = []; for (const [m, six] of [[12, false], [6, true]]) { await put({ wage: w, months: m }); await setChk('sixsix', six); o.push(...await g('out-total')); } expect(`육아휴직 설명 통상임금 ${w / 1e4}만원`, T[i].slice(1).join('/'), o.join('/')); }
        has(await page.textContent('main'), '육아휴직 설명 통상임금 예시', `250 + 20 + ${360 / 12} = ${250 + 20 + 360 / 12}만원`); }
      await fresh('severance.html'); { const T = await tb('sev-table'); for (const [i, y] of [2025, 2023, 2021, 2016, 2006].entries()) { await put({ join: `${y}-12-01`, leave: '2026-12-01', monthly: 3000000 }); const net = await page.evaluate(() => [...document.querySelectorAll('.tbl tr.total td')].map(x => x.textContent.trim()).find(x => /원$/.test(x))); expect(`퇴직금 설명 ${T[i][0]}`, T[i].slice(1).join('/'), [krw(await get('out-sev')), krw(net.replace(/원$/, ''))].join('/')); } }
      await fresh('prepayment.html'); { const T = await tb('fee-table'); for (const [i, d] of ['2027-01-15', '2028-01-15', '2028-07-15', '2029-01-15'].entries()) { const o = []; for (const r of [0.6, 1.2]) { await put({ amount: 1e8, feeRate: r, period: 36, start: '2026-01-15', pay: d }); o.push(krw(await get('out-fee')).replace(/^원$/, '0원')); } expect(`중도상환 설명 ${T[i][0]}`, T[i].slice(1).join('/'), o.join('/')); } }
      await fresh('conversion.html'); { await put({ jeonse: 3e8, deposit: 1e8 }); has(await page.textContent('main'), '전환율 설명 월세 상한', `한 달 ${await get('out-big')}원까지`); }
      await fresh('renewal.html'); { await put({ start: '2024-07-01', deposit: 5e7, rent: 6e5 }); const t = await gtext('renewal.html'); await fresh('renewal.html'); await put({ start: '2024-07-01', deposit: 5e7, rent: 6e5 }); expect('갱신 설명 5,000/60', `${await get('out-dep-cap')}/${await get('out-rent-cap')}/${await get('out-end')}/${await get('out-wstart')}/${await get('out-wend')}`, '52,500,000/630,000/2026-07-01/2026-01-01/2026-04-30'); for (const x of ['5,250만원', '63만원', '3억 1,500만원', '2026년 1월 1일부터 4월 30일']) has(t, '갱신 설명', x); }
      await fresh('fee.html'); { const T = await tb('edge-table'), set = async (d, v) => { await radio('kind', 'house'); await radio('deal', d); await page.fill('#price', String(v)); return krw(await get('out-fee')); }; for (const [i, [d, lo, hi]] of [['sale', 89e7, 9e8], ['sale', 119e7, 12e8], ['sale', 149e7, 15e8], ['jeonse', 59e7, 6e8], ['jeonse', 119e7, 12e8]].entries()) expect(`중개보수 설명 ${T[i][0]}`, T[i].slice(1).join('/'), `${krw(String(lo))}이면 ${await set(d, lo)}/${await set(d, hi)}`);
        await radio('deal', 'monthly'); for (const [d, r, w] of [[1e7, 6e5, '280,000'], [5e6, 4e5, '165,000']]) { await put({ deposit: d, rent: r }); expect(`중개보수 설명 월세 ${d / 1e4}/${r / 1e4}`, await get('out-fee'), w); } }
      await fresh('jeonse-fraud-check.html'); { const pts = await page.$$eval('.risk-item input[data-weight]', es => es.map(e => e.getAttribute('data-weight') + '점')); expect('전세 사기 점수표', (await tb('risk-points')).slice(2).map(r => r[1]).join(), pts.join()); }
      await fresh('area.html'); for (const r of await tb('size-table')) { const m = parseFloat(r[0]); expect(`평수 표 ${r[0]}`, r[1], `${(m * 121 / 400).toFixed(1)}평`); }
      // 가점 계산기: 만 19세 전 가입 기간은 2023년까지 2년, 2024년 이후를 더해 5년까지
      for (const [birth, acc, notice, pt, note] of [['1996-03-10', '2006-05-10', '2026-12-01', '15', '만 19세 전 기간 8년 10개월 가운데 2년만'], ['1996-03-10', '2014-03-10', '2026-12-01', '14', ''], ['2008-06-01', '2018-06-01', '2026-12-01', '6', '가운데 4년 11개월만']]) { await fresh('subscription.html'); await put({ birth, account: acc, notice }); const n = await get('note-account'); console.log('   가점', birth, acc, await get('out-account'), n); expect(`가점 미성년 ${acc}`, await get('out-account'), pt); if (note) expect(`가점 미성년 안내 ${acc}`, n.includes(note), true); else expect(`가점 미성년 안내 없음 ${acc}`, n.includes('만 19세 전'), false); } }
    // 전세·월세 글(2026-12-27 고침) — 기준금리를 쓰는 글 두 편은 지금 기준금리로 빌드가 계산한 값을 계산기와 대조. 금리가 바뀌어도 그대로 돌아간다
    {
      const NB = s => Number(String(s).replace(/[^\d]/g, '')), BR = Number(/BASE_RATE_DEFAULT = ([\d.]+)/.exec(fs.readFileSync(path.join(ROOT, 'js/conversion.js'), 'utf8'))[1]), cv = Math.min(10, BR + 2);
      const manF = v => krw(Math.floor(v / 1e4) * 1e4), about = v => (Math.abs(v / 1e4 - Math.round(v / 1e4)) < 1e-6 ? '' : '약 ') + manF(v + 1e-3), meta = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/name="description" content="(.*?)"/) || [])[1] || '';
      const capR = (cap, d) => Math.floor((cap - d) * cv / 1200 + 1e-6);   // 보증금 d를 남길 때 상한까지 붙일 수 있는 월세
      let g = await gtext('guide-renewal-rent-increase.html'); const L = '갱신 5% 글';
      await fresh('renewal.html'); await page.fill('#start', '2025-03-01'); await page.fill('#months', '24'); expect(`${L} 계산기 기본 기준금리`, Number(await page.inputValue('#baseRate')), BR);
      const eq = async (d, r) => { await type('deposit', String(d)); await type('rent', String(r)); return [NB(await get('out-equiv')), NB(await get('out-equiv-cap'))]; };
      has(g, L, `지금 기준금리 ${BR.toFixed(2)}%`); has(g, L, `에서는 ${cv}%입니다`);
      const capA = (await eq(3e8, 0))[1]; expect(`${L} 전세 3억 상한`, capA, 315000000);
      for (const d of [3e8, 2.5e8, 2e8, 1e8]) { const r = capR(capA, d), sw = Math.round((3e8 - d) * cv / 1200);
        has(g, `${L} 반전세 표`, `${krw(d)}${sw ? krw(sw) : '0원'}${krw(r)}`); expect(`${L} 전세 3억 → ${d / 1e8}억/${r} 상한 안, 1원 더하면 초과`, `${(await eq(d, r))[0] <= capA}/${(await eq(d, r + 1))[0] > capA}`, 'true/true'); }
      const [eB, cB] = await eq(2e8, 5e5); has(g, L, `÷ ${cv}% = ${about(2e8 + 5e5 * 1200 / cv)}이고, 갱신 상한은 5%를 더한 ${about((2e8 + 5e5 * 1200 / cv) * 1.05)}입니다`); expect(`${L} 2억/50만 상한 = 환산 × 1.05`, Math.abs(cB - eB * 1.05) < 2, true);
      const exact = (2e8 + 5e5 * 1200 / cv) * 1.05, short = v => krw(v).replace(/원$/, '');
      for (const [d, r] of [[2.1e8, 525000], [2e8, capR(exact, 2e8)], [2e8, (Math.floor(capR(exact, 2e8) / 1e4) + 1) * 1e4], [1e8, capR(exact, 1e8)], [1e8, (Math.floor(capR(exact, 1e8) / 1e4) + 1) * 1e4]]) {
        const e = d + r * 1200 / cv, v = Math.abs(e - exact) < 1e-3 ? '상한과 같음' : e < exact ? '상한 안' : '초과'; expect(`${L} 계산기 환산 ${d}/${r}`, Math.abs((await eq(d, r))[0] - e) <= 1, true);
        has(g, `${L} 판정 표`, `${short(d)} / ${short(r)}${about(e).replace(/원$/, '')}${v}`); }
      const eC = 5e7 + 6e5 * 1200 / cv; has(g, L, `환산 보증금은 ${about(eC)}이고 갱신 상한은 ${about(eC * 1.05)}입니다`); has(g, L, `월세만 올린다면 월 ${krw(capR(eC * 1.05, 5e7))}까지`);
      for (const b of [BR - 0.25, BR, BR + 0.25]) { const c = Math.min(10, b + 2), x = (2e8 + 5e5 * 1200 / c) * 1.05; await page.fill('#baseRate', String(b)); expect(`${L} 기준금리 ${b} 상한`, Math.abs((await eq(2e8, 5e5))[1] - x) <= 2, true);
        has(g, `${L} 기준금리 표`, `${b.toFixed(2)}%${b === BR ? ' (지금)' : ''}${about(x)}${krw(Math.floor((x - 2e8) * c / 1200 + 1e-6))}`); }
      { const m = meta('guide-renewal-rent-increase.html'); for (const w of [`전환율 ${cv}%`, krw(capR(capA, 3e8)), krw(capR(exact, 2e8))]) has(m, `${L} 검색 설명`, w); }
      // guide-conversion.html
      g = await gtext('guide-conversion.html'); const C = '전환율 글'; await fresh('conversion.html'); await type('jeonse', '300000000'); await type('marketRate', '6');
      expect(`${C} 계산기 기본 기준금리`, Number(await page.inputValue('#baseRate')), BR);
      for (const d of [2.5e8, 2e8, 1e8, 0]) { await type('deposit', String(d)); has(g, `${C} 표`, `${d ? krw(d) : '0원'}${await get('out-big')}원${NB(await get('out-market')).toLocaleString('en-US')}원`); }
      await type('deposit', '100000000'); const now = NB(await get('out-big')); has(g, C, `한 달에 ${krw(now)}입니다`); has(meta('guide-conversion.html'), `${C} 검색 설명`, krw(now));
      has(g, C, `법정 상한보다 ${krw(Math.abs(1000000 - now))}`); has(g, C, `상한 ${krw(now)}`); has(g, C, `월 ${krw(capR(capA, 1e8))}까지가 상한`);
      for (const b of [BR - 0.25, BR, BR + 0.25]) { await page.fill('#baseRate', String(b)); has(g, `${C} 기준금리 표`, `${b.toFixed(2)}%${b === BR ? ' (지금)' : ''}${Math.min(10, b + 2)}%${await get('out-big')}원`); }
      await page.fill('#baseRate', String(BR)); await radio('mode', 'm2j'); await type('rent', '900000'); has(g, `${C} 월세 → 전세`, `전세 ${krw(NB(await get('out-big')))}`); has(g, `${C} 월세 → 전세 6%`, `전세 ${krw(NB(await get('out-market')))}`);
      // guide-brokerage.html — 한쪽 상한·부가세, 계약금 포기 예시, 새 계약 기준 금액
      g = await gtext('guide-brokerage.html'); await fresh('fee.html'); await type('price', '600000000'); const B6 = [NB(await get('out-fee')), NB(await get('out-vat'))]; expect('복비 글 6억 매매·부가세', B6.join('/'), '2400000/240000');
      for (const v of [B6[0], B6[0] + B6[1], 3000000 - B6[0] - B6[1]]) has(g, '복비 글 상한 넘는 요구', krw(v));
      await radio('deal', 'jeonse'); await type('price', '300000000'); { const f = NB(await get('out-fee')), v = NB(await get('out-vat')); has(g, '복비 글 양쪽 합계', krw(f * 2)); has(g, '복비 글 마음을 바꿨을 때', `상한 ${krw(f)}에 부가세 ${krw(v)}까지 청구받으면 모두 ${krw(3e7 + f + v)}`); }
      await type('price', '350000000'); has(g, '복비 글 새 계약 기준', `상한은 ${krw(NB(await get('out-fee')))}`);
      expect('복비 글 표는 복비 표 글에만', g.includes('356만원') || g.includes('450만원'), false);
      // guide-brokerage-table.html — 표에 없는 금액 어림
      g = await gtext('guide-brokerage-table.html'); await fresh('fee.html'); await radio('deal', 'jeonse'); await type('price', '250000000'); has(g, '복비 표 글 어림', `2억 5,000만원 전세는 ${krw(NB(await get('out-fee')))}`); await radio('deal', 'sale'); await type('price', '650000000'); has(g, '복비 표 글 어림', `더한 ${krw(NB(await get('out-fee')))}`);
      await radio('deal', 'monthly'); await type('deposit', '50000000'); await type('rent', '900000'); has(g, '복비 표 글 어림', `${krw(NB(await get('out-base')))}이 되어 상한이 45만원에서 ${krw(NB(await get('out-fee')))}`);
      // 월세 세액공제와 지방소득세(세 글이 같은 방식): 총급여 5,000만원 17%, 7,000만원 15%
      const tc = async (sal, r) => { await fresh('rent-tax-credit.html'); for (const c of ['homeless', 'housing', 'moved']) await setChk(c, true); await page.fill('#months', '12'); await type('income', String(sal)); await type('rent', String(r)); return NB(await get('out-credit')); };
      g = await gtext('guide-jeonse-vs-monthly.html'); { const a = await tc(5e7, 6e5), b = await tc(7e7, 6e5); has(g, '전세 월세 비교 글', `세액공제가 ${krw(a)}이고, 함께 줄어드는 지방소득세까지 더하면 ${krw(Math.round(a * 1.1))}입니다. 한 달로 나누면 ${krw(Math.round(a * 1.1 / 12))}`); has(g, '전세 월세 비교 글', `세액공제 ${krw(b)}, 지방소득세까지 ${krw(Math.round(b * 1.1))}`); has(g, '전세 월세 비교 글', `월세 ${krw(Math.round(6e5 - a * 1.1 / 12))}으로 다시 넣으면`); }
      for (const w of ['연 3%60만원75만원', '연 4%76만 6,667원76만 6,667원', '연 5%93만 3,333원78만 3,333원', '월세 63만 7,800원', '15만원에서 3만 7,800원']) has(g, '전세 월세 비교 글', w);
      g = await gtext('guide-deposit-vs-rent.html'); { const a = await tc(5e7, 7e5), b = await tc(5e7, 5.5e5), save = 150000 - (a - b) * 1.1 / 12; has(g, '보증금 월세 글 세액공제', `1년 세액공제${krw(a)}${krw(b)}지방소득세까지 더하면${krw(Math.round(a * 1.1))}${krw(Math.round(b * 1.1))}한 달로 나누면${krw(Math.round(a * 1.1 / 12))}${krw(Math.round(b * 1.1 / 12))}`);
        has(g, '보증금 월세 글', `${krw(save)} × 12 ÷ 4,000만원 = 약 ${(save * 12 / 4e7 * 100).toFixed(1)}%`); has(g, '보증금 월세 글', `5만원에서 ${krw(save - 1e5)}으로`); expect('보증금 월세 글 15% 경계', ((150000 * (1 - 0.165)) * 12 / 4e7 * 100).toFixed(1), '3.8'); expect('보증금 월세 글 5만원 ÷ 0.813', Math.round(50000 / 0.813 / 100) * 100, 61500); }
      await fresh('conversion.html'); await type('deposit', '0'); for (const a of [1e7, 2e7, 4e7]) { const v = []; await type('jeonse', String(a)); for (const r of ['3', '4.5', '5.5']) { await type('marketRate', r); v.push(krw(NB(await get('out-market')))); } has(g, '보증금 월세 글 깎을 금액 표', krw(a) + v.join('')); }
      // guide-jeonse-loan-interest.html — 표가 계산기와 같은지 글에서, 대출 비율별 한 달 비용, 날수 이자
      g = await gtext('guide-jeonse-loan-interest.html'); const J = '전세대출 이자 글 본문';
      for (const a of [1e8, 1.5e8, 2e8, 3e8, 4e8]) { await fresh('jeonse-loan.html'); await type('ratio', '100'); await type('deposit', String(a)); const m = []; for (const r of ['3', '5', '4']) { await type('rate', r); m.push(krw(NB(await get('out-monthly')))); }
        has(g, `${J} 월 이자`, `${krw(a)}${m[0]}${m[2]}${m[1]}`); has(g, `${J} 1·2년 이자`, `${krw(a)}${krw(NB(await get('out-yearly')))}${krw(NB(await get('out-total')))}`); }
      for (const a of [1e8, 2e8, 2.5e8, 3e8]) { await type('deposit', String(a)); has(g, `${J} 소득공제`, `${krw(a)}${krw(NB(await get('out-yearly')))}${krw(NB(await get('out-deduct')))}`); }
      await type('deposit', '300000000'); for (const p of ['80', '60', '40']) { await type('ratio', p); has(g, `${J} 대출 비율`, `${p}% (${krw(NB(await get('out-loan')))})${krw(NB(await get('out-monthly')))}${krw(NB(await get('out-own')))}${krw(NB(await get('out-housing')))}`); }
      has(g, `${J} 날수 이자`, `31일인 달은 약 ${krw(Math.round(3e8 * 0.04 / 365 * 31 / 1e3) * 1e3)}, 28일인 2월은 약 ${krw(Math.round(3e8 * 0.04 / 365 * 28 / 1e3) * 1e3)}`); has(g, `${J} 금리가 오르면`, `이자가 ${krw(3e8 * 0.045)}이 되어 2년 합계는 ${krw(3e8 * 0.085)}`);
      g = await gtext('guide-jeonse-loan-vs-rent.html'); for (const w of ['월 이자 66만 6,667원', '월 주거비는 91만 6,667원', '세액공제가 170만원이고, 지방소득세까지 더하면 187만원']) has(g, '전세대출 월세 글', w);
      // guide-jeonse-registry.html — 비율별 점수와 다가구 예시, guide-jeonse-insurance-fail·renewal-refusal은 위 계산기 검사와 같은 값
      g = await gtext('guide-jeonse-registry.html'); await fresh('jeonse-fraud-check.html'); await type('price', '1000000000'); await type('senior', '0');
      for (const [p, want] of [[60, '0'], [70, '15'], [80, '35'], [90, '35']]) { await type('deposit', String(p * 1e7)); expect(`등기부 글 ${p}% 점수`, await get('out-score'), want); has(g, '등기부 글 비율 표', `${p}%${100 - p}%${want}점`); }
      await type('deposit', '100000000'); await type('senior', '300000000'); expect('등기부 글 다가구 40%', await get('out-ratio'), '40.00'); await type('senior', '700000000'); expect('등기부 글 다가구 80%', await get('out-ratio'), '80.00'); has(g, '등기부 글 다가구', '4억원이면 80%가 됩니다');
      // 날짜: 이사 후 14일(계약 30일, 전입 14일), 1주택 전세대출 글의 묵시적 갱신 경계(새 계약 시작일 두 달 전)
      g = await gtext('guide-moving-14days.html'); await fresh('moving.html'); await page.fill('#moveDate', '2027-04-20'); expect('이사 후 14일 글 전입 기한', await get('out-report'), '2027-05-04'); has(g, '이사 후 14일 글', '5월 4일전입신고 법정 기한(14일)');
      { const d = new Date(Date.UTC(2027, 2, 2 + 30)); has(g, '이사 후 14일 글 전월세 신고', `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일까지전월세 신고(계약한 날부터 30일)`); }
      g = await gtext('guide-jeonse-loan-one-home.html'); for (const [m, d, sm, sd] of [[2, 15, 12, 16], [3, 31, 2, 1], [2, 27, 12, 28], [2, 28, 1, 1]]) { const n = new Date(Date.UTC(2027, m - 1, d + 1)), b = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 2, n.getUTCDate())); expect(`1주택 전세대출 글 ${m}/${d} 만기의 계약일`, `${b.getUTCMonth() + 1}/${b.getUTCDate()}`, `${sm}/${sd}`); }
      has(g, '1주택 전세대출 글 경계', '2월 27일 만기는 새 계약이 28일에 시작해 12월 28일로 보아 예전 기준이고, 2월 28일 만기는 3월 1일에 시작해 1월 1일로 보아 새 기준');
      g = await gtext('guide-commercial-rent.html'); await fresh('commercial-rent.html'); await type('deposit', '100000000'); await type('rent', '3000000'); has(g, '상가 글 첫 문단', `보증금 1억원에 월세 300만원이면 환산보증금이 ${krw(NB(await get('out-total')))}이라`);
      g = await gtext('guide-deposit-return.html'); has(g, '보증금 반환 글 지연이자', `1년에 ${krw(3e8 * 0.05)}, 한 달에 ${krw(3e8 * 0.05 / 12)}`);
    }
    // 2027년 글 네 편(2026-12-24) — 글의 표를 계산기 값과 대조
    const man = v => krw(String(Math.floor(Number(String(v).replace(/\D/g, '')) / 10000) * 10000));   // 만원 미만 버림
    // guide-relocation-cgt.html — 비수도권 이주 감면. 감면세액은 산출세액 × 율, 농어촌특별세 20%
    t = await gtext('guide-relocation-cgt.html');
    await fresh('capital-gains-tax.html'); await page.fill('#acqDate', '2016-06-01'); await page.fill('#saleDate', '2027-06-15'); await page.selectOption('#homes', '1');
    for (const [res, rows] of [['60', [[15, 7, '9,900,000', '5,850,000', '7,875,000'], [20, 9, '50,589,000', '29,893,500', '40,241,250'], [25, 11, '98,742,600', '58,347,900', '78,545,250'], [30, 13, '149,886,000', '88,569,000', '119,227,500'], [40, 16, '269,775,000', '159,412,500', '214,593,750']]],
                               ['120', [[20, 9, '10,296,000', '6,084,000', '8,190,000'], [30, 13, '52,888,000', '31,252,000', '42,070,000'], [40, 16, '118,206,000', '69,849,000', '94,027,500']]]]) {
      await page.fill('#resMonths', res);
      for (const [sp, ap, ...want] of rows) { await type('salePrice', String(sp * 1e8)); await type('acqPrice', String(ap * 1e8)); const got = [];
        for (const red of ['none', 'move60', 'move']) { await page.selectOption('#reduction', red); got.push(await get('out-total')); }
        expect(`이주 감면 글 ${sp}억 거주${res}`, got.join('/'), want.join('/')); has(t, '이주 감면 글 표', `${sp}억원 (${ap}억원)${got.map(man).join('')}`); }
    }
    for (const x of ['50,589,000', '29,893,500', '40,241,250']) has(t, '이주 감면 글 첫 예시', krw(x));
    has(t, '이주 감면 글 농특세', krw('4,599,000')); has(t, '이주 감면 글 줄어드는 지방소득세', `지방소득세가 ${krw(String(22995000 * 0.1))} 줄고`); has(t, '이주 감면 글 감면세액', krw('22,995,000')); has(t, '이주 감면 글 10년 거주 차이', krw(String(10296000 - 6084000))); has(t, '이주 감면 글 5년 거주 차이', krw(String(50589000 - 29893500)));
    has(t, '이주 감면 글 추징 이자', krw(String(Math.round(1e8 * 0.00022 * 1095)))); has(t, '이주 감면 글 지방소득세 추징 이자', krw(String(Math.round(1e8 * 0.00022 * 1095 / 10))));
    // 요건을 못 갖추면 감면을 넣지 않고 까닭을 알린다. 2028년은 30·15%, 한도는 2027년 60세 이상 5억원
    await page.fill('#resMonths', '60'); await type('salePrice', '2000000000'); await type('acqPrice', '900000000'); await page.selectOption('#reduction', 'move60');
    { const l = []; for (const red of ['none', 'move60']) { await page.selectOption('#reduction', red); l.push(Number((await get('out-local')).replace(/\D/g, ''))); } expect('이주 감면 지방소득세는 감면세액의 10%만큼 줄어듦', l[0] - l[1], 2299500); }
    const moveNote = async (label, want, has1) => { expect('이주 감면 ' + label, await get('out-total'), want); expect('이주 감면 안내 ' + label, (await page.textContent('#judge-list')).includes(has1), true); };
    await page.fill('#saleDate', '2028-06-15'); await moveNote('2028년 60세 이상', '38,171,700', '감면 30%'); await page.selectOption('#reduction', 'move'); await moveNote('2028년 60세 미만', '44,380,350', '감면 15%');
    await page.fill('#saleDate', '2026-12-20'); await moveNote('2026년 양도는 없음', '50,589,000', '2028년 12월 31일까지 파는 집만'); await page.fill('#saleDate', '2029-01-05'); await moveNote('2029년 양도는 없음', '50,589,000', '2028년 12월 31일까지 파는 집만');
    await page.fill('#saleDate', '2027-06-15'); await page.selectOption('#reduction', 'move60'); await page.fill('#resMonths', '59'); expect('이주 감면 거주 59개월은 없음', (await page.textContent('#judge-list')).includes('통산 5년(60개월)'), true);
    await page.fill('#resMonths', '60'); await page.selectOption('#homes', '2'); expect('이주 감면 2주택은 없음', (await page.textContent('#judge-list')).includes('1세대 1주택만 대상이라'), true);
    await page.selectOption('#special', 'temp2'); await page.fill('#newHomeDate', '2026-01-15');   // 새 집이 비수도권이라는 표시가 있어야 감면
    await moveNote('일시적 2주택은 새 집이 비수도권이라고 켜야 함', '50,589,000', '비수도권이라는 표시가 없어'); expect('이주 감면 신주택 위치 칸', await page.isVisible('#newout-field'), true);
    await setChk('newOutMetro', true); await moveNote('일시적 2주택, 새 집이 비수도권', '29,893,500', '시행령에서 정하는 집이면 갖고 있어도 되지만'); await setChk('newAdj', true); await moveNote('새 집이 조정대상지역이면 켜도 없음', '50,589,000', '그 집 한 채만'); await setChk('newAdj', false); await setChk('newOutMetro', false);
    await page.selectOption('#reduction', 'none'); expect('이주 감면을 안 고르면 신주택 위치 칸은 숨김', await page.isVisible('#newout-field'), false); await page.selectOption('#reduction', 'move60');
    for (const sp of ['inherit', 'marriage', 'care', 'rental']) { await page.selectOption('#special', sp); await moveNote(`특례 ${sp}로 1주택이어도 없음`, '50,589,000', '그 집 한 채만'); }
    await page.selectOption('#special', 'none'); await page.selectOption('#homes', '1'); await page.fill('#acqDate', '2024-06-01'); expect('이주 감면 보유 3년은 거주 60개월을 넣어도 없음', (await page.textContent('#judge-list')).includes('가진 동안 통산 5년(60개월)'), true); await page.fill('#acqDate', '2016-06-01');
    await moveNote('묻지 않는 요건 안내', '29,893,500', '판 날 앞뒤 6개월 안에 이사해야 합니다');
    await page.selectOption('#homes', '1'); await type('salePrice', '12000000000'); await type('acqPrice', '1000000000'); expect('이주 감면 한도 5억원', (await page.textContent('#detail-body')).includes('−500,000,000원'), true);
    // guide-rent-tax-credit-2027.html — 월세별 공제액(한도 1,000만 → 1,400만원)과 실제로 줄어드는 세금
    t = await gtext('guide-rent-tax-credit-2027.html');
    await fresh('rent-tax-credit.html'); await page.fill('#months', '12');
    for (const id of ['homeless', 'housing', 'moved']) await toggle(id);
    for (const [r1, ...cells] of [['800000', '1,632,000', '1,632,000', '1,440,000', '1,440,000'], ['900000', '1,700,000', '1,836,000', '1,500,000', '1,620,000'], ['1000000', '1,700,000', '2,040,000', '1,500,000', '1,800,000'], ['1100000', '1,700,000', '2,244,000', '1,500,000', '1,980,000'], ['1200000', '1,700,000', '2,380,000', '1,500,000', '2,100,000']]) {
      const got = []; await type('rent', r1); for (const inc of ['50000000', '70000000']) { await type('income', inc); for (const y of ['2026', '2027']) { await radio('payYear', y); got.push(await get('out-credit')); } }
      expect(`2027 월세 글 월 ${r1 / 1e4}만`, got.join('/'), cells.join('/'));
      const c = (a, b) => a === b ? `${krw(a)} (같음)` : `${krw(a)} → ${krw(b)}`; has(t, '2027 월세 글 표', `${c(got[0], got[1])}${c(got[2], got[3])}`);
    }
    expect('2027 월세 연 한도 칸', await get('cap-row') + '/' + await get('low-rate-row'), '1,400만원/15% (청년 17%)'); await toggle('youth'); expect('2027 월세 청년 17%', await get('out-credit'), '2,380,000');
    await radio('payYear', '2026'); expect('2026 월세는 청년 칸을 켜도 15%', await get('out-credit') + '/' + await get('out-rate'), '1,500,000/15'); expect('2026이면 청년 칸 숨김', await page.isHidden('#youth-field') + '/' + await get('low-rate-row'), 'true/15%');
    await fresh('year-end-tax.html'); await page.evaluate(() => document.querySelectorAll('#calc-form details').forEach(d => { d.open = true; }));
    for (const [sal, label, pct, w26, w27] of [['40000000', '4,000만원', 17, '1,716,520', '1,716,520'], ['50000000', '5,000만원', 17, '1,870,000', '2,618,000'], ['70000000', '7,000만원', 15, '1,650,000', '2,310,000'], ['70000000', '7,000만원 (청년 17%)', 17, '1,650,000', '2,618,000']]) {
      const n = x => Number(x.replace(/\D/g, '')), loc = v => v + Math.floor(v / 100) * 10; await type('salary', sal); await type('rent', '0'); const none = n(await get('out-tax'));
      const room = n(await get('out-computed')) - n(await get('out-c-earned')); await type('rent', '14400000'); const now = n(await get('out-tax'));
      expect(`2027 월세 글 실제 ${label}`, [loc(none) - loc(now), loc(none) - loc(Math.max(0, room - 14000000 * pct / 100))].map(v => v.toLocaleString('en-US')).join('/'), w26 + '/' + w27);
      has(t, '2027 월세 글 실제 표', `${label}${krw(w26)}${krw(w27)}`);
    }
    // guide-dependent-income-limit.html — 줄어드는 세금, 소득 종류별 금액(근로소득공제·연금소득공제·단순경비율)
    t = await gtext('guide-dependent-income-limit.html');
    await fresh('year-end-tax.html'); await page.evaluate(() => document.querySelectorAll('#calc-form details').forEach(d => { d.open = true; }));
    for (const [label, want, sals] of [['3,000만원', '122,037', ['30000000']], ['4,000만~6,000만원', '247,500', ['40000000', '50000000', '60000000']], ['8,000만~1억원', '396,000', ['80000000', '100000000']]]) {
      for (const sal of sals) { const v = []; await type('salary', sal); await type('rent', '0'); for (const f of ['1', '2']) { await page.fill('#family', f); const x = Number((await get('out-tax')).replace(/\D/g, '')); v.push(x + Math.floor(x / 100) * 10); } expect(`부양가족 소득 글 ${sal}`, (v[0] - v[1]).toLocaleString('en-US'), want); }
      has(t, '부양가족 소득 글 표', `${label}${krw(want)}`);
    }
    { const rate = Number(/SIMPLE_RATE_DEFAULT = ([\d.]+)/.exec(fs.readFileSync(path.join(ROOT, 'js/income-tax.js'), 'utf8'))[1]); has(t, '부양가족 소득 글 경비율', `경비율 ${rate}%`);
      has(t, '부양가족 소득 글 프리랜서', `약 ${Math.floor(1e6 / (1 - rate / 100) / 1e4)}만원약 ${Math.floor(3e6 / (1 - rate / 100) / 1e4)}만원`);
      const pen = inc => { for (let g = 0; g < 2e7; g += 100) { const d = g <= 3.5e6 ? g : g <= 7e6 ? 3.5e6 + (g - 3.5e6) * .4 : g <= 1.4e7 ? 4.9e6 + (g - 7e6) * .2 : 6.3e6 + (g - 1.4e7) * .1; if (g - d > inc) return Math.floor((g - 100) / 1e4); } }; has(t, '부양가족 소득 글 국민연금', `약 ${pen(1e6)}만원약 ${pen(3e6)}만원`);
      expect('총급여 750만원의 근로소득금액', 7.5e6 - (3.5e6 + 2.5e6 * .4), 3e6); }
    // guide-redevelopment-right-cgt.html — 원조합원·승계조합원 판 값별 세금, 보유기간별 세율, 인가일까지 2년, 분담금, 완공 뒤 2년
    t = await gtext('guide-redevelopment-right-cgt.html');
    { const E8 = n => String(Math.round(n * 1e8)), run = async o => { await fresh('capital-gains-tax.html'); await page.evaluate(o => { for (const [id, v] of Object.entries(o)) { const e = document.getElementById(id); e.value = v; for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })); } }, { kind: 'right_assoc', saleDate: '2026-11-02', homes: '1', ...o }); return get('out-total'); };
      const own = { acqDate: '2014-05-10', acqPrice: E8(5), mpDate: '2022-05-10', mpValue: E8(8), resMonths: '60' }, late = { acqDate: '2022-06-10', acqPrice: E8(8), mpDate: '2022-05-10', mpValue: E8(8) };
      for (const [sp, ...want] of [[10, '0', '169,246,000', '60,621,000'], [12, '0', '260,535,000', '146,366,000'], [15, '47,579,400', '399,135,000', '282,711,000'], [20, '207,682,200', '644,968,500', '520,228,500']]) {
        const got = [await run({ ...own, salePrice: E8(sp) }), await run({ ...own, homes: '2', salePrice: E8(sp) }), await run({ ...late, salePrice: E8(sp) })];
        expect(`입주권 글 ${sp}억`, got.join('/'), want.join('/')); has(t, '입주권 글 표', `${sp}억원${got.map(v => v === '0' ? '0원' : man(v)).join('')}`); }
      for (const x of ['47,579,400', '282,711,000']) has(t, '입주권 글 첫 예시', krw(x));
      for (const [label, acq, want] of [['10개월70%', '2026-01-02', '537,075,000'], ['1년 10개월60%', '2025-01-02', '460,350,000'], ['4년 4개월기본세율', '2022-06-10', '282,711,000']]) { expect(`입주권 글 승계 ${label}`, await run({ ...late, acqDate: acq, salePrice: E8(15) }), want); has(t, '입주권 글 보유기간 표', label + krw(want)); }
      const y = { ...own, acqDate: '2020-11-10', salePrice: E8(10), resMonths: '0' }; expect('입주권 글 인가까지 1년 6개월', await run(y), '190,366,000'); has(t, '입주권 글', krw('190,366,000')); expect('입주권 글 2022년 12월까지 거주', await run({ ...y, liveUntil: '2022-12-10' }), '0');
      const two = { ...own, homes: '2', salePrice: E8(15) }; expect('입주권 글 분담금', [await run(two), await run({ ...two, settlePaid: E8(2) })].join('/'), '399,135,000/306,735,000'); has(t, '입주권 글 분담금', `${krw('399,135,000')}에서 ${krw('306,735,000')}으로`);
      const nw = { kind: 'house', acqDate: '2025-06-10', acqPrice: E8(8), salePrice: E8(12) }; expect('입주권 글 완공 뒤', [await run(nw), await run({ ...nw, saleDate: '2027-06-10' }), await run({ ...nw, saleDate: '2027-06-09' }) !== '0'].join('/'), '262,350,000/0/true'); has(t, '입주권 글 완공 뒤', krw('262,350,000'));
      expect('입주권 글 다른 집 3년', [await run({ ...own, homes: '2', special: 'temp2', newHomeDate: '2024-03-10', salePrice: E8(12), saleDate: '2027-03-10' }), await run({ ...own, homes: '2', special: 'temp2', newHomeDate: '2024-03-10', salePrice: E8(12), saleDate: '2027-03-11' }) !== '0'].join('/'), '0/true');
      // 용어 쪽 예시: 인가 뒤 7억에 사서 3년 9개월 뒤 10억. 취득세 5억원(헐리기 전 1주택·조정 2주택, 헐린 뒤)
      t = await gtext('term-ipjugwon-bunyanggwon.html'); expect('용어 승계 입주권', await run({ acqDate: '2023-01-10', acqPrice: E8(7), mpDate: '2022-03-10', mpValue: E8(5), salePrice: E8(10) }), '102,421,000'); has(t, '입주권 용어', krw('102,421,000'));
      const acq = []; await fresh('acquisition-tax.html'); await type('price', E8(5)); for (const sit of ['one', 'adj2']) { await page.selectOption('#situation', sit); acq.push(await get('out-total')); } await radio('kind', 'nonhouse'); acq.push(await get('out-total'));
      expect('입주권 취득세 5억', acq.join('/'), '5,500,000/42,000,000/23,000,000'); for (const v of acq) has(t, '입주권 용어 취득세', krw(v)); }
    // 새 안내 글 네 편(2026-12-25): 집 살 때 내 돈·장기수선충당금·이혼 재산분할·중소기업 감면
    { const E8 = n => Math.round(n * 1e8), N = v => Number(String(v).replace(/\D/g, '')), show = v => Number(v).toLocaleString('en-US');
      const run = async (f, o, ids) => { await page.goto('about:blank'); await fresh(f); await page.evaluate(o => { for (const [id, v] of Object.entries(o)) { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = String(v); for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })); } }, o); const r = []; for (const id of ids) r.push(await get(id)); return r; };
      // guide-cash-to-buy-home.html — 집값별 표 두 개, 필요한 연소득, 거꾸로 본 집값, 더 드는 경우
      t = await gtext('guide-cash-to-buy-home.html');
      const cash = async (price, loan, o) => N((await run('home-buying-cash.html', { price: E8(price), loan: E8(loan), ...o }, ['out-total']))[0]);
      const cashes = [[5, 2, 3.5], [7, 2.8, 4.9], [10, 4, 6], [15, 6, 6]], outs = [[5, 3.5, 4], [7, 4.9, 5.6], [10, 7, 7], [15, 10.5, 10.5]];
      for (const [reg, rows] of [['metro', cashes], ['other', outs]]) for (const [p, l1, l2] of rows) {
        const v = [await cash(p, l1, { region: reg }), await cash(p, l2, { region: reg, firstHome: true })]; has(t, `내 돈 글 ${reg}`, `${p}억원${v.map(man).join('')}`); }
      for (const [p, l, o, want] of [[10, 4, { region: 'metro' }, '642,319,000'], [10, 7, { region: 'other' }, '342,291,000'], [15.1, 4, { region: 'metro' }, '1,176,925,800'], [7, 4.2, { region: 'metro' }, '298,534,400'], [10, 6, { region: 'other' }, '442,137,000'], [10, 3, { region: 'metro' }, '742,165,000'], [10, 3.45, { region: 'metro' }, '697,235,000'], [10, 3.8, { region: 'metro' }, '662,288,200']]) {
        const v = await cash(p, l, o); expect(`내 돈 글 ${p}억 대출 ${l}억`, show(v), want); has(t, '내 돈 글', krw(want)); }
      has(t, '내 돈 글 15억을 넘으면', krw(1176925800 - 966796000)); has(t, '내 돈 글 잔금 날', krw(642319000 - 1e8));
      { const [c, tot] = await run('home-buying-cash.html', { price: E8(10), loan: 0, region: 'metro', situation: 'adj2' }, ['out-cost', 'out-total']); has(t, '내 돈 글 조정 2주택', `${krw(c)}, 필요한 돈은 ${krw(tot)}`);
        const jeon = await run('home-buying-cash.html', { price: E8(10), loan: 0, region: 'metro', tenant: E8(6) }, ['out-total', 'out-own']); expect('내 돈 글 전세 끼고', jeon.map(N).includes(441628000), true); has(t, '내 돈 글', krw(441628000));
        const gap = await cash(10, 7, { region: 'metro' }) - await cash(10, 7, { region: 'other' }); expect('내 돈 글 광역시 채권 차이', gap, 490000); }
      const fire = `const put = (id, v) => { const e = document.getElementById(id); e.value = String(v); for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true })); }; const read = id => Number(document.getElementById(id).textContent.replace(/[^0-9]/g, ''));`;
      const need = async (loan, stress) => { await run('dsr.html', { rate: '4.5', years: '30', dsr: '40', stress }, []); return page.evaluate(`(() => { ${fire} let lo = 1000, hi = 30000; while (lo < hi) { const n = (lo + hi) >> 1; put('income', n * 10000); if (read('out-dsr') >= ${loan * 1e8}) hi = n; else lo = n + 1; } return lo; })()`); };
      const reach = async (own, ltv, cap, o) => { await run('home-buying-cash.html', o, []); return krw(await page.evaluate(`(() => { ${fire} let best = 0; for (let p = ${own * 1e8}; p <= 16e8; p += 1e7) { put('loan', Math.round(${cap === 'first80'} ? Math.max(p * 0.7, Math.min(p * 0.8, 6e8)) : Math.min(p * ${ltv}, ${cap === true} ? (p <= 15e8 ? 6e8 : 4e8) : 1e12))); put('price', p); if (read('out-total') <= ${own * 1e8}) best = p; } return best; })()`)); };
      for (const [p, a, b] of [[5, 2, 3.5], [7, 2.8, 4.9], [10, 4, 7], [15, 6, 10.5]]) has(t, '내 돈 글 연소득', `${p}억원${krw(await need(a, 3) * 1e4)}${krw(await need(b, 0.75) * 1e4)}`);
      for (const own of [1, 2, 3, 5]) has(t, '내 돈 글 거꾸로', `${own}억원${await reach(own, 0.4, true, { region: 'metro' })}${await reach(own, 0.7, false, { region: 'other' })}`);
      has(t, '내 돈 글 생애최초 거꾸로', `규제지역에서는 ${await reach(3, 0.7, true, { region: 'metro', firstHome: true })}까지입니다. 수도권 밖에서는 ${await reach(3, 0.8, 'first80', { region: 'other', firstHome: true })}`);
      // guide-repair-reserve-refund.html — 월평균 × 24개월(원 단위 그대로)
      t = await gtext('guide-repair-reserve-refund.html');
      for (const [l, m] of [['5년 이하', 12729], ['5~10년', 17407], ['10~15년', 24831], ['15~20년', 33925], ['20년 넘음', 29565], ['전체 평균', 22373]]) has(t, '장기수선충당금 글 표', `${l}${krw(m)}${krw(m * 24)}`);
      for (const v of [22373 * 24, 33925 * 24]) has(t, '장기수선충당금 글', krw(v));
      // guide-divorce-home-tax.html — 위자료 대신 넘긴 사람, 받은 사람이 팔 때, 이혼 전 증여
      t = await gtext('guide-divorce-home-tax.html');
      const cg = async o => (await run('capital-gains-tax.html', { kind: 'house', acqDate: '2016-05-20', acqPrice: E8(5), saleDate: '2026-12-10', salePrice: E8(9), homes: '1', ...o }, ['out-total']))[0];
      for (const [l, o, want] of [['1세대 1주택 비과세 요건을 갖춤', {}, '0'], ['2주택', { homes: '2' }, '111,166,000'], ['조정대상지역 2주택', { homes: '2', adjArea: true }, '233,816,000']]) { expect(`이혼 글 ${l}`, await cg(o), want); has(t, '이혼 글 표', l + (want === '0' ? '0원' : krw(want))); }
      for (const [l, a, b, h] of [['1년 6개월 · 1주택', '0', '64,350,000', '2025-06-10'], ['2년 넘음 · 2주택', '146,366,000', '20,553,500', '2024-11-20']]) { const homes = l.includes('2주택') ? '2' : '1', v = [await cg({ salePrice: E8(10), homes }), await cg({ salePrice: E8(10), homes, acqDate: h, acqPrice: E8(9) })];
        expect(`이혼 글 ${l}`, v.join('/'), `${a}/${b}`); has(t, '이혼 글 비교', l + v.map(x => x === '0' ? '0원' : man(x)).join('')); }
      expect('이혼 글 조정 2주택 2027년 신고', await cg({ homes: '2', adjArea: true, saleDate: '2027-01-10' }), '168,228,500'); has(t, '이혼 글', krw('168,228,500'));
      expect('이혼 글 배우자 증여 9억', (await run('gift-tax.html', { rel: 'spouse', amount: E8(9) }, ['out-tax']))[0], '48,500,000'); has(t, '이혼 글', krw(48500000));
      expect('이혼 글 증여 뒤 1년 6개월', await cg({ acqCause: 'gift', acqDate: '2025-06-10', acqPrice: E8(6), donorRel: 'spouse_lineal', donorDate: '2016-05-20', donorPrice: E8(5) }), '196,350,000'); has(t, '이혼 글', krw(196350000));
      expect('이혼 글 매매 취득세 9억', (await run('acquisition-tax.html', { price: E8(9) }, ['out-total']))[0], '29,700,000'); for (const v of [9e8 * 0.018, 9e8 * 0.022, 9e8 * 0.038, 29700000]) has(t, '이혼 글 취득세', krw(Math.round(v)));
      // guide-sme-tax-reduction.html — 연봉별 줄어드는 돈(지방소득세 포함), 근로소득세액공제 비례, 월세와 함께
      t = await gtext('guide-sme-tax-reduction.html');
      const ye = async (sal, o) => (await run('year-end-tax.html', { salary: sal * 1e4, ...o }, ['out-tax', 'out-local', 'out-sme', 'out-c-earned'])).map(N), sum = v => v[0] + v[1];
      for (const [sal, a, b] of [[2400, 0, 0], [3000, 0, 53638], [3500, 0, 234989], [4000, 169976, 427552], [4500, 619000, 644730], [5000, 1171468, 1171468], [6000, 2347143, 2347143], [7000, 3566943, 3566943]]) {
        const z = await ye(sal, {}), x = await ye(sal, { smeRate: '90' }), y = await ye(sal, { smeRate: '70' }); expect(`중소기업 감면 결정세액 ${sal}만`, `${x[0]}/${y[0]}`, `${a}/${b}`);
        has(t, '중소기업 감면 글 표', `${krw(sal * 1e4)}${[sum(z), sum(z) - sum(x)].map(krw).join('')}`); if (sal <= 4500) has(t, '중소기업 감면 글 70% 표', `${krw(sal * 1e4)}${krw(sum(z) - sum(y))}`); else expect(`중소기업 감면 70%와 90%가 같음 ${sal}만`, sum(y), sum(x)); }
      { const z = await ye(4000, {}), x = await ye(4000, { smeRate: '90' }); expect('중소기업 감면 4천만 감면액·근로소득세액공제', `${x[2]}/${x[3]}`, '2000000/74504'); for (const v of [z[0], x[0], z[0] - x[0], z[3], x[3]]) has(t, '중소기업 감면 글 까닭', krw(v));
        expect('중소기업 감면 절반만 대상', (await ye(4000, { smeRate: '90', smePay: 2e7 }))[0], 858264);
        expect('중소기업 감면과 월세 4천만', (await ye(4000, { smeRate: '90', rent: 72e5 }))[0], 0); has(t, '중소기업 감면 글 월세', krw(72e5 * 0.17));
        const a = await ye(6000, { smeRate: '90' }), b = await ye(6000, { smeRate: '90', rent: 72e5 }); expect('중소기업 감면과 월세 6천만', a[0] - b[0], 1080000); has(t, '중소기업 감면 글 월세', krw(1080000)); }
      t = await gtext('year-end-tax.html'); has(t, '연말정산 계산기 감면 문답', krw(1529554)); }
    // guide-jeonse-loan-one-home.html — 2억원의 이자·보증 몫, 월세 환산
    t = await gtext('guide-jeonse-loan-one-home.html');
    await fresh('jeonse-loan.html'); await type('deposit', '250000000'); await page.fill('#ratio', '80');
    for (const [rt, want] of [['4', '666,667'], ['4.2', '700,000']]) { await page.fill('#rate', rt); expect(`1주택 전세대출 글 2억 ${rt}%`, await get('out-monthly'), want); has(t, '1주택 전세대출 글 이자', krw(want)); }
    has(t, '1주택 전세대출 글 보증', '1억 6,000만원1억 4,000만원'); has(t, '1주택 전세대출 글 은행 몫', '4,000만원6,000만원');
    { const b = Number(/BASE_RATE_DEFAULT = ([\d.]+)/.exec(fs.readFileSync(path.join(ROOT, 'js/conversion.js'), 'utf8'))[1]); for (const r of [5, Math.min(10, b + 2)]) has(t, `1주택 전세대출 글 월세 환산 ${r}%`, krw(String(Math.round(2e8 * r / 100 / 12)))); has(t, '1주택 전세대출 글 법정 상한', `${Math.min(10, b + 2).toFixed(2)}%(기준금리 ${b.toFixed(2)}%`); }
    // 공공자료 글 여섯 편(2026-12-26) — 통계는 tools/data/guide_stats.json에 한 번 셈해 둔 값(날마다 바뀌는 화면 숫자와는 다름), 계산 예시는 계산기와 대조
    { const S = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'guide_stats.json'), 'utf8')), c = v => Number(v).toLocaleString('en-US'), pc = v => `${v}%`;
      t = await gtext('guide-subscription-cutoff.html'); const K = S.cutoff;
      has(t, '커트라인 글', `아파트 ${K.homes}곳을 모아`); has(t, '커트라인 글', `가운데 ${K.scored_homes}곳에서 당첨 가점이 나왔습니다. 점수가 나온 주택형은 ${K.scored}개였고, 최저 당첨 가점의 평균은 ${K.mean}점`); has(t, '커트라인 글', `나오지 않은 ${K.unscored}개는`); expect('커트라인 글 셈', K.types - K.scored, K.unscored); has(t, '커트라인 글', `${K.types}개 주택형 가운데 ${K.short}개는`);
      for (const z of K.zones) has(t, '커트라인 글 지역', `${z.name} (${z.homes}곳)${z.comp < 1 ? '미달' : `${Math.round(z.comp * 10) / 10} 대 1`}${z.mean}점${z.min}~${z.max}점`);
      for (const [p, n, m] of K.le) has(t, '커트라인 글 점수', `${p}점${n}개${m}개`);
      for (let i = 0; i < 7; i++) has(t, '커트라인 글 최고점', `${['본인 1명', '2명', '3명', '4명', '5명', '6명', '7명 이상'][i]}${5 * i + 5}점${32 + 17 + 5 * i + 5}점`);
      t = await gtext('guide-lh-land-store.html'); has(t, 'LH 토지 글 보증금', `${man(5e8 * 0.05)} 이상`); has(t, 'LH 토지 글 계약금', `계약금${man(5e8 * 0.1)}`); has(t, 'LH 토지 글 잔금', man(5e8 * 0.9));
      await fresh('acquisition-tax.html'); await radio('kind', 'nonhouse'); await type('price', '500000000'); expect('LH 토지 글 5억 취득세', await get('out-total'), '23,000,000'); has(t, 'LH 토지 글 취득세', `취득세${man(23000000)}`);
      t = await gtext('guide-lh-rental.html'); const L = S.lh; has(t, 'LH 임대 글', `일반 모집 ${L.n}건의 가운데값이 ${L.median}일`); has(t, 'LH 임대 글', `${L.easy_n}건은 가운데값이 ${L.easy_median}일`);
      for (const z of L.kinds) has(t, 'LH 임대 글 유형', `${z.name} (${z.n}건)${z.median}일${z.q1}~${z.q3}일`);
      has(t, 'LH 임대 글 예시', `발표까지 ${Math.round((new Date(2027, 4, 27) - new Date(2027, 0, 6)) / 864e5)}일`);
      t = await gtext('guide-apt-real-price.html'); const A = S.sale; has(t, '실거래가 글', `매매 ${c(A.all)}건을 셈해 보니 해제된 계약이 ${pc(A.cancel_pct)}, 해제되지 않은 직거래가 ${pc(A.direct_pct)}`);
      expect('실거래가 글 비율 셈', `${(A.cancel / A.all * 100).toFixed(1)}/${(A.direct / A.all * 100).toFixed(1)}`, `${A.cancel_pct.toFixed(1)}/${A.direct_pct.toFixed(1)}`); for (const [m, n] of A.by_month) has(t, '실거래가 글 달별', `${m}${c(n)}건`);
      { const five = [95000, 98000, 100000, 102000, 117000]; has(t, '실거래가 글 평균', `평균은 ${man(five.reduce((x, y) => x + y) / 5 * 1e4)}이지만 가운데값은 ${man(five[2] * 1e4)}`); }
      t = await gtext('guide-jeonse-real-price.html'); const J = S.rent; has(t, '전세 실거래가 글 전세가율(지역별 전세가율 글과 같은 값)', `2026년 9~12월 전국 ${S.ratio.r.toFixed(1)}%, 서울 ${S.ratio.sido.find(x => x.name === '서울').r.toFixed(1)}%`);
      { const six = [['5억원', 5e8, 1], ['4억 2,000만원', 4.2e8, 0], ['5억 2,000만원', 5.2e8, 1], ['4억 8,000만원', 4.8e8, 2], ['4억 4,100만원', 4.41e8, 0], ['4억 9,000만원', 4.9e8, 1]], mid = a => { a = [...a].sort((x, y) => x - y); const n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
        has(t, '전세 실거래가 글 여섯 건', `평균을 내면 ${man(Math.round(six.reduce((s, x) => s + x[1], 0) / 6 / 1e4) * 1e4)}쯤입니다. 신규 세 건만 놓으면 가운데값이 ${man(mid(six.filter(x => x[2] === 1).map(x => x[1])))}이고, 빈칸까지 넣으면 ${man(mid(six.filter(x => x[2]).map(x => x[1])))}입니다`); expect('전세 실거래가 글 5%', 4.2e8 * 1.05, 4.41e8); }
      { const q = n => Math.round(n / J.up_n * 100); has(t, '전세 실거래가 글 인상률', `갱신 ${c(J.up_n)}건을 보면 ${q(J.up_exact5)}%가 4.9~5% 인상`); has(t, '전세 실거래가 글 인상률', `계약이 ${q(J.up_same)}%, 5%를 넘게 올린 계약이 ${q(J.up_over)}%, 내린 계약이 ${q(J.up_down)}%`); }
      for (const z of J.zones) has(t, '전세 실거래가 글 지역', `${z.name}${c(z.jeonse)}건${pc(z.renew_pct)}`);
      expect('전세 실거래가 글 갱신 비율 셈', J.zones.map(z => (z.renew / z.jeonse * 100).toFixed(1)).join('/'), J.zones.map(z => z.renew_pct.toFixed(1)).join('/'));
      await fresh('jeonse-fraud-check.html'); await type('price', '700000000'); await type('deposit', '500000000'); expect('전세 실거래가 글 전세가율', await get('out-ratio'), '71.43'); has(t, '전세 실거래가 글', '71.4%');
      await fresh('conversion.html'); await radio('mode', 'm2j'); await type('deposit', '100000000'); await type('rent', '1000000'); await page.fill('#marketRate', '5'); has(t, '전세 실거래가 글 전환', `${man(1e6 * 12 / 0.05)}, 여기에 1억원을 더해 ${man(1e6 * 12 / 0.05 + 1e8)}`);
      expect('전세 실거래가 글 전환 계산기', (await get('out-market')).replace(/[^\d]/g, ''), '340000000'); }
    // 실거래가 쪽 쓰는 법·지역별 전세가율(2026-12-27) — 통계는 guide_stats.json의 ratio, 예시는 계산기와 대조
    { const Q = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'guide_stats.json'), 'utf8')).ratio, c = v => Number(v).toLocaleString('en-US'), f1 = v => `${Number(v).toFixed(1)}%`, sd = Object.fromEntries(Q.sido.map(x => [x.name, x])), bd = Object.fromEntries(Q.bands.map(x => [x.name, x]));
      t = await gtext('guide-jeonse-ratio-region.html'); const L = '지역별 전세가율 글';
      has(t, L, `둘 다 있던 ${c(Q.pairs)}곳을 짝지어`); has(t, `${L} 핵심 숫자`, `${f1(Q.r)}전국 단지·면적 ${c(Q.pairs)}곳`); for (const n of ['서울', '충북']) has(t, `${L} 핵심 숫자`, `${f1(sd[n].r)}${n} 단지·면적 ${c(sd[n].pairs)}곳`); has(t, L, `30곳 이상 나온 ${Q.regions}곳만`);
      for (const x of Q.sido) has(t, `${L} 시·도`, `${x.name} (${c(x.pairs)}곳)${f1(x.r)}${x.low[0]} ${f1(x.low[1])}${x.n > 1 ? ` ~ ${x.high[0]} ${f1(x.high[1])}` : ''}`);
      for (const [n, v, k] of [...Q.seoul, ...Q.low, ...Q.high]) has(t, `${L} 시·군·구`, `${n}${f1(v)}${k}곳`);
      has(t, L, `서울은 구에 따라 ${f1(Q.seoul[0][1])}에서 ${f1(Q.seoul[Q.seoul.length - 1][1])}까지`); has(t, L, `${Q.seoul_out[0][0]}는 짝이 ${Q.seoul_out[0][1]}곳뿐`); expect(`${L} 서울 구 수`, Q.seoul.length + Q.seoul_out.length, 25);
      for (const x of [...Q.bands, ...Q.years]) has(t, `${L} 집값대·준공`, `${x.name}${f1(x.cap)}${f1(x.etc)}`);
      expect(`${L} 짝의 합`, [Q.sido.reduce((a, x) => a + x.pairs, 0), Q.bands.reduce((a, x) => a + x.n, 0), Q.years.reduce((a, x) => a + x.n, 0), Q.bands.reduce((a, x) => a + x.cap_n + x.etc_n, 0), Q.cap.pairs + Q.etc.pairs].every(v => v === Q.pairs), true);
      expect(`${L} 비싼 집일수록 낮음`, ['cap', 'etc'].every(k => Q.bands.every((x, i) => !i || x[k] < Q.bands[i - 1][k])), true); expect(`${L} 7억원 아래 차이 2%p 이내`, Q.bands.slice(0, 5).every(x => Math.abs(x.cap - x.etc) <= 2), true);
      expect(`${L} 1980년대까지가 가장 낮음`, ['cap', 'etc'].every(k => Q.years.slice(1).every(x => x[k] > Q.years[0][k])), true); has(t, L, `그 외 지역이 ${bd['15억원 이상'].etc_n}곳뿐`); has(t, L, `세종은 ${Q.sejong.band}인 집만 봐도 ${f1(Q.sejong.r)}(${Q.sejong.n}곳)로, 그 외 지역 전체의 ${f1(bd[Q.sejong.band].etc)}보다`); has(t, L, `수도권은 ${man(Q.cap.price * 1e4)}, 그 외 지역은 ${man(Q.etc.price * 1e4)}`);
      const nv = Q.naive; expect(`${L} 그냥 나눈 값`, f1(nv.jm / nv.sm * 100), f1(nv.naive)); has(t, L, `매매 ${nv.s}건의 가운데값이 ${man(nv.sm * 1e4)}, 새 전세 ${nv.j}건의 가운데값이 ${man(nv.jm * 1e4)}입니다. 그냥 나누면 ${f1(nv.naive)}`); has(t, L, `짝지으면 ${f1(nv.r)}입니다`);
      has(t, L, `단지 ${c(Q.two[0])}개를 보면 비율이 가장 높은 면적과 가장 낮은 면적의 차이가 가운데값으로 ${Q.two[1]}%p였고, ${c(Q.two[2])}개 단지는 10%p 이상`); has(t, L, `전체의 ${f1(Q.over90 / Q.pairs * 100)}였지만, 1억원 미만인 집에서는 ${f1(bd['1억원 미만'].over90)}, 1억원대에서는 ${f1(bd['1억~2억원'].over90)}`);
      has(t, L, `이 글은 전국 ${f1(Q.r)}, 수도권 ${f1(Q.cap.r)}, 서울 ${f1(sd['서울'].r)}`); const meta = f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/<title>(.*?)<\/title>[\s\S]*?name="description" content="(.*?)"/) || []).slice(1).join(' ');
      for (const w of [`서울 ${f1(sd['서울'].r)}·경기 ${f1(sd['경기'].r)}`, `전국 ${f1(Q.r)}, 서울 ${f1(sd['서울'].r)}, 충북 ${f1(sd['충북'].r)}`, `${Q.seoul[0][1]}~${Q.seoul[Q.seoul.length - 1][1]}%`]) has(meta('guide-jeonse-ratio-region.html'), `${L} 제목·설명`, w);
      const ins = async (region, price, deposit, senior, multi = 0) => { await fresh('jeonse-insurance.html'); await page.selectOption('#region', region); await type('price', String(price)); await type('deposit', String(deposit)); await type('senior', String(senior)); await type('multi', String(multi)); for (const k of ['registered', 'broker']) if (!(await page.isChecked('#' + k))) await toggle(k); return [Number((await get('out-max')).replace(/\D/g, '')), await get('out-big')].join('/'); };
      expect(`${L} 1억 6,000만 상한`, await ins('other', 16e7, 14e7, 0), '144000000/가입 가능성 높음'); expect(`${L} 근저당 500만`, await ins('other', 16e7, 14e7, 5e6), '139000000/가입 어려움'); has(t, L, `전세가율은 ${f1(14 / 16 * 100)}입니다`); has(t, L, `상한이 ${man(144e6)}이라`); has(t, L, `상한이 ${man(139e6)}으로`);
      // 보증금 상한은 집값의 90%와 지역 한도(수도권 7억·그 밖 5억) 가운데 낮은 쪽(2026-12-27 고침)
      expect('보증보험 상한: 수도권 9억 집', await ins('metro', 9e8, 48e7, 0), '700000000/가입 가능성 높음'); expect('보증보험 상한: 수도권 밖 9억 집', await ins('other', 9e8, 48e7, 0), '500000000/가입 가능성 높음'); expect('보증보험 상한: 한도 초과 보증금', await ins('metro', 9e8, 75e7, 0), '700000000/가입 어려움'); expect('보증보험 상한: 선순위 60% 초과', await ins('other', 3e8, 1e8, 19e7), '0/가입 어려움'); expect('보증보험 다가구: 합계 66.7%는 80% 안', await ins('other', 3e8, 5e7, 1e8, 1e8), '70000000/가입 가능성 높음'); expect('보증보험 다가구: 합계 83.3%', await ins('other', 3e8, 1e7, 1e8, 15e7), '0/가입 어려움'); expect('보증보험 다가구: 근저당만 63.3%', await ins('other', 3e8, 1e7, 19e7, 1e7), '0/가입 어려움');
      // HUG 상품 안내의 예시(주택가격 1억원)와 주택가액(집값의 90%) 경계: 근저당 54%, 다가구 72%
      expect('HUG 예시 보증금 9,500만', await ins('other', 1e8, 95e6, 0), '90000000/가입 어려움'); expect('HUG 예시 보증금 9,000만', await ins('other', 1e8, 9e7, 0), '90000000/가입 가능성 높음'); expect('HUG 예시 4,000만 + 선순위 5,500만', await ins('other', 1e8, 4e7, 55e6), '35000000/가입 어려움');
      expect('보증보험 근저당 54%', await ins('other', 1e8, 3e7, 54e6), '36000000/가입 가능성 높음'); expect('보증보험 근저당 55%', await ins('other', 1e8, 3e7, 55e6), '35000000/확인 필요'); expect('보증보험 다가구 72%', await ins('other', 3e8, 1e7, 1e8, 116e6), '54000000/가입 가능성 높음'); expect('보증보험 다가구 75%', await ins('other', 3e8, 1e7, 1e8, 125e6), '45000000/확인 필요');
      // 결과 안내 문장: 선순위가 한도를 넘었을 때, HUG 예시(55%), 아무것도 넣지 않았을 때, 예시 단추 뒤 지우기
      await ins('other', 1e8, 1e7, 65e6); expect('선순위 65%는 보증금을 낮추라고 하지 않음', /낮춰도 가입이 어렵습니다/.test(await page.textContent('#out-note')), true); await ins('other', 1e8, 4e7, 55e6); expect('HUG 예시 55%는 물어보라고 안내', /HUG에 물어봐야 하는 구간/.test(await page.textContent('#out-note')), true); await ins('other', 3e8, 1e7, 1e8, 125e6); expect('다가구 75% 까닭', /주택가격의 80% 안이지만 주택가액의 80%는 넘어/.test(await page.textContent('#judge-list')), true);
      await ins('metro', 20e8, 8e8, 1e8); expect('지역 한도만 넘으면 말소를 권하지 않음', /말소/.test(await page.textContent('#out-note')), false); await ins('other', 5e8, 4e8, 1e8); expect('근저당 때문이면 말소 안내', /말소하는 조건/.test(await page.textContent('#out-note')), true);
      await fresh('jeonse-insurance.html'); expect('보증보험 첫 화면은 판정하지 않음', [await get('out-big'), await get('out-fail')].join(' '), '— 0'); await type('multi', '150000000'); await page.click('.chip[data-preset="ok"]'); expect('보증보험 예시는 다른 세입자 보증금을 비움', [await get('out-big'), await get('out-max')].join(' '), '가입 가능성 높음 450,000,000'); await page.click('.chip[data-preset="clear"]'); expect('보증보험 지우기는 확인 항목도 끔', [await page.isChecked('#registered'), await page.isChecked('#broker')].join(' '), 'false false');
      for (const f of ['jeonse-insurance.html', 'guide-jeonse-insurance-fail.html', 'guide-jeonse-ratio.html', 'term-geunjeodanggwon.html']) expect(`${f} 제목·설명에 옛 「선순위 60%」 없음`, /선순위(채권)? 60%/.test(meta(f)), false);
      t = await gtext('guide-apt-price-lookup.html'); const M = '시세 찾는 법 글';
      has(t, M, `${c(Q.pairs)}곳을 보면 ${Q.one_pct}%가`); has(t, M, `${Q.over100}곳 있었습니다`); has(t, M, `비율이 ${Q.over100_one_pct}%로`);
      for (const [name, pr, se, ok] of [['매매 2억 4,000만원', 24e7, 0, 1], ['여기에 근저당 3,000만원', 24e7, 3e7, 0], ['매매 2억 2,000만원', 22e7, 0, 0]]) { const w = pr * .9 - se; expect(`${M} 보증보험 ${name}`, await ins('other', pr, 2e8, se), `${w}/${ok ? '가입 가능성 높음' : '가입 어려움'}`); has(t, M, `${name}${man(w)}${ok ? '요건 안' : '넘음'}`); }
      await fresh('dsr.html'); await type('income', '80000000'); await type('value', '900000000'); await page.fill('#ltv', '40'); await page.fill('#stress', '3.0'); await type('cap', '600000000'); expect(`${M} 대출 한도`, `${await get('out-limit')}/${await get('out-monthly')}`, '360,000,000/1,824,067'); has(t, M, `한도는 ${man(36e7)}이고`); has(t, M, krw('1,824,067')); has(t, M, krw('578,103,600'));
      expect(`${M} 불러오기가 있는 계산기`, (await page.goto(BASE + 'guide-apt-price-lookup.html'), await page.$$eval('.tbl tbody th a', a => a.map(x => x.getAttribute('href')).sort().join(' '))), PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('id="apt-load"')).sort().join(' ')); }
    // 청약 글 세 편(2026-12-22) — 무순위: 8억원 1주택 취득세·대출 3억 2,000만원 월 상환액. 일정: 예시 날짜의 요일과 발표 뒤 11일, 계약금 비율. 중복 신청: 발표일이 같은 단지끼리 묶음
    t = await gtext('guide-subscription-unranked.html');
    await fresh('acquisition-tax.html'); await type('price', '800000000'); expect('무순위 글 8억 취득세', await get('out-total'), '20,504,000'); has(t, '무순위 글', krw('20,504,000')); has(t, '무순위 글 필요한 돈', krw(String(8e8 - 3.2e8 + 20504000)));
    await fresh('loan.html'); await type('principal', '320000000'); await type('rate', '4.5'); await type('months', '360'); expect('무순위 글 월 상환액', await get('out-first'), '1,621,393'); has(t, '무순위 글', krw('1,621,393'));
    t = await gtext('guide-subscription-schedule.html');
    { const YO = '일월화수목금토', ds = [...t.matchAll(/(\d+)월 (\d+)일\(([일월화수목금토])\)/g)];
      expect('청약 일정 글 요일', ds.length >= 7 && ds.every(m => YO[new Date(2027, m[1] - 1, m[2]).getDay()] === m[3]), true);
      const d11 = new Date(2027, 2, 24 + 11); expect('청약 일정 글 발표 뒤 11일', [d11.getMonth() + 1, d11.getDate()].join('/'), '4/4'); has(t, '청약 일정 글', '11일 뒤가 4월 4일'); }
    for (const v of [6e8 * .1, 6e8 * .6, 6e8 * .3, 6e8 * .2]) has(t, '청약 일정 글 6억원 나눠 내기', krw(String(v)));
    has(t, '청약 일정 글 규제지역 중도금', krw(String(6e8 * .4)) + '까지'); has(t, '청약 일정 글 규제지역 내 돈', krw(String(6e8 * .1 + 6e8 * .2)) + ' (계약금 ' + krw(String(6e8 * .1)) + ' + 중도금 ' + krw(String(6e8 * .2)) + ')');
    for (const g of ['guide-subscription-schedule.html', 'guide-subscription-same-day.html', 'guide-subscription-unranked.html']) { await page.goto(BASE + g); expect(`${g} 청약 달력 단추`, await page.$$eval('main a[href="subscription-schedule.html"]', a => a.length >= 2), true); }
    // guide-apartment-2026.html — 표 줄을 글에서 읽어 지역마다 2025 → 2026 지수 변동률(소수 둘째 자리)·평균가를 계산기와 대조.
    // 1월에 12월 지수가 들어오면 글을 한 해 숫자로 고쳐 쓰고 이 블록도 바꿀 것
    await page.goto(BASE + 'guide-apartment-2026.html');
    const rows26 = await page.$$eval('main table tbody tr', trs => trs.map(tr => [tr.querySelector('th').textContent.trim(), ...[...tr.querySelectorAll('td')].map(td => td.textContent.trim())]));
    t = (await page.textContent('main')).replace(/\s+/g, ' ');
    expect('2026 아파트값 글 표 줄 수', rows26.length, 18 + 25 + 10);
    await fresh('apartment-multiple.html');
    const opts26 = await page.$$eval('#region option', o => o.map(x => x.value));
    const SIDO26 = new Set(['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주']);
    const pct26 = (a, b) => { const v = Math.round((b / a - 1) * 1e4 + 1e-6) / 100; return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2) + '%'; };
    for (const [i, [name, ch, avg]] of rows26.entries()) {
      const r = name === '전국' ? '전국' : SIDO26.has(name) ? name + ' 전체' : i < 18 + 25 ? '서울 ' + name : '경기 ' + name;
      if (!opts26.includes(r)) { expect(`2026 아파트값 글 지역 ${name}`, '계산기에 없음', r); continue; }
      await pick(r, 2025, 2026);
      expect(`2026 아파트값 글 ${r} 변동률`, ch, pct26(Number(await get('out-idx-then')), Number(await get('out-idx-now'))));
      expect(`2026 아파트값 글 ${r} 평균가`, avg, await get('out-rp-now'));
    }
    for (const [r, then, diff] of [['서울 전체', '12억 5,000만원', '1억 1,400만원'], ['경기 전체', null, '4,100만원'], ['전국', null, '1,800만원']]) {
      await pick(r, 2025, 2026); if (then) { expect(`2026 아파트값 글 ${r} 그때 시세`, await get('out-rp-then'), then); has(t, '2026 아파트값 글', then); }
      expect(`2026 아파트값 글 ${r} 차이`, await get('out-rp-diff'), diff); has(t, '2026 아파트값 글', diff);
    }
    for (const [r, want] of [['전국', '1.04%'], ['서울 전체', '8.99%'], ['경기 전체', '1.35%'], ['부산 전체', '−1.11%'], ['대구 전체', '−3.82%'], ['인천 전체', '−0.73%']]) {
      await pick(r, 2024, 2025); expect(`2026 아파트값 글 ${r} 2025년 한 해`, pct26(Number(await get('out-idx-then')), Number(await get('out-idx-now'))).replace('+', ''), want); has(t, '2026 아파트값 글', want);
    }
  }
  // ------------------------------------------------------------ 주택담보대출 이자 공제 (2026-12-22) 계산기·안내 글
  {
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    await page.goto(BASE + 'guide-mortgage-interest-deduction.html');
    const t = (await page.textContent('main')).replace(/\s+/g, ' ');
    const table = await page.$$eval('main table', ts => [...ts[1].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())));
    const has = s => expect(`주담대 이자 글 「${s}」 본문에 있음`, t.includes(s), true);
    const ye = async (sal, mort, extra = {}, cap) => {
      await fresh('year-end-tax.html'); await openGroups();
      if (cap) await page.selectOption('#mortgageCap', String(cap));
      for (const [k, v] of Object.entries(extra)) await type(k, String(v));
      if (mort) await type('mortgage', String(mort));
      await type('salary', String(sal));
    };
    // 이자별 표: 줄마다 계산기 값과 글의 칸을 차례로 대조
    const MI = [[1e6, ['165,000', '165,000', '264,000']], [3e6, ['495,000', '495,000', '792,000']], [5e6, ['825,000', '825,000', '1,320,000']],
                [8e6, ['1,199,500', '1,320,000', '2,014,960']], [12e6, ['1,379,030', '1,980,000', '2,674,960']], [20e6, ['1,616,630', '3,300,000', '3,994,960']]];
    expect('주담대 이자 글 이자별 표 줄 수', table.length, MI.length);
    for (const [r, [m, wants]] of MI.entries()) {
      expect(`주담대 이자 글 표 ${r + 1}째 줄 이자`, table[r] && table[r][0], krw(m));
      for (const [k, sal] of [4e7, 6e7, 8e7].entries()) {
        await ye(sal, m); const v = await get('out-total');
        expect(`주담대 이자 ${m / 1e4}만 총급여 ${sal / 1e4}만 줄어드는 세금`, v, wants[k]);
        expect(`주담대 이자 글 표 ${m / 1e4}만 × ${sal / 1e4}만`, table[r] && table[r][k + 1], krw(wants[k]));
      }
    }
    // 첫 문단: 총급여 5,000만원, 이자 500만원
    await ye(5e7, 0); expect('주담대 이자 없음 5천 결정세액', await get('out-tax'), '2,788,716'); has(krw('2,788,716'));
    await ye(5e7, 5e6); expect('주담대 이자 500만 5천 결정세액', await get('out-tax'), '2,038,716'); has(krw('2,038,716')); has('82만 5,000원');
    // 총급여 4,000만원이 2,000만원 한도까지
    await ye(4e7, 0); expect('주담대 이자 없음 4천 결정세액', await get('out-tax'), '1,560,480'); has(krw('1,560,480'));
    await ye(4e7, 2e7); expect('주담대 이자 2,000만 4천 결정세액', await get('out-tax'), '90,807'); has(krw('90,807'));
    // 총급여가 낮은 경우: 총급여 3,000만원은 이자가 없으면 표준세액공제, 100만원이면 보험료·이자 공제 쪽
    await ye(3e7, 0); expect('주담대 이자 없음 3천 결정세액', await get('out-tax'), '482,125'); expect('주담대 이자 없음 3천 표준세액공제', await get('out-c-standard'), '130,000'); has(krw('482,125'));
    await ye(3e7, 1e6); expect('주담대 이자 100만 3천 결정세액', await get('out-tax'), '434,360'); expect('주담대 이자 100만 3천 표준세액공제', await get('out-c-standard'), '0'); has(krw('434,360'));
    expect('주담대 이자 100만 3천 줄어드는 세금', await get('out-total'), '52,530'); has(krw('52,530'));
    // 의료비 300만원과 함께 넣으면
    await ye(5e7, 0, { medOther: 3000000 }); const medOnly = Number((await get('out-total')).replace(/,/g, ''));
    await ye(5e7, 5e6, { medOther: 3000000 }); const medMort = Number((await get('out-total')).replace(/,/g, ''));
    expect('주담대 이자 500만 + 의료비 300만 더 줄어드는 세금', (medMort - medOnly).toLocaleString('en-US'), '825,000'); has('82만 5,000원');
    // 한도: 선택한 한도까지, 청약·전세대출 공제와 합쳐서
    await ye(8e7, 3e7); expect('주담대 이자 3,000만 기본 한도', await get('out-housing'), '20,000,000');
    await ye(5e7, 12e6, {}, 6000000); expect('주담대 이자 1,200만 600만 한도', await get('out-housing'), '6,000,000');
    await ye(5e7, 12e6, {}, 8000000); expect('주담대 이자 1,200만 800만 한도', await get('out-housing'), '8,000,000');
    await ye(5e7, 17e6, { lease: 6000000 }, 18000000); expect('주담대 이자 + 전세대출 합산 1,800만 한도', await get('out-housing'), '18,000,000');
    // 내 이자는 얼마일까: 대출이자 계산기 30년·연 4%·원리금균등 첫해 이자
    await fresh('loan.html'); await radio('method', 'annuity');
    const yearInt = async p => { await type('principal', String(p)); await page.fill('#rate', '4'); await page.fill('#months', '360'); await page.fill('#grace', '0'); await type('principal', String(p));
      return page.$$eval('#schedule tbody tr', rs => rs.slice(0, 13).map(r => Number(r.children[3].textContent.replace(/,/g, '')))); };
    let ints = await yearInt(3e8); const y3 = ints.slice(0, 12).reduce((a, b) => a + b, 0).toLocaleString('en-US');
    expect('대출 3억 첫해 이자', y3, '11,903,842'); has(krw(y3)); expect('대출 3억 첫 달 이자', ints[0], 1000000); expect('대출 3억 13회차 이자', ints[12].toLocaleString('en-US'), '982,390'); has(krw('982,390'));
    const princ = async mo => { await page.fill('#months', String(mo)); await type('principal', '300000000');
      return page.$$eval('#schedule tbody tr', rs => rs.map(r => Number(r.children[2].textContent.replace(/,/g, '')))); };
    const yr = (a, y) => a.slice(y * 12 - 12, y * 12).reduce((p, q) => p + q, 0);
    { const p30 = await princ(360), p15 = await princ(180), near = (label, got, want) => expect(label, Math.abs(got - want) <= 12 ? 'ok' : got, 'ok');
      near('비거치식 기준 3억 30년 첫해 원금', yr(p30, 1), 5283109); near('비거치식 기준 3억 30년 9년째 원금', yr(p30, 9), 7271646); expect('비거치식 기준 8년째까지 700만원 미만', yr(p30, 8) < 7e6 && yr(p30, 9) >= 7e6, true);
      near('비거치식 기준 3억 15년 첫해 원금', yr(p15, 1), 14899962); has('528만 3,109원'); has('727만 1,646원'); has('1,489만 9,962원'); }
    ints = await yearInt(2e8); const y2 = ints.slice(0, 12).reduce((a, b) => a + b, 0).toLocaleString('en-US');
    expect('대출 2억 첫해 이자', y2, '7,935,894'); has(krw(y2));
    for (const sal of [5e7, 6e7]) { await ye(sal, 11903842); expect(`첫해 이자 3억 총급여 ${sal / 1e4}만`, await get('out-total'), '1,964,120'); }
    has(krw('1,964,120'));
    for (const sal of [5e7, 6e7]) { await ye(sal, 11903842, {}, 8000000); expect(`첫해 이자 3억 한도 800만원 총급여 ${sal / 1e4}만`, await get('out-total'), '1,320,000'); } has('800만원까지만 공제돼 132만원');
    await ye(5e7, 7935894); expect('첫해 이자 2억 총급여 5천', await get('out-total'), '1,309,410'); has(krw('1,309,410'));
  }
  // guide-monthly-to-hourly.html — 「월급을 시급으로 보기」 칸 (2026-11 추가)
  for (const [pay, d, n, wage, hours, minPay] of [['2000000', '8', '5', '9,569', '209', '2,236,300'], ['2156880', '8', '5', '10,320', '209', null], ['2200000', '8', '5', '10,526', '209', null], ['2236300', '8', '5', '10,700', '209', null],
      ['2300000', '8', '5', '11,004', '209', null], ['2500000', '8', '5', '11,961', '209', null], ['2800000', '8', '5', '13,397', '209', null], ['3000000', '8', '5', '14,354', '209', null], ['3300000', '8', '5', '15,789', '209', null],
      ['3500000', '8', '5', '16,746', '209', null], ['4000000', '8', '5', '19,138', '209', null], ['4500000', '8', '5', '21,531', '209', null], ['5000000', '8', '5', '23,923', '209', null],
      ['1500000', '4', '5', '14,423', '104', '1,112,800'], ['1500000', '6', '5', '9,615', '156', '1,669,200'], ['1500000', '7', '5', '8,196', '183', '1,958,100'], ['1500000', '5', '3', '19,230', '78', '834,600']]) {
    await fresh('hourly-wage.html'); await setChk('holiday', true); await type('daily', d); await type('days', n); await type('monthlyPay', pay);
    expect(`월급→시급 글 ${pay} ${d}×${n} 시급`, await get('out-rev-wage'), wage); expect(`월급→시급 글 ${pay} ${d}×${n} 시간`, await get('out-rev-hours'), hours);
    if (minPay) expect(`월급→시급 글 ${d}×${n} 최저임금 월급`, await get('out-min-monthly'), minPay);
  }
  // ------------------------------------------------------------ 새 계산기 3종 (2026-12-22): 집 살 때 필요한 현금·보유세·상가 임대료
  // 세율은 원래 계산기 파일을 같이 부르므로, 여기서는 (1) 원래 계산기와 같은 값인지 (2) 화면·글에 적은 표가 계산기 값인지 본다
  {
    const krw = n => { n = Number(String(n).replace(/[^0-9]/g, '')); const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4), w = n % 1e4; return [e ? e + '억' : '', m ? m.toLocaleString('en-US') + '만' : '', w ? w.toLocaleString('en-US') : ''].filter(Boolean).join(' ') + '원'; };
    const set = o => page.evaluate(v => { for (const [k, x] of Object.entries(v)) { const e = document.getElementById(k); if (e.type === 'checkbox') e.checked = x; else e.value = String(x); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); } }, o);
    const run = async (f, o, ids) => { await page.goto('about:blank'); await fresh(f); await set(o); const r = []; for (const id of ids) r.push(await get(id)); return r; };
    const num = s => Number(String(s).replace(/[^0-9.]/g, '')), eok = s => Math.round(parseFloat(s) * 1e8);
    const table = async (f, first) => { await page.goto(BASE + f); return page.$$eval('main table', (ts, a) => { const t = ts.map(t => [...t.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim()))).find(t => t[0] && t[0][0] === a); return t || []; }, first); };
    const same = async (f, o, id) => num((await run(f, o, [id]))[0]);

    // (1) 집 살 때 필요한 현금
    const cash = await table('home-buying-cash.html', '3억원'); expect('현금 표 줄 수', cash.length, 6);
    for (const [p, c, own] of cash) { const P = eok(p), r = await run('home-buying-cash.html', { price: P, loan: P * 0.4 }, ['out-cost', 'out-total']); expect(`현금 표 ${p} 세금과 비용`, c, krw(r[0])); expect(`현금 표 ${p} 필요한 내 돈`, own, krw(r[1])); }
    for (const [P, sit, large, first, hi = false] of [[6e8, 'one', false, false], [7.5e8, 'one', true, false], [6e8, 'adj2', false, false], [5e8, 'one', false, true], [3e8, 'one', false, true, true], [8e8, 'one', false, true, true], [12e8, 'one', true, true, true]]) {
      const o = { price: P, situation: sit, large, firstHome: first, first300: hi, discount: 12 }, r = await run('home-buying-cash.html', o, ['out-acq', 'out-fee', 'out-bond', 'out-cost', 'out-total', 'out-down', 'out-rest']);
      const tag = `현금 ${P / 1e8}억 ${sit}${large ? ' 85㎡ 초과' : ''}${first ? ' 생애최초' : ''}${hi ? ' 300만원' : ''}`;
      const acq = await same('acquisition-tax.html', { price: P, situation: sit, large, firstHome: first, first300: hi }, 'out-total');
      expect(tag + ' 취득세 = 취득세 계산기', num(r[0]), acq);
      expect(tag + ' 중개보수 = 중개보수 계산기 + 부가세', num(r[1]), Math.round(await same('fee.html', { price: P }, 'out-fee') * 1.1));
      const reg = await run('registration-cost.html', { price: P, std: Math.round(P * 0.7), discount: 12, acq }, ['out-bond-cost', 'out-total', 'out-acq']);
      expect(tag + ' 채권 할인 = 등기비용 계산기', num(r[2]), num(reg[0]));
      expect(tag + ' 비용 합계 = 등기비용 계산기 + 중개보수', num(r[3]), num(reg[1]) + (num(reg[2]) ? 0 : acq) + num(r[1]));
      expect(tag + ' 계약일 + 잔금일 = 필요한 내 돈', num(r[5]) + num(r[6]), num(r[4]));
    }
    { const ids = ['out-acq', 'out-note'], seen = () => page.isVisible('#first300-field'), F = 'home-buying-cash.html'; let a = await run(F, { price: 6e8 }, ids); expect('현금: 생애최초를 끄면 300만원 칸이 숨음', [await seen(), a[0]].join(' '), 'false 6,600,000원');
      a = await run(F, { price: 6e8, first300: true }, ids); expect('현금: 생애최초가 꺼져 있으면 300만원 칸은 쓰지 않음', a[0], '6,600,000원'); a = await run(F, { price: 6e8, firstHome: true }, ids); expect('현금: 생애최초 200만원', [await seen(), a[0]].join(' '), 'true 4,600,000원');
      a = await run(F, { price: 6e8, firstHome: true, first300: true }, ids); expect('현금: 생애최초 300만원', [a[0], /20%인/.test(a[1])].join(' '), '3,600,000원 false'); a = await run(F, { price: 6e8, firstHome: true, first300: true, large: true }, ids); expect('현금: 85㎡ 초과 감면의 농특세 안내', /20%인 60만원이 농어촌특별세로 더 붙을 수 있습니다/.test(a[1]), true);
      for (const [sit, P, want] of [['adj2', 6e8, true], ['one', 6e8, false], ['adj2', 13e8, false]]) { a = await run(F, { price: P, situation: sit, firstHome: true }, ids); expect(`현금: 오피스텔만 있을 때의 안내 ${sit} ${P / 1e8}억`, /2026년까지 산 오피스텔만 있으면 집을 가진 적이 없는 것으로 보고 중과세율도 쓰지 않습니다/.test(a[1]), want); }
      for (const c of ['p6', 'clear']) { await set({ firstHome: true, first300: true }); await page.click(`.chip[data-preset="${c}"]`); expect(`현금: ${c} 버튼은 300만원 칸을 끔`, await page.isChecked('#first300'), false); } }
    let r = await run('home-buying-cash.html', { price: 6e8, loan: 2.4e8, have: 3.5e8, tenant: 0, move: 5e6 }, ['have-label', 'out-have', 'out-total', 'out-bank']);
    expect('현금 가진 돈이 모자라면', r.join(' '), '모자란 돈 26,303,400원 376,303,400 444,600원');
    expect('현금 대출 비교 표 40% 줄', await page.$$eval('#rows-loan tr', t => t.map(x => [...x.children].map(c => c.textContent.trim()).join(' ')).find(x => x.includes('40%'))), '집값의 40% 240,000,000원 376,303,400원');
    r = await run('home-buying-cash.html', { price: 6e8, loan: 0, tenant: 5.6e8, have: 5.5e7 }, ['have-label', 'out-have']); expect('가진 돈이 계약금보다 적으면 모자란 돈', r.join(' '), '계약하는 날 모자란 돈 5,000,000원');
    r = await run('home-buying-cash.html', { price: 0, loan: 2.4e8 }, ['out-total']); expect('집값을 비우면 대출 비용도 0원', r[0], '0');
    r = await run('home-buying-cash.html', { price: 9e8, tenant: 5e8 }, ['out-total', 'out-own']); expect('현금 이어받는 보증금을 빼면', num(r[1]), 4e8);
    r = await run('home-buying-cash.html', { price: 9e8, loan: 2e8, tenant: 6.8e8 }, ['out-down', 'out-rest', 'out-total', 'out-note']);
    expect('현금 계약금은 필요한 내 돈보다 커도 그대로', [r[0], r[1], num(r[2]) < 9e7, /계약금 9,000만원이 필요한 내 돈보다 많습니다/.test(r[3])].join(' '), '90,000,000원 0원 true true');
    expect('현금 대출 + 보증금이 집값을 넘는 줄', await page.$$eval('#rows-loan tr', t => t.map(x => x.children[2].textContent.trim()).filter(x => x === '집값 초과').length), 4);
    r = await run('home-buying-cash.html', { price: 13e8, firstHome: true }, ['out-note']); expect('현금 생애최초 감면이 안 되는 집 안내', /생애최초 감면은 12억원 이하/.test(r[0]), true);
    r = [await run('home-buying-cash.html', { price: 6e8, loan: 2.4e8, discount: '', ratio: '' }, ['out-total', 'out-down']), await run('home-buying-cash.html', { price: 6e8, loan: 2.4e8 }, ['out-total', 'out-down'])]; expect('현금 할인율·계약금 비율을 비우면 처음 값', r[0].join(' '), r[1].join(' '));
    // 공유 링크·기억하기로 다시 열어도 같은 값. 빈 금액 칸(중개보수 등)이 0원으로 바뀌면 안 된다(2026-12-22)
    const reopen = async (f, o, ids) => { const a = await run(f, o, ids); const q = await page.evaluate(() => { const s = Site.formState(document.getElementById('calc-form')); return Site.buildShareUrl(s); }); await page.goto('about:blank'); await page.goto(q); const b = []; for (const id of ids) b.push(await get(id)); return [a.join(' '), b.join(' ')]; };
    for (const [n, f, o, ids] of [['현금 생애최초 300만원', 'home-buying-cash.html', { price: 6e8, loan: 2.4e8, firstHome: true, first300: true }, ['out-total', 'out-acq']], ['현금 중개보수 빈칸', 'home-buying-cash.html', { price: 6e8, loan: 2.4e8 }, ['out-total', 'out-fee']], ['현금 중개보수 0', 'home-buying-cash.html', { price: 6e8, loan: 2.4e8, fee: '0' }, ['out-total', 'out-fee']],
      ['상가', 'commercial-rent.html', { region: 'seoul', deposit: 5e7, rent: 3e6 }, ['out-total', 'out-rent-cap']], ['보유세 세 채', 'holding-tax.html', { count: 3, p1: 10e8, own1: 'both', p3: 5e8, own3: 'sp', y1: 9e8 }, ['out-total', 'out-jong']], ['연봉 비과세를 지움', 'salary.html', { salary: 5e7, exempt: '' }, ['out-net']]]) {
      const [a, b] = await reopen(f, o, ids); expect(`공유 링크로 다시 열어도 같음: ${n}`, b, a); if (n === '상가') expect('공유 링크로 열어도 제시받은 금액 줄은 숨음', await page.$eval('#row-new-rent', e => e.hidden), true); }
    await run('home-buying-cash.html', { price: 6e8, loan: 2.4e8 }, []); await page.evaluate(() => { const t = document.getElementById('remember-toggle'); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.goto('about:blank'); await page.goto(BASE + 'home-buying-cash.html'); expect('기억하기로 다시 열어도 같음', [await get('out-total'), await page.inputValue('#fee')].join('|'), '371,303,400|'); await page.evaluate(() => localStorage.clear());
    r = await run('home-buying-cash.html', { price: 3e8, loan: 5e8 }, ['out-total', 'out-own', 'out-rest']); expect('대출이 집값보다 커도 음수가 아님', r.every(x => !/[-−]/.test(x)), true);

    // (2) 보유세
    const hold = async (list, extra = {}) => run('holding-tax.html', { count: list.length, ...Object.fromEntries(list.flatMap(([p, own], k) => [[`p${k + 1}`, p], [`own${k + 1}`, own || 'me']])), ...extra }, ['out-prop', 'out-jong', 'out-total', 'out-july', 'out-sept', 'out-dec']);
    for (const P of [3e8, 9e8, 9.5e8, 12e8, 15e8, 20e8, 30e8]) {
      const v = await hold([[P]]), pt = await run('property-tax.html', { price: P, oneHome: true, urban: true }, ['out-total', 'out-july', 'out-sept']);
      expect(`보유세 1주택 ${P / 1e8}억 재산세 = 재산세 계산기`, [v[0], num(v[3]), num(v[4])].join(' '), [pt[0], num(pt[1]), num(pt[2])].join(' '));
      expect(`보유세 1주택 ${P / 1e8}억 종부세 = 종부세 계산기`, v[1], (await run('comprehensive-property-tax.html', { price: P, kind: 'one' }, ['out-total']))[0]);
    }
    expect('보유세 고령·장기보유 공제 = 종부세 계산기', (await hold([[20e8]], { age: 'a70', hold: 'h15' }))[1], (await run('comprehensive-property-tax.html', { price: 20e8, kind: 'one', age: 'a70', hold: 'h15' }, ['out-total']))[0]);
    const h1 = await table('holding-tax.html', '6억원'), h2 = await table('holding-tax.html', '5억 + 5억'); expect('보유세 표 줄 수', h1.length + ' ' + h2.length, '6 3');
    for (const [p, ...w] of h1) expect(`보유세 표 1주택 ${p}`, w.join(' / '), (await hold([[eok(p)]])).slice(0, 3).map(krw).map(x => x === '원' ? '0원' : x).join(' / '));
    for (const [p, ...w] of h2) expect(`보유세 표 ${p}`, w.join(' / '), (await hold(p.split('+').map(x => [eok(x)]))).slice(0, 3).map(krw).join(' / '));
    const ht = (await page.goto(BASE + 'holding-tax.html'), (await page.textContent('main')).replace(/\s+/g, ' ')); const inHold = (l, n) => expect(l, ht.includes(krw(n)), true);
    r = await hold([[10e8, 'me'], [5e8, 'sp']]); expect('부부가 한 채씩 종부세', r[1], '187,200'); inHold('부부가 한 채씩, 본문', r[1]);
    r = await hold([[10e8, 'both'], [5e8, 'both']]); expect('두 채 모두 공동명의 종부세', r[1], '0');
    r = await hold([[10e8], [5e8], [3e8]]); expect('세 채', r.slice(0, 3).join(' '), '4,644,000 2,715,981 7,359,981');
    r = await hold([[20e8, 'both']]); expect('공동명의 1주택 두 방식', [r[1], await get('out-each'), await get('out-asone')].join(' '), '391,016 391,016원 2,275,200원');
    expect('공동명의는 신청 전에도 나이·보유 기간을 고를 수 있음', await page.$eval('#one-fields', e => e.hidden), false);
    r = await hold([[30e8, 'both']], { age: 'a65', hold: 'h10' }); expect('공동명의 비교표에 고른 공제율을 적용', [await get('out-each'), await get('out-asone'), await get('out-asone-rate')].join(' '), '2,816,140원 2,324,160원 70');
    r = await hold([[20e8, 'both']], { special: true }); expect('공동명의 특례 신청', r[1], '2,275,200');
    r = await hold([[15e8]], { y1: 12.5e8 }); expect('과세표준상한 5%', r[0], '2,940,750'); inHold('과세표준상한 예시, 본문', r[0]);
    r = await hold([[15e8]], { y1: 14.9e8 }); expect('조금 오르면 상한에 안 걸림', r[0], '3,429,000');
    // 세부담상한: 작년보다 크게 오르면 재산세 본세 + 종부세가 작년의 150%까지. 상한이 없을 때보다 적고 음수는 아니어야 한다
    const free = num((await hold([[20e8]]))[1]), cap = num((await hold([[20e8]], { y1: 12e8 }))[1]); expect('세부담상한이 걸리면 종부세가 줄어듦', cap >= 0 && cap < free, true);
    r = [(await run('holding-tax.html', { count: 2, p1: 20e8, y1: 10e8, own1: 'me' }, ['out-jong']))[0], (await run('holding-tax.html', { count: 2, p1: 20e8, y1: 10e8, own1: 'sp' }, ['out-jong']))[0]]; expect('둘째 집을 비워도 소유자에 따라 세부담상한이 달라지지 않음', r.join(' '), '1,054,800 1,054,800');
    r = await run('holding-tax.html', { count: 1, p1: 13e8, y1: 7e8 }, ['out-jong', 'out-note']); expect('세부담상한으로 0원이면 그렇게 적음', [r[0], /세부담상한 때문에 0원/.test(r[1]), /공제 안이라/.test(r[1])].join(' '), '0 true false');
    r = await run('holding-tax.html', { count: 1, p1: 1200000100 }, ['out-jong', 'out-note']); expect('상한과 무관하게 0원이면 상한 탓이라 하지 않음', [r[0], /세부담상한 때문/.test(r[1])].join(' '), '0 false');
    await run('holding-tax.html', { count: 3, p1: 10e8, p3: 5e8 }, []); expect('가운데 집을 비워도 집 번호가 맞음', await page.$$eval('#rows-house th', t => t.map(x => x.textContent.slice(0, 3)).join(' ')), '집 1 집 3');
    expect('종부세 세율을 본문에 적음', ht.includes('0.5~2.7%') && ht.includes('2.0~5.0%'), true);
    r = await hold([[10e8], [10e8]]); for (const [f, n] of [['guide-jongbuse-threshold.html', '1,487,127'], ['guide-jongbuse-payment.html', r[1]]]) { await page.goto(BASE + f); const t = (await page.textContent('main')).replace(/\s+/g, ' '); expect(`${f} 여러 채는 집마다 계산한 값과 보유세 계산기 링크`, [t.includes(krw(n)), await page.$$eval('.prose a[href="holding-tax.html"]', a => a.length > 0)].join(' '), 'true true'); }
    r = await run('holding-tax.html', { count: 2, p1: 10e8, p2: 0 }, ['out-total', 'out-jong']); expect('둘째 집을 비워 두어도 음수·NaN 없음', r.every(x => /^[\d,]+$/.test(x)), true);
    // guide-jongbuse-threshold.html 두 채·세 채 표(한 사람 이름, 같은 값의 집)와 본문 예시, 재산세 글의 집 한 채
    { const at = async f => { await page.goto(BASE + f); return (await page.textContent('main')).replace(/\s+/g, ' '); }, tt = await at('guide-jongbuse-threshold.html'), pp = await at('guide-jongbuse-payment.html');
      for (const [n, p, jong, all] of [[2, 5, '248,706', '2,456,706'], [2, 6, '706,752', '3,658,752'], [2, 7.5, '1,487,127', '5,555,127'], [2, 9, '2,526,322', '7,710,322'], [2, 10, '3,426,372', '9,354,372'], [2, 12, '5,646,316', '13,062,316'], [2, 15, '9,175,167', '18,823,167'], [2, 20, '16,835,431', '30,203,431'],
          [3, 4, '789,696', '3,309,696'], [3, 5, '1,707,055', '5,019,055'], [3, 6, '2,791,844', '7,219,844'], [3, 8, '5,964,632', '12,624,632'], [3, 10, '10,027,135', '18,919,135'], [3, 12, '17,668,315', '28,792,315'], [2, 17.295, '12,693,423', null], [3, 11.53, '15,873,919', null]]) {
        const v = await hold(Array.from({ length: n }, () => [Math.round(p * 1e8)])); expect(`종부세 글 ${p}억 × ${n}채`, all ? v[1] + ' ' + v[2] : v[1], all ? jong + ' ' + all : jong);
        expect(`종부세 글 ${p}억 × ${n}채 본문`, tt.includes(krw(v[1])) && (!all || tt.includes(krw(v[2]))), true);
      }
      r = await hold([[14e8], [1e8]]); expect('종부세 글 14억 + 1억', r[1], '1,330,036'); expect('종부세 글 14억 + 1억 본문', tt.includes(krw(r[1])), true);
      // 납부 글: 종부세·농특세로 나눈 값, 분납(500만원 이하는 250만원 넘는 금액, 그 위는 절반, 농특세는 같은 비율), 기한 뒤 3%와 하루 0.022%(150만원 이상만)
      for (const [p, tax, rural, later] of [[7.5, 1239273, 247854, 0], [10, 2855310, 571062, null], [15, 7645973, 1529194, 4587583]]) {
        r = await hold([[p * 1e8], [p * 1e8]]); expect(`납부 글 ${p}억 두 채 합계`, num(r[1]), tax + rural); expect(`납부 글 ${p}억 두 채 본문`, [tax, rural, tax + rural].every(x => pp.includes(krw(x))), true); if (later) expect(`납부 글 ${p}억 두 채 6월 몫`, pp.includes(krw(later)) && pp.includes(krw(tax + rural - later)) && Math.abs((tax + rural) / 2 - later) < 1, true); }
      const l10 = 2855310 - 2500000, r10 = Math.floor(571062 * l10 / 2855310); expect('납부 글 10억 두 채 6월 몫', l10 + r10, 426372); expect('납부 글 10억 두 채 6월 몫 본문', pp.includes(krw(l10 + r10)), true);
      for (const [tax, late] of [[576000, 17280], [1896000, 69393], [3996000, 146253], [6456000, 236289]]) { expect(`납부 글 가산세 ${tax}`, Math.floor(tax * 0.03) + (tax >= 1500000 ? Math.floor(tax * 0.00022 * 30 + 1e-6) : 0), late); expect(`납부 글 가산세 ${tax} 본문`, pp.includes(krw(late)), true); }
      const pt = await at('guide-property-tax.html');
      for (const [p, one, many] of [[6e8, 787200, 1476000], [15e8, 3429000, 4824000]]) { const a = await run('property-tax.html', { price: p, oneHome: true, urban: true }, ['out-total']), b = await run('property-tax.html', { price: p, oneHome: false, urban: true }, ['out-total']); expect(`재산세 글 ${p}`, [num(a[0]), num(b[0])].join(' '), one + ' ' + many); expect(`재산세 글 ${p} 본문`, pt.includes(krw(one)) && pt.includes(krw(many)), true); }
      expect('재산세 글 15억 1주택 재산세 + 종부세', num((await hold([[15e8]]))[2]), 4120200); expect('재산세 글 15억 합계 본문', pt.includes(krw(4120200)), true); }
    r = await run('comprehensive-property-tax.html', { price: 15e8, kind: 'two' }, ['out-total']); expect('종부세 계산기 약식(두 채 10억 + 5억)', r[0], '1,267,200');
    for (const f of ['holding-tax.html', 'comprehensive-property-tax.html']) { await page.goto(BASE + f); const t = (await page.textContent('main')).replace(/\s+/g, ' '); expect(`${f} 약식 차이를 적음`, t.includes('126만 7,200원') && t.includes('148만 7,127원'), true); }

    // (3) 상가 임대료
    const IDS = ['out-total', 'out-rent-cap', 'out-dep-cap', 'out-limit', 'out-apply'];
    const shop = async (region, deposit, rent, extra = {}, ids = IDS) => run('commercial-rent.html', { region, deposit, rent, ...extra }, ids);
    expect('상가 서울 5천/300', (await shop('seoul', 5e7, 3e6)).join(' '), '350,000,000 3,150,000 52,500,000 9억 전부 적용');
    expect('상가 과밀억제권역 1억/500', (await shop('over', 1e8, 5e6)).slice(0, 4).join(' '), '600,000,000 5,250,000 105,000,000 6억 9,000만');
    expect('상가 화성 1억/500은 기준 초과', (await shop('metro', 1e8, 5e6)).slice(0, 4).join(' '), '600,000,000 상한 없음 상한 없음 5억 4,000만');
    for (const [reg, lim] of [['seoul', 9e8], ['over', 6.9e8], ['metro', 5.4e8], ['etc', 3.7e8]]) {   // 경계: 딱 기준이면 적용, 100원이라도 넘으면 아님
      expect(`상가 ${reg} 기준과 같으면 적용`, /상한 없음/.test((await shop(reg, 5e7, (lim - 5e7) / 100))[1]), false);
      expect(`상가 ${reg} 기준을 넘으면 상한 없음`, (await shop(reg, 5e7, (lim - 5e7) / 100 + 1))[1], '상한 없음');
    }
    const lims = await table('commercial-rent.html', '서울'); expect('상가 기준 표', lims.map(x => x[1]).join('/'), '9억원 이하/6억 9,000만원 이하/5억 4,000만원 이하/3억 7,000만원 이하');
    expect('상가 기준 표 월세 한도', lims.map(x => x[2]).join('/'), [9e8, 6.9e8, 5.4e8, 3.7e8].map(l => (l - 5e7) / 1e6 + '만원까지').join('/'));
    r = await shop('seoul', 5e7, 3e6, { first: '2023-04-01', end: '2027-03-31', newRent: 3.3e6, turn: 1e7 }, ['out-window', 'out-ten', 'out-left', 'out-premium', 'out-new-rent', 'out-turn']);
    expect('상가 갱신요구 기간', r[0], '2026-09-30 ~ 2027-02-27'); expect('상가 10년', r[1], '2033-03-31까지'); expect('상가 남은 기간', r[2], '6년');
    expect('상가 권리금 보호 기간', r[3], '2026-09-30 ~ 2027-03-31'); expect('상가 제시 월세', r[4], '10% 인상, 상한보다 150,000원 많음'); expect('상가 보증금 전환 상한', /100,000원/.test(r[5]), true);
    const D = { first: '2016-04-01', end: '2027-03-31' }, W = ['out-window', 'out-window-now', 'out-ten', 'out-left', 'out-note'];
    r = await shop('seoul', 5e7, 3e6, D, W); expect('상가 10년을 채우면 요구할 권리가 없다고 적음', [r[0], /권리가 없습니다/.test(r[1]), r[3]].join(' '), '— true 남은 기간 없음');
    r = await shop('seoul', 5e7, 3e6, { first: '2028-01-01', end: '2027-03-31' }, W); expect('상가 날짜가 뒤바뀌면', [r[2], r[3], /만기와 같거나 늦습니다/.test(r[4])].join(' '), '— — true');
    r = await shop('seoul', 0, 0, { first: '2028-01-01', end: '2027-03-31' }, W); expect('상가 금액 없이 날짜만 넣어도 날짜 안내', /만기와 같거나 늦습니다/.test(r[4]), true);
    r = await shop('seoul', 5e7, 3e6, { first: '2024-02-29', end: '2026-02-28' }, W); expect('상가 2월 29일 시작 10년', r[2] + ' ' + r[3], '2034-02-28까지 8년');
    r = await shop('over', 1e8, 5e6, { newDeposit: 1.5e8, newRent: 4e6 }, ['out-new-dep', 'out-new-rent']); expect('상가 월세를 내리고 보증금을 올리는 제안', r.join(' / '), '50% 인상. 월세를 내리는 조건이 함께 있어 5%와 바로 비교하기 어려움 (환산보증금 6억원 → 5억 5,000만원) / 20% 인하');
    r = await shop('seoul', 5e7, 3e6, { first: '2024-03-01', end: '2030-02-28' }, W); expect('상가 남은 기간 말일', r[2] + ' ' + r[3], '2034-02-28까지 4년');
    r = await shop('over', 1e8, 5e6, { newDeposit: 5e7, newRent: 5.75e6 }, ['out-new-rent', 'out-new-dep']); expect('상가 보증금을 월세로 돌린 몫을 뺌', r.join(' / '), '15% 인상. 보증금을 월세로 돌린 몫 500,000원을 빼면 5% 인상, 5% 안 / 50% 인하');
    r = await shop('seoul', 5e7, 0, { newRent: 1e6 }, ['out-new-rent']); expect('상가 월세가 0원이던 곳', [r[0], await page.$eval('#row-new-rent', e => e.hidden)].join(' '), '지금 0원이라 인상률을 낼 수 없음 false');
    r = await shop('seoul', 5e7, 3e6, { turn: 6e7 }, ['out-note']); expect('상가 돌릴 보증금이 더 크면 안내', /지금 보증금보다 많습니다/.test(r[0]), true);
    // 갱신 계산기: 만기에서 달을 뺄 때 그 달에 같은 날이 없으면 말일로 센다. 다음 달로 넘기면 요구 마감일이 하루에서 사흘 늦게 나온다(2026-12-22 고침)
    for (const [s, w] of [['2025-04-30', '2027-04-30 2026-10-30 2027-02-27'], ['2025-04-29', '2027-04-29 2026-10-29 2027-02-27'], ['2025-08-31', '2027-08-31 2027-02-28 2027-06-29'], ['2025-03-31', '2027-03-31 2026-09-30 2027-01-30'], ['2025-05-20', '2027-05-20 2026-11-20 2027-03-19']]) {
      r = await run('renewal.html', { start: s, months: 24 }, ['out-end', 'out-wstart', 'out-wend']); expect(`갱신 요구 기간 ${s} 시작`, r.join(' '), w); }
    await ctx.clock.setFixedTime(new Date(2027, 3, 30, 9, 0, 0)); r = await run('renewal.html', { start: '2025-03-01', months: 24 }, ['out-terminate']); expect('묵시적 갱신 해지일: 말일에 통지하면 석 달 뒤 말일', r[0], '2027-07-31'); await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    await page.goto(BASE + 'guide-commercial-rent.html'); const gt = (await page.textContent('main')).replace(/\s+/g, ' ');
    for (const s of ['3억 5,000만원', '315만원', '5,250만원', '525만원', '8억 8,000만원', '819만원', '9억 2,400만원', '2026년 9월 30일부터 2027년 2월 27일까지', '2033년 3월 31일까지', '월 10만원']) expect(`상가 글 「${s}」`, gt.includes(s), true);
    r = await shop('seoul', 1e8, 7.8e6, {}, ['out-total', 'out-after', 'out-rent-cap']); expect('상가 글 기준을 넘게 되는 예시', r.map(num).map(krw).join('/'), '8억 8,000만원/9억 2,400만원/819만원');
    for (const w of [320, 360, 390, 412, 1280]) for (const [f, pr] of [['home-buying-cash.html', 'p9'], ['holding-tax.html', 'two'], ['holding-tax.html', 'joint20'], ['commercial-rent.html', 'a'], ['commercial-rent.html', 'c']]) {
      await page.setViewportSize({ width: w, height: 844 }); await fresh(f); await page.click(`[data-preset="${pr}"]`); if (f === 'commercial-rent.html') await set({ newRent: 3300000, newDeposit: 60000000, turn: 20000000 }); await page.waitForTimeout(80);
      expect(`${f} 예시 ${pr} 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap')].every(e => e.scrollWidth <= e.clientWidth + 1)), true);
    }
    // 모든 계산기: 예시 버튼을 눌러 긴 금액이 나와도 폭 320px에서 화면이 옆으로 밀리지 않는다(2026-12, 결과 요약 칸이 밀어냈음)
    await page.setViewportSize({ width: 320, height: 844 });
    const wide = []; let tried = 0;
    for (const f of PAGES) { if (!/data-preset=/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))) continue; await fresh(f);
      for (const p of await page.$$eval('[data-preset]', e => e.map(x => x.dataset.preset))) { tried++; await page.evaluate(v => document.querySelector(`[data-preset="${v}"]`).click(), p); if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(f + '/' + p); } }
    expect('예시를 넣어도 320px에서 화면이 밀리지 않음', wide.join(','), ''); expect('예시를 눌러 본 수', tried > 60, true);
    await page.setViewportSize({ width: 390, height: 844 });
  }

  // 청약 경쟁률·당첨 가점(2026-12-22): 저장소에는 빈 자료를 두므로 가짜 자료로 그린 쪽을 끼워 넣어 시험한다
  {
    const { execFileSync } = require('child_process');
    const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sample/applyhome_sample.json'), 'utf8')), URL_ = '**/subscription-results.html*';
    const serve = async (data, hash = '') => { await page.unroute(URL_).catch(() => {}); const body = execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_results.py')], { input: JSON.stringify(data), encoding: 'utf8' });
      await page.route(URL_, x => x.fulfill({ contentType: 'text/html; charset=utf-8', body })); await page.goto('about:blank'); await page.goto(BASE + 'subscription-results.html' + hash); return body; };
    const seen = () => page.$$eval('.res:not([hidden])', e => e.length), note = async () => (await get('my-note')).split('이하였습니다')[0].trim();
    const body = await serve(sample);
    expect('경쟁률 처음에는 아파트만', [await get('n-res'), await seen()].join(' '), '5곳 5'); expect('경쟁률 가짜 자료 수', sample.results.length, 6);
    expect('경쟁률: 넣은 글자가 태그로 풀리지 않음', !/<b>굵게/.test(body), true);
    expect('경쟁률: 접수가 끝난 달별 표', await page.$$eval('#res-month tbody tr', t => t.map(r => [...r.children].map(c => c.textContent).join('/')).join(' | ')), '2026년 9월/2곳/39.8 대 1/62.0점 | 2026년 8월/2곳/1.9 대 1/24.0점 | 2026년 7월/1곳/9 대 1/48.0점');
    expect('경쟁률 쪽에서 커트라인 글로 이음', await page.$$eval('main .prose a[href="guide-subscription-cutoff.html"]', a => a.length), 1);
    await page.fill('#my', '60'); expect('내 가점 60점', await note(), '고른 단지에서 당첨 가점이 나온 주택형 5개 가운데 3개(3곳)는 최저 당첨 가점이 60점');
    expect('내 가점 표시된 줄', await page.$$eval('.res tr.hit', e => e.length), 3);
    await page.fill('#my', '999'); expect('84점을 넘게 넣어도 84점으로', /84점$/.test(await note()), true); await page.fill('#my', '');
    expect('가점을 지우면 표시도 지움', await page.$$eval('.res tr.hit, .res.has-hit', e => e.length), 0);
    await page.click('#r-region .chip[data-v="서울"]'); const seoul = sample.results.filter(x => x.region === '서울' && x.src !== 'remndr').length; expect('경쟁률 지역 거르기', await seen(), seoul);
    await serve(sample, '#my=54'); expect('가점 계산기에서 넘어오면 점수가 채워짐', await page.inputValue('#my'), '54'); expect('넘어온 점수는 주소에서 지움', await page.evaluate(() => location.hash + typeof Site.myScore), 'string');
    await serve(sample, '#r-9006'); expect('달력에서 넘어온 무순위 단지를 펼침', await page.$eval('#r-9006', e => e.open && !e.hidden), true);
    for (const w of [320, 360, 390, 412, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await serve(sample); await page.$$eval('details.res', d => d.forEach(x => { x.open = true; })); await page.waitForTimeout(80);
      expect(`경쟁률 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); }
    await page.setViewportSize({ width: 390, height: 844 });
    // 해당지역 점수가 없는 주택형은 어느 지역 점수인지 적고, 달력에서 넘어온 단지는 헤더에 가리지 않는다
    expect('해당지역 점수가 없으면 지역을 적음', /기타경기 기준/.test(body), true);
    for (const w of [390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await serve(sample, '#r-9004'); await page.waitForTimeout(500); expect(`넘어온 단지 이름이 헤더 아래에 보임(${w}px)`, await page.evaluate(() => { const e = document.querySelector('#r-9004 .t'), b = e.getBoundingClientRect(), x = document.elementFromPoint(b.left + 5, b.top + 5); return !!x && !!x.closest('#r-9004'); }), true); }
    await page.setViewportSize({ width: 390, height: 844 });
    // 지역을 골라 둔 채 다른 지역 단지로 넘어와도 보이고, 열린 쪽에서 점수 주소로 바뀌어도 받는다
    await serve(sample); await page.click('#r-region [data-v="서울"]'); const far = await page.$$eval('.res', c => (c.find(x => x.getAttribute('data-region') !== '서울') || {}).id);
    await page.evaluate(h => { location.hash = h; }, far); await page.waitForTimeout(150); expect('다른 지역을 고른 채 넘어온 단지도 보임', await page.$eval('#' + far, e => !e.hidden && e.open), true);
    await page.evaluate(() => { location.hash = 'my=61'; }); await page.waitForTimeout(150); expect('열린 쪽에서 점수 주소로 바뀌면 받고 지움', [await page.inputValue('#my'), page.url().includes('my=')].join(' '), '61 false');
    // 달력 날짜 칸의 단지 이름은 경쟁률이 있어도 모집공고로 이어진다
    { const it = sample.items.find(x => x.src === 'apt' && x.url && x.r1 && Object.values(x.r1).length), U2 = '**/subscription-schedule.html*';
      const html = execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_schedule.py')], { input: JSON.stringify({ ...sample, results: [{ ...sample.results[0], src: it.src, id: it.id }] }), encoding: 'utf8' });
      await page.route(U2, x => x.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await page.goto('about:blank'); await page.goto(BASE + 'subscription-schedule.html#apt/' + Object.values(it.r1)[0][0]); await page.waitForTimeout(150);
      expect('달력에 「경쟁률 보기」가 있음', html.includes('경쟁률 보기'), true); const hrefs = await page.$$eval('#cal-day a', a => a.map(x => x.href)); expect('달력 날짜 칸 링크는 공고로', hrefs.length > 0 && hrefs.every(h => !/subscription-results/.test(h)), true); await page.unroute(U2); }
    const none = await serve({ ...sample, results: [] }); expect('경쟁률 자료가 없으면 검색 제외·안내만', /noindex/.test(none) && !/id="res-list"/.test(none), true);
    await page.unroute(URL_); await page.goto(BASE + 'subscription-results.html'); expect('저장소의 경쟁률 쪽은 빈 자료', await page.$$eval('.res', e => e.length), 0);
    // 가점 계산기에서 계산한 점수를 그대로 들고 넘어간다
    await fresh('subscription.html'); expect('가점 계산기에 아무것도 넣지 않으면 점수를 들고 가지 않음', await page.$eval('main a[href^="subscription-results.html"]', a => a.getAttribute('href')), 'subscription-results.html'); await page.fill('#birth', '1990-01-01'); await page.fill('#account', '2015-01-01'); const pt = Number((await get('out-total')).replace(/\D/g, ''));
    expect('가점 계산기 → 당첨 가점 링크에 내 점수', await page.$eval('main a[href^="subscription-results.html"]', a => a.getAttribute('href')), 'subscription-results.html#my=' + pt);
  }

  // ------------------------------------------------------------ 자동차세 연납 계산기, LH 임대 모집공고, 네이버 알림(IndexNow) (2026-12-29)
  // 계산기의 상수와 안내 글(guide-car-tax-prepay)의 표가 같은지 견주고, 식은 여기서 따로 셈한다
  { await fresh('guide-car-tax-prepay.html'); const TB = await page.$$eval('main .tbl', t => t.map(x => [...x.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())))), W = x => Number(x.replace(/[^\d만]/g, '').replace(/^(\d+)만(\d*)$/, (m, a, b) => String(a * 10000 + Number(b || 0))));
    await fresh('car-tax.html'); expect('자동차세: 처음에는 비어 있음', await get('out-pre'), '0');
    const run = async (cc, y, half = 'h1', fuel = 'gas') => { await page.evaluate(([f, h]) => { document.querySelector(`input[name="fuel"][value="${f}"]`).click(); document.querySelector(`input[name="half"][value="${h}"]`).click(); }, [fuel, half]); if (fuel === 'gas') { await page.fill('#cc', String(cc)); await page.fill('#regYear', String(y)); } return page.evaluate(() => ['out-full', 'out-pre', 'out-save'].map(i => Number(document.getElementById(i).textContent.replace(/,/g, ''))).join('/')); };
    for (const [i, cc] of [998, 1598, 1998, 2497, 3342].entries()) expect(`자동차세 ${cc}cc 새 차 = 안내 글`, await run(cc, 2026), TB[0][i].slice(1).map(W).join('/'));
    expect('자동차세 전기차 = 안내 글', await run(0, 0, 'h1', 'ev'), TB[0][5].slice(1).map(W).join('/')); expect('전기차는 배기량 칸이 없음', await page.isVisible('#cc'), false);
    expect('전기차 6월 1년치 = 안내 글', [await get('out-june'), await get('out-dec'), fs.readFileSync(path.join(ROOT, 'guide-car-tax-prepay.html'), 'utf8').includes('12만 6,750원')].join(' '), '126,750 0 true'); await fresh('car-tax.html');
    for (const [i, age] of [1, 3, 5, 7, 10, 12].entries()) if (age > 1) expect(`자동차세 1,998cc ${age}년째 = 안내 글`, await run(1998, 2028 - age), TB[1][i].slice(1).map(W).join('/'));
    { const f = x => Math.floor(x / 10 + 1e-7) * 10, m = f(1998 * 200 * (1 - (0.2 + 0.25) / 2)), k = m - f(m * 334 / 365 * 0.05), a = m + f(m * 0.3), b = k + f(k * 0.3); expect('자동차세 7~12월 등록: 상반기는 한 살 적게', await run(1998, 2021, 'h2'), [a, b, a - b].join('/')); expect('자동차세 7~12월 등록 경감 표시', await get('out-age'), '상반기 −20%, 하반기 −25%');
      const h = 1998 * 100 * 0.75, c = [f(h * 0.05), f(h / 2 * 0.05)]; expect('자동차세 6월·9월 공제는 하반기 세금의 5%', await page.$$eval('#pre-body tr td:nth-child(2)', t => t.slice(2).map(x => Number(x.textContent.replace(/\D/g, ''))).join('/')), c.map(x => a - (m - x) - f((m - x) * 0.3)).join('/')); }
    await run(1598, 2022); expect('자동차세 6월 + 12월 = 1년', await page.evaluate(() => { const n = i => Number(document.getElementById(i).textContent.replace(/,/g, '')); return n('out-june') + n('out-dec') === n('out-full'); }), true);
    expect('자동차세 달마다 줄어드는 돈이 작아짐', await page.$$eval('#pre-body tr td:nth-child(2)', t => { const v = t.map(x => Number(x.textContent.replace(/\D/g, ''))); return v.length === 4 && v.slice(1).every((x, i) => x < v[i]); }), true);
    await run(998, 2026); expect('경차는 6월에 1년치', [await get('out-dec'), await page.$$eval('#pre-body tr', t => t.length)].join(' '), '0 2'); expect('경차 1월에 더 줄어드는 돈', (await get('out-note')).includes('약 2,160원'), true);
    await run(1600, 2027); expect('자동차세 2027년 등록은 계산하지 않음', [await get('out-pre'), (await get('out-note')).includes('2026년까지')].join(' '), '0 true');
    await run(1600, 2026); const a16 = await get('out-full'); await run(1601, 2026); expect('자동차세 1,600cc와 1,601cc 단가', [a16, await get('out-full')].join(' '), [1600 * 140 * 1.3, 1601 * 200 + Math.floor(1601 * 200 * 0.03) * 10].map(x => Math.round(x).toLocaleString('en-US')).join(' '));
    await fresh('car-tax.html'); expect('자동차세 등록한 해 표', await page.$$eval('.prose .tbl tbody tr', t => t.map(r => [...r.children].map(c => c.textContent)).filter(r => /^\d{4}년$/.test(r[0])).every(r => { const n = 2027 - parseInt(r[0]) + 1; return r[1] === n + '년째' && r[2] === Math.min(n - 2, 10) * 5 + '%'; })), true); }
  // 자료 쪽 제목 옆 「홈 화면에 추가」 단추(2026-12-29): 쪽마다 그 쪽을 여는 매니페스트, 기기마다 다른 안내
  { const ADD = ['apt-price', 'lh-rental', 'subscription-results', 'subscription-schedule'], UA = { ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', naver: 'Mozilla/5.0 (Linux; Android 15; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.0.0)', android: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', pc: '' };
    expect('추가 단추가 있는 쪽', PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('id="add-btn"')).join(), ADD.map(f => f + '.html').join());
    for (const f of ADD) { const m = JSON.parse(fs.readFileSync(path.join(ROOT, `manifest-${f}.json`), 'utf8')); expect(`${f} 매니페스트`, [m.id, m.start_url, new RegExp(`rel="manifest" href="manifest-${f}\\.json"`).test(fs.readFileSync(path.join(ROOT, f + '.html'), 'utf8')), m.icons.every(i => fs.existsSync(path.join(ROOT, i.src)))].join(' '), `./${f}.html ./${f}.html true true`); }
    for (const [k, want] of [['ios', '공유 단추'], ['naver', '크롬에서 이 단추를 한 번 더'], ['android', '브라우저 메뉴'], ['pc', 'Ctrl + D']]) {
      const c = await browser.newContext({ ...(UA[k] ? { userAgent: UA[k], isMobile: true, hasTouch: true } : {}), viewport: UA[k] ? { width: 360, height: 760 } : { width: 1000, height: 760 }, serviceWorkers: 'block' }), p = await c.newPage(); await p.route(u => !u.href.startsWith(BASE), r => r.abort());
      await p.goto(BASE + 'lh-rental.html'); const label = (await p.innerText('#add-btn')).trim().replace(/\s+/g, ' '), shut = await p.isVisible('#add-tip'); await p.click('#add-btn');
      expect(`추가 안내(${k})`, [label, shut, (await p.innerText('#add-tip')).includes(want), await p.getAttribute('#add-btn', 'aria-expanded'), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)].join(' '), `＋ ${UA[k] ? '홈 화면에 추가' : '즐겨찾기 추가'} false true true true`);
      expect(`크롬으로 열기(${k})`, await p.$$eval('#add-tip a', a => a.map(x => x.getAttribute('href').replace(/^intent:\/\/.*(\/lh-rental\.html#Intent;)/, '$1')).join()), k === 'naver' ? '/lh-rental.html#Intent;scheme=https;package=com.android.chrome;end' : '');
      await p.click('#add-btn'); expect(`추가 안내 닫힘(${k})`, await p.isVisible('#add-tip'), false);
      if (k === 'android') { await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked = (window.asked || 0) + 1; }; window.dispatchEvent(e); }); await p.click('#add-btn'); expect('설치 창을 받았으면 바로 띄움', [await p.evaluate(() => window.asked), await p.isVisible('#add-tip')].join(' '), '1 false');
        await p.click('#add-btn'); await p.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.asked++; }; window.dispatchEvent(e); }); const say = await p.innerText('#add-tip p'); await p.click('#add-tip button'); expect('안내를 펼친 사이에 설치 창이 오면 추가 단추로', [say, await p.evaluate(() => window.asked), await p.isVisible('#add-tip')].join(' '), '이제 바로 추가할 수 있습니다. 2 false'); }
      await c.close(); } }
  { const { execFileSync } = require('child_process'), URL_ = '**/lh-rental.html*';
    const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sample/applyhome_sample.json'), 'utf8')), one = sample.items.find(x => x.kind === 'LH 임대');
    const mk = (n, sub, region, close, rcpt = [], more = {}) => ({ ...one, id: 'T' + n, name: `시험 ${n} ${sub} <b>굵게</b>`, sub, region, close, rcpt, ...more });
    const items = [mk(1, '국민임대', '경기', '2026-09-23', ['2026-09-18', '2026-09-23']), mk(2, '행복주택', '서울', '2026-09-30', ['2026-09-28', '2026-09-30'], { winner: '2026-12-20' }), mk(3, '영구임대', '광주·전남', '2026-09-21'), mk(4, '국민임대', '경기', '2026-09-18', ['2026-09-16', '2026-09-18']),
      ...Array.from({ length: 12 }, (_, i) => mk(10 + i, '매입임대', '부산', '2026-10-' + (10 + i), ['2026-10-05', '2026-10-' + (10 + i)]))];
    const serve = async d => { await page.unroute(URL_).catch(() => {}); const body = execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_lh.py')], { input: JSON.stringify(d), encoding: 'utf8' }); await page.route(URL_, x => x.fulfill({ contentType: 'text/html; charset=utf-8', body })); await page.goto('about:blank'); await page.goto(BASE + 'lh-rental.html'); return body; };
    const data = { ...sample, items }, body = await serve(data), seen = () => page.$$eval('#lh-open .lh-item:not([hidden]) h4', e => e.map(x => x.textContent.split(' ')[1]).join(','));
    expect('LH 임대: 제목에 받은 달과 유형', /<title>LH 임대 모집공고 — 2026년 9월 국민임대·행복주택·영구임대 신청 일정/.test(body), true); expect('LH 임대: 자료가 있으면 검색 대상', execFileSync('python3', ['-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import site_core as s; print(s.is_noindex(s.LH_PAGE), s.is_noindex(s.APT_PAGE))', path.join(__dirname, 'build')], { encoding: 'utf8', env: { ...process.env, APPLYHOME_FILE: path.join(__dirname, 'data/sample/applyhome_sample.json') } }).trim(), 'False True'); expect('LH 임대: 넣은 글자가 태그로 풀리지 않음', /<b>굵게/.test(body), false);
    expect('LH 임대: 마감이 가까운 순서로 10건', [await get('lh-n'), await seen()].join(' '), '15건 3,1,2,10,11,12,13,14,15,16');
    expect('LH 임대: 오늘 상태', await page.$$eval('#lh-open .sch-state', e => e.slice(0, 3).map(x => x.textContent).join(' / ')), '오늘 마감 / 접수 중 · 마감 D-2 / 신청 D-7');
    expect('LH 임대: 끝난 공고는 접힌 칸으로', [await get('lh-done-n'), await page.$$eval('#lh-done .lh-item', e => e.length), await page.$eval('#lh-done-box', e => e.open)].join(' '), '1건 1 false');
    await page.click('#lh-all'); expect('LH 임대: 나머지 더 보기', (await seen()).split(',').length, 15);
    await page.selectOption('#lh-region', '경기'); expect('LH 임대: 지역으로 거르기', await seen(), '1'); await page.selectOption('#lh-sub', '행복주택'); expect('LH 임대: 맞는 공고가 없으면 안내', await page.isVisible('#lh-none'), true);
    await page.selectOption('#lh-region', ''); expect('LH 임대: 유형으로 거르기', await seen(), '2');
    expect('LH 임대: 유형별 표(받은 날 마감 전만)', await page.$$eval('#lh-sum tbody tr', t => t.map(r => [...r.children].map(c => c.textContent).join(' ')).join(' / ')), '국민임대 1건 경기 / 행복주택 1건 서울 / 영구임대 1건 광주·전남 / 매입임대 12건 부산');
    expect('LH 임대: 공고 링크는 LH·새 창', await page.$$eval('#lh-open .sch-foot a', a => a.every(x => /^https:\/\/apply\.lh\.or\.kr\//.test(x.href) && x.target === '_blank' && x.rel === 'noopener')), true);
    { const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/data/guide_stats.json'), 'utf8')).lh, k = n => g.kinds.find(x => x.name === n).median; expect('LH 임대: 발표까지 걸린 날', (await page.innerText('main')).includes(`국민임대는 ${k('국민임대')}일, 행복주택은 ${k('행복주택')}일`), true); }
    for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(80); expect(`LH 임대 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); }
    await page.setViewportSize({ width: 390, height: 844 });
    const none = await serve({ ...sample, items: [] }); expect('LH 임대: 자료가 없으면 검색 제외·안내만', /noindex/.test(none) && !/id="lh-open"/.test(none), true); await page.unroute(URL_);
    // 마이홈 공고(2026-12-29): 받는 스크립트로 지어낸 응답을 정리해 LH 임대 쪽과 공공분양 쪽을 함께 본다
    { const os = require('os'), out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mh-')), 'm.json'), py = (a, input) => execFileSync('python3', ['-B', ...a], { encoding: 'utf8', input });
      const log = py([path.join(__dirname, 'data/fetch_myhome.py'), '--raw', path.join(__dirname, 'data/sample/myhome_raw_sample.json'), '--out', out, '--now', '2026-09-21T06:20+09:00']), mh = JSON.parse(fs.readFileSync(out, 'utf8'));
      expect('마이홈: 정정 전·취소·오래된·날짜 없는 공고는 빠짐', mh.items.map(x => x.id).join(), '2,4,6,1,10,5,21,23,22'); expect('마이홈: 받은 기록에 공고 수', /rent: 23줄에서 공고 6건[^]*sale: 7줄에서 공고 3건/.test(log), true);
      expect('마이홈: 지방공사 누리집 주소는 싣지 않음', mh.items.filter(x => x.org !== 'LH').map(x => x.url + x.page).join(), 'https://www.myhome.go.kr/hws/portal/sch/selectRsdtRcritNtcDetailView.do?pblancId=6,https://www.myhome.go.kr/hws/portal/sch/selectLttotHouseDetailView.do?pblancId=23');
      expect('마이홈: 지역 묶음', mh.items.map(x => x.region).join(), '전북,경기,경기,경기,전국,경북 대구,경기,강원,경북');
      const keep = fs.readFileSync(out, 'utf8'), bad = path.join(path.dirname(out), 'bad.json'); fs.writeFileSync(bad, '{"rent": [], "sale": []}'); py([path.join(__dirname, 'data/fetch_myhome.py'), '--raw', bad, '--out', out, '--now', '2026-09-22T06:20+09:00']); expect('마이홈: 0건이 오면 지난 자료를 그대로', fs.readFileSync(out, 'utf8') === keep, true);
      const lhOnly = mk(1, '국민임대', '경기', '2026-09-23', ['2026-09-18', '2026-09-23'], { id: '9001' }), html = await serve({ ...sample, items: [lhOnly], myhome: mh }), names = () => page.$$eval('#lh-open .lh-item:not([hidden]) h4', e => e.map(x => x.textContent).join(' / '));
      expect('LH 임대 + 마이홈: 같은 공고는 하나로, 마감이 가까운 순서', await names(), '[시험본부] 청년 매입임대 <b>모집</b> / [정정공고]처음 공고 / 지방공사 행복주택 / 시험 1 국민임대 <b>굵게</b> / 전국 전세임대 / 상시 모집 공고'); expect('LH 임대 + 마이홈: 넣은 글자가 태그로 풀리지 않음', /<b>모집|<b>굵게/.test(html), false);
      const cardOf = t => page.$$eval('#lh-open .lh-item', (e, t) => { const c = e.find(x => x.querySelector('h4').textContent.includes(t)); return [c.querySelector('.sch-tags').innerText.replace(/\s*\n\s*/g, ' | '), [...c.querySelectorAll('.homes li')].map(x => x.textContent.replace(/\u00a0/g, ' ')).join(' / '), c.querySelector('.homes-area') ? c.querySelector('.homes-area').textContent : '', c.querySelector('.sch-foot a').textContent + ' ' + new URL(c.querySelector('.sch-foot a').href).host].join(' ; '); }, t);
      expect('LH 공고에 단지별 보증금·월세', await cardOf('시험 1'), '접수 중 · 마감 D-9 | 경기 | LH 임대 | 국민임대 ; 시험단지1수원시 · 10세대 모집보증금 3,400만원 · 월 13만 6,000원 / 시험단지1-2수원시 · 10세대 모집보증금 2,000만원 · 월 9만 500원 ;  ; LH 공고 보기 apply.lh.or.kr');
      expect('매입임대는 모집 지역만', (await cardOf('매입임대')).split(' ; ').slice(1, 3).join(), ',모집 지역 정읍시, 전주시'); expect('지방공사 공고는 마이홈으로', (await cardOf('지방공사')).replace(/ ; .* ; /, ' ; '), '접수 중 · 마감 D-4 | 경기 | 시험도시공사 | 행복주택 ; 마이홈에서 공고 보기 www.myhome.go.kr');
      expect('상시 모집은 D-day 없이, 연도까지', [(await cardOf('상시')).split(' ; ')[0], await page.$$eval('#lh-open .sch', e => e.at(-1).querySelector('.sch-dates [data-r] b').textContent)].join(' '), '접수 중 | 경북 · 대구 | LH 임대 | 50년 공공임대 2026.3.24~2027.12.31');
      await page.selectOption('#lh-region', '대구'); expect('시·도가 둘인 공고와 전국 공고는 어느 쪽을 골라도 나옴', await names(), '전국 전세임대 / 상시 모집 공고');
      const only = await serve({ ...sample, items: [], got: {}, fetched: '', myhome: mh }); expect('LH 자료가 비어도 마이홈 공고로 그림', [/2026년 9월 LH 임대 모집공고/.test(only.replace(/&nbsp;/g, ' ')), await page.$$eval('#lh-open .lh-item', e => e.length)].join(' '), 'true 6'); await page.unroute(URL_);
      const SALE = '**/public-sale.html*', sale = async m => { await page.unroute(SALE).catch(() => {}); const body = py([path.join(__dirname, 'build/pages_lh.py'), 'sale'], JSON.stringify({ myhome: m })); await page.route(SALE, x => x.fulfill({ contentType: 'text/html; charset=utf-8', body })); await page.goto('about:blank'); await page.goto(BASE + 'public-sale.html'); return body; };
      expect('공공분양 제목에 받은 달', /<title>공공분양·LH 잔여세대 선착순 분양 — 2026년 9월/.test(await sale(mh)), true);
      expect('자료가 묵었을 때 안내에 LH와 마이홈', await page.$$eval('#lh-stale a', a => a.map(x => new URL(x.href).host).join()), 'apply.lh.or.kr,www.myhome.go.kr');
      expect('공공분양: 새 분양 먼저, 그다음 마감 순서', await page.$$eval('#lh-open .sch-tags', e => e.map(x => x.innerText.replace(/\s*\n\s*/g, ' | ')).join(' / ')), '접수 중 · 내일 마감 | 경기 | 새로 분양 | LH / 접수 중 | 강원 | 잔여세대 | 시험개발공사 / 접수 중 | 경북 | 잔여세대 | LH');
      expect('공공분양 단지별 금액', await page.$$eval('#lh-open .homes li', e => e.map(x => x.textContent.replace(/\u00a0/g, ' ')).join(' / ')), '시험단지21수원시 · 10세대4억원 · 계약금 4,000만원 / 시험단지22포항시 북구 · 14세대1억 7,500만원 · 계약금 1,750만원 / 시험단지22-2포항시 남구1억 200만원 · 계약금 1,200만원 / 시험단지22-3포항시 남구1억 300만원 · 계약금 1,300만원 / 시험단지22-4포항시 남구1억 400만원 · 계약금 1,400만원 / 시험단지22-5포항시 남구1억 500만원 · 계약금 1,500만원');
      expect('공공분양: 셋이 넘으면 접음', [await page.$$eval('#lh-open .homes-more summary', e => e.map(x => x.textContent).join()), await page.$$eval('#lh-open .homes-more', e => e.some(x => x.open))].join(' '), '나머지 2곳 더 보기 false');
      expect('공공분양 지역별 표', await page.$$eval('#sale-sum tbody tr', t => t.map(r => [...r.children].map(c => c.textContent).join(' ')).join(' / ')), '경기 1곳 4억원 4억원 / 경북 5곳 1억 200만원 1억 7,500만원'); await page.selectOption('#lh-sub', '잔여세대'); expect('공공분양 방식으로 거르기', await get('lh-n'), '2건');
      for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(80); expect(`공공분양 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .homes li')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); } await page.setViewportSize({ width: 390, height: 844 });
      expect('공공분양: 자료가 없으면 검색 제외·안내만', /noindex/.test(await sale({ fetched: '', items: [] })) && !(await page.$('#lh-open')), true); await page.unroute(SALE);
      await fresh('acquisition-tax.html'); await page.fill('#price', '200000000'); expect('공공분양 쪽의 2억원 취득세', [await page.evaluate(() => Site.calcs === undefined), (await page.innerText('main')).includes('2,200,000')].pop(), true);
      expect('마이홈 자료가 있으면 검색 대상, 달력에 링크', py(['-c', 'import sys, os; os.environ["MYHOME_FILE"] = sys.argv[2]; sys.path.insert(0, sys.argv[1]); import site_core as s, pages_schedule as p; print(s.is_noindex(s.SALE_PAGE), s.is_noindex(s.LH_PAGE), "public-sale.html" in p.sale_link())', path.join(__dirname, 'build'), out]).trim(), 'False False True'); }
    // 네이버 알림: 바뀐 쪽만, 날마다 바뀌는 쪽은 날짜만 견준다. 열쇠 파일은 주소와 내용이 같아야 한다
    const KEY = /^INDEXNOW_KEY = "([0-9a-f]{32})"/m.exec(fs.readFileSync(path.join(ROOT, 'tools/build/site_core.py'), 'utf8'))[1]; expect('IndexNow 열쇠 파일', fs.readFileSync(path.join(ROOT, KEY + '.txt'), 'utf8'), KEY);
    const py = `import sys,json; sys.path.insert(0, sys.argv[1]); import indexnow as i
sm = "".join(f"<loc>https://x.test/{f}</loc>" for f in ("", "a.html", "apt-price.html")); d = lambda h, a: {"index.html": {"modified": "2026-01-01", "hash": "1"}, "a.html": {"modified": "2026-01-01", "hash": h}, "apt-price.html": {"modified": a, "hash": h}}
o = i.marks(sm, d("1", "2026-01-01")); print(json.dumps([i.changed(o, {}), i.changed(i.marks(sm, d("2", "2026-01-01")), o), i.changed(i.marks(sm, d("2", "2026-01-02")), o), i.body(["https://x.test/a.html"], "k")]))`;
    expect('IndexNow: 바뀐 쪽만 고름', execFileSync('python3', ['-B', '-c', py, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim(), '[["https://x.test/", "https://x.test/a.html", "https://x.test/apt-price.html"], ["https://x.test/a.html"], ["https://x.test/a.html", "https://x.test/apt-price.html"], {"host": "x.test", "key": "k", "keyLocation": "https://x.test/k.txt", "urlList": ["https://x.test/a.html"]}]'); }

  // ------------------------------------------------------------ 아파트 실거래가·전세가율과 계산기의 「실거래가 불러오기」 (2026-12-27)
  // 저장소에는 자료가 없으므로 지어낸 계약(sample/aptprice_raw_sample.json)을 받는 스크립트의 식으로 셈해, 가짜 주소(http://apt.test)에서 그 자료로 그린 쪽을 연다
  { const { execFileSync } = require('child_process'), os = require('os'), T = 'http://apt.test/';
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'apt-')), 'a.json'), py = (f, a, input) => execFileSync('python3', ['-B', path.join(__dirname, f), ...a], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
    py('data/fetch_aptprice.py', ['--raw', path.join(__dirname, 'data/sample/aptprice_raw_sample.json'), '--out', tmp]); const raw = fs.readFileSync(tmp, 'utf8'), data = JSON.parse(raw);
    const j = data.regions['11110'];
    expect('실거래가 셈: 직거래·해제·갱신·월세·면적 없는 신고를 뺌(월세 갱신은 월세로)', JSON.stringify([j.g.m.s, j.g.m.sm, j.g.m.j, j.g.m.jm, j.g.m.direct, j.g.m.cancel, j.g.m.renew, j.g.m.w, j.g.m.odd]), '[7,100000,6,61000,1,1,1,2,1]');
    expect('실거래가 셈: 85㎡는 60~85㎡, 85.4㎡는 85㎡ 초과', j.h.filter(h => h[3] === 85).map(h => h[4]).join(','), 'l,m');
    expect('실거래가 셈: 전세가율은 같은 단지·면적끼리 짝지어 냄', j.h.map(h => h[9]).filter(Boolean).join(',') + ' ' + j.g.m.r, '70,50,62,58.8 60.4');
    const html = py('build/pages_aptprice.py', [], raw), files = JSON.parse(py('build/pages_aptprice.py', ['files'], raw)); let gone = false;
    const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' };
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html', b = p === 'apt-price.html' ? html : p.startsWith('apt/') ? (gone ? null : files[p.slice(4)]) : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null;
      return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + u); };
    const rowsOf = () => page.$$eval('#ap-rows tr:not([hidden])', t => t.map(r => [...r.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('/')).join(' '));
    expect('실거래가: 넣은 글자가 태그로 풀리지 않음', !/<b>굵게/.test(html), true); expect('실거래가: 자료가 있으면 검색 대상', /noindex/.test(html), false);
    await go('apt-price.html'); expect('실거래가 제목에 받은 달', (await page.title()).startsWith('아파트 실거래가·전세가율 — 2026년 9월'), true); expect('실거래가 설명 160자 이내', (await page.getAttribute('meta[name=description]', 'content')).length <= 160, true);
    expect('실거래가 처음에는 서울, 60~85㎡. 짝이 5개보다 적으면 전세가율은 「—」', await rowsOf(), '종로구/10억7건/6억 1,000만6건/—'); expect('실거래가 곳 수', await get('ap-n'), '1곳');
    const chip = (box, v) => page.click(`#${box} .chip[data-v="${v}"]`);
    // 표 위 요약과 시·도별 표(2026-12-27). 계약 수는 지역 셈을 더한 값, 짝이 30곳 이상인 시·군·구가 둘 이상일 때만 전세가율의 양 끝을 적는다
    { const all = k => Object.values(data.regions).reduce((a, x) => a + ['s', 'm', 'l'].reduce((b, q) => b + x.g[q][k], 0), 0);
      expect('실거래가 요약 문단', (await get('ap-sum')).split(' 전세가율이')[0], `6월 1일부터 자료를 받은 2026년 9월 20일까지 맺은 아파트 매매 ${all('s')}건과 새 전세 ${all('j')}건을 시·군·구 6곳으로 나눠 셌습니다. 전용 60~85㎡의 가운데값은 서울 매매 10억원·새 전세 6억 1,000만원, 경기 매매 10억 4,000만원·새 전세 5억 6,750만원입니다.`);
      expect('실거래가 시·도별 표', await page.$$eval('#ap-sido-tbl tbody tr', t => t.map(r => [...r.children].map(c => c.textContent.trim()).join('/')).join(' ')), '서울1곳/10억7건/6억 1,000만6건/— 경기1곳/10억 4,000만45건/5억 6,750만18건/54.8% 인천1곳/—4건/3억 5,000만5건/— 광주·전남1곳/3억5건/2억 4,000만5건/— 부산1곳/—0건/—0건/— 세종1곳/6억5건/3억5건/—');
      const more = JSON.parse(raw); for (const [c, p, r] of [['11110', 30, 41.2], ['41135', 44, 54.8], ['26350', 31, 72]]) Object.assign(more.regions[c].g.m, { p, r });
      expect('실거래가 요약: 전세가율 양 끝', py('build/pages_aptprice.py', [], JSON.stringify(more)).includes('같은 면적의 전세가율은 서울 종로구 41.2%부터 부산 해운대구 72.0%까지 벌어집니다(매매와 새 전세가 둘 다 있는 단지·면적이 30곳 이상인 시·군·구 3곳)'), true);
      const none = py('build/pages_aptprice.py', [], JSON.stringify({ fetched: '', regions: {} })); expect('자료가 없으면 요약도 없음', /id="ap-sum"|id="ap-sido-tbl"/.test(none), false); }
    await chip('ap-zone', '경기'); expect('실거래가 경기', await rowsOf(), '성남시 분당구/10억 4,000만45건/5억 6,750만18건/54.8%');
    await chip('ap-band', 's'); expect('실거래가 60㎡ 이하', await rowsOf(), '성남시 분당구/10억 5,000만24건/5억 7,500만9건/54.8%'); await chip('ap-band', 'm');
    await chip('ap-zone', '인천'); expect('실거래가: 매매가 5건보다 적으면 「—」', await rowsOf(), '연수구/—4건/3억 5,000만5건/—');
    await chip('ap-zone', 'etc'); expect('실거래가 그 외 지역은 시·도를 앞에', await page.$$eval('#ap-rows tr:not([hidden]) th', e => e.map(x => x.textContent.trim()).join(',')), '광주·전남동구,부산해운대구,세종시'); expect('시·도 고르기가 보임', await page.isVisible('#ap-sido'), true);
    await page.selectOption('#ap-sido', '부산'); await chip('ap-band', 'l'); expect('실거래가 부산 85㎡ 초과', await rowsOf(), '부산해운대구/9억6건/4억 5,000만6건/—'); expect('며칠 먼저 받은 지역을 알림', html.includes('1곳은 며칠 먼저 받은 자료입니다'), true);
    // 단지별
    await chip('ap-zone', '서울'); await chip('ap-band', 'm'); await page.click('#ap-rows tr:not([hidden]) a'); await page.waitForSelector('.ap-home');
    const homes = () => page.$$eval('.ap-home', e => e.map(h => [h.querySelector('h3').textContent, h.querySelector('.m').textContent, ...[...h.querySelectorAll('dd')].map(d => d.textContent)].join('/')));
    expect('단지 화면 제목', [await page.textContent('h1'), (await page.title()).split(' — ')[0]].join(' | '), '서울 종로구 아파트 시세 | 서울 종로구 아파트 실거래가·전세가율');
    expect('단지 화면 요약', [await get('ah-t'), await get('ah-s'), await get('ah-j'), await get('ah-r'), await get('ah-note')].join(' | '), '전용 60~85㎡ | 10억 | 6억 1,000만 | — | 6월 1일부터 9월 20일까지 맺은 계약입니다. 매매 7건(직거래 1건·해제 1건 제외), 새 전세 6건(전세 갱신 1건·보증금이 100만원 단위가 아닌 1건 제외). 전세가율은 매매와 새 전세가 둘 다 있는 단지가 5곳보다 적어 비웠습니다.');
    expect('단지 목록은 계약 많은 순서', (await homes())[0], '시험아파트 가/시험동 · 1999년 준공 · 전용 84㎡/10억3건/6억 2,000만3건/62.0%'); expect('단지 이름의 태그는 글자로', (await homes()).filter(x => x.startsWith('시험 <b>굵게</b> 마을')).length + ' ' + await page.$$eval('.ap-home h3 *', e => e.length), '2 0');
    expect('단지에서 계산기로 가는 링크', (await page.$$eval('.ap-home:first-child .go a', a => a.map(x => x.getAttribute('href')).join(' '))), 'jeonse-insurance.html#v=region=metro&price=1000000000&deposit=620000000&registered=1&broker=1 dsr.html#v=value=1000000000&ltv=40&stress=3.0&cap=600000000 home-buying-cash.html#v=price=1000000000&large=0&region=metro');
    expect('실거래가: 카드 아래 링크는 상자 없는 글자(홈 바로가기 모양이 섞이지 않음)', await page.$$eval('.ap-home .go a', e => [e.length > 0, e.every(a => getComputedStyle(a).borderTopWidth === '0px' && a.getBoundingClientRect().height <= 50)].join()), 'true,true');
    expect('매매가 없는 단지는 링크도 없음', await page.$$eval('.ap-home', e => e.find(x => /전세만/.test(x.textContent)).querySelectorAll('a').length), 0);
    await page.fill('#al-q', '견본 하이'); expect('단지 찾기(동과 이름 낱말)', (await homes()).join(' '), '견본하이츠/견본동 · 1988년 준공 · 전용 74㎡/8억1건/5억 6,000만1건/70.0%'); await page.fill('#al-q', '없는단지'); expect('맞는 단지가 없으면 안내', await page.isVisible('#al-none'), true); await page.fill('#al-q', '');
    await chip('al-band', 'l'); expect('단지 85㎡ 초과', [(await homes()).length, await get('ah-t'), await get('ah-s')].join(' '), '1 전용 85㎡ 초과 —');
    await page.click('.ap-back a'); await page.waitForSelector('#ap-region:not([hidden])'); expect('표로 돌아가기', [await page.textContent('h1'), new URL(page.url()).hash, await page.isVisible('#ap-home')].join(' '), '아파트 실거래가와 전세가율  false');
    await go('apt-price.html#41135'); await page.waitForSelector('.ap-home'); expect('주소로 바로 열기, 20개씩', [await page.textContent('h1'), (await homes()).length, await get('al-more')].join(' | '), '경기 성남시 분당구 아파트 시세 | 20 | 나머지 7개 더 보기'); await page.click('#al-more'); expect('나머지 더 보기', [(await homes()).length, await page.isVisible('#al-more')].join(' '), '27 false');
    await page.fill('#al-q', '견본마을'); expect('단지 번호는 숫자 순서', (await homes()).slice(0, 3).map(x => x.split('/')[0]).join(','), '견본마을 1단지,견본마을 2단지,견본마을 3단지');
    await page.focus('.skip-link'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); expect('본문으로 건너뛰어도 보던 지역 그대로', [new URL(page.url()).hash, await page.isVisible('#ap-home'), await page.textContent('h1')].join(' '), '#main true 경기 성남시 분당구 아파트 시세');
    await go('apt-price.html'); await chip('ap-zone', '경기'); await page.click('#ap-rows a[href="#41135"]'); await page.waitForSelector('.ap-home'); await page.focus('.skip-link'); await page.keyboard.press('Enter'); await page.waitForTimeout(80); await page.click('.ap-back a'); await page.waitForTimeout(80); expect('건너뛴 뒤에도 「표로」 한 번에 표가 열림', await page.isVisible('#ap-home'), false);
    await page.setViewportSize({ width: 320, height: 844 }); await go('apt-price.html#41135'); await page.waitForSelector('.ap-home'); await page.click('.ap-back a'); expect('320px: 바로 들어와 표로 돌아와도 넘치지 않음', await page.evaluate(() => [...document.querySelectorAll('.table-wrap')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); expect('「표로」 누르는 높이 44px', await page.evaluate(() => { document.getElementById('ap-home').hidden = false; const h = document.querySelector('.ap-back a').getBoundingClientRect().height; document.getElementById('ap-home').hidden = true; return h >= 44; }), true); await page.setViewportSize({ width: 390, height: 844 });
    await go('apt-price.html#41135'); await page.waitForSelector('.ap-home'); await page.click('.ap-back a'); expect('바로 열었을 때도 표로', [await page.isVisible('#ap-region'), page.url()].join(' '), `true ${T}apt-price.html`); await go('apt-price.html#99999'); expect('모르는 지역 주소면 표', await page.isVisible('#ap-region'), true);
    await go('apt-price.html#36110'); await page.waitForSelector('.ap-home'); expect('세종은 이름을 겹쳐 적지 않음', await page.textContent('h1'), '세종시 아파트 시세');
    for (const w of [320, 360, 390, 412, 1280]) { await page.setViewportSize({ width: w, height: 844 }); for (const u of ['apt-price.html', 'apt-price.html#11110']) { await go(u); if (u.includes('#')) await page.waitForSelector('.ap-home'); else { await chip('ap-zone', '경기'); await page.waitForTimeout(60); }
      expect(`실거래가 넘침 없음(${u.slice(14) || '표'}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .ap-stat div, .ap-stat b, .ap-home, .ap-home dd')].every(e => e.scrollWidth <= e.clientWidth + 1 || !e.offsetParent)), true); } }
    await page.setViewportSize({ width: 390, height: 844 });
    expect('자료가 새것이면 안내 없음', await page.isVisible('#ap-stale'), false); await ctx.clock.setFixedTime(new Date(2026, 8, 25, 9, 0, 0)); await go('apt-price.html'); expect('자료가 닷새 묵으면 안내', await page.isVisible('#ap-stale'), true); await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    // 계산기의 「실거래가 불러오기」. [쪽, 넣을 칸, 이름, 함께 맞추는 것]
    const pick = async (sido, code, q, n = 0) => { await page.waitForSelector('#apt-load select'); const s = await page.$$('#apt-load select'); await s[0].selectOption(sido); await s[1].selectOption(code); await page.waitForSelector('#apt-load .ld-item'); if (q) await page.fill('#apt-load input', q); await page.locator('#apt-load .ld-item').nth(n).click(); };
    const open = () => page.click('#apt-load > summary'), note = () => page.textContent('#apt-load .field-help');
    for (const [f, id, name] of [['jeonse-insurance.html', 'price', '주택가격'], ['jeonse-fraud-check.html', 'price', '집 시세'], ['dsr.html', 'value', '담보 시세'], ['home-buying-cash.html', 'price', '집값'], ['acquisition-tax.html', 'price', '취득가액'], ['buy-vs-rent.html', 'price', '매매가']]) {
      await go(f); expect(`${f} 불러오기는 접혀 있음`, await page.$eval('#apt-load', e => e.open), false); await open(); await pick('서울', '11110', '시험아파트 가');
      expect(`${f} 단지 값이 ${name} 칸에`, [await page.inputValue('#' + id), (await note()).startsWith(`시험아파트 가 전용 84㎡의 매매 10억원을 ${name} 칸에 넣었습니다.`)].join(' '), '1,000,000,000 true');
      expect(`${f} 넣은 값으로 다시 계산`, await page.$$eval('.sticky-summary.show', e => e.length), 1); }
    expect('매매 vs 전세는 전세도 넣음', [await page.inputValue('#jeonse'), /새 전세 6억 2,000만원도 넣었습니다/.test(await note())].join(' '), '620,000,000 true');
    await pick('서울', '11110', '견본타운'); expect('매매 vs 전세: 새 전세가 없는 단지로 바꾸면 앞 단지의 전세를 비움', [await page.inputValue('#price'), await page.inputValue('#jeonse') || '빈칸', /최근 새 전세가 없어/.test(await note())].join(' '), '2,050,000,000 빈칸 true');
    expect('매매 vs 전세: 전세금이 비면 어느 쪽이 낫다고 하지 않음', [await get('sticky-monthly'), await get('out-j-total'), /매매가, 전세금, 보유기간을/.test(await get('out-note'))].join(' '), '— 0 true');
    await page.fill('#jeonse', '700000000'); await pick('서울', '11110', '견본타운'); expect('매매 vs 전세: 직접 넣은 전세는 그대로', (await page.inputValue('#jeonse')).replace(/,/g, ''), '700000000');
    { const vals = () => page.evaluate(() => ['ltv', 'stress', 'cap'].map(i => document.getElementById(i).value.replace(/,/g, '')).map(Number).join('/')); await go('dsr.html'); await page.click('.chip[data-preset="reg"]'); const reg = await vals(); await go('dsr.html#v=value=1000000000&ltv=40&stress=3.0&cap=600000000'); expect('단지의 「대출 한도」 링크는 DSR 계산기의 규제지역 예시와 같은 규제값', await vals(), reg);
      expect('소득 없이 연 대출 한도는 0원이 아니라 넣으라고', [await get('out-limit'), await get('sticky-monthly')].join(' '), '— 연소득을 넣어 주세요');
      await go('dsr.html'); await open(); await pick('서울', '11110', '시험아파트 가'); expect('DSR 불러오기 뒤 LTV 안내', /적용 LTV를 40%/.test(await note()), true); await page.click('.chip[data-preset="clear"]'); expect('지우기를 누르면 「넣었습니다」도 지움', /넣었습니다/.test(await note()), false);
      await go('jeonse-insurance.html#v=region=metro&price=1000000000&deposit=620000000&registered=1&broker=1'); expect('단지의 「전세보증보험 되는지」는 확인 항목을 켜고 엶', [await page.isChecked('#registered'), await page.isChecked('#broker'), /어려움/.test(await page.textContent('#result'))].join(' '), 'true true false');
      await go('dsr.html'); await open(); await page.waitForSelector('#apt-load select'); const sel = await page.$$('#apt-load select'); gone = true; await sel[0].selectOption('서울'); await sel[1].selectOption('11110'); await page.waitForTimeout(150); const v0 = await sel[1].inputValue(); gone = false; await sel[1].selectOption('11110'); await page.waitForTimeout(150); expect('못 받은 뒤 같은 지역을 다시 고르면 다시 받음', [v0 || '비움', await page.$$eval('#apt-load .ld-item', e => e.length > 0)].join(' '), '비움 true'); }
    await go('home-buying-cash.html'); await open(); await pick('서울', '11110', '견본타운'); expect('현금 계산기: 지역과 85㎡ 초과를 맞춤', [await page.inputValue('#region'), await page.isChecked('#large'), await page.inputValue('#price')].join(' '), 'metro true 2,050,000,000');
    await pick('경기', '41135', '1단지'); expect('현금 계산기: 경기는 특별시·광역시가 아님, 85㎡ 이하로 되돌림', [await page.inputValue('#region'), await page.isChecked('#large'), await page.inputValue('#price')].join(' '), 'other false 910,000,000');
    await go('jeonse-insurance.html'); await open(); await pick('부산', '26350', ''); expect('전세보증보험: 부산은 수도권 밖', await page.inputValue('#region'), 'other'); await pick('인천', '28185', ''); expect('전세보증보험: 인천은 수도권', await page.inputValue('#region'), 'metro');
    expect('고른 단지 표시', await page.$$eval('#apt-load .ld-item[aria-pressed="true"]', e => e.length), 1); await page.fill('#apt-load input', '없는단지'); expect('불러오기: 맞는 것이 없으면 안내', /맞는 것이 없습니다/.test(await note()), true); await page.click('.chip[data-preset="clear"]'); expect('지우기를 누르면 값도 지움', await page.inputValue('#price'), '0');
    await page.focus('#apt-load input'); await page.keyboard.press('Enter'); expect('단지 찾기에서 엔터를 눌러도 결과로 넘어가지 않음', await page.evaluate(() => document.activeElement.matches('#apt-load input')), true);
    expect('불러오기 칸은 공유 링크·저장에 들어가지 않음', await page.$$eval('#apt-load select, #apt-load input', e => e.every(x => !x.id && !x.name)), true);
    for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await go('home-buying-cash.html'); await open(); await pick('서울', '11110', ''); expect(`불러오기 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ld-item, .ld-item span, .ld-row')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline')), true); }
    await page.setViewportSize({ width: 390, height: 844 });
    gone = true; await go('dsr.html'); await open(); await page.waitForTimeout(150); expect('자료가 없으면 안내만', await note(), '실거래가 자료를 아직 받지 못했습니다.');
    await go('apt-price.html#11110'); await page.waitForTimeout(150); expect('단지 자료를 못 받으면 안내', await get('ah-note'), '단지 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.');
    // 달마다 본 값(2026-12-30). 지어낸 24달 가운데 한 달은 매매가 4건이라 비고, 넉 달째는 자료가 없어 그 앞은 그리지 않는다
    { gone = false; const d2 = JSON.parse(raw), ms = Array.from({ length: 24 }, (_, i) => { const n = 2024 * 12 + 9 + i; return Math.floor(n / 12) + String(n % 12 + 1).padStart(2, '0'); }), T_ = {};
      ms.forEach((k, i) => { if (i !== 3) T_[k] = { s: [50000, 4, 30000, 4], m: [100000 + i * 1000, i === 10 ? 4 : 12, 60000 + i * 500, 8], l: [150000, 6, i < 22 ? 90000 : null, i < 22 ? 5 : 0] }; }); d2.regions['11110'].t = T_; d2.regions['41135'].t = { 202608: T_['202608'], 202609: T_['202609'] };
      const f2 = JSON.parse(py('build/pages_aptprice.py', ['files'], JSON.stringify(d2))), t2 = JSON.parse(f2['11110.json']).t; expect('달별 값: 끝에서 이어지는 달만', [t2.from, t2.m.length, JSON.stringify(t2.m[19])].join(' '), '202502 20 [123000,12,71500,8]'); expect('달별 값이 없던 지역은 그대로', [files['11110.json'].includes('"t":'), JSON.parse(f2['11110.json']).h.every(h => h.length === 10)].join(' '), 'false true'); Object.assign(files, f2);
      const now = async () => [await get('at-when'), await get('at-v0'), await get('at-v1')].map(x => x.trim()).join(' / '), key = async k => { await page.focus('#at-plot svg'); await page.keyboard.press(k); return now(); };
      await go('apt-price.html#11110'); await page.waitForSelector('#at-plot svg'); expect('추이 그래프: 처음은 마지막 달', [await now(), await get('at-band')].join(' | '), '2026년 9월 / 12억 3,000만 12건 / 7억 1,500만 8건 | 전용 60~85㎡'); expect('추이 그래프: 왼쪽 화살표, 첫 달', [await key('ArrowLeft'), await key('Home')].join(' | '), '2026년 8월 / 12억 2,000만 12건 / 7억 1,000만 8건 | 2025년 2월 / 10억 4,000만 12건 / 6억 2,000만 8건');
      for (let i = 0; i < 6; i++) await key('ArrowRight'); expect('추이 그래프: 5건보다 적은 달은 비우고 선을 끊음', [await now(), await page.$$eval('#at-plot .ln', e => e.map(p => (p.getAttribute('d').match(/M/g) || []).length).join())].join(' '), '2025년 8월 / — 4건 / 6억 5,000만 8건 2,1');
      { const b = await page.$eval('#at-plot', e => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.querySelector('svg').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width }; }); await page.mouse.click(b.x + b.w - 8, b.y + 60); expect('추이 그래프: 오른쪽 끝을 누르면 마지막 달', (await now()).slice(0, 9), '2026년 9월'); }
      await page.click('#al-band .chip[data-v="l"]'); expect('추이 그래프: 면적을 바꾸면 따라 바뀌고, 전세가 없는 달은 —', await now(), '2026년 9월 / 15억 6건 / — 0건'); await page.click('#al-band .chip[data-v="s"]'); expect('추이 그래프: 그릴 달이 모자라면 숨김', await page.isVisible('#ap-trend'), false);
      await go('apt-price.html#41135'); await page.waitForTimeout(120); expect('추이 그래프: 여섯 달이 안 쌓인 지역은 숨김', await page.isVisible('#ap-trend'), false);
      for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await go('apt-price.html#11110'); await page.waitForSelector('#at-plot svg'); expect(`추이 그래프 ${w}px: 칸 안에 들어감`, await page.evaluate(() => { const r = document.querySelector('#at-plot svg').getBoundingClientRect(), p = document.getElementById('at-plot').getBoundingClientRect(); return r.right <= p.right + .5 && document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#at-plot text')].every(t => t.getBoundingClientRect().left >= p.left - .5); }), true); } await page.setViewportSize({ width: 390, height: 844 });
      const code = `import sys, json, datetime; sys.path.insert(0, sys.argv[1])
import fetch_aptprice as f
D = datetime.date(2027, 1, 5); asked = []
S = lambda p: {"aptSeq": "1", "aptNm": "가", "umdNm": "동", "buildYear": "2001", "excluUseAr": "84", "dealAmount": str(p)}
def rows(svc, c, ym, key):
    asked.append(ym)
    if c == "B" and ym == "202608": return []
    if ym == "202607": raise f.Failed("x")
    return [S(int(ym[-2:]) * 1000)] * 5 if "Trade" in svc else []
f.rows = rows; g = {b: {"s": 40 if b == "m" else 0, "j": 0} for b in "sml"}
have = {"A": {"g": g, "t": {"202609": {"m": [1, 1, 1, 1]}}}, "B": {"g": g}}
h = f.history(["A", "B", "C"], have, D, "k", "apt", 6)
print(json.dumps({c: sorted(v) for c, v in h.items()}, sort_keys=True), h["B"]["202609"]["m"], f.months(D, f.HIST)[0], len(f.history(["A"], have, D, "k", "apt", 99)["A"]))
rec = lambda at, t: {"at": at, "g": g, "h": [], "w": {}, "t": t, "q": {"since": at, "m": {"202701": 1}, "d": {}}}
old = {"fetched": "2027-01-04T05:00+09:00", "regions": {"A": rec("2027-01-04", {"202609": 1, "202610": 1, "202612": 1}), "B": {"at": "2027-01-04", "g": g, "h": []}}}
d, miss = f.merge(old, [{"fetched": "2027-01-05T05:00+09:00", "regions": {"A": rec("2027-01-05", {"202610": 2, "202611": 2, "202612": 2, "202701": 2})}}, {"fetched": "", "regions": {}, "hist": {"A": {"202608": 3, "202609": 3}, "B": {"202608": 3}, "C": {"202608": 3}}}], ["A", "B"], D)
print(json.dumps(d["regions"]["A"]["t"], sort_keys=True), "t" in d["regions"]["B"], miss, d["fetched"][:10])
f.KEEP = 3; print(sorted(f.merge(d, [], ["A"], D)[0]["regions"]["A"]["t"]))`; expect('지난 달 채우기와 합치기', execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim().split('\n').filter(l => !/^지난 달/.test(l)).join(' ; '), '{"A": ["202606", "202608"], "B": ["202609"]} [9000, 5, None, 0] 202502 18 ; {"202608": 3, "202609": 1, "202610": 2, "202611": 2, "202612": 2, "202701": 2} False [\'B\'] 2027-01-05 ; [\'202611\', \'202612\', \'202701\']'); }
    await page.unroute(T + '**'); fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); await page.goto(BASE + 'apt-price.html');
    expect('저장소의 실거래가 쪽은 빈 자료이고 검색 제외', [await page.$$eval('#ap-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow');
    { const cp = require('child_process'), code = `import sys, time, json, datetime; sys.path.insert(0, sys.argv[1])
import fetch_aptprice as f
f.WORKERS = 1; n = [0]
def slow(url): n[0] += 1; time.sleep(.05); return f.ET.fromstring("<r><resultCode>000</resultCode><totalCount>0</totalCount></r>")
f.fetch = slow; f.STOP[0] = time.monotonic() + .62
out = f.collect(["11110", "11140", "11170", "11200", "11215"], datetime.date(2026, 9, 21), "k")
print(0 < len(out) < 5, n[0] < 40)`; expect('실거래가 받기: 시간이 다 되면 받은 지역만 남기고 멈춤', cp.execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim().split('\n').at(-1), 'True True'); }
    { const cp = require('child_process'), code = `import sys; sys.path.insert(0, sys.argv[1])
import fetch_aptprice as f
print(" / ".join(map(f.house_name, ["(12-316)", "(대륙빌라178-18)", "도담빌라(가,나)", "(가)동빌라(나)", "101", ""])), f.KINDS["villa"]["sale"], end=" ")
print(*[next(iter(f.tidy([{"umdNm": "동", "jibun": "12-316", "aptSeq": "1", f.KINDS[k]["name"]: "(12-316)", "buildYear": "2001", "excluUseAr": "50", "dealAmount": "30,000"}], [], k)[1]))[0] for k in ("apt", "villa", "offi")])`; expect('빌라 이름 다듬기(빌라만)와 매매 요청주소', cp.execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim(), '12-316번지 / 대륙빌라178-18 / 도담빌라(가,나) / (가)동빌라(나) / 101 /  RTMSDataSvcRHTrade2 (12-316) 12-316번지 (12-316)'); }
    expect('저장소에 받은 실거래가를 올리지 않음', /^\/apt\/$/m.test(fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8')) && ['apt', 'villa', 'offi'].every(k => fs.readFileSync(path.join(__dirname, '..', '.gitignore'), 'utf8').includes(`\n/tools/data/${k}price.json\n`)), true);
    expect('서비스 워커는 실거래가 자료를 담지 않음', /\\\/apt\\\/\[\^\/\]\+\\\.json/.test(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')), true);
  }

  // ------------------------------------------------------------ 빌라·오피스텔 실거래가 (2026-12-29)
  // 아파트와 같은 스크립트라 다른 점만 본다: 면적 구간, 끝수 보증금, 건물 묶기, 동별 표, 종류 탭, 계산기에서 종류 고르기. 자료는 모두 지어낸 것
  { const { execFileSync } = require('child_process'), os = require('os'), T = 'http://home.test/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
    const py = (f, a, input) => execFileSync('python3', ['-B', path.join(__dirname, f), ...a], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
    const read = (k, f) => { const o = path.join(dir, k + '.json'); py('data/fetch_aptprice.py', ['--kind', k, '--raw', path.join(__dirname, 'data/sample', f), '--out', o]); return JSON.parse(fs.readFileSync(o, 'utf8')); };
    const data = { apt: read('apt', 'aptprice_raw_sample.json'), villa: read('villa', 'homeprice_raw_sample.json'), offi: read('offi', 'homeprice_raw_sample.json') }, all = JSON.stringify(data), v = data.villa.regions['11110'], o = data.offi.regions['11110'];
    expect('빌라 셈: 직거래·해제·갱신·월세를 빼고 끝수 보증금은 넣음', JSON.stringify([v.g.m.s, v.g.m.sm, v.g.m.j, v.g.m.jm, v.g.m.direct, v.g.m.cancel, v.g.m.renew, v.g.m.w, v.g.m.odd]), '[7,31000,7,23000,1,1,1,1,0]');
    expect('빌라 셈: 이름이 같아도 번지가 다르면 다른 건물', v.h.filter(h => h[0] === '같은이름').map(h => `${h[10]} ${h[5]} ${h[7]} ${h[9]}`).join(', '), '40-1 24000 null null, 40-9 null 20000 null');
    expect('빌라 셈: 40㎡는 40㎡ 이하, 85.4㎡는 60㎡ 초과', v.h.filter(h => [40, 85].includes(h[3])).map(h => h[4]).join(','), 's,l'); expect('빌라 동별 셈', JSON.stringify(v.g.m.d), '[["시험동",5,32000,5,23000,5,71.9],["견본동",2,25000,2,22830,0,null]]');
    expect('오피스텔 셈: 끝수 보증금은 뺌', [o.g.s.j, o.g.s.odd, o.g.s.r].join(' '), '12 4 94.3');
    const html = { 'apt-price.html': py('build/pages_aptprice.py', [], all), 'villa-price.html': py('build/pages_aptprice.py', ['villa'], all), 'officetel-price.html': py('build/pages_aptprice.py', ['offi'], all) }, files = JSON.parse(py('build/pages_aptprice.py', ['files'], all));
    const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' };
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html', b = html[p] || (p.startsWith('apt/') ? files[p.slice(4)] : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null);
      return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + u); }, open = async u => { await go(u); await page.waitForSelector('.ap-home'); }, chip = (g, x) => page.click(`#${g} .chip[data-v="${x}"]`);
    const rowsOf = s => page.$$eval(s, t => t.map(r => [...r.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('/')).join(' ')), cards = () => page.$$eval('.ap-home h3', e => e.map(x => x.textContent));
    const tab = () => page.$$eval('.ap-kind', n => n.filter(x => x.offsetParent).map(x => [...x.children].map(a => a.textContent + (a.classList.contains('on') ? '*' : '') + ' ' + a.getAttribute('href')).join(', ')).join(' | '));
    await go('villa-price.html'); expect('빌라 제목·설명', [(await page.title()).startsWith('빌라 실거래가·전세가율 — 2026년 9월'), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html['villa-price.html'])].join(' '), 'true true false');
    expect('집 종류 탭', await tab(), '아파트 apt-price.html, 빌라* villa-price.html, 오피스텔 officetel-price.html'); expect('빌라는 40~60㎡부터', await rowsOf('#ap-rows tr:not([hidden])'), '종로구/3억 1,000만7건/2억 3,000만7건/71.9%');
    expect('빌라 요약', (await get('ap-sum')).startsWith('6월 1일부터 자료를 받은 2026년 9월 20일까지 맺은 빌라 매매 42건과 새 전세 23건을 시·군·구 3곳으로 나눠 셌습니다. 전용 40~60㎡의 가운데값은 서울 매매 3억 1,000만원·새 전세 2억 3,000만원, 경기 매매 2억 2,900만원·새 전세 1억 7,500만원입니다.'), true);
    expect('넣은 글자가 태그로 풀리지 않음', Object.values(html).some(x => /<i>기울임/.test(x)), false);
    await page.click('#ap-rows a[href="#11110"]'); await page.waitForSelector('.ap-home'); expect('빌라 지역 화면', [await page.textContent('h1'), await get('ah-t'), await get('ah-r'), await tab()].join(' | '), '서울 종로구 빌라 시세 | 전용 40~60㎡ | 71.9% | 아파트 apt-price.html, 빌라* villa-price.html, 오피스텔 officetel-price.html');
    expect('빌라 동별 표: 3건보다 적으면 「—」', await rowsOf('#ad-rows tr'), '시험동/3억 2,000만5건/2억 3,000만5건/71.9% 견본동/—2건/—2건/—');
    expect('이름이 번지뿐이면 동과 번지로', (await cards()).includes('견본동 20-1'), true); expect('이름의 글자는 그대로', (await cards()).includes('견본 <i>기울임</i> 빌라'), true);
    await page.fill('#al-q', '견본동 40-9'); expect('번지로 찾기', (await cards()).join(','), '같은이름'); await page.fill('#al-q', '40'); const by40 = (await cards()).length; await page.fill('#al-q', '견본동 40-9'); expect('본번으로 찾기', by40, 2); expect('매매가 없으면 링크 없음', await page.$$eval('.ap-home .go', e => e.length), 0);
    await page.fill('#al-q', '시험빌라 1'); const L = await page.$$eval('.ap-home .go a', e => e.map(a => [a.textContent, a.getAttribute('href')])); expect('빌라 링크', L.map(x => x[0]).join(','), '보증보험 되는지,전세 사기 체크,필요한 현금');
    await go(L[1][1]); expect('전세 사기 체크로 넘긴 값', await get('out-ratio'), '70.00'); await go(L[2][1]); expect('필요한 현금으로 넘긴 값', await page.inputValue('#price'), '300,000,000');
    await open('villa-price.html#41135'); expect('동이 많으면 여덟 곳만', [await page.$$eval('#ad-rows tr', e => e.length), await get('ad-more')].join(' '), '8 나머지 3개 동 더 보기'); await page.click('#ad-more'); expect('나머지 동 펼침', [await page.$$eval('#ad-rows tr', e => e.length), await page.isVisible('#ad-more')].join(' '), '11 false');
    await chip('al-band', 's'); expect('면적을 바꾸면 동별 표도', [await page.$$eval('#ad-rows tr', e => e.length), await page.isVisible('#ad-tbl')].join(' '), '0 false');
    await go('officetel-price.html'); expect('오피스텔은 40㎡ 이하부터', await rowsOf('#ap-rows tr:not([hidden])'), '종로구/1억 9,250만12건/1억 9,250만12건/94.3%');
    await open('officetel-price.html#11110'); await page.fill('#al-q', '시험오피스텔'); expect('전세가 매매보다 비싸면 그대로', (await page.textContent('.ap-home dl')).includes('104.9%'), true);
    await go(await page.$$eval('.ap-home .go a', e => e[2].getAttribute('href'))); expect('오피스텔 취득세 4.6%로 넘김', [await page.isChecked('input[name=kind][value=nonhouse]'), await page.inputValue('#price')].join(' '), 'true 202,500,000');
    await go('apt-price.html'); expect('아파트 쪽에도 탭과 링크', [(await tab()).startsWith('아파트*'), await page.$$eval('.result-note a[href="villa-price.html"], .result-note a[href="officetel-price.html"]', e => e.length)].join(' '), 'true 2');
    expect('한 종류만 받았으면 탭 없음', /class="ap-kind"/.test(py('build/pages_aptprice.py', [], JSON.stringify(data.apt))), false);
    for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); for (const u of ['villa-price.html', 'villa-price.html#41135', 'officetel-price.html#11110']) { await (u.includes('#') ? open(u) : go(u)); await page.waitForTimeout(60);
      expect(`빌라·오피스텔 넘침 없음(${u}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .ap-kind, .ap-stat b, .ap-home, .ap-home dd')].every(e => e.scrollWidth <= e.clientWidth + 1 || !e.offsetParent)), true); } }
    await page.setViewportSize({ width: 390, height: 844 });
    // 계산기의 「실거래가 불러오기」: 전세 계산기 둘만 종류를 고른다
    const pick = async (kind, sido, code) => { await page.click('#apt-load > summary'); await page.waitForSelector('.ld-kind'); await page.selectOption('.ld-kind', kind); await page.waitForTimeout(80); const s = await page.$$('#apt-load select'); await s[1].selectOption(sido); await s[2].selectOption(code); await page.waitForSelector('#apt-load .ld-item'); };
    await go('jeonse-insurance.html'); await pick('v-', '서울', '11110'); await page.fill('#apt-load input', '시험빌라 5'); await page.click('.ld-item'); expect('불러오기: 빌라', [await page.inputValue('#price'), await page.inputValue('#region'), /공시가격의 140%/.test(await page.textContent('#apt-load .field-help'))].join(' '), '340,000,000 metro true');
    await page.selectOption('.ld-kind', 'o-'); await page.waitForSelector('.ld-item:has-text("견본타워")'); expect('종류를 바꿔도 고른 지역은 그대로', await page.$$eval('#apt-load .ld-row select', e => e.map(x => x.value).join(' ')), '서울 11110');
    await go('jeonse-fraud-check.html'); await pick('o-', '서울', '11110'); await page.click('.ld-item'); expect('불러오기: 오피스텔', await page.inputValue('#price'), '202,500,000');
    await go('dsr.html'); await page.click('#apt-load > summary'); await page.waitForSelector('#apt-load select'); expect('다른 계산기는 아파트만', await page.$$eval('.ld-kind', e => e.length), 0);
    await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true });
    for (const f of ['villa-price.html', 'officetel-price.html']) { await fresh(f); expect(`${f}: 저장소에서는 빈 자료이고 검색 제외`, [await page.$$eval('#ap-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow'); }
  }

  // ------------------------------------------------------------ 계산기의 「공시가격 불러오기」 (2027-01-02)
  // 지어낸 CSV(sample/pubprice_raw_sample.csv)를 받는 스크립트로 셈해 일곱 쪽에서 찾아 넣는 데까지 본다. 저장소에는 자료가 없어 가짜 주소에서 연다. 자료가 있어도 계산기 HTML이 그대로인지는 「자료를 채운 빌드」가 본다
  { const cp = require('child_process'), T = 'http://gong.test/', G = 'details[data-gong]', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gong-')), PY = path.join(__dirname, 'data/fetch_pubprice.py'), CSV = path.join(__dirname, 'data/sample/pubprice_raw_sample.csv'), files = {}, asked = [];
    cp.execFileSync('python3', ['-B', PY, '--csv', CSV, '--out', path.join(dir, 'out')], { stdio: 'pipe' }); for (const f of fs.readdirSync(path.join(dir, 'out'))) files[f] = fs.readFileSync(path.join(dir, 'out', f), 'utf8');
    const P = [['holding-tax.html', 'p1', '공시가격'], ['property-tax.html', 'price', '공시가격'], ['comprehensive-property-tax.html', 'price', '공시가격 합계'], ['registration-cost.html', 'std', '공시가격'], ['home-buying-cash.html', 'std', '공시가격'], ['jeonse-insurance.html', 'price', '주택가격'], ['jeonse-fraud-check.html', 'price', '집 시세']];
    const raw = fs.readFileSync(CSV, 'utf8'), own = raw.trim().split(/\r?\n/).map(l => l.slice(1, -1).split('","')).filter(r => r[12] === '예시빌라' && Math.floor(r[15]) === 29).map(r => +r[16]).sort((a, b) => a - b);   // 원본에서 따로 셈한 값
    expect('공시가격 셈: 원본에서 따로 센 세대 수, 최저, 가운데(짝수면 두 값의 평균), 최고와 같음', JSON.stringify(JSON.parse(files['p-11110.json']).h.find(h => h[2] === '예시빌라')[4][0]), JSON.stringify([29, own.length, own[0] / 1e4, (own[2] + own[3]) / 2e4, own[5] / 1e4])); expect('공시가격 셈: 손으로 센 값', own.join(), '185000000,186000000,187000000,188000000,189000000,190000000');
    expect('공시가격 셈: 번지뿐인 이름은 비우고, 산 번지와 새 단지의 블록은 그대로', ['p-11110.json', 'p-43114.json'].flatMap(f => JSON.parse(files[f]).h).filter(h => !h[2] || /[^\d-]/.test(h[1])).map(h => h[1] + ' ' + h[2] + ' ' + h[3]).join(' | '), '12-31  v | 산3-7 산밑빌라 v | 예시지구 A3블록 새터마을 a'); expect('공시가격 지역 목록: 연도, 기준일, 지금 이름', files['p-index.json'], '{"y":2026,"d":"20260101","r":[["11110","서울","종로구"],["28110","인천","중구 (지금 제물포구·영종구)"],["29140","광주·전남","서구"],["43114","충북","청주시 청원구"]]}');
    { fs.writeFileSync(path.join(dir, 'bad.csv'), raw.replace('"185000000"', '"18500만"')); const r = cp.spawnSync('python3', ['-B', PY, '--csv', path.join(dir, 'bad.csv'), '--out', path.join(dir, 'no')], { encoding: 'utf8' }); expect('공시가격: 틀린 줄이 하나라도 있으면 아무것도 만들지 않음', [r.status, fs.existsSync(path.join(dir, 'no')), /틀린 줄 1개/.test(r.stderr)].join(' '), '1 false true'); }
    { const code = String.raw`import sys, io, json, os, zipfile, contextlib, datetime, urllib.request
sys.path.insert(0, sys.argv[1]); import fetch_pubprice as F
F.OUT = sys.argv[2]; T = open(sys.argv[3], "rb").read(); F.time.sleep = lambda s: None; now = {}; n = 0
class R(io.BytesIO):
    def __init__(s, b, size): super().__init__(b); s.headers = {"Content-Length": str(size)}
def fake(q, timeout=0):
    global n; n += 1; k = "page" if "fileData.do" in q.full_url else "info" if "select" in q.full_url else "file"; b = now[k]
    if b is None: raise urllib.error.URLError(OSError("x"))
    return R(*b) if isinstance(b, tuple) else R(b, len(b))
urllib.request.urlopen = fake; PAGE = b'<input name="publicDataDetailPk" value="uddi:1-a">'; HTML = b"<!DOCTYPE html><html>x</html>"; I = lambda t, c="": {"atchFileId": "FILE_7", "fileDetailSn": "1", "dataSetFileDetailInfo": {"publicDataDc": t, "atchFileCo": c}}
def run(argv, **k):
    global n; n = 0; now.clear(); now.update({"page": PAGE, "info": json.dumps(I("")).encode(), "file": b"", **k}); sys.argv = ["x", *argv]
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()): c = F.main()
    return f"{c}/{n}"
print(run(["--id"]), run(["--id"], page=HTML), run(["--id"], info=HTML), run(["--id"], info=b"[]"), run(["--id"], page=None), "|", run([], file=b"a,b\n" * 1500000), run([], file=HTML), run([], file=HTML + b" " * 6000000), run([], file=(b"PK" * 99, 9999)), os.path.exists(F.OUT))
print(*[F.read_info(I(*a))["rows"] for a in (("- 자료건수 : 15,851,336건 (헤더를 포함하여 15,851,337행)",), ("자료 건수는 약&nbsp;15,900,000 건",), ("없음", "15851336"), ("없음",))])
F.MIN_ROWS = F.MIN_SGG = 1; S = F.SIDO; D = lambda *d: F.late(datetime.datetime(*d))[:11]
def make(t):
    try:
        with contextlib.redirect_stdout(io.StringIO()): F.make(io.BytesIO(t)); return "됨"
    except F.Failed as e: return str(e)
def pack(y):
    with zipfile.ZipFile(F.OUT, "w") as z: z.writestr("p-index.json", json.dumps({"y": y}))
print(make(T).split(",")[0]); F.SIDO = {k: v for k, v in S.items() if v in ("서울", "인천", "광주·전남", "충북")}; a = make(T), make(T.replace(b'"2026"', b'"2019"')), D(2027, 1, 5); pack(2027); print(*a, make(T), sep=" | "); print([D(2027, 12, 1), D(2028, 10, 31), D(2028, 11, 1)])`;
      const [ask, rows, sido, year, late] = cp.execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data'), path.join(dir, 'made.zip'), CSV], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }).trim().split('\n');
      expect('공시가격 받기: 끝낸 값/물은 수. 번호 0, 모양이 바뀜·점검 안내 4, 닿지 않음 3 | 압축이 아닌 큰 파일은 한 번만 묻고 1, 안내·끊김은 3', ask, '0/2 4/5 4/6 4/6 3/5 | 1/3 3/7 3/7 3/7 False'); expect('공시가격 받기: 설명에서 건수 읽기(없으면 포털이 따로 적은 건수)', rows, '15851336 15900000 15851336 None');
      expect('공시가격 받기: 시·도가 통째로 빠지면 받지 않음', sido, '빠진 시·도: 강원'); expect('공시가격 받기: 지난 묶음보다 앞선 해의 자료는 받지 않음', year, '됨 | 2019년 자료라 지금 쓰는 2026년보다 앞섬 | 공시가격 묶음이 하나 | 2026년 자료라 지금 쓰는 2027년보다 앞섬'); expect('공시가격 받기: 11월부터 지난해 것이면 알림', late, "['', '', '2028년 공시가격이']"); }
    const wf = f => fs.readFileSync(path.join(__dirname, '../.github/workflows', f), 'utf8'), at = s => wf('pages.yml').indexOf(s); expect('배포: 공시가격은 refresh_schedule.sh가 끝난 다음에 풀고, 두 작업의 캐시 열쇠가 같음', [at('bash tools/data/refresh_schedule.sh') > 0 && at('name: Unpack public prices') > at('bash tools/data/refresh_schedule.sh'), [...new Set((wf('pages.yml') + wf('aptprice.yml')).match(/pubprice-v\d+-/g))].length, /^\/tools\/data\/pubprice\.zip$/m.test(fs.readFileSync(path.join(__dirname, '../.gitignore'), 'utf8'))].join(' '), 'true 1 true');
    // 찾는 순서를 볼 지역 하나와, 「실거래가 불러오기」와 서로 지우는지 볼 빌라 하나는 여기서 지어 쓴다
    files['p-29140.json'] = JSON.stringify({ y: 2026, s: '광주·전남', n: '서구', d: ['가동', '나동'], h: [[0, '1', '보기츠빌', 'v', [21, 22, 23, 24, 25, 26].map(a => [a, 4, 9000, 9100, 9200])], [1, '2', '보기츠', 'a', [[84, 90, 50000, 52000, 54000]]], [1, '3', '비싼마을', 'a', [[206, 74, 970000, 1006000, 1074000]]]] });
    Object.assign(files, { 'index.json': JSON.stringify({ k: [['', '아파트'], ['v-', '빌라']], r: [['11110', '서울', '종로구']] }), 'v-index.json': '{"r":[["11110","서울","종로구"]]}', 'v-11110.json': JSON.stringify({ s: '서울', n: '종로구', from: '2026-06-01', at: '2026-09-20', h: [['예시빌라', '청운동', 2010, 29, 's', 25000, 4, 20000, 2, 80, '10-2']] }) });
    const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' }; let gone = '';
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html'; if (p.startsWith('apt/')) asked.push(p.slice(4)); const b = p.startsWith('apt/') ? (gone && p.startsWith('apt/' + gone) ? null : files[p.slice(4)]) : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null;
      return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    let B = G; const $v = id => page.inputValue('#' + id), clean = s => s.replace(/\s+/g, ' ').trim(), note = async () => clean(await page.textContent(B + ' .ld-b > .field-help')), rows = () => page.$$eval(B + ' .ld-item', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim())), press = t => page.click(`${B} .ld-b button:has-text("${t}")`), item = t => page.click(`${B} .ld-item:has-text("${t}")`), find = t => page.fill(B + ' input.ap-q', t);
    const on = () => page.$$eval(B + ' .gl-pick button', e => e.map(x => (x.getAttribute('aria-pressed') === 'true' ? '*' : '') + x.firstChild.textContent).join(' ')), open = () => page.evaluate(b => { for (let d = document.querySelector(b); d; d = d.parentElement.closest('details')) d.open = true; }, B);   // 필요한 현금은 접힌 묶음 안에 있다
    const area = async (sido, code) => { await page.waitForSelector(B + ' select'); const s = await page.$$(B + ' select'); await s[0].selectOption(sido); await s[1].selectOption(code); await page.waitForSelector(B + ' input.ap-q:not([disabled])'); };
    const go = async (f, q, sido = '서울', code = '11110') => { B = f === 'holding-tax.html' ? '#h1 ' + G : G; await page.goto('about:blank'); await page.goto(T + f, { waitUntil: 'domcontentloaded' }); await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; }); if (q === undefined) return; await open(); await area(sido, code); await find(q); };

    for (const [f] of P) { await go(f); const a = await page.$eval(B, e => [e.open, e.querySelector('.ld-b').textContent].join()); gone = 'p-index'; await open(); await page.waitForTimeout(60); const b = await page.textContent(B + ' .ld-b'); gone = ''; expect(`${f}: 접혀 있고, 자료가 없으면 안내만`, a + ' ' + b, 'false, 공시가격 자료를 아직 받지 못했습니다.'); }
    gone = 'p-11110'; await go('property-tax.html'); await open(); await page.waitForSelector(B + ' select'); { const s = await page.$$(B + ' select'); await s[0].selectOption('서울'); await s[1].selectOption('11110'); await page.waitForTimeout(60); expect('지역 자료를 못 받으면 다시 고르게', [await note(), await s[1].inputValue() || '비움'].join(' '), '공시가격을 불러오지 못했습니다. 잠시 뒤 시·군·구를 다시 골라 보세요. 비움'); } gone = '';
    // 한글 자판: 짜 맞추는 중에 맞는 것이 없다가(「예시빌ㄹ」) 생기면, 그 줄을 한 번만 눌러도 들어가야 한다
    for (const [f, id] of [P[1], P[5]]) { await go(f, ''); const ime = await ctx.newCDPSession(page); await page.focus(B + ' input.ap-q'); for (const t of ['예', '예시', '예시빌', '예시빌ㄹ', '예시빌라']) { await ime.send('Input.imeSetComposition', { selectionStart: t.length, selectionEnd: t.length, text: t }); await page.waitForTimeout(20); }
      const b = await (await page.$(B + ' .ld-item:has-text("29㎡")')).boundingBox(); await page.mouse.click(b.x + 30, b.y + 12); await page.waitForTimeout(60); expect(`${f}: 한글을 치다가 바로 눌러도 한 번에 들어감`, await $v(id), P[5][0] === f ? '259,000,000' : '187,500,000'); await ime.detach(); }
    await go('property-tax.html', '', '광주·전남', '29140'); { const got = []; for (const q of ['보기츠아파트', '보기츠 84.99', '나2동 보기츠 84', '나2동 보기츠아파트 84', '보기츠 85']) { await find(q); got.push((await rows())[0]?.slice(0, 11).trim() || '없음'); } expect('찾기: 「아파트」를 붙인 이름, 소수점 면적, 행정동과 면적을 함께', got.join(' | '), ['보기츠 전용 84㎡', '보기츠 전용 84㎡', '보기츠 전용 84㎡', '보기츠 전용 84㎡', '없음'].join(' | ')); }
    await go('property-tax.html', '', '인천', '28110'); expect('이름이 바뀐 구: 고르는 칸은 짧게, 지금 이름은 아래 글로', [await page.$eval(B + ' .ld-row select:last-child', e => e.selectedOptions[0].textContent), await note()].join(' | '), '중구(제물포·영종) | 2026년 1월 1일의 중구이고, 지금은 제물포구와 영종구입니다. 건물 이름이나 동, 번지를 넣으면 나옵니다.');
    await page.setViewportSize({ width: 390, height: 664 }); await go('property-tax.html', '보기츠빌', '광주·전남', '29140'); await item('26㎡'); await press('다시 고르기'); expect('다시 고르기: 아까 고른 아래쪽 줄이 화면 안에서 초점을 받음', await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return [e.textContent.slice(0, 12).trim(), r.top >= document.querySelector('.site-header').getBoundingClientRect().bottom, r.bottom <= innerHeight - 60].join(' '); }), '보기츠빌 전용 26㎡ true true'); await page.setViewportSize({ width: 390, height: 844 });
    // 세금 계산기: 가운데값
    asked.length = 0; await go('holding-tax.html', '큰들 84㎡'); expect('보유세: 찾은 줄과 안내', [(await rows()).join(), await note()].join(' | '), '큰들아파트 전용 84㎡ 평창동 500공시가격 9억 8,801만~10억 8,602만 (60세대) | 2026년 1월 1일 기준입니다. 누르면 가운데값이 공시가격 칸에 들어갑니다.');
    await item('84㎡'); const auto = await get('out-total'); expect('보유세: 가운데값이 들어감', [await $v('p1'), await on(), await note()].join(' | '), '1,037,010,000 | 최저 *가운데 최고 | 가운데 공시가격 10억 3,701만원을 공시가격 칸에 넣었습니다. 같은 면적이라도 층과 방향에 따라 다릅니다. 우리 집 값은 공시가격 알리미에서 동과 호로 확인하세요.'); expect('보유세: 받은 것은 지역 목록과 그 지역 파일뿐(찾은 말은 주소에 없음)', asked.join(), 'p-index.json,p-11110.json');
    await page.selectOption('#count', '2'); await press('최고'); expect('보유세: 두 채부터는 안내도 「집 1 공시가격」', (await note()).split('. ')[0], '최고 공시가격 10억 8,602만원을 집 1 공시가격 칸에 넣었습니다'); await page.selectOption('#count', '1'); await press('최고'); expect('보유세: 한 채로 되돌리면 다시 「공시가격」', (await note()).split('. ')[0], '최고 공시가격 10억 8,602만원을 공시가격 칸에 넣었습니다');
    await press('최고'); expect('보유세: 최고로 바꿈', [await $v('p1'), await on()].join(' '), '1,086,020,000 최저 가운데 *최고'); await go('holding-tax.html'); await type('p1', '1037010000'); expect('보유세: 불러온 값으로 셈한 세금은 손으로 넣은 것과 같음', [auto, auto.length > 7].join(' '), await get('out-total') + ' true');
    await go('property-tax.html', '반지하빌라'); await item('33㎡'); expect('재산세: 최저와 최고가 1.5배 넘게 벌어지는 빌라는 반지하를 알림', [await $v('price'), (await note()).includes('최저와 최고가 크게 벌어지는 빌라는 최저가 반지하 집의 값일 때가 많습니다.')].join(' '), '113,000,000 true');
    await press('다시 고르기'); await find('예시빌라'); await item('29㎡'); expect('재산세: 벌어지지 않으면 알리지 않음', [await $v('price'), /반지하/.test(await note())].join(' '), '187,500,000 false'); await type('price', '5'); expect('칸을 손으로 고치면 「넣었습니다」가 풀림', [await on(), (await note()).startsWith('공시가격 칸의 값이 바뀌었습니다.')].join(' '), '최저 가운데 최고 true');
    await press('다시 고르기'); await find('예시지구 a3'); expect('다른 지역의 건물은 나오지 않음', (await rows()).length, 0); await area('충북', '43114'); await find('예시지구 a3'); expect('블록 이름으로 찾기', (await rows())[0].split('공시')[0], '새터마을 전용 74㎡ 오창읍 양청리 예시지구 A3블록'); await find('오창읍 700'); expect('읍·면과 번지로 찾기', (await rows()).length, 1); await find('없는건물'); expect('못 찾으면', await note(), '맞는 건물이 없습니다. 이름 일부나 동, 번지로 찾아보세요. 단독·다가구주택과 오피스텔은 이 자료에 없습니다.');
    await area('광주·전남', '29140'); await find('보기츠'); expect('이름이 똑같은 건물이 먼저(세금 계산기)', (await rows())[0].slice(0, 11), '보기츠 전용 84㎡'); await ctx.clock.setFixedTime(new Date(2027, 4, 2, 9, 0, 0)); await go('property-tax.html', ''); expect('이듬해 5월부터는 새 공시가격을 알림', await page.$$eval(B + ' .gl-a', e => e.map(x => x.textContent).join()), '2027년 공시가격이 나왔습니다. 여기 있는 값은 2026년 것이니 알리미에서 새 값을 보세요.'); await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    for (const [f, id] of [P[3], P[4]]) { await go(f, '큰들 84㎡'); await page.evaluate(() => { const r = document.getElementById('region'); r.value = 'other'; r.dispatchEvent(new Event('change', { bubbles: true })); }); await item('84㎡'); expect(`${f}: 우리 집이 아니라 사려는 집`, (await note()).split('. ').pop(), '사려는 집의 값은 공시가격 알리미에서 동과 호로 확인하세요.'); const a = [await $v(id), await $v('region')]; await press('다시 고르기'); await area('충북', '43114'); await find('들판연립'); await item('66㎡'); const b = [await $v(id), await $v('region')]; await press('다시 고르기'); await area('광주·전남', '29140'); await find('보기츠'); await page.click(B + ' .ld-item'); expect(`${f}: 값과 지역(특별시·광역시)을 맞춤, 옛 광주도 광역시`, [...a, ...b, await $v('region')].join(' '), '1,037,010,000 metro 92,000,000 other metro'); }
    // 종부세: 합계에 더하기
    await go('comprehensive-property-tax.html', '큰들'); await item('84㎡'); const one = await $v('price'); await press('다른 집을 골라 합계에 더하기'); await find('큰들'); await item('114㎡'); expect('종부세: 둘째 집을 더하고 집 수도 고르라고 알림', [one, await $v('price'), (await note()).split('. ').slice(0, 2).join('. ')].join(' | '), '1,037,010,000 | 2,409,020,000 | 가운데 공시가격 13억 7,201만원을 더해 공시가격 합계가 24억 902만원이 됐습니다. 아래 「보유 주택」도 집 수에 맞게 고르세요');
    expect('종부세: 지분을 알리고, 두 채부터는 보유세 계산기로 잇기', [/공동명의인 집이면 내 지분만큼만 넣으세요\./.test(await note()), await page.$$eval(B + ' .gl-go', e => e.map(x => x.textContent + ' ' + (x.getAttribute('href') || '')).join('|'))].join(' '), 'true 다른 집을 골라 합계에 더하기 |집마다 따로 넣는 보유세 계산기 holding-tax.html');
    await press('최저'); expect('종부세: 더한 집만 바뀜', await $v('price'), '2,360,020,000'); await press('다시 고르기'); { const a = (await note()).split('. ')[1]; await type('price', '700000000'); expect('종부세: 더한 집을 다시 고를 때의 안내, 그 사이 합계를 고치면 새로 물음', [a, (await note()).split('. ')[1]].join(' | '), '누르면 방금 더한 집이 이 집의 가운데값으로 바뀝니다. | 누르면 가운데값이 공시가격 합계 칸에 들어갑니다.'); } await item('84㎡'); await type('price', '500000000'); await press('다시 고르기'); await item('84㎡'); expect('종부세: 손으로 넣은 합계가 있으면 먼저 물음', [await $v('price'), await note()].join(' | '), '500,000,000 | 공시가격 합계 칸에 이미 5억원이 있습니다. 가운데 공시가격 10억 3,701만원을 더하면 15억 3,701만원입니다.');
    await type('price', '900000000'); { const a = await note(), acts = () => page.$$eval(B + ' .gl-go', e => e.map(x => x.textContent).join()), b = await acts(); await type('price', ''); const c = [await note(), await acts()]; await press('합계 칸에 넣기'); expect('종부세: 묻는 사이에 합계를 고치거나 지우면 물음도 바뀜', [a, b, ...c, await $v('price')].join(' | '), '공시가격 합계 칸에 이미 9억원이 있습니다. 가운데 공시가격 10억 3,701만원을 더하면 19억 3,701만원입니다. | 합계에 더하기,이 집 값으로 바꾸기 | 공시가격 합계 칸이 비었습니다. 가운데 공시가격 10억 3,701만원을 넣으려면 누르세요. | 합계 칸에 넣기 | 1,037,010,000'); }
    await type('price', '500000000'); await press('가운데'); await press('합계에 더하기'); const sum = await $v('price'); await type('price', '500000000'); await press('가운데'); await press('이 집 값으로 바꾸기'); expect('종부세: 더하기와 바꾸기', [sum, await $v('price')].join(' '), '1,537,010,000 1,037,010,000'); await press('다른 집을 골라'); await find('큰들'); const adding = (await note()).split('. ')[1]; await page.click('.chip[data-preset="clear"]'); await page.waitForTimeout(30); expect('종부세: 더할 집을 고르다가 지우기를 누르면 안내도 처음으로', [adding, (await note()).split('. ')[1]].join(' | '), '누르면 가운데값을 공시가격 합계에 더합니다. | 누르면 가운데값이 공시가격 합계 칸에 들어갑니다.');
    // 전세보증보험: 최저 × 140%
    await go('jeonse-insurance.html', '보기하이츠'); expect('한두 세대뿐인 면적은 목록에 금액이 없음', (await rows()).join(' | '), '보기하이츠 전용 59㎡ 청운동 112세대, 누르면 공시가격이 나옵니다 | 보기하이츠 전용 74㎡ 청운동 111세대, 누르면 공시가격이 나옵니다 | 보기하이츠 전용 84㎡ 청운동 111세대, 누르면 공시가격이 나옵니다');
    await item('74㎡'); expect('한 세대: 고르는 단추 없이 그 값의 140%', [await $v('price'), await on() || '단추 없음', (await note()).startsWith('앞선 빚이 없을 때 이 면적의 보증금 상한은 5억 1,660만원입니다. 2026년 공시가격 4억 1,000만원의 140%를 주택가격 칸에 넣고')].join(' '), '574,000,000 단추 없음 true');
    await press('다시 고르기'); await page.selectOption('#region', 'other'); await find('예시빌라'); expect('전세보증보험: 목록 안내', [(await rows())[0], await note()].join(' | '), '예시빌라 전용 29㎡ 청운동 10-2공시가격 1억 8,500만~1억 9,000만 (6세대) | 2026년 1월 1일 기준입니다. 누르면 최저 공시가격의 140%가 주택가격 칸에 들어갑니다.'); await item('29㎡');
    expect('전세보증보험: 최저 공시가격 × 140%와 지역', [await $v('price'), await $v('region'), await on()].join(' '), (own[0] * 1.4).toLocaleString('en-US') + ' metro *최저 가운데 최고'); expect('전세보증보험: 상한의 폭', await note(), '앞선 빚이 없을 때 이 면적의 보증금 상한은 집에 따라 2억 3,310만원~2억 3,940만원입니다. 최저 값을 주택가격 칸에 넣고 지역도 맞췄습니다. 계약할 집의 값은 공시가격 알리미에서 동과 호로 확인하세요.');
    await type('deposit', '235000000'); const low = await get('out-max'); await press('최고'); expect('전세보증보험: 계산기의 상한도 같은 값(최저, 최고)', [low, await get('out-max')].join(' '), [own[0], own[5]].map(v => Math.round(v * 1.4 * .9).toLocaleString('en-US')).join(' ')); await page.selectOption('#region', 'other'); expect('지역만 바꿔도 풀림', await on(), '최저 가운데 최고');
    await press('다시 고르기'); await find('큰들'); expect('아파트만 맞으면 시세를 먼저 보라고', [(await rows()).length, await note()].join(' '), '0 아파트는 보증기관이 KB시세나 부동산테크 시세를 먼저 봅니다. 위의 「실거래가 불러오기」를 쓰세요.'); await press('시세가 없는 작은 아파트라면 공시가격으로 보기'); await item('84㎡'); expect('아파트도 이어 갈 수 있고, 상한은 지역 한도(수도권 7억원)까지', [await $v('price'), (await note()).split('. ')[0]].join(' | '), '1,383,214,000 | 앞선 빚이 없을 때 이 면적의 보증금 상한은 7억원입니다'); expect('아파트를 공시가격으로 보면, 시세가 있을 때 쓰지 않는다고 알림', /KB시세나 부동산테크 시세가 있으면 보증기관은 이 값을 쓰지 않습니다\./.test(await note()), true);
    await press('다시 고르기'); await find('아파트'); expect('섞여 나오면 빌라가 먼저, 아파트는 아파트라고 적음', (await rows()).map(x => x.split('공시')[0]).join(' | '), '작은아파트 전용 44㎡ 청운동 20-1 | 큰들아파트 전용 84㎡ 평창동 500, 아파트 | 큰들아파트 전용 114㎡ 평창동 500, 아파트'); await item('114㎡'); await press('실거래가 불러오기 펼치기'); expect('「실거래가 불러오기 펼치기」', [await page.$eval('#apt-load', e => e.open), await page.$eval(G, e => e.open)].join(' '), 'true false');
    { const A = '#apt-load', said = () => page.textContent(A + ' .field-help'); await page.waitForSelector(A + ' .ld-kind'); await page.selectOption(A + ' .ld-kind', 'v-'); await page.waitForTimeout(60); const s = await page.$$(A + ' select'); await s[1].selectOption('서울'); await s[2].selectOption('11110'); await page.waitForSelector(A + ' .ld-item'); await page.click(A + ' .ld-item'); expect('실거래가에서 빌라를 고르면 아래 줄을 알려 줌', [await $v('price'), (await said()).endsWith('보증기관은 빌라의 집값을 대체로 공시가격의 140%로 봅니다. 아래 「공시가격 불러오기」로 넣어 보세요.')].join(' '), '250,000,000 true');
      await go('jeonse-insurance.html', '예시빌라'); await page.click(A + ' > summary'); await page.waitForSelector(A + ' .ld-kind'); await page.selectOption(A + ' .ld-kind', 'v-'); await page.waitForTimeout(60); const s2 = await page.$$(A + ' select'); await s2[1].selectOption('서울'); await s2[2].selectOption('11110'); await page.waitForSelector(A + ' .ld-item'); await item('29㎡'); await page.click(A + ' .ld-item'); const a = [await $v('price'), await on()]; await press('최저'); expect('두 불러오기는 서로의 「넣었습니다」를 지움', [...a, await $v('price'), /넣었습니다/.test(await said())].join(' '), '250,000,000 최저 가운데 최고 259,000,000 false'); }
    await page.click('.chip[data-preset="clear"]'); await page.waitForTimeout(30); expect('지우기를 누르면 목록으로', [await $v('price'), await page.isVisible(B + ' .gl-on'), (await rows()).length].join(' '), '0 false 2'); expect('공시가격 불러오기 칸은 공유 링크·저장에 들어가지 않음', await page.$$eval(G + ' select, ' + G + ' input', e => e.length === 3 && e.every(x => !x.id && !x.name)), true);
    await area('광주·전남', '29140'); await find('보기츠'); expect('전세 계산기는 이름이 같은 아파트보다 빌라가 먼저', (await rows())[0].slice(0, 12), '보기츠빌 전용 21㎡'); expect('이름이 똑같은 아파트는 밀려나지 않고 한 줄 남음', (await rows())[5].split('공시')[0], '보기츠 전용 84㎡ 나동 2, 아파트'); await find('보기'); expect('밀려난 아파트가 있으면 알림', [(await rows()).some(x => /아파트/.test(x)), (await note()).endsWith('맞는 아파트도 있습니다. 아파트는 위의 「실거래가 불러오기」를 쓰세요.')].join(' '), 'false true');
    // 전세 사기 체크: 보이기만
    await go('jeonse-fraud-check.html', '예시빌라'); await type('price', '290000000'); await type('deposit', '240000000'); const was = [await $v('price'), await get('out-ratio')].join(' '); await item('29㎡'); expect('전세 사기 체크: 보증기관이 보는 집값만 보이고 시세 칸과 전세가율은 그대로', [was, await $v('price'), await get('out-ratio'), clean(await page.textContent(B + ' .gl-v'))].join(' | '), '290,000,000 82.76 | 290,000,000 | 82.76 | 2억 5,900만원~2억 6,600만원');
    expect('전세 사기 체크: 안내', await note(), '시세가 아니라서 집 시세 칸에는 넣지 않았습니다. 전세가율은 실거래가나 KB시세로 보세요. 이 집값으로 보증이 되는지는 아래에서 봅니다. 최저 값을 넣어 엽니다.'); await press('다시 고르기'); await find('반지하빌라'); await item('33㎡'); expect('전세 사기 체크: 반지하 글은 「시세가 아니라서」 뒤에', (await note()).split('. ').findIndex(x => /반지하/.test(x)), 2); await press('다시 고르기'); await find('예시빌라'); await item('29㎡');
    await page.click(B + ' a.gl-go'); await page.waitForURL('**/jeonse-insurance.html*'); await page.waitForTimeout(80); expect('전세보증보험으로 넘긴 값, 주소에는 남지 않음', [await $v('price'), await $v('deposit'), await $v('region'), await page.isChecked('#registered'), page.url().slice(T.length)].join(' '), '259,000,000 240,000,000 metro true jeonse-insurance.html');
    await go('jeonse-fraud-check.html', '큰들'); const apt = [(await rows()).length, (await note()).split('. ')[0]]; await press('시세가 없는'); await item('84㎡'); expect('전세 사기 체크: 아파트 안내와 이어 가는 길', [...apt, clean(await page.textContent(B + ' .gl-v')), await $v('price') || '시세 빈칸'].join(' | '), '0 | 아파트는 보증기관이 KB시세나 부동산테크 시세를 먼저 봅니다 | 13억 8,321만원~15억 2,042만원 | 시세 빈칸');
    // 좁은 폰과 넓은 화면의 두 칸 배치: 넘치거나 잘린 글자, 44px보다 낮은 단추
    const look = () => page.evaluate(b => { const g = document.querySelector(b), v = x => x.offsetParent, r = e => e.getBoundingClientRect(), ink = e => { const a = document.createRange(); a.selectNodeContents(e); return a.getBoundingClientRect(); }; return [document.documentElement.scrollWidth > innerWidth && '쪽 넘침', ...[...g.querySelectorAll('button, p, b, span, a, summary, small')].filter(x => v(x) && getComputedStyle(x).display !== 'inline' && x.scrollWidth > x.clientWidth + 1).map(x => '잘림 ' + x.textContent.slice(0, 16)), ...[...g.querySelectorAll('button, select, input, a.gl-go, summary')].filter(x => v(x) && r(x).height < 43.9).map(x => '낮음 ' + x.textContent.slice(0, 16)), ...[...g.querySelectorAll('.gl-pick button > *')].filter(x => ink(x).left < r(x.parentNode).left + 4 || ink(x).right > r(x.parentNode).right - 4).map(x => '밀림 ' + x.textContent), ...[...g.querySelectorAll('.gl-pick button')].filter(x => v(x) && [...x.children].some((a, k, e) => e.some((b, j) => j > k && ink(a).left < ink(b).right && ink(b).left < ink(a).right && ink(a).top + 2 < ink(b).bottom && ink(b).top + 2 < ink(a).bottom))).map(x => '겹침 ' + x.textContent), ...[...g.querySelectorAll('.ld-item i, .gl-on i')].filter(x => v(x) && x.getClientRects().length > 1).map(x => '갈라짐 ' + x.textContent)].filter(Boolean).join(', ') || '없음'; }, B);
    { const bad = [], scan = async f => { for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); const x = await look(); if (x !== '없음') bad.push(`${f} ${w}px ${x}`); } };   // 목록, 고른 뒤, 단추를 누른 뒤
      for (const [f, q, t, more, ...where] of [['jeonse-insurance.html', '비싼마을', '206㎡', '시세가 없는', '광주·전남', '29140'], ['property-tax.html', '비싼마을', '206㎡', '', '광주·전남', '29140'], ['jeonse-insurance.html', '예시빌라', '29㎡'], ['jeonse-insurance.html', '아파트', '84㎡', '시세가 없는'], ['jeonse-fraud-check.html', '반지하', '33㎡'], ['holding-tax.html', '큰들', '114㎡'], ['comprehensive-property-tax.html', '큰들', '84㎡', '최저']]) { await go(f, q, ...where); await scan(f); if (where[0] && more) { await press(more); await item(t); await scan(f); continue; } if (more === '최저') await type('price', '900000000'); await item(t); await scan(f); if (more) { await press(more); await scan(f); } }
      expect('공시가격 불러오기 320·360·390·1280px: 넘침·잘림·겹침 없고 누르는 곳 44px', bad.join(' / ') || '없음', '없음'); }
    await page.setViewportSize({ width: 320, height: 844 }); { const got = []; for (const f of ['jeonse-fraud-check.html', 'jeonse-insurance.html', 'property-tax.html']) { await go(f); got.push(await page.$eval(B + ' > summary small', e => e.offsetParent ? e.textContent + ' ' + getComputedStyle(e).fontSize : '숨김')); } expect('320px: 접힌 줄의 오른쪽 글자', got.join(' | '), '보증기관이 보는 집값 12px | 숨김 | 아파트, 빌라 13px'); }
    await page.setViewportSize({ width: 390, height: 844 }); await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true }); await page.goto(BASE + 'index.html'); }

  // ------------------------------------------------------------ 월세 시세 (2026-12-30)
  // 지어낸 월세 계약(rent_raw_sample.json)으로 셈과 세 화면(표·지역·건물)을 본다. 기대값은 손으로 셈한 것: 월세 + (보증금 - 맞출 보증금) × 전환율 ÷ 12, 전환율 5.25%
  { const { execFileSync } = require('child_process'), os = require('os'), T = 'http://home.test/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rent-'));
    const py = (f, a, input) => execFileSync('python3', ['-B', path.join(__dirname, f), ...a], { input, encoding: 'utf8', maxBuffer: 1 << 26 }), data = {};
    for (const k of ['apt', 'villa', 'offi']) { const o = path.join(dir, k + '.json'); py('data/fetch_aptprice.py', ['--kind', k, '--raw', path.join(__dirname, 'data/sample/rent_raw_sample.json'), '--out', o]); data[k] = JSON.parse(fs.readFileSync(o, 'utf8')); }
    const w = data.offi.regions['11110'].w; expect('월세 셈: 갱신·끝수·전세를 빼고 건물로 묶음', JSON.stringify([w.x.renew, w.x.odd, w.b.map(h => h[4].length)]), '[1,1,[1,2,5]]'); expect('월세 셈: 새 계약부터', w.b[2][4].map(c => c[4]).join(' '), '2609 2609 2609 2608 2607');
    { const code = `import sys, datetime; sys.path.insert(0, sys.argv[1])
import fetch_aptprice as f
R = lambda lot, seq="7": {"aptSeq": seq, "aptNm": "가단지", "mhouseNm": "가단지", "umdNm": "동", "jibun": lot, "buildYear": "2001", "excluUseAr": "59", "deposit": "5,000", "monthlyRent": "100", "dealYear": "2026", "dealMonth": "9", "floor": "3"}
n = lambda k, *r: [len(b[4]) for b in f.rent_deals(list(r), k)["b"]]
print(n("apt", R("1"), R("2")), n("villa", R("1"), R("2")), n("apt", R("1", ""), R("2", "")), end=" ")
g = lambda v: {b: {"s": v, "j": 0} for b in "sml"}; D = datetime.date(2026, 9, 21); old = {"fetched": "", "regions": {"A": {"at": "2026-09-20", "g": g(20)}}}
for w in ([["x"]], []): r = f.merge(old, [{"fetched": "2026-09-21", "regions": {"A": {"at": "2026-09-21", "g": g(0), "w": {"b": w}}}}], ["A"], D)[0]["regions"]["A"]; print("=", r["at"], r["g"]["m"]["s"], r.get("w"), end=" ")`; expect('아파트 월세는 단지 번호로 묶고, 월세만 온 날은 월세만 바꿈', execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim().replace(/\s+/g, ' '), "[2] [1, 1] [1, 1] A: 매매와 전세가 0건으로 와서 지난 값을 둡니다 = 2026-09-20 20 {'b': [['x']]} A: 매매와 전세가 0건으로 와서 지난 값을 둡니다 = 2026-09-20 20 None"); }
    expect('월세와 달별 값, 신고 건수를 담기 전에 받은 지역은 다시 받음', py('data/fetch_aptprice.py', ['--help']).length > 0 && execFileSync('python3', ['-B', '-c', 'import sys,datetime;sys.path.insert(0,sys.argv[1]);import fetch_aptprice as f;t=datetime.date(2026,12,30);print(f.fresh({"at":"2026-12-30"},t),f.fresh({"at":"2026-12-30","w":{}},t),f.fresh({"at":"2026-12-30","w":{},"t":{}},t),f.fresh({"at":"2026-12-30","w":{},"t":{},"q":{}},t),f.fresh({"at":"2026-12-29","w":{},"t":{},"q":{}},t),f.fresh(None,t))', path.join(__dirname, 'data')], { encoding: 'utf8' }).trim(), 'False False False True False False');
    const all = JSON.stringify(data), html = py('build/pages_rent.py', [], all), files = JSON.parse(py('build/pages_rent.py', ['files'], all)), TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' }; let cut = '';
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html'; if (cut && p === cut) return r.abort(); const b = p === 'rent-price.html' ? html : p.startsWith('apt/') ? files[p.slice(4)] : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null;
      return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + u); await page.waitForTimeout(60); }, chip = async (g, x) => { await page.click(`#${g} .chip[data-v="${x}"]`); await page.waitForTimeout(60); };
    const rows = s => page.$$eval(s, t => t.filter(r => r.offsetParent).map(r => [...r.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('/')).join(' ')), names = () => page.$$eval('#rl-list b', e => e.map(x => x.textContent).join(',')), where = () => page.evaluate(() => [['rp-region', '표'], ['rp-home', '지역'], ['rp-one', '건물']].filter(x => !document.getElementById(x[0]).hidden).map(x => x[1]).join() + ' ' + location.hash);
    await go('rent-price.html'); expect('월세 제목·설명·검색', [(await page.title()).startsWith('월세 시세 — 2026년 9월'), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html)].join(' '), 'true true false');
    expect('월세 요약', (await get('rp-sum')).trim(), '6월 1일부터 9월 20일까지 맺은 새 월세 계약은 오피스텔 39건, 빌라 7건, 아파트 6건입니다. 보증금을 1,000만원으로 맞춘 오피스텔(전용 40㎡ 이하) 월세의 가운데값은 서울 74만원, 경기 52만원입니다.');
    expect('월세 표: 처음은 오피스텔 40㎡ 이하, 보증금 1,000만원', await rows('#rp-rows tr'), '종로구/74만원7건/52만~76만원'); expect('시·도별 월세', await rows('#rs-tbl tbody tr'), '서울/160만원/47만원/74만원 경기/—/—/52만원 광주·전남/—/—/21만원');
    await chip('rp-base', 5000); expect('보증금 5,000만원으로 맞춤', [await rows('#rp-rows tr'), await get('rp-base-t')].join(' '), '종로구/57만원7건/35만~59만원 5,000만원'); await chip('rp-zone', 'etc'); await chip('rp-base', 10000); expect('맞추면 월세가 남지 않는 곳은 「—」', await rows('#rp-rows tr'), '광주·전남목포시/—5건/—');
    await chip('rp-zone', '서울'); await chip('rp-base', 1000); await chip('rp-band', 'm'); expect('5건보다 적으면 「—」', await rows('#rp-rows tr'), '종로구/—1건/—'); await chip('rp-zone', '인천'); expect('계약이 없는 지역', [await get('rp-n'), await page.isVisible('#rp-none')].join(' '), '0곳 true');
    cut = 'apt/r-v.json'; await go('rent-price.html'); await page.click('.ap-kind a[href="#villa"]'); await page.waitForTimeout(100); expect('표를 못 받으면 알림', /불러오지 못했습니다/.test(await get('rp-none')), true); cut = ''; await chip('rp-base', 1000); expect('다시 누르면 받음', await rows('#rp-rows tr'), '종로구/47만원6건/45만~51만원');
    await page.click('#rp-region .ap-kind a[href="#apt"]'); await page.waitForTimeout(60); expect('아파트는 60~85㎡, 보증금 1억원부터', [await rows('#rp-rows tr'), await page.$$eval('#rp-base .chip', e => e.map(x => x.textContent + (x.classList.contains('active') ? '*' : '')).join(','))].join(' '), '종로구/160만원5건/154만~168만원 5,000만원,1억원*,3억원');
    await go('rent-price.html'); await page.click('#rp-rows a'); await page.waitForSelector('#rl-list button'); expect('월세 지역 화면', [await where(), await page.textContent('h1'), await get('rh-m'), await get('rh-q'), await names()].join(' | '), '지역 #o-11110 | 서울 종로구 오피스텔 월세 | 74만원 | 52만~76만원 | 시험오피스텔,견본 <i>기울임</i> 타워,견본동 30-1');
    expect('월세 지역에서 우리 동네로', await page.getAttribute('#rh-town', 'href'), 'my-town.html#11110'); expect('월세 동별 표', await rows('#rd-rows tr'), '시험동/76만원4건/75만~78만원 견본동/52만원3건/44만~52만원'); expect('뺀 계약을 적음', /갱신 1건, 보증금이 100만원 단위가 아닌 1건은 뺐습니다/.test(await get('rh-note')), true);
    await page.fill('#rl-q', '견본동 30'); expect('번지로 건물 찾기', await names(), '견본동 30-1'); await page.fill('#rl-q', '시험'); await page.click('#rl-list button'); expect('월세 건물 화면', [await where(), await get('ro-t'), await get('ro-v'), await get('ro-n'), await rows('#ro-rows tr')].join(' | '), '건물 #o-11110 | 시험오피스텔 | 76만원 | 4건 | 9월7층 · 31㎡/1,000만 / 78만/78만원 9월12층 · 31㎡/5,000만 / 60만/78만원 8월4층 · 31㎡/1,000만 / 75만/75만원 7월9층 · 31㎡/1억 / 35만/74만원');
    expect('건물 이름은 주소와 제목에 없음', /시험오피스텔/.test(decodeURIComponent(page.url()) + await page.title()), false); await chip('ro-area', 45); expect('건물에서 면적을 고름', [await get('ro-k'), await get('ro-v')].join(' '), '맞춘 월세 119만원'); await chip('ro-area', 31);
    await page.reload(); await page.waitForSelector('#rp-one:not([hidden])'); expect('건물에서 새로 고침', [await where(), await get('ro-t')].join(' '), '건물 #o-11110 시험오피스텔');
    await page.goBack(); await page.waitForTimeout(60); expect('뒤로 가면 건물 목록', await where(), '지역 #o-11110'); await page.goBack(); await page.waitForTimeout(60); expect('한 번 더 뒤로 가면 표', [await where(), await page.textContent('h1')].join(' '), '표  월세 시세');
    await go('rent-price.html#o-11110'); await page.waitForSelector('#rl-list button'); await page.click('#rp-home .ap-back a'); expect('주소로 들어온 뒤 표로', await where(), '표 #offi'); await go('rent-price.html#o-11110'); await page.waitForSelector('#rl-list button'); await page.click('#rl-list button'); const L = await page.$$eval('#ro-go a', e => e.map(a => a.getAttribute('href')));
    await page.click('#ro-back'); await page.waitForTimeout(60); expect('건물 목록으로', await where(), '지역 #o-11110'); await go(L[0]); expect('월세 실부담으로 넘긴 값', [await page.inputValue('#deposit'), await page.inputValue('#rent')].join(' '), '10,000,000 760,000'); await go(L[1]); expect('전환율 계산기로 넘긴 값', [await page.isChecked('input[name=mode][value=m2j]'), await page.inputValue('#deposit'), await page.inputValue('#rent')].join(' '), 'true 10,000,000 760,000');
    await go('rent-price.html#o-12110'); await page.waitForSelector('#rl-list button'); await chip('rh-base', 10000); expect('월세가 남지 않으면 까닭을 적음', [await get('rh-m'), /월세가 남지 않습니다/.test(await get('rh-note')), /월세 —/.test(await page.textContent('#rl-list'))].join(' '), '— true true'); await page.click('#rl-list button'); expect('그런 건물은 계산기 단추 없음', await page.isVisible('#ro-go'), false);
    await go('rent-price.html#o-41135'); await page.waitForSelector('#rl-list button'); expect('건물 스무 곳, 동 여덟 곳만', [await page.$$eval('#rl-list button', e => e.length), await get('rl-more'), await page.$$eval('#rd-rows tr', e => e.length), await get('rd-more')].join(' '), '20 나머지 6곳 더 보기 8 나머지 3개 동 더 보기'); await page.click('#rl-more'); await page.click('#rd-more'); expect('나머지 펼침', [await page.$$eval('#rl-list button', e => e.length), await page.$$eval('#rd-rows tr', e => e.length)].join(' '), '26 11');
    expect('넣은 글자가 태그로 풀리지 않음(월세)', await page.$$eval('#rl-list i, #rp-one i', e => e.length), 0);
    for (const vw of [320, 360, 390, 1280]) { await page.setViewportSize({ width: vw, height: 844 }); for (const u of ['', '#o-11110', 'one', '#apt']) { await go('rent-price.html' + (u === 'one' ? '#o-11110' : u)); if (u === 'one') { await page.waitForSelector('#rl-list button'); await page.click('#rl-list button'); }
      expect(`월세 시세 넘침 없음(${u || '표'}, ${vw}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .ap-kind, .ap-stat b, .ld-item')].every(e => e.scrollWidth <= e.clientWidth + 1 || !e.offsetParent)), true); } }
    await page.setViewportSize({ width: 390, height: 844 }); await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true });
    await fresh('rent-price.html'); expect('월세 시세: 저장소에서는 빈 자료이고 검색 제외', [await page.$$eval('#rp-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow');
  }

  // ------------------------------------------------------------ 주간 아파트 매매 (2026-12-31)
  // 앞은 계약한 주·새 신고를 세는 식(fetch_aptprice.py), 뒤는 지어낸 건수(sample/weekly_sample.json)로 그린 화면
  { const { execFileSync } = require('child_process'), T = 'http://week.test/', SAMPLE = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sample/weekly_sample.json'), 'utf8'));
    const draw = d => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_weekly.py')], { input: JSON.stringify(d), encoding: 'utf8', maxBuffer: 1 << 26 });
    const code = `import sys, json; sys.path.insert(0, sys.argv[1])
import fetch_aptprice as f
R = lambda y, m, d, **k: {"excluUseAr": "84.9", "dealAmount": "50,000", "dealYear": str(y), "dealMonth": str(m), "dealDay": str(d), **k}
print(json.dumps(f.week_counts([R(2026, 12, 20), R(2026, 12, 21), R(2026, 12, 27), R(2026, 12, 22, cdealType="O"), R(2026, 12, 22, dealingGbn="직거래"), R(2026, 10, 1), R(2026, 10, 5), R(2026, 2, 30)], "2026-10-01")))
q = None
for at, m in [("2026-12-30", {"202611": 10, "202612": 5}), ("2026-12-31", {"202611": 11, "202612": 9}), ("2027-01-01", {"202611": 0, "202612": 9, "202701": 3}), ("2027-01-02", {"202610": 50, "202612": 10, "202701": 3})]: q = f.filed(q, {"m": m}, at)
print(json.dumps(q)); print(json.dumps(f.filed({"since": "2026-01-01", "m": {"202612": 1}, "d": {"2026-10-01": 4, "2026-12-01": 2}}, {"m": {"202612": 1}}, "2026-12-31")["d"]))`;
    const [wk, fl, old] = execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim().split('\n');
    expect('주간 셈: 월요일부터 묶고 해제·직거래·반쪽 주·없는 날짜는 뺌', wk, '{"2026-10-05": 1, "2026-12-14": 1, "2026-12-21": 2}');
    expect('새 신고 셈: 처음 날은 0, 늘어난 만큼만, 자료가 덜 온 날과 뒤늦게 받은 옛 달은 세지 않음', fl, '{"since": "2026-12-30", "m": {"202610": 50, "202612": 10, "202701": 3}, "d": {"2026-12-31": 5, "2027-01-01": 3, "2027-01-02": 1}}');
    expect('새 신고 셈: 70일이 지난 날은 지움', old, '{"2026-12-01": 2}');

    const early = JSON.parse(JSON.stringify(SAMPLE)); for (const r of Object.values(early.regions)) r.q = { since: r.at, m: {}, d: {} };
    let html = draw(SAMPLE); const later = html, soon = draw(early), M = JSON.parse(html.match(/id="wk-conf">([^<]+)</)[1]);
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html', b = p === 'apt-weekly.html' ? html : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null; return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' }[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + 'apt-weekly.html' + u); await page.waitForTimeout(60); }, zone = x => page.click(`#wk-zone .chip[data-v="${x}"]`), by = x => page.click(`#wk-mode input[value=${x}] + span`);
    const rows = k => page.$$eval('#wk-rows li', (e, k) => e.slice(0, k).map(x => ['.n', '.t', '.v'].map(s => x.querySelector(s).textContent.trim()).join('/')).join(' '), k), head = async () => [await get('wk-t'), await get('wk-when')].join(' ');
    const S0 = SAMPLE.regions, sum = (c, a, b) => Object.entries(S0[c].q.d).filter(([d]) => a <= d && d <= b).reduce((s, x) => s + x[1], 0);
    await go(''); expect('주간 매매 제목·설명', [await page.title(), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html)].join(' '), '주간 아파트 매매 동향 — 2026년 9월 시·군·구별 매매 건수 순위 true false');
    expect('신고 기한이 지난 주와 아직 신고 중인 주', [M.w.length, M.w[0], M.w[M.open], M.w[M.w.length - 1]].join(' '), '12 2026-06-22 2026-08-17 2026-09-07');
    expect('주간 매매 요약', (await get('wk-sum')).startsWith('2026년 9월 20일까지 신고된 계약을 셌습니다. 신고 기한이 지난 마지막 주인 8월 10~16일에 맺은 아파트 매매는 시·군·구 15곳에서 ' + Object.values(S0).reduce((s, r) => s + (r.c['2026-08-10'] || 0), 0) + '건입니다.'), true);
    expect('새로 신고된 순서: 최근 7일과 그 앞 7일', [await head(), await rows(2)].join(' '), '많이 신고된 순서 9월 14~20일 1/경기 용인시 수지구/58건앞 7일보다 −8 2/서울 송파구/53건앞 7일보다 +12');
    expect('새 신고 건수는 쌓인 날을 더한 값', [sum('41465', '2026-09-14', '2026-09-20'), sum('41465', '2026-09-07', '2026-09-13')].join(' '), '58 66');
    expect('이틀 넘게 못 받은 지역은 새 신고에서 뺌', [String(M.r.find(r => r[0] === '26350')[4]), await page.$$eval('#wk-rows li', e => e.length), await get('wk-more')].join(' '), 'null 10 4곳 더 보기');
    const lines = () => page.$$eval('#wk-rows a', e => e.map(a => [a.getAttribute('href'), a.className, a.innerHTML.replace(/ style="[^"]*"/, ''), parseFloat(a.querySelector('i').style.width).toFixed(1)].join('|')).join('\n')); const first = await lines(); await zone('서울'); expect('서울만', await page.$$eval('#wk-rows .t', e => e.map(x => x.textContent.trim().slice(0, 2)).join(',')), '서울,서울,서울,서울,서울'); await zone('all'); const again = await lines(); expect('HTML에 그려 둔 줄과 스크립트가 그린 줄이 같음', first === again, true);
    await page.click('#wk-more'); expect('나머지 펼침', [await page.$$eval('#wk-rows li', e => e.length), await page.isVisible('#wk-more'), await page.evaluate(() => document.activeElement.className)].join(' '), '14 false wk-row');
    await by('week'); expect('계약한 주로: 같은 건수는 같은 순위', [await head(), await rows(4)].join(' '), '많이 계약한 순서 8월 10~16일 1/경기 용인시 수지구/52건한 주 전보다 −15 2/서울 송파구/42건한 주 전보다 −7 2/경기 고양시 덕양구/42건한 주 전보다 −6 4/서울 강서구/40건한 주 전보다 −1');
    await page.selectOption('#wk-week', '10'); expect('아직 신고 중인 주는 앞 주와 견주지 않음', [await page.isVisible('#wk-open'), await head(), await rows(1)].join(' '), 'true 많이 계약한 순서 8월 31일~9월 6일 1/경기 용인시 수지구/21건아직 신고 중'); await page.selectOption('#wk-week', '7'); expect('기한이 지난 주로 돌아오면 안내가 사라짐', await page.isVisible('#wk-open'), false);
    await zone('etc'); expect('그 외 지역', [await page.isVisible('#wk-sido-s'), await page.$$eval('#wk-rows .t', e => e.map(x => x.textContent.trim()).sort().join(','))].join(' '), 'true 강원 강릉시,경북 울릉군,광주·전남 동구,부산 해운대구,세종시'); await page.selectOption('#wk-sido-s', '경북'); expect('시·도 고르기', await page.$$eval('#wk-rows .t', e => e.map(x => x.textContent.trim()).join(',')), '경북 울릉군');
    expect('시·도별 표', (await page.$$eval('#ws-tbl tr', t => t.slice(0, 2).map(r => [...r.children].map(c => c.textContent.trim()).join('/')).join(' '))), '시·도/7월 27일~8월 2일/8월 3~9일/8월 10~16일 서울5곳/' + ['2026-07-27', '2026-08-03', '2026-08-10'].map(w => ['11350', '11500', '11680', '11710', '11110'].filter(c => S0[c]).reduce((s, c) => s + (S0[c].c[w] || 0), 0) + '건').join('/'));

    await go(''); await page.click('#wk-rows a'); await page.waitForTimeout(60); expect('주간 매매 지역 화면', [new URL(page.url()).hash, await page.textContent('h1'), await get('wh-k0'), await get('wh-v0'), await get('wh-s0'), await get('wh-v1'), await get('wh-s1'), await get('wh-when')].join(' | '), '#41465 | 경기 용인시 수지구 주간 매매 | 8월 10~16일 | 52건 | 한 주 전 67건 | 58건 | 최근 7일, 그 앞 7일 66건 | 8월 10~16일 52건');
    expect('주별 막대: 12개, 넷은 신고 중', [await page.$$eval('#wh-plot .bar', e => e.length), await page.$$eval('#wh-plot .bar.open', e => e.length), await page.isVisible('#wk-list'), await page.isVisible('#wk-sido')].join(' '), '12 4 false false');
    await page.mouse.move(1, 1); await page.waitForTimeout(80); await page.focus('#wh-plot svg'); await page.keyboard.press('ArrowRight'); const k1 = await get('wh-when'); await page.keyboard.press('Home'); expect('막대를 자판으로 고름', [k1, await get('wh-when'), await page.getAttribute('#wh-plot svg', 'aria-valuetext')].join(' | '), `8월 17~23일 ${S0['41465'].c['2026-08-17']}건, 아직 신고 중 | 6월 22~28일 ${S0['41465'].c['2026-06-22']}건 | 6월 22~28일 ${S0['41465'].c['2026-06-22']}건`);
    { await page.$eval('#wh-plot', e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(80); const b = await (await page.$('#wh-plot .bar:nth-of-type(3)')).boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + 4); expect('막대를 눌러 고름', await get('wh-when'), `7월 6~12일 ${S0['41465'].c['2026-07-06']}건`); }
    await page.click('.wk-tbl summary'); expect('숫자로 보기', await page.$$eval('#wh-rows tr', t => [t.length, t[0].textContent, t[11].textContent].join(' ')), `12 9월 7~13일${S0['41465'].c['2026-09-07']}건 (신고 중) 6월 22~28일${S0['41465'].c['2026-06-22']}건`);
    expect('단지별 실거래가·우리 동네로', [await page.getAttribute('#wh-apt', 'href'), await page.getAttribute('#wh-town', 'href')].join(' '), 'apt-price.html#41465 my-town.html#41465'); await page.goBack(); await page.waitForTimeout(60); expect('뒤로 가면 순서', [await page.isVisible('#wk-list'), await page.textContent('h1')].join(' '), 'true 주간 아파트 매매 동향');
    await go('#36110'); expect('주소로 바로 열기', await page.textContent('h1'), '세종시 주간 매매'); await go('#26350'); expect('그날 못 받은 지역은 며칠까지의 값인지 적음', [await get('wh-v1'), await get('wh-s1'), await get('wk-sub'), await get('wk-late')].join(' | '), '— | 이번 자료를 받지 못한 지역입니다 | 9월 17일까지 신고된 아파트 매매 계약입니다 | 부산 해운대구: 이번 자료를 받지 못해 지난번 값(9월 17일까지 신고된 계약)을 씁니다. 최근 몇 주의 건수가 실제보다 적을 수 있습니다.'); { const o = JSON.parse(JSON.stringify(SAMPLE)); o.regions['26350'].at = '2026-09-12'; html = draw(o); await go(''); expect('7일 넘게 못 받은 지역은 뺌', [/26350/.test(html), /시·군·구 14곳에서/.test(await get('wk-sum'))].join(' '), 'false true'); html = later; } { const o = JSON.parse(JSON.stringify(early)); o.regions['41465'].at = '2026-09-14'; html = draw(o); await go('#41465'); expect('지난번 값을 쓰는 지역은 받은 날로 신고 기한을 가름', [await get('wh-k0'), await page.$$eval('#wh-plot .bar.open', e => e.length), await get('wh-when')].join(' | '), `8월 3~9일 | 5 | 8월 3~9일 ${S0['41465'].c['2026-08-03']}건`);
      await go(''); const a = await lines(); expect('순서에서도 앞 주와 견주지 않음(스크립트가 그려도 같음)', await rows(1), '1/경기 용인시 수지구/52건아직 신고 중'); await zone('서울'); await zone('all'); expect('지난번 값이 섞여도 HTML과 스크립트의 줄이 같음', a === await lines(), true); html = later; }
    await go('#main'); expect('다른 자리 주소는 건드리지 않음', await page.isVisible('#wk-list'), true); expect('자료가 새것이면 묵은 안내 없음', await page.isVisible('#wk-stale'), false);
    for (const [n, h] of [['모인 뒤', later], ['모으는 중', soon]]) { html = h; for (const w of [320, 360, 390, 800, 1280]) { await page.setViewportSize({ width: w, height: 844 }); for (const u of ['', '#41465']) { await go(u); expect(`주간 매매 넘침 없음(${n}, ${u || '순서'}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .wk-row, .wk-row .v, .wk-sum div, #wh-plot')].every(e => !e.offsetParent || e.scrollWidth <= e.clientWidth + 1)), true); } } }
    html = soon; await page.setViewportSize({ width: 390, height: 844 }); await go(''); expect('모으는 중: 계약한 주만 보이고 안내를 적음', [await page.$$eval('#wk-mode', e => e.length), await page.isVisible('#wk-soon'), await page.isVisible('#wk-week'), await head()].join(' '), '0 true true 많이 계약한 순서 8월 10~16일');
    html = soon.replace(/2026-09-20/g, '2026-09-10'); await go(''); expect('묵은 자료면 안내', await page.isVisible('#wk-stale'), true);
    // 가격 변동률(한국부동산원 주간 지수): 앞은 받는 스크립트의 이어 받기, 뒤는 지어낸 지수(sample/rone_sample.json)로 그린 화면
    { const RS = path.join(__dirname, 'data/sample/rone_sample.json'), RD = JSON.parse(fs.readFileSync(RS, 'utf8')), rdraw = (d, f = RS) => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_weekly.py')], { input: JSON.stringify(d), encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, RONE_FILE: f } });
      const rcode = `import sys, json, datetime; sys.path.insert(0, sys.argv[1])
import fetch_rone as f
c = f.codes(); print(json.dumps([c(x) for x in ("전국", "지방권", "서울", "서울>강북지역>도심권>종로구", "경기>경부2권>용인시>기흥구", "경기>경부2권>용인시", "전남광주>광주>동구", "전남광주>전남>목포시", "전남광주>전남", "세종", "부산>중부산권", "경북>포항시>남구")], ensure_ascii=False))
W = [("202636", "2026-08-31"), ("202637", "2026-09-07"), ("202638", "2026-09-14"), ("202639", "2026-09-21")]; NAMES = ("전국", "서울", "서울>강북지역>도심권>종로구"); log = []
def fake(n, scale=1, rent=None):
    def get(key, table, start):
        log.append(start); last = n if table == f.TABLES["sale"] or rent is None else rent
        return [{"WRTTIME_IDTFR_ID": w, "WRTTIME_DESC": d, "CLS_FULLNM": x, "DTA_VAL": (100 + i) * scale} for i, (w, d) in enumerate(W[:last]) if w >= start for x in NAMES]
    return get
now = datetime.datetime(2026, 9, 24, 6, 17, tzinfo=f.KST); a = f.refresh("k", now, None, fake(3)); n1 = len(log); b = f.refresh("k", now, a, fake(4)); n2 = len(log); r = f.refresh("k", now, a, fake(4, 2)); n3 = len(log)
print(json.dumps([a["weeks"], a["last"], a["sale"]["11110"], n1])); print(json.dumps([b["weeks"][-1], b["sale"]["11110"], log[n1:n2]])); print(json.dumps([r["sale"]["11110"], n3 - n2]))
try: f.refresh("k", now, a, fake(4, 1, 3)); print("통과")
except f.Failed as e: print(e)
bad = json.loads(open(sys.argv[2], encoding="utf-8").read())
try: f.check(bad, None); print("통과")
except f.Failed as e: print(e)`;
      const [cd, a1, a2, a3, a4, a5] = execFileSync('python3', ['-B', '-c', rcode, path.join(__dirname, 'data'), RS], { encoding: 'utf8' }).trim().split('\n');
      expect('부동산원 지역 이름 → 시·군·구 코드', cd, '["전국", "그 외 지역", "서울", "11110", "41463", null, "12210", "12110", null, "36110", null, "47111"]');
      expect('주간 지수 처음 받기', a1, '[["2026-08-31", "2026-09-07", "2026-09-14"], "202638", [100.0, 101.0, 102.0], 2]'); expect('주간 지수 이어 받기: 마지막 주부터만 물음', a2, '["2026-09-21", [100.0, 101.0, 102.0, 103.0], ["202638", "202638"]]');
      expect('마지막 주의 값이 바뀌었으면 처음부터 다시', a3, '[[200.0, 202.0, 204.0, 206.0], 4]'); expect('매매와 전세의 마지막 주가 다르면 쓰지 않음', a4, '매매와 전세의 마지막 주가 다름'); expect('지역이 적게 오면 쓰지 않음', a5, '지역이 모자람');
      const rate = (k, c, i) => { const v = RD[k][c], n = v.length - 1 - i, x = Math.round((v[n] / v[n - 1] - 1) * 1e4) / 100; return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(2) + '%'; }; const RH = rdraw(SAMPLE); html = RH; await page.setViewportSize({ width: 390, height: 844 });
      const rrows = k => page.$$eval('#wr-rows li', (e, k) => e.slice(0, k).map(x => ['.n', '.t', '.v'].map(s => x.querySelector(s).textContent.trim()).join('/')).join(' '), k), rlines = () => page.$$eval('#wr-rows a', e => e.map(a => [a.getAttribute('href'), a.innerHTML.replace(/ style="[^"]*"/, ''), parseFloat(a.querySelector('i').style.width).toFixed(1)].join('|')).join('\n')), vis = async () => (await page.$$eval('#wk-tab, #wr-list, #wr-sido, #wr-home, #wk-list, #wk-sido, #wk-home', e => e.filter(x => x.offsetParent).map(x => x.id))).join(' ');
      await go(''); expect('변동률: 제목·설명', [await page.title(), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html)].join(' '), '주간 아파트값 변동률 — 2026년 9월 14일 기준 시·군·구 순위와 매매 건수 true false'); expect('변동률 탭이 먼저', await vis(), 'wk-tab wr-list wr-sido');
      expect('변동률 요약', await get('wr-sum'), '2026년 9월 14일 조사 기준입니다. 한 주 전보다 오른 시·군·구가 8곳, 내린 곳이 5곳, 그대로인 곳이 1곳입니다.'); expect('변동률 네 칸은 지수로 셈한 값', await page.$$eval('#wr-tiles div', e => e.map(x => x.textContent.trim()).join(' ')), ['전국', '서울', '경기', '인천'].map(c => `${c}${rate('sale', c, 0)}한 주 전 ${rate('sale', c, 1)}`).join(' '));
      expect('변동률 높은 순서', await rrows(2), '1/경기 용인시 수지구/+0.38%한 주 전 +0.14% 2/서울 종로구/+0.25%한 주 전 +0.08%'); const l1 = await rlines(); await page.click('#wr-zone .chip[data-v="서울"]'); expect('변동률: 서울만', await page.$$eval('#wr-rows .t', e => e.every(x => x.textContent.startsWith('서울')) && e.length), 5); await page.click('#wr-zone .chip[data-v=all]'); expect('변동률: HTML과 스크립트의 줄이 같음', l1 === await rlines(), true);
      await page.click('#wr-sort'); expect('변동률 낮은 순서', [await get('wr-sort'), await rrows(2)].join(' '), '낮은 순서 1/서울 강남구/−0.58%한 주 전 +0.13% 2/광주·전남 동구/−0.20%한 주 전 −0.05%'); await page.click('#wr-more'); expect('변동률 나머지 펼침', [await page.$$eval('#wr-rows li', e => e.length), await page.isVisible('#wr-more')].join(' '), '14 false');
      await page.click('#wr-kind input[value=rent] + span'); expect('전세가로 바꿈', [await get('wr-t'), await page.textContent('#wr-tiles b')].join(' '), '전세가 변동률 ' + rate('rent', '전국', 0)); await page.click('#wr-zone .chip[data-v=etc]'); await page.selectOption('#wr-sido-s', '강원'); expect('변동률 시·도 고르기', await rrows(9), `1/강원 강릉시/${rate('rent', '51150', 0)}한 주 전 ${rate('rent', '51150', 1)}`);
      expect('시·도별 변동률 표', await page.$$eval('#wrs-tbl tr', t => t.slice(0, 2).map(r => [...r.children].map(c => c.textContent.trim()).join('/')).join(' ')), '시·도/8월 31일/9월 7일/9월 14일 수도권/' + [2, 1, 0].map(i => rate('sale', '수도권', i)).join('/'));
      await page.click('#wk-tab input[value=count] + span'); await page.waitForTimeout(80); expect('매매 건수 탭', [await vis(), new URL(page.url()).hash].join(' '), 'wk-tab wk-list wk-sido #count'); await page.click('#wk-rows a'); await page.waitForTimeout(80); expect('건수에서 지역을 눌러도 변동률과 건수가 함께', [await vis(), await page.textContent('h1'), await get('wrh-v0'), await get('wrh-v1'), await get('wh-v0')].join(' | '), `wr-home wk-home | 경기 용인시 수지구 주간 매매 | +0.38% | ${rate('rent', '41465', 0)} | 52건`);
      await page.click('#wr-home .ap-back a'); await page.waitForTimeout(80); expect('온 탭으로 돌아감', await vis(), 'wk-tab wk-list wk-sido'); await go('#11680'); expect('변동률 그래프: 13주, 마지막 주를 고른 채', [await page.$$eval('#wrh-plot path', e => e.length), await get('wrh-when')].join(' '), '13 9월 14일 −0.58%');
      await page.mouse.move(1, 1); await page.focus('#wrh-plot svg'); await page.keyboard.press('ArrowLeft'); expect('변동률 막대를 자판으로 고름', [await get('wrh-when'), await page.getAttribute('#wrh-plot svg', 'aria-valuetext')].join(' | '), '9월 7일 +0.13% | 9월 7일 +0.13%'); await page.click('#wr-home summary'); expect('변동률 숫자로 보기', await page.$$eval('#wrh-rows tr', t => [t.length, t[0].textContent].join(' ')), `13 9월 14일−0.58%${rate('rent', '11680', 0)}`);
      await go('#47940'); expect('주간 변동률이 없는 군', [await vis(), await page.isVisible('#wh-norate'), await page.textContent('h1'), await page.isVisible('#wk-home .ap-back')].join(' | '), 'wk-home | true | 경북 울릉군 주간 매매 | true'); await go('#main'); expect('변동률: 모르는 주소로 들어와도 한 탭만', await vis(), 'wk-tab wr-list wr-sido');
      for (const w of [320, 360, 390, 800, 1280]) { await page.setViewportSize({ width: w, height: 844 }); for (const u of ['', '#11680', '#count']) { await go(u); expect(`변동률 넘침 없음(${u || '순서'}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .wk-row, .wk-row .v, .wr-tiles div, .wk-sum div, #wrh-plot')].every(e => !e.offsetParent || e.scrollWidth <= e.clientWidth + 1)), true); } }
      html = rdraw({ fetched: '', regions: {} }); await page.setViewportSize({ width: 390, height: 844 }); await go(''); const only = await vis(); await page.click('#wr-rows a'); await page.waitForTimeout(80); expect('실거래가 자료가 없으면 변동률만', [only, await vis(), /noindex/.test(html)].join(' | '), 'wr-list wr-sido | wr-home | false'); }
    await page.unroute(T + '**'); await fresh('apt-weekly.html'); expect('주간 매매: 저장소에서는 빈 자료이고 검색 제외', [await page.$$eval('#wk-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow'); }

  // ------------------------------------------------------------ 내 집 마련 (2026-12-31)
  // 살 수 있는 집값은 원래 계산기 두 곳(대출 한도, 필요한 현금)의 화면에 그 값을 넣어 견준다. 거래는 지어낸 계약으로 그린다
  { const { execFileSync } = require('child_process'), os = require('os'), T = 'http://home.test/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), N = x => Number(String(x).replace(/\D/g, ''));
    const py = (f, a, input) => execFileSync('python3', ['-B', path.join(__dirname, f), ...a], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
    const read = (k, f) => { const o = path.join(dir, k + '.json'); py('data/fetch_aptprice.py', ['--kind', k, '--raw', path.join(__dirname, 'data/sample', f), '--out', o]); return JSON.parse(fs.readFileSync(o, 'utf8')); };
    const files = JSON.parse(py('build/pages_aptprice.py', ['files'], JSON.stringify({ apt: read('apt', 'aptprice_raw_sample.json'), villa: read('villa', 'homeprice_raw_sample.json'), offi: read('offi', 'homeprice_raw_sample.json') })));
    const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' }, asked = []; let gone = false;
    await page.route(T + '**', r => { const u = new URL(r.request().url()), p = u.pathname.slice(1) || 'index.html'; if (p.startsWith('apt/')) asked.push(p + u.search); const b = p.startsWith('apt/') ? (gone ? null : files[p.slice(4)]) : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null;
      return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + u); }, txt = async id => (await page.textContent('#' + id)).trim();
    // 숨은 칸(접은 묶음)에도 값을 넣고 여러 칸을 한 번에 읽는다
    const put = (o, ids) => page.evaluate(([o, ids]) => { for (const k in o) { const e = document.getElementById(k); if (e.type === 'checkbox') e.checked = o[k]; else e.value = o[k] === '' ? '' : e.hasAttribute('data-money') ? Number(o[k]).toLocaleString('ko-KR') : String(o[k]); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } return ids.map(i => document.getElementById(i).textContent.trim()); }, [o, ids]);

    await go('my-home.html'); expect('내 집 마련: 처음에는 0이고 거래 칸은 비어 있음', [await txt('out-total'), await page.isVisible('#hd-box'), await page.isVisible('#hd-go')].join(' '), '0 false false');
    expect('내 집 마련: 하나만 넣으면 0원이 아니라 「—」', (await put({ have: 2e8 }, ['out-total', 'out-loan', 'out-note'])).join(' '), '— — 1년 소득, 희망 지역을 넣으면 계산됩니다.');
    expect('규제지역 수 = 서울 25곳 + 경기 15곳', await page.evaluate(() => fetch('my-home.html').then(r => r.text()).then(h => { const o = [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('#sgg option[data-z=reg]')]; return [o.length, o.filter(x => x.dataset.s === '서울').length, o.filter(x => x.dataset.s === '경기').map(x => x.textContent).filter(x => /과천|동탄|기흥|구리/.test(x)).join('·')].join(' '); })), '40 25 과천시·구리시·용인시 기흥구·화성시 동탄구');
    expect('시·도를 고르면 그 시·도만', (await put({ sido: '인천' }, [])).length + ' ' + await page.$$eval('#sgg option', o => o.length > 5 && o.slice(1).every(x => /[구군]$/.test(x.textContent))), '0 true');
    await put({ sido: '세종' }, []); expect('한 곳뿐인 시·도는 바로 고름', await page.inputValue('#sgg'), '36110');

    // 여러 조건에서: 찾은 값의 대출은 대출 한도 계산기와 같고, 필요한 현금은 가진 돈 안이며, 10만원만 올려도 넘는다
    const CASES = [[2e8, 7e7, 'first', '경기', '41360'], [5e8, 1e8, 'none', '서울', '11350'], [1.5e8, 6e7, 'first', '대전', '30170'], [3e8, 2e8, 'first', '대전', '30170'], [12e8, 3e8, 'one', '서울', '11680'], [9e8, 4e8, 'first', '경기', '41135'], [4e8, 0, 'none', '인천', '28185'], [2e8, 1e8, 'one', '경기', '41570'], [16e8, 5e8, 'none', '인천', '28185']], got = [];
    for (const [have, income, buyer, sido, sgg] of CASES) { await put({ have, income, buyer }, []); await put({ sido }, []); const r = await put({ sgg }, ['out-total', 'out-loan', 'out-monthly', 'out-cost', 'bd-ltv-k', 'bd-dsr-k', 'bd-cap', 'bd-zone']); got.push([N(r[0]), N(r[1]), r[2], N(r[3]), N(r[4]), Number(/\+ ([\d.]+)%p/.exec(r[5])[1]), N(r[6]), r[7]]); }
    const LTV = { '규제지역': { first: 70, none: 40, one: 40 }, '규제지역 밖 수도권': { first: 70, none: 70, one: 70 }, '수도권 밖': { first: 80, none: 70, one: 70 } };
    const want = (k, p) => { const [, , buyer] = CASES[k], z = got[k][7].split(' · ')[1]; let ltv = LTV[z][buyer], cap = z === '수도권 밖' ? 0 : p <= 15e8 ? 6e8 : p <= 25e8 ? 4e8 : 2e8; if (ltv === 80) { if (p * 0.7 < 6e8) cap = 6e8; else ltv = 70; } return { ltv, cap, stress: z === '수도권 밖' ? 0.75 : 3 }; };
    expect('지역별 비율 표: 수도권 밖 생애최초의 6억원 상한도 적음', await page.$$eval('.prose .tbl:not(#reach-table) tbody tr', t => t.map(r => [...r.children].map(c => c.textContent.trim()).join('/')).join(' ')), '규제지역/70%/40%/6억원 규제지역 밖 수도권/70%/70%/6억원 수도권 밖/80%/70%/생애최초만 6억원');
    expect('지역·사는 사람별 비율과 금액 상한', got.every((g, k) => { const w = want(k, g[0]); return g[4] === w.ltv && g[5] === w.stress && g[6] === w.cap; }), true);
    await go('dsr.html'); const loans = [];
    for (let k = 0; k < CASES.length; k++) { const one = []; for (const p of [got[k][0], got[k][0] + 1e5]) { const w = want(k, p), r = CASES[k][1] ? await put({ income: CASES[k][1], value: p, ltv: w.ltv, stress: w.stress, cap: w.cap || '', existing: 0, rate: 4.5, years: 30 }, ['out-limit', 'out-monthly']) : ['0', '0']; one.push(N(r[0]), r[1]); } loans.push(one); }
    expect('대출과 매달 갚는 돈 = 대출 한도 계산기', got.every((g, k) => Math.abs(g[1] - loans[k][0]) <= 1 && g[2] === loans[k][1]), true);
    await go('home-buying-cash.html'); const own = [];
    for (let k = 0; k < CASES.length; k++) { const [, , buyer, sido] = CASES[k], one = []; for (const j of [0, 1]) one.push((await put({ price: got[k][0] + j * 1e5, loan: j ? loans[k][2] : got[k][1], firstHome: buyer === 'first', region: ['서울', '인천', '대전'].includes(sido) ? 'metro' : 'other' }, ['out-total', 'out-cost'])).map(N)); own.push(one); }
    expect('필요한 현금 계산기에 넣으면 가진 돈 안이고, 10만원 오르면 넘음', own.map((o, k) => o[0][0] <= CASES[k][0] && o[1][0] > CASES[k][0] && o[0][1] === got[k][3]).join(' '), CASES.map(() => 'true').join(' '));

    // 생애최초 한도 300만원: 생애최초일 때만 칸이 보이고, 찾은 값과 비용이 필요한 현금 계산기와 같다. 예시 버튼과 다른 사람으로 바꾸면 쓰지 않는다
    { const seen = () => page.isVisible('#first300-field'), IDS = ['out-total', 'out-loan', 'out-cost']; await go('my-home.html'); expect('내 집 마련: 처음(생애최초)에는 300만원 칸이 보이고 꺼져 있음', [await seen(), await page.isChecked('#first300')].join(' '), 'true false');
      await page.click('.chip[data-preset="a"]'); const lo = (await put({}, IDS)).map(N), hi = (await put({ first300: true }, IDS)).map(N); expect('내 집 마련: 300만원이면 살 수 있는 값이 오르고 비용이 줆', [hi[0] > lo[0], hi[2] < lo[2]].join(' '), 'true true');
      await put({ buyer: 'none' }, []); expect('내 집 마련: 생애최초가 아니면 칸이 숨음', await seen(), false); const no = (await put({}, IDS)).join(' '); await put({ first300: false }, []); expect('내 집 마련: 생애최초가 아니면 300만원 칸은 쓰지 않음', (await put({}, IDS)).join(' '), no);
      await put({ first300: true, buyer: 'first' }, []); await page.click('.chip[data-preset="a"]'); expect('내 집 마련: 예시 버튼은 300만원 칸을 끔', [await page.isChecked('#first300'), (await put({}, IDS)).map(N).join()].join(' '), 'false ' + lo.join());
      await put({ first300: true }, []); await page.click('.chip[data-preset="clear"]'); expect('내 집 마련: 지우기는 300만원 칸을 끔', await page.isChecked('#first300'), false);
      await go('home-buying-cash.html'); const c = (await put({ price: hi[0], loan: hi[1], firstHome: true, first300: true, region: 'other' }, ['out-total', 'out-cost'])).map(N), c2 = (await put({ price: hi[0] + 1e5, loan: hi[1] }, ['out-total'])).map(N); expect('내 집 마련: 300만원일 때 비용 = 필요한 현금 계산기', [c[1] === hi[2], c[0] <= 2e8, c2[0] > 2e8].join(' '), 'true true true'); }
    // 화면 글의 예시와 표
    await go('my-home.html'); const say = (await page.textContent('.prose')).replace(/\s+/g, ' '), krw = n => { const e = Math.floor(n / 1e8), m = Math.floor(n % 1e8 / 1e4); return [e ? e + '억' : '', m ? m.toLocaleString('ko-KR') + '만' : ''].filter(Boolean).join(' ') + '원'; };
    await page.click('.chip[data-preset="a"]'); const ex = ['out-total', 'out-loan', 'out-monthly', 'out-cost', 'bd-ltv']; for (const id of ex) expect(`내 집 마련 예시 문장 ${id}`, say.includes(krw(N(await txt(id)))), true);
    { const rows = await page.$$eval('#reach-table tbody tr', t => t.map(r => [...r.children].map(c => c.textContent.trim()))), won = s => { const m = /(?:(\d+)억)? ?(?:([\d,]+)만)?/.exec(s); return (m[1] || 0) * 1e8 + N(m[2] || 0) * 1e4; }, out = [];
      for (const r of rows) { const line = [r[0]]; for (const [sido, sgg] of [['서울', '11350'], ['경기', '41360'], ['대전', '30170']]) { await put({ have: 2e8, income: won(r[0]), buyer: 'none', sido }, []); line.push(krw(N((await put({ sgg }, ['out-total']))[0]))); } out.push(line); }
      expect('소득별 집값 표', JSON.stringify(rows), JSON.stringify(out)); expect('소득별 집값 표 줄 수', rows.length, 4); }

    // 거래: 살 수 있는 값 이하만, 값이 높은 순서, 줄에서 넘어간 계산기의 값
    await go('my-home.html'); asked.length = 0; await put({ have: 7e8, income: 2e8, buyer: 'first', sido: '서울' }, []); await put({ sgg: '11110' }, []); await page.waitForSelector('#hd-list li'); const top = N(await txt('out-total'));
    const src = JSON.parse(files['11110.json']).h, vals = () => page.$$eval('#hd-list li .v', v => v.map(x => x.textContent)), man = s => { const m = /(?:([\d,]+)억)? ?(?:([\d,]+)만)?/.exec(s); return N(m[1] || 0) * 10000 + N(m[2] || 0); };
    const under = src.filter(h => h[5] && h[5] * 1e4 <= top && !(h[3] >= 85 && h[4] === 'l')).map(h => h[5]).sort((a, b) => b - a), shown = (await vals()).map(man);
    expect('살 수 있는 값 안의 거래만, 높은 순서로', [shown.length > 0, shown.every(v => v * 1e4 <= top), String(shown) === String([...shown].sort((a, b) => b - a)), under.every(v => shown.includes(v)), src.some(h => h[5] * 1e4 > top)].join(' '), 'true true true true true');
    expect('받은 것은 고른 지역의 파일뿐이고 금액은 싣지 않음', asked.join(' '), 'apt/11110.json'); expect('거래 안내: 매물이 아니라고 적음', (await page.textContent('#hd-box .result-note')).startsWith('지금 팔려고 내놓은 집이 아니라 이미 계약하고 신고한 거래입니다.'), true);
    const hrefs = await page.$$eval('#hd-list li:first-child .go a', a => a.map(x => x.getAttribute('href'))), firstV = shown[0] * 1e4, lim = await txt('bd-loan');
    expect('내 집 마련: 카드 아래 링크는 상자 없는 글자(홈 바로가기 모양이 섞이지 않음)', await page.$$eval('#hd-list li .go a', e => [e.length > 0, e.every(a => getComputedStyle(a).borderTopWidth === '0px' && a.getBoundingClientRect().height <= 50)].join()), 'true,true');
    await go(hrefs[0]); expect('단지에서 필요한 현금으로', [N(await page.inputValue('#price')), N(await page.inputValue('#have')), await page.isChecked('#firstHome'), await page.inputValue('#region'), N(await txt('out-total')) <= 7e8].join(' '), `${firstV} 700000000 true metro true`); const passed = N(await page.inputValue('#loan'));
    expect('단지에서 필요한 현금으로: 300만원을 켜지 않았으면 0', [/first300=0/.test(hrefs[0]), await page.isChecked('#first300')].join(' '), 'true false');
    await go(hrefs[1]); expect('단지에서 대출 한도로', [N(await page.inputValue('#value')), await page.inputValue('#ltv'), await page.inputValue('#cap'), Math.abs(N(await txt('out-limit')) - passed) <= 1].join(' '), `${firstV} 70 600,000,000 true`); expect('단지의 대출은 그 집값으로 셈함', passed <= N(lim), true);
    await go('my-home.html#v=have=700000000&income=200000000&buyer=first&sido=%EC%84%9C%EC%9A%B8&sgg=11110'); expect('공유 링크로 지역까지 채움', [await page.inputValue('#sgg'), N(await txt('out-total')) === top, new URL(page.url()).hash === ''].join(' '), '11110 true true'); await go('my-home.html#v=sgg=41135'); expect('시·군·구만 담긴 링크', [await page.inputValue('#sido'), await page.inputValue('#sgg'), (await txt('bd-zone'))].join(' '), '경기 41135 경기 성남시 분당구 · 규제지역'); expect('규제지역이면 토지거래허가 안내', await page.isVisible('#zone-note'), true);
    await go('my-home.html'); await put({ have: 7e8, income: 2e8, buyer: 'first', sido: '서울' }, []); await put({ sgg: '11110' }, []); await page.waitForSelector('#hd-list li');
    { const link = () => page.$$eval('#hd-list li:first-child .go a', a => a[0].getAttribute('href')); await put({ first300: true }, []); const h = await link(); await put({ buyer: 'one' }, []); const h1 = await link(); await put({ first300: false, buyer: 'first' }, []);
      expect('단지의 필요한 현금 링크에 300만원을 실음', [/firstHome=1&first300=1/.test(h), /firstHome=0&first300=0/.test(h1)].join(' '), 'true true'); }
    await page.click('#hd-kind .chip[data-v="v-"]'); await page.waitForFunction(() => /건물/.test(document.getElementById('hd-note').textContent)); expect('빌라로 바꾸면 빌라 거래와 구간', [(await vals()).length > 0, await page.textContent('#hd-band .chip:nth-child(2)'), await page.getAttribute('#hd-all', 'href')].join(' '), 'true 40㎡ 이하 villa-price.html#11110');
    await page.click('#hd-band .chip[data-v="s"]'); expect('면적으로 거르기', (await page.$$eval('#hd-list li small:not(.r)', s => s.every(x => Number(/전용 (\d+)/.exec(x.textContent)[1]) <= 40))), true); await page.fill('#hd-q', '없는이름'); expect('맞는 거래가 없을 때', [(await vals()).length, /조건에 맞는 것이 없습니다/.test(await txt('hd-note'))].join(' '), '0 true');
    await put({ have: 1e7 }, []); expect('가진 돈이 적으면 거래 없음', (await vals()).length, 0); gone = true; await go('my-home.html'); await put({ have: 7e8, income: 2e8, sido: '서울' }, []); await put({ sgg: '11110' }, []); await page.waitForFunction(() => /아직 받지 못했습니다/.test(document.getElementById('hd-note').textContent)); expect('자료가 없어도 집값은 나옴', N(await txt('out-total')) > 0, true); gone = false;
    for (const w of [320, 360, 390, 800, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await go('my-home.html#v=have=1900000000&income=900000000&buyer=first&sido=%EC%84%9C%EC%9A%B8&sgg=11110'); await page.waitForSelector('#hd-list li'); expect(`내 집 마련 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.hm-l li, .hm-t a, .hm-s h3')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); }
    await page.setViewportSize({ width: 390, height: 844 });

    // 넓은 화면에서 따라오는 결과 칸이 아래 거래·도구의 링크를 덮어 13개가 눌리지 않았다(2027-01-02)
    for (const w of [900, 1280, 1440]) { await page.setViewportSize({ width: w, height: 800 }); await go('my-home.html'); await page.click('.chip[data-preset="a"]'); await page.waitForTimeout(120);
      expect(`내 집 마련: 따라오는 결과 칸이 아래 링크를 덮지 않음(${w}px)`, await page.evaluate(async () => { const bad = []; for (const a of document.querySelectorAll('.layout-wide a')) { if (!a.offsetParent) continue; a.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(r)); const c = a.getBoundingClientRect(); if (!a.contains(document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2))) bad.push(a.textContent.trim()); } return bad.join(' / '); }), ''); }
    await page.setViewportSize({ width: 390, height: 844 });
    // 도구 모음은 한 번 더 보여 주는 것이다. 모든 도구가 홈의 원래 묶음과 전체 메뉴, 돋보기 검색에 그대로 있어야 한다(운영자 요청)
    const steps = await page.$$eval('.hm-t a', a => a.map(x => x.getAttribute('href'))); expect('단계별 도구 수와 겹침', [steps.length, new Set(steps).size, await page.$$eval('.hm-s', s => s.length)].join(' '), '25 25 6');
    await fresh('index.html'); const where = await page.evaluate(() => ({ tiles: [...document.querySelectorAll('.sec[data-sec] .tiles.mini .tile')].map(t => t.getAttribute('href')), menu: [...document.querySelectorAll('#menu-panel .menu-groups a')].map(t => t.getAttribute('href')) })), find = fs.readFileSync(path.join(ROOT, 'js/find-data.js'), 'utf8');
    for (const [n, has] of [['홈의 원래 묶음', f => where.tiles.includes(f)], ['전체 메뉴', f => where.menu.includes(f)], ['돋보기 검색', f => find.includes(`["${f}",`)]]) expect(`내 집 마련 도구가 ${n}에도 그대로`, steps.concat('my-home.html').filter(f => !has(f)).join(' '), '');
    expect('홈의 내 집 마련 묶음', await page.$$eval('#my-home-sec a', a => a.map(x => x.getAttribute('href')).join(' ')), 'my-home.html ' + [1, 2, 3, 4, 5, 6].map(i => 'my-home.html#step-' + i).join(' ')); await page.fill('#q', '내집마련'); expect('홈 검색: 묶음은 숨고 타일이 나옴', [await page.isVisible('#my-home-sec'), await page.$$eval('.tile:not([hidden])[href="my-home.html"]', t => t.some(x => x.offsetParent))].join(' '), 'false true');
    await page.goto('about:blank'); await page.goto(BASE + 'my-home.html#step-3'); await page.waitForTimeout(150); expect('단계로 바로 들어오면 제목이 머리 밑에 숨지 않음', await page.evaluate(() => document.getElementById('step-3-t').getBoundingClientRect().top >= Math.min(...[...document.querySelectorAll('.site-header')].map(h => h.getBoundingClientRect().bottom)) - 1), true);
    await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true }); }

  // ------------------------------------------------------------ 부동산 통계 (2026-12-31)
  // 앞은 받는 스크립트(가짜 서버로 새 달·지난 달·기준 시점·시간 제한), 뒤는 지어낸 통계(sample/rstats_sample.json)로 그린 화면
  { const { execFileSync } = require('child_process'), T = 'http://stats.test/', SP = path.join(__dirname, 'data/sample/rstats_sample.json'), raw = fs.readFileSync(SP, 'utf8'), RAW = JSON.parse(raw).s;
    const code = `import sys, json, datetime; sys.path.insert(0, sys.argv[1])
import fetch_stats as f
r = f.region(); print(json.dumps([r(x) for x in ("전국", "지방", "서울", "서울>종로구", "경기>수원시>장안구", "경기>수원시", "전남광주", "전남광주>(구)전남", "전남광주>(구)전남>목포시", "전남광주>목포시", "인천>(구)중구", "세종")], ensure_ascii=False))
print(f.ended(datetime.datetime(2027, 1, 1), "MM"), f.ended(datetime.datetime(2026, 12, 31), "QY"), f.move("202601", -1, "QY"), f.move("202612", 2, "MM"))
now = datetime.datetime(2026, 9, 21, tzinfo=f.KST)
class C:
    def __init__(self, scale=1, last="202608", first="202401", stop=999): self.scale, self.last, self.first, self.stop, self.log, self.n = scale, last, first, stop, [], 0
    def rows(self, t, c, a, b, **q):
        self.log.append((t, a, b)); out = []
        if len(self.log) > self.stop: raise f.Out
        for i in range(f.span(a, b, c) + 1):
            p = f.move(a, i, c)
            if self.first <= p <= self.last: out += [{"WRTTIME_IDTFR_ID": p, "ITM_ID": 1, "CLS_FULLNM": n, "GRP_FULLNM": None, "DTA_VAL": (100 + f.span(self.first, p, c)) * self.scale} for n in ("전국", "서울", "서울>종로구")]
        return out
d = {"s": {}}; c = C(); f.step(c, "sale", d, now, False); s = d["s"]["sale"]; print(json.dumps([c.log, s["p"][0], s["p"][-1], s["d"]["11110"][-1]]))
c = C(); print(f.step(c, "sale", d, now, False), len(c.log)); n = 0
while f.step(c, "sale", d, now, True): n += 1
print(json.dumps([n, s["p"][0], len(s["p"]), c.log[0][1:], c.log[-1][1:]]))
later = datetime.datetime(2026, 10, 20, tzinfo=f.KST); c = C(last="202609"); f.step(c, "sale", d, later, False); print(json.dumps([c.log[0][1:], s["p"][-1], len(s["p"])]))
c = C(2, "202610"); f.step(c, "sale", d, datetime.datetime(2026, 11, 20, tzinfo=f.KST), False); print(json.dumps([s["p"], s["d"]["서울"]]))
v = {"s": {}}; c = C(last="202603", first="202403"); f.step(c, "vac", v, datetime.datetime(2026, 12, 1, tzinfo=f.KST), False); f.step(c, "vac", v, datetime.datetime(2026, 12, 1, tzinfo=f.KST), True); print(json.dumps([[x[0][:5], *x[1:]] for x in c.log]))
try: f.ok("sale", {"202608": {"부산": 100}}); print("통과")
except f.Failed as e: print(e)
c = C(stop=3); d = {"s": {}}; f.run(c, d, now); print(sorted(k for k, x in d["s"].items() if x["p"]))
class E(C):
    def rows(self, t, c, a, b, **q):
        self.log.append(q["CLS_ID"])
        if len(self.log) == self.stop: raise f.Failed("끊김")
        return [{"WRTTIME_IDTFR_ID": "202608", "ITM_ID": 100001 + i, "CLS_FULLNM": q["CLS_ID"], "GRP_FULLNM": None, "DTA_VAL": .1 + 2 * i} for i in range(2) if a <= "202608"]
d = {"s": {"land": {"p": [], "d": {}, "ids": {x: x for x in ("전국", "서울", "부산")}}}}
try: f.step(E(stop=3), "land", d, now, False)
except f.Failed: print(sorted(d["s"]["land"]["part"]["d"]), d["s"]["land"]["p"])
c = E(); f.step(c, "land", json.loads(json.dumps(d)), now, False); print(c.log)
f.step(E(), "land", d, now, False); print(d["s"]["land"]["p"], d["s"]["land"]["d"], "part" in d["s"]["land"])
c = E(); f.step(c, "land", d, later, False); print(c.log, d["s"]["land"]["p"])
class G(C):
    def rows(self, t, c, a, b, **q):
        if t == "A_2024_00045" and not self.n: self.n = 1; raise f.Failed("끊김")
        return C.rows(self, t, c, a, b, **q)
c = G(stop=25); d = {"s": {}}; f.STATS = {k: f.STATS[k] for k in ("sale", "real")}; print(f.run(c, d, now), sorted(k for k, x in d["s"].items() if x["p"]))`;
    const o = execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim().split('\n');
    expect('통계 지역 이름', o[0], '["전국", "그 외 지역", "서울", "11110", "41111", null, "광주·전남", null, "12110", "12110", null, "36110"]'); expect('끝난 달·분기', o[1], '202612 202603 202504 202702');
    expect('처음에는 최근 달부터', o[2], '[[["A_2024_00045", "202604", "202608"]], "202604", "202608", 131.0]'); expect('이미 받은 달은 묻지 않음', o[3], 'False 0'); expect('지난 달을 거꾸로 채우다 자료가 없으면 멈춤', o[4], '[7, "202401", 32, ["202511", "202603"], ["202308", "202312"]]');
    expect('새 달은 앞 두 달과 같이 받음', o[5], '[["202607", "202609"], "202609", 33]'); expect('기준 시점이 바뀌면 지난 값을 버림', o[6], '[["202608", "202609", "202610"], [262.0, 264.0, 266.0]]'); expect('공실률: 표본이 바뀐 때에 맞춰 두 표를 나눠 물음', o[7], '[["T2496", "202601", "202602"], ["T2676", "202603", "202603"], ["T2496", "202502", "202504"]]');
    expect('전국·서울이 없으면 쓰지 않음', o[8], '202608의 전국 값이 없음'); expect('시간이 다 되면 받은 데까지', [/^시간이 다 되어/.test(o[9]), o[10]].join(' '), "true ['jeonse', 'sale', 'wolse']"); expect('지역마다 묻는 통계는 끊겨도 받은 지역까지 둠', o[11], "['서울', '전국'] []"); expect('다음에는 남은 지역만 물음', o[12], "['부산']"); expect('다 모이면 한 번에 넣고, 땅값은 누계가 아니라 변동률', o[13], "['202608'] {'부산': [0.1], '서울': [0.1], '전국': [0.1]} False"); expect('새 달이 안 나왔으면 전국만 물음', o[14], "['전국'] ['202608']"); expect('끊긴 통계는 끝에 한 번 더 물음', [/^::warning::통계 sale/.test(o[15]), o[16]].join(' '), "true set() ['real', 'sale']");

    const py = (a, i = raw) => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_stats.py'), ...a], { input: i, encoding: 'utf8', maxBuffer: 3e7 }), none = py([], '{"fetched":"2026-09-18","s":{"sale":{"p":[],"d":{}},"land":{"p":[],"d":{},"ids":{"전국":1}}}}'), html = py([]), files = JSON.parse(py(['files'])), D = Object.fromEntries(Object.entries(files).map(([k, v]) => [k.slice(2, -5), JSON.parse(v)])); let cut = '';
    const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' };
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html'; if (cut && p === cut) return r.abort(); const b = p === 'housing-stats.html' ? html : p.startsWith('apt/') ? files[p.slice(4)] : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null; return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + 'housing-stats.html' + u); await page.waitForTimeout(100); }, sg = (v, n = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(n) + '%', end = (k, c, i = 1) => { const v = D[k].d[c]; return v[v.length - i]; }, rate = (k, c, i = 1) => { const v = RAW[k].d[c], n = v.length - i; return sg(Math.round((v[n] / v[n - 1] - 1) * 1e4) / 100); }, seen = async () => [await page.isVisible('#st-now'), await page.isVisible('#st-view'), await page.textContent('h1')].join(' '), rows = n => page.$$eval('#sv-rows li', (e, n) => e.slice(0, n).map(x => ['.n', '.t', '.v'].map(s => x.querySelector(s).textContent.trim()).join('/')).join(' '), n);
    expect('받기에 모두 실패한 자료면 안내만 있고 검색 제외', [/id="st-empty"/.test(none), /content="noindex, follow"/.test(none)].join(' '), 'true true'); await page.setViewportSize({ width: 390, height: 844 }); await go(''); expect('통계 제목·설명', [await page.title(), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html)].join(' '), '부동산 통계 — 2026년 8월 아파트값 변동률, 거래량, 전세가율, 땅값 true false'); expect('통계 첫 화면', await seen(), 'true false 부동산 통계');
    expect('지금 숫자: 받은 지수로 셈한 값', await page.$$eval('#st-now .st-c b', e => e.map(x => x.textContent).join(' ')), [rate('sale', '전국'), rate('jeonse', '전국'), rate('wolse', '전국'), rate('real', '전국'), rate('offi', '전국'), sg(RAW.land.d['전국'].at(-1), 3), RAW.trade.d['전국'].at(-1).toLocaleString('ko-KR') + '호', rate('shop', '전국')].join(' ')); expect('실거래가 지수는 한 달 늦음', await page.textContent('#st-now a[href="#real"] small'), '7월, 한 달 전보다'); expect('상가는 분기', await page.textContent('#st-now a[href="#shop"] small'), '2분기, 중대형 상가');
    expect('통계 목록', await page.$$eval('.st-g', e => e.map(x => x.querySelector('h2').textContent + x.querySelectorAll('li').length).join(' ')), '집값5 거래와 수급3 땅·상가·오피스텔4 금리2'); expect('목록의 링크가 모두 열 수 있는 통계', await page.$$eval('.st-hub a[href^="#"]', (e, k) => e.every(a => k.includes(a.getAttribute('href').slice(1).split('/')[0])), Object.keys(D)), true);
    await page.click('#st-now a[href="#sale"]'); await page.waitForTimeout(100); expect('통계 화면', [await seen(), await get('st-sub'), await get('sv-all'), await get('sv-when')].join(' | '), `false true 월간 아파트값 변동률 | 2026년 8월, 한 달 전보다 | 전국 ${rate('sale', '전국')} | 2026년 8월 ${rate('sale', '전국')}`);
    expect('지도: 16개 시·도', await page.$$eval('#sv-map .c', e => [e.length, e.filter(x => x.tagName === 'A').length].join(' ')), '16 16'); expect('지도 색은 부호대로', await page.$$eval('#sv-map .c', e => e.every(x => { const b = x.querySelector('b').textContent; return x.classList.contains('up') === (b[0] === '+') && x.classList.contains('dn') === (b[0] === '−'); })), true);
    { const best = Object.entries(D.sale.d).filter(([c]) => !/^\d/.test(c) && !['전국', '수도권', '그 외 지역'].includes(c)).sort((a, b) => b[1].at(-1) - a[1].at(-1)); expect('시·도 높은 순서', await rows(1), `1/${best[0][0]}/${rate('sale', best[0][0])}한 달 전 ${rate('sale', best[0][0], 2)}`); await page.click('#sv-sort'); expect('시·도 낮은 순서', [await get('sv-sort'), await rows(1)].join(' '), `낮은 순서 1/${best.at(-1)[0]}/${rate('sale', best.at(-1)[0])}한 달 전 ${rate('sale', best.at(-1)[0], 2)}`); await page.click('#sv-sort'); }
    await page.click('#sv-map .c:nth-of-type(1), #sv-map a[href*="서울"]'); await page.waitForTimeout(100); expect('시·도를 누르면 시·군·구', [await get('sv-t'), await get('sv-l'), await page.$$eval('#sv-rows li', e => e.length), await get('sv-more'), await page.getAttribute('#sv-map [aria-current]', 'href')].join(' | '), '서울 추이 | 서울 시·군·구 | 10 | 2곳 더 보기 | #sale/서울'); await page.click('#sv-more'); expect('시·군·구 모두', await page.$$eval('#sv-rows li', e => e.length), 12);
    await page.click('#sv-rows a[href="#sale/11110"]'); await page.waitForTimeout(100); expect('시·군·구 추이', [await get('sv-t'), await get('sv-when'), await page.$$eval('#sv-rows li', e => e.length)].join(' | '), `서울 종로구 추이 | 2026년 8월 ${rate('sale', '11110')} | 12`); await page.focus('#sv-plot svg'); await page.keyboard.press('ArrowLeft'); expect('추이를 자판으로 고름', [await get('sv-when'), await page.getAttribute('#sv-plot svg', 'aria-valuetext')].join(' | '), Array(2).fill(`2026년 7월 ${rate('sale', '11110', 2)}`).join(' | ')); await page.click('#sv-trend summary'); expect('추이 숫자로 보기', await page.$$eval('#sv-nums tr', t => [t.length, t[0].textContent].join(' ')), `36 2026년 8월${rate('sale', '11110')}`);
    await page.click('#sv-tabs a[href^="#jeonse"]'); await page.waitForTimeout(100); expect('전세로 바꾸면 시·도는 그대로', [new URL(page.url()).hash, await get('sv-t'), await get('sv-all')].join(' | '), `#jeonse/${encodeURIComponent('서울')} | 서울 추이 | 전국 ${rate('jeonse', '전국')}`); await page.click('#st-view .ap-back a'); await page.waitForTimeout(80); expect('목록으로', [await seen(), await page.title()].join(' '), 'true false 부동산 통계 부동산 통계 — 2026년 8월 아파트값 변동률, 거래량, 전세가율, 땅값');
    const w = v => { const m = Math.round(v / 10); return m >= 10000 ? Math.floor(m / 10000) + '억' + (m % 10000 ? ' ' + (m % 10000).toLocaleString('ko-KR') + '만원' : '원') : m.toLocaleString('ko-KR') + '만원'; }; await go('#price/11110'); expect('평균 가격: 천원을 원으로', [await get('sv-when'), await page.textContent('#sv-map a[href*="서울"] b, #sv-map [aria-current] b')].join(' | '), `2026년 8월 ${w(RAW.price.d['11110'].at(-1))} | ${(RAW.price.d['서울'].at(-1) / 1e5).toFixed(1)}억`);
    { const a = RAW.age.d, i = a['서울|합계'].length - 1; await go('#a60/' + encodeURIComponent('서울')); expect('나이대별: 60대와 70대를 더한 비중', [await get('sv-when'), await page.$$eval('#sv-tabs .chip', e => e.length), await get('sv-l')].join(' | '), `2026년 8월 ${((a['서울|60대'][i] + a['서울|70대이상'][i]) / a['서울|합계'][i] * 100).toFixed(1)}% | 5 | 시·도`); }
    await go('#trade/' + encodeURIComponent('광주·전남')); expect('값이 없는 달이 있는 지역은 그래프 대신 숫자', [await get('sv-t'), await page.$$eval('#sv-nums tr', t => t[t.length - 1].textContent), await page.isVisible('#sv-plot'), await page.isVisible('#sv-few'), await page.isVisible('#sv-nums')].join(' | '), '광주·전남 추이 | 2023년 8월— | false | true | true'); await page.click('#sv-map a[href*="서울"], #sv-map a[href*="%EC%84%9C%EC%9A%B8"]'); await page.waitForTimeout(80); expect('값이 많은 지역으로 바꾸면 다시 그래프', [await page.isVisible('#sv-plot svg'), await page.isVisible('#sv-few')].join(' '), 'true false'); await go('#vac'); expect('분기 통계', [await get('st-sub'), await get('sv-span'), await page.isVisible('#sv-key.se')].join(' | '), '2026년 2분기 | 최근 9분기 | true'); await go('#land/11110'); expect('시·도까지인 통계는 그 시·도로', [await get('sv-t'), await get('sv-l')].join(' | '), '서울 추이 | 시·도');
    await go('#main'); expect('모르는 주소는 첫 화면', await seen(), 'true false 부동산 통계'); await go('#%'); expect('깨진 주소도 첫 화면', await seen(), 'true false 부동산 통계'); cut = 'apt/s-land.json'; await go('#land'); expect('통계를 못 받으면 알림', [await page.isVisible('#st-note'), await seen()].join(' '), 'true true false 부동산 통계'); cut = '';
    for (const x of [320, 360, 390, 800, 1280]) { await page.setViewportSize({ width: x, height: 844 }); for (const u of ['', '#sale', '#price/11110', '#land', '#landtrade', '#a30', '#vac']) { await go(u); expect(`통계 넘침 없음(${u || '첫 화면'}, ${x}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .wk-row, .wk-row .v, .st-map .c, .st-c, #sv-plot')].every(e => !e.offsetParent || e.scrollWidth <= e.clientWidth + 1)), true); } }
    await page.setViewportSize({ width: 390, height: 844 }); await page.unroute(T + '**'); await fresh('housing-stats.html'); expect('부동산 통계: 저장소에서는 빈 자료이고 검색 제외', [await page.$$eval('#st-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow'); }

  // ------------------------------------------------------------ 우리 동네 한눈에 (2026-12-30)
  // 실거래가·월세는 앞의 지어낸 계약을 다시 셈하고, 공고와 공매는 sample/town_sample.json으로 한 동네에 모이는지 본다
  { const { execFileSync } = require('child_process'), T = 'http://town.test/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-')), P = f => path.join(dir, f), smp = f => path.join(__dirname, 'data/sample', f);
    const price = (k, f) => { execFileSync('python3', ['-B', path.join(__dirname, 'data/fetch_aptprice.py'), '--kind', k, '--raw', smp(f), '--out', P('x.json')], { stdio: 'pipe' }); return JSON.parse(fs.readFileSync(P('x.json'), 'utf8')); }, t = JSON.parse(fs.readFileSync(smp('town_sample.json'), 'utf8')), env = { ...process.env };
    for (const [k, f, e] of [['apt', 'aptprice_raw_sample.json', 'APTPRICE_FILE'], ['villa', 'homeprice_raw_sample.json', 'VILLAPRICE_FILE'], ['offi', 'homeprice_raw_sample.json', 'OFFIPRICE_FILE']]) { const a = price(k, f), w = price(k, 'rent_raw_sample.json'); for (const c of Object.keys(w.regions)) if (a.regions[c]) a.regions[c].w = w.regions[c].w; if (k === 'apt') { const wk = JSON.parse(fs.readFileSync(smp('weekly_sample.json'), 'utf8')).regions; for (const c of Object.keys(a.regions)) { const x = wk[c] || wk['11350']; a.regions[c].c = x.c; a.regions[c].q = x.q; } } fs.writeFileSync(env[e] = P(k + '.json'), JSON.stringify(a)); }
    env.RONE_FILE = smp('rone_sample.json'); env.RSTATS_FILE = smp('rstats_sample.json'); for (const [k, e] of [['applyhome', 'APPLYHOME_FILE'], ['myhome', 'MYHOME_FILE'], ['onbid', 'ONBID_FILE']]) fs.writeFileSync(env[e] = P(k + '.json'), JSON.stringify(t[k]));
    const py = (a, input) => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_town.py'), ...a], { env, input: input || '', maxBuffer: 3e7 }).toString(), html = py([]), files = JSON.parse(py(['files'])), TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', svg: 'image/svg+xml' }; let cut = '';
    const names = [['at', '경기', '경기도 남양주시 다산동', '남양주시'], ['at', '경기', '경기도 양주시 옥정동', '양주시'], ['at', '서울', '서울특별시 강서구 화곡동', '강서구'], ['at', '대구', '대구광역시 달서구 1', '달서구'], ['at', '경기', '경기도 화성시 동탄구 1', '화성시 동탄구'], ['at', '세종', '세종특별자치시 산울동', '세종시'], ['at', '전남', '전라남도 목포시', '목포시'], ['at', '인천', '인천광역시 서구 청라동', '서해구 검단구'], ['at', '인천', '인천광역시 강화군', '강화군'], ['at', '서울', '서울특별시 없는구', ''], ['in', '경기', '남양주다산 행복주택', '남양주시'], ['in', '경기', '공공분양주택 입주자 모집', ''], ['in', '충남', '통합공공주택 모집', ''], ['in', '강원', '고령자 지원주택', ''], ['in', '충남', '아산 · 천안지역 국민임대', '아산시 천안시 동남구 천안시 서북구']];
    expect('동네 이름 찾기(남양주·양주, 「공공주택」의 공주 등)', JSON.parse(py(['codes'], JSON.stringify(names.map(n => n.slice(0, 3))))).map((r, i) => r.join(' ') === names[i][3] ? '' : names[i][2] + '→' + r.join(' ')).filter(Boolean).join(', ') || '모두 맞음', '모두 맞음');
    await page.route(T + '**', r => { const p = new URL(r.request().url()).pathname.slice(1) || 'index.html'; if (cut && p === cut) return r.abort(); const b = p === 'my-town.html' ? html : p.startsWith('apt/') ? files[p.slice(4)] : fs.existsSync(path.join(ROOT, p)) ? fs.readFileSync(path.join(ROOT, p)) : null; return b == null ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: TYPES[p.split('.').pop()] || 'application/octet-stream', body: b }); });
    const go = async u => { await page.goto('about:blank'); await page.goto(T + u); await page.waitForTimeout(100); }, txt = s => page.$$eval(s, e => e.filter(x => x.offsetParent).map(x => x.textContent.replace(/\s+/g, ' ').trim()).join(' | ')), rows = s => page.$$eval(s + ' tbody tr', t => t.map(r => [...r.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('/')).join(' ')), seen = async () => [await page.isVisible('#mt-out'), await page.isVisible('#mt-sum'), await page.textContent('h1')].join(' ');
    await go('my-town.html'); expect('동네 첫 화면: 고르기와 시·도별 건수', await seen(), 'false true 우리 동네 한눈에'); expect('시·도별 공고 수(끝난 것은 뺌)', (await rows('#mt-sum')).split(' ').slice(0, 2).join(' '), '서울/6건/2건/3건 경기/2건/2건/0건'); expect('동네 제목·설명', [(await page.title()).startsWith('우리 동네 한눈에'), (await page.getAttribute('meta[name=description]', 'content')).length <= 160, /noindex/.test(html)].join(' '), 'true true false');
    await page.selectOption('#mt-sido', '서울'); await page.selectOption('#mt-sgg', '11110'); await page.waitForSelector('#mt-out:not([hidden])'); expect('동네를 고르면 주소와 제목이 바뀜', [new URL(page.url()).hash, await seen(), (await page.title()).slice(0, 12)].join(' '), '#11110 true false 서울 종로구 한눈에 서울 종로구 시세·청약');
    const d = JSON.parse(files['t-11110.json']); expect('동네 시세 표: 받은 값 그대로, 이름은 그 지역으로 이음', [(await rows('#mt-p')).split(' ').length > 2, d.p.length, await page.$$eval('#mt-p a', e => e.map(a => a.getAttribute('href')).join(','))].join(' '), 'true 3 apt-price.html#11110,villa-price.html#11110,officetel-price.html#11110');
    const ap = JSON.parse(fs.readFileSync(env.APTPRICE_FILE, 'utf8')).regions['11110'].g.m; expect('동네 시세는 실거래가 쪽과 같은 값', JSON.stringify(d.p[0].slice(3, 7)), JSON.stringify([ap.sm, ap.s, ap.jm, ap.j]));
    expect('동네 월세: 월세 시세 쪽과 같은 값', await rows('#mt-r'), '아파트60~85㎡/160만원5건/1억원맞춘 보증금 빌라40㎡ 이하/47만원6건/1,000만원맞춘 보증금 오피스텔40㎡ 이하/74만원7건/1,000만원맞춘 보증금'); expect('동네 월세 링크', await page.$$eval('#mt-r a', e => e.map(a => a.getAttribute('href')).join(',')), 'rent-price.html#a-11110,rent-price.html#v-11110,rent-price.html#o-11110');
    expect('동네 청약: 마감 순서, 끝난 것과 다른 구·겹치는 공고는 뺌', await txt('#mt-a li h3'), '동네시험 하나 | 동네시험 <i>둘</i> | 동네시험 공공분양 | 시험지구 잔여세대 추가모집'); expect('동네 청약 상태', await txt('#mt-a .sch-state'), '접수 중 · 마감 D-1 | 7일 뒤 시작 | 내일 시작 | 접수 중 · 마감 12. 20.'); expect('동네 청약 날짜', await txt('#mt-a li:first-child .m'), '신청 9. 18. ~ 9. 22. · 발표 10. 1.'); expect('시·군·구를 모르는 공고는 건수만', [await txt('#mt-a > .hint'), await txt('#mt-l > .hint')].join(' '), '어느 시·군·구인지 적혀 있지 않은 서울 청약 공고가 1건 더 있습니다. 어느 시·군·구인지 적혀 있지 않은 서울 공공임대 공고가 1건 더 있습니다.');
    expect('동네 공공임대', [await get('mt-l-n'), await txt('#mt-l li h3'), await txt('#mt-l li .m')].join(' '), '1건 동네시험 매입임대 신청 9. 21. ~ 2027. 6. 30. · 발표 12. 15.'); expect('동네 공매: 끝난 입찰은 빼고 마감 순서', [await get('mt-o-n'), await txt('#mt-o li h3'), await txt('#mt-o .mt-won'), await txt('#mt-o .sch-tags')].join(' / '), '2건 / 시험동 시험아파트 101동 1203호 | 시험동 시험빌라 2층 / 최저 6억 5,501만원 | 최저 1억 8,000만원 / 입찰 중 · 오늘 마감아파트 | 오늘 10시부터빌라지분만');
    await page.goBack(); await page.waitForTimeout(80); expect('동네에서 뒤로 가기', [await seen(), await page.inputValue('#mt-sido') || '빈칸'].join(' '), 'false true 우리 동네 한눈에 빈칸'); await go('my-town.html#41135'); expect('주소로 바로 열기: 구가 없는 주소는 그 시의 모든 구, 옆 구는 뺌', [await page.inputValue('#mt-sido'), await page.inputValue('#mt-sgg'), await txt('#mt-a li h3'), await txt('#mt-l li h3')].join(' / '), '경기 / 41135 / 구를 안 적은 단지 / 성남시험 국민임대주택 예비입주자 모집');
    await go('my-town.html#11500'); expect('실거래가가 없어도 공고나 공매가 있으면 고를 수 있고, 오늘 늦게 시작하는 입찰은 아직 입찰 중이 아님', [await page.inputValue('#mt-sgg'), await txt('#mt-p'), await txt('#mt-a li h3'), await txt('#mt-o .sch-state')].join(' / '), '11500 / 최근 신고된 매매와 새 전세가 없습니다. / 다른 구 단지 / 오늘 14시 30분부터');
    await go('my-town.html#main'); expect('다른 자리 주소는 건드리지 않음', await seen(), 'false true 우리 동네 한눈에'); cut = 'apt/t-11110.json'; await go('my-town.html#11110'); await page.waitForTimeout(100); expect('자료를 못 받으면 알림', [/불러오지 못했습니다/.test(await get('mt-note')), await page.isVisible('#mt-out'), await page.inputValue('#mt-sgg') || '빈칸'].join(' '), 'true false 빈칸'); cut = ''; await page.selectOption('#mt-sgg', '11110'); await page.waitForTimeout(100); expect('다시 고르면 받음', await page.isVisible('#mt-out'), true);
    for (const w of [320, 360, 390, 800, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await go('my-town.html#11110'); expect(`우리 동네 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#mt-out .table-wrap, .mt-list li, .mt-pick')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); }
    // 배포처럼 모든 자료를 채워 사이트를 통째로 빌드해 본다. 자료 쪽(ALLOWED)이 아닌 파일이 바뀌면 refresh_schedule.sh가 자료를 버리고 배포하므로 여기서 먼저 잡는다(2026-12-30 sw.js 때문에 겪음).
    // 배포된 사본(tools/가 없는 폴더)을 검사할 때도 돌도록 이 스크립트가 있는 소스로 빌드한다
    { const SRC = path.join(__dirname, '..'), C = P('site'), ok = new RegExp('^(' + fs.readFileSync(path.join(__dirname, 'data/refresh_schedule.sh'), 'utf8').match(/^ALLOWED='(.+)'$/m)[1] + ')$'), R = path.join(C, 'tools/data/bank_rates.json'); fs.cpSync(SRC, C, { recursive: true, filter: f => path.basename(f) !== '.git' });
      const walk = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => e.name === '.git' || (!r && (e.name === 'apt' || e.name === 'cal')) ? [] : e.isDirectory() ? walk(d, path.join(r, e.name)) : [path.join(r, e.name)]), diff = () => { const a = new Set(walk(SRC)), b = new Set(walk(C)); return [...new Set([...a, ...b])].filter(f => !a.has(f) || !b.has(f) || !fs.readFileSync(path.join(SRC, f)).equals(fs.readFileSync(path.join(C, f)))); };
      const gong = () => fs.readdirSync(path.join(C, 'apt')).filter(f => /^p-/.test(f)).sort().map(f => f + fs.readFileSync(path.join(C, 'apt', f), 'utf8')).join(''); execFileSync('python3', ['-B', path.join(C, 'tools/data/fetch_pubprice.py'), '--csv', smp('pubprice_raw_sample.csv'), '--out', path.join(C, 'apt')], { stdio: 'pipe' }); const g1 = gong();
      const rates = JSON.parse(fs.readFileSync(R, 'utf8')); { const m = Object.keys(rates.series.mortgage).sort().pop(), nx = m.endsWith('12') ? +m.slice(0, 4) + 1 + '01' : String(+m + 1); for (const s of Object.values(rates.series)) s[nx] = 4; } fs.writeFileSync(R, JSON.stringify(rates)); execFileSync('python3', ['-B', path.join(C, 'tools/build/build.py')], { env, encoding: 'utf8', stdio: 'pipe', maxBuffer: 3e7 }); const ch = diff();
      expect('자료를 채운 빌드: 자료 쪽만 바뀜', ch.filter(f => !ok.test(f)).join(', ') || '없음', '없음');
      expect('자료를 채운 빌드: 공시가격이 있어도 계산기 일곱 쪽은 글자 하나까지 같고, 빌드가 그 파일을 지우지 않음', [ch.filter(f => /^(holding-tax|property-tax|comprehensive-property-tax|registration-cost|home-buying-cash|jeonse-insurance|jeonse-fraud-check)\.html$/.test(f)).join() || '같음', g1.length > 1000 && gong() === g1].join(' '), '같음 true');
      expect('자료를 채운 빌드: 자료 쪽이 실제로 채워짐', ['apt-price', 'villa-price', 'officetel-price', 'rent-price', 'my-town', 'apt-weekly', 'housing-stats', 'public-auction', 'subscription-schedule', 'index'].filter(f => !ch.includes(f + '.html') || /name="robots" content="noindex/.test(fs.readFileSync(path.join(C, f + '.html'), 'utf8'))).join(', ') || '모두', '모두');
      // 청약 달력의 일정 파일(cal/)은 배포할 때만 생긴다. 한 번 더 빌드해도 글자까지 같아야 한다
      const cal = () => { const d = path.join(C, 'cal'); return fs.existsSync(d) ? fs.readdirSync(d).sort().map(f => f + fs.readFileSync(path.join(d, f), 'utf8')).join('') : ''; }, c1 = cal(), pg = () => ['subscription-schedule.html', 'sw.js', 'sitemap.xml'].map(f => fs.readFileSync(path.join(C, f), 'utf8')).join(''), p1 = pg();
      execFileSync('python3', ['-B', path.join(C, 'tools/build/build.py')], { env, encoding: 'utf8', stdio: 'pipe', maxBuffer: 3e7 }); expect('자료를 채운 빌드: 일정 파일이 생기고 두 번 빌드해도 같음', [c1.includes('BEGIN:VCALENDAR'), cal() === c1, pg() === p1].join(' '), 'true true true'); }
    await page.setViewportSize({ width: 390, height: 844 }); await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true }); await fresh('my-town.html'); expect('우리 동네: 저장소에서는 빈 자료이고 검색 제외', [await page.$$eval('#mt-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow'); }

  // ------------------------------------------------------------ 공매 주택 입찰 일정 (2026-12-30)
  // 지어낸 줄을 받는 스크립트로 정리해 쪽과 목록 파일을 함께 본다. 시계는 다른 검사와 같이 고정돼 있다
  { const { execFileSync } = require('child_process'), os = require('os'), T = 'http://home.test/', dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-')), out = path.join(dir, 'o.json');
    const py = (f, a, input) => execFileSync('python3', ['-B', path.join(__dirname, f), ...a], { input, encoding: 'utf8', maxBuffer: 1 << 26 });
    const get_ = (raw, now) => py('data/fetch_onbid.py', ['--raw', raw, '--out', out, '--now', now]), log = get_(path.join(__dirname, 'data/sample/onbid_raw_sample.json'), '2026-09-21T05:00+09:00'), d = JSON.parse(fs.readFileSync(out, 'utf8')), by = i => d.items.find(x => x.id === i);
    { const code = `import sys; sys.path.insert(0, sys.argv[1])
import fetch_onbid as f
f.time.sleep = lambda *_: 0
def t(*r):
    it, n = iter(r), [0]
    def g(*a, **k): n[0] += 1; return next(it)
    f.get = g
    try: return str(len(f.fetch("0003", "k", f.time.time() + 9))) + "/" + str(n[0])
    except f.Failed: return "실패/" + str(n[0])
print(t({"result": {"resultCode": "03", "resultMsg": "NODATA_ERROR"}}), t({"header": {"resultCode": "00"}, "body": {"totalCount": 1, "items": {"item": {"a": 1}}}}), t(*[{"result": {"resultCode": "22"}}] * f.TRIES))`;
      expect('공매 받기: 자료 없음은 한 번에 0건, 오류는 0건으로 보지 않음', require('child_process').execFileSync('python3', ['-B', '-c', code, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim(), '0/1 1/1 실패/7'); }
    expect('공매 받기: 회차를 물건으로 묶고, 임대·끝난 것·금액 비공개는 뺌', [/seize: 5줄에서 물건 3건[^]*trust: 11줄에서 물건 8건/.test(log), d.items.length].join(' '), 'true 12');
    expect('공매 받기: 회차는 이른 것부터, 끝난 회차는 뺌', JSON.stringify(by('2026-00001-001').bids), '[["202609211400","202609231700",200000000],["202609281400","202609301700",180000000]]');
    expect('공매 받기: 압류재산은 호수를 두지 않음', d.items.filter(x => x.kind === 'seize').map(x => x.name).join(' / '), '화곡동 1 외 2필지 시험아파트 101동 7층 / 화곡동 2-3 시험빌라 2층 (지분 1/2) / 풍기읍 동부리 1-1 (토지 및 건물)');
    expect('공매 받기: 지분, 감정가 없음, 회사 이름', [by('2026-00002-001').part, by('2026-0900-000301').value, by('2026-0900-000101').org, by('2026-0900-000801').name].join(' | '), 'true | 0 | 시험신탁 | 석남동 8 <b>굵게</b> 공동주택 1403호');
    const before = fs.readFileSync(out, 'utf8'), bad = path.join(dir, 'bad.json'); fs.writeFileSync(bad, '[]'); get_(bad, '2026-09-22T05:00+09:00'); expect('공매 받기: 한 줄도 오지 않으면 지난 자료를 그대로', fs.readFileSync(out, 'utf8') === before, true);
    const html = py('build/pages_onbid.py', [], before), file = JSON.parse(py('build/pages_onbid.py', ['files'], before))['onbid.json'];
    await page.route(T + '**', r => { const f = new URL(r.request().url()).pathname.slice(1); if (f === 'public-auction.html') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }); if (f === 'apt/onbid.json') return r.fulfill({ contentType: 'application/json', body: file }); const p = path.join(ROOT, f); return fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ path: p }) : r.fulfill({ status: 404, body: '' }); });
    const open = async () => { await page.goto('about:blank'); await page.goto(T + 'public-auction.html'); await page.waitForSelector('.ob'); }, n = () => page.textContent('#ob-n'), names = () => page.$$eval('.ob h3', e => e.map(x => x.textContent).join(' / ')), card_ = t => page.$$eval('.ob', (e, t) => e.find(x => x.querySelector('h3').textContent.includes(t)).innerText.replace(/\s*\n\s*/g, ' | '), t);
    await open(); expect('공매 제목에 받은 달', (await page.title()).startsWith('공매 아파트·빌라 입찰 일정 — 2026년 9월'), true); expect('공매 본문 건수', /입찰이 남은 집은 12건입니다\. 아파트 5건, 빌라 5건, 도시형생활주택 1건, 단독·다가구 1건이고, 파는 곳은 압류재산 3건, 신탁사·금융기관 등 7건, 국유·공유재산 1건, 그 밖의 공매 1건입니다/.test(html), true);
    expect('공매 목록: 마감 순서, 같은 건물은 한 카드', [await n(), await names()].join(' : '), '12건 : 우만동 484 601호 / 용봉동 10 / 한경면 낙천리 1 101동 101호 외 11개호실 일괄매각 / 석남동 8 <b>굵게</b> 공동주택 1403호 / 화곡동 1 외 2필지 시험아파트 101동 7층 / 효성동 9 10동 201호 / 화곡동 2-3 시험빌라 2층 (지분 1/2) / 풍기읍 동부리 1-1 (토지 및 건물) / 정왕동 3 수탁 단지 2동 5호');
    expect('공매 카드: 입찰 중, 감정가 없음, 금액은 만원 올림', await card_('우만동'), '입찰 중 · 오늘 마감 | 도시형생활주택 | 신탁사·금융기관 등 | 우만동 484 601호 | 경기 수원시 팔달구 · 건물 98.2㎡ | 최저입찰가 | 6억 5,501만 | 감정가 | — | 감정가 대비 | — | 입찰 9.20(일) 10시 ~ 9.21(월) 18시 | 취득세 | 물건번호 복사 | 2026-0900-000301 · 시험신탁');
    expect('공매 묶음 카드', await card_('용봉동'), '내일부터 | 빌라 | 신탁사·금융기관 등 | 용봉동 10 | 광주 북구 · 4채 · 유찰 3번 | 입찰 9.22(화) 10시 ~ 12시 | 105동 101호 | 59.9㎡ · 감정가의 50% | 1억 2,000만 | 105동 102호 | 59.9㎡ · 감정가의 50% | 1억 2,100만 | 105동 201호 | 59.9㎡ · 감정가의 54% | 1억 3,000만 | 나머지 1채 더 보기');
    await page.click('.ob-units'); expect('공매 묶음 카드: 나머지 펼치기', await page.$$eval('.ob-unit', e => e.length), 4); await page.click('.ob-unit summary'); expect('공매 묶음 카드: 한 채를 열면 다음 회차', await page.$eval('.ob-unit[open] .homes li', e => e.textContent), '9.24(목) 10시 ~ 12시1억 800만');
    expect('공매 카드: 지분은 취득세 링크 없음, 일괄은 면적 없음', [await page.$$eval('.ob', e => e.filter(x => /지분만/.test(x.textContent)).map(x => x.querySelectorAll('.go a').length).join()), /일괄 매각/.test(await card_('한경면')), /건물 1㎡/.test(await card_('한경면'))].join(' '), '0 true false');
    await page.selectOption('#ob-price', '1-3'); expect('공매 금액으로 거르기', await n(), '7건'); await page.selectOption('#ob-region', '인천'); expect('공매 지역으로 거르기', await n(), '2건'); await page.selectOption('#ob-kind', 'gov'); expect('공매 파는 곳으로 거르기', await names(), '효성동 9 10동 201호'); await page.selectOption('#ob-region', ''); await page.selectOption('#ob-price', ''); await page.selectOption('#ob-kind', 'etc'); expect('공매 그 밖의 공매', await names(), '정왕동 3 수탁 단지 2동 5호');
    for (const i of ['price', 'region', 'kind']) await page.selectOption('#ob-' + i, ''); await page.fill('#ob-q', '강서구 화곡'); expect('공매 낱말로 찾기', await n(), '2건'); await page.fill('#ob-q', '없는동'); expect('공매 맞는 것이 없으면 안내', [await n(), await page.isVisible('#ob-none')].join(' '), '0건 true'); await page.fill('#ob-q', '');
    expect('공매 시·도 표', await page.$$eval('#ob-sum tbody tr', t => t.map(r => [...r.children].map(c => c.textContent).join(' ')).join(' / ')), '서울 2건 1건 — / 경기 2건 1건 — / 인천 2건 2건 — / 광주·전남 4건 0건 — / 경북 1건 0건 — / 제주 1건 1건 —');
    for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(80); expect(`공매 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.table-wrap, .ob, .ob summary, .homes li')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); } await page.setViewportSize({ width: 390, height: 844 });
    expect('공매: 카드 아래 링크는 상자 없는 글자(홈 바로가기 모양이 섞이지 않음)', await page.$$eval('.ob .go a', e => [e.length > 0, e.every(a => getComputedStyle(a).borderTopWidth === '0px' && a.getBoundingClientRect().height <= 50)].join()), 'true,true');
    const tax = await page.$$eval('.ob .go a', e => e.map(x => x.getAttribute('href')).find(h => h.includes('655000001'))); expect('공매 취득세 링크: 85㎡ 초과면 켜서 넘김', tax, 'acquisition-tax.html#v=price=655000001&large=1');
    // 같은 번지·같은 면적의 실거래와 나란히(2026-12-30). 화곡동 1은 한 곳, 용봉동 10은 이름이 다른 두 건물이라 적지 않음, 효성동 9는 면적이 다름, 우만동 484는 빌라 자료에서 찾음, 지분만 파는 화곡동 2-3은 적지 않음
    { const H = (n, dong, a, s, sn, j, jn, lot) => [n, dong, '2001', a, 'm', s, sn, j, jn, null, lot], P = (k, o) => { const f = path.join(dir, k + '.json'); fs.writeFileSync(f, JSON.stringify({ fetched: '2026-09-20T05:00+09:00', regions: Object.fromEntries(Object.entries(o).map(([c, h]) => [c, { at: '2026-09-20', from: '2026-06-01', g: {}, h }])) })); return f; };
      const code = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sgg.json'), 'utf8')), at = (a, b) => Object.keys(code).find(c => code[c][0] === a && code[c][1] === b);
      const env = { ...process.env, APTPRICE_FILE: P('pa', { [at('서울', '강서구')]: [H('시험아파트', '화곡동', 59, 31000, 3, 21500, 2, '1'), H('시험아파트', '화곡동', 84, 52000, 4, null, 0, '1')], [at('인천', '계양구')]: [H('효성', '효성동', 84, 30000, 2, null, 0, '9')] }), VILLAPRICE_FILE: P('pv', { [at('서울', '강서구')]: [H('시험빌라', '화곡동', 9, 9000, 2, null, 0, '2-3')], [at('광주·전남', '북구')]: [H('가빌', '용봉동', 59, 11000, 1, null, 0, '10'), H('나빌', '용봉동', 59, 12000, 1, null, 0, '10')], [at('경기', '수원시 팔달구')]: [H('우만빌', '우만동', 98, null, 0, 45000, 1, '484')] }) };
      const py2 = a => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_onbid.py'), ...a], { input: before, encoding: 'utf8', maxBuffer: 1 << 26, env }), h2 = py2([]), f2 = JSON.parse(py2(['files']))['onbid.json'];
      expect('공매와 실거래 짝짓기', JSON.parse(f2).i.filter(x => x[15]).map(x => x[0] + ' ' + x[15].join('/')).sort().join(' | '), '2026-00001-001 a/59/31000/3/21500/2 | 2026-0900-000301 v/98//0/45000/1');
      await page.unroute(T + '**'); await page.route(T + '**', r => { const f = new URL(r.request().url()).pathname.slice(1); if (f === 'public-auction.html') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: h2 }); if (f === 'apt/onbid.json') return r.fulfill({ contentType: 'application/json', body: f2 }); const p = path.join(ROOT, f); return fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ path: p }) : r.fulfill({ status: 404, body: '' }); });
      await open(); expect('공매 카드에 같은 단지 실거래', await page.$$eval('.ob-deal', e => e.map(u => [...u.children].map(l => l.textContent).join(' ')).join(' | ')), '같은 건물 98㎡ 새 전세1건4억 5,000만 | 같은 단지 59㎡ 매매3건3억 1,000만 같은 단지 59㎡ 새 전세2건2억 1,500만');
      await page.click('.ob-only'); expect('실거래가가 있는 집만 보기', await n(), '2건'); await page.click('.ob-only'); expect('다시 모두 보기', await n(), '12건');
      for (const w of [320, 390]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(60); expect(`공매 실거래 줄 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.ob-deal li, .ob-only')].every(e => e.scrollWidth <= e.clientWidth + 1)), true); } expect('실거래 자료가 없으면 단추도 없음', /id="ob-deal"/.test(html), false); }
    await page.unroute(T + '**'); fs.rmSync(dir, { recursive: true, force: true });
    await fresh('public-auction.html'); expect('공매: 저장소에서는 빈 자료이고 검색 제외', [await page.$$eval('#ob-empty', e => e.length), await page.getAttribute('meta[name=robots]', 'content')].join(' '), '1 noindex, follow');
    await fresh('acquisition-tax.html'); await page.fill('#price', '200000000'); expect('공매 쪽의 2억원 취득세', (await page.innerText('main')).includes('2,200,000'), true);
  }

  // ------------------------------------------------------------ 은행 금리 추이 (2026-12-29)
  { const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/bank_rates.json'), 'utf8')).series, ks = Object.keys(D.mortgage), now = ks[ks.length - 1], at = n => ks[ks.length - 1 - n], p2 = v => v.toFixed(2) + '%', URL_ = '**/bank-rates.html*';
    const { execFileSync } = require('child_process'), dot = k => `${k.slice(0, 4)}.${+k.slice(4)}`, ko = k => `${k.slice(0, 4)}년 ${+k.slice(4)}월`, won = x => { const m = Math.floor(x / 1e4), w = x % 1e4; return `${m.toLocaleString('en-US')}만${w ? ' ' + w.toLocaleString('en-US') : ''}원`; };
    await fresh('bank-rates.html'); const tb = await page.$$eval('main .tbl', ts => ts.map(x => [...x.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim()))));
    expect('금리 추이: 제목에 마지막 달과 금리', (await page.title()).startsWith(`주택담보대출 금리 추이 — ${ko(now)} 은행 평균 ${p2(D.mortgage[now])}`), true);
    const base = await page.$eval('#rt-data', e => JSON.parse(e.textContent).lines[3][1]), hist = {}; { await page.goto(BASE + 'base-rate-history.html'); for (const [d, r] of await page.$$eval('main .tbl', ts => [...ts[0].querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())))) hist[d] = parseFloat(r); await page.goto(BASE + 'bank-rates.html'); }
    const baseAt = k => { const d = Object.keys(hist).filter(x => x.slice(0, 7).replace('-', '') <= k).sort().pop(); return hist[d]; };
    expect('금리 추이: 기준금리가 이력과 같음', ks.map((k, i) => base[i] === baseAt(k) ? '' : k).filter(Boolean).join(','), '');
    ['mortgage', 'mortgage_fixed', 'mortgage_var', 'jeonse', 'credit', 'deposit', 'installment'].forEach((k, i) => { const g = n => { const d = Math.round((D[k][now] - D[k][at(n)]) * 100) / 100; return d === 0 ? '그대로' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2) + '%p'; }; expect(`금리 추이: ${tb[0][i][0]}`, tb[0][i].slice(1).join(' '), [p2(D[k][now]), g(1), g(12)].join(' ')); });
    expect('금리 추이: 최근 13달', tb[2].map(r => r.slice(0, 3).join(' ')).join('/'), Array.from({ length: 13 }, (_, i) => [dot(at(i)), p2(D.mortgage[at(i)]), p2(D.jeonse[at(i)])].join(' ')).join('/'));
    expect('금리 추이: 해마다 12월, 통계가 없는 해는 —', tb[3].map(r => r[0] + r[1] + r[3]).join('/'), Object.keys(D.mortgage).filter(k => k.endsWith('12')).reverse().map(k => `${k.slice(0, 4)}년${p2(D.mortgage[k])}${D.deposit[k] ? p2(D.deposit[k]) : '—'}`).join('/'));
    const low = ks.reduce((a, k) => D.mortgage[k] <= D.mortgage[a] ? k : a); await page.goto(BASE + 'loan.html');
    for (const [i, k] of [now, at(12), low].entries()) { const pay = Math.round(await page.evaluate(r => window.LoanSchedule(3e8, r, 360, 0, 'annuity').rows[0].pay, D.mortgage[k])); expect(`금리 추이: 3억원 ${ko(k)}`, tb[1][i].join(' '), `${dot(k)} (${p2(D.mortgage[k])}) ${won(pay)} ${won(pay * 12)}`); }
    // 그래프: 처음에는 마지막 달, 누르면 그달, 화살표 키, 기간 바꾸기. 통계가 없는 달은 —
    await fresh('bank-rates.html'); const keys = () => page.$$eval('#rt-keys b', e => e.map(x => x.textContent).join(' ')), when = () => page.innerText('#rt-when');
    expect('금리 그래프: 처음 값', [await when(), await keys()].join(' '), [ko(now), p2(D.mortgage[now]), p2(D.jeonse[now]), p2(D.deposit[now]), p2(baseAt(now))].join(' '));
    await page.focus('#rt-plot svg'); await page.keyboard.press('ArrowLeft'); expect('금리 그래프: 왼쪽 화살표는 한 달 전', [await when(), (await keys()).split(' ')[0]].join(' '), `${ko(at(1))} ${p2(D.mortgage[at(1)])}`);
    await page.click('#rt-range .chip[data-m="0"]'); await page.focus('#rt-plot svg'); await page.keyboard.press('Home'); expect('금리 그래프: 전체의 첫 달', [await when(), await keys()].join(' '), `${ko(ks[0])} ${p2(D.mortgage[ks[0]])} — — ${p2(baseAt(ks[0]))}`);
    { await page.$eval('#rt-plot', e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); const b = await page.locator('#rt-plot svg').boundingBox(); await page.mouse.click(b.x + b.width - 7, b.y + 60); expect('금리 그래프: 오른쪽 끝을 누르면 마지막 달', await when(), ko(now)); }
    for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.goto(BASE + 'bank-rates.html'); expect(`금리 그래프 ${w}px: 칸 안에 들어감`, await page.evaluate(() => { const s = document.querySelector('#rt-plot svg').getBoundingClientRect(), p = document.getElementById('rt-plot').getBoundingClientRect(); return s.right <= p.right + 0.5 && document.documentElement.scrollWidth <= innerWidth && document.querySelectorAll('#rt-plot .ln').length === 4; }), true); }
    await page.setViewportSize({ width: 390, height: 844 });
    // 다음 달 자료를 받은 모습: 달과 문장이 따라 바뀐다. 받는 스크립트는 이상한 자료를 거른다
    { const n = JSON.parse(JSON.stringify({ fetched: '2027-01-29', series: D })); for (const s of Object.values(n.series)) s['202612'] = 4; if (now < '202612') { const h = execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_rates.py')], { input: JSON.stringify(n), encoding: 'utf8' }); expect('금리 추이: 새 달이 나오면 제목과 문장이 바뀜', [h.includes('<title>주택담보대출 금리 추이 — 2026년 12월 은행 평균 4.00%'), h.includes('고정형과 변동형이 같습니다'), h.includes('<th scope="row">2026년</th>')].join(' '), 'true true true'); } }
    const py = `import sys, json; sys.path.insert(0, sys.argv[1]); import fetch_rates as f
d = f.load(f.OUT); out = []
def t(fn):
    try: fn(); out.append("ok")
    except f.Failed: out.append("막음")
new = {k: {**v, "209901": 4.0} for k, v in d["series"].items()}
t(lambda: f.check(d, new)); t(lambda: f.check(d, {**new, "credit": d["series"]["credit"]})); t(lambda: f.check(d, {k: dict(list(v.items())[:-1]) for k, v in d["series"].items()}))
t(lambda: f.parse('{"RESULT":{"CODE":"INFO-100"}}')); t(lambda: f.parse('{"StatisticSearch":{"row":[{"TIME":"202611","DATA_VALUE":"496"}]}}')); t(lambda: f.parse('{"StatisticSearch":{"row":[{"TIME":"202611","DATA_VALUE":"4.96"}]}}'))
print(" ".join(out))`;
    expect('금리 받기: 일부만 온 자료·줄어든 자료·오류 응답·이상한 값을 거름', execFileSync('python3', ['-B', '-c', py, path.join(__dirname, 'data')], { encoding: 'utf8' }).trim(), 'ok 막음 막음 막음 막음 ok');
    const yml = fs.readFileSync(path.join(__dirname, '..', '.github/workflows/pages.yml'), 'utf8'); expect('배포가 금리 열쇠를 넘기고 새 자료로 바뀐 쪽을 받아들임', [yml.includes('ECOS_API_KEY: ${{ secrets.ECOS_API_KEY }}'), /bank-rates\\\.html/.test(fs.readFileSync(path.join(__dirname, 'data/refresh_schedule.sh'), 'utf8'))].join(' '), 'true true'); }

  // ------------------------------------------------------------ 안내 글 3편 (2026-11-25) 본문 숫자
  // guide-deposit-interest-table.html — 정기예금 [금액, 개월, 금리, 방식, 과세, 세전, 세금, 세후, 만기]
  for (const [amt, m, r, method, tax, gross, taxAmt, net, mat] of [
      ['10000000', '12', '3', 'simple', 'general', '300,000', null, '253,800', '10,253,800'], ['20000000', '12', '3', 'simple', 'general', null, null, '507,600', '20,507,600'], ['30000000', '12', '3', 'simple', 'general', null, null, '761,400', '30,761,400'],
      ['50000000', '12', '3', 'simple', 'general', '1,500,000', '231,000', '1,269,000', '51,269,000'], ['70000000', '12', '3', 'simple', 'general', null, null, '1,776,600', '71,776,600'], ['100000000', '12', '3', 'simple', 'general', null, null, '2,538,000', '102,538,000'],
      ['10000000', '6', '3', 'simple', 'general', null, null, '126,900', null], ['10000000', '24', '3', 'simple', 'general', null, null, '507,600', null], ['30000000', '6', '3', 'simple', 'general', null, null, '380,700', null], ['30000000', '24', '3', 'simple', 'general', null, null, '1,522,800', null],
      ['50000000', '6', '3', 'simple', 'general', null, null, '634,500', null], ['50000000', '24', '3', 'simple', 'general', null, null, '2,538,000', null], ['100000000', '6', '3', 'simple', 'general', null, null, '1,269,000', null], ['100000000', '24', '3', 'simple', 'general', null, null, '5,076,000', null],
      ['10000000', '12', '2.5', 'simple', 'general', null, null, '211,500', null], ['10000000', '12', '3.5', 'simple', 'general', null, null, '296,100', null], ['10000000', '12', '4', 'simple', 'general', null, null, '338,400', null],
      ['50000000', '12', '2.5', 'simple', 'general', null, null, '1,057,500', null], ['50000000', '12', '3.5', 'simple', 'general', null, null, '1,480,500', null], ['50000000', '12', '4', 'simple', 'general', null, null, '1,692,000', null],
      ['30000000', '12', '3.5', 'simple', 'general', null, null, '888,300', null], ['30000000', '12', '4', 'simple', 'general', null, null, '1,015,200', null],
      ['50000000', '24', '3', 'compound', 'general', null, null, '2,612,342', null], ['50000000', '36', '3', 'simple', 'general', null, null, '3,807,000', null], ['50000000', '36', '3', 'compound', 'general', null, null, '3,978,390', null],
      ['50000000', '12', '3', 'simple', 'none', null, '0', '1,500,000', null]]) {
    await fresh('savings.html'); await radio('kind', 'deposit'); await radio('method', method); await page.selectOption('#taxKind', tax); await type('months', m); await type('rate', r); await type('amount', amt);
    const lab = `예금 표 글 ${amt} ${m}개월 ${r}% ${method} ${tax}`;
    if (gross) expect(lab + ' 세전', await get('out-interest'), gross); if (taxAmt) expect(lab + ' 세금', await get('out-tax'), taxAmt); if (net) expect(lab + ' 세후', await get('out-net'), net); if (mat) expect(lab + ' 만기', await get('out-maturity'), mat);
  }
  // guide-credit-loan-mortgage-limit.html — 4.5%, 30년, DSR 40%, LTV에 안 걸리게 시세 30억. 기존 대출 연간 원리금별 DSR 한도
  await fresh('dsr.html');
  await type('value', '3000000000'); await page.fill('#ltv', '70'); await type('senior', '0'); await page.fill('#rate', '4.5'); await page.fill('#years', '30'); await page.fill('#dsr', '40');
  for (const [st, inc, ex, want] of [
      ['3.0', '50000000', '0', '238,362,712'], ['3.0', '50000000', '3000000', '202,608,305'], ['3.0', '50000000', '5000000', '178,772,034'], ['3.0', '50000000', '7500000', '148,976,695'], ['3.0', '50000000', '10000000', '119,181,356'],
      ['3.0', '50000000', '15000000', '59,590,678'], ['3.0', '50000000', '20000000', '0'], ['3.0', '80000000', '0', '381,380,340'], ['3.0', '80000000', '3000000', '345,625,933'], ['3.0', '80000000', '5000000', '321,789,661'],
      ['3.0', '80000000', '7500000', '291,994,322'], ['3.0', '80000000', '10000000', '262,198,983'], ['3.0', '80000000', '15000000', '202,608,305'], ['3.0', '80000000', '20000000', '143,017,627'],
      ['3.0', '60000000', '0', '286,035,255'], ['3.0', '60000000', '7500000', '196,649,238'], ['3.0', '100000000', '0', '476,725,424'], ['3.0', '100000000', '7500000', '387,339,407'],
      ['0.75', '50000000', '0', '301,820,987'], ['0.75', '50000000', '3000000', '256,547,839'], ['0.75', '50000000', '5000000', '226,365,741'], ['0.75', '50000000', '7500000', '188,638,117'], ['0.75', '50000000', '10000000', '150,910,494'],
      ['0.75', '50000000', '15000000', '75,455,247'], ['0.75', '80000000', '0', '482,913,580'], ['0.75', '80000000', '3000000', '437,640,432'], ['0.75', '80000000', '5000000', '407,458,333'], ['0.75', '80000000', '7500000', '369,730,710'],
      ['0.75', '80000000', '10000000', '332,003,086'], ['0.75', '80000000', '15000000', '256,547,839']]) {
    await page.fill('#stress', st); await type('existing', ex); await type('income', inc); expect(`신용대출 한도 글 가산${st} 연봉${inc} 기존${ex}`, await get('out-dsr'), want);
  }
  // guide-yield-leverage.html — 소형 상가 예시(공실 글과 같은 상가): 5억, 부대비용 2,750만, 보증금 5,000만, 월세 250만, 운영비 300만. [대출, 금리, 공실, 총투자, 자기자본, 이자, 현금흐름]
  for (const [loan, r, v, cap, coc, int, cf] of [['0', '5', '5', '5.34', '5.34', '0', '25,500,000'], ['100000000', '4', '5', '5.34', '5.70', '4,000,000', '21,500,000'], ['100000000', '5', '5', '5.34', '5.43', '5,000,000', '20,500,000'], ['100000000', '6', '5', '5.34', '5.17', '6,000,000', '19,500,000'],
      ['200000000', '4', '5', '5.34', '6.31', null, null], ['200000000', '5', '5', '5.34', '5.59', '10,000,000', '15,500,000'], ['200000000', '6', '5', '5.34', '4.86', null, null], ['200000000', '5.34', '5', '5.34', '5.34', null, null],
      ['300000000', '4', '5', '5.34', '7.61', '12,000,000', '13,500,000'], ['300000000', '5', '5', '5.34', '5.92', '15,000,000', '10,500,000'], ['300000000', '6', '5', '5.34', '4.23', '18,000,000', '7,500,000'],
      ['0', '5', '10', '5.03', '5.03', null, null], ['300000000', '5', '10', '5.03', '5.07', null, null], ['0', '5', '20', '4.40', '4.40', null, null], ['300000000', '5', '20', '4.40', '3.38', null, null], ['0', '5', '30', '3.77', '3.77', null, null], ['300000000', '5', '30', '3.77', '1.69', null, null],
      ['300000000', '5', '40', '3.14', '0.00', '15,000,000', '0'], ['300000000', '4', '26.3', '4.00', '4.01', null, null], ['300000000', '4.5', '18.4', '4.50', '4.50', null, null], ['300000000', '5', '10.4', '5.00', '5.00', null, null], ['300000000', '5.5', '2.5', '5.50', '5.49', null, null], ['300000000', '6', '0', '5.65', '5.07', null, null]]) {
    await fresh('yield.html'); await page.click('.chip[data-preset="small"]'); await type('loan', loan); await page.fill('#vacancy', v); await page.fill('#loanRate', r); await type('price', '500000000');
    const lab = `대출 낀 수익률 글 대출${loan} ${r}% 공실${v}%`; expect(lab + ' 총투자', await get('out-cap'), cap); expect(lab + ' 자기자본', await get('out-coc'), coc);
    if (int) expect(lab + ' 이자', await get('out-int'), int); if (cf) expect(lab + ' 현금흐름', await get('out-cf'), cf);
  }
  { await page.goto(BASE + 'guide-yield-leverage.html'); const lt = (await page.textContent('main')).replace(/\s+/g, ' ');
    for (const w of ['없음5.34%5.34%5.34%', '1억원5.70%5.43%5.17%', '2억원6.31%5.59%4.86%', '3억원7.61%5.92%4.23%', '2억원1,000만원1,550만원', '3억원1,500만원1,050만원', '10%5.03%5.07%', '20%4.40%3.38%', '30%3.77%1.69%', '연 4%26.3%', '연 4.5%18.4%', '연 5%10.4%', '연 5.5%2.5%']) expect(`대출 낀 수익률 글 「${w}」 본문에 있음`, lt.includes(w), true); }
  // 참고 자료의 공공 사이트 링크 모음 (2026-11-25): 13곳, 모두 https·새 창·noopener
  await page.goto(BASE + 'refs.html');
  { const ext = await page.$$eval('main a.tool-card[href^="http"]', a => a.map(x => [x.getAttribute('href'), x.target, x.rel]));
    expect('참고 자료 공공 사이트 링크 수', ext.length, 13); expect('참고 자료 공공 사이트 링크 새 창·noopener', ext.every(([h, t, r]) => h.startsWith('https://') && t === '_blank' && r === 'noopener'), true);
    expect('참고 자료 공공 사이트 링크 중복 없음', new Set(ext.map(x => x[0])).size, 13); }
  // 홈에도 같은 13곳 (2026-11-26, 참고 자료 쪽에만 있어 홈에서 안 보인다는 말이 있었음). 검색창에서도 찾아진다
  await page.goto(BASE + 'index.html');
  { const ext = await page.$$eval('#c-links a.tile', a => a.map(x => [x.getAttribute('href'), x.target, x.rel]));
    expect('홈 공공 사이트 링크 수', ext.length, 13); expect('홈 공공 사이트 링크 새 창·noopener', ext.every(([h, t, r]) => h.startsWith('https://') && t === '_blank' && r === 'noopener'), true);
    await page.fill('#q', '실거래'); expect('홈 검색으로 공공 사이트 찾기', await page.$$eval('#c-links .tile', t => t.filter(x => !x.hidden && x.offsetParent).length), 1); await page.fill('#q', ''); }
  // ------------------------------------------------------------ 안내 글 4편 (2026-11-27) 본문 숫자
  // guide-one-home-rental-tax.html — 1주택. [기준시가 12억 초과, 월세(월), 보증금, 등록, 다른 소득 2천만 이하, 구분, 1년 세금]
  for (const [high, rent, dep, reg, low, kind, want] of [[false, '1000000', '100000000', false, true, '비과세', '0'], [false, '0', '500000000', false, true, '비과세', '0'], [true, '0', '500000000', false, true, '비과세', '0'],
      [true, '500000', '100000000', false, true, null, '154,000'], [true, '500000', '100000000', false, false, null, '462,000'], [true, '1000000', '100000000', false, true, null, '616,000'], [true, '1000000', '100000000', false, false, null, '924,000'],
      [true, '1500000', '100000000', false, true, null, '1,078,000'], [true, '1500000', '100000000', false, false, null, '1,386,000'], [true, '1660000', '100000000', false, true, null, '1,225,840'], [true, '1660000', '100000000', false, false, null, '1,533,840'],
      [true, '1700000', '100000000', false, true, '종합과세', null], [true, '1000000', '1000000000', false, true, null, '616,000'], [true, '1000000', '100000000', true, true, null, '123,200'], [true, '500000', '100000000', true, true, null, '0']]) {
    await fresh('rental-income-tax.html'); await page.selectOption('#homes', '1'); await setChk('high', high); await setChk('highBoth', false); await setChk('reg', reg); await setChk('otherLow', low); await type('deposit', dep); await type('rent', rent);
    const lab = `1주택 월세 글 ${high ? '12억 초과' : '12억 이하'} 월${rent} 보증금${dep}${reg ? ' 등록' : ''}${low ? '' : ' 공제없음'}`;
    if (kind) expect(lab + ' 구분', await get('out-kind'), kind); if (want) expect(lab + ' 세금', await get('out-total'), want);
  }
  await page.fill('#rent', ''); await type('rent', '1000000'); await setChk('reg', false); await setChk('otherLow', true);
  expect('1주택 월세 글 과세표준', await get('out-base'), '4,000,000'); expect('1주택 월세 글 소득세', await get('out-tax'), '560,000'); expect('1주택 월세 글 지방소득세', await get('out-local'), '56,000');
  // guide-inheritance-spouse.html — [재산, 배우자, 자녀, 배우자가 받는 금액, 상속세, 배우자공제]
  for (const [est, sp, kids, amt, want, spDed] of [
      ['1000000000', false, '2', '', '86,330,000', null], ['1000000000', true, '2', '', '0', null], ['1500000000', false, '2', '', '231,345,000', null], ['1500000000', true, '2', '', '59,031,429', null],
      ['2000000000', false, '2', '', '424,860,000', null], ['2000000000', true, '2', '', '128,040,000', '855,000,000'], ['3000000000', false, '2', '', '812,860,000', null], ['3000000000', true, '2', '', '314,834,286', null],
      ['4000000000', false, '2', '', '1,248,875,000', null], ['4000000000', true, '2', '', '536,548,572', null], ['5000000000', false, '2', '', '1,733,875,000', null], ['5000000000', true, '2', '', '758,262,858', null],
      ['1500000000', true, '1', '', '9,506,000', null], ['2000000000', true, '1', '', '48,112,000', null], ['3000000000', true, '1', '', '144,918,000', null], ['5000000000', true, '1', '', null, '2,997,000,000'],
      ['1500000000', true, '3', '', '86,330,000', null], ['2000000000', true, '3', '', '183,330,000', null], ['3000000000', true, '3', '', '425,506,667', null],
      ['2000000000', true, '2', '500000000', '231,345,000', '500,000,000'], ['2000000000', true, '2', '700000000', '173,145,000', '700,000,000'], ['2000000000', true, '2', '1000000000', '128,040,000', '855,000,000'],
      ['3000000000', true, '2', '500000000', '618,860,000', null], ['3000000000', true, '2', '1000000000', '424,860,000', null], ['1000000000', false, '1', '', '86,330,000', null], ['1000000000', false, '3', '', '86,330,000', null]]) {
    await fresh('inheritance-tax.html'); await setChk('spouse', sp); await type('kids', kids); if (sp && amt) await type('spouseAmt', amt); await type('estate', est);
    const lab = `배우자 상속세 글 ${est} ${sp ? '배우자+' : ''}자녀${kids}${amt ? ' 받는금액' + amt : ''}`;
    if (want) expect(lab, await get('out-tax'), want); if (spDed) expect(lab + ' 배우자공제', await get('out-spouse'), spDed);
  }
  // guide-subscription-points-examples.html — 공고일 2026-12-01. [생년월일, 혼인신고일, 마지막 주택 처분일, 부양가족, 통장 가입일, 무주택, 부양, 통장, 합계]
  for (const [birth, marriage, lastSale, dep, account, h, d, a, tot] of [['1998-03-10', '', '', '0', '2018-03-01', '0', '5', '10', '15'], ['1993-06-15', '', '', '0', '2015-03-01', '8', '5', '13', '26'],
      ['1991-05-10', '2019-10-01', '', '2', '2012-01-01', '16', '15', '16', '47'], ['1991-05-10', '2022-10-01', '', '2', '2012-01-01', '12', '15', '16', '43'], ['1984-03-20', '2012-05-01', '', '3', '2008-01-01', '30', '20', '17', '67'],
      ['1981-08-05', '2009-04-11', '', '4', '2006-05-01', '32', '25', '17', '74'], ['1984-03-20', '2012-05-01', '2022-06-30', '3', '2008-01-01', '10', '20', '17', '47'], ['1994-06-01', '', '', '0', '2020-12-01', '6', '5', '8', '19']]) {
    await fresh('subscription.html'); await page.fill('#birth', birth); await setChk('married', !!marriage); if (marriage) await page.fill('#marriage', marriage);
    await setChk('ownedBefore', !!lastSale); if (lastSale) await page.fill('#lastSale', lastSale); await setChk('owner', false); await page.fill('#dependents', dep); await page.fill('#account', account); await page.fill('#notice', '2026-12-01');
    const lab = `가점 예시 글 ${birth}${marriage ? ' 혼인' + marriage : ''}${lastSale ? ' 처분' + lastSale : ''}`;
    expect(lab + ' 무주택', await get('out-homeless'), h); expect(lab + ' 부양', await get('out-dependent'), d); expect(lab + ' 통장', await get('out-account'), a); expect(lab + ' 합계', await get('out-total'), tot);
  }
  // 좁은 폰에서 결과 칸의 날짜가 「2027-03-」와 「01」로 꺾이지 않는지
  await page.setViewportSize({ width: 320, height: 800 });
  for (const [f, ids, fill] of [['renewal.html', ['out-end', 'out-wstart', 'out-wend'], [['#end', '2027-03-01']]], ['moving.html', ['out-move', 'out-report', 'out-car'], []]]) {
    await fresh(f); for (const [q, v] of fill) if (await page.$(q)) await page.fill(q, v);
    for (const id of ids) expect(`320px ${f} ${id} 날짜 한 줄`, await page.$eval('#' + id, e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size <= 1; }), true); }
  await page.setViewportSize({ width: 390, height: 844 });
  // 같은 다섯 사람의 1년 뒤(공고일 2027-12-01)
  for (const [birth, marriage, dep, account, now, tot] of [['1998-03-10', '', '0', '2018-03-01', '15점', '16'], ['1993-06-15', '', '0', '2015-03-01', '26점', '29'], ['1991-05-10', '2019-10-01', '2', '2012-01-01', '47점', '50'], ['1984-03-20', '2012-05-01', '3', '2008-01-01', '67점', '69'], ['1981-08-05', '2009-04-11', '4', '2006-05-01', '74점', '74']]) {
    await fresh('subscription.html'); await page.fill('#birth', birth); await setChk('married', !!marriage); if (marriage) await page.fill('#marriage', marriage); await setChk('ownedBefore', false); await setChk('owner', false); await page.fill('#dependents', dep); await page.fill('#account', account); await page.fill('#notice', '2027-12-01');
    expect(`가점 예시 글 ${birth} 1년 뒤`, await get('out-total'), tot); await page.goto(BASE + 'guide-subscription-points-examples.html'); expect(`가점 예시 글 표 ${now} → ${tot}점`, (await page.textContent('main')).includes(`${now}${tot}점`), true); }
  // 배우자 청약통장(1년 미만 1점, 1년 2점, 2년 이상 3점, 본인과 합쳐 17점). [본인 통장, 배우자 통장, 통장 점수, 합계] 만 35세 기혼 예시
  await fresh('subscription.html'); await page.fill('#birth', '1991-05-10'); await setChk('married', false); await setChk('ownedBefore', false); await setChk('owner', false); await page.fill('#dependents', '2'); await page.fill('#notice', '2026-12-01');
  expect('미혼이면 배우자 통장 칸 숨김', await page.isVisible('#spouse-field'), false); await setChk('married', true); await page.fill('#marriage', '2019-10-01'); expect('기혼이면 배우자 통장 칸', await page.isVisible('#spouse-field'), true);
  for (const [own, sp, a, tot] of [['2012-01-01', '', '16', '47'], ['2012-01-01', '2024-12-01', '17', '48'], ['2020-06-01', '', '8', '39'], ['2020-06-01', '2026-11-30', '9', '40'], ['2020-06-01', '2025-12-02', '9', '40'], ['2020-06-01', '2025-12-01', '10', '41'],
      ['2020-06-01', '2024-12-02', '10', '41'], ['2020-06-01', '2024-12-01', '11', '42'], ['2020-06-01', '2010-01-01', '11', '42'], ['2020-06-01', '2026-12-02', '8', '39'], ['2010-01-01', '2010-01-01', '17', '48'], ['2026-11-20', '', '1', '32'], ['', '2010-01-01', '0', '31']]) {
    await page.fill('#account', own); await page.fill('#spouseAccount', sp); const lab = `배우자 통장 본인 ${own || '없음'} 배우자 ${sp || '없음'}`; expect(lab + ' 통장', await get('out-account'), a); expect(lab + ' 합계', await get('out-total'), tot); }
  await page.fill('#account', '2020-06-01'); await page.fill('#spouseAccount', '2010-01-01'); await setChk('married', false); expect('혼인을 끄면 배우자 통장도 빠짐', await get('out-account'), '8');
  await setChk('married', true); await page.fill('#marriage', '2027-01-10'); expect('공고일에 혼인신고 전이면 배우자 통장 제외', await get('out-account'), '8'); expect('혼인신고 전 안내', (await get('note-account')).includes('혼인신고일이 기준일보다 뒤라'), true); await page.fill('#marriage', '2019-10-01');
  await page.fill('#account', '2021-12-01'); await setChk('married', true); await page.fill('#spouseAccount', '2022-12-01'); expect('국토부 예시 본인 5년 + 배우자 4년', await get('out-account'), '10'); expect('배우자 통장 설명', (await get('note-account')).includes('배우자 통장 4년 0개월 3점'), true);
  for (const [g, ss] of [['guide-subscription-points-examples.html', ['1점만 올라 48점', '통장 8점, 합계 39점', '통장 11점, 합계 42점']], ['guide-subscription-points.html', ['7점에 3점을 더해 10점', '통장 8점으로 19점입니다', '혼인신고 전에 이미 판 집']], ['guide-subscription-same-day.html', ['나이가 많은 사람의 당첨이 남습니다', '재당첨 제한이 없는 민영주택의 일반공급']]]) { await page.goto(BASE + g); const t = (await page.textContent('main')).replace(/\s+/g, ' '); for (const x of ss) expect(`${g} 「${x}」`, t.includes(x), true); }
  // guide-buy-vs-rent-by-price.html — 대출 40%(연 4%), 전세대출 40%(연 3.5%), 보유세 0.15%, 기회비용 3%. [집값, 대출, 취득세율, 중개보수, 보증금, 전세대출, 전세 중개보수]
  for (const [price, loan, acqR, fee, jeonse, jLoan, jFee, rows] of [
      ['500000000', '200000000', '1.1', '0.4', '300000000', '120000000', '0.3', [[4, 0, 3, '80,500,000', '39,300,000', '1,677,083', '818,750', '2.00%'], [4, 1, 3, '60,197,995'], [4, 2, 3, '39,283,920'], [4, 3, 3, '17,745,595'], [8, 0, 3, null, null, null, null, '1.74%']]],
      ['800000000', '320000000', '2.56', '0.4', '500000000', '200000000', '0.3', [[4, 0, 3, '140,480,000', '65,500,000', '2,926,667', '1,364,583', '2.27%'], [4, 1, 3, '107,996,792'], [4, 2, 3, '74,534,272'], [4, 3, 3, '40,072,952'], [8, 0, 3, null, null, null, null, '1.83%'], [4, 0, 4, '159,680,000', '77,500,000', null, null, '2.47%']]],
      ['1200000000', '480000000', '3.3', '0.6', '700000000', '280000000', '0.4', [[4, 0, 3, '224,400,000', '92,400,000', '4,675,000', '1,925,000', '2.64%'], [4, 1, 3, '175,675,188'], [4, 2, 3, '125,481,408'], [4, 3, 3, '73,789,428'], [8, 0, 3, null, null, null, null, '2.06%']]]]) {
    for (const [y, g, opp, bt, jt, bm, jm, be] of rows) {
      await fresh('buy-vs-rent.html'); await type('price', price); await type('loan', loan); await type('jeonse', jeonse); await type('jLoan', jLoan);
      for (const [k, v] of [['loanRate', '4'], ['acqRate', acqR], ['buyFee', fee], ['propTax', '0.15'], ['growth', String(g)], ['jRate', '3.5'], ['jFee', jFee], ['years', String(y)], ['opp', String(opp)]]) { await page.fill('#' + k, v); await page.dispatchEvent('#' + k, 'input'); }
      const lab = `집값별 매수 전세 글 ${price} ${y}년 상승${g}% 기회${opp}%`;
      if (bt) expect(lab + ' 매수', await get('out-buy-total'), bt); if (jt) expect(lab + ' 전세', await get('out-j-total'), jt);
      if (bm) expect(lab + ' 매수 월', await get('out-buy-month'), bm); if (jm) expect(lab + ' 전세 월', await get('out-j-month'), jm); if (be) expect(lab + ' 경계', await get('out-be'), be);
    }
  }
  { await page.goto(BASE + 'guide-buy-vs-rent-by-price.html'); expect('집값별 매수 전세 글 첫 문단 경계', (await page.textContent('main')).replace(/\s+/g, ' ').includes('5억원 집은 집값이 해마다 2.00%, 8억원 집은 2.27%, 12억원 집은 2.64% 올라야'), true); }
  await fresh('acquisition-tax.html'); for (const [p, want] of [['500000000', '5,500,000'], ['800000000', '20,504,000'], ['1200000000', '39,600,000']]) await acq(`집값별 매수 전세 글 취득세 ${p}`, p, 'one', false, false, want);
  for (const [deal, p, want] of [['sale', '500000000', '2,000,000'], ['sale', '800000000', '3,200,000'], ['sale', '1200000000', '7,200,000'], ['jeonse', '300000000', '900,000'], ['jeonse', '500000000', '1,500,000'], ['jeonse', '700000000', '2,800,000']]) {
    await fresh('fee.html'); await radio('kind', 'house'); await radio('deal', deal); await type('price', p); expect(`집값별 매수 전세 글 중개보수 ${deal} ${p}`, await get('out-fee'), want);
  }
  // 주 40시간을 넘으면 연장 시간(5인 이상 1.5배)도 넣는다 — 하루 8시간·주 6일: 209 + 35×1.5 = 261.5시간 (2026-11 Codex 지적)
  await fresh('hourly-wage.html'); await setChk('holiday', true); await setChk('big', true); await type('daily', '8'); await type('days', '6'); await type('monthlyPay', '3000000');
  expect('월급→시급 연장 포함 시간', await get('out-rev-hours'), '261.5'); expect('월급→시급 연장 포함 최저임금 월급', await get('out-min-monthly'), '2,798,050'); expect('월급→시급 연장 포함 시급', await get('out-rev-wage'), '11,472');
  await setChk('big', false); expect('월급→시급 5인 미만 시간', await get('out-rev-hours'), '244'); expect('월급→시급 5인 미만 최저임금 월급', await get('out-min-monthly'), '2,610,800');
  // 안내 글마다 「같은 주제의 안내 글」 3편(청약처럼 글이 넷이면 나머지 셋). 모든 글이 다른 글 3편 이상에서 링크를 받는다 (2026-11)
  { const inbound = {}; const guidePages = PAGES.filter(f => f.startsWith('guide-'));
    for (const f of guidePages) { const links = [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<section class="card related topic-guides"[\s\S]*?<\/section>/g)].flatMap(m => [...m[0].matchAll(/class="tool-card" href="([^"]+)"/g)].map(x => x[1]));
      if (links.length !== 3 || links.includes(f)) { fails++; console.log(`FAIL ${f} 같은 주제의 안내 글 ${links.length}편`); } for (const l of links) inbound[l] = (inbound[l] || 0) + 1; }
    const few = guidePages.filter(f => (inbound[f] || 0) < 3); expect('같은 주제 링크를 3편 미만에서 받는 안내 글', few.join(',') || '없음', '없음'); }

  // ------------------------------------------------------------ 빈 입력 상태·즐겨찾기·금액 읽기 (2026-10)
  // 처음 열었을 때 음수 금액이나 '유리'·'가입 어려움' 같은 판정이 보이면 안 된다
  for (const t of TOOL_PAGES) {
    await fresh(t); const s = await get('sticky-monthly');
    if (/^[-−]/.test(s) || /유리|어려움/.test(s)) { fails++; console.log(`FAIL 빈 화면 ${t}: ${s}`); }
  }
  await fresh('salary.html'); expect('연봉 빈 화면 0원', await get('sticky-monthly'), '0원');
  await type('salary', '350000000'); expect('금액 읽기 도움말', await page.$eval('.money-hint', e => e.textContent), '3억 5,000만원');
  await page.click('.fav-btn'); expect('즐겨찾기 버튼', await page.getAttribute('.fav-btn', 'aria-pressed'), 'true');
  await page.goto(BASE + 'index.html'); expect('홈 즐겨찾기 타일', await page.$$eval('#fav-tiles .tile', t => t.map(x => x.getAttribute('href')).join(',')), 'salary.html');
  expect('홈 즐겨찾기 묶음 보임', await page.isVisible('#fav-sec'), true);
  await page.evaluate(() => localStorage.clear());
  // 홈 (2026-11): 즐겨찾기가 없으면 묶음째 숨김, 안내 글은 새 글만 보이고 나머지는 접힘(링크는 그대로), 검색하면 접힌 글도 찾음
  await page.goto(BASE + 'index.html'); expect('홈 즐겨찾기 없으면 숨김', await page.isHidden('#fav-sec'), true);
  const guideCount = PAGES.filter(f => f.startsWith('guide-')).length;
  expect('홈에 안내 글 링크 전부', await page.$$eval('main .tile[href^="guide-"]', a => new Set(a.map(x => x.getAttribute('href'))).size), guideCount);
  expect('홈 안내 글 접힘', await page.$eval('#more-guides', d => d.open), false);
  expect('홈 접힌 글은 안 보임', await page.isHidden('#more-guides .tile'), true);
  await page.fill('#q', '복비'); await page.dispatchEvent('#q', 'input');
  expect('홈 검색: 접힌 안내 글도 찾음', await page.isVisible('#more-guides .tile[href="guide-brokerage.html"]'), true);
  expect('홈 검색 중 즐겨찾기 숨김', await page.isHidden('#fav-sec'), true);
  await page.fill('#q', ''); await page.dispatchEvent('#q', 'input'); expect('홈 검색 지우면 다시 접힘', await page.$eval('#more-guides', d => d.open), false);
  await page.click('#more-guides summary'); expect('홈 「모두 보기」 펼침', await page.isVisible('#more-guides .tile[href="guide-repayment.html"]'), true);
  // 안내 글 목록 (2026-11): 주제 묶음 9개에 모든 글이 한 번씩, 맨 위는 새로 올린 글
  await page.goto(BASE + 'guides.html');
  expect('안내 글 목록 주제 묶음', await page.$$eval('.guide-topic[id^="t-"]', s => s.length), 9);
  expect('안내 글 목록: 주제 묶음에 모든 글 한 번씩', await page.$$eval('.guide-topic[id^="t-"] .tool-card', a => a.length + '/' + new Set(a.map(x => x.getAttribute('href'))).size), guideCount + '/' + guideCount);
  expect('안내 글 목록 바로가기', await page.$$eval('.guide-jump a', a => a.every(x => document.querySelector(x.getAttribute('href'))) && a.length), 9);
  // 화면 정리 (2026-11): 계산기 첫 화면·결과 막대·빈 결과·버튼, 경로, 홈 기준 띠, 안내 글 상자·차례, 목록 접기, 데스크톱 입력 카드
  expect('영어 머리말(eyebrow)이 남은 쪽', PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('class="eyebrow"')).join(',') || '없음', '없음');
  { const noCrumb = PAGES.filter(f => f !== 'index.html' && f !== '404.html' && !fs.readFileSync(path.join(ROOT, f), 'utf8').includes('<nav class="crumbs"'));
    expect('경로(홈 › 분류)가 없는 쪽', noCrumb.join(',') || '없음', '없음');
    const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const badHash = [...new Set(TOOL_PAGES.flatMap(f => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/<nav class="crumbs".*?<\/nav>/g)].flatMap(m => [...m[0].matchAll(/href="\.\/#([^"]+)"/g)].map(x => x[1]))))].filter(id => !home.includes(`id="${id}"`));
    expect('계산기 경로의 분류가 홈에 있음', badHash.join(',') || '없음', '없음'); }
  // 입력칸 정리 (2026-12-20): 입력칸 안 예시 숫자는 「예: 」(빈칸이 0이라는 뜻의 「0」은 그대로), 초기화 단추는 「지우기」,
  // 금액 읽기는 라벨 줄 오른쪽(값을 넣어도 아래 칸이 밀리지 않게), 월세 「두 매물 비교」는 결과 뒤(폰에서 결과가 입력 바로 다음)
  { const bare = [], clearName = new Set();
    for (const t of TOOL_PAGES) {
      const h = fs.readFileSync(path.join(ROOT, t), 'utf8');
      for (const m of h.matchAll(/<input\b[^>]*\bplaceholder="([^"]*)"/g)) if (/^[\d,.]+$/.test(m[1]) && !/^0[.,0]*$/.test(m[1])) bare.push(t + ':' + m[1]);
      for (const m of h.matchAll(/data-preset="clear"[^>]*>([^<]*)</g)) clearName.add(m[1].trim());
    }
    expect('입력칸 예시 숫자에 「예: 」', bare.join(',') || '모두', '모두');
    expect('초기화 단추 이름', [...clearName].join(','), '지우기'); }
  await fresh('salary.html');
  { const before = await page.evaluate(() => { const f = document.getElementById('salary').closest('.field').nextElementSibling; return f ? f.getBoundingClientRect().top - f.closest('form').getBoundingClientRect().top : null; });
    await type('salary', '50000000');
    const after = await page.evaluate(() => { const f = document.getElementById('salary').closest('.field').nextElementSibling; return f ? f.getBoundingClientRect().top - f.closest('form').getBoundingClientRect().top : null; });
    expect('금액 읽기는 라벨 줄 오른쪽', await page.$eval('#salary', e => { const h = e.closest('.field').querySelector('.label-row > label + .money-hint'); return h ? h.textContent : '없음'; }), '5,000만원');
    expect('금액을 넣어도 다음 칸이 안 밀림', before !== null && Math.abs(after - before) <= 1, true); }   // 카드가 열릴 때 올라오는 움직임(rise)·스크롤과 상관없게 폼 안에서의 위치로 잰다
  await fresh('rent.html');
  expect('월세: 결과가 두 매물 비교보다 앞', await page.evaluate(() => { const r = document.getElementById('result'), a = document.getElementById('ab-title'); return !!(r && a && (r.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)) && r.getBoundingClientRect().top < a.getBoundingClientRect().top; }), true);
  await toggle('ab-toggle');
  expect('월세: B 매물 켜기만 눌러도 비교 칸이 열림', await page.evaluate(() => !document.getElementById('ab-body').hidden), true);
  { const firstLow = [], barEarly = [];
    for (const t of TOOL_PAGES) {
      await fresh(t);
      const r = await page.evaluate(() => { const el = document.querySelector('#calc-form input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #calc-form select, #calc-form .segmented'); return { b: Math.round(el.getBoundingClientRect().bottom), ad: document.querySelector('.hero > .promo') ? 1 : 0, bar: document.getElementById('sticky-summary').classList.contains('show'), body: !!document.querySelector('.hero .hero-body') }; });
      if (r.b > 640 || r.ad) firstLow.push(t + ':' + r.b + '+' + r.ad); if (r.bar) barEarly.push(t); if (r.body) firstLow.push(t + ':hero-body');
    }
    expect('폰 첫 화면에 첫 입력칸(제목 위 배너 없이 아래 끝 640px 이내)', firstLow.join(',') || '모두', '모두');
    expect('값을 넣기 전 하단 결과 막대', barEarly.join(',') || '안 뜸', '안 뜸'); }
  await fresh('salary.html');
  expect('빈 결과: 흐리게 + 안내', await page.evaluate(() => document.getElementById('result').classList.contains('is-empty') && !document.querySelector('#result .empty-hint').hidden), true);
  expect('즐겨찾기 단추는 경로 줄에', await page.$$eval('.hero-top .fav-btn', b => b.length), 1);
  expect('계산기 설명은 입력·결과 아래로', await page.evaluate(() => { const a = document.querySelector('.calc-about'); return !!a && a.previousElementSibling.classList.contains('layout'); }), true);
  expect('폰 계산 버튼 이름', (await page.innerText('#calc-form button[type="submit"]')).trim(), '결과 보기 ↓');
  await type('salary', '50000000'); await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(400);
  expect('값을 넣으면 빈 결과 표시가 사라짐', await page.evaluate(() => document.getElementById('result').classList.contains('is-empty')), false);
  expect('값을 넣으면 하단 결과 막대', await page.evaluate(() => document.getElementById('sticky-summary').classList.contains('show')), true);
  // 폰 아래에 떠 있는 메뉴(2026-12-29, site_core.BOTTOM_NAV): 스크롤해도 그 자리, 반투명, 결과 막대가 뜨거나 글자를 넣는 동안에는 내려감, 넓은 화면에는 없음
  { const bn = () => page.evaluate(() => { const n = document.querySelector('.bottom-nav'), r = n.getBoundingClientRect(), c = getComputedStyle(n); return c.display === 'none' ? '없음' : c.visibility === 'hidden' ? '숨김' : [Math.round(innerHeight - r.bottom), Math.round(r.height)].join(' '); });
    expect('아래 메뉴: 결과 막대가 뜨면 숨김', await bn(), '숨김');
    await fresh('index.html'); const top0 = await bn(); expect('아래 메뉴: 화면 바닥에서 12px', top0.split(' ')[0], '12');
    await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' })); expect('아래 메뉴: 스크롤해도 그 자리', await bn(), top0);
    expect('아래 메뉴: 뒤가 비침', await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.bottom-nav')), a = c.backgroundColor.match(/[\/,]\s*([\d.]+)\)$/); return !!a && +a[1] < 1 && /blur/.test(c.backdropFilter); }), true);
    expect('아래 메뉴 다섯 칸', await page.$$eval('.bottom-nav .bn > li', e => e.map(x => x.textContent.trim() + ' ' + (x.firstElementChild.getAttribute('href') || '단추')).join(', ')), '홈 ./, 계산기 단추, 청약 달력 subscription-schedule.html, 매매 동향 apt-weekly.html, 내 집 마련 my-home.html');
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(100);
    expect('아래 메뉴: 맨 아래 글을 가리지 않음', await page.evaluate(() => { const f = document.querySelector('.site-footer') || document.querySelector('footer'), n = document.querySelector('.bottom-nav').getBoundingClientRect(); return Math.max(...[...f.querySelectorAll('a, p')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect().bottom)) <= n.top; }), true);
    const cur = []; for (const f of ['index.html', 'rent.html', 'subscription-schedule.html', 'subscription-results.html', 'lh-rental.html', 'apt-weekly.html', 'my-home.html', 'apt-price.html', 'guides.html', 'about.html']) { await fresh(f); cur.push(await page.$$eval('.bottom-nav [aria-current], .bottom-nav .on', e => e.map(x => x.textContent.trim()).join('+') || '-')); }
    expect('아래 메뉴: 지금 있는 곳 표시', cur.join(', '), '홈, 계산기, 청약 달력, 청약 달력, 청약 달력, 매매 동향, 내 집 마련, -, -, -');
    await fresh('rent.html'); const menu = () => page.evaluate(() => [!document.getElementById('menu-panel').hidden, document.getElementById('bottom-menu').getAttribute('aria-expanded'), document.getElementById('menu-toggle').getAttribute('aria-expanded')].join(' '));
    await page.click('#bottom-menu'); expect('아래 메뉴 「계산기」: 전체 메뉴가 열림', await menu(), 'true true true');
    expect('아래 메뉴 「계산기」: 계산기 묶음이 바로 보임', await page.evaluate(() => { const r = document.querySelector('.menu-group a').getBoundingClientRect(); return r.top > 0 && r.bottom < document.querySelector('.bottom-nav').getBoundingClientRect().top; }), true);
    await page.click('#bottom-menu'); expect('아래 메뉴 「계산기」: 다시 누르면 닫힘', await menu(), 'false false false');
    // 줄어드는 머리·돋보기 검색·아이콘 메뉴(2026-12-30). 폰에서만 줄어들고, 검색 목록은 처음 쓸 때 js/find-data.js를 받는다
    { const head = () => page.evaluate(() => { const h = document.querySelector('.site-header').getBoundingClientRect(), v = e => !!e && !!e.offsetParent; return [Math.round(h.top), Math.round(h.bottom), v(document.querySelector('.nav-find'))].join(' '); }), jump = async y => { await page.evaluate(y => scrollTo({ top: y, behavior: 'instant' }), y); await page.waitForTimeout(80); };
      const names = () => page.$$eval('.find-list > *', e => e.map(x => x.tagName === 'H2' ? '[' + x.textContent + ']' : x.tagName === 'DIV' ? [...x.querySelectorAll('.t')].slice(0, 3).map(t => t.textContent).join(',') : x.textContent).join(' '));
      await fresh('loan.html'); expect('머리: 맨 위에서는 두 줄', await head(), '0 97 false'); const y0 = await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top + scrollY); await jump(700); expect('머리: 내리면 빠른 메뉴 한 줄과 돋보기', await head(), '-52 45 true'); expect('머리가 줄어도 본문은 밀리지 않음', await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top + scrollY), y0);
      await page.click('#bottom-menu'); await page.waitForSelector('#menu-panel .ico'); const m = await page.evaluate(() => { const p = document.getElementById('menu-panel'), r = p.getBoundingClientRect(), a = [...p.querySelectorAll('.menu-group a')]; return [Math.round(r.top), Math.round(r.bottom) === innerHeight, a.every(x => x.querySelector('.ico svg')), new Set(a.slice(0, 10).map(x => Math.round(x.getBoundingClientRect().left))).size, p.scrollWidth <= p.clientWidth]; });
      expect('폰 전체 메뉴: 줄어든 머리 아래부터 화면 끝까지, 모든 칸에 아이콘, 네 칸씩', m.join(' '), '44 true true 4 true'); await page.click('.menu-tabs button:nth-child(4)'); await page.waitForTimeout(80);
      expect('메뉴 탭: 고른 묶음으로', await page.evaluate(() => { const g = document.querySelectorAll('#menu-panel .menu-group')[3].getBoundingClientRect().top - document.querySelector('.menu-tabs').getBoundingClientRect().bottom; return document.querySelector('.menu-tabs .on').textContent + ' ' + (g >= 0 && g < 20) + ' ' + Math.round(document.querySelector('.menu-tabs').getBoundingClientRect().top); }), '생활 true 44');
      await page.evaluate(() => { const p = document.getElementById('menu-panel'); p.scrollTop = p.scrollHeight; }); await page.waitForTimeout(80); expect('메뉴 탭: 끝까지 내리면 마지막 묶음', await page.textContent('.menu-tabs .on'), '서식·용어');
      await page.evaluate(() => { document.getElementById('menu-panel').scrollTop = 0; }); await page.click('.menu-find'); expect('메뉴의 「이름으로 찾기」: 검색이 열리고 메뉴는 닫힘', [await page.isVisible('.find'), await page.isVisible('#menu-panel'), await page.evaluate(() => document.activeElement.type)].join(' '), 'true false search');
      expect('검색: 처음에는 많이 찾는 쪽', await names(), '[많이 찾는 쪽] 월세 실부담,대출이자,취득세'); await page.keyboard.type('취득세'); expect('검색: 이름이 맞는 것부터 묶음별로', (await names()).startsWith('[계산기 2개] 취득세,집 살 때 필요한 현금 [표·자료, 서식 1개] 취득세율표 [안내 글 '), true); expect('검색: 찾은 수를 알림', /^검색 결과 \d+개$/.test(await page.textContent('.find-n')), true);
      await page.fill('.find input', '월세 계산기'); expect('검색: 낱말 여럿과 종류 이름', (await names()).startsWith('[계산기 '), true); await page.fill('.find input', '복비'); expect('검색: 이름에 없는 말', (await names()).includes('중개보수'), true); await page.fill('.find input', '안내글 세금'); expect('검색: 여덟 개까지 보이고 펼침', await page.$$eval('.find-list a', e => e.length), 8); await page.click('.find-more'); expect('검색: 나머지 펼침', await page.$$eval('.find-list a', e => e.length > 8) && !(await page.$('.find-more')), true);
      await page.fill('.find input', '없는말임'); expect('검색: 없으면 알림', await page.textContent('.find-n'), '맞는 쪽이 없습니다. 짧은 낱말로 바꿔 보세요.'); await page.fill('.find input', '<b>월세'); expect('검색: 넣은 글자가 태그로 풀리지 않음', await page.$$eval('.find-list b', e => e.length), 0);
      expect('검색 중에는 뒤 화면이 멈춤', await page.evaluate(() => [document.querySelector('main').closest('[inert]') !== null, getComputedStyle(document.documentElement).overflowY].join(' ')), 'true hidden'); await page.keyboard.press('Escape'); expect('검색 닫기', await page.evaluate(() => [!!document.querySelector('.find:not([hidden])'), document.querySelectorAll('[inert]').length].join(' ')), 'false 0');
      await page.click('.nav-find'); await page.fill('.find input', '연봉'); await page.keyboard.press('Enter'); await page.waitForURL(/salary\.html/); expect('검색: 엔터로 첫 결과', /salary\.html$/.test(page.url()), true);
      const bad = await page.evaluate(() => 0) || (() => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'js/find-data.js'), 'utf8').replace(/^[\s\S]*?SITE_FIND = /, '').replace(/;\s*$/, '')); return d.p.map(p => p[0]).filter((f, i, a) => !fs.existsSync(path.join(ROOT, f)) || a.indexOf(f) !== i).concat(PAGES.filter(f => /^(guide-|term-)/.test(f) && !d.p.some(p => p[0] === f)), TOOL_PAGES.filter(f => !d.p.some(p => p[0] === f))); })(); expect('검색 목록: 모든 계산기·안내 글·용어가 한 번씩', bad.join(',') || '모두', '모두');
      for (const w of [320, 360, 412, 800]) { await page.setViewportSize({ width: w, height: 700 }); await fresh('index.html'); await page.click('#bottom-menu'); await page.waitForSelector('#menu-panel .ico'); const over = await page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return [...document.querySelectorAll('#menu-panel, #menu-panel .menu-group a')].filter(e => e.scrollWidth > e.clientWidth + 1).length + (r('#menu-toggle').right > r('.header-row').right + 1 || r('.header-actions').left < r('.brand').right + 4 ? 1 : 0); }); await page.click('#find-open'); await page.fill('.find input', '취득세'); expect(`머리·메뉴·검색 넘침 없음(${w}px)`, [over, await page.evaluate(() => { const f = document.querySelector('.find'); return f.scrollWidth <= f.clientWidth; })].join(' '), '0 true'); }
      for (const w of [900, 1280, 1440]) { await page.setViewportSize({ width: w, height: 800 }); await fresh('loan.html'); await jump(700); const h = await head(); await page.click('#menu-toggle'); expect(`넓은 화면(${w}px): 머리는 그대로, 메뉴는 설명이 있는 목록`, [h.startsWith('0 '), h.endsWith('false'), await page.isVisible('.menu-tabs'), await page.isVisible('#menu-panel .menu-group small'), await page.isVisible('#find-open')].join(' '), 'true true false true true'); }
      await page.setViewportSize({ width: 390, height: 844 }); await fresh('rent.html'); }
    await page.focus('#calc-form input:not([type=checkbox]):not([type=radio])'); await page.waitForTimeout(400); expect('아래 메뉴: 글자를 넣는 동안 숨김', await bn(), '숨김');
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(400); expect('아래 메뉴: 다 넣으면 다시 보임', await bn(), top0);
    await page.setViewportSize({ width: 320, height: 568 }); await fresh('rent.html');
    expect('아래 메뉴: 320px에서도 글자가 칸 안, 누르는 높이 44px 이상', await page.$$eval('.bottom-nav .bn > li > *', e => e.every(x => x.getBoundingClientRect().height >= 44 && x.querySelector('span').getBoundingClientRect().width <= x.clientWidth)), true);
    await page.emulateMedia({ media: 'print' }); expect('아래 메뉴: 인쇄에는 없음', await bn(), '없음'); await page.emulateMedia({ media: null });
    await page.setViewportSize({ width: 900, height: 800 }); expect('아래 메뉴: 넓은 화면에는 없음', await bn(), '없음'); }
  await page.setViewportSize({ width: 1280, height: 900 }); await fresh('salary.html'); await type('salary', '50000000'); await page.waitForTimeout(150);
  expect('데스크톱 계산 버튼 이름', (await page.innerText('#calc-form button[type="submit"]')).trim(), '실수령액 계산');
  expect('데스크톱: 결과 쪽이 길면 입력 카드가 따라옴', await page.evaluate(() => document.querySelector('main .layout').classList.contains('stick-left')), true);
  await fresh('rent.html');
  expect('데스크톱 월세: 두 매물 비교는 입력 카드 아래 같은 열', await page.evaluate(() => { const l = document.querySelector('main .layout.has-aside'); if (!l) return '없음';
    const a = l.firstElementChild.getBoundingClientRect(), b = l.querySelector('.layout-aside').getBoundingClientRect(), c = l.querySelector('.col-sticky').getBoundingClientRect();
    return Math.abs(a.left - b.left) < 2 && b.top >= a.bottom - 1 && c.left > a.right; }), true);
  await page.setViewportSize({ width: 390, height: 844 });
  // 홈 검색창 아래 바로가기 네 칸(2026-12-31, site_core.HOME_GO)
  for (const w of [320, 360, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await fresh('index.html'); expect(`홈 바로가기 ${w}px: 네 칸 한 줄, 글자가 칸 안, 높이 44px 이상, 첫 화면 안`, await page.$$eval('#home-go a', e => [e.map(x => x.textContent.trim() + ' ' + x.getAttribute('href')).join(', '), new Set(e.map(x => x.getBoundingClientRect().top)).size, e.every(x => { const r = x.getBoundingClientRect(), t = x.lastElementChild.getBoundingClientRect(); return t.left >= r.left + 1 && t.right <= r.right - 1 && r.height >= 44 && r.bottom < innerHeight - 76; })].join(' | ')), '실거래가 apt-price.html, 매매 동향 apt-weekly.html, 내 집 마련 my-home.html, 공공 사이트 #c-links | 1 | true'); }
  await page.setViewportSize({ width: 390, height: 844 }); await fresh('index.html'); await page.click('#home-go a[href="#c-links"]'); expect('홈 바로가기 「공공 사이트」: 링크 묶음으로 내려감', await page.waitForFunction(() => { const t = document.getElementById('c-links').getBoundingClientRect().top; return t > 40 && t < 200; }, null, { timeout: 5000 }).then(() => true, () => false), true);
  // 홈 「지금 적용 중인 기준」은 계산기와 같은 값
  await page.goto(BASE + 'index.html'); const facts = await page.$$eval('.fact', a => a.map(x => [x.getAttribute('href'), x.querySelector('.v').textContent, x.querySelector('.s').textContent, [...x.querySelectorAll('.s')].slice(1).map(s => s.textContent).join('')]));
  expect('홈 기준 띠 4칸', facts.length, 4);
  for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); expect(`홈 기준금리 칸의 「추이 보기」 ${w}px: 글자와 겹치지 않고 누르는 높이 44px`, await page.evaluate(() => { const g = document.querySelector('.fact-w .fact-go'), b = g.getBoundingClientRect(), c = document.querySelector('.fact-w').getBoundingClientRect();
    const hit = [...document.querySelectorAll('.fact-w .fact > span')].some(s => { const r = document.createRange(); r.selectNodeContents(s); return [...r.getClientRects()].some(t => t.left < b.right && b.left < t.right && t.top + 2 < b.bottom && b.top < t.bottom - 2); });
    return [hit, b.left >= c.left && b.right <= c.right && b.top >= c.top && b.bottom <= c.bottom, b.height + 20 >= 44].join(' '); }), 'false true true'); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('.fact-w .fact-go'); expect('홈 「추이 보기」를 누르면 금리 그래프로', [page.url().split('/').pop(), await page.waitForFunction(() => { const t = document.getElementById('rt-t').getBoundingClientRect().top; return t > 50 && t < 200; }, null, { timeout: 5000 }).then(() => true, () => false), await page.isVisible('#rt-plot')].join(' '), 'bank-rates.html#rt-t true true');
  await page.goto(BASE + 'index.html');
  // 홈 첫 화면(2027-01-01 운영자 결정): 검색창 → (즐겨찾기) → 계산기 여섯 → 바로가기 넷 → 지금 적용 중인 기준 → 새로 나온 기능 → 분양·청약 일정(자료가 있을 때) → 지금 읽을 글 → 내 집 마련 → 제철 묶음.
  // 검색하면 결과 수를 알리고 기준·원칙 묶음을 숨긴다
  expect('홈 기준 띠가 검색창·계산기·바로가기 바로 아래', await page.evaluate(() => { let e = document.querySelector('.tool-search-wrap').nextElementSibling;
    while (e && /^(tile-count|fav-sec|calc-go|home-go)$/.test(e.id)) e = e.nextElementSibling; return !!e && e.id === 'facts-sec'; }), true);
  expect('홈 묶음 순서', await page.$$eval('.tool-search-wrap, #fav-sec, #calc-go, #home-go, #facts-sec, #news, #sch-home, #reads, #my-home-sec', e => e.map(x => x.id || '검색').join(' ').replace('sch-home ', '')), '검색 fav-sec calc-go home-go facts-sec news reads my-home-sec');
  // 검색창 아래 계산기 여섯: 폰은 두 줄, 넓은 화면은 한 줄, 누르는 높이 44px, 첫 화면 안. 즐겨찾기가 있으면 그보다 위에 온다
  for (const [w, h, rows] of [[320, 568, 2], [360, 800, 2], [390, 844, 2], [500, 900, 2], [1280, 650, 1], [1440, 900, 1]]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => scrollTo(0, 0));
    expect(`홈 계산기 여섯 ${w}px`, await page.$$eval('#calc-go a', a => { const r = a.map(x => x.getBoundingClientRect()); return [a.map(x => x.textContent).join(), new Set(r.map(q => q.top)).size, r.every(q => q.height >= 44 && q.bottom <= innerHeight), a.every(x => x.scrollWidth <= x.clientWidth), document.documentElement.scrollWidth <= innerWidth].join(' '); }), `월세,중개보수(복비),취득세,대출이자,연봉,양도세 ${rows} true true true`); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => localStorage.setItem('jipcalc:favs', '["rent.html"]')); await page.goto(BASE + 'index.html');
  expect('홈 즐겨찾기가 검색창 바로 아래, 계산기 여섯 위', await page.evaluate(() => { const g = s => document.querySelector(s).getBoundingClientRect(); return g('#fav-sec').top >= g('.tool-search-wrap').bottom && g('#fav-sec').bottom <= g('#calc-go').top && g('#fav-sec').top < 460; }), true);
  await page.evaluate(() => localStorage.removeItem('jipcalc:favs')); await page.goto(BASE + 'index.html');
  // 새로 나온 기능(2026-12-30): 올린 지 14일이 지난 쪽은 빠지고, 다 지나면 줄째 숨는다. 검색 중에도 숨는다. 자료가 빈 쪽(검색 제외)은 넣지 않는다
  { const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), nav = src.match(/<nav class="news"[\s\S]*?<\/nav>/)[0], fs_ = [...nav.matchAll(/href="([^"]+)" data-pub="([^"]+)"/g)];
    expect('새로 나온 기능: 있는 쪽이고 자료가 빈 쪽은 없음', [fs_.length > 0, fs_.every(m => PAGES.includes(m[1]) && !/name="robots" content="noindex/.test(fs.readFileSync(path.join(ROOT, m[1]), 'utf8'))), fs_.every(m => /^\d{4}-\d\d-\d\d$/.test(m[2]))].join(' '), 'true true true');
    const shown = () => page.evaluate(() => { const n = document.getElementById('news'); return n.offsetParent ? [...n.querySelectorAll('a')].filter(a => a.offsetParent).map(a => a.textContent).join('|') : '숨김'; });
    const fake = src.replace(/(<div class="news-l">)[\s\S]*?(<\/div>)/, '$1<a href="loan.html" data-pub="2026-09-08">열사흘</a><a href="fee.html" data-pub="2026-09-07">열나흘</a><a href="rent.html" data-pub="2026-09-20">어제</a>$2'), U = '**/index.html*';
    const put = async h => { await page.unroute(U).catch(() => {}); await page.route(U, x => x.fulfill({ contentType: 'text/html; charset=utf-8', body: h })); await page.goto(BASE + 'index.html'); };
    await put(fake); const a = await shown(); await page.fill('#q', '취득세'); const b = await shown(); await page.fill('#q', ''); expect('새로 나온 기능: 14일 지난 쪽은 빼고, 검색 중에는 숨김', [a, b, await shown()].join(' / '), '열사흘|어제 / 숨김 / 열사흘|어제');
    await put(fake.replace(/data-pub="2026-09-\d\d"/g, 'data-pub="2026-08-01"')); await page.fill('#q', '취득세'); await page.fill('#q', ''); expect('새로 나온 기능: 다 지나면 줄째 숨김', await shown(), '숨김');
    await put(src.replace(/(<div class="news-l">)[\s\S]*?(<\/div>)/, '$1' + ['월세 시세', '우리 동네 한눈에', '빌라 실거래가', '오피스텔 실거래가', '공매 주택 일정', '은행 금리 추이', '자동차세 연납'].map(t => `<a href="loan.html" data-pub="2026-09-20">${t}</a>`).join('') + '$2'));
    const fit = []; for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); fit.push(await page.evaluate(() => { const l = document.querySelector('.news-l'); return [document.documentElement.scrollWidth <= innerWidth, innerWidth < 900 || l.scrollWidth <= l.clientWidth + 1, [...l.children].every(a => a.getBoundingClientRect().height + 10 >= 44)].join(' '); })); }
    expect('새로 나온 기능 일곱 개: 화면이 옆으로 밀리지 않고 넓은 화면에서는 잘리지 않음', fit.join(', '), 'true true true, true true true, true true true');
    await page.unroute(U); await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + 'index.html'); }
  expect('홈 기준 띠 높이(폰 160px 이하)', await page.$eval('.facts', e => e.getBoundingClientRect().height <= 160), true);
  { const st = () => page.evaluate(() => [document.querySelector('.reads').offsetParent !== null, document.querySelector('[data-fold="reads"] .w').textContent, document.querySelector('[data-fold="reads"]').getAttribute('aria-expanded')].join(' '));
    expect('홈 지금 읽을 글 처음엔 펼침', await st(), 'true 접기 true'); await page.click('[data-fold="reads"]'); expect('홈 지금 읽을 글 접기', await st(), 'false 펼치기 false');
    await page.goto(BASE + 'index.html'); expect('홈 다시 열어도 접혀 있음', await st(), 'false 펼치기 false');
    await page.fill('#q', '양도'); await page.fill('#q', ''); expect('홈 검색 뒤에도 접힌 채', [await page.isVisible('#reads-title'), await st()].join(' '), 'true false 펼치기 false');
    await page.click('[data-fold="reads"]'); await page.goto(BASE + 'index.html'); expect('홈 다시 펼치면 기억도 지움', [await st(), await page.evaluate(() => !localStorage.getItem('jipcalc:fold'))].join(' '), 'true 접기 true true'); }
  expect('홈 제철 묶음은 4개만 보이고 나머지는 접힘', await page.$$eval('.season-sec', s => s.every(x => x.querySelector(':scope > .tiles').children.length <= 4)), true);
  await page.fill('#q', '양도');
  expect('홈 검색 결과 수', /^검색 결과 \d+개$/.test(await page.textContent('#tile-count')), true);
  expect('홈 검색 중 기준 띠·원칙 숨김', await page.evaluate(() => [document.getElementById('facts-sec'), document.getElementById('home-go'), document.getElementById('calc-go'), document.getElementById('principles')].every(e => e.hidden && !e.offsetParent)), true);
  await page.fill('#q', 'ㅋㅋㅋ'); expect('홈 검색 결과 없음 안내', (await page.textContent('#tile-count')).startsWith('찾는 계산기가 없습니다'), true);
  await page.fill('#q', ''); expect('홈 검색 지우면 결과 수·기준 띠 되돌림', await page.evaluate(() => document.getElementById('tile-count').textContent === '' && !document.getElementById('facts-sec').hidden), true);
  // 금액 칸(2027-01-01): 단위를 붙여 쓴 금액을 읽고, 칸을 떠나면 숫자로 바꾼다. 한 글자씩 쳐도 같아야 한다
  { await fresh('acquisition-tax.html'); const got = [];
    for (const v of ['7억', '5억 2000만', '3500만', '5억2천', '3천5백만', '1.5억', '천만원', '칠억', '7억5000만원', '1조 2억', '1억 2,000원', '700000000', '1.5', '가나다']) { await page.fill('#price', ''); await page.focus('#price'); for (const c of v) await page.keyboard.insertText(c); const live = await page.evaluate(() => Site.parseMoney(document.getElementById('price').value)); await page.keyboard.press('Tab'); got.push(v + '=' + await page.inputValue('#price') + (live === await page.evaluate(() => Site.parseMoney(document.getElementById('price').value)) ? '' : '(치는 중 ' + live + ')')); }
    expect('금액: 단위를 붙여 쓴 말', got.join(' | '), '7억=700,000,000 | 5억 2000만=520,000,000 | 3500만=35,000,000 | 5억2천=520,000,000 | 3천5백만=35,000,000 | 1.5억=150,000,000 | 천만원=10,000,000 | 칠억=700,000,000 | 7억5000만원=750,000,000 | 1조 2억=1,000,200,000,000 | 1억 2,000원=100,002,000 | 700000000=700,000,000 | 1.5=1 | 가나다=0');
    await page.fill('#price', ''); await page.focus('#price'); await page.keyboard.insertText('7억'); expect('금액 「7억」: 떠나기 전에도 계산과 읽기', [await get('out-total'), await page.$eval('.money-hint', e => e.textContent)].join(' '), '12,859,000 7억원');
    await page.keyboard.press('Enter'); expect('금액 「7억」: 엔터로도 숫자로', await page.inputValue('#price'), '700,000,000');
    for (const n of ['지우기', '+1억', '+1억', '+1,000만', '+100만']) await page.locator('.add-row button', { hasText: n }).first().click();
    expect('금액 더하기', [await page.inputValue('#price'), await get('out-total')].join(' '), '211,000,000 2,321,000'); await page.locator('.add-row button', { hasText: '지우기' }).click(); expect('금액 칸 지우기', await page.inputValue('#price'), '');
    // 더하기 단추: 금액 칸이 있는 계산기마다, 다섯 칸이 넘으면 주요 칸에만. 좁은 칸에서도 글자가 잘리지 않고 누르는 높이 44px
    const miss = [], cut = [];
    for (const t of TOOL_PAGES) { const h = fs.readFileSync(path.join(ROOT, t), 'utf8'), f = h.slice(h.indexOf('id="calc-form"')).split('</form>')[0], m = (f.match(/ data-money/g) || []).length, a = (f.match(/class="add-row"/g) || []).length; if (m < 5 ? a !== m : !(a > 0 && a <= 5)) miss.push(`${t} ${a}/${m}`); }
    expect('더하기 단추가 있는 칸', miss.join(), '');
    for (const w of [320, 360, 390, 500, 700, 1280, 1440]) { await page.setViewportSize({ width: w, height: 844 }); for (const t of ['rent.html', 'capital-gains-tax.html', 'my-home.html', 'apartment-multiple.html', 'yield.html', 'severance.html', 'hourly-wage.html', 'rent-tax-credit.html']) { await page.goto(BASE + t); const r = await page.$$eval('.add-row button', b => b.filter(x => x.offsetParent && (x.scrollWidth > x.clientWidth || x.getBoundingClientRect().height < 44)).length + (document.documentElement.scrollWidth > innerWidth ? 100 : 0)); if (r) cut.push(`${t} ${w} ${r}`); } }
    expect('더하기 단추 글자·높이', cut.join(), '');
    // 넓은 화면 결과 막대: 결과 숫자가 안 보일 때만, 입력 카드가 화면에 있을 때만. 값을 넣기 전에는 뜨지 않는다
    for (const [w, h] of [[1280, 650], [1440, 900]]) { await page.setViewportSize({ width: w, height: h }); await fresh('rent.html'); await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
      const bar = async y => { await page.evaluate(v => scrollTo(0, typeof v === 'number' ? v : document.querySelector(v).getBoundingClientRect().top + scrollY - innerHeight / 2), y); await page.waitForTimeout(450); return page.$eval('#sticky-summary', e => getComputedStyle(e).visibility === 'visible'); };
      const a = [await bar('#jeonseRate')]; await page.click('.chip[data-preset]'); a.push(await bar(0), await bar('#jeonseRate'));
      expect(`월세 ${w}px 결과 막대: 값 넣기 전 / 맨 위 / 전세 칸`, a.join(' '), 'false false true');
      expect(`월세 ${w}px 결과 막대 자리와 값`, await page.evaluate(() => { const b = document.getElementById('sticky-summary').getBoundingClientRect(), c = document.querySelector('.layout > .col-sticky').getBoundingClientRect(); return [Math.round(b.left) === Math.round(c.left), Math.round(b.width) === Math.round(c.width), b.bottom <= innerHeight, document.getElementById('sticky-monthly').textContent === document.getElementById('out-monthly').textContent + '원'].join(' '); }), 'true true true true');
      expect(`월세 ${w}px 설명을 읽을 때는 막대 없음`, await bar('#faq-title'), false); }
    // 모든 계산기: 입력칸을 하나씩 화면 가운데에 두었을 때 결과 숫자나 막대 가운데 하나는 보인다
    await page.setViewportSize({ width: 1280, height: 650 }); const lost = [];
    for (const t of TOOL_PAGES) { await page.goto(BASE + t); await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' }); const c = await page.$('.chip[data-preset]:not([data-preset="clear"])'); if (!c) continue; await c.click();
      const r = await page.evaluate(async () => { const out = [], big = document.querySelector('#result .result-big') || document.getElementById('result'), bar = document.getElementById('sticky-summary'), top = () => document.querySelector('.site-header').getBoundingClientRect().bottom;
        for (const e of [...document.querySelectorAll('#calc-form input:not([type=radio]):not([type=checkbox]), #calc-form select')].filter(x => x.offsetParent)) { e.scrollIntoView({ block: 'center' }); const ok = () => { const q = big.getBoundingClientRect(); return (q.top >= top() - 1 && q.bottom <= innerHeight + 1) || bar.classList.contains('show-wide'); }; for (let k = 0; k < 12 && !ok(); k++) await new Promise(f => setTimeout(f, 25)); if (!ok()) out.push(e.id); } return out.join('+'); }); if (r) lost.push(t + ' ' + r); }
    expect('넓은 화면: 입력하는 동안 결과 숫자나 막대가 보임', lost.join(', '), ''); await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + 'index.html'); }
  // 홈 광고 배너(쿠팡 파트너스): 쪽에 하나(#promo). 폰은 메뉴 바로 아래·제목 위(2026-12-29 운영자 요청), 넓은 화면은 제목 오른쪽. 「광고」 표시·대가성 문구·링크 속성·그림,
  // 검색 중 숨김, 기간(data-until)이 지나면 숨김
  if (await page.$('#promo')) {
    expect('홈 배너는 맨 위와 가운데 둘', await page.$$eval('.promo', ps => ps.map(p => p.id).join(' ')), 'promo promo-mid');
    for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); expect(`홈 가운데 배너 ${w}px: 읽을 글 아래·내 집 마련 바로 위, 칸 폭 같음`, await page.evaluate(() => { const g = e => e.getBoundingClientRect(), m = document.getElementById('promo-mid'), n = m.nextElementSibling, b = g(m), r = g(document.getElementById('reads')), i = g(m.querySelector('img')); return [n.querySelector('h2').textContent, r.bottom <= b.top, b.bottom <= g(n).top, Math.round(b.width) === Math.round(r.width), i.width > 270 && i.width <= 320, document.documentElement.scrollWidth <= innerWidth].join(' '); }), '내 집 마련 true true true true true'); }
    await page.setViewportSize({ width: 390, height: 844 });
    expect('홈 가운데 배너 링크·기한·「광고」', await page.$eval('#promo-mid', p => [p.querySelector('a').href, p.querySelector('a').rel, p.dataset.until, p.querySelector('.promo-label').textContent.trim(), !!p.querySelector('.promo-note')].join(' | ')), 'https://link.coupang.com/a/jSHKSLvhfg | sponsored noopener | 2027-01-03 | 광고 · 1월 3일까지, 할인율은 품목마다 다름 | true');
    expect('폰: 배너가 메뉴 아래·제목 위, 첫 화면 안', await page.evaluate(() => { scrollTo(0, 0); const b = document.getElementById('promo').getBoundingClientRect(), k = document.querySelector('.tile-hero .kicker').getBoundingClientRect(), n = document.querySelector('.site-header').getBoundingClientRect(); return b.width > 300 && b.top >= n.bottom && b.bottom <= k.top && b.height <= 120; }), true);
    expect('홈 배너 「광고」 표시', (await page.textContent('#promo .promo-label')).trim(), '광고');
    expect('홈 배너 대가성 문구', (await page.textContent('#promo .promo-note')).trim(), '이 배너는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.');
    expect('홈 배너 링크', await page.getAttribute('#promo a', 'href'), 'https://link.coupang.com/a/jPfXXaxfiu');
    expect('홈 배너 링크 속성', [await page.getAttribute('#promo a', 'target'), await page.getAttribute('#promo a', 'rel')].join(' '), '_blank sponsored noopener');
    await page.locator('#promo img').scrollIntoViewIfNeeded(); await page.waitForFunction(() => document.querySelector('#promo img').complete);
    expect('홈 배너 그림 불러옴', await page.$eval('#promo img', i => i.naturalWidth), 705);
    await page.setViewportSize({ width: 320, height: 700 }); expect('좁은 폰: 배너 누르는 높이 44px 이상', await page.$eval('#promo a', a => a.getBoundingClientRect().height >= 44), true); await page.setViewportSize({ width: 390, height: 844 });
    await page.fill('#q', '양도'); expect('홈 검색 중 배너 숨김', await page.$$eval('.promo', ps => ps.every(p => p.hidden)), true); await page.fill('#q', ''); expect('홈 검색 지우면 배너 되돌림', await page.isVisible('#promo'), true);
    const promoImg = await page.getAttribute('#promo img', 'src');
    await page.route('**/' + promoImg, r => r.abort()); await page.goto(BASE + 'index.html'); await page.evaluate(() => document.getElementById('promo').scrollIntoView());
    expect('홈 배너 그림을 못 불러오면 배너째 숨김', await page.waitForFunction(() => document.getElementById('promo').hidden, null, { timeout: 5000 }).then(() => true, () => false), true);
    await page.fill('#q', '양도'); await page.fill('#q', ''); expect('홈 배너 그림 실패 뒤 검색을 지워도 숨김', await page.isVisible('#promo'), false);
    await page.unroute('**/' + promoImg);
    await page.setViewportSize({ width: 1280, height: 900 }); await page.goto(BASE + 'index.html');
    expect('넓은 화면: 머리 배너 보임', await page.isVisible('#promo'), true);
    expect('넓은 화면: 머리 배너가 제목 오른쪽·검색창 위', await page.evaluate(() => { const b = document.getElementById('promo').getBoundingClientRect(), h = document.querySelector('.tile-hero h1').getBoundingClientRect(), q = document.querySelector('.tool-search-wrap').getBoundingClientRect();
      return b.left > h.right && b.bottom <= q.top && Math.round(b.width) === 400; }), true);
    await page.waitForFunction(() => document.querySelector('#promo img').complete); expect('넓은 화면: 머리 배너 그림 불러옴', await page.$eval('#promo img', i => i.naturalWidth), 705);
    expect('넓은 화면: 기준 띠 한 줄 네 칸, 높이 80px 이하', await page.evaluate(() => { const f = [...document.querySelectorAll('.fact')].map(e => e.getBoundingClientRect()); return f.every(r => r.top === f[0].top && r.height <= 80); }), true);
    await page.setViewportSize({ width: 390, height: 844 });
    // 기한(data-until)이 있으면 그날까지만, 비어 있으면(상시 배너) 해가 바뀌어도 보인다. 상시 배너일 때는 기한을 끼워 넣은 쪽으로 숨기는 동작을 시험한다
    const realUntil = await page.getAttribute('#promo', 'data-until'), until = realUntil || '2027-03-31', [y, mo, d] = until.split('-').map(Number);
    if (!realUntil) { await ctx.clock.setFixedTime(new Date(2028, 0, 2, 9, 0, 0)); await page.goto(BASE + 'index.html'); expect('홈 배너 기한 없으면 2028년에도 보임', await page.isVisible('#promo'), true); }
    const withUntil = r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, path.basename(new URL(r.request().url()).pathname)), 'utf8').replace(/data-until=""([^>]*)>/g, `data-until="${until}"$1>`) });
    if (!realUntil) await page.route(/\.html$/, withUntil);
    await ctx.clock.setFixedTime(new Date(y, mo - 1, d, 23, 0, 0)); await page.goto(BASE + 'index.html'); expect(`홈 배너 마지막 날(${until}) 보임`, await page.isVisible('#promo'), true);
    await ctx.clock.setFixedTime(new Date(y, mo - 1, d + 1, 9, 0, 0)); await page.goto(BASE + 'index.html'); expect('홈 배너 기간 지나면 숨김', await page.$$eval('.promo', ps => ps.every(p => p.hidden)), true);
    await page.fill('#q', '양도'); await page.fill('#q', ''); expect('홈 배너 기간 지나면 검색을 지워도 숨김', await page.$$eval('.promo', ps => ps.every(p => p.hidden)), true);
    await page.setViewportSize({ width: 1280, height: 900 }); expect('넓은 화면: 기간 지나면 머리가 원래 한 단', await page.evaluate(() => getComputedStyle(document.querySelector('.tile-hero')).display), 'block');
    await page.setViewportSize({ width: 390, height: 844 }); await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    // 옆 배너(2026-12-30부터 행사 그림 배너 site_core.PROMO_SIDE): 홈을 뺀 계산기·안내 글·표·서식·용어·참고 자료. 폰은 결과·본문 아래이고 제목 아래에 수수료 문구 한 줄(2027-01-01), 넓은 화면은 제목 오른쪽.
    // 누르기 전에는 쿠팡에 아무것도 묻지 않고, 좁은 폰에서도 칸을 넘지 않으며, 넓은 화면에서 제목·즐겨찾기 단추와 겹치지 않는다. 행사가 끝난 다음 날부터는 상시 배너(#promo-next)로 바뀐다
    { const G = 'guide-mortgage-interest-deduction.html'; let asked = []; const CP = /coupang\.com/;
      await page.route(CP, r => { asked.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: '<body style="margin:0;background:#cde">AD</body>' }); });
      const settle = async () => { await page.waitForFunction(() => document.querySelector('#promo img').complete); await page.waitForTimeout(150); };
      for (const [f, w] of [[G, 320], [G, 900], [G, 1280], ['year-end-tax.html', 320], ['year-end-tax.html', 390], ['year-end-tax.html', 1280], ['table-acquisition-tax.html', 390], ['table-acquisition-tax.html', 900],
        ['form-rent-receipt.html', 1280], ['term-dsr.html', 360], ['term-dsr.html', 1280], ['policy.html', 1280]]) {
        await page.goto('about:blank'); await page.setViewportSize({ width: w, height: 800 }); asked = []; await page.goto(BASE + f); await page.evaluate(() => scrollTo(0, 0)); await settle();
        expect(`${f} ${w}px 배너: 쿠팡에 묻는 횟수·자리`, [asked.length, await page.evaluate(() => { const b = document.getElementById('promo').getBoundingClientRect(), h = document.querySelector('main h1').getBoundingClientRect(); const c = (document.querySelector('.related-guides') || document.querySelector('.article .card, .hero ~ .card, .hero ~ .layout')).getBoundingClientRect(), n = !!document.querySelector('.promo-top-note').offsetParent; return (b.left >= h.right && b.top < h.bottom ? '오른쪽' : b.top >= c.bottom ? '아래' : '겹침') + (n ? ' 문구' : ''); })].join(' '), '0 ' + (w < 900 ? '아래 문구' : '오른쪽'));
        expect(`${f} ${w}px 배너가 칸 안에 다 보임`, await page.evaluate(() => { const p = document.getElementById('promo'), i = p.querySelector('img'), f = i.getBoundingClientRect(), b = p.getBoundingClientRect(), l = p.querySelector('.promo-label').getBoundingClientRect();
          return i.naturalWidth === 640 && f.width > 280 && f.right <= b.right + .5 && Math.abs(f.width / f.height - 640 / 280) < .03 && l.height < 24 && document.documentElement.scrollWidth <= innerWidth; }), true);
      }
      expect('행사 배너 링크·속성·기한', await page.$eval('#promo a', a => [a.href, a.target, a.rel, a.closest('.promo').dataset.until, !!a.querySelector('img').alt].join(' ')), 'https://link.coupang.com/a/jSHKSLvhfg _blank sponsored noopener 2027-01-03 true');
      expect('행사 배너 「광고」·행사 조건·대가성 문구', [(await page.textContent('#promo .promo-label')).trim(), (await page.textContent('#promo .promo-note')).trim()].join(' | '), '광고 · 1월 3일까지, 할인율은 품목마다 다름 | 이 배너는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.');
      for (const [day, want] of [[3, true], [4, false]]) { await ctx.clock.setFixedTime(new Date(2027, 0, day, day === 3 ? 23 : 0, 5, 0)); await page.goto(BASE + 'loan.html'); expect(`행사 배너 1월 ${day}일 ${want ? '보임' : '숨김'}`, await page.isVisible('#promo'), want); expect(`상시 배너 1월 ${day}일`, await page.isVisible('#promo-next'), !want); }
      for (const [f, w] of [['loan.html', 320], ['loan.html', 390], ['loan.html', 1280], [G, 390], [G, 1280], ['term-dsr.html', 900]]) { await page.setViewportSize({ width: w, height: 800 }); await page.goto(BASE + f); await page.evaluate(() => scrollTo(0, 0)); await page.waitForFunction(() => document.querySelector('#promo-next img').complete);
        expect(`${f} ${w}px 1월 4일부터 상시 배너 하나, 행사 문구 없음`, await page.evaluate(() => { const v = [...document.querySelectorAll('.promo')].filter(p => p.offsetParent), p = v[0], b = p.getBoundingClientRect(), h = document.querySelector('main h1').getBoundingClientRect(), he = document.querySelector('.hero').getBoundingClientRect(), a = p.querySelector('a');
          return [v.length, a.href, a.getBoundingClientRect().height >= 44 || innerWidth >= 900, p.querySelector('img').naturalWidth, /1월 3일|빅세일/.test(document.querySelector('main').innerText), innerWidth < 900 ? b.top > he.bottom : b.left >= h.right && b.bottom <= he.bottom, !!document.querySelector('.promo-top-note').offsetParent === innerWidth < 900, document.documentElement.scrollWidth <= innerWidth].join(' '); }), '1 https://link.coupang.com/a/jPfXXaxfiu true 705 false true true true'); }
      await page.setViewportSize({ width: 390, height: 844 }); await page.route('**/img/coupang-today.jpg', r => r.abort()); await page.goto(BASE + 'loan.html'); expect('배너가 안 보이면 제목 아래 수수료 문구도 숨김', await page.waitForFunction(() => document.getElementById('promo-next').hidden && !document.querySelector('.promo-top-note').offsetParent, null, { timeout: 5000 }).then(() => true, () => false), true); await page.unroute('**/img/coupang-today.jpg');
      await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
      const hit = []; for (const w of [900, 1440]) for (const f of ['renewal.html', 'tax-calendar.html', 'commercial-rent.html', 'rent.html', 'glossary.html', 'term-choeuseonbyeonje.html', 'subscription-schedule.html', 'guide-minimum-wage-2027.html', 'guide-apartment-multiple.html', G]) {
        await page.setViewportSize({ width: w, height: 800 }); await page.goto(BASE + f);
        const bad = await page.evaluate(() => { const t = document.getElementById('promo'), a = t.getBoundingClientRect(), he = document.querySelector('main .hero'), h = he.getBoundingClientRect();
          const over = [...he.querySelectorAll('h1, .hero-sub, .hero-body, .lead, .meta, .crumbs, .fav-btn')].filter(e => { const q = e.getBoundingClientRect(); return q.right > a.left + 1 && q.left < a.right - 1 && q.bottom > a.top && q.top < a.bottom; }).map(e => e.className || e.tagName);
          return over.concat(a.width !== 320 || a.bottom > h.bottom || Math.abs(a.right - h.right) > (he.querySelector('.fav-btn') ? 121 : 1) ? ['머리 밖'] : [], [...document.querySelectorAll('.article > :not(.hero, .promo)')].some(e => e.getBoundingClientRect().width > 720) ? ['본문 폭'] : []).join(','); }); if (bad) hit.push(`${f} ${w} ${bad}`); }
      expect('머리 오른쪽 배너가 제목·즐겨찾기와 겹치지 않음', hit.join(' / '), '');
      // 즐겨찾기 단추는 스크립트가 늦게 붙인다. 단추를 떼어도 제목 폭·머리 높이·배너 자리가 같아야 화면이 밀리지 않는다(2026-12-29)
      const calcs = PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('id="calc-form"')), moved = [];
      expect('즐겨찾기 자리를 비워 둔 쪽 = 계산기', PAGES.filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('class="hero-top has-fav"')).join(), calcs.join());
      for (const w of [390, 900, 1280]) { await page.setViewportSize({ width: w, height: 800 }); for (const f of calcs) { await page.goto(BASE + f); const r = await page.evaluate(() => { const b = document.querySelector('.fav-btn'), m = () => ['main h1', 'main .hero', '#promo'].map(s => { const q = document.querySelector(s).getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(Math.round).join(); }).join('|'), a = m(); if (!b) return '단추 없음'; b.remove(); return a === m() ? '' : '밀림'; }); if (r) moved.push(`${f} ${w} ${r}`); } }
      expect('즐겨찾기 단추가 붙어도 제목·배너가 밀리지 않음', moved.join(' / '), '');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('about:blank'); asked = []; await page.goto(BASE + 'index.html'); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(800); expect('홈은 쿠팡에 묻지 않음', asked.length, 0);
      await page.goto(BASE + 'form-rent-receipt.html'); await page.emulateMedia({ media: 'print' }); expect('인쇄에는 배너가 없음', await page.$$eval('.promo', ps => ps.every(p => getComputedStyle(p).display === 'none')), true); await page.emulateMedia({ media: null });
      await page.route('**/img/coupang-newyear.jpg', r => r.abort()); await page.goto(BASE + G); expect('행사 배너 그림을 못 불러오면 숨김', await page.waitForFunction(() => document.getElementById('promo').hidden, null, { timeout: 5000 }).then(() => true, () => false), true); await page.unroute('**/img/coupang-newyear.jpg');
      await page.unroute(CP); }
    await page.setViewportSize({ width: 390, height: 844 });
    await ctx.clock.setFixedTime(new Date(y, mo - 1, d + 1, 9, 0, 0)); await page.goto(BASE + 'guide-mortgage-interest-deduction.html'); expect('안내 글 배너 기간 지나면 숨김', await page.isHidden('#promo'), true);
    if (!realUntil) await page.unroute(/\.html$/, withUntil);
    await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0)); await page.goto(BASE + 'index.html');
  }
  // 청약 달력(2026-12-22): 저장소에는 빈 자료를 두므로 가짜 자료(tools/data/sample)로 그린 쪽을 같은 주소에 끼워 넣어 시험한다. 기준일 9월 21일 월요일
  {
    const { execFileSync } = require('child_process');
    const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sample/applyhome_sample.json'), 'utf8'));
    const render = (data, ...args) => execFileSync('python3', ['-B', path.join(__dirname, 'build/pages_schedule.py'), ...args], { input: JSON.stringify(data), encoding: 'utf8' });
    const URL_ = '**/subscription-schedule.html*';
    const serve = async data => { await page.unroute(URL_).catch(() => {}); const body = render(data); await page.route(URL_, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body })); await page.goto('about:blank'); await page.goto(BASE + 'subscription-schedule.html'); return body; };
    const chip = (box, v) => page.click(`#${box} .chip[data-v="${v}"]`);
    const names = sel => page.$$eval(sel, e => e.map(x => x.textContent.trim().replace('시험단지 ', '').split(' ')[0]).join(','));
    const dayCell = d => page.$eval(`#cal-body [data-day="${d}"] .cal-regions`, e => [...e.children].map(x => x.textContent).join(','));
    const heads = () => page.$$eval('#sch-open .sch-group:not([hidden]) h3', h => h.map(x => x.firstChild.textContent).join('/'));

    const cat = v => page.click(`#f-cat .chip[data-v="${v}"]`), txt = sel => page.$eval(sel, e => e.textContent);
    const html = await serve(sample);
    { const on = () => page.isVisible('#lh-link'); const o = [await on()]; await cat('rent'); o.push(await on(), await page.$eval('#lh-link a', a => a.getAttribute('href'))); await cat('apt'); o.push(await on()); expect('달력 임대주택 탭에만 LH 임대 모집공고 링크', o.join(' '), 'false true lh-rental.html false'); }
    expect('LH 임대 공고가 없으면 링크도 없음', /class="sch-more"/.test(render({ ...sample, items: sample.items.filter(x => x.kind !== 'LH 임대') }) + render({ ...sample, items: sample.items.filter(x => x.kind !== 'LH 임대') }, 'home')), false);
    expect('청약 달력 제목에 자료를 받은 달', await page.title(), '2026년 9월·10월 청약 일정 — 아파트·오피스텔·무순위·임대주택·상가·토지 분양 달력');
    expect('청약 달력 큰 제목도 자료의 달', await page.textContent('h1'), '2026년 9월·10월 청약 일정');
    // 20일부터는 다음 달을 같이 적는다. 다음 달에 접수하는 공고가 없으면 이번 달만. 가짜 자료의 날짜를 통째로 옮겨 본다
    { const move = (d, n) => JSON.parse(JSON.stringify(d).replace(/20\d\d-\d\d-\d\d/g, x => new Date(Date.parse(x) + n * 864e5).toISOString().slice(0, 10))), at = (d, day) => ({ ...d, fetched: day + d.fetched.slice(10) });
      const head = d => { const h = render(d); return [/<title>(.*?) 청약 일정/.exec(h)[1], /<h1>(.*?) 청약 일정/.exec(h)[1].replace('<wbr>', ''), /name="description" content="(.*?) 청약 일정/.exec(h)[1], /name="description" content="([^"]*)"/.exec(h)[1].length <= 160].join(' / '); }, same = (m, ok = true) => [m, m, m, ok].join(' / ');
      expect('청약 달력 제목: 19일까지는 이번 달만', head(at(sample, '2026-09-19')), same('2026년 9월')); expect('청약 달력 제목: 20일부터 두 달', head(at(sample, '2026-09-20')), same('2026년 9월·10월'));
      const dec = move(sample, 91); expect('청약 달력 제목: 해가 바뀌면 연도도', head(at(dec, '2026-12-29')), same('2026년 12월·2027년 1월'));
      expect('청약 달력 제목: 다음 달 접수가 없으면 이번 달만', head(at({ ...sample, items: sample.items.filter(x => ![x.rcpt, x.special, ...Object.values(x.r1), ...Object.values(x.r2), x.general].some(v => v.length && v[1] >= '2026-10-01')) }, '2026-09-28')), same('2026년 9월'));
      expect('청약 달력 제목: 접수일을 모르는 LH 공고가 다음 달에 마감해도 이번 달만', sample.items.some(x => /^lh/.test(x.src) && !x.rcpt.length && x.close >= '2026-10-01' && x.close < '2026-11-01'), true); }
    { const m = sample.fetched.slice(0, 7), span = x => [x.rcpt, x.special, ...Object.values(x.r1), ...Object.values(x.r2), x.general].filter(v => v.length), inM = sample.items.filter(x => span(x).some(v => v[0].slice(0, 7) <= m && m <= v[1].slice(0, 7))), apt = inM.filter(x => x.src === 'apt'), z = r => apt.filter(x => r ? x.region === r : !['서울', '경기', '인천'].includes(x.region)).length;
      expect('청약 달력 요약 문단은 자료에서 센 값', (await get('sch-sum')).split(' 청약통장')[0], `9월에 접수하는 아파트는 ${apt.length}곳, 공급은 모두 ${apt.reduce((a, x) => a + x.units, 0).toLocaleString('en-US')}세대입니다(서울 ${z('서울')}곳, 경기 ${z('경기')}곳, 인천 ${z('인천')}곳, 그 외 지역 ${z('')}곳).`);
      expect('청약 달력 요약: 무순위 수와 받은 날', [(await get('sch-sum')).includes(`무순위·잔여세대 공고는 ${inM.filter(x => ['remndr', 'opt'].includes(x.src)).length}건입니다`), (await get('sch-sum')).includes('2026년 9월 21일 6시 10분에 받은')].join(' '), 'true true'); }
    expect('청약 달력 설명 160자 이내', (await page.getAttribute('meta[name=description]', 'content')).length <= 160, true);
    expect('청약 달력: 넣은 글자가 태그로 풀리지 않음', !/<b>굵게/.test(html) && await page.$$eval('.sch h4 *, #cal-day a *', e => e.length) === 0, true);
    expect('청약 종류 탭과 남은 곳 수', await page.$$eval('#f-cat .chip', e => e.map(x => x.textContent).join(',')), '아파트6,오피스텔·도시형2,무순위·잔여세대3,임대주택2,상가·토지10');
    expect('청약 달력 이번 달', await get('cal-title'), '2026년 9월 아파트 청약');
    expect('청약 달력 칸 수(9월 30일)', await page.$$eval('#cal-body .num', e => e.length), 30);
    expect('청약 달력 1일이 화요일 칸', await page.$eval('#cal-body tr', r => [...r.children].findIndex(c => c.textContent)), 2);
    expect('청약 달력 오늘 칸', await txt('#cal-body .today .num'), '21');
    expect('청약 달력 21일 지역', await dayCell('2026-09-21'), '경기 1,인천 1,부산 1');
    expect('청약 달력 오늘 접수 단지', await names('#cal-day li a'), '셋,넷,다섯');
    expect('청약 달력 오늘 접수 구분', await page.$$eval('#cal-day .cal-tags', e => e.map(x => x.textContent).join(',')), '1순위 해당지역,특별공급,특별공급');
    await page.click('#cal-body [data-day="2026-09-28"]'); expect('청약 달력 날짜 누르기', (await names('#cal-day li a')) + ' ' + await page.$eval('#cal-day h3', e => e.firstChild.textContent), '여섯,아홉 9월 28일 (월) 청약 접수');
    expect('청약 목록 수(접수·발표 대기·지남)', [await get('n-open'), await get('n-wait'), await get('n-done')].join(' '), '6곳 1곳 1곳');
    expect('청약 목록 날짜별 묶음', await heads(), '먼저 시작해 접수 중/2026년 9월 21일 (월)/2026년 9월 22일 (화)/2026년 9월 28일 (월)/2026년 10월 5일 (월)');
    expect('청약 목록 오늘 상태', await page.$$eval('#sch-open .sch:not([hidden]) .sch-state', e => e.slice(0, 4).map(x => x.textContent).join(',')), '오늘 1순위 해당지역,오늘 특별공급,오늘 특별공급,내일 접수');
    expect('청약 카드 날짜 줄(같은 날 기타경기·기타지역은 한 줄)', await page.$$eval('#sch-open .sch:not([hidden]) .sch-dates', u => [...u[0].children].map(l => l.textContent).join(' ')), '특별공급9/18(금) 1순위 해당지역9/21(월) 1순위 기타지역9/22(화) 2순위9/23(수) 당첨자 발표9/30(수) 계약10/12(월)~14(수)');
    expect('청약 공고 링크(청약홈·LH만, 없으면 첫 화면)', await page.$$eval('.sch', a => a.map(s => [s.hasAttribute('data-close'), s.querySelector('.sch-foot a')]).every(([lh, x]) => x.href.startsWith(lh ? 'https://apply.lh.or.kr/' : 'https://www.applyhome.co.kr/') && x.rel === 'noopener' && x.target === '_blank') && a.filter(s => /에서 찾기$/.test(s.querySelector('.sch-foot a').textContent)).length), 1);
    await chip('f-view', 'region'); expect('청약 목록 지역별 묶음(경기·인천 먼저)', await heads(), '경기/인천/충남/부산'); await chip('f-view', 'day');
    expect('청약 지역 칩', await page.$$eval('#f-region .chip', e => e.map(x => x.textContent).join(',')), '전체,서울,경기,인천,그 외 지역');
    expect('시·도 칸은 처음에 숨김', await page.isVisible('#f-sido'), false);
    await chip('f-region', '경기'); expect('청약 경기만', [await get('n-open'), await dayCell('2026-09-22')].join(' '), '2곳 경기 2');
    await chip('f-region', 'etc'); expect('청약 그 외 지역', [await get('n-open'), await page.isVisible('#f-sido'), await dayCell('2026-09-22')].join(' '), '2곳 true 부산 1');
    await page.selectOption('#f-sido', '충남'); expect('청약 시·도 하나', [await get('n-open'), await names('#sch-open .sch:not([hidden]) h4')].join(' '), '1곳 아홉');
    await page.selectOption('#f-kind', '국민'); expect('청약 조건에 맞는 것이 없음', [await page.isVisible('#none-open'), await page.isVisible('#cal-day .sch-none')].join(' '), 'true true');
    await page.selectOption('#f-kind', ''); await chip('f-region', '');
    await page.selectOption('#f-what', 'w'); expect('청약 달력 당첨자 발표', await dayCell('2026-09-30'), '경기 1,부산 1'); await page.selectOption('#f-what', 'r');
    expect('지난달로는 못 감', await page.isDisabled('#cal-prev'), true);
    await page.click('#cal-next'); expect('청약 다음 달', [await get('cal-title'), await names('#cal-day li a'), await page.isDisabled('#cal-next')].join(' '), '2026년 10월 아파트 청약 아홉 true');
    expect('받은 날 자료면 안내 없음', await page.isVisible('#sch-stale'), false);
    // 종류 탭: 고른 종류에 있는 것만 고르기 칸에 남고, LH 공고는 접수일이 아니라 공고 마감일에 놓인다
    await cat('offi'); expect('오피스텔 탭', [await get('cal-title'), await get('n-open'), await page.$eval('#cal-key', e => e.hidden), await page.$$eval('#f-kind option', o => o.map(x => x.textContent).join(','))].join(' '), '2026년 9월 오피스텔·도시형 청약 2곳 true 모든 종류,오피스텔,도시형생활주택');
    expect('오피스텔은 실, 도시형은 세대', await page.$$eval('#sch-open .sch:not([hidden]) .sch-meta', e => e.map(x => (/공급\s[\d,]+(실|세대)/.exec(x.textContent) || [''])[0].replace(/\s/g, ' ')).join(',')), '공급 212실,공급 48세대');
    await cat('remn'); expect('무순위 탭', [await get('cal-title'), await names('#sch-open .sch:not([hidden]) h4')].join(' '), '2026년 9월 무순위·잔여세대 청약 일곱,여덟,열하나');
    await cat('rent'); expect('임대 탭(민간임대는 접수일, 신청일을 모르는 LH는 마감일)', [await get('cal-title'), await dayCell('2026-09-24'), (await dayCell('2026-09-25')).replace(/\u200b/g, ''), await page.$eval('#f-what option', o => o.textContent)].join(' '), '2026년 9월 임대주택 모집 경기 1 경기 1,광주·전남 1 접수일');
    await cat('land'); expect('상가·토지 탭', [await get('cal-title'), await get('n-open'), await get('n-done'), await get('open-h'), await page.isVisible('#f-what')].join(' '), '2026년 9월 상가·토지 공고 10곳 1곳 마감 전 공고 false');
    expect('상가·토지 상태는 마감까지 남은 날', await page.$$eval('#sch-open .sch:not([hidden]) .sch-state', e => e.slice(0, 3).map(x => x.textContent).join(',')), '오늘 마감,내일 마감,마감 D-2');
    expect('상가·토지 카드 날짜 줄', await page.$$eval('#sch-open .sch:not([hidden]) .sch-dates', u => [...u[0].children].map(l => l.textContent).join(' ')), '공고 게시9/10(목) 공고 마감9/21(월)');
    expect('상가·토지 고른 날 제목', await page.$eval('#cal-day h3', e => e.firstChild.textContent), '9월 21일 (월) 신청·마감');
    expect('LH 자료 안내와 묵은 자료 안내(종류마다 받은 날이 다름)', [/^LH 공고 11건, 2026년 9월 17일 18시 10분/.test(await get('cal-hint')), await page.isVisible('#sch-stale')].join(' '), 'true true');
    await cat('apt'); expect('아파트 탭으로 돌아오면 묵은 자료 안내 없음', [await page.isVisible('#sch-stale'), await page.$eval('#cal-key', e => e.hidden)].join(' '), 'false false');
    for (const w of [320, 360, 390, 412, 1280]) for (const c of ['apt', 'rent', 'land']) {
      await page.setViewportSize({ width: w, height: 844 }); await page.goto('about:blank'); await page.goto(BASE + 'subscription-schedule.html#' + c);
      expect(`청약 달력 넘침 없음(${c}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.cal-d, .cal-regions, .cal-regions span, #f-cat, .sch, .sch-dates li')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 || !e.offsetParent || getComputedStyle(e).display === 'inline')), true);
    }
    await page.goto('about:blank'); await page.goto(BASE + 'subscription-schedule.html');
    expect('넓은 화면 달력은 단지 이름', await page.$eval('#cal-body [data-day="2026-09-24"] .cal-names', e => [...e.children].map(x => x.textContent).join(',').slice(0, 9)), '인천 시험단지 넷');
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = async h => { await page.goto('about:blank'); await page.goto(BASE + 'subscription-schedule.html#' + h); return [await get('cal-title'), await names('#cal-day li a')].join(' '); };
    expect('홈에서 넘어온 종류와 날짜를 연다', await hash('remn/2026-10-06'), '2026년 10월 무순위·잔여세대 청약 열하나');
    expect('종류만 적은 주소', await hash('offi'), '2026년 9월 오피스텔·도시형 청약 시험오피스텔');
    expect('모르는 주소면 첫 탭', await hash('zzz/2026-99-99'), '2026년 9월 아파트 청약 셋,넷,다섯');
    await ctx.clock.setFixedTime(new Date(2026, 8, 24, 9, 0, 0)); await hash('');
    expect('자료 없이 사흘 지나도 구분은 오늘 기준', [await get('n-open'), await get('n-wait'), await page.isVisible('#sch-stale')].join(' '), '4곳 3곳 false');
    await ctx.clock.setFixedTime(new Date(2026, 8, 25, 9, 0, 0)); await hash(''); expect('자료가 나흘 묵으면 안내', await page.isVisible('#sch-stale'), true);
    await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    const more = sample.items.filter(x => /^T([4-9]|10)$/.test(x.id)), many = { ...sample, items: sample.items.concat([0, 1].flatMap(k => more.map((x, i) => ({ ...x, id: 'M' + k + i, name: '시험단지 더' + k + i, region: ['서울', '충북', '경북'][i % 3] })))) };
    await serve(many); expect('단지가 많으면 10곳만', [await page.$$eval('#sch-open .sch:not([hidden])', e => e.length), await get('open-all')].join(' '), '10 나머지 6곳 더 보기');
    expect('한 칸에 지역 셋까지, 나머지는 +n', (await dayCell('2026-09-22')).split(',').length + ' ' + /,\+\d+$/.test(await dayCell('2026-09-22')), '4 true');
    await page.click('#open-all'); expect('더 보기를 누르면 모두', [await page.$$eval('#sch-open .sch:not([hidden])', e => e.length), await page.isVisible('#open-all')].join(' '), '16 false');
    await serve({ ...sample, items: sample.items.filter(x => !x.close) }); expect('LH 자료가 없으면 상가·토지 탭도 없음', await page.$$eval('#f-cat .chip', e => e.map(x => x.dataset.v).join(',')), 'apt,offi,remn,rent');
    const none = await serve({ fetched: null, since: null, items: [] }); expect('받은 자료가 없으면 안내만', [await page.isVisible('#sch-empty'), await page.$$eval('#cal-card', e => e.length)].join(' '), 'true 0'); expect('받은 자료가 없으면 제목은 「청약 달력」이고 요약 없음', [await page.textContent('h1'), await page.$$eval('#sch-sum', e => e.length)].join(' '), '청약 달력 0');
    await page.unroute(URL_);

  // LH 상세 일정(2026-12-27): 지어낸 상세 응답(sample/lh_detail_sample.json)을 받는 스크립트의 식으로 풀어 달력에 넣는다. 상세가 없는 공고는 지금처럼 마감일에 남는다
    const lh = JSON.parse(execFileSync('python3', ['-B', '-c', 'import sys, json; sys.path.insert(0, sys.argv[1] + "/data"); import fetch_applyhome as F\nL = lambda n: json.load(open(sys.argv[1] + "/data/sample/" + n, encoding="utf-8")); s, d = L("applyhome_sample.json"), L("lh_detail_sample.json")\nfor it in s["items"]:\n    if it["id"] in d: it.update(F.lh_plan(it["src"], d[it["id"]], it))\nprint(json.dumps(s))', __dirname], { encoding: 'utf8' }));
    await serve(lh); const card = async (box, name) => page.$$eval(`#sch-${box} .sch:not([hidden])`, (e, n) => { const s = e.find(x => x.querySelector('h4').textContent.includes(n)); return s ? [s.querySelector('.sch-state').textContent, [...s.querySelectorAll('.sch-dates li')].map(l => l.textContent).join(' '), s.querySelector('.sch-meta').textContent.replace(/\s+/g, ' ').trim()].join(' | ') : '없음'; }, name);
    await cat('land'); expect('LH 토지: 신청·개찰·결과·계약', await card('open', '주거전용'), '오늘 신청 | 공고 게시9/10(목) 신청9/21(월)~22(화) 개찰 15:309/22(화) 결과 발표 16:009/22(화) 계약10/6(화)~7(수) | 신청 첫날 10:00부터 마지막 날 15:00까지');
    expect('LH 상가 입찰: 회차마다 신청, 보증금 마감과 개찰', await card('open', '시험행복주택 단지'), 'D-8 | 공고 게시9/10(목) 1회차 신청9/29(화) 2회차 신청9/30(수) 입찰보증금 마감 16:009/29(화)~30(수) 개찰 17:009/29(화)~30(수) 계약10/12(월)~13(화) | 신청 시간 10:00~16:00');
    expect('LH 상세: 마감일과 어긋난 응답은 쓰지 않음', (await card('open', '희망상가')).split(' | ').slice(0, 2).join(' | '), '마감 D-3 | 공고 게시9/10(목) 공고 마감9/24(목)');
    expect('LH 신청일이 달력 칸에', [await dayCell('2026-09-21'), await dayCell('2026-09-29'), await page.$eval('#cal-day h3', e => e.firstChild.textContent)].join(' / '), '경기 2 / 충남 1,부산 1 / 9월 21일 (월) 신청·마감');
    await cat('rent'); expect('LH 임대: 단지마다 떨어진 날은 따로, 마감 시각은 마지막 날 것, 당첨자 발표보다 늦은 서류 대상 발표와 9999년까지인 계약 기간은 뺌', await card('open', '국민임대주택'), '내일 접수 | 공고 게시9/10(목) 신청9/22(화)~25(금) 서류 대상 발표10/6(화) 서류 접수10/12(월)~16(금) 서류 접수10/21(수)~23(금) 당첨자 발표12/18(금) 당첨자 발표12/21(월) | 신청 첫날 10:00부터 마지막 날 16:00까지 · 단지나 대상마다 날짜가 다름');
    await ctx.clock.setFixedTime(new Date(2026, 8, 28, 9, 0, 0)); await serve(lh); await cat('rent'); expect('LH 임대: 신청이 끝나면 발표를 기다리는 목록으로', (await card('wait', '국민임대주택')).split(' | ')[0], '서류 대상 발표 D-8');
    await ctx.clock.setFixedTime(new Date(2026, 9, 13, 9, 0, 0)); await serve(lh); await cat('rent'); expect('LH 임대: 서류 접수 중', (await card('wait', '국민임대주택')).split(' | ')[0], '오늘 서류 접수');
    await ctx.clock.setFixedTime(new Date(2026, 9, 19, 9, 0, 0)); await serve(lh); await cat('rent'); expect('LH 임대: 단지마다 떨어진 접수 기간 사이에는 다음 날짜까지', (await card('wait', '국민임대주택')).split(' | ')[0], '서류 접수 D-2'); expect('LH 임대: 단지마다 다른 발표일이 달력에 모두', await page.$$eval('.sch[data-win*=" "]', e => e.map(x => x.dataset.win).join()), '2026-12-18 2026-12-21');
    await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0));
    for (const w of [320, 390, 1280]) for (const c of ['rent', 'land']) { await page.setViewportSize({ width: w, height: 844 }); await serve(lh); await cat(c);
      expect(`LH 상세가 있는 달력 넘침 없음(${c}, ${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sch, .sch-dates li, .cal-d, .cal-regions span')].every(e => e.scrollWidth <= e.clientWidth + 1 || !e.offsetParent)), true); }
    await page.setViewportSize({ width: 390, height: 844 }); await page.unroute(URL_);

    // 홈 「다가오는 분양·청약 일정」: 아파트 5·토지 5·상가 3·오피스텔 3줄. 폰은 탭으로 하나씩, 넓은 화면은 넷 다
    const homeHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\n *<section class="sec sch-home".*?<\/section>/s, ''), HOME_ = '**/index.html';
    const home = async data => { await page.unroute(HOME_).catch(() => {}); const sec = render(data, 'home'); await page.route(HOME_, r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: homeHtml.replace('<section class="card" id="principles"', () => sec + '<section class="card" id="principles"') })); await page.goto(BASE + 'index.html'); };
    const up = k => page.$$eval(`#sch-home .sch-grp:nth-child(${k}) li:not([hidden])`, l => l.map(x => x.querySelector('.d').textContent + x.querySelector('.r').textContent).join(','));
    const seen = () => page.$$eval('#sch-home .sch-grp', g => g.filter(x => x.offsetParent).map(x => x.querySelector('h3').textContent + x.querySelectorAll('li:not([hidden])').length).join(','));
    await home(sample); expect('홈 다가오는 아파트 5곳', await up(1), '9/21(월)오늘,9/21(월)오늘,9/22(화)내일,9/22(화)내일,9/23(수)D-2');
    await page.click('[data-fold="sch-home"]'); expect('홈 분양·청약 일정 접기(탭까지)', [await page.isVisible('#sch-home-tabs'), await page.isVisible('#sch-home .sch-grps'), await page.isVisible('#sch-home-t')].join(' '), 'false false true'); await page.click('[data-fold="sch-home"]'); expect('홈 분양·청약 일정 펼치기', await page.isVisible('#sch-home .sch-grps'), true);
    expect('홈 토지 5곳은 공고 마감일', await up(2), '9/22(화)내일,9/23(수)D-2,9/25(금)D-4,9/29(화)D-8,10/2(금)D-11');
    expect('홈 폰은 한 종류씩', await seen(), '아파트5'); await page.click('#sch-home-tabs .chip:nth-child(3)'); expect('홈 폰 상가 탭', await seen(), '상가3');
    expect('홈 LH 임대 줄은 종류 탭과 목록 사이', await page.evaluate(() => { const y = s => document.querySelector('#sch-home ' + s).getBoundingClientRect(), m = y('.sch-more'); return m.top >= y('.sec-head').bottom && m.top >= y('#sch-home-tabs').bottom && m.bottom <= y('.sch-grps').top; }), true);
    expect('홈 LH 임대 모집공고 링크', await page.$$eval('#sch-home .sch-more a', a => a.map(x => x.getAttribute('href') + (x.offsetHeight >= 44)).join()), 'lh-rental.htmltrue');
    expect('홈 청약 링크는 그 종류와 날짜로', await page.$$eval('#sch-home .sch-grp li:first-child a', a => a.map(x => x.getAttribute('href').split('#')[1]).join(',')), 'apt/2026-09-21,land/2026-09-22,land/2026-09-21,offi/2026-09-22');
    for (const w of [320, 390, 1280]) { await page.setViewportSize({ width: w, height: 844 }); expect(`홈 청약 넘침 없음(${w}px)`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); }
    expect('홈 넓은 화면은 네 종류를 나란히, 탭 없음', [await seen(), await page.isVisible('#sch-home-tabs')].join(' '), '아파트5,토지5,상가3,오피스텔·도시형2 false'); await page.setViewportSize({ width: 390, height: 844 });
    await page.fill('#q', '양도'); expect('홈 검색 중 청약 숨김', await page.isVisible('#sch-home'), false); await page.fill('#q', ''); expect('홈 검색 지우면 청약 되돌림', await page.isVisible('#sch-home'), true);
    await ctx.clock.setFixedTime(new Date(2026, 8, 24, 9, 0, 0)); await page.goto(BASE + 'index.html'); expect('홈 청약은 지난 날짜를 뺌', [await up(1), await up(2)].join(' '), '9/28(월)D-4,10/5(월)D-11,10/6(화)D-12 9/25(금)내일,9/29(화)D-5,10/2(금)D-8,10/8(목)D-14');
    await ctx.clock.setFixedTime(new Date(2026, 9, 7, 9, 0, 0)); await page.goto(BASE + 'index.html'); expect('홈: 남은 것이 토지뿐이면 토지만, 탭 없음', [await seen(), await page.isVisible('#sch-home-tabs')].join(' '), '토지1 false');
    await ctx.clock.setFixedTime(new Date(2026, 9, 9, 9, 0, 0)); await page.goto(BASE + 'index.html'); await page.fill('#q', '양도'); await page.fill('#q', ''); expect('홈 다가오는 일정이 없으면 묶음째 숨김', await page.isVisible('#sch-home'), false);
    await ctx.clock.setFixedTime(new Date(2026, 8, 21, 9, 0, 0)); await home({ ...sample, items: sample.items.filter(x => x.src === 'apt') }); expect('홈: 아파트 자료만 있으면 탭 없이 아파트만', [await seen(), await page.$$eval('#sch-home-tabs', e => e.length)].join(' '), '아파트5 0');
    await page.unroute(HOME_);
    expect('빠른 메뉴 둘째·셋째가 안내 글과 청약 달력', await page.$$eval('.tool-nav a', a => [a[1], a[2]].map(x => x.textContent + ' ' + x.getAttribute('href')).join(' / ')), '안내 글 guides.html / 청약 달력 subscription-schedule.html');
    await page.goto(BASE + 'index.html');
  }
  // 캘린더에 넣기(2027-01-02): 가짜 자료에 하루 줄, 며칠 줄, 이미 시작한 줄, 해를 넘기는 줄, 기호가 든 이름, LH 신청 시간, 여러 발표일, 단지마다 다른 날짜, 겹치는 번호를 더해 우리 주소로 연다.
  // 카드, 구글 주소, 일정 파일의 날짜와 시각이 같은지 공고마다 모두 견주고, 통계에는 단지 이름이 가지 않는지 본다
  console.log('--- 캘린더에 넣기 ---');
  {
    // 접수 시각은 한국 시각이라 시간대를 한국으로 둔 창을 따로 연다
    const KR = { timezoneId: 'Asia/Seoul', viewport: { width: 390, height: 844 } }, ctx = await browser.newContext(KR), page = await ctx.newPage(), get = async id => (await page.textContent('#' + id)).trim(); page.on('pageerror', e => errors.push('캘린더: ' + e.message));
    const { execFileSync } = require('child_process'), OUR = 'https://xn--989anm2s84p8on6teba611m.com/', BUILD = path.join(__dirname, 'build');
    const run = (f, data, ...a) => execFileSync('python3', ['-B', path.join(BUILD, f), ...a], { input: JSON.stringify(data), encoding: 'utf8', maxBuffer: 3e7 }), render = (data, ...a) => run('pages_schedule.py', data, ...a), files = data => JSON.parse(render(data, 'cal'));
    const sample = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sample/applyhome_sample.json'), 'utf8')), one = d => [d, d];
    const it = o => ({ src: 'apt', kind: '민영', sub: '', region: '경기', addr: '', units: 10, flags: [], notice: '2026-09-10', rcpt: [], special: [], r1: {}, r2: {}, general: [], winner: '', contract: [], movein: '', close: '', url: 'https://www.applyhome.co.kr/test?id=' + o.id, ...o });
    const lh = o => it({ src: 'lh06', kind: 'LH 임대', url: 'https://apply.lh.or.kr/lhapply/test.do?panId=' + o.id, ...o }), NAME = '기호,단지(1단지) & 둘;셋\\넷 "다섯" + #여섯';
    const extra = [
      it({ id: '2026000901-2026000901', name: NAME, rcpt: ['2026-09-22', '2026-09-28'], special: one('2026-09-22'), r1: { local: one('2026-09-23'), etc: one('2026-09-24') }, r2: { local: ['2026-09-25', '2026-09-28'] }, winner: '2026-10-07' }),
      it({ id: 'B1', kind: '신혼희망타운', name: '이미 시작한 단지', rcpt: ['2026-09-18', '2026-09-23'], special: ['2026-09-18', '2026-09-23'] }),
      lh({ id: 'C1', name: '해를 넘기는 국민임대주택 예비입주자 모집', rcpt: ['2026-12-28', '2027-01-05'], close: '2027-01-05', winner: '2027-02-10', plan: { steps: [], time: ['10:00', '16:00', true], win: ['2027-02-10', '2027-04-08'] } }),
      lh({ id: 'D1', name: '대상마다 날이 다른 행복주택', rcpt: ['2026-09-22', '2026-09-25'], close: '2026-09-25', winner: '2026-10-20', plan: { steps: [], time: ['10:00', '16:00', false], rcpts: [['대학생 신청', '2026-09-22', '2026-09-22'], ['대학생 신청', '2026-09-24', '2026-09-24'], ['청년 신청', '2026-09-24', '2026-09-25']] } }),
      it({ id: 'DUP', name: '번호가 겹치는 단지 가', rcpt: one('2026-09-22') }), it({ id: 'DUP-DUP', name: '번호가 겹치는 단지 나', rcpt: one('2026-09-23') }), it({ id: 'a/b', name: '번호가 이상한 단지', rcpt: one('2026-09-23') }),
      it({ id: 'G1', src: 'remndr', kind: '무순위·잔여', name: '오늘 하루 단지', rcpt: one('2026-09-21') }), it({ id: 'G2', src: 'remndr', kind: '무순위·잔여', name: '오늘부터 이틀 단지', rcpt: ['2026-09-21', '2026-09-22'] }),
      lh({ id: 'V1', name: '단지마다 날이 다른 국민임대주택', rcpt: ['2026-09-22', '2026-09-24'], close: '2026-09-24', winner: '2026-10-13', plan: { steps: [], vary: true, time: ['10:00', '16:00', true], win: ['2026-10-13', '2026-10-27'] } }),
      lh({ id: 'V2', name: '시각도 모르는 매입임대주택', rcpt: ['2026-09-22', '2026-12-31'], close: '2026-12-31', url: 'https://apply.lh.or.kr/test?id=V2\rATTENDEE:mailto:a@b.c', plan: { steps: [], vary: true } }),
      lh({ id: 'LAND1', src: 'lh01', kind: '토지', name: '신청일이 있는 토지', rcpt: one('2026-09-23'), close: '2026-09-23', plan: { steps: [], time: ['10:00', '16:00', true] } })];
    const data = { ...sample, items: sample.items.concat(extra) }, html = render(data), ics = files(data); let body = html, asked = [];
    await ctx.route(OUR + '**', r => { const p = decodeURIComponent(new URL(r.request().url()).pathname).slice(1); if (p === 'subscription-schedule.html') return r.fulfill({ contentType: 'text/html; charset=utf-8', body });
      if (p.startsWith('cal/')) { asked.push(p); return ics[p.slice(4)] ? r.fulfill({ status: 204, body: '' }) : r.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, '404.html'), 'utf8') }); } const f = path.join(ROOT, p); return p !== 'sw.js' && fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f }) : r.fulfill({ status: 404, body: '' }); });
    // 통계 도구 자리에는 읽히는 주소를 적는 가짜를 넣는다. 이벤트는 dataLayer에 쌓인다
    for (const u of ['**googletagmanager.com/**', '**wcs.pstatic.net/**']) await ctx.route(u, r => r.fulfill({ contentType: 'text/javascript', body: '(window.read=window.read||[]).push(location.href);["pushState","replaceState"].forEach(function(k){var o=history[k];history[k]=function(){var r=o.apply(history,arguments);window.read.push(location.href);return r;};});' }));
    await ctx.route('**cdn.jsdelivr.net/**', r => r.abort()); await ctx.route('**ads-partners.coupang.com/**', r => r.abort()); await ctx.route('https://calendar.google.com/**', r => r.fulfill({ contentType: 'text/html', body: '' }));
    const KST = (h, m) => new Date(Date.UTC(2026, 8, 21, h - 9, m || 0)), at = (h, m) => ctx.clock.setFixedTime(KST(h, m)), go = async (h, p = page) => { await p.goto('about:blank'); await p.goto(OUR + 'subscription-schedule.html' + (h ? '#' + h : '')); await p.evaluate(() => { window.opened = []; window.open = u => { window.opened.push(u); return {}; }; }); };
    const cat = v => page.click(`#f-cat .chip[data-v="${v}"]`), C = n => `.sch[data-n="${n}"]`, btn = n => C(n) + ' .cal-btn', opts = async (n, tab) => { if (tab) await cat(tab); const h = await page.$(btn(n)); if (!h) return '단추 없음'; await page.$eval(btn(n), b => b.click()); const t = await page.$$eval('#cal-add .cal-opt', e => e.map(x => x.textContent + (x.querySelector('input').checked ? '*' : '')).join(', ')); await page.$eval(btn(n), b => b.click()); return t; };
    await at(9); await go('');
    expect('하루 줄과 며칠 줄, 발표일', await opts('2026000901'), '특별공급9/22(화), 1순위 해당지역9/23(수), 1순위 기타지역9/24(목), 2순위 시작하는 날9/25(금), 2순위 마감하는 날9/28(월), 당첨자 발표10/7(수)');
    expect('이미 시작한 줄은 마감하는 날만(하나면 골라 둠)', await opts('B1'), '특별공급 마감하는 날9/23(수)*'); expect('해를 넘기는 줄과 여러 발표일', await opts('C1', 'rent'), '신청 시작하는 날12/28(월), 신청 마감하는 날1/5(화), 당첨자 발표2/10(수), 당첨자 발표4/8(목)');
    expect('이름이 같은 줄도 따로', await opts('D1', 'rent'), '대학생 신청9/22(화), 대학생 신청9/24(목), 청년 신청 시작하는 날9/24(목), 청년 신청 마감하는 날9/25(금), 당첨자 발표10/20(화)');
    { const have = []; for (const t of ['apt', 'offi', 'remn', 'rent', 'land']) { await cat(t); have.push(t + (await page.$$eval('.sch', e => [e.filter(x => x.querySelector('.cal-btn')).length, e.filter(x => x.querySelector('.cal-btn') && (/번호가/.test(x.textContent) || x.hasAttribute('data-close') || x.closest('#sch-done') || x.querySelector('.cal-btn').nextSibling.target !== '_blank')).length])).join('/')); }
      expect('단추가 있는 카드 수(번호가 겹치거나 이상한 공고, 공고 마감일만 있는 공고, 지난 일정, 상가·토지에는 없음)', have.join(' '), 'apt9/0 offi2/0 remn5/0 rent5/0 land0/0'); await cat('apt'); }
    expect('상가·토지는 신청일이 있어도 표시와 파일이 없음', [/<article[^>]* data-start="2026-09-23"[^>]*>(?:(?!<\/article>)[\s\S])*신청일이 있는 토지/.test(html), /<article class="sch" data-cat="land"[^>]* data-n=/.test(html), Object.keys(ics).some(f => f.startsWith('LAND1'))].join(' '), 'true false false');
    // 공고마다 모든 날: 화면의 줄과 구글 주소. 카드는 고른 탭의 것만 쪽에 있어 탭마다 모은다
    const all = []; for (const t of ['apt', 'offi', 'remn', 'rent']) { await cat(t); all.push(...await page.evaluate(() => { const out = []; for (const s of document.querySelectorAll('.sch')) { const b = s.querySelector('.cal-btn'); if (!b) continue; b.click(); for (const o of document.querySelectorAll('#cal-add .cal-opt input')) { o.click(); window.opened = []; document.querySelectorAll('#cal-add .cal-go .btn').forEach(x => { if (x.textContent === '구글 캘린더') x.click(); });
      const li = s.querySelector(`li[data-k="${o.value.replace(/-end$/, '')}"]`); out.push({ n: s.getAttribute('data-n'), t: s.getAttribute('data-t'), vary: s.hasAttribute('data-vary'), key: o.value, name: s.querySelector('h4').textContent.trim(), row: li.querySelector('span').textContent, rc: li.hasAttribute('data-r'), b: li.getAttribute('data-b'), e: li.getAttribute('data-e'), link: s.querySelector('.sch-foot a[target]').getAttribute('href'), url: window.opened[0], dot: o.parentNode.querySelector('b').textContent, card: li.querySelector('b').textContent }); } b.click(); } return out; })); } await cat('apt');
    const un = s => s.replace(/\\([\\;,n])/g, (m, c) => c === 'n' ? '\n' : c), read = t => Object.fromEntries(t.replace(/\r\n /g, '').split('BEGIN:VALARM')[0].split('\r\n').filter(x => x.includes(':')).map(x => [x.slice(0, x.indexOf(':')), un(x.slice(x.indexOf(':') + 1))])), kst = z => new Date(Date.UTC(+z.slice(0, 4), z.slice(4, 6) - 1, +z.slice(6, 8), +z.slice(9, 11) + 9, +z.slice(11, 13))).toISOString().slice(0, 16);
    const bad = all.filter(o => { const t = ics[`${o.n}-${o.key}.ics`], u = new URL(o.url), q = k => u.searchParams.get(k), end = /-end$/.test(o.key), day = end ? o.e : o.b, hour = o.rc && o.t ? o.t.split('-') : ['09:00', '09:30']; if (!t) return true; const v = read(t), g = q('dates').split('/').map(x => x.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)00/, '$1-$2-$3T$4:$5'));
      const title = `[청약] ${o.name.replace(/\s+/g, ' ')} · ${o.row}${end ? ' 마감' : ''}${o.rc && o.t ? (o.vary ? ' (날짜는 공고 확인)' : '') : o.vary ? ' (날짜와 시각은 공고 확인)' : ' (시각은 공고 확인)'}`; return !(u.origin + u.pathname === 'https://calendar.google.com/calendar/render' && q('action') === 'TEMPLATE' && q('ctz') === 'Asia/Seoul' && g.join() === hour.map(h => day + 'T' + h).join() && [kst(v.DTSTART), kst(v.DTEND)].join() === g.join() && q('text') === title && v.SUMMARY === title && q('details') === v.DESCRIPTION && v.DESCRIPTION.includes('공고: ' + o.link.replace(/\s+/g, ' ') + '\n') && v.DESCRIPTION.startsWith('단지나 대상마다 날짜가 다릅니다. 내 날짜는 공고에서 확인하세요.\n') === o.vary && (o.b === o.e ? o.dot === o.card : new RegExp(`(^|[/.])${+day.slice(8)}\\(`).test(o.dot))); });
    expect(`공고마다 카드, 구글 주소, 일정 파일이 같음(${all.length}개)`, bad.map(o => o.n + '-' + o.key).join(', ') || '모두', '모두'); expect('견준 날이 충분함', all.length >= 40, true);
    const G = all.find(o => o.n === '2026000901' && o.key === 'r1-local'), V = read(ics['2026000901-r1-local.ics']);
    expect('기호가 든 이름도 그대로', [new URL(G.url).searchParams.get('text'), V.SUMMARY === new URL(G.url).searchParams.get('text')].join(' / '), `[청약] ${NAME} · 1순위 해당지역 / true`);
    // 풀기 전 글자: 쉼표, 세미콜론, 역슬래시 앞에는 역슬래시. 빠지면 캘린더가 이름을 잘라 읽는다
    const raw = k => ics[k + '.ics'].replace(/\r\n /g, ''), got = [...new Set(Object.values(sample.got).concat(sample.fetched))].map(t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, ''));
    expect('일정 파일의 이스케이프', raw('2026000901-r1-local').includes('SUMMARY:[청약] 기호\\,단지(1단지) & 둘\\;셋\\\\넷 "다섯" + #여섯 · 1순위 해당지역\r\n'), true);
    expect('일정 파일마다 꼭 있어야 하는 줄이 하나씩(DTSTAMP가 없으면 구글 캘린더 앱이 열지 못함)', Object.keys(ics).filter(f => ![/\r\nMETHOD:PUBLISH\r\n/g, /\r\nUID:\S+@xn--989anm2s84p8on6teba611m\.com\r\n/g, /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/g, /\r\nDTSTART:\d{8}T\d{6}Z\r\n/g, /\r\nDTEND:\d{8}T\d{6}Z\r\n/g].every(x => (raw(f.slice(0, -4)).match(x) || []).length === 1)).join(', ') || '모두', '모두');
    expect('DTSTAMP는 자료를 받은 시각', [Object.values(ics).every(t => got.includes(read(t).DTSTAMP)), V.DTSTAMP, read(ics['V1-win.ics']).DTSTAMP].join(' '), 'true 20260920T211000Z 20260917T091000Z');
    expect('주소에 섞인 줄바꿈은 지움(다른 속성이 끼어들지 않게)', [raw('V2-rc').includes('공고: https://apply.lh.or.kr/test?id=V2 ATTENDEE:mailto:a@b.c\\n'), Object.values(ics).some(t => /(^|[\r\n])ATTENDEE/.test(t))].join(' '), 'true false');
    // 대상마다 시각이 다른 LH 공고(plan.time 셋째 값이 거짓)는 그 시각을 쓰지 않는다
    expect('대상마다 시각이 다른 LH 접수는 모두 9시부터 30분, 제목에 표시', Object.keys(ics).filter(k => k.startsWith('D1-') && !/win/.test(k)).map(k => { const v = read(ics[k]); return kst(v.DTSTART).slice(11) + '~' + kst(v.DTEND).slice(11) + / \(시각은 공고 확인\)$/.test(v.SUMMARY); }).join(' '), '09:00~09:30true 09:00~09:30true 09:00~09:30true 09:00~09:30true');
    // 단지나 대상마다 날짜가 다른 공고는 펼친 칸과 일정 둘 다에 알린다
    { const v = read(ics['V1-rc-end.ics']), q = new URL(all.find(o => o.n === 'V1' && o.key === 'rc-end').url).searchParams; expect('단지마다 날짜가 다른 공고의 일정', [v.SUMMARY, v.DESCRIPTION.split('\n')[0], q.get('text') === v.SUMMARY && q.get('details') === v.DESCRIPTION, read(ics['V2-rc-end.ics']).SUMMARY.split(' · ')[1]].join(' | '), '[청약] 단지마다 날이 다른 국민임대주택 · 신청 마감 (날짜는 공고 확인) | 단지나 대상마다 날짜가 다릅니다. 내 날짜는 공고에서 확인하세요. | true | 신청 마감 (날짜와 시각은 공고 확인)');
      await cat('rent'); await page.$eval(btn('V1'), b => b.click()); const a = await page.$eval('.cal-add', p => p.textContent.includes('단지나 대상마다 날짜가 다릅니다. 내 날짜는 공고에서 확인하세요.')); await page.$eval(btn('C1'), b => b.click()); expect('펼친 칸의 안내(날짜가 같은 공고에는 없음)', a + ' ' + await page.$eval('.cal-add', p => p.textContent.includes('날짜가 다릅니다')), 'true false'); await page.keyboard.press('Escape'); await cat('apt'); }
    // 받는 스크립트: 하루씩 받더라도 시각이 빠진 날이 있으면 날마다 같은 시각이라고 하지 않는다
    { const T = JSON.parse(execFileSync('python3', ['-B', '-c', 'import sys, json; sys.path.insert(0, sys.argv[1] + "/data"); import fetch_applyhome as F\nit = {"notice": "2026-12-20", "close": "2027-01-06"}; D = ["2027.01.05 10:00 ~ 2027.01.05 16:00", "2027.01.06 10:00 ~ 2027.01.06 16:00", "2027.01.06", "2027.01.05"]\nprint(json.dumps([F.lh_plan("lh06", {"dsSplScdl": [{"ACP_DTTM": D[i]} for i in x]}, it)["plan"].get("time") for x in ((0, 1), (0, 2), (0, 1, 3))]))', __dirname], { encoding: 'utf8' }));
      expect('LH 신청 시간: 모두 적혀 있으면 날마다 같음, 마지막 날이 빠지면 적지 않음, 일부만 빠지면 첫날과 마지막 날만', JSON.stringify(T), '[["10:00","16:00",true],null,["10:00","16:00",false]]'); }
    expect('설명 글', V.DESCRIPTION.replace(/\n/g, ' | '), '접수 시각: 오전 9시~오후 5시 30분 | 공고: https://www.applyhome.co.kr/test?id=2026000901-2026000901 | 청약 달력: ' + OUR + 'subscription-schedule.html | 2026년 9월 21일에 받은 자료입니다. 정정될 수 있으니 공고를 다시 확인하세요.');
    expect('일정 파일 시각: 청약홈 9시~17시 30분, LH는 자료의 시각, 모르면 9시부터 30분', ['2026000901-r1-local', 'C1-rc-end', 'D1-win', 'B1-sp-end', 'V1-rc-end'].map(k => { const v = read(ics[k + '.ics']); return kst(v.DTSTART).slice(5) + '~' + kst(v.DTEND).slice(11); }).join(' '), '09-23T09:00~17:30 01-05T10:00~16:00 10-20T09:00~09:30 09-23T09:00~09:30 09-24T10:00~16:00');
    const alarm = k => [...ics[k + '.ics'].replace(/\r\n /g, '').matchAll(/TRIGGER:(\S+)\r\nDESCRIPTION:(.*)\r\n/g)].map(m => m[1] + ' ' + m[2]).join(', ');
    expect('알림은 하루 전과 30분 전', [alarm('2026000901-sp'), alarm('B1-sp-end'), alarm('D1-win'), alarm('V1-rc')].join(' / '), '-P1D 내일 청약 접수, -PT30M 곧 청약 접수 / -P1D 내일 청약 접수 마감, -PT30M 오늘 청약 접수 마감 / -P1D 내일 당첨자 발표, -PT30M 오늘 당첨자 발표 / -P1D 내일 청약 접수 (날짜는 공고 확인), -PT30M 오늘 청약 접수일 (날짜는 공고 확인)');
    expect('일정 파일 형식: CRLF, 한 줄 75바이트, 잘린 글자 없음, 고유 번호', [Object.values(ics).every(t => t.endsWith('END:VCALENDAR\r\n') && !/[^\r]\n|\r[^\n]/.test(t) && t.split('\r\n').every(l => Buffer.byteLength(l) <= 75) && !t.includes('\ufffd')), new Set(Object.values(ics).map(t => read(t).UID)).size === Object.keys(ics).length, Object.keys(ics).every(f => /^[A-Za-z0-9-]+\.ics$/.test(f))].join(' '), 'true true true');
    { const moved = { ...data, items: data.items.map(x => x.id === extra[0].id ? { ...x, r1: { ...x.r1, local: one('2026-09-22') } } : x) }, w = read(files(moved)['2026000901-r1-local.ics']); expect('날짜가 정정돼도 고유 번호는 그대로', [w.UID === V.UID, w.DTSTART !== V.DTSTART].join(' '), 'true true'); }
    // 펼치는 칸: 하나만 열리고, 다시 누르거나 Esc나 「닫기」로 닫히고, 화면을 바꾸면 닫힌다
    const shown = () => page.$$eval('.cal-add', e => e.length), state = n => page.$eval(btn(n), b => b.getAttribute('aria-expanded') + ' ' + b.getAttribute('aria-controls')), focus = () => page.evaluate(() => document.activeElement.className);
    await page.click(btn('2026000901')); expect('펼치면 초점이 칸으로', [await shown(), await state('2026000901'), await focus()].join(' '), '1 true cal-add cal-add'); await page.keyboard.press('Escape'); expect('Esc로 닫으면 단추로', [await shown(), await state('2026000901'), await focus()].join(' '), '0 false null cal-btn');
    await page.click(btn('2026000901')); await page.click(btn('B1')); expect('다른 공고를 누르면 그 칸 하나만', [await shown(), await state('2026000901'), await state('B1')].join(' '), '1 false null true cal-add'); await page.click(btn('B1')); expect('다시 누르면 닫힘', await shown(), 0);
    await page.click(btn('2026000901')); await page.click('.cal-x'); expect('「닫기」', [await shown(), await focus()].join(' '), '0 cal-btn');
    await page.evaluate(() => { window.opened = []; }); await page.click(btn('2026000901')); await page.click('.cal-go .btn-primary'); expect('고르지 않고 누르면 알림', [await page.textContent('.cal-msg'), await page.evaluate(() => window.opened.length)].join(' '), '넣을 날을 먼저 고르세요. 0'); await page.click('.cal-opt:nth-of-type(2)'); expect('고르면 알림이 사라짐', await page.textContent('.cal-msg'), '');
    await page.click('#f-region .chip[data-v="서울"]'); expect('지역을 바꿔 카드가 숨으면 닫힘', await shown(), 0); await page.click('#f-region .chip[data-v=""]'); await page.click(btn('2026000901')); await cat('offi'); expect('종류를 바꿔도 닫힘', await shown(), 0); await cat('apt');
    // 날짜별 목록: 그날 걸린 줄이 하나면 골라 둔다
    const day = async (d, n) => { await page.click(`#cal-body [data-day="${d}"]`); const b = await page.$(`#cal-day .cal-btn[aria-label="캘린더에 넣기: ${n.replace(/["\\]/g, '\\$&')}"]`); await b.click(); return page.$$eval('#cal-day .cal-opt', e => e.filter(x => x.querySelector('input').checked).map(x => x.textContent).join(',') || '고른 것 없음'); };
    expect('날짜별 목록: 그날 줄을 골라 둠', await day('2026-09-23', NAME), '1순위 해당지역9/23(수)'); expect('마감하는 날에 열면 마감하는 날', await day('2026-09-28', NAME), '2순위 마감하는 날9/28(월)'); await page.click('#cal-body [data-day="2026-09-24"]'); expect('다른 날을 누르면 닫힘', await shown(), 0);
    await cat('rent'); expect('그날 줄이 둘이면 고르지 않음', await day('2026-09-24', '대상마다 날이 다른 행복주택'), '고른 것 없음'); expect('상가·토지 탭 날짜별 목록에는 단추 없음', (await cat('land'), await page.$$eval('#cal-day li', e => e.length > 0) && await page.$$eval('#cal-day .cal-btn', e => e.length)), 0); await cat('apt');
    // 누르면 열리는 것과 통계
    await go(''); await page.click(btn('2026000901')); await page.click('.cal-opt:nth-of-type(2)'); asked = []; await page.click('.cal-go .btn:text-is("아이폰·다른 캘린더")'); await page.waitForTimeout(150); await page.click('.cal-go .btn:text-is("구글 캘린더")');
    expect('파일 쪽은 그 일정 파일, 구글 쪽은 새 창', [asked.join(), await page.evaluate(() => window.opened.length), page.url() === OUR + 'subscription-schedule.html'].join(' '), 'cal/2026000901-r1-local.ics 1 true');
    const layer = () => page.evaluate(() => JSON.stringify((window.dataLayer || []).map(a => [...a])));
    const EV = (m, t = 'apt') => ['event', 'calendar_add', { method: m, tab: t, page_location: OUR + 'subscription-schedule.html' }], events = async () => JSON.stringify(JSON.parse(await layer()).filter(a => a[0] === 'event'));
    expect('통계에는 방법과 탭 이름, 끝을 뗀 쪽 주소만', await events(), JSON.stringify([EV('file'), EV('google')])); expect('통계에 단지 이름이나 공고 번호가 없음', /기호|1단지|2026000901/.test(await layer() + await page.evaluate(() => (window.read || []).join())), false);
    await page.evaluate(() => { window.open = () => null; }); { const [q] = await Promise.all([page.waitForRequest('https://calendar.google.com/**'), page.click('.cal-go .btn:text-is("구글 캘린더")')]).catch(() => ['']); expect('새 창이 막히면 같은 창으로', q ? new URL(q.url()).pathname : '안 열림', '/calendar/render'); }
    // 홈의 일정 줄에서 오면 주소 끝에 날짜가 있다. 구글 통계는 정해 주지 않으면 그 주소를 통째로 붙인다
    await go('apt/2026-09-22'); await page.click(btn('2026000901')); await page.click('.cal-opt:nth-of-type(1)'); await page.click('.cal-go .btn:text-is("구글 캘린더")'); expect('날짜가 든 주소에서 눌러도 통계 주소에는 날짜 없음', [page.url().split('#')[1], await events()].join(' '), 'apt/2026-09-22 ' + JSON.stringify([EV('google')]));
    // 쪽을 열어 둔 사이에 없어진 일정 파일: 404 안내가 그 주소에서 나오지만 통계는 싣지 않고, 다음 쪽의 앞쪽 주소에도 공고 번호가 없다
    { const k = '2026000901-sp.ics', keep = ics[k]; delete ics[k]; await Promise.all([page.waitForURL('**/cal/' + k), page.click('.cal-go .btn:text-is("아이폰·다른 캘린더")')]); await page.waitForLoadState('load'); const a = await page.evaluate(() => [!!document.querySelector('main h1'), typeof window.gtag, typeof window.wcs_add, (window.read || []).length].join(' ')); await Promise.all([page.waitForURL('**/rent.html'), page.evaluate(() => { const l = document.createElement('a'); l.href = '/rent.html'; document.body.appendChild(l); l.click(); })]); await page.waitForLoadState('load');
      expect('없어진 일정 파일의 안내 쪽은 통계를 싣지 않음', a, 'true undefined undefined 0'); expect('그다음 쪽의 앞쪽 주소에 공고 번호 없음', await page.evaluate(() => document.referrer + ' ' + typeof window.gtag), OUR + ' function'); ics[k] = keep; }
    // 공고를 가리키는 주소
    await go('apt/n-2026000901'); await page.waitForTimeout(150); expect('공고 주소로 들어오면 그 카드에서 펼침', [await page.$eval(C('2026000901'), s => !!s.querySelector('.cal-add')), page.url().split('#')[1], await page.$eval(C('2026000901'), s => { const r = s.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; })].join(' '), 'true apt true');
    expect('통계가 읽은 주소에 공고 번호 없음', await page.evaluate(() => window.read.length > 0 && !/n-20/.test(window.read.join())), true); await go('rent/n-C1'); expect('다른 탭의 공고', [await page.$eval(C('C1'), s => !!s.querySelector('.cal-add')), await get('cal-title')].join(' '), 'true 2026년 9월 임대주택 모집');
    for (const [h, want] of [['apt/n-NONE', '2026년 9월 아파트 청약 0'], ['apt/n-"><b>', '2026년 9월 아파트 청약 0'], ['remn/2026-10-06', '2026년 10월 무순위·잔여세대 청약 0'], ['land', '2026년 9월 상가·토지 공고 0']]) { await go(encodeURI(h)); expect(`주소 #${h}`, [await get('cal-title'), await shown()].join(' '), want); }
    // 시각이 지나면 빠진다
    for (const [h, m, a, b] of [[8, 59, '접수9/21(월)*', '접수 시작하는 날9/21(월), 접수 마감하는 날9/22(화)'], [9, 0, '접수9/21(월)*', '접수 마감하는 날9/22(화)*'], [17, 29, '접수9/21(월)*', '접수 마감하는 날9/22(화)*'], [17, 30, '단추 없음', '접수 마감하는 날9/22(화)*']]) { await at(h, m); await go('remn'); expect(`오늘 ${h}시 ${m}분의 오늘 접수`, [await opts('G1'), await opts('G2')].join(' / '), a + ' / ' + b); }
    await at(9);
    // 좁은 폰에서 넓은 화면까지: 넘치거나 겹치지 않는다
    for (const w of [320, 360, 390, 500, 900, 1280, 1440]) { await page.setViewportSize({ width: w, height: 844 }); await go(''); const r = [];
      for (const s of [btn('2026000901'), '#cal-day .cal-btn']) { await page.click(s); r.push(await page.evaluate(() => { const box = e => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1, all = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent), p = document.querySelector('.cal-add');
        return [[document.documentElement.scrollWidth <= innerWidth && p.scrollWidth <= p.clientWidth + 1, '넘침'], [all('.cal-opt, .cal-go .btn, .cal-btn').every(e => e.scrollWidth <= e.clientWidth + 1), '글자 잘림'], [all('.cal-opt, .cal-go .btn').every(e => box(e).height >= 44), '44px보다 낮음'],
          [all('.sch-act, .cal-top').every(a => !hit(box(a.children[0]), box(a.children[1]))), '단추 겹침'], [(() => { const g = document.createRange(); g.selectNodeContents(p.querySelector('legend')); return !hit(box(p.querySelector('.cal-x')), box(g)); })(), '닫기와 제목 겹침']].filter(x => !x[0]).map(x => x[1]).join('·') || '없음'; })); }
      expect(`캘린더 칸에 넘치거나 겹치는 것(${w}px, 카드와 날짜별 목록)`, r.join(', '), '없음, 없음'); }
    // 낮은 화면: 펼친 뒤에도 닫은 뒤에도 누른 단추가 위의 머리에 가리지 않는다. 위에 다른 칸이 열려 있던 때도 보고, 단추가 안 보이게 내린 뒤 닫는 경우도 본다
    const still = async p => { let y = -1; for (let i = 0; i < 40; i++) { const n = await p.evaluate(() => scrollY); if (n === y) break; y = n; await p.waitForTimeout(100); } }, press = async (p, s, k, fr) => { await p.evaluate(([s, k, fr]) => { const e = document.querySelectorAll(s)[k]; window.scrollTo({ top: scrollY + e.getBoundingClientRect().top - innerHeight * fr, behavior: 'instant' }); }, [s, k, fr]); await still(p); await p.evaluate(([s, k]) => document.querySelectorAll(s)[k].click(), [s, k]); await still(p); };
    const seen = (p, s, k) => p.evaluate(([s, k]) => { const b = document.querySelectorAll(s)[k].getBoundingClientRect(), h = document.querySelector('.site-header').getBoundingClientRect().bottom, n = document.querySelector('.bottom-nav'), f = n && n.getClientRects().length ? n.getBoundingClientRect().top : innerHeight; return b.top >= h && b.bottom <= f; }, [s, k]);
    const low = async (p, w, h) => { const bad = []; await p.setViewportSize({ width: w, height: h }); for (const s of ['#sch-open .sch:not([hidden]) .cal-btn', '#cal-day .cal-btn']) for (const first of [false, true]) for (const fr of [.35, .8]) { await go('', p); await p.click('#cal-body [data-day="2026-09-22"]'); if (first) await press(p, s, 0, .5); await press(p, s, 1, fr); const a = await seen(p, s, 1); if (fr > .5) { await p.evaluate(s => window.scrollBy({ top: document.querySelectorAll(s)[1].getBoundingClientRect().bottom, behavior: 'instant' }), s); await still(p); } await p.keyboard.press('Escape'); await still(p); if (!a || !await seen(p, s, 1) || await p.$('.cal-add')) bad.push([s.slice(0, 9), first, fr, a].join(' ')); } return bad.join(', ') || '모두 보임'; };
    for (const [w, h] of [[360, 640], [390, 664], [1280, 720]]) expect(`낮은 화면에서 누른 단추(${w}x${h})`, await low(page, w, h), '모두 보임');
    await page.setViewportSize({ width: 390, height: 844 });
    // 앱 안의 화면과 아이폰
    { const A = 'Mozilla/5.0 (Linux; Android 15; SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.9.1)', I = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', out = [];
      for (const ua of [A, I, I + ' KAKAOTALK 25.1.0']) { const c = await browser.newContext({ ...KR, userAgent: ua, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', e => errors.push('캘린더: ' + e.message)); await c.clock.setFixedTime(KST(9));
        await c.route('**/*', r => { const u = new URL(r.request().url()), f = path.join(ROOT, decodeURIComponent(u.pathname)); return u.origin + '/' !== OUR ? r.abort() : u.pathname === '/subscription-schedule.html' ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }) : fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ path: f }) : r.fulfill({ status: 404, body: '' }); });
        await go('', p); await p.$eval(btn('2026000901'), b => b.click()); out.push(await p.$$eval('.cal-add .btn', e => e.map(x => x.textContent + (x.classList.contains('btn-primary') ? '*' : '')).join(', '))); if (ua === A) expect('네이버 앱의 낮은 화면에서 누른 단추(360x640)', await low(p, 360, 640), '모두 보임'); if (ua === A) expect('크롬으로 여는 주소에 공고 표시', await p.evaluate(() => window.Site.chromeUrl('#apt/n-2026000901')), 'intent://xn--989anm2s84p8on6teba611m.com/subscription-schedule.html#apt/n-2026000901#Intent;scheme=https;package=com.android.chrome;end'); await c.close(); }
      expect('네이버 앱, 아이폰, 아이폰 카카오톡의 단추 순서', out.join(' / '), '크롬으로 열기*, 구글 캘린더, 아이폰·다른 캘린더 / 아이폰·다른 캘린더*, 구글 캘린더 / 주소 복사*, 아이폰·다른 캘린더, 구글 캘린더'); }
    // 끄면 표시만 빠진 예전 쪽이 되고, 빈 자료와 다른 쪽에는 아무것도 없다
    const MARK = / data-[nk]="[^"]*"| data-t="\d[^"]*"| data-vary(?=[ >])|\n *<li><strong>캘린더에 넣기<\/strong>.*|\n?<script src="js\/cal-add\.js[^>]*><\/script>/g; body = render(data, 'nocal');
    expect('끄면 표시와 스크립트만 빠짐', [/ data-[nk]="| data-t="\d| data-vary|cal-add|캘린더에 넣기/.test(body), body.replace(/\s+/g, ' ') === html.replace(MARK, '').replace(/\s+/g, ' ')].join(' '), 'false true'); await go(''); expect('끄면 단추 없음', await page.$$eval('.cal-btn', e => e.length), 0); expect('끄면 달력과 목록은 그대로', [await get('n-open'), await page.$$eval('#cal-day li', e => e.length > 0)].join(' '), (await (async () => { body = html; await go(''); return await get('n-open'); })()) + ' true');
    const none = { fetched: null, since: null, items: [] }; expect('빈 자료에는 단추도 파일도 없음', [/ data-[nk]="|cal-add/.test(render(none)), render(none, 'cal')].join(' '), 'false {}');
    expect('LH 임대·공공분양 쪽과 홈에는 넣지 않음', [/ data-[nk]="|cal-add/.test(run('pages_lh.py', data)), / data-[nk]="|cal-add/.test(render(data, 'home')), ['lh-rental.html', 'public-sale.html', 'index.html'].some(f => /cal-add/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')))].join(' '), 'false false false');
    // 형식은 wrangler가 확장자를 보고 text/calendar로 올린다. /cal/* 에 형식을 적으면 없는 파일의 404 안내까지 일정 파일로 나간다
    expect('일정 파일은 저장소에 넣지 않고 배포 설정에도 따로 적지 않음', [/^\/cal\/$/m.test(fs.readFileSync(path.join(__dirname, '../.gitignore'), 'utf8')), /^\/cal\/|Content-Disposition:/im.test(fs.readFileSync(path.join(__dirname, 'cloudflare/_headers'), 'utf8'))].join(' '), 'true false');
    await ctx.close();
  }
  // 광고 배너 자리(2027-01-01): 홈은 머리 맨 앞 상시 배너, 나머지는 행사 배너 + 행사 뒤에 나올 상시 배너(보이는 것은 하나). HTML에서는 결과·본문 아래에 있고 제목 아래에 수수료 문구가 한 줄 있다.
  // 문서 쪽과 안내 글 목록에는 없다. 쿠팡 스크립트(g.js)는 어디에도 싣지 않는다
  { const norm = s => s.replace(/ class="promo [^"]*" id="[^"]*"/, '').replace(/\s+/g, ' ').trim(), bad = []; let ref = '', one = 0, two = 0;
    for (const f of PAGES.filter(f => f !== 'index.html')) {
      const h = fs.readFileSync(path.join(ROOT, f), 'utf8'), ps = [...h.matchAll(/<aside class="promo [\s\S]*?<\/aside>/g)].map(m => m[0]), guide = f.startsWith('guide-');
      const want = guide || TOOL_PAGES.includes(f) || /^(table-|form-|term-)/.test(f) || ['tables.html', 'forms.html', 'refs.html', 'glossary.html', 'checklist.html', 'policy.html', 'base-rate-history.html', 'bank-rates.html', 'apt-price.html', 'villa-price.html', 'officetel-price.html', 'rent-price.html', 'my-town.html', 'apt-weekly.html', 'housing-stats.html', 'subscription-schedule.html', 'subscription-results.html', 'lh-rental.html', 'public-sale.html', 'public-auction.html'].includes(f) ? 1 : 0;
      if (ps.filter(p => !/ data-from=/.test(p)).length !== want || ps.length > 2 || /<iframe/.test(h)) { bad.push(f + ' 배너 ' + ps.length + '개'); continue; }
      if (!want) continue;
      guide ? one++ : two++; if (!ref) ref = norm(ps[0]);
      if (norm(ps[0]) !== ref) bad.push(f + ' 내용 다름');
      if ((h.match(/class="promo-top-note"/g) || []).length !== 1 || h.indexOf('<aside class="promo ') < h.indexOf('</section>') || (TOOL_PAGES.includes(f) && h.indexOf('<aside class="promo ') < h.indexOf('class="next-calcs"'))) bad.push(f + ' 위치');
    }
    expect('광고 배너 자리와 내용', bad.slice(0, 5).join(', '), ''); expect('배너가 있는 쪽 수(안내 글 / 계산기·표·서식·용어·참고 자료)', one + ' / ' + (two > 90), PAGES.filter(f => f.startsWith('guide-')).length + ' / true');
    expect('쿠팡 스크립트를 싣지 않음', PAGES.filter(f => /<script[^>]*coupang|PartnersCoupang/.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))).join(), ''); }
  // 클라우드플레어 설정(2027-01-02): 쪽마다 넘김 규칙이 있고, .html 주소를 바꾸지 않으며, 검색 제외는 시험 주소에만. 배포본처럼 tools가 없는 사본은 건너뛴다
  { const dir = path.join(ROOT, 'tools/cloudflare'); if (fs.existsSync(dir)) { const rd = f => fs.readFileSync(path.join(dir, f), 'utf8'), lines = rd('_redirects').split('\n').filter(l => l && l[0] !== '#'), h = rd('_headers'), blocks = h.replace(/^#.*$/gm, '').split(/\n(?=\S)/).filter(b => /X-Robots-Tag/i.test(b));
    expect('클라우드플레어 넘김 규칙', lines.join('\n'), ['/ /index.html 200', '/index / 301', ...fs.readdirSync(ROOT).filter(f => /\.html$/.test(f) && f !== 'index.html').sort().map(f => `/${f.slice(0, -5)} /${f} 301`)].join('\n'));
    expect('클라우드플레어 설정: .html 유지·404 쪽·시험 주소 끔', [/"html_handling": "none"/, /"not_found_handling": "404-page"/, /"workers_dev": false/].every(r => r.test(rd('wrangler.jsonc'))), true);
    { const y = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8'), job = n => (y.split(new RegExp(`^  ${n}:$`, 'm'))[1] || '').split(/^  [a-z]+:$/m)[0];   // 네이버에는 방문자가 보는 곳에 올라간 뒤에 알리고, 우리 주소를 열 때는 이름을 적는다(Python-urllib은 403)
      expect('네이버 알림은 클라우드플레어에 올린 뒤', /needs: \[deploy, cloudflare\]/.test(job('indexnow')) && /indexnow\.py/.test(job('indexnow')) && !/python3 -I "\$D\/indexnow/.test(job('deploy')), true);
      expect('네이버 알림이 접속 이름을 적음', /urlopen\(url[,)]/.test(fs.readFileSync(path.join(ROOT, 'tools/data/indexnow.py'), 'utf8')), false); }
    expect('검색 제외는 시험 주소에만', blocks.length + ' ' + blocks.every(b => /^https:\/\/:worker\.:account\.workers\.dev\//.test(b.trim())), '1 true'); } }
  expect('홈 공공 사이트 주소 표시', await page.$$eval('#c-links .tile .dom', d => d.length === 13 && d.every(x => /^[a-z0-9.-]+\.kr$/.test(x.textContent))), true);
  expect('홈 분류 목록은 설명 없는 촘촘한 타일', await page.$$eval('.sec[id^="c-"] .tile', t => t.length > 30 && t.every(x => !x.querySelector('.d'))), true);
  await page.goto(BASE + 'base-rate-history.html'); expect('홈 기준금리 = 기준금리 이력', (await page.innerText('main')).includes(facts[0][1]), true);
  { const rows = await page.$$eval('main tbody tr', t => t.map(r => [...r.cells].map(c => c.textContent.trim()).join(' ')));   // 법정 전환율은 그때 산정 방식(2020-09-29부터 +2%p)
    expect('기준금리 이력 법정 전환율 그때 기준', ['2020-09-29 0.50% 산정 방식 변경 2.50%', '2020-05-28 0.50% -0.25%p 4.00%', '2017-11-30 1.50% +0.25%p 5.00%', '2014-08-14 2.25% -0.25%p 9.00%', '2013-05-09 2.50% -0.25%p 14.00%'].every(x => rows.includes(x)), true); }
  await fresh('hourly-wage.html'); expect('홈 최저임금 = 시급 계산기', (await get('out-min')) + '원', facts[2][1]);
  await page.goto(BASE + 'salary.html'); expect('홈 국민연금 = 연봉 계산기', (await page.innerText('main')).includes('국민연금 (' + facts[3][2].replace('근로자 부담 ', '') + ')'), true);
  { const m = /^(\d{4})년 ([\d.]+)%$/.exec(facts[3][3]);   // 연봉 계산기 「2027년 1월부터」 미리 보기가 켜져 있을 때만 홈 국민연금 칸에 내년 값이 붙는다
    expect('홈 국민연금 내년 값 = 연봉 계산기 미리 보기', facts[3][3] === '' ? (await page.$('#next-body')) === null : !!m && (await page.textContent('main')).includes(m[1] + '년 1월부터 국민연금 근로자 부담이 ' + String(+m[2] / 2) + '%'), true); }
  // 안내 글: 핵심 숫자 상자(값은 본문에 그대로), 계산기 버튼, 차례
  { const bad = [];
    for (const f of PAGES.filter(x => x.startsWith('guide-'))) {
      const h = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const plain = x => x.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
      const prose = plain((h.match(/<p class="lead">([\s\S]*?)<\/p>/) || ['', ''])[1] + ' ' + (h.match(/<div class="prose">([\s\S]*?)<\/div>\s*<div class="cta-box">/) || ['', ''])[1]);
      const vals = [...h.matchAll(/<div class="kn"><p class="v">(.*?)<\/p>/g)].map(m => plain(m[1]).trim());
      const cta = (h.match(/<a class="kn-cta" href="([^"]+)"/) || [])[1], box = (h.match(/<div class="cta-box">.*?href="([^"]+)"/) || [])[1];
      const toc = [...h.matchAll(/<details class="toc">[\s\S]*?<\/details>/g)].flatMap(m => [...m[0].matchAll(/href="#([^"]+)"/g)].map(x => x[1]));
      if (!vals.length) bad.push(f + ':숫자없음'); vals.filter(v => !prose.includes(v)).forEach(v => bad.push(f + ':' + v));
      if (!cta || cta !== box) bad.push(f + ':버튼'); toc.filter(id => !h.includes(`id="${id}"`)).forEach(id => bad.push(f + ':#' + id));
    }
    expect('안내 글 핵심 숫자·버튼·차례', bad.join(',') || '모두 맞음', '모두 맞음'); }
  await page.goto(BASE + 'guides.html');
  expect('안내 글 목록: 주제마다 4편만 보임', await page.$$eval('.guide-topic[id^="t-"]', s => s.every(x => [...x.querySelectorAll('.tool-card')].filter(c => !c.closest('details:not([open])')).length <= 4)), true);
  await page.goto(BASE + 'guides.html#t-loan'); await page.waitForTimeout(100);
  expect('안내 글 목록: #주제로 오면 펼침', await page.$eval('#t-loan-more', d => d.open), true);
  // 공유 카드(og:image, 2026-11): 모든 쪽의 그림이 있고 1200×630이며, 그린 카드가 지금 카드 내용(tools/og/cards.json)과 같은지
  { const cards = JSON.parse(fs.readFileSync(path.join(__dirname, 'og', 'cards.json'), 'utf8'));
    const drawn = JSON.parse(fs.readFileSync(path.join(__dirname, 'og', 'og_hashes.json'), 'utf8'));
    const jpgSize = b => { for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xFF) return null; const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m >= 0xC0 && m <= 0xC3) return b.readUInt16BE(i + 7) + 'x' + b.readUInt16BE(i + 5); i += 2 + len; } return null; };
    const bad = [];
    for (const f of PAGES) {
      const h = fs.readFileSync(path.join(ROOT, f), 'utf8');
      const m = h.match(/<meta property="og:image" content="https?:\/\/[^/]+\/([^"?]+)\?v=([0-9a-f]{8})">/);
      if (!m) { bad.push(f + ':태그'); continue; }
      const [, img, v] = m, c = cards[img];
      if (!c) { bad.push(f + ':' + img + ' 명세 없음'); continue; }
      if (c.hash.slice(0, 8) !== v) bad.push(f + ':?v 다름');
      if (drawn[img] !== c.hash) bad.push(f + ':' + img + ' 옛 그림(python3 tools/og/make_cards.py)');
      const fp = path.join(ROOT, img); if (!fs.existsSync(fp)) { bad.push(f + ':' + img + ' 없음'); continue; }
      if (jpgSize(fs.readFileSync(fp)) !== '1200x630') bad.push(f + ':' + img + ' 크기');
      if (!/<meta property="og:image:alt" content="[^"]{10,}">/.test(h)) bad.push(f + ':alt');
    }
    expect('공유 카드(og:image) 그림·크기·내용', bad.slice(0, 8).join(',') || '모두 맞음', '모두 맞음');
    const own = PAGES.filter(f => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/og:image" content="[^"]*\/(og\/[^"?]+)/) || [])[1] === 'og/' + f.replace('.html', '.jpg'));
    expect('자기 카드를 쓰는 쪽(계산기 + 안내 글)', own.length, TOOL_PAGES.length + PAGES.filter(f => f.startsWith('guide-')).length); }
  // 한글 줄바꿈·회색 대비·푸터 링크 크기 (2026-11)
  expect('한글은 낱말 단위로 줄바꿈', await page.$eval('h1', e => getComputedStyle(e).wordBreak), 'keep-all');
  const ratio = await page.evaluate(() => { const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => { x = x / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const probe = document.createElement('p'); probe.style.cssText = 'color:var(--ink-3);background:var(--bg)'; document.body.appendChild(probe); const s = getComputedStyle(probe); const a = lum(s.color), b = lum(s.backgroundColor); probe.remove(); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); });
  expect('회색 글자 대비 4.5:1 이상(종이색 바탕)', ratio >= 4.5, true);
  expect('푸터 링크 누르는 높이 32px 이상', await page.$$eval('.site-footer .footer-links a', a => a.length > 5 && a.every(x => x.getBoundingClientRect().height >= 32)), true);

  // ------------------------------------------------------------ 디자인 규칙 (2026-12-26): 글자 7단계·모서리 3단계·제목이 고정 머리에 가려지지 않음·스위치 손잡이
  { await page.setViewportSize({ width: 390, height: 844 }); const bad = [];
    for (const f of ['index.html', 'loan.html', 'year-end-tax.html', 'home-buying-cash.html', 'subscription-schedule.html', 'guides.html', 'guide-cash-to-buy-home.html', 'term-dsr.html', 'form-rent-receipt.html', 'checklist.html', 'policy.html']) { await page.goto(BASE + f);
      bad.push(...(await page.evaluate(() => { const r = new Set(), big = 'h1, .result-big, .result-big *, .badge-new, .brand, svg *';
        document.querySelectorAll('body *').forEach(e => { if (!e.getClientRects().length) return; const c = getComputedStyle(e);
          if (!e.matches(big) && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) && ![12, 13, 14, 15, 16, 18, 20].includes(parseFloat(c.fontSize))) r.add('글자 ' + c.fontSize + ' ' + (e.className || e.tagName));
          if (e.matches('.card, .stat, .tile, .tool-card, .field input[inputmode], .field select, .btn, .chip, .res, .sch') && !['14px', '10px', '999px'].includes(c.borderTopLeftRadius)) r.add('모서리 ' + c.borderTopLeftRadius + ' ' + e.className); }); return [...r]; })).map(x => f + ': ' + x)); }
    expect('글자·모서리가 정한 단계 안', bad.slice(0, 5).join(', ') || '없음', '없음');
    // 운영 주체는 개인(2026-12-27 운영자 확인): 소개 쪽 문장과 글의 author가 서로 맞는지
    { const a = fs.readFileSync(path.join(ROOT, 'about.html'), 'utf8').replace(/<[^>]*>/g, ''), org = PAGES.filter(f => /"author":\s*\{\s*"@type":\s*"Organization"/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
      expect('소개 쪽 개인 운영 표시', a.includes('개인 운영자 100lab이 만들고 운영합니다'), true); expect('author가 단체로 적힌 쪽', org.length, 0); }
    const hid = []; for (const w of [390, 1280, 1440]) { await page.setViewportSize({ width: w, height: 844 }); for (const u of ['index.html#c-rent', 'guides.html#t-loan', 'guide-cash-to-buy-home.html#s-3', 'about.html#how']) { await page.goto('about:blank'); await page.goto(BASE + u);
      const d = await page.evaluate(() => { const t = document.getElementById(location.hash.slice(1)); if (!t) return '없는 자리'; document.documentElement.style.scrollBehavior = 'auto'; t.scrollIntoView(); const gap = t.getBoundingClientRect().top - document.querySelector('.site-header').getBoundingClientRect().bottom, end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2; return gap >= 0 && (gap <= 40 || end) ? '' : Math.round(gap) + 'px'; }); if (d) hid.push(`${u}@${w} ${d}`); } }
    expect('# 주소로 들어온 제목이 고정 머리 바로 아래', hid.join(', ') || '모두', '모두');
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + 'acquisition-tax.html'); const was = await page.isChecked('#large'); await page.click('#large ~ .knob'); expect('스위치 손잡이를 눌러도 바뀜', await page.isChecked('#large'), !was);
    await page.setViewportSize({ width: 1280, height: 900 }); }

  // ------------------------------------------------------------ 서식·이미지
  console.log('--- 서식·이미지 ---');
  await page.goto(BASE + 'form-rent-receipt.html'); await page.fill('#payee', '홍길동'); await type('amount', '600000');
  expect('영수증 금액', await page.textContent('#receipt [data-from="amount"]'), '600,000원'); expect('영수증 한글', await get('amount-korean'), '(60만원)');
  // 관리비 칸(2026-12-22): 월세·관리비를 나눠 적고 합계, 세액공제 대상은 월세뿐이라는 문장이 영수증 안에
  expect('영수증 관리비 없음', await get('receipt-fee'), '0원'); expect('영수증 합계(관리비 없음)', await get('receipt-total'), '600,000원'); expect('영수증 문장(관리비 없음)', await get('receipt-line'), '위 금액을 월세로 정히 영수합니다.');
  await type('fee', '100000');
  expect('영수증 월세', await page.textContent('#receipt [data-from="amount"]'), '600,000원'); expect('영수증 관리비', await get('receipt-fee'), '100,000원');
  expect('영수증 합계', await get('receipt-total'), '700,000원'); expect('영수증 합계 한글', await get('amount-korean'), '(70만원)');
  expect('영수증 내역', await get('receipt-kind'), '월세·관리비'); expect('영수증 문장', await get('receipt-line'), '위 금액을 월세와 관리비로 정히 영수합니다.');
  expect('영수증 세액공제 안내', await get('receipt-note'), '※ 월세 세액공제 대상은 월세 600,000원뿐이며 관리비는 포함되지 않습니다.');
  await page.emulateMedia({ media: 'print' });
  expect('인쇄: 영수증 세액공제 안내 보임', await page.isVisible('#receipt-note'), true); expect('인쇄: 입력칸 숨김', await page.isVisible('#form-inputs'), false);
  await page.emulateMedia({ media: 'screen' });
  await page.goto(BASE + 'form-special-terms.html'); expect('특약 복사 버튼', await page.$$eval('[data-copy]', b => b.length), 23);
  expect('보증보험 특약은 잔금까지 반환', await page.$$eval('.term-list li', a => a.some(l => l.textContent.includes('보증보험 가입 조건부') && l.querySelector('.doc-text').textContent.includes('계약금·중도금·잔금 전액'))), true);
  await page.goto(BASE + 'form-notice.html'); expect('통지 서식에 지난 연도 없음', /20\d\d년 ○월/.test(await page.textContent('main')), false); expect('종료 통지는 2개월 전까지', (await page.textContent('main')).includes('만기 2개월 전까지 집주인에게 닿아야'), true);
  expect('통지 서식 다섯 가지와 복사 버튼', [await page.$$eval('h2[id^="h-doc-"]', e => e.length), await page.$$eval('#h-doc-terminate', e => e.length), await page.$$eval('[data-copy]', b => b.length)].join(' '), '6 1 6');
  await page.goto(BASE + 'salary.html?salary=60000000');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#image-btn')]);
  expect('연봉 이미지 저장', dl ? dl.suggestedFilename() : 'none', 'salary-result.png');
  if (dl && shots) await dl.saveAs(path.join(shots, 'salary-img.png'));

  // ------------------------------------------------------------ 스크린샷 (눈으로 확인용, 판정 없음)
  if (shots) {
    const shot = async (p, w, name) => {
      const pg = await ctx.newPage(); await pg.setViewportSize({ width: w, height: 900 });
      await pg.goto(BASE + p); await pg.waitForTimeout(300);
      await pg.screenshot({ path: path.join(shots, name), fullPage: true }); await pg.close();
    };
    await shot('index.html', 1440, 'home.png');
    await shot('renewal.html?start=2025-03-01&months=24&deposit=50000000&rent=600000', 390, 'renewal.png');
    await shot('salary.html?salary=50000000', 1440, 'salary.png');
    await shot('moving.html?moveDate=2026-10-01', 390, 'moving.png');
    await shot('glossary.html', 390, 'glossary.png');
    await shot('term-daehangryeok.html', 390, 'term.png');
    await shot('form-rent-receipt.html', 1440, 'receipt.png');
    await shot('table-acquisition-tax.html', 390, 'table.png');
    await shot('jeonse-insurance.html', 390, 'insurance.png');
    console.log('--- 스크린샷: ' + shots + ' ---');
  }

  // ------------------------------------------------------------ 통계는 우리 주소에서만 (2026-12)
  // 사이트를 통째로 복제한 곳의 방문이 우리 통계에 섞이지 않게. 다른 주소로 열어 통계 스크립트를 부르지 않는지 본다
  console.log('--- 통계는 우리 주소에서만 ---');
  await ctx.route('http://copy-test.example/**', r => {
    const p = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
    return fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ path: p }) : r.fulfill({ status: 404, body: '' });
  });
  await ctx.route('**googletagmanager.com/**', r => r.abort()); await ctx.route('**wcs.pstatic.net/**', r => r.abort());
  await page.goto('http://copy-test.example/salary.html');
  expect('다른 주소: 통계 스크립트를 부르지 않음', await page.$$eval('script[src*="googletagmanager"], script[src*="wcs.pstatic"]', n => n.length), 0);

  // ------------------------------------------------------------ 공유 링크의 입력값은 통계에 실리지 않는다 (2026-12-22)
  // 방문 통계는 주소를 통째로 보낸다. 우리 주소로 열고 두 통계 스크립트 자리에 주소를 적는 가짜를 넣어, 실제로 읽히는 주소를 본다
  console.log('--- 공유 링크와 통계 ---');
  { let r; const OUR = 'https://xn--989anm2s84p8on6teba611m.com/', asked = [];
    await ctx.route(OUR + '**', r => { asked.push(r.request().url()); let f = decodeURIComponent(new URL(r.request().url()).pathname); if (f === '/') f = '/index.html'; const p = path.join(ROOT, f);
      return f !== '/sw.js' && fs.existsSync(p) && fs.statSync(p).isFile() ? r.fulfill({ path: p }) : r.fulfill({ status: 404, body: '' }); });
    // 진짜 도구처럼 불린 때, 그 뒤 주소가 바뀔 때(pushState·replaceState·popstate)마다 주소를 적는다
    const spy = n => `(function(){var a=JSON.parse(sessionStorage.seen||'[]');function log(){a.push('${n} '+location.href+' '+document.referrer);sessionStorage.seen=JSON.stringify(a);}log();['pushState','replaceState'].forEach(function(k){var o=history[k];history[k]=function(){var r=o.apply(history,arguments);log();return r;};});window.addEventListener('popstate',log);window.addEventListener('hashchange',log);window.wcs_do=log;})();`;
    await ctx.unroute('**googletagmanager.com/**'); await ctx.unroute('**wcs.pstatic.net/**');
    await ctx.route('**googletagmanager.com/**', r => r.fulfill({ contentType: 'text/javascript', body: spy('GA') })); await ctx.route('**wcs.pstatic.net/**', r => r.fulfill({ contentType: 'text/javascript', body: spy('NA') }));
    const open = async u => { await page.goto('about:blank'); await page.goto(OUR + 'salary.html'); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); asked.length = 0; await page.goto('about:blank'); await page.goto(OUR + u); await page.waitForTimeout(120); };
    const seen = () => page.evaluate(() => JSON.parse(sessionStorage.seen || '[]')), dirty = async () => (await seen()).filter(x => /[?#&](v=|price|loan|salary|rent|deposit)/.test(x)).length;
    const Q = 'price=600000000&loan=240000000';
    for (const [n, u] of [['새 링크', 'home-buying-cash.html#v=' + Q], ['예전 링크', 'home-buying-cash.html?' + Q]]) {
      await open(u); expect(`${n}: 값이 채워짐`, await get('out-total'), '371,303,400'); expect(`${n}: 통계가 읽은 주소에 값 없음`, [(await seen()).length >= 2, await dirty(), page.url() === OUR + 'home-buying-cash.html'].join(' '), 'true 0 true');
      await page.reload(); await page.waitForTimeout(120); expect(`${n}: 새로 고쳐도 값이 남음`, [await get('out-total'), await dirty()].join(' '), '371,303,400 0'); }
    // 유입 꼬리표는 남기고 값만 지운다. 칸 이름이 없는 꼬리표는 값으로 치지 않는다
    await open('salary.html?utm_source=naver&salary=50000000&NaPm=ct%3Dabc'); expect('유입 꼬리표는 남김', [page.url().slice(OUR.length), await page.inputValue('#salary')].join(' '), 'salary.html?utm_source=naver&NaPm=ct%3Dabc 50,000,000');
    await open('salary.html?from=talk&x=%E0%A4%A'); expect('모르는 꼬리표·깨진 글자로 열어도 멀쩡함', [page.url().slice(OUR.length), await get('out-net'), await page.evaluate(() => document.getElementById('sticky-summary').classList.contains('show'))].join(' '), 'salary.html 0 false');
    // 링크 복사: 주소창과 통계에 값이 들어가지 않고, 복사한 링크는 서버로 가지 않는 # 뒤에 담긴다
    await open('home-buying-cash.html'); await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { window.copied = t; return Promise.resolve(); } } }); });
    await page.fill('#price', '600000000'); await page.fill('#loan', '240000000'); await page.click('#share-btn'); await page.waitForTimeout(60); const link = await page.evaluate(() => window.copied);
    expect('링크 복사 뒤 주소창·통계에 값 없음', [page.url() === OUR + 'home-buying-cash.html', await dirty()].join(' '), 'true 0'); expect('복사한 링크는 # 뒤에 값', link.startsWith(OUR + 'home-buying-cash.html#v=') && link.includes('price=600000000'), true);
    asked.length = 0; await page.goto('about:blank'); await page.goto(link); expect('복사한 링크로 열기, 서버로 간 주소에 값 없음', [await get('out-total'), asked.some(u => /price|loan/.test(u.split('#')[0]))].join(' '), '371,303,400 false');
    // 같은 계산기를 연 채 주소창에 링크를 붙여 넣으면 #만 바뀐다. 새로 열어 채우고 통계에는 남기지 않는다
    await page.evaluate(() => { sessionStorage.clear(); }); await page.evaluate(() => { location.href = '#v=price=900000000&loan=360000000'; }); await page.waitForTimeout(700);
    expect('열린 쪽에 링크를 붙여 넣어도 채움', [await page.inputValue('#price'), page.url() === OUR + 'home-buying-cash.html', await dirty()].join(' '), '900,000,000 true 0');
    await page.goto(OUR + 'fee.html'); await page.goBack(); await page.waitForTimeout(150); expect('뒤로 가기로 돌아와도 값이 남음', await page.inputValue('#price'), '900,000,000');
    // 「결과 보기」(#result)를 누른 뒤 새로 고치거나 다녀와도 값이 남고, 두 링크 사이를 오가면 그 링크의 값이 보인다
    await open('home-buying-cash.html#v=' + Q); await page.evaluate(() => document.querySelector('.sticky-summary a').click()); await page.waitForTimeout(80); await page.reload(); r = [await get('out-total')]; await page.goto(OUR + 'fee.html'); await page.goBack(); r.push(await get('out-total'), page.url().slice(OUR.length)); expect('「결과 보기」 뒤 새로 고침·뒤로 가기', r.join(' '), '371,303,400 371,303,400 home-buying-cash.html#result');
    const go = async f => { const w = page.waitForEvent('load'); await page.evaluate(f); await w; await page.waitForTimeout(60); return page.inputValue('#salary'); };
    await open('salary.html#v=salary=50000000'); r = [await go(() => { location.hash = '#v=salary=90000000'; }), await go(() => history.back()), await go(() => history.forward())]; expect('두 링크 사이 앞뒤로 가기', r.join(' '), '90,000,000 50,000,000 90,000,000');
    // 처음 값을 다시 맞추는 코드가 링크의 값을 덮지 않는다: 중과 유예를 끈 양도세, 부과 기간을 비운 중도상환수수료
    for (const [on, want] of [[0, '299,816,000'], [1, '141,966,000']]) { await open('capital-gains-tax.html#v=homes=2&acqDate=2015-01-05&acqPrice=500000000&saleDate=2026-04-01&salePrice=1000000000&adjArea=1&heavySuspended=' + on); expect(`양도세 링크의 유예 스위치 ${on}`, await get('out-total'), want); }
    await open('apartment-multiple.html'); await page.selectOption('#region', '서울 관악구'); await page.selectOption('#yearThen', '2006'); await page.selectOption('#yearNow', '2007'); r = await get('out-note');
    { const u = await page.evaluate(() => { let t; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: x => { t = x; return Promise.resolve(); } } }); document.getElementById('share-btn').click(); return t; }); await page.goto('about:blank'); await page.goto(u); expect('아파트 평균 매매가가 저절로 든 링크도 같은 결과', [/평균 매매가\(/.test(r), await get('out-note') === r].join(' '), 'true true'); }
    await open('prepayment.html#v=amount=100000000&feeRate=1.4&start=2024-10-01&period='); r = [await get('out-fee'), await get('out-note')]; await page.fill('#period', '36'); r.push(await get('out-fee') !== '0'); expect('부과 기간을 비운 링크', r.join(' '), '0 상환금액, 수수료율, 대출 실행일, 부과 기간을 입력하세요. true');
    // 기억하기를 켠 채 링크로 열고 고친 뒤 새로 고치면 고친 값이 먼저다
    await open('salary.html#v=salary=50000000'); await page.evaluate(() => { const t = document.getElementById('remember-toggle'); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true })); }); await page.fill('#salary', '60000000'); await page.reload(); expect('기억하기를 켰으면 고친 값이 먼저', await page.inputValue('#salary'), '60,000,000'); await page.evaluate(() => localStorage.clear());
    // 기억하기를 켠 채 두 링크를 열고 앞뒤로 가면 최근 값이 아니라 그 링크의 값이 나온다. 다른 쪽에 다녀온 것이면 고친 값이 남는다
    { const L = v => OUR + 'salary.html#v=salary=' + v, val = () => page.inputValue('#salary'), keep = () => page.evaluate(() => localStorage.setItem('jipcalc:remember', '1'));
      await open('salary.html'); await keep(); await page.goto(OUR + 'fee.html'); await page.goto(L(50000000)); r = [await val(), await go(() => { location.hash = '#v=salary=90000000'; }), await go(() => history.back()), await go(() => history.forward())]; expect('기억하기를 켠 채 두 링크 사이 앞뒤로 가기', r.join(' '), '50,000,000 90,000,000 50,000,000 90,000,000');
      await open('salary.html'); await keep(); await page.goto(OUR + 'fee.html'); await page.goto(L(50000000)); await page.goto(OUR + 'fee.html'); await page.goto(L(90000000)); await page.goBack(); await page.goBack(); r = [await val()]; await page.fill('#salary', '60000000'); await page.goForward(); await page.goBack(); r.push(await val()); expect('다른 쪽을 거쳐 앞 링크로 돌아가기, 고친 뒤 다녀오기', r.join(' '), '50,000,000 60,000,000'); }
    // 월세 계산기의 아주 예전 링크(홈으로 오던 것)와 가점 점수도 통계에 남지 않는다
    await open('index.html?rent=700000&deposit=10000000'); await page.waitForURL('**/rent.html'); await page.waitForTimeout(120); expect('홈으로 오던 예전 링크', [await page.inputValue('#rent'), await dirty()].join(' '), '700,000 0');
    await open('subscription-results.html#my=54'); expect('가점 점수도 통계에 없음', (await seen()).filter(x => /my=/.test(x)).length, 0);
    // 주소를 지우지 못하는 브라우저에서는 통계를 싣지 않는다
    { const p2 = await ctx.newPage(); await p2.addInitScript(() => { History.prototype.replaceState = () => { throw new Error('막힘'); }; }); await p2.goto(OUR + 'salary.html?salary=50000000'); expect('주소를 못 지우면 통계를 싣지 않고 계산은 됨', [await p2.$$eval('script[src*="googletagmanager"], script[src*="wcs.pstatic"]', n => n.length), await p2.inputValue('#salary')].join(' '), '0 50,000,000');
      await p2.click('.crumbs a'); await p2.waitForLoadState(); await p2.waitForTimeout(120); const s2 = await p2.evaluate(() => JSON.parse(sessionStorage.seen || '[]')); expect('그다음 쪽의 통계가 읽는 앞쪽 주소에도 값 없음', [s2.length >= 2, s2.filter(x => /salary=/.test(x)).length].join(' '), 'true 0'); await p2.close(); }
    // 서비스 워커: 예전 링크로 연 쪽을 담을 때 이름에도 내용에도 ? 뒤가 남지 않고, 오프라인에서는 그 링크로도 열린다
    { const on = {}, put = [], url = OUR + 'salary.html?salary=50000000', res = new Response('x'); Object.defineProperty(res, 'url', { value: url }); res.clone = () => res; let net = true;
      new Function('self', 'location', 'caches', 'fetch', fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'))({ addEventListener: (t, f) => { on[t] = f; } }, { origin: OUR.slice(0, -1) }, { open: async () => ({ put: (k, x) => put.push((k.url || k) + x.url) }), match: async k => k === '/salary.html' ? '열림' : '' }, async () => { if (!net) throw new Error('오프라인'); return res; });
      const ask = () => new Promise(ok => on.fetch({ request: { method: 'GET', mode: 'navigate', url, headers: new Headers() }, respondWith: ok }));
      await ask(); await new Promise(ok => setTimeout(ok, 5)); net = false; expect('서비스 워커: 예전 링크의 값을 담지 않고 오프라인에서도 열림', [put.join(), await ask()].join(' '), '/salary.html 열림'); }
    await ctx.unroute(OUR + '**'); }
  // 모든 계산기: 예시 버튼과 「지우기」 상태를 공유 링크로 다시 열어도 결과가 같아야 한다
  { const outs = () => page.evaluate(() => [...document.querySelectorAll('[id^="out-"],[id^="rows-"]')].map(e => e.id + '=' + e.textContent.trim()).join('\n')), diff = []; let n = 0;
    for (const f of PAGES) { const h = fs.readFileSync(path.join(ROOT, f), 'utf8'); if (!h.includes('id="calc-form"')) continue;
      for (const q of new Set([...h.matchAll(/data-preset="([^"]+)"/g)].map(m => m[1]))) { await page.goto('about:blank'); await page.goto(BASE + f); await page.evaluate(q => document.querySelector(`.chip[data-preset="${q}"]`).click(), q); const a = await outs(), u = await page.evaluate(() => { let t; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: x => { t = x; return Promise.resolve(); } } }); document.getElementById('share-btn').click(); return t; });
        await page.goto('about:blank'); await page.goto(u); n++; if (a !== await outs()) diff.push(f + ':' + q); } }
    expect(`모든 계산기 공유 링크 왕복(${n}가지)`, diff.join(',') || '같음', '같음'); expect('왕복 시험 수', n > 100, true); }

  console.log('JS 오류:', errors.length ? errors : '없음', '| 실패:', fails);
  await browser.close();
  process.exitCode = fails ? 1 : 0;
})();
