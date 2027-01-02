/* 집 살 때 필요한 현금 계산기 — 집값에서 대출을 뺀 돈에 취득세·중개보수·등기비용·대출 비용을 더하는 참고용 추정.
   취득세·중개보수·채권·인지세는 원래 계산기(js/acquisition-tax.js, fee.js, registration-cost.js)의 식을 그대로 부른다 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$, ACQ = S.calcs['acquisition-tax'], FEE = S.calcs.fee, REG = S.calcs['registration-cost'];

  // ---- 상수 (개정 시 이 블록만 수정. 취득세·중개보수·등기비용 요율은 위 세 파일) ----
  var RULES_DATE = '2026년 기준 (기존 주택 매매·개인, 2026-12 확인), 생애최초 감면은 2027년 1월 시행 기준';
  var STD_GUESS = 70;            // 공시가격을 비우면 집값의 70%로 추정(2026년 공동주택 평균 현실화율 69%)
  var CLAIM_RATIO = 110;         // 근저당 설정금액: 대출금의 110%(은행 관행, 110~120%)
  var LOAN_BOND_RATE = 1;        // 저당권 설정 국민주택채권: 설정금액의 1%. 등록면허세 등은 은행 부담
  var LOAN_BOND_MIN = 20000000;  // 설정금액 2,000만원 미만은 채권을 사지 않음
  var LOAN_STAMP = [[50000000, 0], [100000000, 70000], [1000000000, 150000], [Infinity, 350000]];   // 대출 계약 인지세. 은행과 반씩
  var DISCOUNT_DEFAULT = 14, RATIO_DEFAULT = 10;   // 채권 할인율·계약금 비율을 비우면 쓰는 값(화면의 처음 값과 같음)
  var RATIOS = [0, 40, 50, 60, 70];   // 「대출을 다르게 받으면」 표 (집값 대비 %)

  function won(n) { return Math.floor(n + 1e-6); }
  function loanStamp(loan) { for (var k = 0; k < LOAN_STAMP.length; k++) if (loan <= LOAN_STAMP[k][0]) return LOAN_STAMP[k][1] / 2; }
  function loanBond(loan, discount) { var claim = loan * CLAIM_RATIO / 100; return claim < LOAN_BOND_MIN ? 0 : won(REG.bondAmount(won(claim * LOAN_BOND_RATE / 100)) * discount / 100); }
  function calc(i) {
    var std = i.std > 0 ? i.std : won(i.price * STD_GUESS / 100), has = i.price > 0;
    var tax = ACQ.calc({ kind: 'house', price: i.price, share: 0, large: i.large, situation: i.situation, firstHome: i.firstHome, first300: i.first300 }), acq = won(tax.total);
    var fee = i.fee === null ? won(FEE.calc({ kind: 'house', deal: 'sale', price: i.price }).total) : i.fee;
    var reg = REG.calc({ price: i.price, std: std, metro: i.metro, discount: i.discount, method: 'eform', split: true, acq: 0, agent: 0 });
    var regCost = has ? reg.legal : 0, bank = has && i.loan > 0 ? loanStamp(i.loan) + loanBond(i.loan, i.discount) : 0;
    var cost = acq + (has ? fee : 0) + regCost + bank + i.agent + i.move;
    // 계약금은 대출이 나오기 전에 내므로 필요한 내 돈보다 커도 그대로 보여 준다(전세를 끼고 사는 경우 등)
    var need = Math.max(0, i.price - i.loan - i.tenant) + cost, down = won(i.price * i.ratio / 100);
    return { std: std, acq: acq, fee: has ? fee : 0, reg: regCost, bond: has ? reg.bondCost : 0, stamp: has ? reg.stampMine : 0, regFee: has ? reg.fee : 0, bank: bank, cost: cost,
      own: Math.max(0, i.price - i.loan - i.tenant), need: need, down: down, rest: Math.max(0, need - down), noCut: i.firstHome && has && !(tax.reduction > 0), maybeFirst: has && tax.maybeFirst, cutRural: has ? tax.cutRural : 0, share: i.price > 0 ? cost / i.price * 100 : 0 };
  }
  if (S.asLib('home-buying-cash', { calc: calc, DISCOUNT: DISCOUNT_DEFAULT })) return;

  function readInput() {
    var m = function (id) { return S.parseMoney($(id).value); };
    var pct = function (id, d) { return $(id).value.trim() === '' ? d : Math.min(100, S.parseNonNegative($(id).value)); };
    return { price: m('price'), loan: m('loan'), have: m('have'), situation: $('situation').value, large: $('large').checked, firstHome: $('firstHome').checked, first300: $('first300').checked,
      std: m('std'), metro: $('region').value === 'metro', discount: pct('discount', DISCOUNT_DEFAULT), fee: $('fee').value.trim() === '' ? null : m('fee'), agent: m('agent'),
      ratio: pct('ratio', RATIO_DEFAULT), move: m('move'), tenant: m('tenant') };
  }
  function w(n) { return S.fmtWon(n) + '원'; }
  var last = null;
  function render(i) {
    var r = calc(i), has = i.price > 0;
    $('first300-field').hidden = !i.firstHome;
    S.setText('out-total', S.fmtWon(r.need)); S.setText('sticky-monthly', has ? w(r.need) : '—');
    S.setText('out-own', S.fmtWon(r.own)); S.setText('out-cost', S.fmtWon(r.cost)); S.setText('out-share', S.fmtPct(r.share));
    S.setText('out-down', w(r.down)); S.setText('out-rest', w(r.rest)); S.setText('out-down-ratio', S.fmtRate(i.ratio));
    S.setText('out-acq', w(r.acq)); S.setText('out-fee', w(r.fee)); S.setText('out-bond', w(r.bond)); S.setText('out-stamp', w(r.stamp + r.regFee)); S.setText('out-bank', w(r.bank));
    S.setText('out-agent', w(i.agent)); S.setText('out-move', w(i.move)); S.setText('out-cost2', w(r.cost));
    $('row-have').hidden = !(has && i.have > 0);
    var goal = Math.max(r.need, r.down), short = i.have < goal;   // 계약금이 필요한 내 돈보다 크면 계약하는 날이 고비다
    S.setText('have-label', !short ? '남는 돈' : r.down > r.need ? '계약하는 날 모자란 돈' : '모자란 돈'); S.setText('out-have', w(short ? goal - i.have : i.have - r.need));
    $('rows-loan').innerHTML = RATIOS.map(function (p) {
      var loan = won(i.price * p / 100), x = calc(Object.assign({}, i, { loan: loan }));
      return '<tr><th scope="row">' + (p ? '집값의 ' + p + '%' : '대출 없음') + '</th><td>' + w(loan) + '</td><td>' + (has && loan + i.tenant > i.price ? '집값 초과' : w(x.need)) + '</td></tr>';
    }).join('');
    S.setText('rules-date', RULES_DATE);
    S.setText('out-note', !has ? '집값과 대출금을 넣으면 필요한 내 돈이 바로 계산됩니다.' :
      (i.loan + i.tenant > i.price ? '대출금' + (i.tenant ? '과 이어받는 보증금의 합' : '') + '이 집값보다 큽니다. 넣은 값을 확인하세요. ' : '집값에서 ' + (i.tenant ? '대출금과 이어받는 보증금을' : '대출금을') + ' 뺀 ' + S.fmtKorean(r.own) + '에 세금과 비용 ' + S.fmtKorean(r.cost) + '을 더했습니다. ') +
      (r.down > r.need ? '계약금 ' + S.fmtKorean(r.down) + '이 필요한 내 돈보다 많습니다. 대출금과 이어받는 보증금은 잔금 치르는 날 빠지므로 계약하는 날에는 계약금이 모두 있어야 합니다. ' : '') +
      (r.noCut ? '생애최초 감면은 12억원 이하 주택을 표준세율로 취득할 때만 적용해 여기서는 반영하지 않았습니다. ' : '') +
      (r.maybeFirst ? ACQ.OFFI_NOTE + ' ' : '') +
      (r.cutRural > 0 ? '전용 85㎡를 넘어 감면받은 취득세의 20%인 ' + S.fmtKorean(r.cutRural) + '이 농어촌특별세로 더 붙을 수 있습니다. 위 금액에는 넣지 않았으니 구청에 확인하세요. ' : '') +
      (i.std > 0 ? '' : '공시가격은 집값의 ' + STD_GUESS + '%인 ' + S.fmtKorean(r.std) + '으로 추정했습니다. ') +
      (i.fee === null ? '중개보수는 법정 상한에 부가세를 더한 금액입니다. ' : '') + '세금과 비용은 대출로 낼 수 없어 현금으로 준비해야 합니다. 참고용 추정입니다.');
    last = { i: i, r: r };
  }
  S.ready(function () {
    $('region').value = 'metro';
    S.wireCalc({
      key: 'home-buying-cash',
      recalc: function () { render(readInput()); },
      preset: function (name) {
        var p = { p3: [300000000, 180000000], p6: [600000000, 240000000], p9: [900000000, 360000000] }[name];
        ['have', 'std', 'fee', 'agent', 'move', 'tenant'].forEach(function (id) { $(id).value = ''; });
        $('region').value = 'metro'; $('discount').value = DISCOUNT_DEFAULT; $('ratio').value = RATIO_DEFAULT; $('first300').checked = false;
        if (!p) { $('price').value = ''; $('loan').value = ''; return; }
        S.setMoney('price', p[0]); S.setMoney('loan', p[1]); $('situation').value = 'one'; $('large').checked = false; $('firstHome').checked = false;
      },
      share: function () { return { title: '집 살 때 필요한 현금', text: '[집 살 때 필요한 현금] 집값 ' + S.fmtKorean(last.i.price) + ' · 대출 ' + S.fmtKorean(last.i.loan) + (last.i.tenant ? ' · 이어받는 보증금 ' + S.fmtKorean(last.i.tenant) : '') + '\n세금·비용 ' + w(last.r.cost) + ' 포함 내 돈 ' + w(last.r.need) }; },
      card: function () {
        var r = last.r, i = last.i, more = i.agent + i.move;
        return { file: 'home-buying-cash-result', title: '집 살 때 필요한 현금', kicker: '집값 ' + S.fmtKorean(i.price) + ' · 대출 ' + S.fmtKorean(i.loan) + (i.tenant ? ' · 보증금 ' + S.fmtKorean(i.tenant) : ''), big: S.fmtWon(r.need), unit: '원',
          rows: [['집값으로 낼 내 돈', w(r.own)], ['취득세', w(r.acq)], ['중개보수', w(r.fee)], ['등기·대출 비용', w(r.reg + r.bank)]].concat(more ? [['법무사·이사·그 밖의 돈', w(more)]] : [], [['계약하는 날', w(r.down)], ['잔금 치르는 날까지', w(r.rest)]]),
          note: (r.down > r.need ? '대출금과 보증금은 잔금 치르는 날 빠져 계약금이 필요한 내 돈보다 큽니다. ' : '') + (r.cutRural ? '감면분에 더 붙을 수 있는 농어촌특별세 ' + S.fmtKorean(r.cutRural) + '은 넣지 않았습니다. ' : '') + RULES_DATE + '. 참고용 추정이며 실제 금액과 다를 수 있습니다.' };
      }
    });
  });
})();
