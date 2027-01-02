/* 계산기의 「공시가격 불러오기」 (2027-01-02). 국토교통부 공동주택 공시가격을 건물과 면적마다 모은 자료에서 골라 금액 칸에 넣는다.
   자료는 배포할 때 들어오는 apt/p-index.json(연도, 기준일, 지역 목록)과 apt/p-<시군구 코드>.json(건물마다 면적, 세대 수, 최저·가운데·최고)이고, 펼쳤을 때만 받는다.
   고른 지역과 건물, 찾은 말은 어디로도 보내지 않고 저장하지도 않는다. 받는 것은 지역 파일 하나뿐이라 건물 이름은 주소에 실리지 않는다.
   쓰는 법 넷(tools/build/pages_new.py의 gong_load): 그대로 넣기, 합계에 더하기(data-add), 비율을 곱해 넣기(data-rate, 전세보증보험), 보이기만 하기(data-see, 전세 사기 체크) */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, A = window.AptPrice, boxes = document.querySelectorAll('details[data-gong]');
  if (!A || !boxes.length) return;
  var SHOW = 6, SITE = 'https://www.realtyprice.kr/', WORD = ['최저', '가운데', '최고'];
  var NEW_FROM = 5;   // 새 공시가격은 해마다 4월 말에 나온다. 이 달부터는 여기 값이 지난해 것이라고 알린다
  var ready = {}, text = new Intl.Collator('ko', { numeric: true });   // 2단지가 10단지보다 앞

  function el(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; if (t) e.textContent = t; return e; }
  function button(cls, t, fn) { var b = el('button', cls, t); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function option(v, t) { var o = el('option', '', t); o.value = v; return o; }
  function send(id, type) { $(id).dispatchEvent(new Event(type, { bubbles: true })); }
  function man(v) { return A.won(Math.floor(v)); }                              // 만원 단위, 만원 아래는 버림
  function won(v) { return man(v).replace(/ /g, '\u00a0') + '원'; }              // 금액 가운데에서 줄이 꺾이지 않게
  function range(a, b) { return Math.floor(a) === Math.floor(b) ? won(a) : won(a) + '~' + won(b); }
  function day(d, y) { return /^\d{8}$/.test(d || '') ? d.slice(0, 4) + '년 ' + +d.slice(4, 6) + '월 ' + +d.slice(6) + '일' : y + '년'; }
  function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ''); }

  // ---- 지역 파일: 찾기에 쓸 글자를 미리 만들고 동, 이름, 번지 순서로 놓는다. 그래야 글자를 넣을 때마다 다시 셈하지 않는다(송파구는 9,000동쯤) ----
  function region(code) {
    if (!ready[code]) {
      ready[code] = A.get('p-' + code).then(function (d) {
        var at = d.d.map(function (n, i) { return i; }).sort(function (a, b) { return text.compare(d.d[a], d.d[b]); }), turn = [];
        at.forEach(function (i, k) { turn[i] = k; });
        var homes = d.h.map(function (h) {
          var dong = d.d[h[0]], lot = h[1], name = /[^\d\s(),.-]/.test(h[2]) ? h[2] : '';   // 이름 없이 번지만 적힌 건물은 번지로 부른다
          if (typeof dong !== 'string' || !h[4].length) throw new Error('shape');
          return { turn: turn[h[0]], dong: dong, lot: lot, name: name, call: name || dong + ' ' + lot, where: name ? dong + ' ' + lot : '', apt: h[3] === 'a', size: h[4], word: norm(name), key: norm(dong) + ' ' + norm(name) + (/[가-힣A-Za-z]{2}/.test(lot) ? ' ' + norm(lot) : '') };   // 번지가 없어 「○○지구 A3블록」으로 적힌 새 단지는 그 글자로도 찾는다
        }).sort(function (a, b) { return a.turn - b.turn || text.compare(a.name, b.name) || text.compare(a.lot, b.lot); });
        return { code: code, y: d.y, sido: d.s, sgg: String(d.n).replace(/\s*\(.*$/, ''), homes: homes };   // 「중구 (지금 제물포구·영종구)」의 괄호를 뗀다
      });
      ready[code].catch(function () { delete ready[code]; });
    }
    return ready[code];
  }
  function lotOf(h, w) { return h.lot === w || h.lot.indexOf(w.indexOf('-') < 0 ? w + '-' : w) === 0; }   // 「123」은 123과 123-4, 「123-4」는 앞에서부터
  // 이름이 넣은 말과 똑같은 건물, 그 말로 시작하는 건물, 나머지 차례. 그래야 「리센츠」를 넣었을 때 리센츠빌 여섯 줄에 밀리지 않는다.
  // 전세 계산기(villa)는 그보다 빌라를 앞에 두되, 이름이 똑같은 아파트는 한 줄을 남긴다. 그 줄이 없으면 그 아파트가 자료에 없는 줄 안다
  function scan(homes, words, size, villa) {
    var to = [[], [], [], [], [], []], n = 0, apts = 0;
    homes.forEach(function (h) {
      if (!words.every(function (w) { return h.key.indexOf(w) >= 0 || lotOf(h, w); })) return;
      var k = to[(words.indexOf(h.word) >= 0 ? 0 : words.some(function (w) { return h.word.indexOf(w) === 0; }) ? 1 : 2) + (villa && h.apt ? 3 : 0)];
      h.size.forEach(function (s) {
        if (size && s[0] !== size) return;
        n++; if (h.apt) apts++;
        if (k.length < SHOW) k.push({ h: h, s: s });
      });
    });
    var rows = [].concat.apply([], to).slice(0, SHOW), near = rows.some(function (r) { return r.h.apt; });
    if (to[3].length && !near) { rows[SHOW - 1] = to[3][0]; near = true; }
    return { rows: rows, n: n, apt: apts, near: near };   // near: 보이는 줄에 아파트가 있는지
  }
  // 낱말이 모두 이름이나 동, 번지에 맞는 것. 「84㎡」와 「84.99」는 면적이다. 맞는 것이 없으면 낱말을 고쳐 다시 찾는다: 「헬리오 84」의 84는 면적으로(1), 「신림5동」은 「신림동」으로(2),
  // 「은마아파트」는 「은마」로(4, 자료의 단지 이름에는 대개 「아파트」가 없다). 하나씩 고쳐 보고 안 되면 함께 고친다
  function find(homes, q, villa) {
    var size = 0, tried = {}, hit, words = q.replace(/(^|\s)산\s+(?=\d)/g, '$1산').split(/\s+/).map(function (w) { return norm(w).replace(/번지$/, ''); }).filter(function (w) {
      var m = /^(?:전용)?(\d{1,3})(?:(?:\.\d+)?(?:㎡|m2|m²)|\.\d+)$/.exec(w); if (m) size = +m[1]; return w && !m;
    });
    var nums = words.filter(function (w) { return /^\d{2,3}$/.test(w); }), num = !size && nums.length === 1 && words.length > 1 ? nums[0] : '';
    [0, 1, 2, 4, 3, 5, 6, 7].some(function (how) {
      var w = words, k;
      if (how & 1) { if (!num) return false; w = w.filter(function (x) { return x !== num; }); }
      if (how & 2) w = w.map(function (x) { return x.replace(/^(\D+)\d+동$/, '$1동'); });
      if (how & 4) w = w.map(function (x) { return x.replace(/아파트$/, ''); }).filter(Boolean);
      k = (how & 1) + w.join(' '); if (tried[k] || how && !w.length) return false;
      tried[k] = 1; hit = scan(homes, w, how & 1 ? +num : size, villa); return hit.n;
    });
    return hit;
  }
  function inside(n) { return /^(.+?) \(지금 (.+)\)$/.exec(n); }   // 「중구 (지금 제물포구·영종구)」. 고르는 칸이 좁아 「중구(제물포·영종)」으로 줄이고, 고르면 아래 글에 지금 이름을 적는다

  [].forEach.call(boxes, function (box) {
    var get = function (k) { return box.getAttribute('data-' + k); };
    var body = box.querySelector('.ld-b'), to = get('price'), where = get('region'), rate = +get('rate') || 100, see = box.hasAttribute('data-see'), add = box.hasAttribute('data-add');
    var villa = rate !== 100, thing = villa ? '빌라' : '건물';   // 비율을 곱하는 두 곳은 전세 계산기라 빌라를 찾는 사람이 쓴다
    var idx, sido, sgg, q, seek, list, card, more, note, go, data = null, asked = 0, opened = false;
    var picked = null, put = null, anyApt = false, wait = 0, shown = null, asking = '';   // put: 칸에 넣은 금액. 칸이 바뀌면 null. shown: 목록을 그린 말. asking: 합계에 더할지 묻는 중('have'), 묻는 사이 칸을 비웠으면 'empty'
    function name() { return get('name'); }   // 보유세의 집 1은 두 채부터 「집 1 공시가격」으로 바뀐다(js/holding-tax.js)
    var base = 0, last = 0, mode = '';                        // 합계 칸(data-add)만 쓴다. base: 이 집을 더하기 전 합계, last: 마지막으로 만든 합계, mode: 다음에 고른 집을 더할지('add') 아까 집과 바꿀지('redo')

    // ---- 아래 글. 같은 말을 다시 쓰지 않아야 화면 읽기가 글자마다 되풀이하지 않는다 ----
    var said = '';
    function say(t, tail) {
      if (said === t + (tail || '')) return;
      said = t + (tail || ''); note.textContent = t;
      if (tail) { var a = el('a', '', '공시가격 알리미'); a.href = SITE; a.target = '_blank'; a.rel = 'noopener'; note.appendChild(a); note.appendChild(document.createTextNode(tail)); }
    }
    function actions() { go.textContent = ''; [].forEach.call(arguments, function (b) { if (b) go.appendChild(b); }); }

    function up(v) { return v * rate / 100; }
    function zone() { return where && (A.zone[get('zone')](data.sido, data.sgg) || (get('zone') === 'metro' && /^29/.test(data.code))) ? 'metro' : 'other'; }   // 29는 옛 광주광역시
    function now() { return S.parseMoney($(to).value); }
    function put_(v) {
      if (where && $(where).value !== zone()) { $(where).value = zone(); send(where, 'change'); }
      put = last = v; S.setMoney(to, v); send(to, 'input');
    }

    // ---- 고른 면적의 값. i는 0 최저, 1 가운데, 2 최고. fresh가 아니면 단추만 그리고 칸은 두지 않는다 ----
    function choose(i) {
      var v = picked.s.slice(2), g, multi = v[0] !== v[2];
      more.textContent = ''; if (!multi) return;
      more.appendChild(el('p', 'gl-t', villa ? '공시가격의 ' + rate + '% (괄호는 공시가격)' : '넣을 값 (' + data.y + '년 공시가격)'));
      g = el('div', 'gl-pick' + (up(v[2]) >= 1e6 ? ' gl-x' : up(v[2]) >= 1e5 ? ' gl-w' : '') + (villa ? ' gl-r' : '')); g.setAttribute('role', 'group'); g.setAttribute('aria-label', '넣을 값');
      WORD.forEach(function (w, k) {
        var b = button('', '', function () { if (add && put === null) { base = 0; if (now()) { picked.i = k; press(k); return offer(); } } fill(k); });
        b.appendChild(el('span', '', w)); b.appendChild(el('b', '', man(up(v[k])))); if (villa) b.appendChild(el('span', 'gl-s', '(' + man(v[k]) + ')'));
        g.appendChild(b);
      });
      more.appendChild(g); press(i);
    }
    function press(i) { [].forEach.call(more.querySelectorAll('button'), function (b, k) { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i ? 'true' : 'false'); }); }
    // 최고가 최저의 1.5배를 넘는 빌라는 93%가 반지하와 지상이 섞인 건물이고, 거의 모두 최저가 반지하 집의 값이었다(2026년 자료). 자료에는 반지하인지 적지 않아 그런 때가 많다고만 알린다
    function low() { return !picked.h.apt && picked.s[4] > picked.s[2] * 1.5 ? ' 최저와 최고가 크게 벌어지는 빌라는 최저가 반지하 집의 값일 때가 많습니다.' : ''; }
    function quote() { return picked.h.apt ? ' KB시세나 부동산테크 시세가 있으면 보증기관은 이 값을 쓰지 않습니다.' : ''; }   // 전세 두 쪽에서 아파트를 공시가격으로 볼 때
    function called(i) { return picked.s[2] === picked.s[4] ? data.y + '년' : WORD[i]; }

    function fill(i) {   // 금액을 칸에 넣고 아래 글을 쓴다
      var v = picked.s.slice(2), one = v[0] === v[2], kept = where ? ' 지역도 맞췄습니다.' : '';
      picked.i = i; asking = ''; put_(base + Math.round(up(v[i]) * 10000)); press(i); mode = '';
      if (villa) {
        var max = function (x) { return S.hugMax(zone(), up(x) * 10000) / 10000; };
        say('앞선 빚이 없을 때 이 면적의 보증금 상한은 ' + (max(v[0]) === max(v[2]) ? '' : '집에 따라 ') + range(max(v[0]), max(v[2])) + '입니다.' + quote() + low() + ' ' + (one ? data.y + '년 공시가격 ' + won(v[i]) + '의 ' + rate + '%를 ' : WORD[i] + ' 값을 ') + name() + ' 칸에 넣고 지역도 맞췄습니다. 계약할 집의 값은 ', '에서 동과 호로 확인하세요.');
      } else {
        say(called(i) + ' 공시가격 ' + won(v[i]) + '을 ' + (base ? '더해 ' + name() + '가 ' + won(put / 10000) + '이 됐습니다. 아래 「보유 주택」도 집 수에 맞게 고르세요.' : name() + ' 칸에 넣었습니다.') + (add ? ' 공동명의인 집이면 내 지분만큼만 넣으세요.' : '') + kept + (one ? '' : ' 같은 면적이라도 층과 방향에 따라 다릅니다.' + low()) + (where ? ' 사려는 집의 값은 ' : ' 우리 집 값은 '), '에서 동과 호로 확인하세요.');
      }
      if (add) actions(button('gl-go', '다른 집을 골라 합계에 더하기', function () { mode = 'add'; q.value = ''; back(); q.focus(); }), base ? house() : ''); else actions();
    }
    // 종부세 합계 칸에 이미 값이 있으면 묻는다. 묻는 사이에 합계를 고치면 물음의 금액도 바꾼다(check). 단추는 다시 만들지 않는다: 칸에서 나오며 바로 누르면 누름이 사라진다
    function offer() {
      var v = Math.round(up(picked.s[2 + picked.i]) * 10000), had = now(), k = had ? 'have' : 'empty', what = called(picked.i) + ' 공시가격 ' + won(v / 10000) + '을 ';
      say(had ? name() + ' 칸에 이미 ' + S.fmtKorean(had).replace(/ /g, '\u00a0') + '이 있습니다. ' + what + '더하면 ' + S.fmtKorean(had + v).replace(/ /g, '\u00a0') + '입니다.' : name() + ' 칸이 비었습니다. ' + what + '넣으려면 누르세요.');
      if (asking === k) return;
      asking = k;
      if (had) actions(button('gl-go', '합계에 더하기', function () { take(now()); }), button('gl-go gl-sub', '이 집 값으로 바꾸기', function () { take(0); })); else actions(button('gl-go', '합계 칸에 넣기', function () { take(0); }));
    }
    function house() { var a = el('a', 'gl-go gl-sub', '집마다 따로 넣는 보유세 계산기'); a.href = 'holding-tax.html'; return a; }   // 합계로 셈하면 두 채부터 종부세가 적게 나온다
    function take(b) { base = b; fill(picked.i); again.focus({ preventScroll: true }); }
    function show() {   // 전세 사기 체크: 시세 칸에는 넣지 않고 보이기만 한다
      var v = picked.s.slice(2), a = el('a', 'gl-go', '전세보증보험 계산기에서 보기');
      more.textContent = ''; more.appendChild(el('p', 'gl-t', '보증기관이 보는 집값 (공시가격의 ' + rate + '%)')); more.appendChild(el('p', 'gl-v', range(up(v[0]), up(v[2]))));
      say('시세가 아니라서 ' + name() + ' 칸에는 넣지 않았습니다. 전세가율은 실거래가나 KB시세로 보세요.' + quote() + low() + ' 이 집값으로 보증이 되는지는 아래에서 봅니다.' + (v[0] < v[2] ? ' 최저 값을 넣어 엽니다.' : ''));
      function link() {   // 보증금과 근저당은 누를 때의 값으로. 주소의 # 뒤라 서버로 가지 않고, 연 쪽이 바로 지운다(js/common.js takeLink)
        a.href = 'jeonse-insurance.html#v=region=' + (A.zone.capital(data.sido) ? 'metro' : 'other') + '&price=' + Math.round(up(v[0]) * 10000) + ['deposit', 'senior'].map(function (k) { var x = S.parseMoney($(k).value); return x ? '&' + k + '=' + x : ''; }).join('') + '&registered=1&broker=1';
      }
      link(); ['mousedown', 'touchstart', 'focus', 'click'].forEach(function (k) { a.addEventListener(k, link, { passive: true }); });
      actions(a);
    }
    // 아파트는 보증기관이 시세를 먼저 본다. 종류를 가르는 기준이 완벽하지 않으니 막지 않고, 공시가격으로 이어 갈 길을 아래에 둔다
    function warn(next) {
      var up_ = $('apt-load');
      say('아파트는 보증기관이 KB시세나 부동산테크 시세를 먼저 봅니다. 위의 「실거래가 불러오기」를 쓰세요.');
      actions(button('gl-go', '실거래가 불러오기 펼치기', function () { box.open = false; up_.open = true; up_.scrollIntoView({ block: 'center' }); up_.querySelector('summary').focus({ preventScroll: true }); }),
        button('gl-go gl-sub', '시세가 없는 작은 아파트라면 공시가격으로 보기', function () { anyApt = true; next(); }));
    }

    var again = button('', '다시 고르기', function () {
      var was = picked; mode = add && put !== null ? 'redo' : ''; back(was);
    });
    // 목록으로 돌아간다. 찾던 말과 목록은 그대로 두고, 초점은 아까 고른 줄에 둔다
    function back(was) {
      picked = null; put = null; asking = ''; card.hidden = true; more.textContent = ''; seek.hidden = list.hidden = false; draw();
      if (!was) return;
      var b = [].filter.call(list.children, function (x) { return x._s === was.s; })[0] || q, y; b.focus({ preventScroll: true });
      y = b.getBoundingClientRect(); if (y.top < 72 || y.bottom > innerHeight - 96) b.scrollIntoView({ block: 'center' });   // 아래쪽 줄이면 화면 밖이라 초점이 안 보인다. 위의 머리와 폰 아래 막대 높이를 뺀다
    }
    // 목록을 접고 고른 줄 하나만 남긴다. 값이 들어간 칸이 화면 밖이면 그 칸을 머리 바로 아래로 옮긴다
    function pick(r) {
      clearTimeout(wait); wait = 0; asking = '';
      picked = { h: r.h, s: r.s, i: villa ? 0 : 1 }; put = null; seek.hidden = list.hidden = true; card.hidden = false; card.textContent = '';
      var t = el('div'), b = el('b', '', r.h.call + ' '); b.appendChild(el('i', '', '전용 ' + r.s[0] + '㎡')); t.appendChild(b); t.appendChild(el('span', '', (r.h.where ? r.h.where + ', ' : '') + r.s[1].toLocaleString('ko-KR') + '세대'));
      card.appendChild(t); card.appendChild(again); more.textContent = '';
      if (villa && r.h.apt && !anyApt) warn(function () { set(); again.focus({ preventScroll: true }); }); else set();
      var f = see ? box : $(to).closest('.field'), y = f.getBoundingClientRect().top, head = document.querySelector('.site-header'), top = head ? Math.max(0, head.getBoundingClientRect().bottom) : 0;
      if (y < top || y > innerHeight / 2) scrollBy(0, y - top - 12);
      again.focus({ preventScroll: true });
    }
    function set() {
      if (see) return show();
      choose(picked.i);
      if (add && !(mode === 'redo' && now() === last)) { base = mode === 'add' ? now() : 0; if (mode !== 'add' && now()) return offer(); }   // 직접 넣어 둔 합계가 있으면 더할지 바꿀지 묻는다
      fill(picked.i);
    }

    // ---- 칸의 값을 손으로 고치거나 다른 것이 바꾸면 「넣었습니다」가 틀린 말이 된다. 누가 바꿨는지가 아니라 값이 같은지로 가린다(더하기 단추와 실거래가 불러오기도 값을 바꾼다) ----
    function check() {
      if (asking) return offer();
      if (!picked && mode === 'redo' && now() !== last) { mode = ''; base = 0; if (data) draw(); return; }   // 더한 집을 다시 고르는 사이에 합계를 고치면 그 집만 바꿀 수 없다
      if (put === null || !picked || (now() === put && (!where || $(where).value === zone()))) return;
      put = null; base = 0; mode = ''; press(-1); actions();
      say(name() + ' 칸의 값' + (where ? '이나 지역' : '') + '이 바뀌었습니다.' + ' 이 건물의 값을 다시 넣으려면 ' + (more.firstChild ? '위의 최저·가운데·최고 가운데 하나를' : '「다시 고르기」를') + ' 누르세요.');
    }

    function draw() {
      clearTimeout(wait); wait = 0; list.textContent = ''; actions(); if (!data) return;
      var words = shown = q.value.trim(), m = data.was; if (!words) { say((m ? data.y + '년 1월 1일의 ' + m[1] + '이고, 지금은 ' + m[2].replace('·', '와 ') + '입니다. ' : '') + thing + ' 이름이나 동, 번지를 넣으면 나옵니다.'); return; }
      var hit = find(data.homes, words, villa && !anyApt), rows = hit.rows;
      if (villa && hit.n && hit.apt === hit.n && !anyApt) { warn(function () { draw(); var b = list.querySelector('button'); (b || q).focus({ preventScroll: true }); }); return; }
      rows.forEach(function (r) {
        var s = r.s, b = button('ld-item', '', function () { pick(r); }), t = el('b', '', r.h.call + ' '); b._s = s;
        t.appendChild(el('i', '', '전용 ' + s[0] + '㎡')); t.appendChild(document.createTextNode(' ')); t.appendChild(el('small', '', r.h.where + (villa && r.h.apt ? (r.h.where ? ', ' : '') + '아파트' : ''))); b.appendChild(t);
        // 한두 세대뿐이면 그 집의 값이라 목록에는 적지 않고, 고른 사람에게만 보인다
        b.appendChild(el('span', '', s[1] < 3 ? s[1] + '세대, 누르면 공시가격이 나옵니다' : ('공시가격 ' + man(s[2]) + (s[2] < s[4] ? '~' + man(s[4]) : '')).replace(/ /g, '\u00a0') + ' (' + s[1].toLocaleString('ko-KR') + '세대)'));
        list.appendChild(b);
      });
      say(!rows.length ? '맞는 건물이 없습니다. 이름 일부나 동, 번지로 찾아보세요. 단독·다가구주택과 오피스텔은 이 자료에 없습니다.' :
        day(idx.d, data.y) + ' 기준입니다. 누르면 ' + (see ? '보증기관이 보는 집값이 나옵니다.' : villa ? '최저 공시가격의 ' + rate + '%가 ' + name() + ' 칸에 들어갑니다.' : mode === 'add' ? '가운데값을 ' + name() + '에 더합니다.' : mode === 'redo' && base ? '방금 더한 집이 이 집의 가운데값으로 바뀝니다.' : '가운데값이 ' + name() + ' 칸에 들어갑니다.') +
        (hit.n > SHOW ? ' 맞는 것이 ' + hit.n.toLocaleString('ko-KR') + '개라 앞의 ' + SHOW + '개만 보입니다. 이름을 더 넣거나 끝에 면적을 적어 보세요(예: 84㎡).' : '') + (villa && hit.apt && !hit.near ? ' 맞는 아파트도 있습니다. 아파트는 위의 「실거래가 불러오기」를 쓰세요.' : ''));
    }
    function typed(e) {   // 한글을 짜 맞추는 중에는 「빌」이 「비」를 거쳐 맞는 것이 잠깐 없어진다. 그때는 보던 목록을 잠시 둔다
      clearTimeout(wait); wait = 0; if (q.value.trim() === shown) return;   // 같은 말이면 다시 그리지 않는다. 줄을 누르는 순간 짜 맞추기가 끝나며 여기로 와서, 다시 그리면 누르던 단추가 사라진다
      anyApt = false;
      if (e && e.isComposing && data && list.firstChild && q.value.trim() && !find(data.homes, q.value.trim()).n) { wait = setTimeout(draw, 600); return; }
      draw();
    }
    function load() {
      data = null; shown = null; clearTimeout(wait); wait = 0; list.textContent = ''; actions(); q.value = ''; q.disabled = true; anyApt = false;
      var mine = ++asked; if (!sgg.value) { say(sido.value ? '시·군·구를 고르세요.' : '시·도와 시·군·구를 고르세요.'); return; }
      say('불러오는 중입니다.');
      region(sgg.value).then(function (d) { if (mine !== asked) return; data = d; d.was = inside(idx.r.filter(function (r) { return r[0] === d.code; })[0][2]); q.disabled = false; draw(); },
        function () { if (mine !== asked) return; sgg.value = ''; say('공시가격을 불러오지 못했습니다. 잠시 뒤 시·군·구를 다시 골라 보세요.'); });   // 비워 두어야 같은 곳을 다시 골라도 받는다
    }
    function build(d) {
      var row = el('div', 'ld-row'), sidos = [], year = S.today();
      idx = d; d.r.forEach(function (r) { if (sidos.indexOf(r[1]) < 0) sidos.push(r[1]); });
      if (!sidos.length) throw new Error('shape');
      seek = el('div'); list = el('div', 'ld-list'); card = el('div', 'gl-on'); card.hidden = true; more = el('div'); go = el('div'); note = el('p', 'field-help'); note.setAttribute('aria-live', 'polite');
      sido = el('select'); sido.setAttribute('aria-label', '시·도'); sgg = el('select'); sgg.setAttribute('aria-label', '시·군·구');
      q = el('input', 'ap-q'); q.type = 'text'; q.autocomplete = 'off'; q.disabled = true; q.placeholder = thing + ' 이름이나 동, 번지'; q.setAttribute('aria-label', q.placeholder);
      function fillSgg() {
        var mine = d.r.filter(function (r) { return r[1] === sido.value; });
        sgg.textContent = ''; sgg.appendChild(option('', '시·군·구')); mine.forEach(function (r) { var m = inside(r[2]); sgg.appendChild(option(r[0], m ? m[1] + '(' + m[2].replace(/구(?=·|$)/g, '') + ')' : r[2])); }); sgg.disabled = !mine.length;
        if (mine.length === 1) sgg.value = mine[0][0];   // 세종시
        load();
      }
      sido.appendChild(option('', '시·도')); sidos.forEach(function (n) { sido.appendChild(option(n, n)); });
      sido.addEventListener('change', fillSgg); sgg.addEventListener('change', load);
      q.addEventListener('input', typed); q.addEventListener('compositionend', function () { if (wait) typed(); });
      q.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });   // 계산 폼 안이라 그냥 두면 결과로 넘어간다
      row.appendChild(sido); row.appendChild(sgg); seek.appendChild(row); seek.appendChild(q);
      body.textContent = ''; [seek, list, card, more, note, go].forEach(function (e) { body.appendChild(e); });
      if (year.getFullYear() * 12 + year.getMonth() >= (+d.y + 1) * 12 + NEW_FROM - 1) body.appendChild(el('p', 'field-help gl-a', (+d.y + 1) + '년 공시가격이 나왔습니다. 여기 있는 값은 ' + d.y + '년 것이니 알리미에서 새 값을 보세요.'));
      if (villa) body.appendChild(el('p', 'field-help gl-a', '이 자료에는 주택으로 공시된 집만 있습니다. 계약할 호가 건축물대장에 근린생활시설로 적혀 있으면 보증 대상이 아니니 호마다 확인하세요.'));
      fillSgg();
    }
    function open() {
      if (!box.open || opened) return;
      opened = true; body.textContent = ''; body.appendChild(el('p', 'field-help', '불러오는 중입니다.'));
      A.get('p-index').then(build).catch(function (e) { opened = false; body.textContent = ''; body.appendChild(el('p', 'field-help', e && e.message === '404' ? '공시가격 자료를 아직 받지 못했습니다.' : '공시가격을 불러오지 못했습니다. 접었다 다시 펼쳐 보세요.')); });
    }
    box.addEventListener('toggle', open); open();
    if (see) return;
    $(to).addEventListener('input', check); if (where) $(where).addEventListener('change', check);
    window.addEventListener('pageshow', check);
    // 예시 단추와 「지우기」는 칸을 통째로 바꾸니 고른 것도 풀고 목록으로. 계산기가 값을 바꾼 다음에 본다
    S.$$('.chip[data-preset]').forEach(function (c) { c.addEventListener('click', function () { setTimeout(function () { if (picked && now() === put) return; mode = ''; base = 0; if (picked) back(); else if (data) draw(); }, 0); }); });
  });
})();
