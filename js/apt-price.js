/* 아파트·빌라·오피스텔 실거래가: 시·군·구 표를 지역·면적으로 거르고, 지역 이름(#11350)을 누르면 그 지역 단지 목록을 받아 그린다.
   지역 값은 빌드가 표 줄마다 data-v에 넣어 둔 것이고(면적 셋 × 매매, 건수, 전세, 건수, 전세가율), 단지 값은 apt/<코드>.json에서 온다.
   빌라와 오피스텔은 파일 앞글자(data-pre)와 면적 구간이 다르고 동별 표가 더 있다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, A = window.AptPrice;
  var card = $('ap-region'); if (!card) return;   // 받은 자료가 없는 쪽
  var STALE_DAYS = 4, SHOW = 20, MAIN = ['서울', '경기', '인천'], BANDS = ['s', 'm', 'l'], BAND_NAME = {};
  var PRE = card.getAttribute('data-pre'), KIND = card.getAttribute('data-name'), UNIT = card.getAttribute('data-unit'), DONGS = 8;
  $$('#ap-band .chip').forEach(function (b) { BAND_NAME[b.getAttribute('data-v')] = '전용 ' + b.textContent; });
  var rows = $$('#ap-rows tr'), state = { zone: '서울', sido: '', band: card.getAttribute('data-band'), homeBand: '', max: SHOW, dongs: DONGS }, home = null, code = '', asked = 0;
  var title = document.title, h1 = $('ap-h1').textContent, sub = $('ap-sub').textContent;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  function paint() {
    var n = 0, k = BANDS.indexOf(state.band);
    rows.forEach(function (tr) {
      var r = tr.getAttribute('data-r'), on = state.zone === 'etc' ? MAIN.indexOf(r) < 0 && (!state.sido || r === state.sido) : r === state.zone;
      tr.hidden = !on; if (!on) return; n++;
      var v = tr.getAttribute('data-v').split('|')[k].split(','), td = tr.children;
      [[1, v[0], v[1]], [2, v[2], v[3]]].forEach(function (x) { td[x[0]].firstChild.textContent = x[1] ? A.won(+x[1]) : '—'; td[x[0]].lastChild.textContent = (+x[2]).toLocaleString('ko-KR') + '건'; });
      td[3].firstChild.textContent = v[4] ? (+v[4]).toFixed(1) + '%' : '—';
    });
    S.setText('ap-n', n + '곳'); $('ap-sido-f').hidden = state.zone !== 'etc'; S.fitTables();   // 지역마다 이름과 금액 길이가 달라 다시 맞춘다
  }
  function press(id, b) { $$('#' + id + ' .chip').forEach(function (o) { var on = o === b; o.classList.toggle('active', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
  function wire(id, set) { $(id).addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; press(id, b); set(b.getAttribute('data-v')); }); }

  // ---------------- 단지 목록 ----------------
  function stat() {
    var b = state.homeBand || state.band, g = home.g[b], few = ' (5건 미만)';
    $('ah-t').textContent = BAND_NAME[b]; window.PriceTrend(home.t, b, BAND_NAME[b]);
    S.setText('ah-s', g.s >= 5 ? A.won(g.sm) : '—'); S.setText('ah-j', g.j >= 5 ? A.won(g.jm) : '—'); S.setText('ah-r', g.p >= 5 ? g.r.toFixed(1) + '%' : '—');
    var out = [g.direct ? '직거래 ' + g.direct + '건' : '', g.cancel ? '해제 ' + g.cancel + '건' : ''].filter(Boolean).join('·');
    var cut = [g.renew ? '전세 갱신 ' + g.renew.toLocaleString('ko-KR') + '건' : '', g.odd ? '보증금이 100만원 단위가 아닌 ' + g.odd.toLocaleString('ko-KR') + '건' : ''].filter(Boolean).join('·');
    S.setText('ah-note', A.period(home.from, home.at) + ' 맺은 계약입니다. 매매 ' + g.s.toLocaleString('ko-KR') + '건' + (g.s < 5 ? few : '') + (out ? '(' + out + ' 제외)' : '') +
      ', 새 전세 ' + g.j.toLocaleString('ko-KR') + '건' + (g.j < 5 ? few : '') + (cut ? '(' + cut + ' 제외)' : '') + '.' + (g.s >= 5 && g.j >= 5 && g.p < 5 ? ' 전세가율은 매매와 새 전세가 둘 다 있는 ' + UNIT + (UNIT === '단지' ? '가' : '이') + ' 5곳보다 적어 비웠습니다.' : ''));
  }
  // 동별 표(빌라·오피스텔). 줄은 [동, 매매 수, 매매, 새 전세 수, 새 전세, 짝 수, 전세가율]이고 3건이 안 되는 칸은 「—」(시·군·구 값보다 낮춘 것은 동마다 계약이 적어서)
  function dongs() {
    var box = $('ad-rows'); if (!box) return;
    var all = home.g[state.homeBand || state.band].d || [], left = all.length - state.dongs; box.textContent = '';
    all.slice(0, state.dongs).forEach(function (d) {
      var tr = el('tr'), th = el('th', '', d[0]); th.scope = 'row'; tr.appendChild(th);
      [[d[1], d[2]], [d[3], d[4]]].forEach(function (x) { var td = el('td'); td.appendChild(el('b', '', x[0] >= 3 ? A.won(x[1]) : '—')); td.appendChild(el('small', '', x[0].toLocaleString('ko-KR') + '건')); tr.appendChild(td); });
      var r = el('td'); r.appendChild(el('b', '', d[5] >= 3 ? d[6].toFixed(1) + '%' : '—')); tr.appendChild(r); box.appendChild(tr);
    });
    $('ad-more').hidden = left <= 0; $('ad-more').textContent = '나머지 ' + left + '개 동 더 보기'; $('ad-tbl').hidden = !all.length; S.fitTables();
  }
  // 대출 한도 계산기에 함께 넘기는 규제값(js/dsr.js의 PRESETS·rule과 같은 기준, 2025-10-15 대책). 서울은 모두 규제지역이라 LTV 40%,
  // 경기는 섞여 있어 LTV를 넘기지 않고 화면에 적어 둔다. 금액 상한은 수도권만, 가산금리는 수도권 3.0·그 밖 0.75%p
  function loan(sido, v) {
    if (!A.zone.capital(sido)) return '&stress=0.75';
    return (sido === '서울' ? '&ltv=40' : '') + '&stress=3.0&cap=' + (v <= 150000 ? 600000000 : v <= 250000 ? 400000000 : 200000000);
  }
  function link(text, href) { var a = el('a', '', text); a.href = href; return a; }
  function cell(name, v, n) { var d = el('div'), dd = el('dd', '', v); d.appendChild(el('dt', '', name)); if (n) dd.appendChild(el('small', '', n)); d.appendChild(dd); return d; }
  function row(h) {   // 줄 순서는 js/apt-load.js 맨 위와 같다: 이름, 동, 준공, 면적, 구간, 매매, 건수, 전세, 건수, 전세가율
    var box = el('div', 'ap-home'), dl = el('dl'), go = el('p', 'go'), last = home.n.slice(home.n.lastIndexOf(' ') + 1);
    box.appendChild(el('h3', '', A.label(h)));
    box.appendChild(el('p', 'm', [h[1] + (h[10] ? ' ' + h[10] : ''), h[2] ? h[2] + '년 준공' : '', '전용 ' + h[3] + '㎡'].filter(Boolean).join(' · ')));
    dl.appendChild(cell('매매', h[5] ? A.won(h[5]) : '—', h[6] + '건')); dl.appendChild(cell('새 전세', h[7] ? A.won(h[7]) : '—', h[8] + '건')); dl.appendChild(cell('전세가율', h[9] ? h[9].toFixed(1) + '%' : '—'));
    box.appendChild(dl);
    if (h[5]) {
      var p = h[5] * 10000;
      if (h[7]) go.appendChild(link(PRE ? '보증보험 되는지' : '전세보증보험 되는지', 'jeonse-insurance.html#v=region=' + (A.zone.capital(home.s) ? 'metro' : 'other') + '&price=' + p + '&deposit=' + h[7] * 10000 + '&registered=1&broker=1'));
      if (h[7] && PRE) go.appendChild(link('전세 사기 체크', 'jeonse-fraud-check.html#v=price=' + p + '&deposit=' + h[7] * 10000));
      if (!PRE) go.appendChild(link('대출 한도', 'dsr.html#v=value=' + p + loan(home.s, h[5])));
      if (PRE === 'o-') go.appendChild(link('취득세', 'acquisition-tax.html#v=kind=nonhouse&price=' + p));
      else go.appendChild(link('필요한 현금', 'home-buying-cash.html#v=price=' + p + '&large=' + (h[3] >= 85 && h[4] === 'l' ? 1 : 0) + '&region=' + (A.zone.metro(home.s, last) ? 'metro' : 'other')));
      box.appendChild(go);
    }
    return box;
  }
  function list() {
    var hits = A.find(home.h, $('al-q').value, function (h) { return !state.homeBand || h[4] === state.homeBand; }), box = $('al-list');
    box.textContent = ''; hits.slice(0, state.max).forEach(function (h) { box.appendChild(row(h)); });
    S.setText('al-n', hits.length.toLocaleString('ko-KR') + '개'); var left = hits.length - state.max;
    $('al-more').hidden = left <= 0; $('al-more').textContent = left > SHOW ? '다음 ' + SHOW + '개 더 보기' : '나머지 ' + left + '개 더 보기';
    $('al-none').hidden = hits.length > 0; $('al-none').textContent = '맞는 ' + UNIT + (PRE ? '이' : '가') + ' 없습니다. 이름 일부나 동 이름' + (PRE ? ', 번지로' : '으로') + ' 찾아보세요. 최근 신고된 계약이 없는 ' + UNIT + (PRE ? '은' : '는') + ' 나오지 않습니다.';
  }
  function show(on) { card.hidden = on; $('ap-home').hidden = !on; }
  function toTable() {
    code = ''; home = null; asked++; show(false); document.title = title; $('ap-h1').textContent = h1; $('ap-sub').textContent = sub; S.fitTables();   // 숨어 있던 표라 보이고 나서 폭을 다시 맞춘다
  }
  function openHome(c, user) {
    var tr = rows.filter(function (r) { return r.querySelector('a').getAttribute('href') === '#' + c; })[0]; if (!tr) { toTable(); return; }
    var mine = ++asked; code = c; home = null; show(true);
    $('al-q').value = ''; state.homeBand = ''; state.max = SHOW; state.dongs = DONGS; if ($('ad-rows')) { $('ad-rows').textContent = ''; $('ad-more').hidden = true; } press('al-band', $$('#al-band .chip')[0]);
    ['ah-s', 'ah-j', 'ah-r'].forEach(function (i) { S.setText(i, '—'); }); $('ah-t').textContent = BAND_NAME[state.band]; $('al-list').textContent = ''; $('al-more').hidden = $('al-none').hidden = true; S.setText('al-n', '');
    var link_ = tr.querySelector('a'), small = link_.querySelector('small'), name = small ? small.textContent + ' ' + link_.lastChild.textContent : (tr.getAttribute('data-r') === link_.textContent.slice(0, 2) ? '' : tr.getAttribute('data-r') + ' ') + link_.textContent;
    $('ap-h1').textContent = name + ' ' + KIND + ' 시세'; $('ap-sub').textContent = (PRE ? '동과 건물마다' : '단지와 면적마다') + ' 최근 매매와 새 전세의 가운데값, 전세가율입니다'; document.title = name + ' ' + KIND + ' 실거래가·전세가율 — 전국부동산계산기';
    S.setText('ah-note', '불러오는 중입니다.'); window.PriceTrend(null); $('ah-town').href = 'my-town.html#' + c;
    if (user) { window.scrollTo(0, 0); $('ah-t').focus({ preventScroll: true }); }
    A.get(PRE + c).then(function (d) { if (mine !== asked) return; home = d; if (d.h[0]) $('al-q').placeholder = '예: ' + A.find(d.h, '')[0][1]; stat(); dongs(); list(); },
      function () { if (mine === asked) S.setText('ah-note', UNIT + ' 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.'); });
  }
  function route(user) { var m = /^#(\d{5})$/.exec(location.hash); if (m) { if (m[1] !== code) openHome(m[1], user); } else if (code && (!location.hash || location.hash === '#list')) toTable(); }   // #main(본문으로 건너뛰기) 같은 자리는 그대로 둔다

  wire('ap-zone', function (v) { state.zone = v; paint(); });
  wire('ap-band', function (v) { state.band = v; paint(); });
  $('ap-sido').addEventListener('change', function () { state.sido = this.value; paint(); });
  wire('al-band', function (v) { state.homeBand = v; state.max = SHOW; if (home) { stat(); dongs(); list(); } });
  $('al-q').addEventListener('input', function () { state.max = SHOW; if (home) list(); });
  if ($('ad-more')) $('ad-more').addEventListener('click', function () { state.dongs = Infinity; dongs(); });
  $('al-more').addEventListener('click', function () { state.max += SHOW; list(); });
  // 표로 돌아가기: 표에서 들어왔으면 뒤로 가기로 보던 자리까지, 바로 들어왔으면 표를 연다
  var came = false;
  $$('#ap-rows a').forEach(function (a) { a.addEventListener('click', function () { came = true; }); });
  document.querySelector('.ap-back a').addEventListener('click', function (e) { e.preventDefault(); if (came && location.hash === '#' + code) { came = false; history.back(); } else { history.replaceState(history.state, '', location.pathname); toTable(); window.scrollTo(0, 0); } });
  window.addEventListener('hashchange', function () { route(true); });
  $('ap-stale').hidden = S.daysBetween(S.parseDate(card.getAttribute('data-at')), S.today()) <= STALE_DAYS;
  S.setText('ap-n', rows.filter(function (r) { return !r.hidden; }).length + '곳');
  route(false);
})();
