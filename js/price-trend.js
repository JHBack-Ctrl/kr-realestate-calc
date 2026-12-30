/* 달마다 매매와 새 전세의 가운데값(실거래가 지역 화면). apt/<코드>.json의 "t"를 받아 선 두 개로 그린다.
   t = { from: '202501', s·m·l: [[매매, 건수, 새 전세, 건수], …] } 금액은 만원. 한 달 계약이 5건보다 적으면 선을 끊는다 */
(function () {
  'use strict';
  var S = window.Site, MIN_N = 5, MIN_MONTHS = 6, H = 220, L = 46, R = 10, T = 10, B = 26, NAME = ['매매', '새 전세'], cur = null;
  function el(tag, attrs) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function short(v) { return v >= 10000 ? +(v / 10000).toFixed(2) + '억' : v.toLocaleString('ko-KR') + '만'; }
  function step(d) { var p = Math.pow(10, Math.floor(Math.log(d) / Math.LN10)), m = d / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  function val(i, k) { var r = cur.rows[i]; return r[k * 2 + 1] >= MIN_N ? r[k * 2] : null; }
  function ym(i) { var n = cur.y0 + i; return { y: Math.floor(n / 12), m: n % 12 + 1 }; }
  function name(i) { var d = ym(i); return d.y + '년 ' + d.m + '월'; }
  function show() {
    var c = cur, N = c.rows.length; c.at = Math.max(0, Math.min(N - 1, c.at)); c.cross.setAttribute('x1', c.x(c.at)); c.cross.setAttribute('x2', c.x(c.at));
    [0, 1].forEach(function (k) {
      var v = val(c.at, k), b = S.$('at-v' + k); c.dots[k].style.display = v === null ? 'none' : ''; if (v !== null) { c.dots[k].setAttribute('cx', c.x(c.at)); c.dots[k].setAttribute('cy', c.y(v)); }
      b.firstChild.textContent = v === null ? '—' : window.AptPrice.won(v); b.lastChild.textContent = c.rows[c.at][k * 2 + 1].toLocaleString('ko-KR') + '건';
    });
    S.setText('at-when', name(c.at)); c.svg.setAttribute('aria-valuenow', c.at);
    c.svg.setAttribute('aria-valuetext', name(c.at) + ', ' + [0, 1].map(function (k) { var v = val(c.at, k); return NAME[k] + ' ' + (v === null ? '5건 미만' : window.AptPrice.won(v)); }).join(', '));
  }
  function draw() {
    var plot = S.$('at-plot'), c = cur, N = c.rows.length, W = Math.max(240, Math.round(plot.clientWidth)), lo = Infinity, hi = 0, i, k, v;
    for (i = 0; i < N; i++) for (k = 0; k < 2; k++) { v = val(i, k); if (v !== null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    var s = step(Math.max((hi - lo) / 4, hi / 50)); lo = Math.floor(lo / s) * s; hi = Math.ceil(hi / s) * s; if (hi === lo) hi += s;
    c.x = function (i) { return L + (W - L - R) * i / (N - 1); }; c.y = function (v) { return T + (H - T - B) * (hi - v) / (hi - lo); };
    var svg = c.svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'slider', tabindex: 0, 'aria-label': '달 고르기', 'aria-valuemin': 0, 'aria-valuemax': N - 1 });
    for (v = lo; v <= hi + s / 2; v += s) { svg.appendChild(el('line', { x1: L, x2: W - R, y1: c.y(v), y2: c.y(v), 'class': 'grid' })); var t = el('text', { x: L - 6, y: c.y(v) + 4, 'text-anchor': 'end' }); t.textContent = short(v); svg.appendChild(t); }
    var gap = N <= 14 ? 3 : 6; for (i = 0; i < N; i++) { var d = ym(i); if ((d.m - 1) % gap || c.x(i) > W - 20) continue; var a = el('text', { x: c.x(i), y: H - 8, 'text-anchor': 'middle' }); a.textContent = String(d.y).slice(2) + '.' + d.m; svg.appendChild(a); }
    c.cross = el('line', { y1: T, y2: H - B, 'class': 'cross' }); svg.appendChild(c.cross);
    for (k = 0; k < 2; k++) {
      var p = '', pen = false; for (i = 0; i < N; i++) {
        v = val(i, k); if (v === null) { pen = false; continue; } p += (pen ? 'L' : 'M') + c.x(i).toFixed(1) + ' ' + c.y(v).toFixed(1); pen = true;
        if ((i === 0 || val(i - 1, k) === null) && (i === N - 1 || val(i + 1, k) === null)) svg.appendChild(el('circle', { cx: c.x(i), cy: c.y(v), r: 2.5, 'class': 'one s' + k }));   // 앞뒤가 끊긴 달은 점으로
      }
      svg.appendChild(el('path', { d: p, 'class': 'ln s' + k }));
    }
    c.dots = [0, 1].map(function (k) { var o = el('circle', { r: 4.5, 'class': 'dot s' + k }); svg.appendChild(o); return o; });
    plot.textContent = ''; plot.appendChild(svg); show();
  }
  function pick(e) { var r = cur.svg.getBoundingClientRect(), W = +cur.svg.getAttribute('width'), N = cur.rows.length; cur.at = Math.round(((e.clientX - r.left) * W / r.width - L) / (W - L - R) * (N - 1)); show(); }
  function last() { var i = cur.rows.length - 1; while (i > 0 && val(i, 0) === null && val(i, 1) === null) i--; return i; }
  // t가 없거나 짧거나 그릴 달이 여섯이 안 되면 칸을 숨긴다
  window.PriceTrend = function (t, band, label) {
    var card = S.$('ap-trend'), rows = t && t[band], has = 0; cur = null; if (!card) return;
    if (rows) { var y0 = +t.from.slice(0, 4) * 12 + +t.from.slice(4) - 1; cur = { rows: rows, y0: y0 }; rows.forEach(function (r, i) { if (val(i, 0) !== null || val(i, 1) !== null) has++; }); }
    card.hidden = has < MIN_MONTHS; if (card.hidden) { cur = null; return; }
    S.setText('at-band', label); cur.at = last(); draw();
  };
  S.ready(function () {
    var plot = S.$('at-plot'), w = 0; if (!plot) return;
    plot.addEventListener('pointerdown', pick); plot.addEventListener('pointermove', pick);
    plot.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && cur) { cur.at = last(); show(); } });
    plot.addEventListener('keydown', function (e) { var to = { ArrowLeft: cur.at - 1, ArrowDown: cur.at - 1, ArrowRight: cur.at + 1, ArrowUp: cur.at + 1, Home: 0, End: cur.rows.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); cur.at = to; show(); });
    window.addEventListener('resize', function () { if (cur && plot.clientWidth !== w) { w = plot.clientWidth; draw(); } });
  });
})();
