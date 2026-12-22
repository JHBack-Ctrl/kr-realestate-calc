/* 청약 경쟁률·당첨 가점: 종류·지역으로 거르고, 내 가점을 넣으면 최저 당첨 가점이 그 점수 이하였던 주택형을 표시한다.
   지난 결과를 견주기만 하고 당첨 가능성은 말하지 않는다. 넣은 점수는 저장하지도 보내지도 않는다.
   주소 끝 #my=54면 점수를, #r-번호면 그 단지를 펼친다(가점 계산기·청약 달력에서 넘어올 때) */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$;
  var list = $('res-list'); if (!list) return;
  var SHOW = 12, MAIN = ['서울', '경기', '인천'];
  var cards = $$('.res', list), all = false, region = '', group = $('r-group') ? $$('#r-group .chip')[0].getAttribute('data-v') : '';

  function fits(c) {
    var r = c.getAttribute('data-region');
    return (!group || c.getAttribute('data-group') === group) && (!region || (region === 'etc' ? MAIN.indexOf(r) < 0 : r === region));
  }
  function paint() {
    var on = cards.filter(fits);
    cards.forEach(function (c) { c.hidden = on.indexOf(c) < 0 || (!all && on.indexOf(c) >= SHOW); });
    S.setText('n-res', on.length + '곳');
    $('res-none').hidden = on.length > 0;
    var b = $('res-all'); b.hidden = all || on.length <= SHOW; b.textContent = '나머지 ' + (on.length - SHOW) + '곳 더 보기';
    mine(on);
  }
  var help = $('my-note').innerHTML;
  function mine(on) {
    var raw = $('my').value.trim(), my = Math.min(84, S.parseNonNegative(raw)), has = raw !== '', rows = 0, hit = 0, homes = 0;
    cards.forEach(function (c) {
      var n = 0;
      $$('tbody tr', c).forEach(function (tr) {
        var lo = tr.getAttribute('data-lo'), ok = has && lo !== null && parseFloat(lo) <= my;
        tr.classList.toggle('hit', ok); if (ok) n++;
        if (on.indexOf(c) >= 0 && lo !== null) rows++;
      });
      c.classList.toggle('has-hit', n > 0);
      if (on.indexOf(c) >= 0) { hit += n; if (n) homes++; }
    });
    var note = $('my-note');
    if (!has) { if (note.innerHTML !== help) note.innerHTML = help; return; }
    note.textContent = !rows ? '고른 조건에는 당첨 가점이 나온 주택형이 없습니다.' :
      '고른 단지에서 당첨 가점이 나온 주택형 ' + rows + '개 가운데 ' + hit + '개(' + homes + '곳)는 최저 당첨 가점이 ' + S.fmtRate(my) + '점 이하였습니다. 지난 결과이며 다음 청약의 당첨 여부를 뜻하지 않습니다.';
  }
  function wire(id, set) {
    var box = $(id); if (!box) return;
    $$('.chip', box).forEach(function (b) {
      b.addEventListener('click', function () {
        $$('.chip', box).forEach(function (x) { var y = x === b; x.classList.toggle('active', y); x.setAttribute('aria-pressed', y ? 'true' : 'false'); });
        set(b.getAttribute('data-v')); all = false; paint();
      });
    });
  }
  function fromHash() {
    var h = decodeURIComponent((location.hash || '').slice(1));
    if (S.myScore) { $('my').value = S.myScore; S.myScore = ''; return; }   // 점수는 js/common.js가 주소에서 떼어 둔다
    var c = /^r-\d+$/.test(h) && $(h); if (!c) return;
    var g = c.getAttribute('data-group'), chip = $('r-group') && $$('#r-group .chip').filter(function (x) { return x.getAttribute('data-v') === g; })[0];
    if (chip && g !== group) chip.click();
    if (!fits(c)) $$('#r-region .chip')[0].click();   // 지역을 골라 둔 채 넘어오면 「전체」로 되돌려야 그 단지가 보인다
    all = true; c.open = true; return c;
  }
  S.ready(function () {
    wire('r-group', function (v) { group = v; });
    wire('r-region', function (v) { region = v; });
    $('my').addEventListener('input', paint);
    $('res-all').addEventListener('click', function () { all = true; paint(); });
    var c = fromHash(); paint();
    if (c) c.scrollIntoView({ block: 'start' });
  });
  window.addEventListener('pageshow', paint);   // 뒤로 가기로 돌아오면 브라우저가 내 가점 칸을 스크립트보다 늦게 되살린다
  window.addEventListener('hashchange', function () { var c = fromHash(); paint(); if (c) c.scrollIntoView({ block: 'start' }); });
})();
