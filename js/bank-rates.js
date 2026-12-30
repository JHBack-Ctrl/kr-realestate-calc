/* 은행 대출·예금 금리 추이 — 쪽에 담긴 자료(#rt-data)로 선 그래프를 그린다. 그래프 위의 이름표가 고른 달의 값을 보여 주는 칸을 겸한다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$, plot = $('rt-plot'); if (!plot) return;
  var D = JSON.parse($('rt-data').textContent), N = D.lines[0][1].length, y0 = +D.from.slice(0, 4) * 12 + +D.from.slice(4) - 1;
  var vals = $$('#rt-keys b'), range = 60, at = N - 1, box = null, H = 240, L = 34, R = 10, T = 10, B = 26;
  function ym(i) { return { y: Math.floor((y0 + i) / 12), m: (y0 + i) % 12 + 1 }; }
  function name(i) { var d = ym(i); return d.y + '년 ' + d.m + '월'; }
  function el(tag, attrs) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function draw() {
    var W = Math.max(260, Math.round(plot.clientWidth)), n = range ? Math.min(range, N - 1) : N - 1, a = N - 1 - n, lo = 99, hi = 0, i;
    D.lines.forEach(function (l) { for (var i = a; i < N; i++) if (l[1][i] !== null) { lo = Math.min(lo, l[1][i]); hi = Math.max(hi, l[1][i]); } });
    lo = Math.floor(lo); hi = Math.ceil(hi);
    var x = function (i) { return L + (W - L - R) * (i - a) / n; }, y = function (v) { return T + (H - T - B) * (hi - v) / (hi - lo); };
    var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'slider', tabindex: 0, 'aria-label': '달 고르기', 'aria-valuemin': 0, 'aria-valuemax': n });
    for (i = lo; i <= hi; i++) { svg.appendChild(el('line', { x1: L, x2: W - R, y1: y(i), y2: y(i), 'class': 'grid' })); var t = el('text', { x: L - 6, y: y(i) + 4, 'text-anchor': 'end' }); t.textContent = i + '%'; svg.appendChild(t); }
    var step = n <= 12 ? 3 : n <= 36 ? 6 : Math.ceil(n / 12 / (W < 480 ? 5 : 9)) * 12;   // 가로축 글자 간격(달)
    for (i = a; i < N; i++) { var d = ym(i); if ((n <= 36 ? d.y * 12 + d.m - 1 : d.m === 1 ? d.y * 12 : 1) % step) continue; if (x(i) > W - 24 || x(i) < L + 8) continue;
      var c = el('text', { x: x(i), y: H - 8, 'text-anchor': 'middle' }); c.textContent = n <= 36 ? String(d.y).slice(2) + '.' + d.m : d.y; svg.appendChild(c); }
    var cross = el('line', { y1: T, y2: H - B, 'class': 'cross' }); svg.appendChild(cross);
    D.lines.forEach(function (l, k) {
      var p = '', pen = false, last = null;
      for (var i = a; i < N; i++) { var v = l[1][i]; if (v === null) { pen = false; continue; } p += pen ? (k === 3 ? 'H' + x(i).toFixed(1) + 'V' + y(v).toFixed(1) : 'L' + x(i).toFixed(1) + ' ' + y(v).toFixed(1)) : 'M' + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; }   // 기준금리는 계단으로
      svg.appendChild(el('path', { d: p, 'class': 'ln s' + k }));
    });
    var dots = D.lines.map(function (l, k) { var c = el('circle', { r: 4.5, 'class': 'dot s' + k }); svg.appendChild(c); return c; });
    plot.textContent = ''; plot.appendChild(svg);
    box = { svg: svg, a: a, n: n, W: W, show: function () {
      at = Math.max(a, Math.min(N - 1, at)); cross.setAttribute('x1', x(at)); cross.setAttribute('x2', x(at));
      D.lines.forEach(function (l, k) { var v = l[1][at]; dots[k].style.display = v === null ? 'none' : ''; if (v !== null) { dots[k].setAttribute('cx', x(at)); dots[k].setAttribute('cy', y(v)); } vals[k].textContent = v === null ? '—' : v.toFixed(2) + '%'; });
      S.setText('rt-when', name(at)); svg.setAttribute('aria-valuenow', at - a);
      svg.setAttribute('aria-valuetext', name(at) + ', ' + D.lines.map(function (l) { return l[0] + ' ' + (l[1][at] === null ? '없음' : l[1][at].toFixed(2) + '%'); }).join(', '));
    } };
    box.show();
  }
  function pick(e) { var r = box.svg.getBoundingClientRect(); at = box.a + Math.round(((e.clientX - r.left) * box.W / r.width - L) / (box.W - L - R) * box.n); box.show(); }
  plot.addEventListener('pointerdown', pick); plot.addEventListener('pointermove', pick);
  plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { at = N - 1; box.show(); } });
  plot.addEventListener('keydown', function (e) {
    var to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, PageDown: at - 12, PageUp: at + 12, Home: box.a, End: N - 1 }[e.key];
    if (to === undefined) return; e.preventDefault(); at = to; box.show();
  });
  $('rt-range').addEventListener('click', function (e) {
    var b = e.target.closest('.chip'); if (!b) return; range = +b.getAttribute('data-m'); at = N - 1;
    $$('#rt-range .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c === b)); }); draw();
  });
  $('rt-range').hidden = plot.hidden = false; draw();
  var w = plot.clientWidth; window.addEventListener('resize', function () { if (plot.clientWidth !== w) { w = plot.clientWidth; draw(); } });
})();
