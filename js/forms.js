/* 서식 페이지 공용: 입력 → 미리보기, 복사, 인쇄. 저장하지 않는다. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, $$ = S.$$;
  function fill() {
    $$('[data-from]').forEach(function (el) {
      var src = $(el.getAttribute('data-from')); if (!src) return;
      var v = src.value;
      if (src.hasAttribute('data-money')) v = S.parseMoney(v) > 0 ? S.fmtWon(S.parseMoney(v)) + '원' : '';
      el.textContent = v || el.getAttribute('data-blank') || '______';
    });
    // 월세 영수증: 월세·관리비를 나눠 적고 맨 위에 합계. 세액공제 대상은 월세뿐이라는 문장도 영수증 안에 찍는다
    var amt = $('amount'), kor = $('amount-korean');
    if (amt && kor) {
      var fee = $('fee'), rent = S.parseMoney(amt.value), f = fee ? S.parseMoney(fee.value) : 0, sum = rent + f;
      kor.textContent = sum > 0 ? '(' + S.fmtKorean(sum) + ')' : '';
      S.setText('receipt-total', sum > 0 ? S.fmtWon(sum) + '원' : '________원');
      S.setText('receipt-fee', f > 0 ? S.fmtWon(f) + '원' : rent > 0 ? '0원' : '________원');
      S.setText('receipt-kind', f > 0 ? '월세·관리비' : '월세');
      S.setText('receipt-line', f > 0 ? '위 금액을 월세와 관리비로 정히 영수합니다.' : '위 금액을 월세로 정히 영수합니다.');
      S.setText('receipt-note', '※ 월세 세액공제 대상은 ' + (rent > 0 ? '월세 ' + S.fmtWon(rent) + '원' : '월세') + '뿐이며 관리비는 포함되지 않습니다.');
    }
  }
  S.ready(function () {
    if ($('form-inputs')) {
      S.bindMoneyInputs(document, fill);
      $$('#form-inputs input, #form-inputs select, #form-inputs textarea').forEach(function (el) { el.addEventListener('input', fill); el.addEventListener('change', fill); });
      var d = $('date'); if (d && !d.value) d.value = S.fmtDate(S.today());
      fill();
    }
    $$('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = $(btn.getAttribute('data-copy')); if (!t) return;
        S.copyText(t.innerText || t.textContent).then(function () { S.toast('복사했습니다'); }).catch(function () { S.toast('복사에 실패했습니다'); });
      });
    });
    $$('[data-print]').forEach(function (btn) { btn.addEventListener('click', function () { window.print(); }); });
  });
})();
