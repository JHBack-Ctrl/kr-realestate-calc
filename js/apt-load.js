/* 아파트 실거래가 자료 읽기와 계산기의 「실거래가 불러오기」 (2026-12-27).
   자료는 배포할 때 만든 apt/index.json(지역 목록)과 apt/<시군구 코드>.json(단지별 가운데값)이고(빌라는 앞에 v-, 오피스텔은 o-), 펼쳤을 때만 받는다.
   고른 지역과 단지는 어디로도 보내지 않고 저장하지도 않는다. 받는 것은 지역 파일 하나뿐이라 단지 이름은 주소에 실리지 않는다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;
  var NAME = 0, DONG = 1, YEAR = 2, AREA = 3, BAND = 4, SALE = 5, SALE_N = 6, JEONSE = 7, JEONSE_N = 8, RATIO = 9, LOT = 10;   // tools/data/fetch_aptprice.py의 단지 줄 순서. 번지는 빌라·오피스텔에만 있다
  var METRO = ['서울', '부산', '대구', '인천', '대전', '울산'];

  function won(v) {   // 만원 → 「12억 3,000만」. tools/build/pages_aptprice.py의 won과 같은 식
    var e = Math.floor(v / 10000), m = v % 10000;
    return [e ? e.toLocaleString('ko-KR') + '억' : '', m || !e ? m.toLocaleString('ko-KR') + '만' : ''].filter(Boolean).join(' ');
  }
  function period(a, b) {
    var x = S.parseDate(a), y = S.parseDate(b), far = x.getFullYear() !== y.getFullYear();
    function f(d) { return (far ? d.getFullYear() + '년 ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
    return f(x) + '부터 ' + f(y) + '까지';
  }
  var cache = {};
  function get(name) {   // 같은 파일은 한 번만. 실패하면 다음에 다시 묻는다
    if (!cache[name]) {
      cache[name] = fetch('apt/' + name + '.json').then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
      cache[name].catch(function () { delete cache[name]; });
    }
    return cache[name];
  }
  function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ''); }
  // 낱말마다 단지 이름이나 동에 들어 있는 것. 번지는 본번이 같거나(「123」 → 123-4) 앞에서부터 맞을 때만(이름 끝 숫자와 섞이지 않게). 넣은 말이 없으면 계약이 많은 순서, 있으면 동·이름·면적 순서
  function find(homes, q, ok) {
    var words = String(q).split(/\s+/).map(norm).filter(Boolean);
    var hit = homes.filter(function (h) { if (ok && !ok(h)) return false; var t = norm(h[DONG]) + ' ' + norm(h[NAME]), lot = h[LOT] || ''; return words.every(function (w) { return t.indexOf(w) >= 0 || (lot && (lot === w || lot.indexOf(/-/.test(w) ? w : w + '-') === 0)); }); });
    if (words.length) return hit.sort(function (a, b) { return a[DONG].localeCompare(b[DONG], 'ko') || a[NAME].localeCompare(b[NAME], 'ko', { numeric: true }) || a[AREA] - b[AREA]; });   // 2단지가 10단지보다 앞
    return hit.map(function (h, i) { return [h, i]; }).sort(function (a, b) { return b[0][SALE_N] + b[0][JEONSE_N] - a[0][SALE_N] - a[0][JEONSE_N] || a[1] - b[1]; }).map(function (x) { return x[0]; });
  }
  function label(h) { return /^[\d(]/.test(h[NAME]) && h[LOT] ? h[DONG] + ' ' + h[LOT] : h[NAME]; }   // 이름 없이 번지만 신고된 건물(「(104-12)」)
  var zone = {
    capital: function (sido) { return sido === '서울' || sido === '경기' || sido === '인천'; },
    // 특별시·광역시. 전남광주통합특별시는 옛 광주의 다섯 구만
    metro: function (sido, name) { return METRO.indexOf(sido) >= 0 || (sido === '광주·전남' && /구$/.test(name)); }
  };
  window.AptPrice = { won: won, period: period, get: get, find: find, label: label, zone: zone };

  var box = $('apt-load'); if (!box) return;
  var SHOW = 6, body = box.querySelector('.ld-b'), to = box.getAttribute('data-price'), toName = box.getAttribute('data-name');
  var sido, sgg, q, list, note, kind = '', unit = '단지', data = null, picked = null, asked = 0, filled = '', base = '', put = 0, gong = document.querySelector('details[data-gong]');
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function option(v, t) { var o = el('option', '', t); o.value = v; return o; }
  function say(t) { note.textContent = t; }
  function send(id, type) { $(id).dispatchEvent(new Event(type, { bubbles: true })); }

  function pick(h, btn) {
    var also = [], large = box.getAttribute('data-large'), region = box.getAttribute('data-region'), jeonse = box.getAttribute('data-jeonse');
    if (region) { $(region).value = zone[box.getAttribute('data-zone')](data.s, data.n.slice(data.n.lastIndexOf(' ') + 1)) ? 'metro' : 'other'; send(region, 'change'); also.push('지역'); }
    if (large && $(large).checked !== (h[BAND] === 'l')) { $(large).checked = h[BAND] === 'l'; send(large, 'change'); also.push('전용면적'); }
    var tail = '';
    if (jeonse && h[JEONSE]) { S.setMoney(jeonse, h[JEONSE] * 10000); send(jeonse, 'input'); filled = $(jeonse).value; tail = ' 새 전세 ' + won(h[JEONSE]) + '원도 넣었습니다.'; }
    else if (jeonse) {   // 새 전세가 없는 단지: 앞서 불러온 다른 단지의 전세가 남아 있으면 비운다. 직접 넣은 값은 건드리지 않는다
      if (filled && $(jeonse).value === filled) { $(jeonse).value = ''; send(jeonse, 'input'); }
      filled = ''; tail = ' 이 ' + unit + (unit === '단지' ? '는' : '은') + ' 최근 새 전세가 없어 전세금은 넣지 않았습니다. 직접 넣어 주세요.';
    }
    put = h[SALE] * 10000; S.setMoney(to, put); send(to, 'input');
    picked = h; mark(btn);
    say(label(h) + ' 전용 ' + h[AREA] + '㎡의 매매 ' + won(h[SALE]) + '원을 ' + toName + ' 칸에 넣었습니다.' + tail +
      (also.length ? ' ' + also.join('·') + '도 이 ' + unit + '에 맞췄습니다.' : '') + (h[SALE_N] < 3 ? ' 매매가 ' + h[SALE_N] + '건뿐이라 다른 거래도 함께 보세요.' : '') + (box.getAttribute('data-tail') ? ' ' + box.getAttribute('data-tail') : '') + (kind === 'v-' ? ' 보증기관은 빌라의 집값을 대체로 공시가격의 140%로 봅니다.' + (!gong ? '' : gong.hasAttribute('data-see') ? ' 아래 「공시가격 보기」에서 볼 수 있습니다.' : ' 아래 「공시가격 불러오기」로 넣어 보세요.') : ''));
  }
  function mark(btn) { [].forEach.call(list.children, function (b) { var on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); }); }
  function draw() {
    list.textContent = ''; if (!data) return;
    var hits = find(data.h, q.value, function (h) { return h[SALE]; });
    hits.slice(0, SHOW).forEach(function (h) {
      var b = el('button', 'ld-item'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      var name = el('b', '', label(h) + ' 전용 ' + h[AREA] + '㎡ '); name.appendChild(el('small', '', h[DONG])); b.appendChild(name);
      b.appendChild(el('span', '', '매매 ' + won(h[SALE]) + ' (' + h[SALE_N] + '건)'));
      b.appendChild(el('span', '', '새 전세 ' + (h[JEONSE] ? won(h[JEONSE]) + ' (' + h[JEONSE_N] + '건)' : '없음')));
      b.addEventListener('click', function () { pick(h, b); });
      list.appendChild(b); if (h === picked) mark(b);
    });
    base = !hits.length ? '신고된 매매가 있는 ' + unit + ' 가운데 맞는 것이 없습니다. 이름 일부나 동 이름으로 찾아보세요.' :
      period(data.from, data.at) + ' 맺은 계약의 가운데값입니다. 누르면 ' + toName + ' 칸에 들어갑니다.' + (hits.length > SHOW ? ' 맞는 것이 ' + hits.length + '개라 앞의 ' + SHOW + '개만 보입니다. 이름을 더 넣어 좁혀 보세요.' : '');
    say(base);
  }
  function load() {
    data = null; picked = null; list.textContent = ''; q.value = ''; q.disabled = true;
    if (!sgg.value) { say('시·군·구를 고르세요.'); return; }
    var mine = ++asked; say('불러오는 중입니다.');
    get(kind + sgg.value).then(function (d) { if (mine !== asked) return; data = d; q.disabled = false; draw(); },
      function () { if (mine !== asked) return; sgg.value = ''; say('실거래가를 불러오지 못했습니다. 잠시 뒤 시·군·구를 다시 골라 보세요.'); });   // 비워 두어야 같은 곳을 다시 골라도 받는다
  }
  // idx.k는 자료를 받은 집 종류([앞글자, 이름]). 전세 계산기(data-kinds)에서 둘 이상이면 고르는 칸을 맨 앞에 둔다
  function build(idx) {
    var row = el('div', 'ld-row'), kinds = box.hasAttribute('data-kinds') && idx.k && idx.k.length > 1 ? idx.k : null, sel, turn = 0;
    sido = el('select'); sido.setAttribute('aria-label', '시·도'); sgg = el('select'); sgg.setAttribute('aria-label', '시·군·구');
    q = el('input', 'ap-q'); q.type = 'text'; q.autocomplete = 'off'; q.disabled = true;
    list = el('div', 'ld-list'); note = el('p', 'field-help'); note.setAttribute('aria-live', 'polite');
    function fillSido() {
      var names = [], was = sido.value, t = (unit === '단지' ? '단지 이름이나 동' : '건물 이름이나 동, 번지'); q.placeholder = t; q.setAttribute('aria-label', t);
      idx.r.forEach(function (r) { if (names.indexOf(r[1]) < 0) names.push(r[1]); });
      sido.textContent = ''; sido.appendChild(option('', '시·도')); names.forEach(function (n) { sido.appendChild(option(n, n)); });
      sido.value = names.indexOf(was) < 0 ? '' : was;
    }
    function fillSgg() {
      var was = sgg.value; sgg.textContent = ''; sgg.appendChild(option('', '시·군·구'));
      var mine = idx.r.filter(function (r) { return r[1] === sido.value; });
      mine.forEach(function (r) { sgg.appendChild(option(r[0], r[2])); }); sgg.disabled = !mine.length;
      if (mine.length === 1) sgg.value = mine[0][0];   // 세종시
      else if (mine.some(function (r) { return r[0] === was; })) sgg.value = was;   // 종류만 바꾸면 고른 지역은 그대로
      load();
    }
    function first() { if (!sido.value) say('시·도와 시·군·구를 고르면 ' + unit + (unit === '단지' ? '가' : '이') + ' 나옵니다.'); }
    if (kinds) {
      sel = el('select', 'ld-kind'); sel.setAttribute('aria-label', '집 종류'); kinds.forEach(function (k) { sel.appendChild(option(k[0], k[1])); }); body.appendChild(sel);
      sel.addEventListener('change', function () {
        var k = sel.value, mine = ++turn; asked++; data = null; picked = null; list.textContent = ''; q.disabled = true; say('불러오는 중입니다.');
        get(k + 'index').then(function (d) { if (mine !== turn) return; idx = d; kind = k; unit = k ? '건물' : '단지'; fillSido(); fillSgg(); first(); },
          function () { if (mine !== turn) return; sel.value = kind; load(); say('실거래가를 불러오지 못했습니다. 잠시 뒤 종류를 다시 골라 보세요.'); });
      });
    }
    row.appendChild(sido); row.appendChild(sgg);
    [row, q, list, note].forEach(function (e) { body.appendChild(e); });
    sido.addEventListener('change', fillSgg); sgg.addEventListener('change', load);
    q.addEventListener('input', draw);
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });   // 계산 폼 안이라 그냥 두면 결과로 넘어간다
    fillSido(); fillSgg(); first();
  }
  function open() {
    if (!box.open || sido) return;
    body.textContent = ''; body.appendChild(el('p', 'field-help', '불러오는 중입니다.'));
    get('index').then(function (idx) { if (sido) return; body.textContent = ''; build(idx); },
      function (e) { body.textContent = ''; body.appendChild(el('p', 'field-help', e && e.message === '404' ? '실거래가 자료를 아직 받지 못했습니다.' : '실거래가를 불러오지 못했습니다. 접었다 다시 펼쳐 보세요.')); });
  }
  box.addEventListener('toggle', open); open();
  // 값을 손으로 고치거나 더하기 단추, 공시가격 불러오기, 예시·지우기로 바꾸면 고른 표시와 「넣었습니다」를 지운다
  function clear() { if (list && picked) { picked = null; mark(null); say(base); } }
  $(to).addEventListener('input', function () { if (S.parseMoney($(to).value) !== put) clear(); });
  S.$$('.chip[data-preset]').forEach(function (c) { c.addEventListener('click', clear); });
})();
