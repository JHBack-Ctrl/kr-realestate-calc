/* LH 임대 모집공고와 공공분양·잔여세대 — 빌드가 순서대로 그려 둔 공고를 지역·유형으로 거르고, 오늘 날짜에 맞춰 「접수 중」「마감 D-3」을 적는다.
   신청이 끝난 공고는 아래 접힌 칸으로 내린다. 고른 조건은 저장하지도 보내지도 않는다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$;
  var box = $('lh-open'); if (!box) return;   // 받은 자료가 없는 쪽
  var SHOW = 10, STALE_DAYS = 3, LONG = 60,   // 신청이 이 날수 넘게 남은 공고는 D-day 대신 「접수 중」만 적는다(상시 모집)
    now = S.today(), all = false;
  function left(day) { return S.daysBetween(now, S.parseDate(day)); }
  function dday(n) { return n === 0 ? '오늘 마감' : n === 1 ? '내일 마감' : '마감 D-' + n; }
  var items = $$('.lh-item', box).map(function (e) {
    var a = e.querySelector('.sch'), start = left(a.getAttribute('data-start')), end = left(a.getAttribute('data-rend')), only = a.hasAttribute('data-close');
    var st = e.querySelector('.sch-state'), run = !only && start <= 0 && end >= 0;
    st.textContent = end < 0 ? '신청 끝' : only ? dday(end) : start > 0 ? (start === 1 ? '내일부터' : '신청 D-' + start) : end > LONG ? '접수 중' : '접수 중 · ' + dday(end);
    st.hidden = false; st.classList.toggle('on', run || end === 0);
    $$('.sch-dates li', e).forEach(function (li) { var b = left(li.getAttribute('data-b')), z = left(li.getAttribute('data-e')); li.classList.toggle('past', z < 0); li.classList.toggle('now', b <= 0 && z >= 0); });
    if (end < 0) $('lh-done').appendChild(e);
    return { el: e, region: a.getAttribute('data-region').split(' '), sub: e.getAttribute('data-sub'), done: end < 0 };
  });
  function paint() {
    var r = $('lh-region').value, s = $('lh-sub').value, n = 0, d = 0;
    items.forEach(function (i) {
      var fit = (!r || i.region.indexOf(r) >= 0 || i.region[0] === '전국' || (i.region.indexOf('광주·전남') >= 0 && (r === '광주' || r === '전남'))) && (!s || i.sub === s);
      if (i.done) { i.el.hidden = !fit; if (fit) d++; return; }
      if (fit) n++; i.el.hidden = !fit || (!all && n > SHOW);
    });
    S.setText('lh-n', n + '건'); $('lh-none').hidden = n > 0;
    var b = $('lh-all'); b.hidden = all || n <= SHOW; b.textContent = '나머지 ' + (n - SHOW) + '건 더 보기';
    S.setText('lh-done-n', d + '건'); $('lh-done-box').hidden = !d;
  }
  S.ready(function () {
    $('lh-stale').hidden = -left($('lh-card').getAttribute('data-at')) <= STALE_DAYS;
    ['lh-region', 'lh-sub'].forEach(function (id) { $(id).addEventListener('change', function () { all = false; paint(); }); });
    $('lh-all').addEventListener('click', function () { all = true; paint(); });
    paint();
  });
  window.addEventListener('pageshow', paint);   // 뒤로 가기로 돌아오면 브라우저가 고른 값을 스크립트보다 늦게 되살린다
})();
