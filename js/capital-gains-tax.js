/* 양도소득세 계산기 — 부동산 전 유형 (주택·입주권·분양권·토지·상가·국외)
   세율·공제·유예 등 바뀌는 값은 아래 상수 블록에만 있다. 매년 초와 세법 개정 시 확인. */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;

  // =================== 상수 (기준일 표시) ===================
  var RULES_DATE = '2026년 1월 기준 소득세법·조세특례제한법(2027·2028년 다주택 중과 완화와 2027년 기본공제는 2026년 12월 22일 공포분)';
  // 기본 누진세율: [과세표준 상한, 세율%, 누진공제]
  var BRACKETS = [
    [14000000, 6, 0], [50000000, 15, 1260000], [88000000, 24, 5760000], [150000000, 35, 15440000],
    [300000000, 38, 19940000], [500000000, 40, 25940000], [1000000000, 42, 35940000], [Infinity, 45, 65940000]
  ];
  var SHORT_HOUSE = { under1: 70, under2: 60 };   // 주택·조합원입주권 보유 1년 미만 / 2년 미만
  var SHORT_RIGHT = { under1: 70, over1: 60 };    // 분양권 1년 미만 / 1년 이상
  var SHORT_LAND = { under1: 50, under2: 40 };    // 토지·건물(주택 외)
  var NONBUSINESS_LAND_ADD = 10;                  // 비사업용 토지 가산 %p
  var UNREGISTERED_RATE = 70;                     // 미등기 양도
  var HEAVY_ADD = { 2: 20, 3: 30 };               // 조정대상지역 다주택 중과 가산 %p (2주택 / 3주택 이상)
  var HEAVY_SUSPENDED_UNTIL = '2026-05-09';       // 다주택 중과 한시 배제 종료일. 2026-05-10부터 중과 재개 (2026-09 확인)
  // 다주택 중과 한시 완화 — 2026-12-22 공포 소득세법(법률 제22151호). 2년 이상 보유한 조정대상지역 주택, 양도일 기준. 2029년부터 원래 가산(HEAVY_ADD)
  var HEAVY_RELIEF = [{ year: 2027, add: { 2: 5, 3: 10 } }, { year: 2028, add: { 2: 10, 3: 15 } }];
  var HEAVY_RELIEF_MIN_HOLD = 2;                  // 완화 대상 최소 보유기간(년). 법은 시행령에 맡겼고 2년은 정부 자료 기준. 지방소득세 가산(지방세법 103조의3 10·11항, 2026-12-31 공포 법률 제22177호)도 해마다 국세 가산의 10분의 1이라(2027년 0.5·1.0%p, 2028년 1.0·1.5%p) 국세의 10%로 계산하면 맞다
  var LTD_ONEHOME_REFORM_FROM = 2028;             // 이 해 양도분부터 장기보유특별공제가 거주 중심으로 바뀜(1주택·그 밖의 주택·비사업용 토지, 2026-12-22 공포, 시행령 확정 뒤 반영. 지금은 안내만)
  var BASIC_DEDUCTION = 2500000;                  // 양도소득 기본공제 (연 1회)
  // 2027년 양도분부터 10년 이상 거주한 1세대 1주택(양도가액 30억원 이하)은 기본공제 2,500만원 — 2026-12-22 공포 소득세법(법률 제22151호).
  // 같은 해 다른 자산도 팔았으면 그쪽에 쓴 250만원을 뺀 2,250만원까지(재정경제부 2026-08-03 문답자료의 예시). 비거주자는 제외.
  // 특수관계인에게 판 경우는 제외, 부부 공동명의는 각자·그 밖의 공동소유는 지분대로(계산기는 따로 묻지 않고 안내만 함)
  var BASIC_LONG_RES = 25000000, BASIC_LONG_RES_FROM = 2027, BASIC_LONG_RES_MONTHS = 120, BASIC_LONG_RES_PRICE_CAP = 3000000000;
  var HIGH_PRICE_CAP = 1200000000;                // 1세대 1주택 비과세 한도 (양도가액 12억)
  var LTD_GENERAL = { minYears: 3, perYear: 2, max: 30 };                       // 장기보유특별공제 표1
  var LTD_ONEHOME = { minHold: 3, minRes: 2, holdPerYear: 4, holdMax: 40, resPerYear: 4, resMax: 40, res2to3: 8 }; // 표2
  var LOCAL_TAX_RATE = 10;                        // 지방소득세 (양도소득세의 %)
  var LOCAL_DUE_EXTRA_MONTHS = 2;                 // 지방소득세 신고기한 = 양도소득세 신고기한에 더하는 개월 수 (지방세법 제103조의5)
  var RURAL_ON_REDUCTION = 20;                    // 감면세액에 대한 농어촌특별세 %
  var REDUCTION_CAP_YEAR = 100000000;             // 감면 종합한도 (연 1억, 5년 2억)
  var EXPRO_NEW_FROM_YEAR = 2025, EXPRO_CAP_YEAR = 200000000;   // 공익사업 수용 감면: 이 해 양도분부터 15·20·35·45%와 한 해 2억원(5년 3억원) 한도(2025-03-14 조세특례제한법 77조·133조). 그 전 양도분은 EXPRO_OLD와 1억원
  var EXPRO_OLD = { exp_cash: 10, exp_bond: 15, exp_bond3: 30, exp_bond5: 40 };
  var CARRYOVER_YEARS_NEW = 10, CARRYOVER_YEARS_OLD = 5, CARRYOVER_CUTOFF = '2023-01-01'; // 배우자·직계존비속 이월과세
  var ADJ_RESIDENCE_FROM = '2017-08-03';          // 이후 조정대상지역 취득 주택은 2년 거주 요건
  var TEMP_TWO_YEARS = 3;                         // 일시적 2주택: 신주택 취득 후 종전주택 처분 기한(년)
  // 종전·신규 주택이 모두 조정대상지역이면 2년 — 소득세법 시행령 개정(2026-10-01 시행). 2026-08-04 이후 신주택을 취득하고 2026-10-01 이후 양도한 경우.
  // 2026-08-03 이전에 계약하고 계약금을 낸 증빙이 있으면 종전대로 3년(계산기는 신주택 취득일로만 가르고 안내함)
  var TEMP_TWO_YEARS_ADJ = 2, TEMP_TWO_ADJ_NEW_FROM = '2026-08-04', TEMP_TWO_ADJ_SALE_FROM = '2026-10-01';
  var TEMP_TWO_GAP_YEARS = 1;                     // 종전주택 취득 후 1년 이상 지나 신주택 취득
  var ASSOC_OTHER_HOME_YEARS = 3;                 // 입주권 말고 집이 한 채 더 있을 때: 그 집을 산 날부터 입주권을 팔아야 하는 기한(소득세법 제89조 제1항 제4호 나목)
  var ESTIMATED_EXPENSE_RATE_UNREG = 0.3;         // 미등기 양도 자산의 개산공제(소득세법 시행령 제163조 제6항)
  var ESTIMATED_EXPENSE_RATE = 3;                 // 환산취득가액 적용 시 필요경비 개산공제 (취득당시 기준시가의 %)
  var REDUCTIONS = {                               // 감면: [율%, 농특세 과세 여부]
    none: [0, false], move60: [0, true], move: [0, true], farmland: [100, false], exp_cash: [15, true], exp_bond: [20, true], exp_bond3: [35, true], exp_bond5: [45, true], custom: [null, true]
  };
  // 수도권 1주택을 팔고 비수도권으로 이주할 때의 한시 감면 — 2026-12-22 공포 조세특례제한법. 양도 연도별 [감면율 %, 주택 한 채당 한도].
  // move60 = 양도일 현재 60세 이상(전월세로 이주해도 됨), move = 60세 미만(비수도권 주택을 사서 이주). 연 1억원 종합한도를 정한 133조의 목록에는 71조의3이 없어 이 한도만 쓴다. 지방소득세는 감면받은 양도소득세의 10%가 함께 줄어든다(지방세특례제한법 167조의2 1항, 2029-12-31까지)
  var MOVE_RELIEF = { 2027: { move60: [50, 500000000], move: [25, 200000000] }, 2028: { move60: [30, 300000000], move: [15, 100000000] } };
  var MOVE_RELIEF_MIN_RES_MONTHS = 60;            // 파는 집에 통산 5년 이상 거주(그중 양도일 현재 2년 이상 계속)
  var HOMETAX_URL = 'https://www.hometax.go.kr';

  // =================== 유틸 ===================
  function yearsBetween(a, b) { return S.monthsBetween(a, b) / 12; }
  function addYears(d, y) { var x = new Date(d.getTime()); x.setFullYear(x.getFullYear() + y); return x; }
  // 'N월 말일부터 M개월' 기한 = M개월 뒤 달의 말일. 말일에 addMonths를 하면 30일·31일이 엇갈려 하루 당겨지거나 다음 달로 넘어간다
  function endOfMonthPlus(d, months) { return new Date(d.getFullYear(), d.getMonth() + months + 1, 0); }
  function progressive(base, addPct) {
    if (base <= 0) return { tax: 0, rate: 0, deduct: 0 };
    for (var i = 0; i < BRACKETS.length; i++) if (base <= BRACKETS[i][0]) {
      var rate = BRACKETS[i][1] + (addPct || 0);
      return { tax: Math.max(0, base * rate / 100 - BRACKETS[i][2]), rate: rate, deduct: BRACKETS[i][2] };
    }
  }
  function val(id) { var el = $(id); return el ? el.value : ''; }
  function chk(id) { var el = $(id); return !!(el && el.checked); }

  // =================== 입력 ===================
  function readInput() {
    return {
      kind: val('kind'), dealType: val('dealType'), unregistered: chk('unregistered'), nonresident: chk('nonresident'), nonbusiness: chk('nonbusiness'),
      acqCause: val('acqCause'), acqDate: S.parseDate(val('acqDate')), acqPrice: S.parseMoney(val('acqPrice')),
      decedentDate: S.parseDate(val('decedentDate')), sameHousehold: chk('sameHousehold'),
      donorRel: val('donorRel'), donorDate: S.parseDate(val('donorDate')), donorPrice: S.parseMoney(val('donorPrice')), giftTax: S.parseMoney(val('giftTax')),
      useEstimated: chk('useEstimated'), stdAcq: S.parseMoney(val('stdAcq')), stdSale: S.parseMoney(val('stdSale')),
      saleDate: S.parseDate(val('saleDate')), salePrice: S.parseMoney(val('salePrice')),
      giftValue: S.parseMoney(val('giftValue')), debt: S.parseMoney(val('debt')), giftStranger: chk('giftStranger'),
      acqCost: S.parseMoney(val('acqCost')), capex: S.parseMoney(val('capex')), saleCost: S.parseMoney(val('saleCost')),
      homes: val('homes'), adjArea: chk('adjArea'), adjAcquired: chk('adjAcquired'), resMonths: Math.floor(S.parseNonNegative(val('resMonths'))),
      special: val('special'), newHomeDate: S.parseDate(val('newHomeDate')), newAdj: chk('newAdj'), newOutMetro: chk('newOutMetro'), newPreContract: chk('newPreContract'), heavyExcluded: chk('heavyExcluded'), heavySuspended: chk('heavySuspended'),
      mpDate: S.parseDate(val('mpDate')), mpValue: S.parseMoney(val('mpValue')), settlePaid: S.parseMoney(val('settlePaid')), liveUntil: S.parseDate(val('liveUntil')),
      basicUsed: chk('basicUsed'), reduction: val('reduction'), reductionPct: S.parseNonNegative(val('reductionPct'))
    };
  }

  // =================== 계산 ===================
  // 이월과세를 적용하지 않는 두 경우(소득세법 제97조의2 제2항): 적용하면 1세대 1주택 비과세가 되는 때, 적용한 세금이 적용하지 않은 세금보다 적은 때.
  // 그때는 증여받은 가액과 날짜로 다시 계산한 값을 쓴다. 사망·수용은 입력칸이 없어 판정하지 않는다.
  function calc(i) {
    var r = calcOnce(i);
    if (!r.ok || !r.carryover) return r;
    var byExempt = r.oneHome && r.exempt;
    if (!(i.acqPrice > 0)) {
      r.warns.push('증여받을 때의 평가액을 「취득가액」 칸에 넣으세요. 이월과세를 적용하면 1세대 1주택 비과세가 되거나 세금이 더 적어지는 경우에는 이월과세를 적용하지 않는데, 그 칸이 비어 있어 견주지 못했습니다.');
      return r;
    }
    var alt = calcOnce(Object.assign({}, i, { donorRel: 'other', useEstimated: false }));
    if (!alt.ok || !(byExempt || alt.determined > r.determined)) return r;
    alt.notes.unshift('이월과세를 적용하지 않았습니다. ' + (byExempt ? '적용하면 1세대 1주택 비과세 요건을 갖추게 되는 경우는' : '적용한 세금이 적용하지 않은 세금보다 적은 경우는') + ' 대상에서 빠져, 증여받은 가액과 증여받은 날로 계산했습니다(소득세법 제97조의2 제2항).');
    return alt;
  }
  function calcOnce(i) {
    var notes = [], warns = [];
    var isHouse = i.kind === 'house' || i.kind === 'right_assoc';
    var isRight = i.kind === 'right_sale', isAssoc = i.kind === 'right_assoc';
    var isLand = i.kind === 'land', isBuilding = i.kind === 'building', isOverseas = i.kind === 'overseas';
    var out = { ok: false, notes: notes, warns: warns };
    if (!i.acqDate || !i.saleDate || i.salePrice <= 0 && i.dealType !== 'gift_debt') { out.reason = '취득일, 양도일, 양도가액을 입력하세요.'; return out; }
    if (i.saleDate < i.acqDate) { out.reason = '양도일이 취득일보다 앞섭니다.'; return out; }
    if (isAssoc && i.mpDate && i.mpDate > i.saleDate) { out.reason = '관리처분인가일이 양도일보다 뒤입니다. 인가가 나기 전에 판다면 물건 종류를 「주택」으로 고르세요.'; return out; }

    // ---- 취득가액·기준일 (원인별) ----
    var acqPrice = i.acqPrice, expenses = i.acqCost + i.capex + i.saleCost;
    var rateFrom = i.acqDate, ltdFrom = i.acqDate, exemptFrom = i.acqDate, carryover = false, giftTax = 0;
    if (i.acqCause === 'inherit') {
      if (i.decedentDate && i.decedentDate < i.acqDate) { rateFrom = i.decedentDate; notes.push('상속: 세율 판정 보유기간은 피상속인 취득일(' + S.fmtDate(i.decedentDate) + ')부터, 장기보유특별공제는 상속개시일부터 셉니다.'); }
      if (i.sameHousehold && i.decedentDate) { exemptFrom = i.decedentDate; notes.push('동일세대 상속이라 비과세 보유·거주 기간에 피상속인 기간을 합산했습니다.'); }
    } else if (i.acqCause === 'gift') {
      var cutoff = S.parseDate(CARRYOVER_CUTOFF), yrs = i.acqDate >= cutoff ? CARRYOVER_YEARS_NEW : CARRYOVER_YEARS_OLD;
      if (i.donorRel === 'spouse_lineal' && i.donorDate && yearsBetween(i.acqDate, i.saleDate) < yrs) {
        carryover = true; acqPrice = i.donorPrice; giftTax = i.giftTax; rateFrom = ltdFrom = exemptFrom = i.donorDate;
        notes.push('이월과세: 배우자·직계존비속에게 증여받은 뒤 ' + yrs + '년 안에 양도해 취득가액과 보유기간을 증여자 기준으로 봤습니다. ' + (giftTax > 0 ? '증여세 산출세액 ' + S.fmtWon(giftTax) + '원은 필요경비로 뺍니다.' : '증여세가 나왔다면 「증여세 산출세액」 칸에 넣어야 필요경비로 빠집니다.') + ' 증여한 배우자가, 2026년 양도분부터는 증여한 부모·자녀가 파는 날 전에 사망했다면 이월과세를 적용하지 않으니 관계를 「그 외」로 바꾸세요.');
      } else if (i.donorRel === 'spouse_lineal') notes.push('증여 후 ' + yrs + '년이 지나 이월과세는 적용하지 않습니다.');
    }
    // 입주권: 관리처분인가 뒤에 취득했으면(승계조합원) 비과세와 장기보유특별공제가 없다. 이월과세·동일세대 상속은 앞사람 날짜로 본다
    var assocLate = isAssoc && !!i.mpDate && exemptFrom >= i.mpDate, ltdLate = isAssoc && !!i.mpDate && ltdFrom >= i.mpDate, preExp = i.acqCost + i.capex;   // preExp: 인가 전 차익에서 빼는 비용(예전 집에 든 돈)
    if (i.useEstimated && isAssoc) {
      if (ltdLate) { out.reason = '관리처분인가 뒤에 취득한 입주권은 산 금액(상속·증여는 받을 때의 평가액)을 「취득가액」 칸에 넣으세요. 기준시가로 환산하지 않습니다.'; return out; }
      if (!(i.mpValue > 0 && i.stdAcq > 0 && i.stdSale > 0)) { out.reason = '입주권의 취득가액을 환산하려면 취득 당시와 관리처분인가일 당시의 기준시가, 인가일 당시 평가액이 모두 필요합니다.'; return out; }
      var assocEst = i.unregistered ? ESTIMATED_EXPENSE_RATE_UNREG : ESTIMATED_EXPENSE_RATE;
      acqPrice = i.mpValue * i.stdAcq / i.stdSale; preExp = i.stdAcq * assocEst / 100; expenses = preExp + i.saleCost;
      notes.push('입주권의 환산취득가액 = 관리처분인가일 평가액 × 취득 당시 기준시가 ÷ 인가일 당시 기준시가. 예전 집에 든 비용은 실제 지출 대신 개산공제 ' + assocEst + '%를 적용했고, 양도 비용과 낸 추가분담금은 인가 뒤 차익에서 따로 뺐습니다.');
    } else if (i.useEstimated) {
      if (i.stdAcq > 0 && i.stdSale > 0) { acqPrice = (i.dealType === 'gift_debt' ? i.giftValue : i.salePrice) * i.stdAcq / i.stdSale; var estRate = i.unregistered ? ESTIMATED_EXPENSE_RATE_UNREG : ESTIMATED_EXPENSE_RATE; expenses = i.stdAcq * estRate / 100; notes.push('환산취득가액 = 양도가액 × 취득당시 기준시가 ÷ 양도당시 기준시가. 필요경비는 실제 지출 대신 개산공제 ' + estRate + '%' + (i.unregistered ? '(미등기 양도)' : '') + '를 적용했습니다.'); }
      else warns.push('환산취득가액을 쓰려면 취득·양도 당시 기준시가가 모두 필요합니다.');
    }

    if (isAssoc) expenses += i.settlePaid;   // 낸 추가분담금(청산금)은 인가 뒤 차익에서만 뺀다(시행령 제166조 제1항)

    // ---- 양도가액 (부담부증여 안분) ----
    var debtShare = 1;   // 부담부증여에서 넘긴 빚의 비율. 매매는 1
    var salePrice = i.salePrice, wholePrice = salePrice;   // wholePrice: 12억·30억을 견주는 집 전체 값. 부담부증여는 넘긴 빚이 아니라 증여재산가액으로 본다(양도소득세 집행기준 89-156-4)
    if (i.dealType === 'gift_debt') {
      if (i.giftValue <= 0 || i.debt <= 0) { out.reason = '부담부증여는 증여재산가액과 인수 채무액이 필요합니다.'; return out; }
      var ratio = debtShare = Math.min(1, i.debt / i.giftValue);
      wholePrice = i.giftValue; salePrice = i.debt; acqPrice = acqPrice * ratio; expenses = expenses * ratio; giftTax = giftTax * ratio;
      notes.push('부담부증여: 수증자가 인수한 채무 ' + S.fmtWon(i.debt) + '원을 양도가액으로 보고, 취득가액과 필요경비는 채무 비율 ' + S.fmtPct(ratio * 100) + '%만큼만 반영했습니다.');
    }

    var holdRate = yearsBetween(rateFrom, i.saleDate), holdLtd = yearsBetween(ltdFrom, i.saleDate), holdExempt = yearsBetween(exemptFrom, i.saleDate);
    var resYears = i.resMonths / 12, postRes = 0;   // postRes: 관리처분인가 뒤 헐리기 전까지 더 산 기간
    if (isAssoc && i.mpDate) {   // 비과세 2년 보유는 관리처분인가일까지 센다. 인가 뒤에도 헐리기 전까지 실제로 산 기간은 더해 준다(부동산거래관리과-232)
      var stayed = i.liveUntil && i.liveUntil > i.mpDate ? (i.liveUntil < i.saleDate ? i.liveUntil : i.saleDate) : null;
      if (stayed && !assocLate) postRes = yearsBetween(i.mpDate, stayed);
      holdExempt = assocLate ? 0 : yearsBetween(exemptFrom, stayed || i.mpDate);
    }
    if (giftTax > 0) {   // 증여세 산출세액은 양도차익이 0이 될 때까지만 필요경비로 뺀다(소득세법 시행령 제163조의2 제2항). 환산취득가액을 써도 따로 뺀다
      var room = Math.max(0, salePrice - acqPrice - expenses);
      if (giftTax > room) { giftTax = room; notes.push('증여세 산출세액은 양도차익을 넘겨 뺄 수 없어 ' + S.fmtWon(room) + '원까지만 뺐습니다.'); }
      expenses += giftTax;
    }
    var gain = salePrice - acqPrice - expenses;
    out.salePrice = salePrice; out.acqPrice = acqPrice; out.expenses = expenses; out.gain = gain; out.carryover = carryover;
    out.holdRate = holdRate; out.holdLtd = holdLtd; out.holdExempt = holdExempt;

    // ---- 비과세 판정 (1세대 1주택) ----
    var exempt = false, taxableGain = Math.max(0, gain), oneHome = false, exemptReason = '';
    var homes = parseInt(i.homes, 10) || 1;
    // 일시적 2주택은 파는 날 두 집을 함께 가진 경우다. 주택 수를 1주택으로 둔 채 골라도 두 채로 보고 판정한다. 새 집을 판 뒤에 샀으면 고른 주택 수 그대로 둔다
    var temp2 = isHouse && !isOverseas && i.special === 'temp2' && !(i.newHomeDate && i.newHomeDate > i.saleDate);
    if (temp2 || (isAssoc && i.special !== 'none' && i.special !== 'temp2')) homes = Math.max(2, homes);
    var effHomes = homes;
    if (isHouse && !isOverseas) {
      if (isAssoc && i.special === 'temp2' && !temp2) warns.push('다른 집을 산 날이 양도일보다 뒤라, 고른 주택 수(' + homes + '주택)로 계산했습니다. 파는 날 입주권 하나뿐이었다면 주택 수를 1주택으로 고르세요.');
      else if (isAssoc && temp2 && homes >= 3) warns.push('입주권 말고 집이 두 채 이상이라 비과세 특례를 적용하지 않고 3주택으로 계산했습니다.');
      else if (isAssoc && temp2) {   // 입주권 + 다른 집 1채: 그 집을 산 날부터 3년 안. 1년 간격과 조정대상지역 2년은 집에서 집으로 옮길 때의 규정이라 보지 않는다
        if (i.newHomeDate && i.saleDate <= addYears(i.newHomeDate, ASSOC_OTHER_HOME_YEARS)) {
          effHomes = 1;
          if (!assocLate) {
            notes.push('입주권 말고 집이 한 채 더 있어도 그 집을 산 날부터 ' + ASSOC_OTHER_HOME_YEARS + '년 안에 입주권을 팔아 비과세 대상으로 보고 계산했습니다(소득세법 제89조 제1항 제4호).');
            if (i.newHomeDate < addYears(exemptFrom, TEMP_TWO_GAP_YEARS)) warns.push((i.newHomeDate < exemptFrom ? '다른 집을 예전 집보다 먼저 샀습니다.' : '예전 집을 산 지 1년이 안 돼 다른 집을 샀습니다.') + ' 입주권을 팔 때는 법에 1년 간격 요건이 없지만, 팔기 전에 세무서에 확인하세요.');
          }
        } else if (!assocLate) warns.push('입주권 말고 집이 한 채 더 있으면 그 집을 산 날부터 ' + ASSOC_OTHER_HOME_YEARS + '년 안에 입주권을 팔아야 비과세입니다. 이 요건이 확인되지 않아 2주택으로 계산했습니다. 경매나 공매처럼 정해진 사유가 있으면 ' + ASSOC_OTHER_HOME_YEARS + '년이 지나도 인정됩니다.');
      } else if (isAssoc && i.special !== 'none') { if (!assocLate) warns.push(({ inherit: '상속주택 특례는 입주권을 팔 때 쓸 수 없다고 본 판결과 심판례가 있어', marriage: '혼인 합가 특례를 입주권을 팔 때도 쓸 수 있는지는 해석이 엇갈려', care: '동거봉양 합가 특례를 입주권을 팔 때도 쓸 수 있는지는 해석이 엇갈려', rental: '거주주택 특례를 입주권을 팔 때도 쓸 수 있는지는 확인되지 않아' })[i.special] + ' 넣지 않고 ' + homes + '주택으로 계산했습니다. 받을 수 있다면 세금이 크게 달라지니 팔기 전에 세무서에 확인하세요.'); }
      else if (i.special === 'temp2' && !temp2) warns.push('신주택 취득일이 양도일보다 뒤라 일시적 2주택으로 보지 않고, 고른 주택 수(' + homes + '주택)로 계산했습니다. ' + (homes > 1 ? '파는 날 이 집 한 채뿐이었다면 주택 수를 1주택으로 고르세요.' : '파는 날 다른 집이 더 있었다면 주택 수를 고쳐 주세요.'));
      else if (temp2 && homes >= 3) warns.push('세 채 이상이라 일시적 2주택으로 보지 않고 3주택으로 계산했습니다. 상속주택이나 임대주택처럼 특례로 빠지는 집이 있어 두 채로 보는 경우라면 주택 수를 2주택으로 고르세요.');
      else if (temp2) {
        var tempYears = TEMP_TWO_YEARS, tempNote = '';
        if (i.newAdj && i.adjArea && i.newHomeDate && i.newHomeDate >= S.parseDate(TEMP_TWO_ADJ_NEW_FROM) && i.saleDate >= S.parseDate(TEMP_TWO_ADJ_SALE_FROM)) {
          if (i.newPreContract) tempNote = ' 두 집 모두 조정대상지역이지만 2026년 8월 3일 이전에 신주택을 계약하고 계약금을 냈다고 보고 처분 기한 ' + TEMP_TWO_YEARS + '년을 적용했습니다(계약서·계약금 이체 증빙 필요).';
          else {
            tempYears = TEMP_TWO_YEARS_ADJ;
            tempNote = ' 두 집 모두 조정대상지역이라 처분 기한은 ' + TEMP_TWO_YEARS_ADJ + '년입니다(2026년 10월 1일 시행). 2026년 8월 3일 이전에 신주택을 계약하고 계약금을 낸 증빙이 있으면 ' + TEMP_TWO_YEARS + '년이니 「8월 3일 이전 계약」 칸을 켜세요.';
          }
        }
        if (i.newHomeDate && i.newHomeDate >= addYears(i.acqDate, TEMP_TWO_GAP_YEARS) && i.saleDate <= addYears(i.newHomeDate, tempYears)) { effHomes = 1; notes.push('일시적 2주택: 종전주택 취득 ' + TEMP_TWO_GAP_YEARS + '년 후 신주택을 취득했고 신주택 취득 후 ' + tempYears + '년 안에 양도해 1주택으로 보고 계산했습니다.' + tempNote); }
        else warns.push('일시적 2주택 요건(종전주택 취득 후 ' + TEMP_TWO_GAP_YEARS + '년 경과, 신주택 취득 후 ' + tempYears + '년 내 양도)이 확인되지 않아 2주택으로 계산했습니다.' + tempNote);
      } else if (i.special !== 'none') { effHomes = 1; notes.push('특례(' + ({ inherit: '상속주택', marriage: '혼인 합가', care: '동거봉양 합가', rental: '거주주택 특례' })[i.special] + ') 요건을 충족한다고 보고 1주택으로 계산했습니다. 요건 충족 여부는 반드시 확인하세요.'); }
      oneHome = effHomes === 1;
      if (oneHome && !i.unregistered && !i.nonresident) {
        var needRes = i.adjAcquired && i.acqDate >= S.parseDate(ADJ_RESIDENCE_FROM);
        if (assocLate) {
          exemptReason = '관리처분인가 뒤에 취득한 입주권이라 비과세 대상이 아닙니다';
          if (i.acqCause !== 'buy') warns.push('상속이나 증여로 받은 입주권은 누구에게 언제 받았는지에 따라 비과세로 본 회신이 있습니다. 팔기 전에 세무서에 확인하세요.');
        } else if (holdExempt >= 2 && (!needRes || resYears >= 2)) {
          exempt = true;
          if (isAssoc) warns.push('입주권 비과세는 파는 날 분양권도 없어야 합니다(2022년 1월 1일 이후 취득한 입주권과 분양권 기준).' + (i.mpDate ? '' : ' 관리처분인가일이 비어 있어, 인가 전에 2년 넘게 가진 집으로 보고 계산했습니다. 인가 뒤에 산 입주권은 비과세가 되지 않으니 인가일을 넣으세요.'));
          var wholeName = i.dealType === 'gift_debt' ? '집 전체 가액' : '양도가액';
          if (wholePrice <= HIGH_PRICE_CAP) { taxableGain = 0; exemptReason = '1세대 1주택 비과세 (' + wholeName + ' ' + S.fmtKorean(HIGH_PRICE_CAP) + ' 이하)'; }
          else { taxableGain = Math.max(0, gain) * (wholePrice - HIGH_PRICE_CAP) / wholePrice; exemptReason = '1세대 1주택 고가주택: 양도차익 중 ' + (i.dealType === 'gift_debt' ? '집 전체 가액의 ' : '') + S.fmtKorean(HIGH_PRICE_CAP) + ' 초과분 비율 ' + S.fmtPct((wholePrice - HIGH_PRICE_CAP) / wholePrice * 100) + '%만 과세'; }
        } else {
          exemptReason = '1주택이지만 비과세 요건 미충족: ' + (holdExempt < 2 ? (isAssoc && i.mpDate ? (stayed ? '관리처분인가 뒤에 산 기간을 더해도 2년 미만' : '관리처분인가일까지 보유 2년 미만') : '보유 2년 미만') : '조정대상지역 취득 주택의 거주 2년 미만');
          if (isAssoc && i.mpDate && holdExempt < 2 && !stayed) warns.push('입주권은 예전 집이 관리처분인가일에 비과세 요건(2년 보유)을 갖췄는지로 봅니다. 인가 뒤에도 헐리기 전까지 실제로 살았다면 그 기간을 더해 주니 「인가 뒤에도 살았다면 이사 나간 날」을 넣으세요.' + (i.liveUntil ? ' 지금 넣은 날짜는 관리처분인가일보다 뒤가 아니어서 쓰지 않았습니다.' : ''));
        }
      } else if (i.unregistered) exemptReason = '미등기 양도는 비과세·공제가 없습니다';
      else if (i.nonresident) exemptReason = '비거주자는 1세대 1주택 비과세를 받을 수 없습니다';
      else exemptReason = assocLate ? '관리처분인가 뒤에 취득한 입주권이라 비과세 대상이 아닙니다' : '세대 기준 ' + homes + '주택이라 비과세 대상이 아닙니다';
    }
    out.exempt = exempt; out.exemptReason = exemptReason; out.oneHome = oneHome; out.taxableGain = taxableGain;

    // ---- 중과 판정 ----
    var heavy = 0, heavyNote = '';
    if (isAssoc && homes >= 2) heavyNote = '입주권을 그대로 팔 때는 집이 여러 채여도 다주택 중과가 붙지 않습니다.';
    if (i.kind === 'house' && i.adjArea && !oneHome && !i.heavyExcluded && !i.unregistered) {
      var lvl = homes >= 3 ? 3 : (homes === 2 ? 2 : 0);
      if (lvl) {
        if (i.heavySuspended) heavyNote = '조정대상지역 ' + homes + '주택이지만 중과 한시 배제(유예)를 적용해 기본세율과 장기보유특별공제를 적용했습니다.';
        else {
          var who = lvl === 3 ? '3주택 이상' : '2주택', saleYear = i.saleDate.getFullYear();
          var relief = HEAVY_RELIEF.filter(function (x) { return x.year === saleYear; })[0];
          heavy = HEAVY_ADD[lvl];
          if (relief && holdRate >= HEAVY_RELIEF_MIN_HOLD) {
            heavy = relief.add[lvl];
            heavyNote = '조정대상지역 ' + who + ' 중과(' + saleYear + '년 양도분 한시 완화): 기본세율에 ' + heavy + '%p 가산(원래 ' + HEAVY_ADD[lvl] + '%p), 장기보유특별공제 배제. 2026년 12월 22일 공포된 소득세법 기준입니다. 지방소득세의 가산도 2026년 12월 31일 공포된 지방세법으로 ' + (heavy / 10).toFixed(1) + '%p(원래 ' + (HEAVY_ADD[lvl] / 10).toFixed(1) + '%p)로 함께 낮아져, 국세의 10%로 계산했습니다. 어떤 집이 대상인지는 두 세금 모두 시행령에서 정합니다.';
          } else {
            heavyNote = '조정대상지역 ' + who + ' 중과: 기본세율에 ' + heavy + '%p 가산, 장기보유특별공제 배제.';
            if (relief) heavyNote += ' 보유 ' + HEAVY_RELIEF_MIN_HOLD + '년 미만이라 ' + saleYear + '년 한시 완화(' + relief.add[lvl] + '%p)는 적용하지 않았습니다.';
          }
        }
      }
    }
    if (i.heavyExcluded && i.kind === 'house' && i.adjArea && homes >= 2) heavyNote = '중과 배제 대상 주택으로 지정해 중과하지 않았습니다.';
    var suspendedUntil = S.parseDate(HEAVY_SUSPENDED_UNTIL);
    if (i.kind === 'house' && i.adjArea && homes >= 2 && i.saleDate > suspendedUntil && i.heavySuspended) warns.push('양도일이 중과 유예 종료일(' + HEAVY_SUSPENDED_UNTIL + ') 이후입니다. 유예는 종료되어 원칙적으로 중과가 적용되며, 2026-05-09까지 계약 체결·계약금 지급이 증빙되는 경우에만 배제됩니다.');
    if (heavy && i.saleDate.getFullYear() === 2026 && holdRate >= HEAVY_RELIEF_MIN_HOLD)
      warns.push('2026년 12월 22일 공포된 개정 소득세법 부칙(제14조 제2항)에 따라, 2026년 5월 10일부터 12월 31일까지 판 집도 2027년 1월 1일 이후에 예정·확정신고하면 2027년 완화 가산(2주택 5%p, 3주택 이상 10%p)을 적용합니다. 지방소득세는 지방소득세 예정·확정신고를 2027년 1월 1일 이후에 하면 0.5%p·1.0%p입니다(지방세법 부칙 제10조 제2항). 신고 기한이 국세보다 2개월 늦어 두 세금을 신고한 해가 서로 다를 수 있습니다. 이 계산은 완화 전 가산 기준입니다. 대상 주택의 세부 요건은 두 세금 모두 시행령으로 정해지니 신고 전에 세무서와 시·군·구청에 확인하세요.');
    out.heavy = heavy; out.heavyNote = heavyNote;

    // ---- 장기보유특별공제 ----
    var ltdRate = 0, ltdAmount = 0, ltdTable = '없음', ltdBase = taxableGain;
    var ltdAllowed = !isRight && !isOverseas && !i.unregistered && heavy === 0 && holdLtd >= LTD_GENERAL.minYears && taxableGain > 0;
    if (i.kind === 'right_assoc') {
      // 입주권: 관리처분인가 전 주택 보유분 차익에만 공제
      if (i.mpDate && i.mpValue > 0 && i.mpDate > ltdFrom) { ltdBase = Math.min(taxableGain, Math.max(0, i.mpValue * debtShare - acqPrice - preExp * debtShare) * (exempt && gain > 0 ? taxableGain / gain : 1)); holdLtd = yearsBetween(ltdFrom, i.mpDate); ltdAllowed = ltdAllowed && holdLtd >= LTD_GENERAL.minYears && ltdBase > 0; if (!ltdAllowed) { if (taxableGain > 0 && !i.unregistered) notes.push('입주권의 장기보유특별공제는 관리처분인가일까지 집을 ' + LTD_GENERAL.minYears + '년 이상 갖고 있었고 그때까지 오른 차익이 있어야 받습니다. ' + (holdLtd < LTD_GENERAL.minYears ? '인가일까지 ' + LTD_GENERAL.minYears + '년이 안 돼' : '인가일까지 오른 차익이 없어') + ' 공제를 넣지 않았습니다.'); } else notes.push('입주권: 관리처분인가일까지 주택으로 보유한 기간(' + S.fmtNum(holdLtd, 1) + '년)과 그때까지의 ' + (exempt && taxableGain < gain ? '과세 대상 ' : '') + '차익 ' + S.fmtWon(ltdBase) + '원에만 장기보유특별공제를 적용했습니다.'); }
      else if (ltdLate) { ltdAllowed = false; notes.push('관리처분인가 뒤에 취득한 입주권에는 몇 년을 갖고 있었어도 장기보유특별공제가 없습니다.'); }
      else { ltdAllowed = false; notes.push('입주권은 관리처분인가일과 당시 평가액을 넣어야 주택 보유분에 장기보유특별공제를 적용할 수 있습니다.'); }
      out.holdLtd = i.mpDate && !ltdLate ? yearsBetween(ltdFrom, i.mpDate) : 0;   // 화면의 「공제 ○년」은 인가일까지
    }
    if (ltdAllowed) {
      var table2 = isHouse && oneHome && exempt && !i.nonresident && holdLtd >= LTD_ONEHOME.minHold && resYears >= LTD_ONEHOME.minRes;
      if (table2) {
        var h = Math.min(LTD_ONEHOME.holdMax, LTD_ONEHOME.holdPerYear * Math.floor(holdLtd));
        // 거주 공제율은 공제 보유기간 안에서 산 기간만 센다. 증여·상속 전에 산 기간까지 넣으면 「보유 3년 + 거주 10년」처럼 맞지 않는 공제율이 나온다
        var resLtd = Math.min(Math.max(0, resYears - postRes), holdLtd);
        var r = resLtd >= 3 ? Math.min(LTD_ONEHOME.resMax, LTD_ONEHOME.resPerYear * Math.floor(resLtd)) : resLtd >= 2 ? LTD_ONEHOME.res2to3 : LTD_ONEHOME.resPerYear * Math.floor(resLtd);
        if (Math.min(10, Math.floor(resYears)) > Math.min(10, Math.floor(resLtd))) notes.push('거주 공제율은 공제 보유기간(' + S.fmtNum(holdLtd, 1) + '년) 안에서 산 기간만 셌습니다. ' + (i.kind === 'right_assoc' ? '관리처분인가일 뒤에 산 기간은' : i.acqCause === 'buy' ? '이 집을 사기 전에 산 기간은' : '증여나 상속을 받기 전에 산 기간은') + ' 넣지 않았습니다.');
        if (isAssoc && !i.liveUntil) notes.push('거주 기간에 관리처분인가일 뒤에 산 기간이 들어 있다면 「인가 뒤에도 살았다면 이사 나간 날」을 넣으세요. 그 기간은 거주 공제율에서 빠집니다.');
        ltdRate = h + r; ltdTable = '표2 (1세대 1주택: 보유 ' + h + '% + 거주 ' + r + '%)';
      } else {
        ltdRate = Math.min(LTD_GENERAL.max, LTD_GENERAL.perYear * Math.floor(holdLtd)); ltdTable = '표1 (일반: 연 ' + LTD_GENERAL.perYear + '%, ' + Math.floor(holdLtd) + '년)';
      }
      ltdAmount = ltdBase * ltdRate / 100;
      if (i.saleDate.getFullYear() >= LTD_ONEHOME_REFORM_FROM) {
        // 표2라도 거주가 보유보다 짧으면 2028년부터 공제율이 내려간다. 표1을 쓰는 집은 1주택이라도 함께 줄어든다
        if (isHouse && table2) {
          if (Math.min(10, Math.floor(resYears)) >= Math.min(10, Math.floor(holdLtd))) notes.push(LTD_ONEHOME_REFORM_FROM + '년 양도분부터 1세대 1주택 장기보유특별공제를 거주기간 중심으로 바꾸는 개정이 2026년 12월 22일 공포됐습니다. 이 계산기는 시행령이 확정될 때까지 지금의 공제율로 계산합니다.');
          else warns.push(LTD_ONEHOME_REFORM_FROM + '년 양도분부터 1세대 1주택 장기보유특별공제가 거주기간 중심으로 바뀝니다(2028년 거주 연 6% + 보유 연 2%, 2029년부터 거주 연 8%). 이 계산은 지금의 공제율이라, 산 기간이 가진 기간보다 짧은 이 경우에는 실제보다 세금이 적게 나올 수 있습니다.');
        } else if (isHouse) warns.push(LTD_ONEHOME_REFORM_FROM + '년 양도분부터 일반 공제율을 쓰는 집(1주택이 아니거나, 1주택이라도 2년 이상 살지 않은 집)의 장기보유특별공제도 줄어듭니다(2026년 12월 22일 공포된 소득세법 제95조). 2028년은 보유 연 1%(최대 15%)와 거주 연 2%(최대 30%, 2년 이상 거주) 중 높은 쪽, 2029년부터는 거주 공제만 남습니다. 이 계산은 지금의 공제율이라 실제보다 세금이 적게 나올 수 있습니다.');
      }
    } else if (taxableGain > 0) {
      ltdTable = ltdLate ? '인가 뒤에 취득한 입주권은 공제 없음' : isRight ? '분양권은 공제 없음' : isOverseas ? '국외 자산은 공제 없음' : i.unregistered ? '미등기는 공제 없음' : heavy ? '중과 대상은 공제 배제' : holdLtd < LTD_GENERAL.minYears ? '보유 3년 미만' : '없음';
    }
    out.ltdRate = ltdRate; out.ltdAmount = ltdAmount; out.ltdTable = ltdTable;
    if (isLand && i.nonbusiness && !i.unregistered && taxableGain > 0 && i.saleDate.getFullYear() >= LTD_ONEHOME_REFORM_FROM)   // 가산 세율은 보유기간과 상관없이 오른다
      warns.push(LTD_ONEHOME_REFORM_FROM + '년 양도분부터 비사업용 토지는 장기보유특별공제가 없어집니다(2026년 12월 22일 공포된 소득세법 제95조). 가산 세율도 10%p에서 20%p로 오른다고 세무 자료에 나와 있으니 신고 전에 홈택스 세율표로 확인하세요. 이 계산은 지금 규정이라 실제보다 세금이 적게 나옵니다.');

    // ---- 과세표준 ----
    var income = Math.max(0, taxableGain - ltdAmount);
    var longRes = isHouse && oneHome && !isOverseas && !i.nonresident && !i.unregistered && i.saleDate.getFullYear() >= BASIC_LONG_RES_FROM && i.resMonths >= BASIC_LONG_RES_MONTHS && wholePrice <= BASIC_LONG_RES_PRICE_CAP;
    if (longRes && isAssoc) { longRes = false; if (income > 0 && !assocLate) warns.push('10년 이상 거주한 1세대 1주택의 기본공제 ' + S.fmtKorean(BASIC_LONG_RES) + '을 입주권으로 팔 때도 받는지는 시행령이 나와야 알 수 있어 ' + (i.basicUsed ? '넣지 않았습니다.' : S.fmtKorean(BASIC_DEDUCTION) + '으로 계산했습니다.')); }
    if (longRes && Math.floor(out.holdLtd * 12 + 1e-9) < BASIC_LONG_RES_MONTHS) { longRes = false; if (taxableGain - ltdAmount > 0) warns.push('이 집을 가진 기간이 10년이 되지 않아 ' + (i.basicUsed ? '기본공제 ' + S.fmtKorean(BASIC_LONG_RES) + '을 넣지 않았고, ' + S.fmtKorean(BASIC_DEDUCTION) + '은 올해 다른 양도에 이미 써서 기본공제 없이 계산했습니다.' : '기본공제는 ' + S.fmtKorean(BASIC_DEDUCTION) + '으로 계산했습니다.') + (i.acqCause === 'buy' ? '' : ' 증여나 상속을 받기 전에 산 기간까지 10년으로 쳐 주는지는 시행령이 나온 뒤 세무서에 확인하세요.')); }
    var longResGift = longRes && i.dealType === 'gift_debt' && !i.giftStranger;   // 부담부증여는 받는 사람이 특수관계인이 아니라고 고르지 않으면 가족으로 보고 250만원만 뺀다
    if (longResGift) { longRes = false; if (income > 0) notes.push('10년 이상 거주한 1세대 1주택의 기본공제 ' + S.fmtKorean(BASIC_LONG_RES) + '은 가족 같은 특수관계인에게 넘기면 받을 수 없어, 부담부증여는 ' + S.fmtKorean(BASIC_DEDUCTION) + (i.basicUsed ? '으로 보고, 올해 다른 양도에 이미 쓴 금액이라 기본공제 없이 계산했습니다' : '으로 계산했습니다') + '. 받는 사람이 특수관계인이 아니면 입력 칸에서 켜세요.'); }
    var basicCap = (longRes ? BASIC_LONG_RES : BASIC_DEDUCTION) - (i.basicUsed ? BASIC_DEDUCTION : 0);   // 다른 양도에 이미 쓴 250만원은 뺀다
    var basic = i.unregistered ? 0 : Math.min(basicCap, income);   // 미등기 양도는 기본공제도 없음
    if (longRes && income > 0) notes.push(BASIC_LONG_RES_FROM + '년 양도분부터 10년 이상 거주한 1세대 1주택(양도가액 30억원 이하)은 기본공제가 ' + S.fmtKorean(BASIC_LONG_RES) + '입니다(2026년 12월 22일 공포된 소득세법).' + (i.basicUsed ? ' 올해 다른 양도에 쓴 ' + S.fmtKorean(BASIC_DEDUCTION) + '을 빼고 ' + S.fmtKorean(BASIC_LONG_RES - BASIC_DEDUCTION) + '까지 공제했습니다.' : '') + (i.dealType === 'gift_debt' ? ' 받는 사람이 특수관계인이라면 ' : ' 특수관계인에게 팔았다면 ') + (i.basicUsed ? '이 집에서 더 뺄 기본공제가 없고' : S.fmtKorean(BASIC_DEDUCTION) + '이고') + ', 부부 공동명의는 각자 적용합니다. 그 밖의 공동소유는 지분대로 나눈다고 세무 자료에 나와 있습니다.');
    if (longRes && income > 0 && i.special !== 'none' && (temp2 || i.special !== 'temp2')) warns.push('일시적 2주택 같은 특례로 1주택이 된 경우에도 기본공제 ' + S.fmtKorean(BASIC_LONG_RES) + '을 받는지는 시행령에서 정해집니다. 받지 못하면 ' + (i.basicUsed ? '이 집에서 뺄 기본공제가 없습니다.' : '기본공제는 ' + S.fmtKorean(BASIC_DEDUCTION) + '입니다.'));
    var base = Math.max(0, income - basic);
    out.income = income; out.basic = basic; out.base = base;

    // ---- 세율 (비교과세: 해당하는 세율 중 큰 세액) ----
    var cands = [];
    if (base > 0) {
      if (i.unregistered) cands.push({ label: '미등기 양도 ' + UNREGISTERED_RATE + '%', tax: base * UNREGISTERED_RATE / 100, rate: UNREGISTERED_RATE });
      else {
        var add = heavy + ((isLand && i.nonbusiness) ? NONBUSINESS_LAND_ADD : 0);
        var p = progressive(base, add);
        cands.push({ label: '기본 누진세율 ' + p.rate + '%' + (add ? ' (가산 ' + add + '%p 포함)' : '') + ', 누진공제 ' + S.fmtWon(p.deduct) + '원', tax: p.tax, rate: p.rate });
        if (!isOverseas) {
          var sr = null;
          if (isHouse) sr = holdRate < 1 ? SHORT_HOUSE.under1 : holdRate < 2 ? SHORT_HOUSE.under2 : null;
          else if (isRight) sr = holdRate < 1 ? SHORT_RIGHT.under1 : SHORT_RIGHT.over1;
          else sr = holdRate < 1 ? SHORT_LAND.under1 : holdRate < 2 ? SHORT_LAND.under2 : null;
          if (sr) cands.push({ label: '단기 보유 세율 ' + sr + '% (보유 ' + S.fmtNum(holdRate, 1) + '년)', tax: base * sr / 100, rate: sr });
        }
      }
    }
    var chosen = cands.length ? cands.reduce(function (a, b) { return b.tax > a.tax ? b : a; }) : { label: '과세표준 0', tax: 0, rate: 0 };
    if (cands.length > 1) notes.push('두 가지 세율이 모두 해당해 세액이 큰 쪽을 적용했습니다(비교과세).');
    var computed = chosen.tax;

    // ---- 감면 ----
    var red = REDUCTIONS[i.reduction] || REDUCTIONS.none;
    var redPct = red[0] === null ? Math.min(100, i.reductionPct) : red[0];
    var redCap = REDUCTION_CAP_YEAR, moving = i.reduction === 'move60' || i.reduction === 'move', expro = EXPRO_OLD[i.reduction];
    if (expro) { if (i.saleDate.getFullYear() >= EXPRO_NEW_FROM_YEAR) redCap = EXPRO_CAP_YEAR; else redPct = expro; }
    if (i.unregistered && redPct > 0) { redPct = 0; notes.push('미등기 양도에는 비과세와 감면을 적용하지 않아(조세특례제한법 제129조) 고른 감면을 빼고 계산했습니다.'); }
    if (moving) {
      var mv = MOVE_RELIEF[i.saleDate.getFullYear()], no = !mv ? '2027년 1월 1일부터 2028년 12월 31일까지 파는 집만 대상이라' : i.kind !== 'house' || !oneHome || !exempt ? '비과세 요건을 갖춘 1세대 1주택만 대상이라'
        : (i.special !== 'none' && i.special !== 'temp2') || (temp2 && i.newAdj) ? '파는 날 세대가 그 집 한 채만 갖고 있어야 해서'
        : i.dealType === 'gift_debt' && !i.giftStranger ? '특수관계인이 아닌 사람에게 팔아야 해서' : i.resMonths < MOVE_RELIEF_MIN_RES_MONTHS || holdExempt * 12 < MOVE_RELIEF_MIN_RES_MONTHS ? '파는 집을 가진 동안 통산 5년(60개월) 이상 살아야 해서'
        : i.special === 'temp2' && i.newAdj ? '새로 산 집을 조정대상지역(지금은 모두 수도권)이라고 표시해'
        : i.special === 'temp2' && !i.newOutMetro ? '새로 산 집이 비수도권이라는 표시가 없어' : '';   // 새 집을 판 뒤에 샀어도 수도권이면 감면세액을 다시 낸다
      if (no) { redPct = 0; warns.push('수도권 → 비수도권 이주 감면은 ' + no + ' 넣지 않았습니다.' + (/표시가 없어$/.test(no) ? ' 비수도권 집이면 「신주택이 비수도권에 있음」을 켜세요. 수도권 집이면 원칙적으로 대상이 아닙니다.' : '')); }
      else { redPct = mv[i.reduction][0]; redCap = mv[i.reduction][1]; }
    }
    var reduction = Math.min(computed * redPct / 100, redCap);
    var rural = red[1] ? reduction * RURAL_ON_REDUCTION / 100 : 0;
    if (reduction > 0 && moving) {
      notes.push('수도권 → 비수도권 이주 감면 ' + redPct + '%(한 채당 한도 ' + S.fmtKorean(redCap) + ')를 적용했습니다. 부부가 함께 비수도권으로 옮겨 살아야 하고' + (i.reduction === 'move' ? ', 60세 미만은 비수도권 주택을 사서 이사해야 합니다.' : ', 60세 이상은 전세나 월세로 옮겨도 됩니다.'));
      warns.push('파는 날까지 2년 이상 이어서 살고 있고, 배우자·자녀 같은 특수관계인이 아닌 사람에게 팔고, 판 날 앞뒤 6개월 안에 이사해야 합니다. 계산기는 이 조건들을 확인하지 않습니다. 비수도권에 광역시와 경기도 인구감소지역이 어떻게 들어가는지는 시행령에서 정해집니다.');
      if (temp2) warns.push('이주 감면은 파는 날 세대가 그 집 한 채만 갖고 있어야 합니다. 이사 가려고 먼저 산 집은 시행령에서 정하는 집이면 갖고 있어도 되지만, 그 기준이 아직 나오지 않았습니다. 기준에 맞지 않으면 이 감면은 받을 수 없습니다.');
      warns.push('농어촌특별세를 면제하는 목록에 이 감면이 없어, 원칙대로 감면세액의 ' + RURAL_ON_REDUCTION + '%(' + S.fmtWon(rural) + '원)를 넣었습니다. 시행령에서 면제로 정하면 그만큼 줄어듭니다. 판 날부터 5년 안에 수도권 집을 사거나 수도권으로 돌아오면 감면받은 세금에 이자를 더해 내야 합니다.');
    } else if (reduction > 0) notes.push('감면 ' + redPct + '% 적용, 연 ' + S.fmtKorean(redCap) + ' 한도' + (red[1] ? ', 감면세액의 ' + RURAL_ON_REDUCTION + '%는 농어촌특별세.' : ' (자경농지 감면은 농어촌특별세 비과세).'));
    if (reduction > 0 && !moving) warns.push('이 계산은 한 해 한도만 봅니다. 감면에는 5년 동안 합쳐 ' + (redCap === EXPRO_CAP_YEAR ? '3억원' : '2억원') + '이라는 한도도 있어, 최근에 받은 감면이 있으면 실제 감면은 이보다 적고 세금은 더 많을 수 있습니다.');
    var determined = Math.max(0, computed - reduction);
    var local = determined * LOCAL_TAX_RATE / 100;
    var total = determined + local + rural;

    // ---- 신고기한 ----
    var due = endOfMonthPlus(i.saleDate, i.dealType === 'gift_debt' ? 3 : 2);
    out.dueLocal = endOfMonthPlus(due, LOCAL_DUE_EXTRA_MONTHS);

    out.ok = true; out.rateLabel = chosen.label; out.rate = chosen.rate; out.computed = computed; out.redPct = redPct; out.reduction = reduction;
    out.rural = rural; out.determined = determined; out.local = local; out.total = total; out.due = due;
    out.effective = gain > 0 ? total / gain * 100 : 0;
    return out;
  }

  // =================== 화면 ===================
  var last = null;
  function label(id, text) { var l = document.querySelector('label[for="' + id + '"]'); if (l && l.textContent !== text) l.textContent = text; }
  function toggleFields(i) {
    $('inherit-fields').hidden = i.acqCause !== 'inherit'; $('gift-fields').hidden = i.acqCause !== 'gift';
    $('estimated-fields').hidden = !i.useEstimated; $('giftdebt-fields').hidden = i.dealType !== 'gift_debt';
    var isHouse = i.kind === 'house' || i.kind === 'right_assoc';
    $('house-fields').hidden = !isHouse; $('assoc-fields').hidden = i.kind !== 'right_assoc'; $('land-fields').hidden = i.kind !== 'land';
    $('newhome-field').hidden = i.special !== 'temp2'; $('newout-field').hidden = i.reduction !== 'move60' && i.reduction !== 'move'; $('custom-reduction').hidden = i.reduction !== 'custom';
    // 입주권은 중과·조정대상지역 처분 기한이 없어 그 칸을 숨기고, 같은 칸의 이름을 입주권 규정에 맞춘다
    var assoc = i.kind === 'right_assoc'; $('heavy-fields').hidden = assoc; $('newadj-fields').hidden = assoc;
    label('stdSale', assoc ? '관리처분인가일 당시 기준시가' : '양도 당시 기준시가');
    label('newHomeDate', assoc ? '다른 집을 산 날' : '신주택 취득일');
    $('newhome-help').textContent = assoc ? '이 날부터 3년 안에 입주권을 팔아야 비과세입니다. 분양권이나 입주권으로 받은 집이면 완공된 날을 넣으세요' : '종전주택 취득 1년 후 취득, 신주택 취득 후 3년 내 양도(두 집 모두 조정대상지역이면 2년)';
    $('special').querySelector('option[value="temp2"]').textContent = assoc ? '입주권 말고 집 1채 더 있음' : '일시적 2주택';
  }
  function render(i) {
    toggleFields(i);
    var r = calc(i);
    S.setText('rules-date', RULES_DATE); S.setText('suspend-date', HEAVY_SUSPENDED_UNTIL);
    if (!r.ok) {
      S.setText('out-total', '0'); S.setText('sticky-monthly', '0원'); S.setText('out-note', r.reason);
      ['out-tax', 'out-local', 'out-gain', 'out-base'].forEach(function (id) { S.setText(id, '0'); });
      $('detail-body').innerHTML = ''; $('judge-list').innerHTML = ''; last = { i: i, r: r }; return;
    }
    S.setText('out-total', S.fmtWon(r.total)); S.setText('sticky-monthly', S.fmtWon(r.total) + '원');
    S.setText('out-tax', S.fmtWon(r.determined)); S.setText('out-local', S.fmtWon(r.local)); S.setText('out-gain', S.fmtWon(r.gain)); S.setText('out-base', S.fmtWon(r.base));
    var rows = [
      ['양도가액', r.salePrice], ['취득가액', -r.acqPrice], ['필요경비', -r.expenses], ['양도차익', r.gain, true],
      [r.exempt && r.taxableGain < r.gain ? '과세대상 양도차익 (비과세 안분 후)' : '과세대상 양도차익', r.taxableGain],
      ['장기보유특별공제 ' + r.ltdTable + (r.ltdRate ? ' ' + r.ltdRate + '%' : ''), -r.ltdAmount], ['양도소득금액', r.income, true],
      ['기본공제', -r.basic], ['과세표준', r.base, true], ['산출세액 · ' + r.rateLabel, r.computed],
      ['감면세액' + (r.redPct ? ' (' + r.redPct + '%)' : ''), -r.reduction], ['결정 양도소득세', r.determined, true],
      ['지방소득세 (' + LOCAL_TAX_RATE + '%)', r.local], ['농어촌특별세', r.rural], ['총 납부세액', r.total, true]
    ];
    $('detail-body').innerHTML = rows.map(function (x) {
      var v = x[1], neg = v < 0; return '<tr' + (x[2] ? ' class="total"' : '') + '><th scope="row">' + x[0] + '</th><td>' + (neg ? '−' : '') + S.fmtWon(Math.abs(v)) + '원</td></tr>';
    }).join('');
    var judges = [];
    if (r.exemptReason) judges.push(['비과세', r.exemptReason]);
    if (r.heavyNote) judges.push(['중과', r.heavyNote]);
    judges.push(['보유기간', '세율 판정 ' + S.fmtNum(r.holdRate, 1) + '년 · 공제 ' + S.fmtNum(r.holdLtd, 1) + '년 · 비과세 ' + S.fmtNum(r.holdExempt, 1) + '년' + (i.resMonths ? ' · 거주 ' + S.fmtNum(i.resMonths / 12, 1) + '년' : '')]);
    judges.push(['세율', r.rateLabel]);
    judges.push(['신고기한', '예정신고 ' + S.fmtDate(r.due) + ' (양도일이 속한 달 말일부터 ' + (i.dealType === 'gift_debt' ? '3' : '2') + '개월). 지방소득세는 위택스에 따로 신고하고 ' + S.fmtDate(r.dueLocal) + '까지입니다.']);
    r.notes.forEach(function (n) { judges.push(['참고', n]); });
    r.warns.forEach(function (w) { judges.push(['확인 필요', w]); });
    $('judge-list').innerHTML = judges.map(function (j) { return '<li><p class="t">' + j[0] + '</p><p class="d">' + j[1] + '</p></li>'; }).join('');
    S.setText('out-note', r.gain <= 0 ? '양도차익이 없어 낼 양도소득세가 없습니다. 세금이 없어도 신고 대상인지 홈택스에서 확인하세요.'
      : r.exempt && r.taxableGain > 0 && r.base === 0 ? (i.dealType === 'gift_debt' ? '집 전체 가액이 12억원을 넘어 일부는' : '양도가액 12억원을 넘는 부분은') + ' 과세 대상이지만 공제를 빼면 과세표준이 0원이라 낼 세금이 없습니다. 비과세와 달리 예정신고 대상일 수 있으니 홈택스에서 확인하세요.'
      : r.total === 0 && r.exempt ? '비과세로 납부할 양도소득세가 없습니다. 비과세라도 신고 의무가 있는 경우(고가주택 등)가 있으니 홈택스에서 확인하세요.'
      : '양도차익 ' + S.fmtKorean(r.gain) + ' 중 과세표준 ' + S.fmtKorean(r.base) + '에 ' + r.rate + '%를 적용했습니다. 실효세율 ' + S.fmtPct(r.effective) + '%. 참고용 추정이며 최종 확인은 홈택스 모의계산과 세무사 상담을 기준으로 하세요.');
    last = { i: i, r: r };
  }

  S.ready(function () {
    $('saleDate').value = S.fmtDate(S.today());
    // 유예 스위치 기본값: 양도일이 마지막 확인된 유예 종료일 이전이면 켬. 양도일이 바뀌면 다시 맞추고, 사용자가 직접 바꾼 뒤에는 그대로 둔다.
    // 공유 링크·저장된 값을 채우기(wireCalc) 전에 정한다. 뒤에 두면 유예를 끈 링크가 켜진 채 열려 세금이 달라졌다(2026-12-22)
    var touched = false;
    function syncSuspend() { if (touched) return; var d = S.parseDate($('saleDate').value); $('heavySuspended').checked = !!(d && d <= S.parseDate(HEAVY_SUSPENDED_UNTIL)); }
    syncSuspend();
    var recalc = S.wireCalc({
      key: 'capital-gains-tax',
      recalc: function () { render(readInput()); },
      onApply: function () { toggleFields(readInput()); },
      share: function () {
        var r = last.r; if (!r.ok) return { title: '양도세 계산', text: '입력을 완성하세요' };
        return { title: '양도소득세 계산 결과', text: '[양도세 추정] 양도 ' + S.fmtKorean(r.salePrice) + ' · 취득 ' + S.fmtKorean(r.acqPrice) + ' · 차익 ' + S.fmtKorean(r.gain) + '\n' + (r.exempt && r.taxableGain === 0 ? '1세대 1주택 비과세' : '양도세 ' + S.fmtWon(r.determined) + '원 + 지방소득세 ' + S.fmtWon(r.local) + '원' + (r.rural ? ' + 농어촌특별세 ' + S.fmtWon(r.rural) + '원' : '') + ' = ' + S.fmtWon(r.total) + '원 (참고용)') };
      },
      card: function () {
        var r = last.r; if (!r.ok) return { file: 'capital-gains-tax', title: '양도소득세 계산기', kicker: '입력을 완성하세요', big: '0', unit: '원', rows: [] };
        return { file: 'capital-gains-tax-result', title: '양도소득세 계산기', kicker: '예상 총 납부세액 (양도세 + 지방소득세' + (r.rural ? ' + 농특세' : '') + ')', big: S.fmtWon(r.total), unit: '원',
          rows: [['양도차익', S.fmtWon(r.gain) + '원'], ['장기보유특별공제', S.fmtWon(r.ltdAmount) + '원 (' + r.ltdRate + '%)'], ['과세표준', S.fmtWon(r.base) + '원'], ['적용 세율', r.rate + '%'], ['결정 양도소득세', S.fmtWon(r.determined) + '원'], ['지방소득세', S.fmtWon(r.local) + '원']].concat(r.rural ? [['농어촌특별세', S.fmtWon(r.rural) + '원']] : []),
          note: RULES_DATE + '. 참고용 추정이며 최종 확인은 홈택스 모의계산과 세무사 상담을 기준으로 하세요.' };
      }
    });
    $('heavySuspended').addEventListener('change', function () { touched = true; });
    $('saleDate').addEventListener('change', function () { syncSuspend(); recalc(); });
    $('hometax-link').href = HOMETAX_URL;
  });
})();
