/* 자동차세·연납 계산기 — 비영업용 승용차의 1년 세금, 차 나이 경감, 1·3·6·9월에 미리 낼 때 줄어드는 돈 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;

  // ---- 상수 (지방세법 127조·시행령 125조. 개정 시 이 블록만 수정. 안내 글 guide-car-tax-prepay의 CAR_TAX_* 값과 같아야 하고 verify가 견준다) ----
  var RULES_DATE = '2027년 자동차세, 지방세법·시행령 기준 (2026-12 확인)';
  var YEAR = 2027;                                        // 해마다 1월에 바꿀 것(1월 연납 마감일이 휴일이면 다음 평일. 화면 문구는 pages_tools5.py)
  var CC = [[1000, 80], [1600, 140], [Infinity, 200]];    // 배기량 이하, 1cc당 원. 전체 배기량에 한 단가를 곱한다
  var EV = 100000;                                        // 전기차·수소차 1년 자동차세
  var EDU = 0.3;                                          // 지방교육세
  var AGE_STEP = 0.05, AGE_MAX = 12;                      // 3년째부터 해마다 5%포인트, 12년부터 50%
  var CUT = 0.05, DAYS = { 1: 334, 3: 275 };              // 공제 이자율, 납부기한 다음 날부터 12월 31일까지. 6월은 하반기 세금 전부, 9월은 그 92/184에 곱한다(128조 3항)
  var ONCE_MAX = 100000;                                  // 자동차세(교육세 전)가 이 금액 이하면 6월에 1년치

  function f10(x) { return Math.floor(x / 10 + 1e-7) * 10; }
  function withEdu(m) { return m + f10(m * EDU); }
  function ageCut(age) { return Math.min(Math.max(age - 2, 0), AGE_MAX - 2) * AGE_STEP; }
  function calc(i) {
    var ev = i.fuel === 'ev', unit = ev ? 0 : CC.filter(function (r) { return i.cc <= r[0]; })[0][1];
    var age = YEAR - i.year + 1, c2 = ev ? 0 : ageCut(age), c1 = ev ? 0 : ageCut(i.half === 'h2' ? age - 1 : age);   // 7~12월에 등록한 차는 상반기 세금에서 한 살 적게
    var base = ev ? EV : i.cc * unit, main = f10(base * (1 - (c1 + c2) / 2)), full = withEdu(main);
    var second = f10(base / 2 * (1 - c2)), once = main <= ONCE_MAX;
    var june = withEdu(once ? main - f10(second * CUT) : f10(base / 2 * (1 - c1)));
    var rows = [1, 3, 6, 9].filter(function (m) { return !(once && m > 3); }).map(function (m) {
      var cut = m > 3 ? f10(second * (m === 9 ? 92 / 184 : 1) * CUT) : f10(main * DAYS[m] / 365 * CUT), pay = withEdu(main - cut);
      return { m: m, pay: pay, save: full - pay };
    });
    return { unit: unit, age: age, c1: c1, c2: c2, base: base, main: main, edu: full - main, full: full, once: once, june: june, dec: once ? 0 : full - june, rows: rows, pre: rows[0].pay, save: rows[0].save };
  }
  function radio(n) { var e = document.querySelector('input[name="' + n + '"]:checked'); return e ? e.value : ''; }
  function read() {
    return { fuel: radio('fuel') || 'gas', cc: Math.floor(S.parseNonNegative($('cc').value)), year: Math.floor(S.parseNonNegative($('regYear').value)), half: radio('half') || 'h1' };
  }
  function pct(x) { return Math.round(x * 1000) / 10 + '%'; }
  var last = null;
  function render(i) {
    var ev = i.fuel === 'ev', noCar = !ev && !i.cc, badYear = i.year > 0 && (i.year < 1950 || i.year >= YEAR), noYear = !ev && !i.year;
    $('cc').closest('.field').hidden = ev; $('regYear').closest('.field').hidden = ev; document.querySelector('input[name="half"]').closest('.field').hidden = ev;
    var ok = !noCar && !(ev ? false : badYear || noYear), r = ok ? calc(ev ? { fuel: 'ev', cc: 0, year: YEAR, half: 'h1' } : i) : null, w = function (v) { return r ? S.fmtWon(v) : '0'; };
    S.setText('out-pre', w(r && r.pre)); S.setText('sticky-monthly', r ? S.fmtWon(r.pre) + '원' : '—');
    S.setText('out-full', w(r && r.full)); S.setText('out-save', w(r && r.save)); S.setText('out-rate', r ? S.fmtPct(r.save / r.full * 100) : '0');
    S.setText('out-base', w(r && r.base)); S.setText('out-base-l', !r ? '경감 전 자동차세' : ev ? '자동차세 (전기차·수소차)' : '경감 전 (' + S.fmtWon(i.cc) + 'cc × ' + r.unit + '원)');
    S.setText('out-age', !r ? '—' : ev ? '해당 없음' : r.c2 ? (r.c1 === r.c2 ? '−' + pct(r.c2) : '상반기 ' + (r.c1 ? '−' + pct(r.c1) : '없음') + ', 하반기 −' + pct(r.c2)) : '없음');
    S.setText('out-main', w(r && r.main)); S.setText('out-edu', w(r && r.edu)); S.setText('out-full2', w(r && r.full));
    S.setText('out-june', w(r && r.june)); S.setText('out-dec', w(r && r.dec));
    S.setText('out-june-l', r && r.once ? '연납하지 않으면 6월에 1년치' : '연납하지 않으면 6월');
    $('pre-body').innerHTML = (r ? r.rows : []).map(function (x) { return '<tr><th scope="row">' + x.m + '월</th><td>' + S.fmtWon(x.save) + '원</td><td>' + S.fmtWon(x.pay) + '원</td></tr>'; }).join('') || '<tr><th scope="row">1월</th><td>—</td><td>—</td></tr>';
    S.setText('rules-date', RULES_DATE);
    S.setText('out-note', noCar ? '배기량과 처음 등록한 해를 넣으면 바로 계산됩니다. 둘 다 자동차등록증에 있습니다.' : noYear && !ev ? '처음 등록한 해를 넣어 주세요. 자동차등록증의 최초등록일입니다.' :
      badYear && !ev ? '처음 등록한 해는 ' + (YEAR - 1) + '년까지 넣을 수 있습니다. ' + YEAR + '년에 등록하는 차는 등록한 날부터 날수로 나눠 매깁니다.' :
      (ev ? '전기차와 수소차는 배기량이 없어 정해진 금액입니다. ' : YEAR + '년에 ' + r.age + '년째인 차입니다. ') +
      (r.once ? '자동차세가 10만원 이하라 6월에 1년치가 한꺼번에 나올 수 있습니다' + (ev ? '(지자체에 따라 6월과 12월에 절반씩 나오기도 합니다)' : '') + '. 그때도 하반기 몫의 5%를 빼 주므로, 1월에 내서 더 줄어드는 돈은 약 ' + S.fmtWon(r.june - r.pre) + '원입니다. ' : '') +
      '10원 미만을 버리는 순서에 따라 고지서와 10~20원 다를 수 있습니다.');
    last = { i: i, r: r };
  }
  S.ready(function () {
    S.wireCalc({
      key: 'car-tax',
      recalc: function () { render(read()); },
      preset: function (n) {
        if (n === 'clear') { $('cc').value = ''; $('regYear').value = ''; document.querySelector('input[name="fuel"][value="gas"]').checked = true; return; }
        var p = { small: ['gas', 998, 2023], mid: ['gas', 1598, 2022], big: ['gas', 1998, 2020], ev: ['ev', '', ''] }[n]; if (!p) return;
        document.querySelector('input[name="fuel"][value="' + p[0] + '"]').checked = true; document.querySelector('input[name="half"][value="h1"]').checked = true;
        $('cc').value = String(p[1]); $('regYear').value = String(p[2]);
      },
      share: function () { var r = last.r; return { title: '자동차세 계산 결과', text: '[자동차세] ' + (last.i.fuel === 'ev' ? '전기차·수소차' : S.fmtWon(last.i.cc) + 'cc · ' + last.i.year + '년 등록') + (r ? '\n1년 세금 ' + S.fmtWon(r.full) + '원 · 1월에 내면 ' + S.fmtWon(r.pre) + '원' : '') }; },
      card: function () {
        var r = last.r; if (!r) return null;
        return { file: 'car-tax-result', title: '자동차세 연납 계산기', kicker: (last.i.fuel === 'ev' ? '전기차·수소차' : S.fmtWon(last.i.cc) + 'cc · ' + last.i.year + '년 등록') + ' · 1월에 한꺼번에', big: S.fmtWon(r.pre), unit: '원',
          rows: [['1년 세금', S.fmtWon(r.full) + '원'], ['줄어드는 돈', '−' + S.fmtWon(r.save) + '원'], ['자동차세', S.fmtWon(r.main) + '원'], ['지방교육세', S.fmtWon(r.edu) + '원']], note: RULES_DATE + '. 참고용이며 내 차의 세액은 위택스 조회가 기준입니다.' };
      }
    });
  });
})();
