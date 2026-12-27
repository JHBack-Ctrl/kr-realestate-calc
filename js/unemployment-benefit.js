/* 실업급여(구직급여) 계산기 — 평균임금 60%에 상·하한, 나이·가입기간별 받는 날수 */
(function () {
  'use strict';
  var S = window.Site, $ = S.$;

  // ---- 상수 (고용보험법·시행령. 개정 시 이 블록만 수정) ----
  // 상한과 최저임금은 신청한 날이 아니라 퇴직한 날(마지막 근무일)이 속한 해의 값을 쓴다. 해가 바뀌면 RULES에 한 줄 더하고 YEAR와 RULES_DATE의 연도를 고칠 것
  var RULES_DATE = '2027년에 퇴직한 사람 기준 (2027-01 확인)';
  var YEAR = 2027;                // 퇴직일을 비웠을 때 쓰는 해
  var RULES = {                   // MIN_WAGE 최저임금(시간당), DAILY_MAX 1일 상한액
    2026: { MIN_WAGE: 10320, DAILY_MAX: 68100 },
    2027: { MIN_WAGE: 10700, DAILY_MAX: 68100 }   // 상한을 약 70,568원으로 올리는 시행령은 2026-12-27 현재 공포 전. 공포되면 DAILY_MAX를 고칠 것
  };
  var FIRST_YEAR = 2026;          // RULES에서 가장 앞선 해. 그보다 먼저 퇴직했으면 이 해의 값으로 계산하고 화면에 알린다
  var FLOOR_RATE = 80;            // 하한액 = 최저임금 × 80% × 1일 소정근로시간
  var BENEFIT_RATE = 60;          // 구직급여 = 평균임금 × 60%
  var DEFAULT_DAYS3 = 91;         // 퇴직일을 비웠을 때 3개월 일수
  // 소정급여일수 [가입기간 1년 미만, 1~3년, 3~5년, 5~10년, 10년 이상]
  var DAYS = { under50: [120, 150, 180, 210, 240], over50: [120, 180, 210, 240, 270] };

  function won(n) { return Math.floor(n + 1e-6); }   // 원 미만 버림(부동소수 오차 보정)
  function days3(leave) {   // 퇴직일(마지막 근무일)까지 3개월 일수
    if (!leave) return DEFAULT_DAYS3;
    var next = new Date(leave.getTime()); next.setDate(next.getDate() + 1);
    return S.daysBetween(S.shiftMonths(next, -3), next);
  }
  function ruleYear(leave) { return leave ? Math.max(FIRST_YEAR, Math.min(YEAR, leave.getFullYear())) : YEAR; }
  function rulesDate(year) { return RULES_DATE.replace(String(YEAR), String(year)); }
  function calc(i) {
    var d3 = days3(i.leave), year = ruleYear(i.leave), max = RULES[year].DAILY_MAX;
    var avg = d3 > 0 ? i.wage * 3 / d3 : 0;
    var raw = won(avg * BENEFIT_RATE / 100);
    var floor = won(RULES[year].MIN_WAGE * FLOOR_RATE / 100 * i.hours);
    // 하한이 상한보다 높으면(2027년 하루 8시간) 월급과 관계없이 하한을 받는다
    var daily = Math.max(floor, Math.min(raw, max)), kind = floor >= max || raw < floor ? '하한액' : raw > max ? '상한액' : '평균임금의 60%';
    var days = (DAYS[i.age] || DAYS.under50)[i.years] || 0;
    return { year: year, d3: d3, avg: avg, raw: raw, floor: floor, max: max, daily: daily, kind: kind, days: days, total: daily * days, monthly: daily * 30 };
  }
  function radio(name) { var el = document.querySelector('input[name="' + name + '"]:checked'); return el ? el.value : ''; }
  function readInput() {
    return { wage: S.parseMoney($('wage').value), hours: Math.min(8, S.parseNonNegative($('hours').value)) || 8, leave: S.parseDate($('leave').value),
      age: radio('age') || 'under50', years: parseInt($('years').value, 10) || 0 };
  }
  function yearNote(leave) {   // 상·하한을 넣어 두지 않은 해에 퇴직한 경우
    var y = leave ? leave.getFullYear() : YEAR;
    return y < FIRST_YEAR ? FIRST_YEAR + '년보다 먼저 퇴직해 상·하한은 ' + FIRST_YEAR + '년 값으로 계산했습니다. ' : y > YEAR ? y + '년 상·하한이 아직 없어 ' + YEAR + '년 값으로 계산했습니다. ' : '';
  }
  var last = null;
  function render(i) {
    var r = calc(i), has = i.wage > 0;
    S.setText('out-total', S.fmtWon(has ? r.total : 0)); S.setText('sticky-monthly', has ? S.fmtWon(r.total) + '원' : '—');
    S.setText('out-daily', S.fmtWon(has ? r.daily : 0)); S.setText('out-days', r.days); S.setText('out-month', S.fmtWon(has ? r.monthly : 0));
    S.setText('out-d3', r.d3); S.setText('out-avg', S.fmtWon(won(r.avg))); S.setText('out-raw', S.fmtWon(r.raw)); S.setText('out-floor', S.fmtWon(r.floor));
    S.setText('out-max', S.fmtWon(r.max)); S.setText('out-kind', has ? r.kind : '—'); S.setText('out-days2', r.days);
    S.setText('rules-date', rulesDate(r.year));
    S.setText('out-note', !has ? '퇴직 전 월 임금을 입력하면 바로 계산됩니다.' :
      '1일 평균임금 ' + S.fmtWon(won(r.avg)) + '원의 60%는 ' + S.fmtWon(r.raw) + '원' + (r.kind === '상한액' ? '이라 상한 ' + S.fmtWon(r.max) + '원' : r.kind !== '하한액' ? '이라 그 금액' :
        (r.raw < r.floor ? '이라 하한 ' : '이지만, 상한 ' + S.fmtWon(r.max) + '원보다 하한이 높아 하한 ') + S.fmtWon(r.floor) + '원') +
      '을 하루치로 ' + r.days + '일 동안 받습니다. ' + yearNote(i.leave) + '비자발적 퇴사이고 퇴직 전 18개월 동안 고용보험 가입일수가 180일 이상이어야 하며, 실업 인정을 받은 날만큼 나옵니다. 참고용 추정입니다.');
    last = { i: i, r: r };
  }
  S.ready(function () {
    S.wireCalc({
      key: 'unemployment-benefit',
      recalc: function () { render(readInput()); },
      preset: function (name) {
        if (name === 'clear') { $('wage').value = ''; $('leave').value = ''; return; }
        var p = { w250: [2500000, 'under50', 1], w300: [3000000, 'under50', 2], w400: [4000000, 'over50', 4] }[name]; if (!p) return;
        S.setMoney('wage', p[0]); $('hours').value = '8'; $('leave').value = '';
        document.querySelector('input[name="age"][value="' + p[1] + '"]').checked = true; $('years').value = String(p[2]);
      },
      share: function () { return { title: '실업급여 계산 결과', text: '[실업급여 추정] 월 임금 ' + S.fmtKorean(last.i.wage) + '\n하루 ' + S.fmtWon(last.r.daily) + '원 × ' + last.r.days + '일 = ' + S.fmtWon(last.r.total) + '원 (참고용)' }; },
      card: function () {
        var r = last.r;
        return { file: 'unemployment-benefit-result', title: '실업급여 계산기', kicker: '월 임금 ' + S.fmtKorean(last.i.wage) + ' · 총 예상 수급액', big: S.fmtWon(r.total), unit: '원',
          rows: [['1일 평균임금', S.fmtWon(won(r.avg)) + '원'], ['1일 구직급여 (' + r.kind + ')', S.fmtWon(r.daily) + '원'], ['받는 기간', r.days + '일'], ['30일 기준', S.fmtWon(r.monthly) + '원']],
          note: rulesDate(r.year) + '. 참고용 추정이며 실제 금액은 고용센터 결정에 따릅니다.' };
      }
    });
  });
})();
