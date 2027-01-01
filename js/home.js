// 홈 타일 검색. 입력한 말이 들어간 타일만 남기고, 빈 묶음은 통째로 숨긴다.
(function () {
  'use strict';
  var q = document.getElementById('q');
  var count = document.getElementById('tile-count');   // 검색 결과 수(aria-live). 결과가 없을 때 안내도 여기에
  // 검색 중에는 타일이 아닌 묶음(지금 적용 중인 기준, 지금 읽을 글, 이 사이트의 원칙)을 숨겨 결과만 보이게 한다(2026-12-20)
  var extras = [document.getElementById('facts-sec'), document.getElementById('principles'), document.getElementById('reads'), document.getElementById('my-home-sec'), document.getElementById('home-go'), document.getElementById('calc-go')].filter(Boolean);
  // 다가오는 분양·청약 일정: 종류마다 빌드가 넣은 공고 가운데 오늘 이후 것만 정해진 줄 수(data-show)만큼 보인다. 자료를 며칠 못 받아도 지난 날짜가 남지 않게 여기서 고른다
  var up = document.getElementById('sch-home');
  if (up) {
    var t0 = new Date(), t0s = t0.getFullYear() + '-' + ('0' + (t0.getMonth() + 1)).slice(-2) + '-' + ('0' + t0.getDate()).slice(-2);
    var grps = [].slice.call(up.querySelectorAll('.sch-grp')), tabBox = document.getElementById('sch-home-tabs');
    grps.forEach(function (g) {
      var shown = 0;
      [].forEach.call(g.querySelectorAll('li'), function (li) {
        var d = li.getAttribute('data-start'), n = Math.round((new Date(d + 'T00:00:00') - new Date(t0s + 'T00:00:00')) / 86400000);
        li.hidden = n < 0 || shown >= +g.getAttribute('data-show');
        if (!li.hidden) { shown++; li.querySelector('.r').textContent = n === 0 ? '오늘' : n === 1 ? '내일' : 'D-' + n; }
      });
      g.hidden = !shown;
    });
    var tabs = tabBox ? [].slice.call(tabBox.children) : [];
    // 폰에서는 탭으로 한 종류씩(css가 .on만 보임), 넓은 화면에서는 탭 없이 모두
    var openTab = function (k) {
      grps.forEach(function (g, i) { g.classList.toggle('on', i === k); });
      tabs.forEach(function (b, i) { b.classList.toggle('active', i === k); b.setAttribute('aria-pressed', i === k ? 'true' : 'false'); });
    };
    tabs.forEach(function (b, i) { b.hidden = grps[i].hidden; b.addEventListener('click', function () { openTab(i); }); });
    var firstOn = grps.map(function (g) { return g.hidden; }).indexOf(false);
    if (firstOn < 0) { up.hidden = true; up.setAttribute('data-off', ''); } else openTab(firstOn);
    if (tabBox && grps.filter(function (g) { return !g.hidden; }).length < 2) tabBox.hidden = true;
    up.classList.add('ready');
    extras.push(up);
  }
  // 새로 나온 기능: 올린 지 data-days일이 지난 쪽은 빼고, 남은 것이 없으면 줄째 숨긴다. 검색 중에도 숨긴다
  var news = document.getElementById('news');
  if (news) {
    var left = [].filter.call(news.querySelectorAll('a'), function (a) { a.hidden = (new Date() - new Date(a.getAttribute('data-pub') + 'T00:00:00')) / 86400000 > +news.getAttribute('data-days'); return !a.hidden; });
    if (left.length) extras.push(news); else news.hidden = true;
  }
  // 접기 단추(「다가오는 분양·청약 일정」, 「지금 읽을 글」): 접으면 제목 줄만 남고, 이 기기에 기억해 다음에 열 때도 접혀 있다
  var FOLD = 'jipcalc:fold', folded = window.Site ? (Site.lsGet(FOLD) || '').split(',').filter(Boolean) : [];
  [].forEach.call(document.querySelectorAll('.fold-btn'), function (b) {
    var id = b.getAttribute('data-fold'), sec = document.getElementById(id);
    var paint = function () { var off = folded.indexOf(id) >= 0; sec.classList.toggle('folded', off); b.setAttribute('aria-expanded', off ? 'false' : 'true'); b.querySelector('.w').textContent = off ? '펼치기' : '접기'; };
    b.addEventListener('click', function () { var i = folded.indexOf(id); if (i < 0) folded.push(id); else folded.splice(i, 1); if (window.Site) Site.lsSet(FOLD, folded.join(',')); paint(); });
    b.hidden = false; paint();
  });
  if (!q) return;

  // NEW: 처음 게시한 지 14일 안 된 쪽(data-pub는 빌드가 page_dates.json에서 넣는다). 2026-11에 30일 → 14일: 계산기 38개 중 14개에 붙어 뜻이 흐려졌다
  var now = new Date();
  [].forEach.call(document.querySelectorAll('.tile[data-pub]'), function (t) {
    var age = (now - new Date(t.getAttribute('data-pub') + 'T00:00:00')) / 86400000;
    if (age >= 0 && age <= 14) { var b = document.createElement('span'); b.className = 'badge-new'; b.textContent = 'NEW'; t.appendChild(b); }
  });

  // 제철 묶음: 오늘(월-일)이 data-from~data-to 안인 것만 보인다(끝이 시작보다 앞이면 해를 넘기는 기간). 판단을 브라우저에서 해 빌드 결과가 날짜에 따라 달라지지 않는다
  var md = ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
  var seasons = [].slice.call(document.querySelectorAll('.season-sec')).filter(function (s) {
    var a = s.getAttribute('data-from'), b = s.getAttribute('data-to');
    var on = a <= b ? (md >= a && md <= b) : (md >= a || md <= b);
    s.hidden = !on; return on;
  });

  // 광고 배너(쿠팡 파트너스): 기간·그림 실패는 js/common.js가 정한다(data-off). 검색 중에는 기준 띠처럼 숨기고, 검색을 지워도 data-off인 배너는 다시 보이지 않는다.
  [].push.apply(extras, document.querySelectorAll('.promo'));

  // 즐겨찾기: 계산기 화면에서 ☆를 누른 것. 아래 묶음의 타일을 복사해 검색창 바로 아래에 둔다(2027-01-01)
  var favSec = document.getElementById('fav-sec'), favTiles = document.getElementById('fav-tiles');
  if (favSec && favTiles && window.Site) {
    var added = 0;
    Site.getFavs().forEach(function (f) {
      var src = document.querySelector('.tiles.mini[data-group] .tile[href="' + f + '"]') || document.querySelector('[data-group] .tile[href="' + f + '"]');
      if (src) { favTiles.appendChild(src.cloneNode(true)); added++; }
    });
    favSec.hidden = !added;   // 즐겨찾기가 없으면 묶음째 숨긴다(2026-11: 빈 상자가 첫 화면을 차지했음). 방법은 계산기 제목 위 오른쪽 ☆ 단추
  }
  var hasFav = !!(favTiles && favTiles.children.length);
  var more = document.getElementById('more-guides');   // 접어 둔 안내 글. 검색할 때는 펼쳐서 찾는다

  var groups = [].slice.call(document.querySelectorAll('[data-group]')).map(function (g) {
    return {
      sec: g.closest('.sec'),
      tiles: [].slice.call(g.querySelectorAll('.tile')).map(function (t) {
        var label = t.querySelector('.t');
        return { el: t, key: ((t.getAttribute('data-k') || '') + ' ' + (label ? label.textContent : '')).toLowerCase() };
      })
    };
  });

  function apply() {
    var v = q.value.trim().toLowerCase();
    var any = false, i, secs = [], counts = [], found = {};
    for (i = 0; i < groups.length; i++) {
      var g = groups[i], shown = 0;
      for (var j = 0; j < g.tiles.length; j++) {
        var hit = !v || g.tiles[j].key.indexOf(v) !== -1;
        g.tiles[j].el.hidden = !hit;
        if (hit) { shown++; found[g.tiles[j].el.getAttribute('href')] = 1; }   // 같은 쪽이 두 묶음에 있어도 한 번만 세게 주소로 센다
      }
      var k = secs.indexOf(g.sec); if (k < 0) { k = secs.push(g.sec) - 1; counts[k] = 0; }   // 한 묶음에 타일 상자가 둘일 수 있다(안내 글: 새 글 + 접힌 글)
      counts[k] += shown;
      if (shown) any = true;
    }
    for (i = 0; i < secs.length; i++) if (secs[i]) secs[i].hidden = !counts[i];
    if (more) {
      if (v && !more.hasAttribute('data-was')) { more.setAttribute('data-was', more.open ? '1' : '0'); more.open = true; }
      if (!v && more.hasAttribute('data-was')) { more.open = more.getAttribute('data-was') === '1'; more.removeAttribute('data-was'); }
      more.classList.toggle('searching', !!v);
    }
    if (count) {
      var n = Object.keys(found).length;
      count.textContent = !v ? '' : any ? '검색 결과 ' + n + '개' : '찾는 계산기가 없습니다. 다른 말로 검색해 보세요.';
      count.classList.toggle('none', !!v && !any);
    }
    extras.forEach(function (e) { e.hidden = !!v || e.hasAttribute('data-off'); });
    seasons.forEach(function (s) { s.hidden = !!v; });   // 검색 중에는 제철 묶음도 숨긴다
    if (favSec) favSec.hidden = !!v || !hasFav;   // 검색 중에는 즐겨찾기 묶음을 숨겨 결과만 보이게
  }

  q.addEventListener('input', apply);
  // 검색창에서 엔터를 치면 첫 결과로 이동
  q.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var first = document.querySelector('.sec:not([hidden]) .tile:not([hidden])');   // 숨긴 묶음(즐겨찾기·제철) 안의 타일은 건너뛴다
    if (first) { e.preventDefault(); location.href = first.getAttribute('href'); }
  });
})();
