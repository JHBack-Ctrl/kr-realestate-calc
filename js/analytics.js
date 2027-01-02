/* 방문 통계 — ID를 비우면 그 도구는 아무것도 로드하지 않는다.
   GA4: analytics.google.com 의 측정 ID (G-로 시작)
   네이버 애널리틱스: analytics.naver.com 사이트정보의 발급ID
   ID를 바꾸거나 도구를 더하면 privacy.html 6-1 항목도 함께 갱신할 것. */
(function () {
  var GA_ID = 'G-H6LHC9GYQH';
  var NAVER_ID = '1c5c9c6d95dc2d0';
  if (location.protocol === 'file:') return;   // 로컬에서 열었을 때는 집계하지 않는다
  // 두 도구 모두 주소를 통째로 보낸다. js/common.js가 공유 링크의 입력값을 주소에서 지우지 못했으면 아예 싣지 않는다 (2026-12)
  if (!window.Site || window.Site.noStats) return;
  // 우리 주소(구글 번역 화면 포함)에서만 집계. 사이트를 통째로 복제한 곳의 방문이 우리 통계에 섞이지 않게 (2026-12)
  if (location.hostname.indexOf('xn--989anm2s84p8on6teba611m') === -1) return;
  // 없어진 일정 파일(cal/<공고 번호>-<줄의 표>.ics)을 열면 안내 쪽(404)이 그 주소에서 나온다. 고른 공고가 통계에 남지 않게 세지 않는다 (2027-01)
  if (location.pathname.indexOf('/cal/') === 0) return;
  if (GA_ID) {
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.appendChild(s);
    window.dataLayer = window.dataLayer || []; function gtag() { dataLayer.push(arguments); } window.gtag = gtag;
    gtag('js', new Date()); gtag('config', GA_ID, { anonymize_ip: true });
  }
  if (NAVER_ID) {
    // 네이버가 발급한 스니펫과 같은 형태 (wcs.pstatic.net, wcs_add.wa 설정 후 wcs_do)
    window.wcs_add = window.wcs_add || {};
    window.wcs_add.wa = NAVER_ID;
    var n = document.createElement('script'); n.async = true; n.src = 'https://wcs.pstatic.net/wcslog.js';
    n.onload = function () { if (window.wcs_do) window.wcs_do(); };
    document.head.appendChild(n);
  }
})();
