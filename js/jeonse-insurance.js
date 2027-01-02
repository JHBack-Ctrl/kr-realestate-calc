/* 전세보증금 반환보증 가입 자가진단 — HUG 전세보증금반환보증 기준을 상수로 두고 요건별로 판정 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;

  // =================== 상수 (기준일 표시) ===================
  var RULES_DATE = '2026년 기준 HUG 전세보증금반환보증 안내';
  var DEPOSIT_CAP = { metro: 700000000, other: 500000000 }; // 보증금 한도: 수도권 7억, 그 외 5억
  var LTV_CAP = 90;            // 담보인정비율: 보증금 + 선순위채권 ≤ 주택가격 × 90%. 이 금액을 HUG는 주택가액이라고 부른다
  // 아래 두 비율은 주택가액(집값의 90%)에 곱한다. 그래서 집값으로는 54%와 72%.
  // HUG 상품 안내의 문구는 「주택가격의 60%」·「주택가격의 80%」이지만 예시는 1억원 집에 5,500만원을 60% 초과로 본다. 그 사이(54~60%, 72~80%)는 「확인」으로 둔다
  var SENIOR_CAP = 60;         // 선순위채권(근저당)
  var MULTI_CAP = 80;          // 단독·다중·다가구: 선순위채권 + 다른 세입자 보증금. 근저당만은 60% 그대로
  var MIN_TERM_MONTHS = 12;    // 계약기간 1년 이상
  var APPLY_BEFORE_HALF = true; // 계약기간 1/2 경과 전 신청
  var HUG_URL = 'https://www.khug.or.kr';

  // 앞선 빚이 없을 때 이 집값으로 가입되는 보증금. 「공시가격 불러오기」(js/gong-load.js)도 이 식을 쓴다
  S.hugMax = function (region, price) { return Math.min(DEPOSIT_CAP[region] || DEPOSIT_CAP.other, price * LTV_CAP / 100); };

  function readInput() {
    return { region: $('region').value, price: S.parseMoney($('price').value), deposit: S.parseMoney($('deposit').value), senior: S.parseMoney($('senior').value), multi: S.parseMoney($('multi').value),
      term: Math.floor(S.parseNonNegative($('term').value)) || 0, elapsed: Math.floor(S.parseNonNegative($('elapsed').value)) || 0,
      registered: $('registered').checked, broker: $('broker').checked, seizure: $('seizure').checked, owner: $('owner').checked };
  }
  var last = null;
  function rank(it) { return it.ok === false ? 0 : (it.ok === null ? 1 : 2); }   // 저장 이미지는 여섯 줄이라 미충족·확인 항목부터

  function render(i) {
    var items = [], fail = 0, warn = 0;
    function add(ok, name, desc) { items.push({ ok: ok, name: name, desc: desc }); if (ok === false) fail++; if (ok === null) warn++; }
    var cap = DEPOSIT_CAP[i.region] || DEPOSIT_CAP.other;
    var ready = i.price > 0 && i.deposit > 0;   // 주택가격과 보증금을 넣기 전에는 켜지 않은 항목을 「미충족」으로 세지 않는다
    add(i.deposit > 0 ? i.deposit <= cap : null, '보증금 한도 ' + S.fmtKorean(cap) + ' 이하', i.deposit > 0 ? '보증금 ' + S.fmtKorean(i.deposit) : '보증금을 입력하세요');
    var seniorAll = i.senior + i.multi;
    var byPrice = i.price > 0 ? Math.max(0, i.price * LTV_CAP / 100 - seniorAll) : 0, worth = i.price * LTV_CAP / 100;   // 주택가액
    function within(sum, pct) { return sum <= worth * pct / 100 ? true : (sum <= i.price * pct / 100 ? null : false); }
    function limit(pct) { return '집값의 ' + LTV_CAP * pct / 100 + '%인 ' + S.fmtKorean(worth * pct / 100); }
    var seniorOk = within(i.senior, SENIOR_CAP), multiOk = i.multi > 0 ? within(seniorAll, MULTI_CAP) : true, between = i.price > 0 && (seniorOk === null || multiOk === null);
    var maxDeposit = seniorOk === false || multiOk === false ? 0 : Math.min(cap, byPrice);   // 가능 보증금은 집값 기준과 지역 한도(7억·5억) 가운데 낮은 쪽. 선순위 한도를 넘으면 보증금을 낮춰도 안 되니 0
    add(i.price > 0 && i.deposit > 0 ? i.deposit + seniorAll <= i.price * LTV_CAP / 100 : null, '보증금 + 선순위채권이 주택가격의 ' + LTV_CAP + '% 이내', i.price > 0 ? '이 기준의 보증금 상한 약 ' + S.fmtWon(byPrice) + '원 (주택가격 ' + S.fmtKorean(i.price) + ' × ' + LTV_CAP + '% − 선순위 ' + S.fmtKorean(seniorAll) + ')' : '주택가격을 입력하세요');
    function ask(pct) { return '. 주택가격의 ' + pct + '% 안이지만 주택가액의 ' + pct + '%는 넘어 HUG에 물어봐야 합니다'; }
    add(i.price > 0 ? seniorOk : null, '선순위 근저당이 주택가액(집값의 ' + LTV_CAP + '%)의 ' + SENIOR_CAP + '% 이내', i.price > 0 ? '근저당 ' + S.fmtKorean(i.senior) + ', 한도 ' + limit(SENIOR_CAP) + (seniorOk === null ? ask(SENIOR_CAP) : '') : '주택가격을 입력하세요');
    if (i.multi > 0) add(i.price > 0 ? multiOk : null, '근저당 + 다른 세입자 보증금이 주택가액의 ' + MULTI_CAP + '% 이내', i.price > 0 ? '합해서 ' + S.fmtKorean(seniorAll) + ', 한도 ' + limit(MULTI_CAP) + (multiOk === null ? ask(MULTI_CAP) : '') + '. HUG는 나보다 늦은 세입자와 빈방의 최우선변제금도 더하니 실제 합계는 이보다 클 수 있습니다' : '주택가격을 입력하세요');
    add(i.term > 0 ? i.term >= MIN_TERM_MONTHS : null, '계약기간 ' + MIN_TERM_MONTHS / 12 + '년 이상', i.term > 0 ? i.term + '개월' : '계약기간을 입력하세요');
    add(i.term > 0 ? i.elapsed * 2 < i.term : null, '계약기간 절반이 지나기 전 신청', i.term > 0 ? '경과 ' + i.elapsed + '개월 / 계약 ' + i.term + '개월 (절반 ' + (i.term / 2) + '개월)' : '계약기간을 입력하세요');
    add(i.registered ? true : (ready ? false : null), '전입신고와 확정일자(또는 임대차신고)', i.registered ? '마쳤거나 잔금일에 할 것으로 보고 판정했습니다. 신청할 때는 모두 마친 상태여야 합니다' : '잔금을 내고 입주하면 바로 하세요. 그 집에 살면서 둘 다 갖춰야 신청할 수 있습니다');
    add(i.broker ? true : (ready ? false : null), '공인중개사가 날인한 계약서', i.broker ? '충족' : '공인중개사를 통해 맺은 계약서여야 합니다. 갱신 계약은 처음 계약을 공인중개사를 통해 맺었고 그 계약서가 있으면 되니 위 스위치를 켜세요');
    add(i.seizure ? false : true, '등기부에 압류·가압류·가처분·가등기·경매 없음', i.seizure ? '권리침해가 있으면 가입할 수 없습니다' : '없다고 보고 판정했습니다. 등기부 갑구에서 직접 확인하세요');
    add(i.owner ? false : true, '임대인이 보증금지 대상·보증금 미반환 등록자 아님', i.owner ? 'HUG 보증금지 대상이거나 보증금 미반환 임대인으로 등록돼 있으면 가입할 수 없습니다' : '아니라고 보고 판정했습니다. 안심전세 앱에서 임대인을 조회해 보세요');
    // 주택가격·보증금을 넣기 전에는 판정하지 않는다(빈 화면에 '가입 어려움'이 뜨던 것)
    var verdict = !ready ? '—' : fail > 0 ? '가입 어려움' : (warn > 0 ? '확인 필요' : '가입 가능성 높음');
    S.setText('out-big', verdict); S.setText('sticky-monthly', verdict);
    S.setText('out-max', S.fmtWon(maxDeposit)); S.setText('out-fail', String(fail)); S.setText('out-warn', String(warn));
    var ul = $('judge-list'); ul.innerHTML = '';
    items.forEach(function (it) {
      var li = document.createElement('li');
      var mark = it.ok === true ? '<span class="ok-mark">충족</span>' : (it.ok === false ? '<span class="bad-mark">미충족</span>' : '<span class="warn-mark">확인</span>');
      li.innerHTML = '<p class="t">' + mark + ' ' + it.name + '</p><p class="d">' + it.desc + '</p>';
      ul.appendChild(li);
    });
    var over = i.price > 0 && (seniorOk === false || multiOk === false), tooBig = i.deposit > cap || (ready && i.deposit + seniorAll > worth);
    var askNote = '선순위 비율이 HUG에 물어봐야 하는 구간에 있습니다. 가능 보증금 상한은 HUG가 이 선순위를 받아 줄 때의 금액입니다.';
    var failNote = over ? ' 선순위가 한도를 넘어 보증금을 낮춰도 가입이 어렵습니다. 근저당 때문이라면 잔금일에 갚고 말소하는 조건을 계약 특약에 넣는 방법이 있습니다.'
      : (!tooBig ? ' 아래 「미충족」 항목을 보세요.' : i.senior > 0 && i.deposit <= cap && i.deposit + i.multi <= worth ? ' 보증금을 낮추거나 선순위 채권을 말소하는 조건을 계약 특약에 넣는 방법이 있습니다.' : ' 보증금이 가능 상한보다 큽니다.') + (between ? ' ' + askNote : '');
    S.setText('out-note', fail > 0 ? '미충족 항목이 ' + fail + '개 있습니다.' + failNote : (warn > 0 ? (between ? askNote + ' 아래 「확인」 항목을 보세요.' : '입력하지 않은 항목이 있습니다. 모두 채우면 판정이 정확해집니다.') : '기본 요건은 갖춘 것으로 보입니다. 실제 심사는 HUG·SGI·HF 상품별로 다르니 신청 전 확인하세요.'));
    S.setText('rules-date', RULES_DATE);
    last = { i: i, items: items, verdict: verdict, maxDeposit: maxDeposit, fail: fail, warn: warn, between: between && !over };
  }

  S.ready(function () {
    var link = $('hug-link'); if (link) link.href = HUG_URL;
    S.wireCalc({
      key: 'jeonse-insurance',
      recalc: function () { render(readInput()); },
      preset: function (name) {
        ['registered', 'broker', 'seizure', 'owner'].forEach(function (k) { $(k).checked = false; }); S.setMoney('multi', 0);
        if (name === 'clear') { ['price', 'deposit', 'senior', 'multi'].forEach(function (k) { S.setMoney(k, 0); }); $('term').value = ''; $('elapsed').value = ''; return; }
        S.setMoney('price', 500000000); S.setMoney('deposit', name === 'risky' ? 430000000 : 350000000); S.setMoney('senior', name === 'risky' ? 100000000 : 0); $('term').value = 24; $('elapsed').value = 1; $('registered').checked = true; $('broker').checked = true;
      },
      share: function () { return { title: '전세보증보험 자가진단', text: '[전세보증보험 자가진단] ' + last.verdict + ' · 가능 보증금 상한 약 ' + S.fmtWon(last.maxDeposit) + '원 · 미충족 ' + last.fail + '개' + (last.between ? ' · 선순위 비율은 HUG 확인 필요' : '') }; },
      card: function () {
        return { file: 'jeonse-insurance-result', title: '전세보증보험 자가진단', kicker: '가입 가능 여부 (참고)', big: last.verdict, unit: '',
          rows: last.items.slice().sort(function (a, b) { return rank(a) - rank(b); }).slice(0, 6).map(function (it) { return [it.name, it.ok === true ? '충족' : (it.ok === false ? '미충족' : '확인 필요')]; }),
          note: RULES_DATE + '. 실제 가입 여부는 보증기관 심사로 정해집니다.' };
      }
    });
  });
})();
