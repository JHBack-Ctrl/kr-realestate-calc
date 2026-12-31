/* 주간 아파트 매매: 시·군·구를 매매 건수가 많은 순서로 놓고(#list), 누르면 그 지역의 주별 막대그래프(#11110)를 보인다.
   자료는 쪽 안의 wk-conf 하나다. 처음 순서는 HTML에 있고(tools/build/pages_weekly.py), 줄과 순위를 만드는 식은 그쪽의 order·gap·line과 같다. 고른 지역은 저장하지도 보내지도 않는다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, card = $('wk-list'), rcard = $('wr-list');
  if (!card && !rcard) return;   // 받은 자료가 없는 쪽
  var M = card ? JSON.parse($('wk-conf').textContent) : null, V = rcard ? JSON.parse($('wr-conf').textContent) : null, MAIN = ['서울', '경기', '인천'], SHOW = 10, STALE_DAYS = 4, H = 200, L = 34, R = 4, T = 14, B = 26, NS = 'http://www.w3.org/2000/svg';
  var st = { zone: 'all', sido: '', by: M && M['new'] ? 'new' : 'week', week: M ? M.open - 1 : 0, all: false }, vt = { zone: 'all', sido: '', k: 'sale', up: true, all: false }, tab = rcard ? 'rate' : 'count', rcur = null, cur = null, came = false;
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
  // ---------------- 변동률 ----------------
  function sign(v) { return v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%'; }
  function md(s) { var d = plus(s, 0); return d.getMonth() + 1 + '월 ' + d.getDate() + '일'; }
  function rates() {
    var D = V[vt.k], L = V.w.length - 1, word = vt.k === 'sale' ? '매매가' : '전세가', codes = Object.keys(V.g).filter(function (c) { return D[c] && D[c][L] != null; }), top = codes.reduce(function (m, c) { return Math.max(m, Math.abs(D[c][L])); }, 0);
    var up = codes.filter(function (c) { return D[c][L] > 0; }).length, dn = codes.filter(function (c) { return D[c][L] < 0; }).length, at = plus(V.w[L], 0);
    S.setText('wr-sum', at.getFullYear() + '년 ' + md(V.w[L]) + ' 조사 기준입니다. 한 주 전보다 오른 시·군·구가 ' + up + '곳, 내린 곳이 ' + dn + '곳, 그대로인 곳이 ' + (codes.length - up - dn) + '곳입니다.');
    $$('#wr-tiles b').forEach(function (b) { var v = D[b.getAttribute('data-k')]; b.textContent = sign(v[L]); b.nextElementSibling.textContent = '한 주 전 ' + sign(v[L - 1]); });
    var rows = codes.filter(function (c) { var s = V.g[c][0]; return vt.zone === 'all' || (vt.zone === 'etc' ? MAIN.indexOf(s) < 0 && (!vt.sido || s === vt.sido) : s === vt.zone); });
    rows = rows.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return (D[b[0]][L] - D[a[0]][L]) * (vt.up ? 1 : -1) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    var box = $('wr-rows'), hold = document.createDocumentFragment(), rank = 0;
    rows.forEach(function (c, k) {
      var v = D[c][L], g = V.g[c], li, a, m, t, bar, fill, num; if (!k || D[rows[k - 1]][L] !== v) rank = k + 1; if (!vt.all && k >= SHOW) return;
      li = el('li'); a = el('a', 'wk-row'); a.href = '#' + c; a.appendChild(el('span', 'n', rank)); m = el('span', 'wk-m'); t = el('span', 't');
      if (g[1].slice(0, g[0].length) !== g[0]) { t.appendChild(el('small', '', g[0])); t.appendChild(document.createTextNode(' ')); }
      t.appendChild(document.createTextNode(g[1])); bar = el('span', 'wr-bar'); fill = el('i', v > 0 ? 'up' : 'dn'); fill.style.width = (top ? Math.abs(v) / top * 100 : 0).toFixed(1) + '%'; bar.appendChild(fill); m.appendChild(t); m.appendChild(bar); a.appendChild(m);
      num = el('span', 'v', sign(v)); num.appendChild(el('small', '', '한 주 전 ' + sign(D[c][L - 1]))); a.appendChild(num); li.appendChild(a); hold.appendChild(li);
    });
    box.textContent = ''; box.appendChild(hold); S.setText('wr-t', word + ' 변동률'); S.setText('wr-sort', vt.up ? '높은 순서' : '낮은 순서');
    $('wr-sido-f').hidden = vt.zone !== 'etc'; $('wr-more').hidden = vt.all || rows.length <= SHOW; S.setText('wr-more', rows.length - SHOW + '곳 더 보기');
  }
  function rsay(i) { return md(V.w[i]) + ' ' + sign(rcur.v[i]); }
  function rpick(i) {
    rcur.at = Math.max(0, Math.min(rcur.v.length - 1, i)); rcur.bars.forEach(function (b, k) { if (b) b.setAttribute('class', (rcur.v[k] > 0 ? 'up' : 'dn') + (k === rcur.at ? ' on' : '')); });
    S.setText('wrh-when', rsay(rcur.at)); rcur.svg.setAttribute('aria-valuenow', rcur.at); rcur.svg.setAttribute('aria-valuetext', rsay(rcur.at));
  }
  function rdraw() {
    var plot = $('wrh-plot'), v = rcur.v, N = v.length, W = Math.max(220, Math.round(plot.clientWidth)), l = 44, nums = v.filter(function (x) { return x != null; }), hi0 = Math.max(0, Math.max.apply(null, nums)), lo0 = Math.min(0, Math.min.apply(null, nums)), d = Math.max(hi0 - lo0, 0.04) / 4, p = Math.pow(10, Math.floor(Math.log(d) / Math.LN10)), m = d / p, s = Math.max(0.02, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p);
    var up = Math.ceil(hi0 / s - 1e-9), dn = Math.floor(lo0 / s + 1e-9), hi = (up || (dn ? 0 : 1)) * s, lo = dn * s, bw = (W - l - R) / N, wide = Math.min(24, bw - 6), g, t, k;
    function y(x) { return T + (H - T - B) * (hi - x) / (hi - lo); }
    g = rcur.svg = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'slider', tabindex: 0, 'aria-label': '주 고르기', 'aria-valuemin': 0, 'aria-valuemax': N - 1 });
    for (k = Math.round(lo / s); k <= Math.round(hi / s); k++) { var x = k * s; g.appendChild(svg('line', { x1: l, x2: W - R, y1: y(x), y2: y(x), 'class': k ? 'grid' : 'zero' })); t = svg('text', { x: l - 6, y: y(x) + 4, 'text-anchor': 'end' }); t.textContent = (k < 0 ? '−' : '') + Math.abs(x).toFixed(2); g.appendChild(t); }
    rcur.bars = v.map(function (c, i) {
      var x0 = l + bw * i + (bw - wide) / 2, b = null, z = y(0), e, r, q;
      if (c) { e = y(c); r = Math.min(4, Math.abs(z - e)); q = c > 0 ? 1 : 0; b = svg('path', { d: 'M' + x0.toFixed(1) + ' ' + z.toFixed(1) + 'V' + (e + (q ? r : -r)).toFixed(1) + 'q0 ' + (q ? -r : r) + ' ' + r + ' ' + (q ? -r : r) + 'h' + (wide - 2 * r).toFixed(1) + 'q' + r + ' 0 ' + r + ' ' + (q ? r : -r) + 'V' + z.toFixed(1) + 'z' }); g.appendChild(b); }
      if ((N - 1 - i) % 4 === 0) { var a = svg('text', { x: (l + bw * (i + 0.5)).toFixed(1), y: H - 8, 'text-anchor': i === N - 1 ? 'end' : 'middle' }), dd = plus(V.w[i], 0); a.textContent = dd.getMonth() + 1 + '.' + dd.getDate(); if (i === N - 1) a.setAttribute('x', W - R); g.appendChild(a); }
      return b;
    });
    rcur.bw = bw; rcur.l = l; plot.textContent = ''; plot.appendChild(g); rpick(rcur.at);
  }
  function rregion(c) {
    var L = V.w.length - 1, a = V.sale[c], b = (V.rent[c] || []), box = $('wrh-rows'), D = vt.k === 'sale' ? a : b;
    S.setText('wrh-v0', sign(a[L])); S.setText('wrh-s0', '한 주 전 ' + sign(a[L - 1])); S.setText('wrh-v1', sign(b[L])); S.setText('wrh-s1', '한 주 전 ' + sign(b[L - 1]));
    S.setText('wrh-t', '주간 ' + (vt.k === 'sale' ? '매매가' : '전세가') + ' 변동률'); S.setText('wrh-hint', '막대가 0보다 위면 한 주 전보다 오른 주, 아래면 내린 주입니다. 날짜는 조사한 월요일입니다.');
    box.textContent = ''; V.w.forEach(function (_, i) { var j = L - i, tr = el('tr'), th = el('th', 'tx', md(V.w[j])); th.scope = 'row'; tr.appendChild(th); tr.appendChild(el('td', '', sign(a[j]))); tr.appendChild(el('td', '', sign(b[j]))); box.appendChild(tr); });
    rcur = { v: D, at: L }; rdraw();
  }
  function named(c) { var g = V && V.g[c] || (M.r.filter(function (x) { return x[0] === c; })[0] || []).slice(1, 3); return g[1].slice(0, g[0].length) === g[0] ? g[1] : g[0] + ' ' + g[1]; }
  function vis(id, on) { var e = $(id); if (e) e.hidden = !on; }
  function route() {
    var c = location.hash.slice(1), r = M && M.r.filter(function (x) { return x[0] === c; })[0], v = V && V.g[c], home = !!(r || v);
    if (c === 'rate' && V) tab = 'rate'; else if ((c === 'list' || c === 'count') && M) tab = 'count'; else if (c && !home && came) return;   // #main 같은 자리
    vis('wk-tab', !home); vis('wr-list', !home && tab === 'rate'); vis('wr-sido', !home && tab === 'rate'); vis('wk-list', !home && tab === 'count'); vis('wk-sido', !home && tab === 'count'); vis('wr-home', !!v); vis('wk-home', !!r); vis('wh-norate', !!V && !v);
    $$('input[name=wk-t]').forEach(function (o) { o.checked = o.value === tab; });
    if (home) {
      rcur = cur = null; if (r) region(r); if (v) rregion(c);
      if (v) { S.setText('wk-h1', named(c) + ' 주간 매매'); S.setText('wk-sub', '한 주마다 바뀐 아파트값과 매매 계약 건수입니다'); document.title = named(c) + ' 주간 아파트값 변동률·매매 건수 — 전국부동산계산기'; $$('#wr-home .ap-back a')[0].href = '#' + (tab === 'rate' ? 'rate' : 'list'); }
      if (r) { var bk = $$('#wk-home .ap-back')[0]; bk.hidden = !!v; bk.firstElementChild.href = tab === 'rate' ? '#rate' : '#list'; }
      if (came) { window.scrollTo(0, 0); $(v ? 'wrh-t' : 'wh-t').focus({ preventScroll: true }); }
    } else { rcur = cur = null; S.setText('wk-h1', h1); S.setText('wk-sub', sub); document.title = title; if (came) (tab === 'rate' ? rcard : card).scrollIntoView(); }
    came = true;
  }
  S.ready(function () {
    var plot = $('wh-plot'), w = 0, rp = $('wrh-plot'), rw = 0;
    $$('input[name=wk-t]').forEach(function (o) { o.addEventListener('change', function () { location.hash = o.value; }); });
    if (V) {
      $('wr-zone').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (!b) return; vt.zone = b.getAttribute('data-v'); vt.all = false; $$('#wr-zone .chip').forEach(function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); }); rates(); });
      $('wr-sido-s').addEventListener('change', function () { vt.sido = this.value; vt.all = false; rates(); });
      $$('input[name=wr-k]').forEach(function (o) { o.addEventListener('change', function () { vt.k = o.value; rates(); }); });
      $('wr-sort').addEventListener('click', function () { vt.up = !vt.up; rates(); });
      $('wr-more').addEventListener('click', function () { var k = $$('#wr-rows li').length; vt.all = true; rates(); $$('#wr-rows a')[k].focus({ preventScroll: true }); });
      var rat = function (e) { var r = rcur.svg.getBoundingClientRect(); rpick(Math.floor(((e.clientX - r.left) * +rcur.svg.getAttribute('width') / r.width - rcur.l) / rcur.bw)); };
      rp.addEventListener('pointerdown', rat); rp.addEventListener('pointermove', rat); rp.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && rcur) rpick(rcur.v.length - 1); });
      rp.addEventListener('keydown', function (e) { var to = { ArrowLeft: rcur.at - 1, ArrowDown: rcur.at - 1, ArrowRight: rcur.at + 1, ArrowUp: rcur.at + 1, Home: 0, End: rcur.v.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); rpick(to); });
      window.addEventListener('resize', function () { if (rcur && rp.clientWidth !== rw) { rw = rp.clientWidth; rdraw(); } });
      $('wr-stale').hidden = S.daysBetween(plus(V.w[V.w.length - 1], 0), S.today()) <= 12;   // 월요일 조사가 그 주 목요일에 나온다. 다음 발표가 이틀 넘게 늦으면 알린다
    }
    if (!M) { window.addEventListener('hashchange', route); route(); return; }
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
