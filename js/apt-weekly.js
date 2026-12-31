/* 주간 아파트 매매: 시·군·구를 매매 건수가 많은 순서로 놓고(#list), 누르면 그 지역의 주별 막대그래프(#11110)를 보인다.
   자료는 쪽 안의 wk-conf 하나다. 처음 순서는 HTML에 있고(tools/build/pages_weekly.py), 줄과 순위를 만드는 식은 그쪽의 order·gap·line과 같다. 고른 지역은 저장하지도 보내지도 않는다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, card = $('wk-list');
  if (!card) return;   // 받은 자료가 없는 쪽
  var M = JSON.parse($('wk-conf').textContent), MAIN = ['서울', '경기', '인천'], SHOW = 10, STALE_DAYS = 4, H = 200, L = 34, R = 4, T = 14, B = 26, NS = 'http://www.w3.org/2000/svg';
  var st = { zone: 'all', sido: '', by: M['new'] ? 'new' : 'week', week: M.open - 1, all: false }, cur = null, came = false;
  var title = document.title, h1 = $('wk-h1').textContent, sub = $('wk-sub').textContent;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svg(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function n(v) { return v.toLocaleString('ko-KR'); }
  function plus(s, k) { var d = S.parseDate(s); d.setDate(d.getDate() + k); return d; }
  function span(a, b) { var m = a.getMonth() + 1 + '월 ' + a.getDate(); return a.getMonth() === b.getMonth() ? m + '~' + b.getDate() + '일' : m + '일~' + (b.getMonth() + 1) + '월 ' + b.getDate() + '일'; }
  function week(i) { return span(plus(M.w[i], 0), plus(M.w[i], 6)); }
  function gap(v, was, word) { return was == null ? '' : v === was ? word + '와 같음' : word + '보다 ' + (v > was ? '+' : '−') + n(Math.abs(v - was)); }

  function openOf(r) { if (!r[6]) return M.open; var at = plus(r[6], 0), i = 0; while (i < M.w.length && plus(M.w[i], 36) < at) i++; return i; }   // 아직 신고 중인 첫 주. 지난번 값을 쓰는 지역은 그 자료를 받은 날로 가른다

  // ---------------- 순서 ----------------
  function shown(r) { return st.zone === 'all' || (st.zone === 'etc' ? MAIN.indexOf(r[1]) < 0 && (!st.sido || r[1] === st.sido) : r[1] === st.zone); }
  function list() {
    var isNew = st.by === 'new', i = st.week, open = !isNew && i >= M.open, word = isNew ? '앞 7일' : '한 주 전';
    function val(r) { return isNew ? r[4] : r[3][i]; }
    var rows = M.r.map(function (r, k) { return [r, k]; }).filter(function (x) { return shown(x[0]) && val(x[0]) != null; }).sort(function (a, b) { return val(b[0]) - val(a[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    var top = rows.length ? val(rows[0]) : 0, box = $('wk-rows'), hold = document.createDocumentFragment(), rank = 0;
    rows.forEach(function (r, k) {
      var v = val(r), li, a, m, t, bar, fill, num; if (!k || val(rows[k - 1]) !== v) rank = k + 1; if (!st.all && k >= SHOW) return;
      li = el('li'); a = el('a', 'wk-row'); a.href = '#' + r[0]; a.appendChild(el('span', 'n', rank)); m = el('span', 'wk-m'); t = el('span', 't');
      if (r[2].slice(0, r[1].length) !== r[1]) { t.appendChild(el('small', '', r[1])); t.appendChild(document.createTextNode(' ')); }
      t.appendChild(document.createTextNode(r[2])); bar = el('span', 'wk-bar'); fill = el('i'); fill.style.width = (top ? v / top * 100 : 0).toFixed(1) + '%'; bar.appendChild(fill); m.appendChild(t); m.appendChild(bar); a.appendChild(m);
      num = el('span', 'v', n(v) + '건'); num.appendChild(el('small', '', open || !isNew && i >= openOf(r) ? '아직 신고 중' : gap(v, isNew ? r[5] : i ? r[3][i - 1] : null, word))); a.appendChild(num); li.appendChild(a); hold.appendChild(li);
    });
    box.textContent = ''; box.appendChild(hold);
    S.setText('wk-t', isNew ? '많이 신고된 순서' : '많이 계약한 순서'); S.setText('wk-when', isNew ? span(plus(M.at, -6), plus(M.at, 0)) : week(i));
    $('wk-open').hidden = !open; $('wk-week-f').hidden = isNew; $('wk-sido-f').hidden = st.zone !== 'etc';
    $('wk-more').hidden = st.all || rows.length <= SHOW; S.setText('wk-more', rows.length - SHOW + '곳 더 보기');
  }

  // ---------------- 지역: 주별 막대그래프 ----------------
  function step(d) { var p = Math.pow(10, Math.floor(Math.log(d) / Math.LN10)), m = d / p; return Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p); }
  function say(i) { return week(i) + ' ' + n(cur.v[i]) + '건' + (i >= cur.open ? ', 아직 신고 중' : ''); }
  function pick(i) {
    cur.at = Math.max(0, Math.min(cur.v.length - 1, i)); cur.bars.forEach(function (b, k) { b.setAttribute('class', 'bar' + (k >= cur.open ? ' open' : '') + (k === cur.at ? ' on' : '')); });
    S.setText('wh-when', say(cur.at)); cur.svg.setAttribute('aria-valuenow', cur.at); cur.svg.setAttribute('aria-valuetext', say(cur.at));
  }
  function draw() {
    var plot = $('wh-plot'), v = cur.v, N = v.length, W = Math.max(220, Math.round(plot.clientWidth)), s = step(Math.max(Math.max.apply(null, v), 2) / 3), hi = Math.max(1, Math.ceil(Math.max.apply(null, v) / s)) * s, bw = (W - L - R) / N, wide = Math.min(28, bw - 6), g, t;
    function y(x) { return T + (H - T - B) * (hi - x) / hi; }
    g = cur.svg = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'slider', tabindex: 0, 'aria-label': '주 고르기', 'aria-valuemin': 0, 'aria-valuemax': N - 1 });
    var df = svg('defs', {}), pt = svg('pattern', { id: 'wk-hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }); pt.appendChild(svg('rect', { width: 6, height: 6, 'class': 'h0' })); pt.appendChild(svg('rect', { width: 2.5, height: 6, 'class': 'h1' })); df.appendChild(pt); g.appendChild(df);
    for (var x = 0; x <= hi; x += s) { g.appendChild(svg('line', { x1: L, x2: W - R, y1: y(x), y2: y(x), 'class': 'grid' })); t = svg('text', { x: L - 6, y: y(x) + 4, 'text-anchor': 'end' }); t.textContent = n(x); g.appendChild(t); }
    cur.bars = v.map(function (c, i) {
      var x0 = L + bw * i + (bw - wide) / 2, top = y(c), r = Math.min(4, y(0) - top), b = svg('path', { d: 'M' + x0.toFixed(1) + ' ' + y(0) + 'V' + (top + r).toFixed(1) + 'q0 ' + -r + ' ' + r + ' ' + -r + 'h' + (wide - 2 * r).toFixed(1) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + y(0) + 'z' }); g.appendChild(b);
      if (i % 3 === 0 || i === N - 1) { var d = plus(M.w[i], 0), a = svg('text', { x: (L + bw * (i + 0.5)).toFixed(1), y: H - 8, 'text-anchor': 'middle' }); a.textContent = d.getMonth() + 1 + '.' + d.getDate(); if (!(i % 3 === 0 && i === N - 2)) g.appendChild(a); }
      return b;
    });
    cur.bw = bw; plot.textContent = ''; plot.appendChild(g); pick(cur.at);
  }
  function region(r) {
    var o = openOf(r), i = o - 1, name = r[2].slice(0, r[1].length) === r[1] ? r[2] : r[1] + ' ' + r[2], box = $('wh-rows'), a = plus(r[6] || M.at, 0);
    S.setText('wk-h1', name + ' 주간 매매'); S.setText('wk-sub', a.getMonth() + 1 + '월 ' + a.getDate() + '일까지 신고된 아파트 매매 계약입니다'); document.title = name + ' 주간 아파트 매매 건수 — 전국부동산계산기';
    S.setText('wh-k0', week(i)); S.setText('wh-v0', n(r[3][i]) + '건'); S.setText('wh-s0', i ? '한 주 전 ' + n(r[3][i - 1]) + '건' : '');
    S.setText('wh-v1', r[4] == null ? r[6] ? '—' : '모으는 중' : n(r[4]) + '건'); S.setText('wh-s1', r[4] == null ? r[6] ? '이번 자료를 받지 못한 지역입니다' : '7일치가 쌓이면 나옵니다' : r[5] == null ? '최근 7일' : '최근 7일, 그 앞 7일 ' + n(r[5]) + '건');
    box.textContent = ''; M.w.forEach(function (_, k) { var j = M.w.length - 1 - k, tr = el('tr'), th = el('th', 'tx', week(j)); th.scope = 'row'; tr.appendChild(th); tr.appendChild(el('td', '', n(r[3][j]) + '건' + (j >= o ? ' (신고 중)' : ''))); box.appendChild(tr); });
    $('wh-apt').href = 'apt-price.html#' + r[0]; $('wh-town').href = 'my-town.html#' + r[0];
    cur = { v: r[3], at: i, open: o }; draw();
  }
  function route() {
    var c = location.hash.slice(1), r = M.r.filter(function (x) { return x[0] === c; })[0]; if (c && !r && c !== 'list') return;   // #main 같은 자리
    card.hidden = !!r; $('wk-home').hidden = !r; $('wk-sido').hidden = !!r;
    if (r) { region(r); if (came) { window.scrollTo(0, 0); $('wh-t').focus({ preventScroll: true }); } }
    else { cur = null; S.setText('wk-h1', h1); S.setText('wk-sub', sub); document.title = title; if (came) card.scrollIntoView(); }
    came = true;
  }
  S.ready(function () {
    var plot = $('wh-plot'), w = 0;
    $('wk-zone').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; st.zone = b.getAttribute('data-v'); st.all = false; $$('#wk-zone .chip').forEach(function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); }); list(); });
    $('wk-sido-s').addEventListener('change', function () { st.sido = this.value; st.all = false; list(); });
    $('wk-week').addEventListener('change', function () { st.week = +this.value; list(); });
    $$('input[name=wk-by]').forEach(function (o) { o.addEventListener('change', function () { st.by = o.value; list(); }); });
    $('wk-more').addEventListener('click', function () { var k = $$('#wk-rows li').length; st.all = true; list(); $$('#wk-rows a')[k].focus({ preventScroll: true }); });
    function at(e) { var r = cur.svg.getBoundingClientRect(); pick(Math.floor(((e.clientX - r.left) * +cur.svg.getAttribute('width') / r.width - L) / cur.bw)); }
    plot.addEventListener('pointerdown', at); plot.addEventListener('pointermove', at);
    plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && cur) pick(cur.open - 1); });
    plot.addEventListener('keydown', function (e) { var to = { ArrowLeft: cur.at - 1, ArrowDown: cur.at - 1, ArrowRight: cur.at + 1, ArrowUp: cur.at + 1, Home: 0, End: cur.v.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); pick(to); });
    window.addEventListener('resize', function () { if (cur && plot.clientWidth !== w) { w = plot.clientWidth; draw(); } });
    window.addEventListener('hashchange', route); route();
    $('wk-stale').hidden = S.daysBetween(plus(M.at, 0), S.today()) <= STALE_DAYS;
  });
})();
