/* 내 집 마련: 가진 돈과 소득, 희망 지역으로 살 수 있는 집값을 찾고 그 값 안에서 신고된 단지를 보여 준다 (2026-12-31).
   대출 한도와 지역별 비율은 js/dsr.js, 세금과 비용은 js/home-buying-cash.js의 식을 그대로 부른다. 비율이나 세율을 여기 적지 말 것.
   거래는 고른 시·군·구의 파일(apt/<코드>.json) 하나만 받고, 넣은 금액은 어디로도 보내지 않는다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, A = window.AptPrice, D = S.calcs.dsr, C = S.calcs['home-buying-cash'];

  var RULES_DATE = '2026년 12월 대출 규제와 취득세 기준, 생애최초 감면은 2027년 1월 시행 기준';
  var STEP = 100000;        // 살 수 있는 집값은 10만원 단위로 내린다
  var MAX_YEARS = 30;       // 수도권·규제지역 주택담보대출 만기(2025-06-28부터)
  var DEFAULT_RATE = 4.5, SHOW = 10;
  var ZONE = { reg: '규제지역', cap: '규제지역 밖 수도권', etc: '수도권 밖' };
  var BANDS = { '': [['', '모든 면적'], ['s', '60㎡ 이하'], ['m', '60~85㎡'], ['l', '85㎡ 초과']], 'v-': [['', '모든 면적'], ['s', '40㎡ 이하'], ['m', '40~60㎡'], ['l', '60㎡ 초과']] };

  function w(n) { return S.fmtWon(n) + '원'; }
  // 지역 목록은 시·군·구 칸의 선택지에 들어 있다(값: 코드, data-s: 시·도, data-z: 규제 구분, data-m: 특별시·광역시)
  var AREAS = $$('#sgg option').filter(function (o) { return o.value; }).map(function (o) { return { code: o.value, name: o.textContent, sido: o.getAttribute('data-s'), zone: o.getAttribute('data-z'), metro: o.hasAttribute('data-m') }; });
  function area(code) { return AREAS.filter(function (a) { return a.code === code; })[0] || null; }

  // 이 값의 집을 살 때 받을 수 있는 대출과 필요한 내 돈
  function at(i, price, large) {
    var r = D.rule(i.area.zone, i.buyer, price), b = D.calc({ income: i.income, value: price, ltv: r.ltv, senior: 0, existing: i.existing, rate: i.rate, years: i.years, stress: r.stress, dsr: D.DSR, cap: r.cap });
    var loan = Math.floor(b.limit);
    var c = C.calc({ price: price, loan: loan, have: i.have, tenant: 0, situation: 'one', large: large, firstHome: i.buyer === 'first', first300: i.first300, std: 0, metro: i.area.metro, discount: C.DISCOUNT, fee: null, agent: 0, move: 0, ratio: 10 });
    return { price: price, rule: r, bank: b, loan: loan, cost: c.cost, need: c.need };
  }
  // 집값이 오르면 필요한 내 돈도 늘어난다. 가진 돈으로 되는 가장 높은 값을 반으로 좁혀 가며 찾는다
  function reach(i, large) {
    var lo = 0, hi = Math.ceil(i.have * 6 / STEP) + 1;   // 대출은 집값의 80%까지라 가진 돈의 다섯 배를 넘지 못한다
    while (hi - lo > 1) { var m = Math.floor((lo + hi) / 2); if (at(i, m * STEP, large).need <= i.have) lo = m; else hi = m; }
    return at(i, lo * STEP, large);
  }

  function readInput() {
    var a = area($('sgg').value), years = Math.floor(S.parseNonNegative($('years').value)) || MAX_YEARS;
    return { have: S.parseMoney($('have').value), income: S.parseMoney($('income').value), noIncome: $('income').value.trim() === '', existing: S.parseMoney($('existing').value), buyer: $('buyer').value, first300: $('buyer').value === 'first' && $('first300').checked, area: a,
      rate: $('rate').value.trim() === '' ? DEFAULT_RATE : S.parseNonNegative($('rate').value), years: a && a.zone !== 'etc' ? Math.min(years, MAX_YEARS) : years, asked: years };
  }

  // ---------------- 지역 고르기 ----------------
  var painted = null;
  function areas() {
    var sido = $('sido'), sgg = $('sgg'), was = sgg.value, a = area(was);
    if (painted === null && a && !sido.value) sido.value = a.sido;   // 시·군·구만 담긴 주소로 열었을 때
    if (painted === sido.value) return;
    painted = sido.value; sgg.textContent = '';
    var mine = AREAS.filter(function (x) { return x.sido === sido.value; });
    [{ code: '', name: sido.value ? '시·군·구를 고르세요' : '시·도를 먼저 고르세요' }].concat(mine).forEach(function (x) { var o = document.createElement('option'); o.value = x.code; o.textContent = x.name; sgg.appendChild(o); });
    sgg.disabled = !mine.length; sgg.value = mine.length === 1 ? mine[0].code : mine.some(function (x) { return x.code === was; }) ? was : '';
  }

  // ---------------- 신고된 거래 ----------------
  var kind = '', band = '', max = SHOW, data = null, loaded = '', asked = 0, cur = null, top = null, topL = null;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function link(text, href, name) { var a = el('a', '', text); a.href = href; a.setAttribute('aria-label', name + ' ' + text); return a; }
  function isLarge(h) { return h[3] >= 85 && h[4] === 'l'; }
  function qs(o) { return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }
  function row(h) {   // 줄 순서는 js/apt-load.js 맨 위와 같다: 이름, 동, 준공, 면적, 구간, 매매, 건수…
    var li = el('li'), p = h[5] * 10000, x = at(cur, p, isLarge(h)), name = A.label(h), go = el('span', 'go');
    li.appendChild(el('b', 't', name)); li.appendChild(el('b', 'v', A.won(h[5])));
    li.appendChild(el('small', '', [h[1], h[2] ? h[2] + '년' : '', '전용 ' + h[3] + '㎡'].filter(Boolean).join(' · '))); li.appendChild(el('small', 'r', h[6] === 1 ? '1건' : h[6].toLocaleString('ko-KR') + '건의 가운데값'));
    go.appendChild(link('필요한 현금', 'home-buying-cash.html#v=' + qs({ price: p, loan: x.loan, have: cur.have, firstHome: cur.buyer === 'first' ? 1 : 0, first300: cur.first300 ? 1 : 0, large: isLarge(h) ? 1 : 0, region: cur.area.metro ? 'metro' : 'other' }), name));
    go.appendChild(link('대출 한도', 'dsr.html#v=' + qs({ income: cur.income, value: p, ltv: x.rule.ltv, existing: cur.existing, rate: cur.rate, years: cur.years, stress: x.rule.stress, cap: x.rule.cap || '' }), name));
    li.appendChild(go); return li;
  }
  function chips(id, list, on) {
    var box = $(id); box.textContent = '';
    list.forEach(function (x) { var b = el('button', 'chip' + (x[0] === on ? ' active' : ''), x[1]); b.type = 'button'; b.setAttribute('data-v', x[0]); b.setAttribute('aria-pressed', x[0] === on ? 'true' : 'false'); box.appendChild(b); });
  }
  function say(t) { S.setText('hd-note', t); }
  function deals() {
    var box = $('hd-list'), ok = cur && top && top.price > 0; box.textContent = ''; $('hd-more').hidden = true; $('hd-box').hidden = !ok; S.setText('hd-n', '');
    $('hd-go').hidden = !(cur && cur.area); if (cur && cur.area) { $('hd-town').href = 'my-town.html#' + cur.area.code; $('hd-all').href = (kind ? 'villa-price.html#' : 'apt-price.html#') + cur.area.code; $('hd-all').textContent = kind ? '이 지역 빌라 실거래가 모두' : '이 지역 아파트 실거래가 모두'; }
    if (!ok) { say('가진 돈과 소득, 희망 지역을 넣으면 살 수 있는 집값 안에서 신고된 거래가 여기에 나옵니다.'); return; }
    if (!data) return;
    var unit = kind ? '건물' : '단지', sold = data.h.filter(function (h) { return h[5] && (!band || h[4] === band); });
    var hits = A.find(sold, $('hd-q').value, function (h) { return h[5] * 10000 <= (isLarge(h) ? topL : top).price; }).sort(function (a, b) { return b[5] - a[5] || b[6] - a[6]; });
    hits.slice(0, max).forEach(function (h) { box.appendChild(row(h)); });
    S.setText('hd-n', hits.length.toLocaleString('ko-KR') + '개'); var left = hits.length - max;
    $('hd-more').hidden = left <= 0; $('hd-more').textContent = left > SHOW ? '다음 ' + SHOW + '개 더 보기' : '나머지 ' + left + '개 더 보기';
    say(A.period(data.from, data.at) + ' 맺은 매매 계약을 ' + unit + '와 면적마다 묶은 가운데값입니다. ' + (sold.length ? '매매가 있는 ' + sold.length.toLocaleString('ko-KR') + '개 가운데 ' + (hits.length ? hits.length.toLocaleString('ko-KR') + '개가 조건에 맞고, 값이 높은 순서입니다.' : '조건에 맞는 것이 없습니다.') : '이 조건으로 신고된 매매가 없습니다.'));
  }
  function load() {   // 지역이나 집 종류가 바뀌었을 때만 받는다
    var key = cur && top && top.price > 0 ? kind + cur.area.code : ''; if (key === loaded) { deals(); return; }
    loaded = key; data = null; max = SHOW; var mine = ++asked; deals(); if (!key) return;
    say('불러오는 중입니다.');
    A.get(key).then(function (d) { if (mine === asked) { data = d; deals(); } }, function (e) { if (mine !== asked) return; loaded = ''; say(e && e.message === '404' ? '이 지역의 실거래가 자료를 아직 받지 못했습니다.' : '실거래가를 불러오지 못했습니다. 잠시 뒤 다시 눌러 보세요.'); });
  }

  var last = null;
  function render(i) {
    var need = [i.have > 0 ? '' : '가진 돈', i.noIncome ? '1년 소득' : '', i.area ? '' : '희망 지역'].filter(Boolean), blank = !(i.have > 0) && i.noIncome && !i.area, full = !need.length;
    cur = full ? i : i.area ? { area: i.area } : null; top = full ? reach(i, false) : null; topL = full ? reach(i, true) : null;
    var t = top, dash = blank ? '0' : '—';   // 하나만 넣은 때 0원으로 적으면 못 사는 것으로 읽힌다
    S.setText('out-total', full ? S.fmtWon(t.price) : dash); S.setText('sticky-monthly', full ? w(t.price) : need[0] + '을 넣어 주세요');
    S.setText('out-loan', full ? S.fmtWon(t.loan) : dash); S.setText('out-monthly', full ? S.fmtWon(t.bank.monthly) : dash); S.setText('out-cost', full ? S.fmtWon(t.cost) : dash);
    S.setText('bd-zone', i.area ? i.area.sido + ' ' + (i.area.name === '세종시' ? '' : i.area.name + ' ') + '· ' + ZONE[i.area.zone] : '—');
    S.setText('bd-ltv-k', full ? '집값 기준 (LTV ' + t.rule.ltv + '%)' : '집값 기준 (LTV)'); S.setText('bd-ltv', full ? w(t.bank.ltvLimit) : '—');
    S.setText('bd-dsr-k', full ? '소득 기준 (DSR ' + D.DSR + '%, 금리 ' + S.fmtRate(i.rate) + '% + ' + S.fmtRate(t.rule.stress) + '%p)' : '소득 기준 (DSR)'); S.setText('bd-dsr', full ? w(t.bank.dsrLimit) : '—');
    S.setText('bd-cap', full ? (t.rule.cap ? w(t.rule.cap) : '없음') : '—'); S.setText('bd-loan', full ? w(t.loan) : '—');
    S.setText('rules-date', RULES_DATE);
    S.setText('out-note', blank ? '가진 돈과 1년 소득, 희망 지역을 넣으면 바로 계산됩니다.' : !full ? need.join(', ') + '을 넣으면 계산됩니다.' :
      !t.price ? '가진 돈이 적어 살 수 있는 집값이 나오지 않습니다.' :
      '가진 돈 ' + S.fmtKorean(i.have) + '과 대출 ' + S.fmtKorean(t.loan) + '으로 집값과 세금, 비용까지 내는 가장 높은 값입니다. 대출은 ' + { LTV: '집값 기준(LTV)', DSR: '소득 기준(DSR)', '금액 상한': '금액 상한' }[t.bank.binding] + '에 먼저 걸립니다. ' +
      (topL.price < t.price ? '전용 85㎡를 넘는 집은 세금이 더 붙어 ' + S.fmtKorean(topL.price) + '까지입니다. ' : '') + (i.asked > i.years ? '수도권과 규제지역은 만기를 ' + MAX_YEARS + '년으로 보았습니다. ' : '') + '은행 심사 결과와 다를 수 있습니다.');
    $('zone-note').hidden = !(i.area && i.area.zone === 'reg'); $('one-note').hidden = i.buyer !== 'one'; $('first300-field').hidden = i.buyer !== 'first';
    last = { i: i, t: t, full: full }; load();
  }

  S.ready(function () {
    chips('hd-band', BANDS[''], '');
    S.wireCalc({
      key: 'my-home',
      recalc: function () { areas(); render(readInput()); },
      preset: function (name) {
        var p = { a: [200000000, 70000000, 'first', '41360'], b: [500000000, 100000000, 'none', '11350'], c: [150000000, 60000000, 'first', '30170'] }[name];
        S.setMoney('have', p ? p[0] : null); S.setMoney('income', p ? p[1] : null); $('existing').value = ''; $('rate').value = DEFAULT_RATE; $('years').value = MAX_YEARS; $('buyer').value = p ? p[2] : 'first'; $('first300').checked = false;
        $('sido').value = p ? area(p[3]).sido : ''; areas(); $('sgg').value = p ? p[3] : '';
      },
      share: function () { return { title: '살 수 있는 집값', text: '[내 집 마련] ' + (last.full ? last.i.area.sido + ' ' + last.i.area.name + ' · 가진 돈 ' + S.fmtKorean(last.i.have) + '\n살 수 있는 집값 ' + S.fmtKorean(last.t.price) + ' · 대출 ' + S.fmtKorean(last.t.loan) : '가진 돈과 소득으로 살 수 있는 집값') }; },
      card: function () {
        var t = last.t;
        return { file: 'my-home-result', title: '내 집 마련', kicker: last.full ? '가진 돈 ' + S.fmtKorean(last.i.have) + ' · 연소득 ' + S.fmtKorean(last.i.income) : '가진 돈과 소득, 희망 지역을 넣어야 계산됩니다', big: last.full ? S.fmtWon(t.price) : '—', unit: last.full ? '원' : '',
          rows: last.full ? [['희망 지역', last.i.area.sido + ' ' + last.i.area.name], ['받을 수 있는 대출', w(t.loan)], ['매달 갚는 돈', w(t.bank.monthly)], ['세금과 비용', w(t.cost)]] : [], note: RULES_DATE + '. 참고용 추정이며 은행 심사 결과와 다를 수 있습니다.' };
      }
    });
    $('hd-kind').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; kind = b.getAttribute('data-v'); band = ''; $$('#hd-kind .chip').forEach(function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); }); chips('hd-band', BANDS[kind], ''); load(); });
    $('hd-band').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; band = b.getAttribute('data-v'); max = SHOW; $$('#hd-band .chip').forEach(function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); }); load(); });
    $('hd-q').addEventListener('input', function () { max = SHOW; deals(); });
    $('hd-more').addEventListener('click', function () { var n = max; max += SHOW; deals(); var f = $('hd-list').children[n]; if (f) f.querySelector('a').focus({ preventScroll: true }); });
  });
})();
