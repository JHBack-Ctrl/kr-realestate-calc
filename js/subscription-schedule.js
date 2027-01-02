/* 청약 달력 — 빌드가 접수 시작일 순서로 그려 둔 공고 카드를 읽어 이번 달 달력을 그리고,
   오늘 날짜에 맞춰 접수 중·예정 / 당첨자 발표·계약 / 지난 일정으로 나눈다. 자료를 새로 받지 않는 날에도 구분은 날마다 바뀐다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;
  var STALE_DAYS = 3;   // 받은 지 이 날수가 넘으면 안내를 띄운다
  var LIST_MAX = 10;    // 목록에 먼저 보이는 단지 수. 나머지는 단추를 누르면
  var CELL_MAX = 3;     // 달력 한 칸에 적는 줄 수. 넘는 것은 「+n」
  var WEEK = '일월화수목금토';
  var calCard = $('cal-card');
  if (!calCard) return;   // 받은 자료가 없는 쪽

  var now = S.today(), today = iso(now);
  var MAIN = ['서울', '경기', '인천'];   // 나머지 시·도는 「그 외 지역」(etc)으로 묶는다
  // 종류 탭마다 다른 말. 신청일이 자료에 없는 LH 공고는 공고 마감일에 놓여 있다(data-close)
  var DAY_WORD = { rent: ['접수일', ' 접수·마감'], land: ['신청일', ' 신청·마감'] }, DAY_BASE = ['청약 접수일', ' 청약 접수'];
  var state = { cat: '', region: '', sido: '', kind: '', what: 'r', view: 'day', all: false, allWait: false, ym: today.slice(0, 7), day: '' };
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function until(day) { return S.daysBetween(now, S.parseDate(day)); }
  function shift(ym, n) { return iso(new Date(+ym.slice(0, 4), +ym.slice(5) - 1 + n, 1)).slice(0, 7); }
  function md(day) { var d = S.parseDate(day); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + WEEK[d.getDay()] + ')'; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function by(k) { return function (a, b) { return a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0; }; }
  function stage(n) { return n.indexOf('특별') === 0 ? 's-sp' : n.indexOf('1순위') === 0 ? 's-r1' : n.indexOf('2순위') === 0 ? 's-r2' : 's-et'; }

  // 공고 하나의 오늘 상태. 날짜는 모두 YYYY-MM-DD라 글자 그대로 견준다
  function status(c) {
    if (c.close && today <= c.start) { var k = until(c.start); return { box: 'open', text: k === 0 ? '오늘 마감' : k === 1 ? '내일 마감' : '마감 D-' + k, on: k === 0 }; }
    if (today < c.start) { var n = until(c.start); return { box: 'open', text: n === 1 ? '내일 접수' : 'D-' + n, on: false }; }
    if (today <= c.rend) {
      var t = on(c, today);
      return { box: 'open', text: t.length ? '오늘 ' + t.join('·') : '접수 기간 중', on: true };
    }
    if (today <= c.end) {
      // 접수 뒤 남은 일 가운데 가장 가까운 것. LH는 서류 대상 발표·서류 접수·개찰·추첨이 더 있다
      var next = c.rows.filter(function (r) { return !r.rc && r.name.indexOf('공고') < 0 && r.e >= today; }).sort(by('b'))[0], w = next && next.name.replace(/ \d.*$/, '').replace('당첨자 ', '');
      if (!next) return { box: 'wait', text: '계약', on: false, day: c.end };
      if (next.b > today) return { box: 'wait', text: w + ' D-' + until(next.b), on: false, day: next.b };
      return { box: 'wait', text: next.b === today || w !== '계약' ? '오늘 ' + w : w, on: next.b === today || w !== '계약', day: next.b };
    }
    return { box: 'done', text: '끝남', on: false };
  }
  // 그날 접수하는 구분(특별공급·1순위 해당지역 …)
  function on(c, day) { return c.rows.filter(function (r) { return r.rc && r.b <= day && day <= r.e; }).map(function (r) { return r.name; }); }

  var cards = [].map.call(document.querySelectorAll('.sch'), function (e) {
    var a = function (k) { return e.getAttribute('data-' + k); };
    var c = { el: e, cat: a('cat'), close: e.hasAttribute('data-close'), region: a('region'), kind: a('kind'), start: a('start'), rend: a('rend'), win: a('win').split(' ').filter(Boolean), end: a('end'), name: e.querySelector('h4').textContent,
      meta: e.querySelector('.sch-meta').textContent, url: e.querySelector('.sch-foot a[target="_blank"]').href,
      rows: [].map.call(e.querySelectorAll('.sch-dates li'), function (r) { return { el: r, name: r.firstChild.textContent, b: r.getAttribute('data-b'), e: r.getAttribute('data-e'), rc: r.hasAttribute('data-r') }; }) };
    c.st = status(c);
    var b = e.querySelector('.sch-state');
    b.textContent = c.st.text; b.hidden = false; b.classList.toggle('on', c.st.on);
    c.rows.forEach(function (r) { r.el.classList.toggle('past', r.e < today); r.el.classList.toggle('now', r.b <= today && today <= r.e); });
    if (S.calAdd) S.calAdd.card(c);   // 「캘린더에 넣기」(js/cal-add.js). 빌드에서 끄면 그 파일이 실리지 않는다
    return c;
  });
  var dayTitle = {};   // 빌드가 적은 날짜 제목(「2026년 12월 22일 (화)」)을 그대로 쓴다
  [].forEach.call(document.querySelectorAll('.sch-group'), function (g) { dayTitle[g.getAttribute('data-g')] = g.querySelector('h3').textContent; });
  function values(id) { return [].map.call($(id).options, function (o) { return o.value; }).filter(Boolean); }
  var sidoAll = values('f-sido'), kindAll = values('f-kind'), regionOrder = MAIN.concat(sidoAll);
  var tabs = [].slice.call($('f-cat').children);
  function tabOf(cat) { return tabs.filter(function (b) { return b.getAttribute('data-v') === cat; })[0]; }
  // 고른 종류에 있는 것만 고르기 칸에 남긴다
  function refill(id, all, has) {
    var s = $(id); while (s.options.length > 1) s.remove(1);
    all.filter(has).forEach(function (v) { s.appendChild(el('option', '', v)).value = v; });
    s.value = ''; return s.options.length - 1;
  }
  function pickCat(cat) {
    var b = tabOf(cat); if (!b || cat === state.cat) return;
    state.cat = cat; state.kind = ''; state.sido = ''; state.what = 'r'; state.all = state.allWait = false; state.day = ''; state.ym = firstYm;
    tabs.forEach(function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
    var mine = cards.filter(function (c) { return c.cat === cat; });
    refill('f-sido', sidoAll, function (v) { return mine.some(function (c) { return c.region === v; }); });
    $('kind-field').hidden = refill('f-kind', kindAll, function (v) { return mine.some(function (c) { return c.kind === v; }); }) < 2;
    $('what-field').hidden = !mine.some(function (c) { return c.win.length; });
    $('f-what').value = 'r'; $('f-what').options[0].textContent = (DAY_WORD[cat] || DAY_BASE)[0];
    lastYm = mine.reduce(function (m, c) { var x = (c.win[c.win.length - 1] || c.rend).slice(0, 7); return x > m ? x : m; }, firstYm);
    $('cal-key').hidden = cat !== 'apt';
    if ($('lh-link')) $('lh-link').hidden = cat !== 'rent';
    if ($('sale-link')) $('sale-link').hidden = cat !== 'remn';
    $('cal-hint').textContent = b.getAttribute('data-hint');
    $('open-h').textContent = cat === 'land' ? '마감 전 공고' : '접수 중 · 접수 예정';
    $('sch-stale').hidden = S.daysBetween(S.parseDate(b.getAttribute('data-at')), now) <= STALE_DAYS;
  }

  // ---------------- 달력 ----------------
  // 이번 달부터 공고가 있는 마지막 달까지. 지난달은 계약이 끝난 공고가 빠져 있어 보이지 않는다
  var firstYm = today.slice(0, 7), lastYm = firstYm;

  function eventsOf(day, list) {
    if (state.what === 'w') return list.filter(function (c) { return c.win.indexOf(day) >= 0; }).map(function (c) { return { c: c, names: ['당첨자 발표'] }; });
    return list.map(function (c) { return { c: c, names: on(c, day) }; }).filter(function (x) { return x.names.length; });
  }
  function drawCal(list) {
    var y = +state.ym.slice(0, 4), m = +state.ym.slice(5), first = new Date(y, m - 1, 1), n = new Date(y, m, 0).getDate();
    $('cal-title').textContent = y + '년 ' + m + '월 '; $('cal-title').appendChild(el('span', '', tabOf(state.cat).getAttribute('data-t')));
    $('cal-prev').disabled = state.ym <= firstYm; $('cal-next').disabled = state.ym >= lastYm;
    var ev = {}, d, day;
    for (d = 1; d <= n; d++) { day = state.ym + '-' + ('0' + d).slice(-2); ev[day] = eventsOf(day, list); }
    // 고른 날이 이 달이 아니면 오늘, 오늘 일정이 없으면 그다음 일정이 있는 날을 연다
    if (state.day.slice(0, 7) !== state.ym) {
      state.day = ''; var from = state.ym === firstYm ? today : state.ym + '-01';
      for (day in ev) if (!state.day && day >= from && ev[day].length) state.day = day;
    }
    var body = $('cal-body'), tr = el('tr'), i; body.textContent = '';
    for (i = 0; i < first.getDay(); i++) tr.appendChild(el('td'));
    for (d = 1; d <= n; d++) {
      if (tr.children.length === 7) { body.appendChild(tr); tr = el('tr'); }
      day = state.ym + '-' + ('0' + d).slice(-2);
      tr.appendChild(cell(day, d, ev[day]));
    }
    while (tr.children.length < 7) tr.appendChild(el('td'));
    body.appendChild(tr);
    drawDay(ev[state.day] || []);
  }
  function cell(day, d, evs) {
    var td = el('td', day === today ? 'today' : ''), box = el(evs.length ? 'button' : 'div', 'cal-d' + (day < today ? ' past' : ''));
    box.appendChild(el('span', 'num', String(d)));
    if (evs.length) {
      box.type = 'button'; box.setAttribute('data-day', day); box.setAttribute('aria-pressed', day === state.day ? 'true' : 'false');
      box.setAttribute('aria-label', md(day) + ' ' + evs.length + '곳');
      // 넓은 화면은 단지 이름, 폰은 칸이 좁아 지역과 곳 수
      var names = el('span', 'cal-names');
      evs.slice(0, CELL_MAX).forEach(function (x) { names.appendChild(el('span', state.what === 'w' ? 's-et' : stage(x.names[0]), x.c.region + ' ' + (x.c.name.replace(/^(\s*[\[(<][^\])>]*[\])>])+\s*/, '') || x.c.name))); });   // 앞의 「[정정공고]」는 좁은 칸에서 이름을 가려 뺀다
      if (evs.length > CELL_MAX) names.appendChild(el('span', 'more', '+' + (evs.length - CELL_MAX) + '곳'));
      box.appendChild(names);
      var cnt = {}, rs = [], regs = el('span', 'cal-regions');
      evs.forEach(function (x) { if (!cnt[x.c.region]) { cnt[x.c.region] = 0; rs.push(x.c.region); } cnt[x.c.region]++; });
      rs.sort(function (a, b) { return cnt[b] - cnt[a] || regionOrder.indexOf(a) - regionOrder.indexOf(b); });
      rs.slice(0, CELL_MAX).forEach(function (r) { regs.appendChild(el('span', r.indexOf('·') > 0 ? 'two' : '', r.replace('·', '·\u200b') + ' ' + cnt[r])); });   // 「광주·전남」은 폰 칸보다 길어 가운뎃점 뒤에서 줄을 바꾼다
      if (rs.length > CELL_MAX) regs.appendChild(el('span', 'more', '+' + rs.slice(CELL_MAX).reduce(function (s, r) { return s + cnt[r]; }, 0)));
      box.appendChild(regs);
    }
    td.appendChild(box);
    return td;
  }
  function drawDay(evs) {
    var box = $('cal-day'); box.textContent = '';
    if (!state.day) { box.appendChild(el('p', 'sch-none', '이 달에는 고른 조건에 맞는 일정이 없습니다.')); return; }
    var h = el('h3', '', md(state.day) + (state.what === 'w' ? ' 당첨자 발표' : (DAY_WORD[state.cat] || DAY_BASE)[1])); h.appendChild(el('span', 'sch-n', evs.length + '곳')); box.appendChild(h);
    var ul = el('ul');
    evs.forEach(function (x) {
      var li = el('li'), a = el('a', '', x.c.name), tags = el('span', 'cal-tags');
      x.names.forEach(function (n) { tags.appendChild(el('span', state.what === 'w' ? 's-et' : stage(n), n)); });
      a.href = x.c.url; a.target = '_blank'; a.rel = 'noopener';
      li.appendChild(tags); li.appendChild(a); li.appendChild(el('span', 'm', [x.c.region, x.c.kind, x.c.meta].filter(Boolean).join(' · ')));
      if (S.calAdd) S.calAdd.day(li, tags, x.c, state.day, state.what);
      ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  // ---------------- 목록 ----------------
  function groupOpen(list) {
    if (state.view === 'region') return regionOrder.map(function (r) { return { title: r, items: list.filter(function (c) { return c.region === r; }) }; });
    var days = {}, order = [], ongoing = [];
    list.forEach(function (c) { if (c.start < today) ongoing.push(c); else { if (!days[c.start]) { days[c.start] = []; order.push(c.start); } days[c.start].push(c); } });
    return [{ title: '먼저 시작해 접수 중', items: ongoing }].concat(order.map(function (d) {
      var n = until(d); return { title: dayTitle[d], rel: n === 0 ? '오늘' : n === 1 ? '내일' : n + '일 뒤', items: days[d] };
    }));
  }
  function fill(id, groups) {
    var box = $(id); box.textContent = '';
    groups.forEach(function (g) {
      if (!g.items.length) return;
      var d = el('div', 'sch-group');
      if (g.title) { var h = el('h3', '', g.title); if (g.rel) h.appendChild(el('span', 'sch-rel', g.rel)); h.appendChild(el('span', 'sch-n', g.items.length + '곳')); d.appendChild(h); }
      g.items.forEach(function (c) { c.el.hidden = false; d.appendChild(c.el); });
      box.appendChild(d);
    });
  }

  function paint() {
    var inRegion = function (c) {
      if (state.region !== 'etc') return !state.region || c.region === state.region;
      return MAIN.indexOf(c.region) < 0 && (!state.sido || c.region === state.sido);
    };
    var ok = cards.filter(function (c) { return c.cat === state.cat && inRegion(c) && (!state.kind || c.kind === state.kind); });
    $('sido-field').hidden = state.region !== 'etc' || $('f-sido').options.length < 3;
    var pick = function (b) { return ok.filter(function (c) { return c.st.box === b; }); };
    var open = pick('open'), wait = pick('wait').sort(function (a, b) { return a.st.day < b.st.day ? -1 : a.st.day > b.st.day ? 1 : 0; }), done = pick('done').sort(by('end')).reverse();
    drawCal(ok);
    fill('sch-open', groupOpen(open));
    var rest = 0;   // 단지가 많은 달에는 앞의 LIST_MAX곳만 펼친다. 날짜·지역 묶음은 통째로 비면 제목도 숨긴다
    [].forEach.call($('sch-open').querySelectorAll('.sch'), function (e, i) { e.hidden = !state.all && i >= LIST_MAX; if (e.hidden) rest++; });
    [].forEach.call($('sch-open').children, function (g) { g.hidden = !g.querySelector('.sch:not([hidden])'); });
    $('open-all').hidden = !rest; $('open-all').textContent = '나머지 ' + rest + '곳 더 보기';
    fill('sch-wait', [{ items: wait }]); fill('sch-done', [{ items: done }]);
    // LH 임대는 발표까지 서너 달이 걸려 수십 곳이 쌓인다. 가까운 일정부터 앞의 LIST_MAX곳만
    var waitRest = state.allWait ? 0 : Math.max(0, wait.length - LIST_MAX);
    wait.forEach(function (c, i) { c.el.hidden = !state.allWait && i >= LIST_MAX; });
    $('wait-all').hidden = !waitRest; $('wait-all').textContent = '나머지 ' + waitRest + '곳 더 보기';
    $('n-open').textContent = open.length + '곳'; $('n-wait').textContent = wait.length + '곳'; $('n-done').textContent = done.length + '곳';
    $('none-open').hidden = open.length > 0;
    $('sec-wait').hidden = !wait.length; $('sec-done').hidden = !done.length;
    if (S.calAdd) S.calAdd.settle();
  }

  [['f-sido', 'sido'], ['f-kind', 'kind'], ['f-what', 'what']].forEach(function (x) {
    $(x[0]).addEventListener('change', function () { state[x[1]] = this.value; state.day = ''; paint(); });
  });
  function press(box, b) { [].forEach.call(box.children, function (o) { o.classList.toggle('active', o === b); o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); }); }
  [['f-region', 'region'], ['f-view', 'view']].forEach(function (x) {
    $(x[0]).addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      state[x[1]] = b.getAttribute('data-v'); if (x[1] === 'region') state.day = '';
      press(this, b);
      paint();
    });
  });
  $('f-cat').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) { pickCat(b.getAttribute('data-v')); paint(); } });
  $('open-all').addEventListener('click', function () { state.all = true; paint(); });
  $('wait-all').addEventListener('click', function () { state.allWait = true; paint(); });
  $('cal-prev').addEventListener('click', function () { state.ym = shift(state.ym, -1); paint(); });
  $('cal-next').addEventListener('click', function () { state.ym = shift(state.ym, 1); paint(); });
  $('cal-body').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    state.day = b.getAttribute('data-day'); paint();
    var again = $('cal-body').querySelector('[data-day="' + state.day + '"]'); if (again) again.focus({ preventScroll: true });   // 다시 그린 칸으로 초점을 돌려준다
  });
  // 홈 「다가오는 분양·청약 일정」에서 넘어온 종류와 날짜(#land/2026-12-22). 종류만 적어도(#land) 그 탭을 연다
  function fromHash() {
    var p = location.hash.slice(1).split('/'), h = p[p.length - 1];
    if (tabOf(p[0])) pickCat(p[0]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(h) && h.slice(0, 7) >= firstYm && h.slice(0, 7) <= lastYm) { state.day = h; state.ym = h.slice(0, 7); }
  }
  // 공고 하나를 가리키는 주소(#apt/n-2026000608). 네이버·카카오톡 앱에서 크롬이나 사파리로 옮겨 올 때 쓴다.
  // 표시는 js/common.js가 통계보다 먼저 떼어 Site.note에 두고 주소에는 탭만 남긴다. 없는 공고면 그 탭만 연다
  function fromNote() {
    var n = S.note; S.note = null;
    var c = n && cards.filter(function (x) { return x.cat === n.tab && x.el.getAttribute('data-n') === n.id; })[0];
    if (!c) return;
    state.region = state.sido = state.kind = ''; $('f-sido').value = $('f-kind').value = ''; press($('f-region'), $('f-region').children[0]);
    paint();
    if (c.el.hidden) { state.all = state.allWait = true; paint(); }   // 「더 보기」로 접힌 단지
    if (c.st.box === 'done') c.el.closest('details').open = true;
    if (S.calAdd) S.calAdd.open(c);
    c.el.scrollIntoView({ block: 'start', behavior: 'instant' });
  }
  window.addEventListener('hashchange', function () { fromHash(); paint(); fromNote(); });

  tabs.forEach(function (b) { b.lastChild.textContent = cards.filter(function (c) { return c.cat === b.getAttribute('data-v') && c.st.box === 'open'; }).length; });
  pickCat(tabs[0].getAttribute('data-v'));
  fromHash();
  paint();
  fromNote();
})();
