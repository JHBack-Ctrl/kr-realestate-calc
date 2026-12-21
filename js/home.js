// 홈 타일 검색. 입력한 말이 들어간 타일만 남기고, 빈 묶음은 통째로 숨긴다.
(function () {
  'use strict';
  var q = document.getElementById('q');
  var count = document.getElementById('tile-count');   // 검색 결과 수(aria-live). 결과가 없을 때 안내도 여기에
  // 검색 중에는 타일이 아닌 묶음(지금 적용 중인 기준, 이 사이트의 원칙)을 숨겨 결과만 보이게 한다(2026-12-20)
  var extras = [document.getElementById('facts-sec'), document.getElementById('principles')].filter(Boolean);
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

  // 광고 배너(쿠팡 파트너스, 2026-12-22): data-until(그날까지)이 지나면 숨긴다. 처음에는 hidden이라 스크립트가 없으면 안 보인다.
  // 검색 중에는 기준 띠처럼 숨긴다(기간이 지난 배너는 검색을 지워도 다시 나오지 않게 기간 안일 때만 목록에 넣음)
  // 넓은 화면은 머리 오른쪽(#promo-top), 폰은 제철 묶음 아래(#promo). 둘 중 하나만 CSS가 보인다
  [].forEach.call(document.querySelectorAll('.promo[data-until]'), function (promo) {
    promo.hidden = now.getFullYear() + '-' + md > promo.getAttribute('data-until');
    if (!promo.hidden) extras.push(promo);
    // 그림을 못 불러오면(오프라인·차단) 깨진 그림 대신 배너째 숨긴다. 광고라 오프라인에서는 눌러도 갈 곳이 없어 서비스 워커에 미리 담지 않는다
    var img = promo.querySelector('img');
    if (img) img.addEventListener('error', function () { promo.hidden = true; var k = extras.indexOf(promo); if (k >= 0) extras.splice(k, 1); });
  });

  // 즐겨찾기: 계산기 화면에서 ☆를 누른 것. 아래 묶음의 타일을 복사해 맨 위에 둔다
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
        if (hit) { shown++; found[g.tiles[j].el.getAttribute('href')] = 1; }   // 많이 찾는 계산기와 분류에 같은 쪽이 있어 주소로 센다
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
    extras.forEach(function (e) { e.hidden = !!v; });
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
