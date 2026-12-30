/* 공매 주택 입찰 일정: apt/onbid.json을 받아 지역·종류·금액·파는 곳·낱말로 거르고 카드로 그린다.
   입찰이 끝난 회차는 지금 시각으로 가려 다음 회차를 보이고, 남은 회차가 없는 물건은 뺀다. 고른 조건은 저장하지도 보내지도 않는다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, card = $('ob-card'); if (!card) return;   // 받은 자료가 없는 쪽
  var SHOW = 20, UNITS = 3, STALE_DAYS = 3, KIND = { seize: ['압류재산', 'seize'], trust: ['신탁사·금융기관 등', 'trust'], bank: ['금융권담보재산', 'trust'], bankrupt: ['파산자산', 'trust'], state: ['국유재산', 'gov'], public: ['공유재산', 'gov'], taken: ['유입재산', 'etc'], consign: ['수탁재산', 'etc'], dev: ['공공개발재산', 'etc'] }, DAY = '일월화수목금토';
  var items = null, max = SHOW, now = stamp(new Date());
  function two(n) { return String(n).padStart(2, '0'); }
  function stamp(d) { return d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + two(d.getHours()) + two(d.getMinutes()); }
  function day(s) { return new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)); }
  function left(s) { return S.daysBetween(S.today(), day(s)); }
  function hour(s) { var h = +s.slice(8, 10), m = s.slice(10, 12); return h + '시' + (m === '00' ? '' : ' ' + +m + '분'); }
  function date(s) { var d = day(s); return (d.getFullYear() !== S.today().getFullYear() ? d.getFullYear() + '.' : '') + (d.getMonth() + 1) + '.' + d.getDate() + '(' + DAY[d.getDay()] + ')'; }
  function span(b) { return date(b[0]) + ' ' + hour(b[0]) + ' ~ ' + (b[0].slice(0, 8) === b[1].slice(0, 8) ? '' : date(b[1]) + ' ') + hour(b[1]); }
  function won(v) { var m = Math.ceil(v / 10000), e = Math.floor(m / 10000); m %= 10000; return ((e ? e.toLocaleString('ko-KR') + '억' : '') + (m || !e ? (e ? ' ' : '') + m.toLocaleString('ko-KR') + '만' : '')); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function link(text, href) { var a = el('a', '', text); a.href = href; return a; }
  function cell(name, v) { var d = el('div'); d.appendChild(el('dt', '', name)); d.appendChild(el('dd', '', v)); return d; }
  function state(b) {
    if (b[0] <= now) return left(b[1]) === 0 ? '입찰 중 · 오늘 마감' : '입찰 중 · 마감 D-' + left(b[1]);
    var n = left(b[0]); return n === 0 ? '오늘 ' + hour(b[0]) + '부터' : n === 1 ? '내일부터' : '입찰 D-' + n;
  }
  function pct(i) { return i.value ? Math.round(i.bids[0][2] / i.value * 100) + '%' : '—'; }
  function size(i) { return i.area && i.part !== 2 ? i.area + '㎡' : ''; }
  // 다음 회차, 계산기 링크, 물건번호. 집 하나마다 붙는다
  function rest(i, box) {
    if (i.deal) {   // 같은 번지, 같은 면적의 실거래(pages_onbid.deal_of). 금액은 만원
      var t = el('ul', 'homes ob-deal'), who = (i.deal[0] === 'a' ? '같은 단지 ' : '같은 건물 ') + i.deal[1] + '㎡ ';
      [['매매', 2], ['새 전세', 4]].forEach(function (k) { if (!i.deal[k[1] + 1]) return; var li = el('li'), s = el('span', '', who + k[0]); s.appendChild(el('i', '', i.deal[k[1] + 1] + '건')); li.appendChild(s); li.appendChild(el('b', '', won(i.deal[k[1]] * 10000))); t.appendChild(li); }); box.appendChild(t);
    }
    if (i.bids.length > 1) {
      var more = el('details', 'homes-more'), ul = el('ul', 'homes'); more.appendChild(el('summary', '', '유찰되면 다음 회차 (' + (i.bids.length - 1) + '번)'));
      i.bids.slice(1).forEach(function (r) { var li = el('li'); li.appendChild(el('span', '', span(r))); li.appendChild(el('b', '', won(r[2]))); ul.appendChild(li); }); more.appendChild(ul); box.appendChild(more);
    }
    var go = el('p', 'go');
    if (i.link) go.appendChild(link('동네 실거래가', (i.link[0] === 'a' ? 'apt-price' : 'villa-price') + '.html#' + i.link.slice(1)));
    if (!i.part) go.appendChild(link('취득세', 'acquisition-tax.html#v=price=' + i.bids[0][2] + (i.area > 85 ? '&large=1' : '')));
    var c = el('button', 'ob-copy', '물건번호 복사'); c.type = 'button'; c.setAttribute('data-id', i.id); go.appendChild(c); box.appendChild(go);
    box.appendChild(el('p', 'src', i.id + (i.org ? ' · ' + i.org : '')));
  }
  function money(i) { var dl = el('dl'); dl.appendChild(cell('최저입찰가', won(i.bids[0][2]))); dl.appendChild(cell('감정가', i.value ? won(i.value) : '—')); dl.appendChild(cell('감정가 대비', pct(i))); return dl; }
  function units(list) {
    var f = document.createDocumentFragment();
    list.forEach(function (i) {
      var d = el('details', 'ob-unit'), s = el('summary'), l = el('span', '', i.unit || '호수 없음'), m = [size(i), i.value ? '감정가의 ' + pct(i) : ''].filter(Boolean).join(' · ');
      if (m) l.appendChild(el('small', '', m)); s.appendChild(l); s.appendChild(el('b', '', won(i.bids[0][2]))); d.appendChild(s); d.appendChild(money(i)); rest(i, d); f.appendChild(d);
    });
    return f;
  }
  function draw(g) {   // g: 같은 건물에서 같은 때 입찰하는 집들
    var i = g[0], b = i.bids[0], many = g.length > 1, box = el('div', 'ap-home ob'), tags = el('p', 'sch-tags');
    tags.appendChild(el('span', 'sch-state' + (b[0] <= now ? ' on' : ''), state(b))); [i.type, (KIND[i.kind] || ['공매'])[0], many ? '' : i.part === 1 ? '지분만' : i.part === 2 ? '일괄 매각' : ''].forEach(function (t) { if (t) tags.appendChild(el('span', '', t)); });
    box.appendChild(tags); box.appendChild(el('h3', '', many ? i.base : [i.base, i.unit].filter(Boolean).join(' ')));
    box.appendChild(el('p', 'm', [i.place, many ? g.length + '채' : size(i) ? '건물 ' + size(i) : '', !many && i.land && i.type === '단독·다가구' ? '땅 ' + i.land + '㎡' : '', i.fail ? '유찰 ' + i.fail + '번' : ''].filter(Boolean).join(' · ')));
    if (!many) { box.appendChild(money(i)); box.appendChild(el('p', 'when', '입찰 ' + span(b))); rest(i, box); return box; }
    box.appendChild(el('p', 'when', '입찰 ' + span(b))); box.appendChild(units(g.slice(0, UNITS)));
    if (g.length > UNITS) { var m = el('button', 'ob-copy ob-units', '나머지 ' + (g.length - UNITS) + '채 더 보기'); m.type = 'button'; m.addEventListener('click', function () { box.replaceChild(units(g.slice(UNITS)), m); }); box.appendChild(m); }
    return box;
  }
  function paint() {
    if (!items) return;
    var r = $('ob-region').value, t = $('ob-type').value, k = $('ob-kind').value, p = $('ob-price').value.split('-'), q = $('ob-q').value.trim().split(/\s+/).filter(Boolean), box = $('ob-list'), only = $('ob-deal') && $('ob-deal').checked;
    var hits = items.filter(function (i) {
      var v = i.bids[0][2] / 1e8;
      return (!r || i.sido === r) && (!t || i.type === t) && (!k || (KIND[i.kind] || ['', 'etc'])[1] === k) && (p.length < 2 || v > +p[0] && (!p[1] || v <= +p[1])) && (!only || i.deal) && q.every(function (w) { return i.text.indexOf(w) >= 0; });
    });
    // 같은 건물, 같은 입찰 기간, 같은 파는 곳, 같은 유찰 횟수면 한 카드로 묶는다. 지분만 파는 것과 동·호가 없는 것은 묶지 않는다
    var groups = [], at = {};
    hits.forEach(function (i) { var k = i.unit && !i.part ? [i.kind, i.org, i.place, i.base, i.fail, i.bids[0][0], i.bids[0][1]].join('|') : i.id; if (at[k]) at[k].push(i); else groups.push(at[k] = [i]); });
    box.textContent = ''; groups.slice(0, max).forEach(function (g) { box.appendChild(draw(g)); });
    S.setText('ob-n', hits.length.toLocaleString('ko-KR') + '건'); $('ob-none').hidden = hits.length > 0;
    var left_ = groups.length - max; $('ob-more').hidden = left_ <= 0; $('ob-more').textContent = left_ > SHOW ? '다음 ' + SHOW + '곳 더 보기' : '나머지 ' + left_ + '곳 더 보기';
  }
  S.ready(function () {
    $('ob-stale').hidden = S.daysBetween(S.parseDate(card.getAttribute('data-at')), S.today()) <= STALE_DAYS;
    ['ob-region', 'ob-type', 'ob-price', 'ob-kind'].forEach(function (id) { $(id).addEventListener('change', function () { max = SHOW; paint(); }); });
    if ($('ob-deal')) $('ob-deal').addEventListener('change', function () { max = SHOW; paint(); });
    $('ob-q').addEventListener('input', function () { max = SHOW; paint(); });
    $('ob-more').addEventListener('click', function () { max += SHOW; paint(); });
    $('ob-list').addEventListener('click', function (e) { var b = e.target.closest('.ob-copy'); if (b) S.copyText(b.getAttribute('data-id')).then(function () { S.toast('물건번호를 복사했습니다'); }, function () { S.toast('복사에 실패했습니다'); }); });
    fetch('apt/onbid.json').then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(function (d) {
      items = d.i.map(function (x) {
        return { id: x[0], kind: x[1], type: x[2], sido: x[3], place: x[4], base: x[5], unit: x[6], area: x[7], land: x[8], value: x[9], fail: x[10], part: x[11], org: x[12], link: x[13], deal: x[15], bids: x[14].filter(function (b) { return b[1] >= now; }), text: [x[4], x[5], x[6], x[0]].join(' ') };
      }).filter(function (i) { return i.bids.length; }).sort(function (a, b) { return a.bids[0][1] < b.bids[0][1] ? -1 : a.bids[0][1] > b.bids[0][1] ? 1 : a.id < b.id ? -1 : 1; });
      paint();
    }).catch(function () { $('ob-list').textContent = ''; $('ob-list').appendChild(el('p', 'hint', '목록을 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.')); });
  });
  window.addEventListener('pageshow', paint);   // 뒤로 가기로 돌아오면 브라우저가 고른 값을 스크립트보다 늦게 되살린다
})();
