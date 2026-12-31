/* 부동산 통계: 메뉴 첫 화면(#list)에서 통계를 누르면 apt/s-<이름>.json을 받아 지역 지도, 추이 그래프, 순서를 한 화면에 그린다.
   주소는 #sale(전국), #sale/서울, #sale/11110. 숫자 적는 법은 tools/build/pages_stats.py의 fmt와 같다. 고른 지역은 저장하지도 보내지도 않는다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, box = $('st-conf'); if (!box) return;   // 받은 자료가 없는 쪽
  var C = JSON.parse(box.textContent), NS = 'http://www.w3.org/2000/svg', SHOW = 10, H = 210, R = 8, T = 12, B = 26;
  var MAP = ['', '서울', '강원', '', '인천', '경기', '충북', '경북', '충남', '세종', '대전', '대구', '전북', '경남', '부산', '울산', '광주·전남', '', '제주', ''], SIDO = MAP.filter(Boolean);
  var files = {}, cur = null, high = true, all = false, asked = 0, came = false, title = document.title, h1 = $('st-h1').textContent, sub = $('st-sub').textContent;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function svg(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function num(v, d) { return v.toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function won(v) { var m = Math.round(v / 10000); return m >= 10000 ? Math.floor(m / 10000) + '억' + (m % 10000 ? ' ' + num(m % 10000, 0) + '만원' : '원') : num(m, 0) + '만원'; }
  function fmt(k, v) { var s = C.s[k]; return v == null ? '—' : s[1] === 'rate' ? (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), s[3]) + '%' : s[2] === '원' ? won(v) : num(v, s[3]) + s[2]; }
  function name(k, p) { return p.slice(0, 4) + '년 ' + +p.slice(4) + (C.s[k][5] ? '분기' : '월'); }
  function label(c) { var g = C.g[c]; return !g ? c : g[1].slice(0, g[0].length) === g[0] ? g[1] : g[0] + ' ' + g[1]; }
  function view(k) { return C.v.filter(function (v) { return v[1].indexOf(k) >= 0; })[0]; }
  function before(k) { return C.s[k][5] ? '앞 분기' : '한 달 전'; }

  // ---------------- 지도 ----------------
  function map(k, d, sido) {
    var L = d.p.length - 1, hold = $('sv-map'), rate = C.s[k][1] === 'rate', vals = SIDO.map(function (s) { return d.d[s] ? d.d[s][L] : null; }).filter(function (v) { return v != null; }), hi = Math.max.apply(null, vals.map(Math.abs)), lo = Math.min.apply(null, vals);
    hold.textContent = '';
    MAP.forEach(function (s) {
      var v = s && d.d[s] ? d.d[s][L] : null, a; if (!s) { hold.appendChild(el('span')); return; }
      a = el(v == null ? 'span' : 'a', 'c' + (v == null ? ' none' : rate ? v > 0 ? ' up' : v < 0 ? ' dn' : '' : ' se'), s); a.appendChild(el('b', '', v != null && C.s[k][2] === '원' ? num(v / 1e8, 1) + '억' : fmt(k, v))); hold.appendChild(a); if (v == null) return;
      a.href = '#' + k + '/' + s; if (s === sido) a.setAttribute('aria-current', 'true'); a.style.setProperty('--a', (rate ? hi ? Math.abs(v) / hi : 0 : hi > lo ? (v - lo) / (hi - lo) : 0).toFixed(2));
    });
    var key = $('sv-key'); key.className = 'st-key' + (rate ? '' : ' se'); key.firstElementChild.textContent = rate ? '내림' : '낮음'; key.lastElementChild.textContent = rate ? '오름' : '높음';
  }

  // ---------------- 추이 ----------------
  function step(d) { var p = Math.pow(10, Math.floor(Math.log(d) / Math.LN10)), m = d / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  function axis(k, v, s) { var x = C.s[k]; if (x[2] === '원') return +(v / 1e8).toFixed(2) + '억'; var d = Math.max(0, -Math.floor(Math.log(s) / Math.LN10 + 1e-9)); return (v < -1e-9 ? '−' : '') + num(Math.abs(v), d); }
  function pick(i) {
    var c = cur, n = c.v.length; i = Math.max(0, Math.min(n - 1, i)); c.at = i; var x = c.x(i), v = c.v[i], t = name(c.k, c.p[i]) + ' ' + fmt(c.k, v);
    c.cross.setAttribute('x1', x); c.cross.setAttribute('x2', x); c.dot.style.display = v == null ? 'none' : ''; if (v != null) { c.dot.setAttribute('cx', x); c.dot.setAttribute('cy', c.y(v)); }
    S.setText('sv-when', t); c.svg.setAttribute('aria-valuenow', i); c.svg.setAttribute('aria-valuetext', t);
  }
  function draw() {
    var c = cur, plot = $('sv-plot'), n = c.v.length, W = Math.max(220, Math.round(plot.clientWidth)), L = 48, has = c.v.filter(function (v) { return v != null; }), hi = Math.max.apply(null, has), lo = Math.min.apply(null, has), rate = C.s[c.k][1] === 'rate', g, t, i, p = '', pen = false;
    if (rate) { hi = Math.max(hi, 0); lo = Math.min(lo, 0); } var s = step(Math.max(hi - lo, Math.abs(hi) * 0.02, rate ? 0.04 : 0.4) / 4); if (C.s[c.k][3] === 0) s = Math.max(1, s);
    hi = Math.ceil(hi / s - 1e-9) * s; lo = Math.floor(lo / s + 1e-9) * s; if (hi - lo < s / 2) hi += s;
    c.x = function (i) { return n > 1 ? L + (W - L - R) * i / (n - 1) : W / 2; }; c.y = function (v) { return T + (H - T - B) * (hi - v) / (hi - lo); };
    g = c.svg = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'slider', tabindex: 0, 'aria-label': '때 고르기', 'aria-valuemin': 0, 'aria-valuemax': n - 1 });
    for (i = Math.round(lo / s); i <= Math.round(hi / s); i++) { g.appendChild(svg('line', { x1: L, x2: W - R, y1: c.y(i * s), y2: c.y(i * s), 'class': rate && !i ? 'zero' : 'grid' })); t = svg('text', { x: L - 6, y: c.y(i * s) + 4, 'text-anchor': 'end' }); t.textContent = axis(c.k, i * s, s); g.appendChild(t); }
    var q = C.s[c.k][5], gap = q ? 4 : n > 26 ? 12 : n > 13 ? 6 : 3;
    for (i = n - 1; i >= 0; i -= gap) { t = svg('text', { x: i === n - 1 ? W - R : c.x(i), y: H - 6, 'text-anchor': i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle' }); t.textContent = c.p[i].slice(2, 4) + '.' + +c.p[i].slice(4) + (q ? '분기' : ''); g.appendChild(t); }
    c.cross = svg('line', { y1: T, y2: H - B, 'class': 'cross' }); g.appendChild(c.cross);
    c.v.forEach(function (v, i) { if (v == null) { pen = false; return; } p += (pen ? 'L' : 'M') + c.x(i).toFixed(1) + ' ' + c.y(v).toFixed(1); if (!pen && c.v[i + 1] == null) g.appendChild(svg('circle', { cx: c.x(i), cy: c.y(v), r: 2.5, 'class': 'one' })); pen = true; });
    g.appendChild(svg('path', { d: p, 'class': 'ln' })); c.dot = svg('circle', { r: 4.5, 'class': 'dot' }); g.appendChild(c.dot); plot.textContent = ''; plot.appendChild(g); pick(c.at);
  }

  // ---------------- 순서 ----------------
  function rows(k, d, sido) {
    var L = d.p.length - 1, inside = sido ? Object.keys(C.g).filter(function (c) { return C.g[c][0] === sido && d.d[c] && c !== '36110'; }) : [], list = inside.length ? inside : SIDO.filter(function (s) { return d.d[s]; }), rate = C.s[k][1] === 'rate', top = Math.max.apply(null, list.map(function (c) { return Math.abs(d.d[c][L]); })), rank = 0, ol = $('sv-rows'), hold = document.createDocumentFragment();
    list = list.map(function (c, i) { return [c, i]; }).sort(function (a, b) { return (d.d[b[0]][L] - d.d[a[0]][L]) * (high ? 1 : -1) || a[1] - b[1]; }).map(function (x) { return x[0]; });
    list.forEach(function (c, i) {
      var v = d.d[c][L], li, a, m, t, bar, fill, n; if (!i || d.d[list[i - 1]][L] !== v) rank = i + 1; if (!all && i >= SHOW) return;
      li = el('li'); a = el('a', 'wk-row'); a.href = '#' + k + '/' + c; a.appendChild(el('span', 'n', rank)); m = el('span', 'wk-m'); m.appendChild(el('span', 't', C.g[c] ? C.g[c][1] : c)); bar = el('span', 'wr-bar'); fill = el('i', rate ? v > 0 ? 'up' : 'dn' : 'se'); fill.style.width = (top ? Math.abs(v) / top * 100 : 0).toFixed(1) + '%'; bar.appendChild(fill); m.appendChild(bar); a.appendChild(m);
      n = el('span', 'v', fmt(k, v)); if (L) n.appendChild(el('small', '', before(k) + ' ' + fmt(k, d.d[c][L - 1]))); a.appendChild(n); li.appendChild(a); hold.appendChild(li);
    });
    ol.textContent = ''; ol.appendChild(hold); ol.className = 'wk-list' + (C.s[k][2] === '원' || C.s[k][2] === '필지' || C.s[k][3] === 3 ? ' wide' : ''); S.setText('sv-l', (inside.length ? sido + ' 시·군·구' : '시·도')); S.setText('sv-sort', high ? '높은 순서' : '낮은 순서');
    $('sv-more').hidden = all || list.length <= SHOW; S.setText('sv-more', list.length - SHOW + '곳 더 보기');
  }

  function show(k, c, d) {
    var v = view(k), sido = C.g[c] ? C.g[c][0] : c === '전국' ? '' : c, L = d.p.length - 1, tabs = $('sv-tabs'), nums = $('sv-nums'), rate = C.s[k][1] === 'rate', when = name(k, d.p[L]);
    S.setText('st-h1', v[0]); S.setText('st-sub', when + (rate ? ', ' + before(k) + '보다' : '')); document.title = v[0] + ' — ' + when + ' 부동산 통계 — 전국부동산계산기';
    tabs.textContent = ''; tabs.hidden = v[1].length < 2; v[1].forEach(function (x) { var b = el('a', 'chip' + (x === k ? ' active' : ''), C.s[x][4]); b.href = '#' + x + (c === '전국' ? '' : '/' + (sido || c)); if (x === k) b.setAttribute('aria-current', 'true'); tabs.appendChild(b); });
    S.setText('sv-all', '전국 ' + fmt(k, d.d['전국'][L])); S.setText('sv-how', v[3]); map(k, d, sido); S.setText('sv-t', label(c) + ' 추이'); S.setText('sv-span', C.s[k][5] ? '최근 ' + d.p.length + '분기' : d.p.length >= 35 ? '최근 3년' : '최근 ' + d.p.length + '달'); S.setText('sv-col', C.s[k][0]);
    nums.textContent = ''; d.p.forEach(function (_, i) { var j = L - i, tr = el('tr'), th = el('th', 'tx', name(k, d.p[j])); th.scope = 'row'; tr.appendChild(th); tr.appendChild(el('td', '', fmt(k, d.d[c][j]))); nums.appendChild(tr); });
    rows(k, d, sido); S.setText('sv-src', '자료: 한국부동산원 ' + v[2] + '. 이미 지난 때를 조사한 값이고 앞으로의 가격을 뜻하지 않습니다.');
    cur = { k: k, c: c, sido: sido, d: d, p: d.p, v: d.d[c], at: L }; var few = cur.v.filter(function (x) { return x != null; }).length < (C.s[k][5] ? 4 : 6);   // 몇 점뿐이면 그래프 대신 숫자
    $('sv-plot').hidden = $('sv-when').hidden = few; $('sv-few').hidden = !few; if (few) $('sv-tbl').open = true; else draw();
  }
  function get(k, ok, no) {
    if (files[k]) return ok(files[k]);
    fetch('apt/s-' + k + '.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { files[k] = d; ok(d); }).catch(no);
  }
  function screen(on) { $$('.st-hub').forEach(function (e) { e.hidden = on; }); $('st-view').hidden = !on; }
  function route() {
    var h = location.hash.slice(1); try { h = decodeURIComponent(h); } catch (e) { h = ''; } h = h.split('/'); var k = h[0], c = h[1] || '전국', was = cur, id = ++asked; $('st-note').hidden = true;
    if (!C.s[k]) { if (k && k !== 'list' && came) return; cur = null; screen(false); S.setText('st-h1', h1); S.setText('st-sub', sub); document.title = title; if (came) window.scrollTo(0, 0); came = true; return; }
    get(k, function (d) {
      if (id !== asked) return; if (!d.d[c]) c = C.g[c] && d.d[C.g[c][0]] ? C.g[c][0] : '전국'; if (!was || was.k !== k || was.sido !== (C.g[c] ? C.g[c][0] : c === '전국' ? '' : c)) all = false; screen(true); show(k, c, d);
      if (came && !was) window.scrollTo(0, 0); else if (was && was.k === k && C.g[c]) { $('sv-trend').scrollIntoView(); $('sv-t').focus({ preventScroll: true }); } came = true;
    }, function () { if (id !== asked) return; var n = $('st-note'); n.textContent = '통계를 불러오지 못했습니다. 잠시 뒤에 다시 눌러 주세요.'; n.hidden = false; screen(false); cur = null; came = true; });
  }
  S.ready(function () {
    var plot = $('sv-plot'), w = 0;
    function at(e) { var r = cur.svg.getBoundingClientRect(), W = +cur.svg.getAttribute('width'); pick(Math.round(((e.clientX - r.left) * W / r.width - 48) / (W - 48 - R) * (cur.v.length - 1))); }
    plot.addEventListener('pointerdown', at); plot.addEventListener('pointermove', at); plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && cur) pick(cur.v.length - 1); });
    plot.addEventListener('keydown', function (e) { var to = { ArrowLeft: cur.at - 1, ArrowDown: cur.at - 1, ArrowRight: cur.at + 1, ArrowUp: cur.at + 1, Home: 0, End: cur.v.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); pick(to); });
    $('sv-sort').addEventListener('click', function () { high = !high; rows(cur.k, cur.d, cur.sido); });
    $('sv-more').addEventListener('click', function () { var n = $$('#sv-rows li').length; all = true; rows(cur.k, cur.d, cur.sido); $$('#sv-rows a')[n].focus({ preventScroll: true }); });
    window.addEventListener('resize', function () { if (cur && !plot.hidden && plot.clientWidth !== w) { w = plot.clientWidth; draw(); } });
    window.addEventListener('hashchange', route); route();
  });
})();
