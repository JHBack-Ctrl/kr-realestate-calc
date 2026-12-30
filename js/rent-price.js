/* 월세 시세: 시·군·구 표(#offi·#villa·#apt) → 지역(#o-11110) → 건물. 셈은 tools/build/pages_rent.py와 같은 식이다.
   맞춘 월세 = 월세 + (보증금 - 맞출 보증금) × 전환율 ÷ 12. 표는 apt/r-<글자>.json, 건물마다 계약은 apt/r-<글자>-<코드>.json에서 받는다.
   고른 건물은 주소에도 제목에도 넣지 않는다(방문 통계가 주소와 제목을 읽는다). 뒤로 가기가 되도록 history.state에만 둔다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, A = window.AptPrice, card = $('rp-region');
  if (!card) return;   // 받은 자료가 없는 쪽
  var C = JSON.parse($('rp-conf').textContent), MAIN = ['서울', '경기', '인천'], MIN_N = 5, DONG_N = 3, SHOW = 20, DONGS = 8, DEALS = 10, AREAS = 8, STALE_DAYS = 4;
  var KEY = {}; Object.keys(C.kinds).forEach(function (k) { KEY[C.kinds[k].key] = k; });
  var st = { kind: C.first, zone: '서울', sido: '', band: C.kinds[C.first].band, base: C.kinds[C.first].base };
  var lines = null, asked = 0, code = '', region = null, regionAsked = 0, max = SHOW, dongMax = DONGS, one = null, area = 0, dealMax = DEALS, came = false, cameOne = false;
  var title = document.title, h1 = $('rp-h1').textContent, sub = $('rp-sub').textContent;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function n(v) { return v.toLocaleString('ko-KR'); }
  function money(v) { return n(v) + '만원'; }
  function range(a, b) { return n(a) + '만~' + money(b); }

  // ---------------- 셈 (pages_rent.py의 adj·quart·stat과 같다) ----------------
  function adj(d, m, base) { return m + (d - base) * C.rate / 1200; }
  function r2(v) { return Math.floor(v + 0.5); }
  function quart(v, p) { var i = (v.length - 1) * p, k = Math.floor(i); return v[k] + (v[Math.min(k + 1, v.length - 1)] - v[k]) * (i - k); }
  function stat(deals, base, min) {
    var v = deals.map(function (c) { return adj(c[2], c[3], base); }).sort(function (a, b) { return a - b; });
    if (v.length < min || r2(quart(v, 0.5)) < 1) return null;
    return [r2(quart(v, 0.5)), Math.max(0, r2(quart(v, 0.25))), r2(quart(v, 0.75))];
  }

  // ---------------- 고르는 단추 ----------------
  function chips(id, vals, on) {
    var box = $(id); box.textContent = '';
    vals.forEach(function (x) { var b = el('button', 'chip' + (x[0] === on ? ' active' : ''), x[1]); b.type = 'button'; b.setAttribute('data-v', x[0]); b.setAttribute('aria-pressed', x[0] === on ? 'true' : 'false'); box.appendChild(b); });
  }
  function press(id, v) { $$('#' + id + ' .chip').forEach(function (o) { var on = o.getAttribute('data-v') === String(v); o.classList.toggle('active', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
  function wire(id, set) { $(id).addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) { press(id, b.getAttribute('data-v')); set(b.getAttribute('data-v')); } }); }
  function setKind(k) {
    if (k === st.kind) return;
    var K = C.kinds[k]; st.kind = k; st.band = K.band; st.base = K.base; lines = null;
    ['rp-band', 'rh-band'].forEach(function (i) { chips(i, K.bands, K.band); });
    ['rp-base', 'rh-base', 'ro-base'].forEach(function (i) { chips(i, K.bases.map(function (b) { return [b, A.won(b) + '원']; }), K.base); });
    $$('.ap-kind a').forEach(function (a) { var on = a.getAttribute('href') === '#' + k; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    $('rp-rows').textContent = ''; table();
  }

  // ---------------- 시·군·구 표 ----------------
  function shown(sido) { return st.zone === 'etc' ? MAIN.indexOf(sido) < 0 && (!st.sido || sido === st.sido) : sido === st.zone; }
  function count() {
    var k = 0; $$('#rp-rows tr').forEach(function (tr) { tr.hidden = !shown(tr.getAttribute('data-r')); if (!tr.hidden) k++; });
    S.setText('rp-n', k + '곳'); $('rp-sido-f').hidden = st.zone !== 'etc'; say(k ? '' : '이 지역에는 최근 신고된 새 월세 계약이 없습니다.'); S.fitTables();
  }
  function say(t) { $('rp-none').textContent = t; $('rp-none').hidden = !t; }
  function paint() {
    var K = C.kinds[st.kind], b = 3 + K.bands.map(function (x) { return x[0]; }).indexOf(st.band), i = 1 + 3 * K.bases.indexOf(st.base), box = $('rp-rows'), hold = document.createDocumentFragment();
    lines.forEach(function (x) {
      var v = x[b], tr = el('tr'), th = el('th'), a = el('a'), td = el('td'); tr.setAttribute('data-r', x[1]); th.scope = 'row'; a.href = '#' + K.key + '-' + x[0];
      if (MAIN.indexOf(x[1]) < 0 && x[1] !== x[2].slice(0, 2)) a.appendChild(el('small', '', x[1]));
      a.appendChild(document.createTextNode(x[2])); th.appendChild(a); tr.appendChild(th);
      td.appendChild(el('b', '', v[i] ? money(v[i]) : '—')); td.appendChild(el('small', '', n(v[0]) + '건')); tr.appendChild(td);
      tr.appendChild(el('td', '', v[i] ? range(v[i + 1], v[i + 2]) : '—')); hold.appendChild(tr);
    });
    box.textContent = ''; box.appendChild(hold); S.setText('rp-base-t', A.won(st.base) + '원'); count();
  }
  function table() {   // 처음 표는 HTML에 있고, 종류·면적·보증금을 바꿀 때 받는다
    if (lines) { paint(); return; }
    var mine = ++asked, k = st.kind;
    A.get('r-' + C.kinds[k].key).then(function (d) { if (mine !== asked) return; lines = d.r; paint(); }, function () { if (mine !== asked) return; $('rp-rows').textContent = ''; S.setText('rp-n', ''); say('월세 자료를 불러오지 못했습니다. 잠시 뒤 면적이나 보증금을 다시 눌러 보세요.'); });
  }

  // ---------------- 지역: 요약, 동별 표, 건물 목록 ----------------
  function band(h) { return h[4].filter(function (c) { return c[1] === st.band; }); }
  function regionPaint() {
    if (!region) return;
    var all = [], by = {}, K = C.kinds[st.kind], s, x = region.x;
    region.b.forEach(function (h) { var d = band(h); if (!d.length) return; all = all.concat(d); (by[h[1]] = by[h[1]] || []).push.apply(by[h[1]], d); });
    s = stat(all, st.base, MIN_N); S.setText('rh-m', s ? money(s[0]) : '—'); S.setText('rh-q', s ? range(s[1], s[2]) : '—');
    var cut = [x.renew ? '갱신 ' + n(x.renew) + '건' : '', x.odd ? '보증금이 100만원 단위가 아닌 ' + n(x.odd) + '건' : ''].filter(Boolean).join(', ');
    S.setText('rh-note', A.period(region.from, region.at) + ' 맺은 새 월세 계약 ' + n(all.length) + '건을 보증금 ' + A.won(st.base) + '원으로 맞췄습니다.' + (all.length && all.length < MIN_N ? ' ' + MIN_N + '건보다 적어 가운데값은 비웠습니다.' : all.length && !s ? ' 이 보증금으로 맞추면 월세가 남지 않습니다. 보증금을 낮춰 고르세요.' : '') + (cut ? ' 이 지역의 ' + K.name + ' 전체에서 ' + cut + '은 뺐습니다.' : ''));
    var names = Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length || a.localeCompare(b, 'ko'); }), box = $('rd-rows'), left = names.length - dongMax; box.textContent = '';
    names.slice(0, dongMax).forEach(function (d) {
      var v = stat(by[d], st.base, DONG_N), tr = el('tr'), th = el('th', '', d), td = el('td'); th.scope = 'row'; tr.appendChild(th);
      td.appendChild(el('b', '', v ? money(v[0]) : '—')); td.appendChild(el('small', '', n(by[d].length) + '건')); tr.appendChild(td); tr.appendChild(el('td', '', v ? range(v[1], v[2]) : '—')); box.appendChild(tr);
    });
    $('rd-tbl').hidden = $('rd-t').hidden = !names.length; $('rd-more').hidden = left <= 0; $('rd-more').textContent = '나머지 ' + left + '개 동 더 보기';
    list(); S.fitTables();
  }
  function asHome(h, cnt, i) { return [h[0], h[1], h[2], 0, '', 0, cnt, 0, 0, 0, h[3], i]; }   // apt-load.js의 find·label이 읽는 줄 모양. 끝은 region.b에서의 자리
  function meta(h) { return [h[1] + (h[3] ? ' ' + h[3] : ''), h[2] ? h[2] + '년 준공' : ''].filter(Boolean).join(' · '); }
  function list() {
    var rows = []; region.b.forEach(function (h, i) { var c = band(h).length; if (c) rows.push(asHome(h, c, i)); });
    var hits = A.find(rows, $('rl-q').value), box = $('rl-list'), left = hits.length - max; box.textContent = '';
    hits.slice(0, max).forEach(function (x) {
      var h = region.b[x[11]], d = band(h), v = stat(d, st.base, 1), as = d.map(function (c) { return c[0]; }), lo = Math.min.apply(null, as), hi = Math.max.apply(null, as), b = el('button', 'ld-item'); b.type = 'button';
      b.appendChild(el('b', '', A.label(x))); b.appendChild(el('span', '', meta(h) + ' · 전용 ' + (lo === hi ? lo : lo + '~' + hi) + '㎡')); b.appendChild(el('span', 'rp-v', (v ? '월 ' + money(v[0]) : '월세 —') + ' (' + n(d.length) + '건)'));
      b.addEventListener('click', function () { cameOne = true; history.pushState({ rent: id(h) }, '', location.hash); openOne(h, true); });
      box.appendChild(b);
    });
    S.setText('rl-n', n(hits.length) + '곳'); $('rl-more').hidden = left <= 0; $('rl-more').textContent = left > SHOW ? '다음 ' + SHOW + '곳 더 보기' : '나머지 ' + left + '곳 더 보기';
    $('rl-none').hidden = hits.length > 0; $('rl-none').textContent = '맞는 건물이 없습니다. 이름 일부나 동 이름, 번지로 찾아보거나 전용면적을 바꿔 보세요. 최근 신고된 새 월세가 없는 건물은 나오지 않습니다.';
  }

  // ---------------- 건물 ----------------
  function id(h) { return h.slice(0, 4).join('|'); }
  function openOne(h, user) {
    var by = {}, d = band(h), best; one = h; dealMax = DEALS; h[4].forEach(function (c) { by[c[0]] = (by[c[0]] || 0) + 1; });
    (d.length ? d : h[4]).forEach(function (c) { if (best == null || by[c[0]] > by[best] || (by[c[0]] === by[best] && c[0] < best)) best = c[0]; }); area = best;
    var as = Object.keys(by).map(Number).sort(function (a, b) { return by[b] - by[a] || a - b; }).slice(0, AREAS); if (as.indexOf(area) < 0) as[as.length - 1] = area;
    var opts = as.sort(function (a, b) { return a - b; }).map(function (a) { return [a, a + '㎡']; }); if (Object.keys(by).length > 1) opts.push([0, '전체']);
    chips('ro-area', opts, area); $('ro-t').textContent = A.label(asHome(h, 0, 0)); S.setText('ro-m', meta(h));
    view('rp-one'); onePaint(); if (user) { window.scrollTo(0, 0); $('ro-t').focus({ preventScroll: true }); }
  }
  function onePaint() {
    var d = one[4].filter(function (c) { return !area || c[0] === area; }), v = stat(d, st.base, 1), box = $('ro-rows'), left = d.length - dealMax; box.textContent = '';
    S.setText('ro-k', d.length > 1 ? '맞춘 월세의 가운데값' : '맞춘 월세'); S.setText('ro-v', v ? money(v[0]) : '—'); S.setText('ro-n', n(d.length) + '건');
    d.slice(0, dealMax).forEach(function (c) {
      var tr = el('tr'), th = el('th', '', c[4] ? +c[4].slice(2) + '월' : '—'), a = r2(adj(c[2], c[3], st.base)); th.scope = 'row';
      th.appendChild(el('small', '', [c[5] ? (+c[5] < 0 ? '지하 ' + -c[5] : c[5]) + '층' : '', c[0] + '㎡'].filter(Boolean).join(' · '))); tr.appendChild(th);
      tr.appendChild(el('td', '', A.won(c[2]) + ' / ' + n(c[3]) + '만')); var td = el('td'); td.appendChild(el('b', '', a < 1 ? '—' : money(a))); tr.appendChild(td); box.appendChild(tr);
    });
    $('ro-more').hidden = left <= 0; $('ro-more').textContent = '나머지 ' + left + '건 더 보기';
    $('ro-go').hidden = $('ro-gone').hidden = !v;
    if (v) { var q = 'deposit=' + st.base * 10000 + '&rent=' + v[0] * 10000; $('ro-rent').href = 'rent.html#v=' + q; $('ro-conv').href = 'conversion.html#v=mode=m2j&' + q; }
    S.fitTables();
  }

  // ---------------- 화면 바꾸기 ----------------
  function view(w) { [['rp-region', card], ['rp-home', $('rp-home')], ['rp-one', $('rp-one')]].forEach(function (x) { x[1].hidden = x[0] !== w; }); if ($('rs-tbl')) $('rs-tbl').closest('section').hidden = w !== 'rp-region'; }
  function toTable() { code = ''; region = one = null; regionAsked++; view('rp-region'); document.title = title; $('rp-h1').textContent = h1; $('rp-sub').textContent = sub; count(); }
  function toRegion(user) { one = null; view('rp-home'); regionPaint(); if (user) $('rl-t').scrollIntoView(); }
  function openRegion(c, user) {
    var mine = ++regionAsked, K = C.kinds[st.kind]; code = K.key + '-' + c; region = one = null; max = SHOW; dongMax = DONGS; view('rp-home'); $('rh-town').href = 'my-town.html#' + c;
    $('rl-q').value = ''; $('rl-list').textContent = $('rd-rows').textContent = ''; ['rd-tbl', 'rd-t', 'rd-more', 'rl-more', 'rl-none'].forEach(function (i) { $(i).hidden = true; }); S.setText('rl-n', ''); S.setText('rh-m', '—'); S.setText('rh-q', '—'); S.setText('rh-note', '불러오는 중입니다.');
    if (user) { window.scrollTo(0, 0); $('rh-t').focus({ preventScroll: true }); }
    A.get('r-' + code).then(function (d) {
      if (mine !== regionAsked) return; region = d;
      $('rp-h1').textContent = d.n + ' ' + K.name + ' 월세'; $('rp-sub').textContent = '동과 건물마다 최근 새 월세 계약을 같은 보증금으로 맞춰 봤습니다'; if (d.b.length) $('rl-q').placeholder = '예: ' + d.b.reduce(function (a, h) { return h[4].length > a[4].length ? h : a; })[1]; document.title = d.n + ' ' + K.name + ' 월세 시세 — 전국부동산계산기';
      regionPaint(); var h = (history.state || {}).rent && d.b.filter(function (x) { return id(x) === history.state.rent; })[0]; if (h) openOne(h, false);
    }, function () { if (mine === regionAsked) S.setText('rh-note', '월세 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.'); });
  }
  function route(user) {
    var m = /^#([avo])-(\d{5})$/.exec(location.hash), k = location.hash.slice(1), want = (history.state || {}).rent;
    if (m && KEY[m[1]]) {
      setKind(KEY[m[1]]); if (code !== m[1] + '-' + m[2]) { openRegion(m[2], user); return; }
      if (!region) return;
      var h = want && region.b.filter(function (x) { return id(x) === want; })[0];
      if (h) { if (h !== one) openOne(h, user); } else if (one) toRegion(user);
    } else if (C.kinds[k]) { setKind(k); if (code) toTable(); } else if (code && (!location.hash || k === 'list')) toTable();   // #main 같은 자리는 그대로 둔다
  }

  wire('rp-zone', function (v) { st.zone = v; count(); });
  $('rp-sido').addEventListener('change', function () { st.sido = this.value; count(); });
  ['rp-band', 'rh-band'].forEach(function (i) { wire(i, function (v) { st.band = v; press('rp-band', v); press('rh-band', v); max = SHOW; table(); regionPaint(); }); });
  ['rp-base', 'rh-base', 'ro-base'].forEach(function (i) { wire(i, function (v) { st.base = +v; ['rp-base', 'rh-base', 'ro-base'].forEach(function (x) { press(x, v); }); table(); regionPaint(); if (one) onePaint(); }); });
  wire('ro-area', function (v) { area = +v; dealMax = DEALS; onePaint(); });
  $('rl-q').addEventListener('input', function () { max = SHOW; if (region) list(); });
  $('rl-more').addEventListener('click', function () { max += SHOW; list(); });
  $('rd-more').addEventListener('click', function () { dongMax = Infinity; regionPaint(); });
  $('ro-more').addEventListener('click', function () { dealMax = Infinity; onePaint(); });
  $('rp-rows').addEventListener('click', function (e) { if (e.target.closest('a')) came = true; });
  // 돌아가기: 여기서 들어왔으면 뒤로 가기로, 주소로 바로 들어왔으면 그 자리에서 바꾼다
  document.querySelector('#rp-home .ap-back a').addEventListener('click', function (e) { e.preventDefault(); if (came) { came = false; history.back(); } else { history.replaceState(null, '', '#' + st.kind); toTable(); window.scrollTo(0, 0); } });
  $('ro-back').addEventListener('click', function (e) { e.preventDefault(); if (cameOne) { cameOne = false; history.back(); } else { history.replaceState(null, '', location.hash); toRegion(true); } });
  window.addEventListener('popstate', function () { route(true); });
  window.addEventListener('hashchange', function () { route(true); });
  $('rp-stale').hidden = S.daysBetween(S.parseDate(card.getAttribute('data-at')), S.today()) <= STALE_DAYS;
  count(); route(false);
})();
