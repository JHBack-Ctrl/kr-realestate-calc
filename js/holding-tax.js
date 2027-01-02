/* 보유세 계산기 — 집마다 재산세, 사람마다 종합부동산세를 계산해 더하는 참고용 추정.
   세율과 공제는 js/property-tax.js, js/comprehensive-property-tax.js의 식을 그대로 부른다(두 파일에서만 고치면 된다) */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, PT = S.calcs['property-tax'], CT = S.calcs['comprehensive-property-tax'];

  // ---- 상수 (개정 시 이 블록만 수정. 세율은 위 두 파일) ----
  var RULES_DATE = '2026년분 재산세·종합부동산세 기준 (주택·개인, 2026-12 확인)';
  var MAX_HOUSES = 5;
  var BURDEN_CAP = 150;        // 세부담상한: 재산세 본세 + 종부세가 작년의 150%를 넘으면 넘는 만큼 종부세에서 뺀다
  var INSTALLMENT = 2500000;   // 종부세 본세가 250만원을 넘으면 나눠 낼 수 있다
  var STEPS = [-10, 0, 10, 20];   // 「공시가격이 달라지면」 표 %

  function sum(list, f) { return list.reduce(function (a, x) { return a + f(x); }, 0); }
  function part(h, who) { return h.own === 'both' ? 0.5 : h.own === who ? 1 : 0; }

  // 한 사람의 종부세. list: [{ s: 지분, h: 집, t: 그 집의 재산세 결과 }]
  function person(list, one, age, hold) {
    var price = sum(list, function (x) { return x.h.price * x.s; }), kind = one ? 'one' : list.length >= 3 ? 'three' : 'two';
    // 재산세 공제 = 부과된 재산세 본세 × (종부세 과세표준 × 재산세 비율 × 0.4%) ÷ 합산 과세표준에 표준세율로 계산한 재산세 (종부세법 시행령 4조의3)
    function run(total, rows, room) {
      var o = { price: total, kind: kind, age: age, hold: hold }, base = CT.calc(o).base;
      var paid = sum(rows, function (x) { return x.t.tax * x.s; }), std = PT.standard(sum(rows, function (x) { return x.t.base * x.s; }));
      var ratio = total > 0 ? sum(rows, function (x) { return x.p * x.s * x.t.ratio; }) / total : 0;
      o.propCredit = std > 0 ? paid * (base * ratio / 100 * CT.propTopRate / 100) / std : 0;
      if (room !== undefined) o.room = room;
      var r = CT.calc(o); r.paid = paid; return r;
    }
    var now = list.map(function (x) { return { s: x.s, p: x.h.price, t: x.t }; }), room;
    if (list.length && list.every(function (x) { return !x.h.price || x.h.prev > 0; })) {   // 작년 공시가격을 모두 알 때만 세부담상한을 본다. 작년 세금도 올해 세율로 셈한 근사
      var old = list.map(function (x) { return { s: x.s, p: x.h.prev, t: x.last }; });
      var last = run(sum(old, function (x) { return x.p * x.s; }), old), limit = (last.paid + last.tax) * BURDEN_CAP / 100;
      room = limit - sum(now, function (x) { return x.t.tax * x.s; });
    }
    var r = run(price, now, room); r.price = price; r.count = list.length; r.kind = kind; return r;
  }

  function calc(i) {
    var one = i.houses.length === 1, joint = one && i.houses[0].own === 'both';
    var rows = i.houses.map(function (h) {
      return { h: h, t: PT.calc({ price: h.price, prev: h.prev, oneHome: one, urban: i.urban }), last: PT.calc({ price: h.prev || 0, oneHome: one, urban: i.urban }) };
    });
    function of(who) { return rows.filter(function (x) { return part(x.h, who) > 0; }).map(function (x) { return { s: part(x.h, who), h: x.h, t: x.t, last: x.last }; }); }
    var whole = one ? person([{ s: 1, h: rows[0].h, t: rows[0].t, last: rows[0].last }], true, i.age, i.hold) : null;
    var split = [['나', 'me'], ['배우자', 'sp']].map(function (w) { var r = person(of(w[1]), false, 'a0', 'h0'); r.who = w[0]; return r; }).filter(function (r) { return r.count; });
    var people = one && (!joint || i.special) ? [whole] : split;
    if (people[0] === whole) whole.who = joint ? '정한 한 사람' : '소유자';
    var prop = sum(rows, function (x) { return x.t.total; }), jong = sum(people, function (r) { return r.total; });
    return { rows: rows, people: people, one: one, joint: joint, prop: prop, jong: jong, total: prop + jong,
      july: sum(rows, function (x) { return x.t.july; }), sept: sum(rows, function (x) { return x.t.sept; }),
      price: sum(i.houses, function (h) { return h.price; }), capped: rows.some(function (x) { return x.t.capped; }), over: sum(people, function (r) { return r.over; }),
      each: joint ? sum(split, function (r) { return r.total; }) : 0, asOne: joint ? whole.total : 0, asOneRate: joint ? whole.creditRate : 0 };
  }
  if (S.asLib('holding-tax', { calc: calc })) return;

  function readInput() {
    var n = Math.max(1, Math.min(MAX_HOUSES, parseInt($('count').value, 10) || 1)), hs = [];
    for (var k = 1; k <= n; k++) hs.push({ no: k, price: S.parseMoney($('p' + k).value), prev: S.parseMoney($('y' + k).value), own: $('own' + k).value });
    return { n: n, houses: hs, urban: $('urban').checked, age: $('age').value, hold: $('hold').value, special: $('special').checked };
  }
  function won(n) { return S.fmtWon(n) + '원'; }
  function row(cells, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + cells[0] + '</th>' + cells.slice(1).map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }
  var last = null;
  function render(i) {
    for (var k = 1; k <= MAX_HOUSES; k++) { $('h' + k).hidden = k > i.n; $('yf' + k).hidden = k > i.n; }
    var one = i.n === 1, joint = one && i.houses[0].own === 'both';
    [['p1', '공시가격'], ['own1', '소유자'], ['y1', '작년 공시가격']].forEach(function (x) { document.querySelector('label[for="' + x[0] + '"]').textContent = (one ? '' : '집 1 ') + x[1]; });
    { var g = document.querySelector('#h1 [data-gong]'); if (g) g.setAttribute('data-name', one ? '공시가격' : '집 1 공시가격'); }   // 「공시가격 불러오기」의 안내에 나오는 칸 이름
    $('one-fields').hidden = !one; $('joint-field').hidden = !joint;   // 공동명의는 신청하지 않았어도 두 방식을 견주려면 나이·보유 기간이 필요하다
    document.querySelector('label[for="age"]').textContent = joint ? '신청할 한 사람의 나이 (6월 1일)' : '소유자 나이 (6월 1일)';
    var filled = i.houses.filter(function (h) { return h.price > 0; }), has = filled.length > 0;
    // 아직 값을 넣지 않은 집은 빼고 계산하되, 1세대 1주택인지는 고른 주택 수로 본다
    var r = calc({ houses: one ? i.houses : filled.length > 1 ? filled : filled.concat([{ price: 0, prev: 0, own: 'me' }, { price: 0, prev: 0, own: 'me' }]).slice(0, 2), urban: i.urban, age: i.age, hold: i.hold, special: i.special });
    var people = r.people.filter(function (p) { return p.price > 0; });
    S.setText('out-total', S.fmtWon(r.total)); S.setText('sticky-monthly', has ? won(r.total) : '—');
    S.setText('out-prop', S.fmtWon(r.prop)); S.setText('out-jong', S.fmtWon(r.jong)); S.setText('out-effective', S.fmtPct(r.price > 0 ? r.total / r.price * 100 : 0));
    S.setText('out-july', won(r.july)); S.setText('out-sept', won(r.sept)); S.setText('out-dec', won(r.jong)); S.setText('out-sum', won(r.total));
    var many = people.filter(function (p) { return p.tax > INSTALLMENT; });
    S.setText('when-note', many.length ? '종부세 본세가 250만원을 넘으면 넘는 금액(500만원 초과면 절반까지)을 다음 해 6월 15일까지 나눠 낼 수 있습니다.' : '');
    $('rows-house').innerHTML = r.rows.filter(function (x) { return x.h.price > 0; }).map(function (x) {
      return row([(one ? '' : '집 ' + x.h.no + ' ') + S.fmtKorean(x.h.price), won(x.t.base), won(x.t.total)]);
    }).join('') || row(['—', '0원', '0원']);
    $('card-jong').hidden = !people.length;
    $('head-jong').innerHTML = '<tr><th scope="col">구분</th>' + people.map(function (p) { return '<th scope="col">' + p.who + '</th>'; }).join('') + '</tr>';
    var pick = function (f) { return people.map(f); }, line = function (name, f, cls) { return row([name].concat(pick(f)), cls); };
    $('rows-jong').innerHTML = line(one && !joint ? '공시가격' : '내 몫 공시가격 합계', function (p) { return won(p.price); }) + line('기본공제', function (p) { return '−' + won(p.deduct); }) +
      line('과세표준 (60%)', function (p) { return won(p.base); }) + line('적용 세율', function (p) { return S.fmtRate(p.rate) + '%'; }) + line('산출세액', function (p) { return won(p.computed); }) + line('재산세 공제', function (p) { return '−' + won(p.propCredit); }) +
      (one && (!joint || i.special) ? line('고령자·장기보유 공제', function (p) { return '−' + won(p.credit); }) : '') +
      (r.over > 0 ? line('세부담상한 초과분', function (p) { return '−' + won(p.over); }) : '') +
      line('종부세', function (p) { return won(p.tax); }) + line('농어촌특별세 (20%)', function (p) { return won(p.rural); }) + line('합계', function (p) { return won(p.total); }, 'total');
    $('card-joint').hidden = !joint || !has;
    S.setText('out-each', won(r.each)); S.setText('out-asone', won(r.asOne)); S.setText('out-asone-rate', S.fmtRate(r.asOneRate));
    $('rows-step').innerHTML = STEPS.map(function (s) {
      var x = s ? calc({ houses: r.rows.map(function (y) { return { price: Math.round(y.h.price * (100 + s) / 100), prev: y.h.prev, own: y.h.own, no: y.h.no }; }), urban: i.urban, age: i.age, hold: i.hold, special: i.special }) : r;
      return row([s ? (s > 0 ? '+' : '−') + Math.abs(s) + '%' : '지금', won(x.prop), won(x.jong), won(x.total)], s ? '' : 'total');
    }).join('');
    S.setText('rules-date', RULES_DATE);
    var missing = i.n > 1 && filled.length < i.n, noPrev = filled.some(function (h) { return !h.prev; });
    S.setText('out-note', !has ? '주택 공시가격을 넣으면 재산세와 종합부동산세를 함께 계산합니다.' :
      (missing ? '공시가격을 넣지 않은 집은 빼고 계산했습니다. ' : '') +
      (one ? (joint ? (i.special ? '부부 공동명의 1주택을 한 사람이 가진 것으로 보고 12억원을 공제했습니다. ' : '부부가 지분대로 나눠 각자 9억원을 공제했습니다. ') : '1세대 1주택으로 보고 종부세에서 12억원을 공제했습니다. ')
        : '재산세는 집마다, 종부세는 사람마다 9억원을 빼고 계산했습니다. ') +
      (r.jong > 0 ? '' : people.every(function (p) { return p.base <= 0; }) ? '종부세는 공제 안이라 없습니다. ' : r.over > 0 ? '종부세는 세부담상한 때문에 0원입니다. ' : '종부세는 없습니다. ') +
      (r.capped || r.over > 0 ? '작년보다 공시가격이 많이 올라 ' + [r.capped ? '재산세 과세표준상한' : '', r.over > 0 ? '종부세 세부담상한' : ''].filter(Boolean).join('과 ') + '을 적용했습니다. ' : '') +
      (noPrev ? '작년보다 공시가격이 5% 넘게 올랐다면 작년 공시가격을 넣어 보세요. 실제 세금은 이보다 적을 수 있습니다. ' : '') + '감면과 지역자원시설세는 넣지 않은 참고용 추정입니다.');
    last = { i: i, r: r, n: filled.length };
  }
  S.ready(function () {
    $('urban').checked = true;
    S.wireCalc({
      key: 'holding-tax',
      recalc: function () { render(readInput()); },
      preset: function (name) {
        var p = { one15: ['one', [1500000000]], joint20: ['both', [2000000000]], two: ['me', [1000000000, 500000000]] }[name], k;
        for (k = 1; k <= MAX_HOUSES; k++) { S.setMoney('p' + k, p && p[1][k - 1] || 0); if (!p || !p[1][k - 1]) $('p' + k).value = ''; $('y' + k).value = ''; $('own' + k).value = 'me'; }
        $('age').value = 'a0'; $('hold').value = 'h0'; $('special').checked = false; $('urban').checked = true;
        $('count').value = p ? String(p[1].length) : '1'; if (p && p[0] === 'both') $('own1').value = 'both';
      },
      share: function () { return { title: '보유세 계산 결과', text: '[보유세 추정] 공시가격 ' + S.fmtKorean(last.r.price) + (last.n > 1 ? ' (' + last.n + '채)' : '') + '\n재산세 ' + won(last.r.prop) + ' + 종부세 ' + won(last.r.jong) + ' = ' + won(last.r.total) }; },
      card: function () {
        var r = last.r;
        return { file: 'holding-tax-result', title: '보유세 계산기', kicker: '공시가격 ' + S.fmtKorean(r.price) + (last.n > 1 ? ' (' + last.n + '채)' : '') + ' · 1년 보유세', big: S.fmtWon(r.total), unit: '원',
          rows: [['재산세 (도시지역분·지방교육세 포함)', won(r.prop)], ['종합부동산세 (농특세 포함)', won(r.jong)], ['7월', won(r.july)], ['9월', won(r.sept)], ['12월', won(r.jong)]],
          note: RULES_DATE + '. 참고용 추정이며 실제 고지서와 다를 수 있습니다.' };
      }
    });
  });
})();
