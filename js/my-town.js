/* 우리 동네 한눈에: 시·군·구를 고르면 apt/t-<코드>.json 하나를 받아 다섯 묶음을 그린다(tools/build/pages_town.py).
   끝난 공고와 입찰은 방문한 날로 가려 뺀다. 고른 곳은 저장하지 않고 주소 끝(#11110)에만 둔다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, A = window.AptPrice, conf = $('mt-conf');
  if (!conf) return;   // 받은 자료가 없는 쪽
  var ALL = JSON.parse(conf.textContent), SHOW = 5, PRICE = { '': 'apt-price', 'v-': 'villa-price', 'o-': 'officetel-price' };
  var sido = $('mt-sido'), sgg = $('mt-sgg'), note = $('mt-note'), out = $('mt-out'), sum = $('mt-sum'), first = note.textContent, title = document.title, h1 = $('mt-h1').textContent, sub = $('mt-sub').textContent, asked = 0, code = '';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function link(text, href) { var a = el('a', '', text); a.href = href; return a; }
  function n(v) { return v.toLocaleString('ko-KR'); }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var today = iso(S.today()), t = new Date(), now = today.replace(/-/g, '') + ('0' + t.getHours()).slice(-2) + ('0' + t.getMinutes()).slice(-2);
  function left(d) { return S.daysBetween(S.today(), S.parseDate(d)); }
  function day(d) { var x = S.parseDate(d); return (x.getFullYear() !== S.today().getFullYear() ? x.getFullYear() + '. ' : '') + (x.getMonth() + 1) + '. ' + x.getDate() + '.'; }
  function state(b, e, verb) {   // 며칠 남았는지. 시작일을 모르면(LH 목록) 마감까지만
    if (b && b > today) { var k = left(b); return [k === 1 ? '내일 시작' : k + '일 뒤 시작', false]; }
    var m = left(e); return [(b ? verb + ' · ' : '공고 ') + (m === 0 ? '오늘 마감' : m > 60 ? '마감 ' + day(e) : '마감 D-' + m), !!b];
  }
  function table(head, rows) {
    var w = el('div', 'table-wrap'), tb = el('table', 'tbl nowrap-head ap-tbl'), th = el('thead'), tr = el('tr'), body = el('tbody');
    head.forEach(function (h) { var c = el('th', '', h); c.scope = 'col'; tr.appendChild(c); }); th.appendChild(tr); tb.appendChild(th); rows.forEach(function (r) { body.appendChild(r); }); tb.appendChild(body); w.appendChild(tb); return w;
  }
  function cell(v, small) { var c = el('td'); c.appendChild(el('b', '', v)); if (small) c.appendChild(el('small', '', small)); return c; }
  function name(text, size, href) { var c = el('th'), a = link(text, href); c.scope = 'row'; c.appendChild(a); c.appendChild(el('small', '', size)); return c; }
  function hint(text) { return el('p', 'hint', text); }
  function more(text, href) { var p = el('p', 'mt-more'); p.appendChild(link(text, href)); return p; }
  function put(id, kids) { var b = $(id); b.textContent = ''; kids.forEach(function (k) { if (k) b.appendChild(k); }); }
  function list(rows, draw) {   // 다섯 개까지 보이고 나머지는 펼친다
    var ul = el('ul', 'mt-list'); rows.slice(0, SHOW).forEach(function (r) { ul.appendChild(draw(r)); }); if (rows.length <= SHOW) return [ul];
    var b = el('button', 'btn btn-ghost sch-all', '나머지 ' + (rows.length - SHOW) + '건 더 보기'); b.type = 'button'; b.addEventListener('click', function () { rows.slice(SHOW).forEach(function (r) { ul.appendChild(draw(r)); }); b.remove(); }); return [ul, b];
  }
  function item(st, tags, head, lines, right) {
    var li = el('li'), p = el('p', 'sch-tags'); p.appendChild(el('span', 'sch-state' + (st[1] ? ' on' : ''), st[0])); tags.filter(Boolean).forEach(function (x) { p.appendChild(el('span', '', x)); }); li.appendChild(p);
    li.appendChild(el('h3', '', head)); if (right) li.appendChild(el('p', 'mt-won', right)); li.appendChild(el('p', 'm', lines.filter(Boolean).join(' · '))); return li;
  }
  function notice(r) { return item(state(r[3], r[4], '접수 중'), [r[1]], r[2], [r[3] ? '신청 ' + day(r[3]) + (r[3] === r[4] ? '' : ' ~ ' + day(r[4])) : '공고 마감 ' + day(r[4]), r[5] ? '발표 ' + day(r[5]) : '']); }
  function auction(i) {
    var b = i[2][0], f = function (s) { return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); };
    var later = b[0] > now && f(b[0]) === today;   // 오늘 시작하지만 아직 시각이 안 됐다
    return item(later ? ['오늘 ' + +b[0].slice(8, 10) + '시' + (b[0].slice(10, 12) === '00' ? '' : ' ' + +b[0].slice(10, 12) + '분') + '부터', false] : state(f(b[0]), f(b[1]), '입찰 중'), [i[0], i[4] ? '지분만' : ''], i[1], ['입찰 ' + day(f(b[0])) + (b[0].slice(0, 8) === b[1].slice(0, 8) ? '' : ' ~ ' + day(f(b[1]))), i[3] ? '감정가의 ' + i[3] + '%' : ''], '최저 ' + A.won(Math.ceil(b[2] / 10000)) + '원');
  }
  function rest(d, k, what) { var m = (d.x[k] || []).filter(function (e) { return e >= today; }).length; return m ? hint('어느 시·군·구인지 적혀 있지 않은 ' + d.s + ' ' + what + ' 공고가 ' + n(m) + '건 더 있습니다.') : null; }

  function draw(d) {
    var P = d.p.map(function (x) { var tr = el('tr'); tr.appendChild(name(x[1], x[2], PRICE[x[0]] + '.html#' + code)); tr.appendChild(cell(x[3] ? A.won(x[3]) : '—', n(x[4]) + '건')); tr.appendChild(cell(x[5] ? A.won(x[5]) : '—', n(x[6]) + '건')); tr.appendChild(cell(x[7] ? x[7].toFixed(1) + '%' : '—')); return tr; });
    put('mt-p', P.length ? [table(['집 종류', '매매', '새 전세', '전세가율'], P), hint('이름을 누르면 단지와 건물별 값이 나옵니다.')] : [hint('최근 신고된 매매와 새 전세가 없습니다.')]);
    var R = d.r.map(function (x) { var tr = el('tr'); tr.appendChild(name(x[1], x[2], 'rent-price.html#' + x[0] + '-' + code)); tr.appendChild(cell(x[5] ? n(x[5]) + '만원' : '—', n(x[4]) + '건')); tr.appendChild(cell(A.won(x[3]) + '원', '맞춘 보증금')); return tr; });
    put('mt-r', R.length ? [table(['집 종류', '월세', '보증금'], R), hint('보증금이 다른 새 월세 계약을 같은 보증금으로 맞춘 가운데값입니다. 이름을 누르면 동과 건물별로 나옵니다.')] : [hint('최근 신고된 새 월세 계약이 없습니다.')]);
    var live = d.a.filter(function (r) { return r[4] >= today; }), sale = live.filter(function (r) { return r[0] !== 'l'; }), rent = live.filter(function (r) { return r[0] === 'l'; });
    S.setText('mt-a-n', sale.length + '건'); S.setText('mt-l-n', rent.length + '건');
    put('mt-a', (sale.length ? list(sale, notice) : [hint('지금 접수를 받거나 곧 받을 청약과 공공분양이 없습니다.')]).concat([rest(d, 'a', '청약'), more('청약 달력에서 보기', 'subscription-schedule.html'), sale.some(function (r) { return r[0] === 's'; }) ? more('공공분양 분양가 보기', 'public-sale.html') : null]));
    put('mt-l', (rent.length ? list(rent, notice) : [hint('이 시·군·구가 적힌 모집공고가 없습니다.')]).concat([rest(d, 'l', '공공임대'), more('LH 임대 모집공고에서 보기', 'lh-rental.html')]));
    var homes = d.o.map(function (i) { return [i[0], i[1], i[2].filter(function (b) { return b[1] > now; }), i[3], i[4]].concat(i[2]); }).filter(function (i) { return i[2].length; });
    homes.forEach(function (i) { if (i[2][0] !== i[5]) i[3] = null; });   // 회차가 넘어가면 받은 날의 비율은 맞지 않는다
    homes.sort(function (a, b) { return a[2][0][1] < b[2][0][1] ? -1 : a[2][0][1] > b[2][0][1] ? 1 : 0; });
    S.setText('mt-o-n', homes.length + '건'); put('mt-o', (homes.length ? list(homes, auction) : [hint('입찰이 남은 집이 없습니다.')]).concat([more('공매 주택 입찰 일정에서 보기', 'public-auction.html')]));
    note.textContent = [d.at.price ? '시세와 월세는 ' + stamp(d.at.price) : '', d.at.notice ? '공고는 ' + stamp(d.at.notice) : '', d.at.auction ? '공매는 ' + stamp(d.at.auction) : ''].filter(Boolean).join(', ') + '에 받은 자료입니다.';
    $('mt-h1').textContent = d.n + ' 한눈에'; $('mt-sub').textContent = '시세와 월세, 청약, 공공임대, 공매를 모았습니다'; document.title = d.n + ' 시세·청약·공매 한눈에 — 전국부동산계산기';
    out.hidden = false; if (sum) sum.hidden = true; S.fitTables();
  }
  function stamp(s) { var x = S.parseDate(s.slice(0, 10)); return (x.getMonth() + 1) + '월 ' + x.getDate() + '일'; }
  function clear(text) { out.hidden = true; if (sum) sum.hidden = false; note.textContent = text; $('mt-h1').textContent = h1; $('mt-sub').textContent = sub; document.title = title; }
  function option(v, text) { var o = el('option', '', text); o.value = v; return o; }
  function fill(s) {
    var mine = ALL.filter(function (r) { return r[1] === s; }); sgg.textContent = ''; sgg.appendChild(option('', '고르세요')); mine.forEach(function (r) { sgg.appendChild(option(r[0], r[2])); }); sgg.disabled = !mine.length; return mine;
  }
  function load(c) {
    var mine = ++asked; code = c; if (!c) { clear(first); return; }
    note.textContent = '불러오는 중입니다.';
    A.get('t-' + c).then(function (d) { if (mine === asked) draw(d); }, function () { if (mine !== asked) return; clear('자료를 불러오지 못했습니다. 잠시 뒤 시·군·구를 다시 골라 보세요.'); code = ''; sgg.value = ''; });
  }
  function route() {
    var c = location.hash.slice(1), r = ALL.filter(function (x) { return x[0] === c; })[0]; if (location.hash && !r && !/^#(list)?$/.test(location.hash)) return;   // #main 같은 자리
    if ((r ? c : '') === code) return; if (!r) { sido.value = ''; fill(''); load(''); return; }
    sido.value = r[1]; fill(r[1]); sgg.value = c; load(c);
  }
  var seen = []; ALL.forEach(function (r) { if (seen.indexOf(r[1]) < 0) { seen.push(r[1]); sido.appendChild(option(r[1], r[1])); } });
  function go(c) { if (c && location.hash === '#' + c) route(); else if (c) location.hash = c; else { if (location.hash) history.pushState(null, '', location.pathname); route(); } }
  sido.addEventListener('change', function () { var mine = fill(sido.value); if (mine.length === 1) { sgg.value = mine[0][0]; go(mine[0][0]); } else if (code) { var s = sido.value; go(''); sido.value = s; fill(s); } });
  sgg.addEventListener('change', function () { go(sgg.value); });
  window.addEventListener('hashchange', route); window.addEventListener('popstate', route);
  sgg.disabled = true; route();
})();
