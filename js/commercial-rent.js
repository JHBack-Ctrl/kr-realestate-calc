/* 상가 임대료 계산기 — 환산보증금, 5% 증액 상한, 보증금→월세 전환 상한, 갱신요구·권리금 보호 기간 (상가건물 임대차보호법) */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;

  // ---- 상수 (상가건물 임대차보호법·시행령. 개정 시 이 블록만 수정) ----
  var RULES_DATE = '2026년 상가건물 임대차보호법 기준 (환산보증금은 2019년 4월 2일 개정 금액, 2026-12 확인)';
  var LIMIT = { seoul: 900000000, over: 690000000, metro: 540000000, etc: 370000000 };   // 환산보증금 기준: 서울, 과밀억제권역·부산, 광역시 등, 그 밖
  var RENT_MULT = 100;           // 환산보증금 = 보증금 + 월세 × 100
  var RAISE_CAP = 5;             // 증액 청구 상한 %
  var CONV_FIXED = 12, CONV_MULT = 4.5;   // 보증금을 월세로 돌릴 때 상한: 연 12%와 기준금리 × 4.5 중 낮은 쪽
  var BASE_RATE_DEFAULT = 3.25;  // 한국은행 기준금리 (%). 빌드가 넣는다
  var BASE_RATE_DATE = '2026년 11월 26일 결정';
  var RENEW_YEARS = 10, WIN_START = 6, WIN_END = 1;   // 갱신요구권 전체 10년, 만기 6개월 전부터 1개월 전까지
  var LAW_2018 = new Date(2018, 9, 16);   // 10년으로 늘어난 개정법 시행일. 그 뒤 체결·갱신된 임대차부터

  var months = S.shiftMonths;
  function floor(n) { return Math.floor(n + 1e-6); }
  function day(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function calc(i) {
    var limit = LIMIT[i.region], conv = i.deposit + i.rent * RENT_MULT, within = conv <= limit;
    var depCap = floor(i.deposit * (100 + RAISE_CAP) / 100), rentCap = floor(i.rent * (100 + RAISE_CAP) / 100);
    var rate = Math.min(CONV_FIXED, BASE_RATE_DEFAULT * CONV_MULT);
    // 보증금을 줄이고 월세를 늘리는 제안은, 줄인 보증금을 월세로 돌린 만큼(상한 비율)을 빼고 5%와 견준다
    var moved = i.newDeposit !== null && i.newRent !== null && i.newDeposit < i.deposit && i.newRent > i.rent ? floor((i.deposit - i.newDeposit) * rate / 100 / 12) : 0;
    var r = { moved: moved, traded: i.newDeposit !== null && i.newRent !== null && i.newDeposit > i.deposit && i.newRent < i.rent, limit: limit, conv: conv, within: within, depCap: depCap, rentCap: rentCap, after: depCap + rentCap * RENT_MULT, rate: rate, turn: floor(i.turn * rate / 100 / 12),
      depUp: i.newDeposit === null || !i.deposit ? null : (i.newDeposit / i.deposit - 1) * 100, rentUp: i.newRent === null || !i.rent ? null : (i.newRent / i.rent - 1) * 100 };
    if (i.end) { r.from = months(i.end, -WIN_START); r.to = day(months(i.end, -WIN_END), -1); }
    r.swapped = !!(i.first && i.end && i.first >= i.end);   // 처음 시작한 날이 만기와 같거나 늦으면 10년을 세지 않는다
    if (i.first && !r.swapped) { r.ten = S.termEnd(i.first, RENEW_YEARS * 12); if (i.end) { r.over = i.end >= r.ten; r.left = r.over ? 0 : S.monthsBetween(day(i.end, 1), day(r.ten, 1)); } }
    return r;
  }
  if (S.asLib('commercial-rent', { calc: calc })) return;

  function readInput() {
    var m = function (id) { return S.parseMoney($(id).value); }, opt = function (id) { return $(id).value.trim() === '' ? null : m(id); };
    return { region: $('region').value, deposit: m('deposit'), rent: m('rent'), first: S.parseDate($('first').value), end: S.parseDate($('end').value), newDeposit: opt('newDeposit'), newRent: opt('newRent'), turn: m('turn') };
  }
  function w(n) { return S.fmtWon(n) + '원'; }
  function span(m) { return (m >= 12 ? Math.floor(m / 12) + '년' : '') + (m % 12 ? (m >= 12 ? ' ' : '') + m % 12 + '개월' : '') || '1개월 미만'; }
  // 제시받은 금액 한 줄. moved: 보증금을 월세로 돌린 몫(월세 줄에만)
  function up(cap, now, next, pct, moved) {
    if (next === null) return '';
    if (pct === null) return '지금 0원이라 인상률을 낼 수 없음' + (moved && cap !== null ? '. 보증금을 월세로 돌리는 상한 ' + w(moved) + (next > moved ? '보다 ' + w(next - moved) + ' 많음' : ' 안') : '');
    if (moved && cap !== null) {
      var rest = next - moved, head = S.fmtRate(pct) + '% 인상. 보증금을 월세로 돌린 몫 ' + w(moved) + '을 빼면 ';
      return head + (rest <= now ? '오르지 않음' : S.fmtRate((rest / now - 1) * 100) + '% 인상' + (rest > cap ? ', 상한보다 ' + w(rest - cap) + ' 많음' : ', 5% 안'));
    }
    if (next <= now) return next < now ? S.fmtRate(-pct) + '% 인하' : '그대로';
    return S.fmtRate(pct) + '% 인상' + (cap === null ? '' : next > cap ? ', 상한보다 ' + w(next - cap) + ' 많음' : ', 5% 안');
  }
  var last = null;
  function render(i) {
    var r = calc(i), has = i.deposit > 0 || i.rent > 0, cap = r.within, now = S.today();
    S.setText('out-total', S.fmtWon(r.conv)); S.setText('sticky-monthly', has ? w(r.conv) : '—');
    S.setText('out-rent-cap', cap ? S.fmtWon(r.rentCap) : '상한 없음'); S.setText('out-dep-cap', cap ? S.fmtWon(r.depCap) : '상한 없음'); S.setText('out-limit', S.fmtKorean(r.limit).replace(/원$/, ''));
    $('out-rent-cap').nextElementSibling.hidden = $('out-dep-cap').nextElementSibling.hidden = !cap;
    S.setText('out-apply', !has ? '—' : cap ? '전부 적용' : '일부만 적용'); S.setText('out-rent2', cap ? w(r.rentCap - i.rent) : '법정 상한 없음'); S.setText('out-dep2', cap ? w(r.depCap - i.deposit) : '법정 상한 없음');
    S.setText('out-after', cap ? w(r.after) : '—');
    $('row-new-rent').hidden = !has || i.newRent === null || !(i.rent || i.newRent); S.setText('out-new-rent', up(cap ? r.rentCap : null, i.rent, i.newRent, r.rentUp, r.moved));
    $('row-new-dep').hidden = !has || i.newDeposit === null || !(i.deposit || i.newDeposit); S.setText('out-new-dep', up(cap ? r.depCap : null, i.deposit, i.newDeposit, r.depUp));
    // 월세를 내리고 보증금을 올리는 제안은 보증금만 떼어 5%와 견주면 뜻이 달라진다. 숫자만 나란히 둔다
    if (cap && r.traded && i.deposit) S.setText('out-new-dep', S.fmtRate(r.depUp) + '% 인상. 월세를 내리는 조건이 함께 있어 5%와 바로 비교하기 어려움 (환산보증금 ' + S.fmtKorean(r.conv) + ' → ' + S.fmtKorean(i.newDeposit + i.newRent * RENT_MULT) + ')');
    $('row-turn').hidden = !(i.turn > 0); S.setText('out-turn', cap ? w(r.turn) + ' (연 ' + S.fmtRate(r.rate) + '%)' : '법정 상한 없음'); S.setText('turn-label', '보증금 ' + S.fmtKorean(i.turn) + '을 월세로 돌릴 때');
    S.setText('out-window', r.from && !r.over ? S.fmtDate(r.from) + ' ~ ' + S.fmtDate(r.to) : '—');
    S.setText('out-window-now', !r.from ? '' : r.over ? '이번 만기에 10년을 채워 요구할 권리가 없습니다. 합의하면 계속할 수 있습니다' : now < r.from ? '시작까지 ' + S.daysBetween(now, r.from) + '일' : now <= r.to ? '지금 요구할 수 있는 기간' : '지남');
    S.setText('out-ten', r.ten ? S.fmtDate(r.ten) + '까지' : '—');
    S.setText('out-left', r.left === undefined ? '—' : r.over ? '남은 기간 없음' : span(r.left));
    S.setText('out-premium', i.end ? S.fmtDate(r.from) + ' ~ ' + S.fmtDate(i.end) : '—');
    S.setText('rules-date', RULES_DATE);
    S.setText('out-note', (!has ? '보증금과 월세를 넣으면 환산보증금과 5% 상한이 바로 계산됩니다. ' :
      '보증금 + 월세 × ' + RENT_MULT + ' = 환산보증금 ' + S.fmtKorean(r.conv) + '. ' + (cap
        ? '이 지역 기준 ' + S.fmtKorean(r.limit) + ' 이하라 임대인이 올려 달라고 할 수 있는 금액은 보증금과 월세 각각 5%까지입니다. ' + (r.after > r.limit ? '5%를 올리면 환산보증금이 ' + S.fmtKorean(r.after) + '이 되어 기준을 넘습니다. 그 뒤로는 5% 상한이 적용되지 않을 수 있습니다. ' : '')
        : '이 지역 기준 ' + S.fmtKorean(r.limit) + '을 넘어 5% 상한이 적용되지 않습니다. 임대인은 주변 상가 임대료와 경제 사정 등을 근거로 증액을 청구할 수 있고, 갱신요구권 10년과 권리금 보호는 그대로 적용됩니다. ') +
      (i.turn > i.deposit ? '월세로 돌릴 보증금이 지금 보증금보다 많습니다. 넣은 값을 확인하세요. ' : '')) + (r.swapped ? '처음 임대차를 시작한 날이 만기와 같거나 늦습니다. 날짜를 확인하세요. ' : '') +
      (i.first && i.first < LAW_2018 ? '2018년 10월 16일 전에 시작한 임대차는 그 뒤 갱신된 적이 있어야 10년이 적용됩니다. ' : '') + '참고용 계산이며 법률 자문이 아닙니다.');
    last = { i: i, r: r };
  }
  S.ready(function () {
    S.wireCalc({
      key: 'commercial-rent',
      recalc: function () { render(readInput()); },
      preset: function (name) {
        var p = { a: ['seoul', 50000000, 3000000], b: ['over', 100000000, 5000000], c: ['seoul', 200000000, 8000000] }[name];
        ['newDeposit', 'newRent', 'turn', 'first', 'end'].forEach(function (id) { $(id).value = ''; });
        if (!p) { $('deposit').value = ''; $('rent').value = ''; return; }
        $('region').value = p[0]; S.setMoney('deposit', p[1]); S.setMoney('rent', p[2]);
        var t = S.today(); $('first').value = S.fmtDate(months(t, -44)); $('end').value = S.fmtDate(day(months(t, 4), -1));
      },
      share: function () { return { title: '상가 임대료 계산 결과', text: '[상가 임대료] 보증금 ' + S.fmtKorean(last.i.deposit) + ' · 월세 ' + S.fmtKorean(last.i.rent) + '\n환산보증금 ' + w(last.r.conv) + (last.r.within ? ' · 5% 상한 월세 ' + w(last.r.rentCap) : ' · 5% 상한 적용 안 됨') }; },
      card: function () {
        var r = last.r, c = r.within;
        return { file: 'commercial-rent-result', title: '상가 임대료 계산기', kicker: '보증금 ' + S.fmtKorean(last.i.deposit) + ' · 월세 ' + S.fmtKorean(last.i.rent) + ' · 환산보증금', big: S.fmtWon(r.conv), unit: '원',
          rows: [['이 지역 기준', S.fmtKorean(r.limit)], ['월세 5% 상한', c ? w(r.rentCap) : '적용 안 됨'], ['보증금 5% 상한', c ? w(r.depCap) : '적용 안 됨'], ['갱신 요구 기간', !r.from ? '—' : r.over ? '10년을 채워 없음' : S.fmtDate(r.from) + ' ~ ' + S.fmtDate(r.to)]],
          note: RULES_DATE + '. 참고용 계산이며 법률 자문이 아닙니다.' };
      }
    });
  });
})();
