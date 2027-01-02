/* 청약 달력의 「캘린더에 넣기」 (2027-01-02). js/subscription-schedule.js가 카드와 날짜별 목록을 그릴 때 여기 있는 것을 부른다.
   앞으로 남은 접수일과 당첨자 발표일 가운데 하나를 골라 구글 캘린더를 열거나, 빌드가 만들어 둔 일정 파일 cal/<공고 번호>-<줄의 표>.ics를 연다.
   무엇을 넣었는지는 저장하지도 보내지도 않는다. 통계에는 구글인지 파일인지와 탭 이름만 센다(쪽 주소도 # 뒤를 빼고 보낸다).
   제목과 설명은 일정 파일(tools/build/pages_schedule.py cal_event)과 같아야 한다. 한쪽을 고치면 다른 쪽도 고칠 것(verify가 견준다).
   끄는 법: pages_schedule.py의 CAL_ADD를 False로 바꾸고 빌드하면 이 파일이 실리지 않는다. */
(function () {
  'use strict';
  var S = window.Site, WEEK = '일월화수목금토';
  var VARY = '단지나 대상마다 날짜가 다릅니다. 내 날짜는 공고에서 확인하세요.';   // 신청 기간이 여러 단지의 날을 합친 처음과 끝인 LH 임대(data-vary)
  var HINT = '알림 시간은 쓰는 캘린더 설정을 따릅니다. 공고가 정정돼도 캘린더는 저절로 바뀌지 않으니 접수 전날 공고를 다시 확인하세요.';
  var PAGE = document.querySelector('link[rel="canonical"]').href;
  var panel = null, cur = null;   // 펼친 칸은 쪽에 하나뿐이다. cur: 지금 펼친 것 {c: 공고, btn: 단추, day: 목록에서 연 날짜(카드에서는 빈 글자), what: 목록이 접수일인지 발표일인지}

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function button(cls, text, on) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', on); return b; }
  function attr(c, k) { return c.el.getAttribute('data-' + k) || ''; }
  function clean(s) { return s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/[\s\ufeff]+/g, ' ').trim(); }
  function stamp(day, t) { return Date.parse(day + 'T' + t + ':00+09:00'); }   // 접수 시각은 한국 시각이다
  function short(day) {   // 며칠 받는 줄의 시작하는 날과 마감하는 날 「1/5(화)」. 반년 넘게 남았으면 연도도 적는다
    var p = day.split('-'), far = stamp(day, '00:00') - Date.now() > 180 * 864e5;
    return (far ? +p[0] + '.' + +p[1] + '.' : +p[1] + '/') + +p[2] + '(' + WEEK[new Date(+p[0], p[1] - 1, +p[2]).getDay()] + ')';
  }
  function hm(t) { var h = +t.slice(0, 2), m = +t.slice(3); return (h < 12 ? '오전 ' : '오후 ') + (h < 13 ? h : h - 12) + '시' + (m ? ' ' + m + '분' : ''); }
  // 그 탭의 자료를 받은 날. 이보다 앞선 날은 일정 파일이 없다
  function gotDay(c) { return document.querySelector('#f-cat [data-v="' + c.cat + '"]').getAttribute('data-at'); }

  // 지금 넣을 수 있는 날. 며칠 받는 줄은 시작하는 날과 마감하는 날로 나누고, 이미 시작했으면 마감하는 날만 남긴다
  function options(c) {
    if (!attr(c, 'n')) return [];
    var now = Date.now(), from = gotDay(c), time = attr(c, 't').split('-'), out = [], had = {};
    c.rows.forEach(function (r) {
      var key = r.el.getAttribute('data-k'); if (!key || had[key]) return;
      had[key] = 1;
      var known = r.rc && time.length === 2, a = known ? time[0] : '09:00', b = known ? time[1] : '09:30';
      function put(k, day, end, part, last) { if (day >= from && now < last) out.push({ row: r, key: k, day: day, end: end, part: part, known: known, a: a, b: b, text: part ? short(day) : r.el.querySelector('b').textContent }); }   // 하루짜리 줄의 날짜는 카드의 글자 그대로
      function over(day) { return stamp(day, known ? b : '23:59'); }   // 시각을 모르면 그날이 다 갈 때까지 둔다
      if (r.b === r.e) { put(key, r.b, false, '', over(r.b)); return; }
      put(key, r.b, false, '시작하는 날', stamp(r.b, a));
      put(key + '-end', r.e, true, '마감하는 날', over(r.e));
    });
    return out;
  }

  // ---------------- 일정에 넣을 글자 ----------------
  function vary(c) { return c.el.hasAttribute('data-vary'); }
  function ask(c, o) { return o.known && !vary(c) ? '' : ' (' + (!vary(c) ? '시각은' : o.known ? '날짜는' : '날짜와 시각은') + ' 공고 확인)'; }
  function title(c, o) { return '[청약] ' + clean(c.name) + ' · ' + clean(o.row.name) + (o.end ? ' 마감' : '') + ask(c, o); }
  function details(c, o) {
    var d = gotDay(c).split('-');
    return (vary(c) ? [VARY] : []).concat([(o.row.rc ? '접수' : '발표') + ' 시각: ' + (o.known ? hm(o.a) + '~' + hm(o.b) : '공고에서 확인하세요'),
      '공고: ' + clean(c.link), '청약 달력: ' + PAGE,
      +d[0] + '년 ' + +d[1] + '월 ' + +d[2] + '일에 받은 자료입니다. 정정될 수 있으니 공고를 다시 확인하세요.']).join('\n');
  }
  // 이 주소로는 알림 시간을 정할 수 없다. 날짜는 한국 시각 그대로 적고 시간대(ctz)를 붙인다
  function googleUrl(c, o) {
    var at = function (t) { return o.day.replace(/-/g, '') + 'T' + t.replace(':', '') + '00'; };
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title(c, o)) + '&dates=' + at(o.a) + '/' + at(o.b) + '&ctz=Asia/Seoul&details=' + encodeURIComponent(details(c, o));
  }
  // 링크가 아니라 단추로 연다. 통계가 누른 링크의 주소를 저절로 모으면 단지 이름이 딸려 가기 때문
  function send(kind, c, o) {
    // 구글 통계는 그때의 주소를 저절로 붙인다. 홈의 일정 줄에서 들어왔으면 주소 끝에 날짜(#apt/2027-01-05)가 있어 # 뒤를 뺀 주소로 정해 준다
    if (typeof window.gtag === 'function') window.gtag('event', 'calendar_add', { method: kind, tab: c.cat, page_location: location.origin + location.pathname });
    if (kind === 'file') { location.href = 'cal/' + attr(c, 'n') + '-' + o.key + '.ics'; return; }
    var url = googleUrl(c, o), w = null;
    try { w = window.open(url, '_blank'); } catch (e) { /* 막혔으면 아래에서 같은 창으로 연다 */ }
    if (!w) { location.href = url; return; }
    try { w.opener = null; } catch (e) { /* 무시 */ }   // 열린 쪽이 이 쪽을 건드리지 못하게
  }

  // ---------------- 펼치는 칸 ----------------
  function build(c, day, what) {
    var opts = options(c), p = el('div', 'cal-add'), radios = [], msg = el('p', 'cal-msg');
    p.id = 'cal-add'; p.tabIndex = -1; p.setAttribute('role', 'group'); p.setAttribute('aria-label', '캘린더에 넣기: ' + c.name);
    p.setAttribute('aria-live', 'off');   // 날짜별 목록은 바뀐 내용을 읽어 주는 자리라, 펼친 칸까지 통째로 읽지 않게
    var mark = '#' + c.cat + '/n-' + attr(c, 'n'), chrome = S.chromeUrl(mark), box;
    if (chrome || (S.inApp && S.isIos)) {
      box = el('div', 'cal-out');
      box.appendChild(el('p', '', '지금 보는 앱에서는 캘린더가 열리지 않을 수 있습니다. ' + (chrome ? '크롬으로 열면 이 공고가 바로 나옵니다.' : '주소를 복사해 사파리에 붙여 넣으면 이 공고가 바로 나옵니다.')));
      box.appendChild(button('btn btn-primary btn-sm', chrome ? '크롬으로 열기' : '주소 복사', function () {
        if (chrome) location.href = chrome; else S.copyPageUrl(location.origin + location.pathname + mark);
      }));
      p.appendChild(box);
    }
    var fs = el('fieldset'); fs.appendChild(el('legend', '', '넣을 날 하나를 고르세요'));
    if (vary(c)) { var v = el('p', 'cal-vary', VARY); v.id = 'cal-vary'; fs.setAttribute('aria-describedby', v.id); fs.appendChild(v); }
    // 날짜별 목록에서 열었으면 그날 걸린 줄이 하나이고 그날이 시작일이나 마감일일 때만 골라 둔다
    var here = c.rows.filter(function (r) { return day && r.el.getAttribute('data-k') && r.rc === (what !== 'w') && r.b <= day && day <= r.e; });
    opts.forEach(function (o, i) {
      var l = el('label', 'cal-opt'), r = el('input'); r.type = 'radio'; r.name = 'cal-add-day'; r.value = o.key;
      r.checked = opts.length === 1 || (here.length === 1 && here[0] === o.row && o.day === day);
      r.addEventListener('change', function () { msg.textContent = ''; });
      radios.push(r); l.appendChild(r);
      var n = el('span', 'n', o.row.name); if (o.part) n.appendChild(el('small', '', ' ' + o.part));
      l.appendChild(n); l.appendChild(el('b', '', o.text));
      fs.appendChild(l);
    });
    p.appendChild(fs);
    function act(kind) {
      return function () {
        var i = radios.map(function (r) { return r.checked; }).indexOf(true);
        if (i < 0) { msg.textContent = '넣을 날을 먼저 고르세요.'; radios[0].focus(); return; }
        send(kind, c, opts[i]);
      };
    }
    msg.setAttribute('role', 'alert'); p.appendChild(msg);
    // 쓰는 기기에 맞는 쪽을 앞에. 앱 안에서는 바깥 브라우저로 여는 단추가 먼저라 둘 다 조용하게
    var two = [['구글 캘린더', 'google'], ['아이폰·다른 캘린더', 'file']]; if (S.isIos) two.reverse();
    var row = el('div', 'cal-go');
    two.forEach(function (x, i) { row.appendChild(button('btn btn-sm ' + (i || box ? 'btn-ghost' : 'btn-primary'), x[0], act(x[1]))); });
    p.appendChild(row);
    p.appendChild(el('p', 'hint', HINT));
    p.appendChild(button('cal-x', '닫기', function () { close(true); }));
    return p;
  }
  function expanded(btn, on) { btn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) btn.setAttribute('aria-controls', 'cal-add'); else btn.removeAttribute('aria-controls'); }
  function close(back) {   // back: 초점을 연 단추로 돌려줄지
    if (!cur) return;
    var b = cur.btn; expanded(b, false); panel.remove(); panel = cur = null;
    if (back) { b.focus({ preventScroll: true }); reveal(b, b); }
  }
  // 누른 단추(a)부터 펼친 칸 끝(z)까지 위의 머리와 폰의 아래 메뉴에 가리지 않게 옮긴다. 다 들어가지 않으면 단추를 먼저 보인다
  function reveal(a, z) {
    var nav = document.querySelector('.bottom-nav'), head = document.querySelector('.site-header').getBoundingClientRect().bottom + 8;
    var foot = (nav && nav.getClientRects().length ? nav.getBoundingClientRect().top : window.innerHeight) - 8, up = a.getBoundingClientRect().top - head, down = z.getBoundingClientRect().bottom - foot;
    var by = up < 0 ? up : Math.max(0, Math.min(up, down)); if (by) window.scrollBy(0, by);
  }
  function open(c, btn, host, day, what) {
    close(false);
    if (!options(c).length) { btn.remove(); return; }   // 쪽을 열어 둔 사이에 마지막 접수가 끝났다
    panel = build(c, day, what); cur = { c: c, btn: btn, day: day, what: what };
    host.appendChild(panel); expanded(btn, true);
    panel.focus({ preventScroll: true }); reveal(btn, panel);
  }
  function maker(c, host, day, what) {
    var b = button('cal-btn', '캘린더에 넣기', function () { if (cur && cur.btn === b) close(true); else open(c, b, host, day, what); });
    b.setAttribute('aria-label', '캘린더에 넣기: ' + c.name); expanded(b, false);
    return b;
  }
  document.addEventListener('keydown', function (e) {
    var a = document.activeElement;
    if (e.key === 'Escape' && cur && (a === cur.btn || a === document.body || panel.contains(a))) close(true);
  });

  S.calAdd = {
    // 공고 카드: 맨 아래 줄의 「공고 보기」와 나란히. 남은 날이 없으면 카드는 그대로 둔다
    card: function (c) {
      var a = c.el.querySelector('.sch-foot a[target="_blank"]'); c.link = a.getAttribute('href');
      if (!options(c).length) return;
      var g = el('span', 'sch-act'); c.calBtn = maker(c, c.el, '', '');
      a.parentNode.insertBefore(g, a); g.appendChild(c.calBtn); g.appendChild(a);
    },
    // 달력 아래 날짜별 목록의 한 줄. 목록은 누를 때마다 새로 그려지므로 그 줄에 펼쳐 둔 칸이 있었으면 옮겨 붙인다
    day: function (li, tags, c, day, what) {
      if (!options(c).length) return;
      var top = el('div', 'cal-top'), b = maker(c, li, day, what);
      b.setAttribute('aria-live', 'off');   // 날짜를 누를 때마다 단지 이름을 링크와 단추에서 두 번 읽지 않게
      li.insertBefore(top, tags); top.appendChild(tags); top.appendChild(b);
      if (cur && cur.day === day && cur.c === c && cur.what === what) { cur.btn = b; li.appendChild(panel); expanded(b, true); }
    },
    // 화면을 다시 그린 뒤: 펼쳐 둔 칸이 있던 카드나 줄이 사라졌으면 닫는다
    settle: function () { if (cur && !(document.contains(panel) && panel.getClientRects().length)) close(false); },
    // 주소의 공고 표시(#apt/n-번호)로 들어왔을 때 그 카드에서 바로 펼친다
    open: function (c) { if (c.calBtn) open(c, c.calBtn, c.el, '', ''); }
  };
})();
