/* 공통 유틸: 숫자 파싱/포맷, 금액 입력 콤마, 토스트, 공유, 이미지 저장, 최근 계산 기억, 테마, 내비 */
(function (global) {
  'use strict';

  var STORAGE_PREFIX = 'jipcalc:';
  var REMEMBER_KEY = STORAGE_PREFIX + 'remember';   // "1"이면 최근 계산 기억 켜짐
  var THEME_KEY = STORAGE_PREFIX + 'theme';         // "light" | "dark" | 없음(자동)
  // 한글 도메인은 location.host 가 퓨니코드(xn--...)로 나오므로 사람이 보는 문구에는 이 값을 쓴다
  var SITE_HOST = '전국부동산계산기.com';
  // 퓨니코드 주소는 한글로 보여준다. host가 비는 경우(file://로 연 경우)에도 사이트 주소가 나와야 한다.
  function displayHost() { return (!location.host || /^xn--/.test(location.hostname)) ? SITE_HOST : location.host; }

  function $(id) { return document.getElementById(id); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  // ---- 안전한 로컬 저장소 (프라이빗 모드 등에서 예외 방지) ----
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* 무시 */ } }

  // ---- 숫자 ----
  // 「7억」, 「5억 2000만」, 「3천5백만」, 「1.5억」처럼 단위를 붙여 쓴 금액도 읽는다(2027-01-01). 「5억 2천」처럼 억 뒤에 만을 빼고 부르는 말은 5억 2,000만원으로 본다
  var HAN = /[ㄱ-ㅎㅏ-ㅣ가-힣]/, HAN_NUM = { '일': 1, '이': 2, '삼': 3, '사': 4, '오': 5, '육': 6, '칠': 7, '팔': 8, '구': 9 };
  // 「1억 2,000원」처럼 끝에 「원」까지 적었으면 줄인 말이 아니므로 적힌 그대로 읽는다
  function parseUnits(s) {
    var exact = /원\s*$/.test(s);
    s = s.replace(/[일이삼사오육칠팔구]/g, function (c) { return HAN_NUM[c]; }).replace(/[^\d.조억만천백십]/g, '');
    function part(t) {   // 만보다 작은 마디: 「3천5백」, 「2000」, 「1.5」
      var sum = 0, rest = t.replace(/(\d*\.?\d*)([천백십])/g, function (m, n, u) { sum += (n === '' ? 1 : parseFloat(n) || 0) * { '천': 1000, '백': 100, '십': 10 }[u]; return ''; });
      return sum + (parseFloat(rest) || 0);
    }
    var total = 0, big = false, man = false;
    [['조', 1e12], ['억', 1e8], ['만', 1e4]].forEach(function (u) {
      var i = s.indexOf(u[0]); if (i < 0) return;
      total += part(s.slice(0, i)) * u[1]; s = s.slice(i + 1);
      if (u[0] === '만') man = true; else big = true;
    });
    var tail = part(s);
    return Math.round(total + (big && !man && !exact && tail < 10000 ? tail * 10000 : tail));
  }
  function parseMoney(str) {
    var raw = String(str == null ? '' : str), digits;
    if (/[조억만천백십]/.test(raw)) { var u = parseUnits(raw); return isFinite(u) && u <= 9e15 ? u : 0; }
    digits = raw.replace(/^([^.]*)\.\d{0,2}$/, '$1').replace(/[^\d]/g, '');   // 단위 없이 「1.5」면 1원(점을 지워 15가 되지 않게)
    if (!digits) return 0;
    var n = parseInt(digits, 10);
    return isFinite(n) ? n : 0;
  }
  function parseNonNegative(str) {
    var n = parseFloat(String(str == null ? '' : str).replace(/,/g, ''));
    if (!isFinite(n) || n < 0) return 0;
    return n;
  }
  function parseNumber(str) { // 음수 허용
    var n = parseFloat(String(str == null ? '' : str).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  }
  function fmtWon(n) { return Math.round(n || 0).toLocaleString('ko-KR'); }
  function fmtRate(r) { return (Math.round((r || 0) * 100) / 100).toString(); }
  function fmtPct(r) { return (Math.round((r || 0) * 100) / 100).toFixed(2); }
  function fmtNum(n, d) { var p = Math.pow(10, d == null ? 2 : d); return (Math.round((n || 0) * p) / p).toLocaleString('ko-KR', { maximumFractionDigits: d == null ? 2 : d }); }
  function fmtKorean(n) {
    n = Math.round(n || 0);
    var neg = n < 0; n = Math.abs(n);
    if (n < 10000) return (neg ? '−' : '') + fmtWon(n) + '원';
    var eok = Math.floor(n / 100000000);
    var man = Math.floor((n % 100000000) / 10000);
    var won = n % 10000;
    var parts = [];
    if (eok) parts.push(fmtWon(eok) + '억');
    if (man) parts.push(fmtWon(man) + '만');
    if (won && !eok) parts.push(fmtWon(won));
    return (neg ? '−' : '') + parts.join(' ') + '원';
  }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; }

  // ---- 금액 입력 콤마 ----
  // 한글이 섞여 있으면 넣는 동안은 그대로 두고(글자를 짜 맞추는 중에 고치면 깨진다) 칸을 떠날 때(done) 숫자로 바꾼다
  function formatMoneyField(el, done) {
    var raw = el.value;
    if (raw === '' || (!done && (HAN.test(raw) || /^[\d,]*\.\d*$/.test(raw)))) return;   // 「1.5억」을 치는 중의 점도 남겨 둔다
    var n = parseMoney(raw);
    var formatted = n.toLocaleString('ko-KR');
    if (el.value !== formatted) {
      el.value = formatted;
      try { el.setSelectionRange(formatted.length, formatted.length); } catch (e) { /* 미지원 */ }
    }
  }
  function bindMoneyInputs(root, onChange) {
    $$('input[data-money]', root).forEach(function (el) {
      el.addEventListener('input', function (e) { formatMoneyField(el, e.inputType === 'insertFromPaste'); if (onChange) onChange(); });
      el.addEventListener('change', function () { formatMoneyField(el, true); });
      el.addEventListener('blur', function () { formatMoneyField(el, true); });
    });
    $$('.add-row', root).forEach(function (row) {   // 금액 더하기 단추(site_core.add_buttons)
      var el = row.parentNode.querySelector('input[data-add]');
      row.addEventListener('mousedown', function (e) { e.preventDefault(); });   // 입력칸에 있던 초점을 뺏지 않는다. 자판이 내려가며 단추가 밀리면 다른 것을 누르게 된다
      row.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b || !el) return;
        var n = +b.getAttribute('data-n');
        el.value = n ? Math.min(parseMoney(el.value) + n, 9e15).toLocaleString('ko-KR') : '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  }
  function setMoney(id, n) { var el = $(id); if (el) el.value = n ? Number(n).toLocaleString('ko-KR') : (n === 0 ? '0' : ''); }
  // 금액 칸 아래에 「3억 2,000만원」처럼 읽기 쉬운 단위를 붙인다. 계산기 폼 안의 금액 칸만, 1만원 이상일 때만
  // 금액 읽기(「3억 5,000만원」)는 라벨 줄 오른쪽에 둔다(2026-12-20). 입력칸 아래에 줄로 붙이면 첫 숫자를 넣는 순간 아래 칸이 밀렸다.
  // 라벨과 같은 줄에 자리가 없으면(긴 라벨) 라벨 아래로 내려간다. 라벨이 칸 바로 아래에 없는 칸은 예전처럼 입력칸 아래에 붙인다
  function updateMoneyHints() {
    $$('#calc-form input[data-money]').forEach(function (el) {
      var hint = el._hint;
      if (!hint) {
        var field = el.closest('.field'), label = field && el.id ? field.querySelector('label[for="' + el.id + '"]') : null;
        hint = document.createElement('span'); hint.className = 'money-hint'; hint.setAttribute('aria-hidden', 'true');
        if (label && label.parentNode === field) {
          var row = document.createElement('div'); row.className = 'label-row';
          field.insertBefore(row, label); row.appendChild(label); row.appendChild(hint);
        } else {
          var wrap = el.closest('.input-wrap') || el;
          hint.className = 'money-hint below'; wrap.parentNode.insertBefore(hint, wrap.nextSibling);
        }
        el._hint = hint;
      }
      var n = parseMoney(el.value);
      hint.textContent = n >= 10000 ? fmtKorean(n) : '';
    });
  }

  // ---- 즐겨찾기: 계산기 제목 아래 ☆ 버튼. 이 기기 브라우저에만 저장하고 홈 검색창 바로 아래에 모아 보여 준다(home.js) ----
  var FAV_KEY = STORAGE_PREFIX + 'favs', FAV_MAX = 24;
  function getFavs() { try { var v = JSON.parse(lsGet(FAV_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function pageFile() { return location.pathname.split('/').pop() || 'index.html'; }
  function initFavButton() {
    var h1 = document.querySelector('main h1');
    if (!$('calc-form') || !h1) return;
    var f = pageFile(), btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fav-btn';
    function paint() { var on = getFavs().indexOf(f) !== -1; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.textContent = on ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'; }
    btn.addEventListener('click', function () {
      var a = getFavs(), i = a.indexOf(f);
      if (i === -1) a.unshift(f); else a.splice(i, 1);
      lsSet(FAV_KEY, JSON.stringify(a.slice(0, FAV_MAX))); paint();
      toast(i === -1 ? '홈 검색창 아래 「즐겨찾기」에 넣었습니다' : '즐겨찾기에서 뺐습니다');
    });
    paint();
    var top = document.querySelector('main .hero-top');   // 경로 줄 오른쪽(2026-11). 없으면 예전처럼 제목 아래
    if (top) top.appendChild(btn); else h1.parentNode.insertBefore(btn, h1.nextSibling);
  }

  // ---- 토스트 ----
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  // ---- 클립보드 ----
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); resolve(); } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  // ---- 공유 링크 (입력값을 주소의 #v= 뒤에만 담음. # 뒤는 서버로 전송되지 않고, 열면 takeLink가 바로 지운다) ----
  // blanks: 처음 값이 있던 칸을 비운 것. 「칸=」으로 남겨야 받는 쪽에서 처음 값으로 되돌아가지 않는다
  function buildShareUrl(params, blanks) {
    var q = [];
    Object.keys(params).forEach(function (k) {
      var v = params[k];
      if (v === '' || v == null) return;
      q.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
    });
    (blanks || []).forEach(function (k) { q.push(encodeURIComponent(k) + '='); });
    return location.origin + location.pathname + (q.length ? '#v=' + q.join('&') : '');
  }
  function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
  function readQuery(str) {   // 「칸=값&칸=값」을 객체로
    var out = {};
    (str || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      out[decode(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? '' : decode(kv.slice(i + 1));
    });
    return out;
  }

  // ---- 주소에 담긴 입력값 떼어 두기 (2026-12-22) ----
  // 방문 통계(구글·네이버)는 주소를 통째로 보낸다. 그래서 공유 링크(#v=…, 예전 링크는 ?칸=값)의 값은 통계 스크립트가 돌기 전에
  // 읽어 두고 주소에서 지운다. 새로 고쳐도 남게 이 탭의 방문 기록(history.state)에만 둔다.
  // 주소를 지우지 못했으면 Site.noStats를 켜 통계를 아예 싣지 않는다(js/analytics.js). 유입을 세는 꼬리표(TAGS)는 남긴다
  var TAGS = /^(utm_.+|gad_.+|n_.+|_x_tr_.+|_gl|_ga|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|srsltid|igshid|igsh|napm)$/i;
  var setUrl = history.replaceState.bind(history);   // 통계 스크립트가 바꿔 끼우기 전의 원래 함수
  var linked = '', linkedNow = false;                // 계산기에 채울 「칸=값&…」, 방금 주소에서 읽은 것인지(아니면 새로 고침)
  function takeLink(opened) {   // opened: 이미 열린 쪽에서 주소 끝만 바뀐 경우. 값을 방문 기록에 옮기고 새로 연다
    var h = location.hash || '', my = /^#my=(\d{1,2})$/.exec(h), note = /^#([a-z]+)\/n-([A-Za-z0-9-]{1,40})$/.exec(h), isLink = h.indexOf('#v=') === 0, form = $('calc-form'), tags = [], vals = [], st = history.state;
    if (my) global.Site.myScore = my[1];   // 청약 가점 계산기에서 넘어온 점수(#my=54). js/subscription-results.js가 읽는다
    if (note) global.Site.note = { tab: note[1], id: note[2] };   // 청약 달력의 공고 하나(#apt/n-2026000608). 주소에는 탭만 남기고 js/subscription-schedule.js가 읽는다
    if (form) location.search.slice(1).split('&').forEach(function (kv) { if (kv) (TAGS.test(decode(kv.split('=')[0])) ? tags : vals).push(kv); });
    if (my || note || isLink || vals.length) {
      if (isLink) vals = vals.concat(h.slice(3).split('&'));
      var has = !!form && vals.some(function (kv) { return isField(form, decode(kv.split('=')[0])); });   // 칸이 하나도 없으면 입력값이 아니라 남이 붙인 꼬리표라 지우기만 한다
      if (has) st = { link: vals.join('&'), fresh: !!opened };
      try { setUrl(st, '', location.pathname + (!form ? location.search : tags.length ? '?' + tags.join('&') : '') + (my || isLink ? '' : note ? '#' + note[1] : h)); }
      catch (e) { global.Site.noStats = true; opened = false; }
      if (has && opened) { location.reload(); return; }
      linkedNow = has;
    }
    var kept = st && typeof st.link === 'string' ? st.link : '';
    if (opened && form && kept !== linked) {
      if (kept || !location.hash) location.reload();   // 뒤로 가기로 다른 링크를 열었던 때(또는 링크를 열기 전)로 돌아온 경우
      else try { setUrl({ link: linked }, ''); } catch (e) { /* 무시 */ }   // 「결과 보기」(#result)를 누르면 방문 기록이 새로 생겨 값이 빠진다
    }
    if (opened || !form || !kept) return;
    linked = kept;
    if (st.fresh) { linkedNow = true; try { setUrl({ link: linked }, ''); } catch (e) { /* 무시 */ } }
  }
  function bindShareButton(btnId, getUrl) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var url = getUrl();   // 주소창은 건드리지 않는다. 넣으면 그 뒤 통계에 입력값이 실린다
      copyText(url).then(function () { toast('결과 링크를 복사했습니다'); })
        .catch(function () { window.prompt('복사하지 못했습니다. 아래 주소를 직접 복사해 주세요', url); });
    });
  }

  // ---- 기기 공유창 (카카오톡 등 설치된 앱으로 바로 공유) ----
  function bindNativeShare(btnId, getShare) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var d = getShare(), url = d.url; // { title, text, url }
      if (navigator.share) {
        navigator.share({ title: d.title, text: d.text, url: url }).catch(function () { /* 사용자 취소 */ });
      } else {
        copyText(d.text + '\n' + url).then(function () { toast('이 기기는 공유창을 지원하지 않아 내용을 복사했습니다'); })
          .catch(function () { toast('복사에 실패했습니다'); });
      }
    });
  }

  // ---- 결과 이미지 저장 (외부 라이브러리 없이 캔버스에 직접 그림) ----
  function bindImageSave(btnId, getCard) {
    var btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var c = getCard(); // { title, kicker, big, unit, rows:[[k,v],...], note }
      try {
        var W = 1080, pad = 72, scale = 2;
        var rows = c.rows || [];
        var font = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
        // 높이는 내용에서 계산한다. 고정값으로 잡으면 설명 줄 수에 따라 아래가 비거나 잘린다.
        var mctx = document.createElement('canvas').getContext('2d');
        mctx.font = '400 20px ' + font;
        var noteLines = c.note ? wrapLines(mctx, c.note, W - pad * 2).length : 0;
        var H = pad + 270 + rows.length * 56 + (c.note ? 40 + noteLines * 28 : 0) + 76;
        var cv = document.createElement('canvas');
        cv.width = W * scale; cv.height = H * scale;
        var ctx = cv.getContext('2d');
        ctx.scale(scale, scale);
        var dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
          (!document.documentElement.getAttribute('data-theme') && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        var bg = dark ? '#1b1d20' : '#ffffff', ink = dark ? '#eef0f2' : '#17191c', ink2 = dark ? '#b6bbc3' : '#4a4f57', ink3 = dark ? '#7f858f' : '#7b818b', accent = dark ? '#4fc39d' : '#0e6b52', accentInk = dark ? '#08160f' : '#ffffff', line = dark ? '#2b2f35' : '#e2dfd6';
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        // 브랜드 마크: 헤더의 .brand-mark(22px)를 34px로 키워 그대로 그림
        drawBrandMark(ctx, pad, pad, 34, accent, accentInk);
        ctx.fillStyle = ink; ctx.font = '700 26px ' + font; ctx.textBaseline = 'middle';
        ctx.fillText('전국부동산계산기', pad + 46, pad + 17);
        ctx.fillStyle = ink3; ctx.font = '500 22px ' + font; ctx.textAlign = 'right';
        ctx.fillText(c.title || '', W - pad, pad + 17); ctx.textAlign = 'left';
        // 설명 줄 (윗선 기준으로 그려 아래 큰 숫자와 겹치지 않게 함)
        var y = pad + 84;
        ctx.textBaseline = 'top';
        ctx.fillStyle = ink3; ctx.font = '600 24px ' + font; ctx.fillText(c.kicker || '', pad, y);
        y += 24 + 22; // 설명 줄 높이 + 여백 = 큰 숫자의 윗선
        // 큰 숫자: 폭이 넘치면 글자 크기를 줄임
        var bigSize = 84, unitSize = 34, maxW = W - pad * 2;
        ctx.font = '800 ' + bigSize + 'px ' + font;
        var bw = ctx.measureText(c.big || '').width;
        ctx.font = '600 ' + unitSize + 'px ' + font;
        var uw = c.unit ? ctx.measureText(c.unit).width + 10 : 0;
        if (bw + uw > maxW) {
          var k = maxW / (bw + uw);
          bigSize = Math.floor(bigSize * k); unitSize = Math.floor(unitSize * k);
          ctx.font = '800 ' + bigSize + 'px ' + font; bw = ctx.measureText(c.big || '').width;
        }
        y += bigSize; // 큰 숫자의 밑선
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = ink; ctx.font = '800 ' + bigSize + 'px ' + font; ctx.fillText(c.big || '', pad, y);
        ctx.fillStyle = ink3; ctx.font = '600 ' + unitSize + 'px ' + font; ctx.fillText(c.unit || '', pad + bw + 10, y);
        y += 36;
        ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
        y += 20;
        // 행
        ctx.textBaseline = 'middle';
        rows.forEach(function (r) {
          y += 28;
          ctx.fillStyle = ink2; ctx.font = '500 26px ' + font; ctx.textAlign = 'left'; ctx.fillText(String(r[0]), pad, y);
          ctx.fillStyle = ink; ctx.font = '700 26px ' + font; ctx.textAlign = 'right'; ctx.fillText(String(r[1]), W - pad, y);
          y += 28;
          ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
        });
        ctx.textAlign = 'left';
        if (c.note) { y += 40; ctx.fillStyle = ink3; ctx.font = '400 20px ' + font; wrapText(ctx, c.note, pad, y, W - pad * 2, 28); }
        // 푸터: 이 이미지가 공유됐을 때 어디서 왔는지 보여야 한다. 주소는 강조색으로 크게,
        // 면책 문구는 작게 오른쪽에.
        var fy = H - 40;
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pad, fy - 26); ctx.lineTo(W - pad, fy - 26); ctx.stroke();
        ctx.fillStyle = accent; ctx.font = '700 26px ' + font; ctx.textAlign = 'left';
        ctx.fillText(displayHost(), pad, fy);
        ctx.fillStyle = ink3; ctx.font = '400 19px ' + font; ctx.textAlign = 'right';
        ctx.fillText('참고용 · 금융·세무·법률 자문 아님', W - pad, fy);
        var a = document.createElement('a');
        a.download = (c.file || 'result') + '.png';
        a.href = cv.toDataURL('image/png');
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        toast('이미지를 저장했습니다');
      } catch (e) { toast('이미지 저장에 실패했습니다'); }
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // 헤더 .brand-mark 와 같은 모양: 둥근 네모(반지름 7/22) 안에 45° 돌린 작은 네모 테두리, 윗변은 비움
  function drawBrandMark(ctx, x, y, size, fill, stroke) {
    var k = size / 22;
    ctx.fillStyle = fill; roundRect(ctx, x, y, size, size, 7 * k); ctx.fill();
    ctx.save();
    ctx.translate(x + 11 * k, y + 11 * k); ctx.rotate(Math.PI / 4);
    var s = 8 * k / 2; // 10px 상자에서 2px 테두리 중심선까지 = 8px, 그 절반
    ctx.strokeStyle = stroke; ctx.lineWidth = 2 * k; ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(s, -s); ctx.lineTo(s, s); ctx.lineTo(-s, s); ctx.lineTo(-s, -s); ctx.stroke();
    ctx.restore();
  }
  function wrapLines(ctx, text, maxW) {
    var words = String(text).split(' '), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line + words[i] + ' ';
      if (ctx.measureText(test).width > maxW && i > 0) { lines.push(line); line = words[i] + ' '; }
      else line = test;
    }
    lines.push(line);
    return lines;
  }
  function wrapText(ctx, text, x, y, maxW, lh) {
    wrapLines(ctx, text, maxW).forEach(function (l, i) { ctx.fillText(l, x, y + i * lh); });
  }

  // ---- 최근 계산 기억 (브라우저에만 저장, 켜고 끄는 스위치) ----
  // 페이지에서 remember({ key, get: ()=>state, set: (state)=>void }) 호출. set이 false를 돌려주면 저장된 값을 쓰지 않은 것.
  // 토글 요소 id="remember-toggle"이 있으면 연결한다.
  function remember(opt) {
    var key = STORAGE_PREFIX + 'state:' + opt.key;
    var toggle = $('remember-toggle');
    var on = lsGet(REMEMBER_KEY) === '1';
    if (toggle) {
      toggle.checked = on;
      toggle.addEventListener('change', function () {
        if (toggle.checked) { lsSet(REMEMBER_KEY, '1'); save(); toast('이 기기에서 최근 계산을 기억합니다'); }
        else {
          lsDel(REMEMBER_KEY);
          // 모든 계산기의 저장값 삭제
          try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf(STORAGE_PREFIX + 'state:') === 0) localStorage.removeItem(k); }); } catch (e) { /* 무시 */ }
          toast('기억을 끄고 저장된 값을 지웠습니다');
        }
      });
    }
    function save() {
      if (lsGet(REMEMBER_KEY) !== '1') return;
      try { lsSet(key, JSON.stringify(opt.get())); } catch (e) { /* 무시 */ }
    }
    function load() {
      if (!on) return false;
      var raw = lsGet(key);
      if (!raw) return false;
      try { return opt.set(JSON.parse(raw)) !== false; } catch (e) { return false; }
    }
    return { save: save, load: load };
  }

  // ---- 테마 (자동 / 밝게 / 어둡게) ----
  function applyTheme(t) {
    var root = document.documentElement;
    if (t === 'light' || t === 'dark') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme');
    var btn = $('theme-toggle');
    if (btn) {
      var isDark = t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      btn.setAttribute('aria-label', isDark ? '밝은 화면으로 전환' : '어두운 화면으로 전환');
      btn.title = t ? (t === 'dark' ? '어둡게 (수동)' : '밝게 (수동)') : '기기 설정 따름';
    }
  }
  function initTheme() {
    applyTheme(lsGet(THEME_KEY));
    var btn = $('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var cur = lsGet(THEME_KEY);
      var isDark = cur === 'dark' || (!cur && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      var next = isDark ? 'light' : 'dark';
      lsSet(THEME_KEY, next); applyTheme(next);
    });
  }

  // ---- 전체 메뉴 패널 ----
  function initMenu() {
    var btn = $('menu-toggle'), panel = $('menu-panel');
    if (!btn || !panel) return;
    // 위 「전체 메뉴」와 폰 아래 메뉴의 「계산기」가 같은 판을 연다
    var low = $('bottom-menu');
    var sets = [{ p: panel, b: [btn, low].filter(Boolean) }];
    function set(s, open) { s.p.hidden = !open; s.b.forEach(function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); }); }
    sets.forEach(function (s) { s.b.forEach(function (b) { b.addEventListener('click', function () {
      set(s, s.p.hidden);
      if (!panel.hidden) { panel.scrollTop = 0; markTab(); menuIcons(); }
    }); }); });
    // 폰의 전체 메뉴: 묶음 탭을 누르면 그 묶음으로 내려가고, 내리면 지금 묶음의 탭이 켜진다
    var bar = panel.querySelector('.menu-tabs'), tabs = bar ? [].slice.call(bar.children) : [], grps = $$('.menu-group', panel);
    function top(g) { return g.offsetTop - bar.offsetHeight - 12; }
    function markTab() {
      if (!bar || !bar.offsetParent) return;
      var y = panel.scrollTop + 4, end = y + panel.clientHeight >= panel.scrollHeight, on = 0;
      grps.forEach(function (g, i) { if (top(g) <= y) on = i; }); if (end && panel.scrollTop > 0) on = grps.length - 1;
      tabs.forEach(function (t, i) { if (t.classList.contains('on') === (i === on)) return; t.classList.toggle('on', i === on); if (i === on) bar.scrollLeft = t.offsetLeft - 60; });
    }
    tabs.forEach(function (t, i) { t.addEventListener('click', function () { panel.scrollTop = i ? top(grps[i]) : 0; markTab(); }); });
    panel.addEventListener('scroll', markTab, { passive: true });
    S_closeMenus = function () { sets.forEach(function (s) { set(s, false); }); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') sets.forEach(function (s) { set(s, false); }); });
    document.addEventListener('click', function (e) { sets.forEach(function (s) { if (!s.p.hidden && !s.p.contains(e.target) && !s.b.some(function (b) { return b.contains(e.target); })) set(s, false); }); });
  }

  // ---- 돋보기 검색과 메뉴 아이콘(2026-12-30) ----
  // 쪽 이름·검색어·아이콘은 js/find-data.js에 있고 처음 쓸 때만 받는다. 넣은 말은 어디로도 보내지 않고 저장하지도 않는다
  var S_closeMenus = function () {}, findLoad = null, findBox = null, findFrom = null;
  function findData() {
    if (window.SITE_FIND) return Promise.resolve(window.SITE_FIND);
    if (!findLoad) findLoad = new Promise(function (ok, no) {
      var s = document.createElement('script'), b = $('find-open'); s.src = b ? b.getAttribute('data-src') : 'js/find-data.js';
      s.onload = function () { if (window.SITE_FIND) ok(window.SITE_FIND); else no(); }; s.onerror = no; document.head.appendChild(s);
    });
    findLoad.catch(function () { findLoad = null; });
    return findLoad;
  }
  function icon(d) { var t = document.createElement('span'); t.className = 'ico'; t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; return t; }   // d는 우리 빌드가 만든 것뿐
  function menuIcons() {
    if (!window.matchMedia('(max-width: 899px)').matches) return;
    findData().then(function (d) {
      $$('#menu-panel .menu-group a').forEach(function (a) { var i = d.i[a.getAttribute('href')]; if (i && !a.querySelector('.ico')) a.insertBefore(icon(i), a.firstChild); });
    }, function () { /* 아이콘만 빠지고 이름은 그대로 보인다 */ });
  }
  function bare(s) { return String(s).toLowerCase().replace(/[\s·,]+/g, ''); }
  function drawFind(d) {
    var list = findBox.querySelector('.find-list'), note = findBox.querySelector('.find-n'), q = findBox.querySelector('input').value.trim(), words = q.split(/\s+/).map(bare).filter(Boolean), many = 0;
    list.textContent = '';
    function line(p) {
      var a = document.createElement('a'), t = document.createElement('span'), at = words[0] ? p[1].toLowerCase().indexOf(words[0]) : -1; a.href = p[0];
      if (d.i[p[0]]) a.appendChild(icon(d.i[p[0]]));
      t.className = 't'; if (at < 0) t.textContent = p[1];
      else { t.appendChild(document.createTextNode(p[1].slice(0, at))); var m = document.createElement('mark'); m.textContent = p[1].slice(at, at + words[0].length); t.appendChild(m); t.appendChild(document.createTextNode(p[1].slice(at + words[0].length))); }
      a.appendChild(t); return a;
    }
    function group(name, rows) {
      if (!rows.length) return; many += rows.length;
      var h = document.createElement('h2'), box = document.createElement('div'); h.textContent = name + (words.length ? ' ' + rows.length + '개' : ''); list.appendChild(h); list.appendChild(box);
      rows.slice(0, 8).forEach(function (p) { box.appendChild(line(p)); });
      if (rows.length > 8) { var b = document.createElement('button'); b.type = 'button'; b.className = 'find-more'; b.textContent = (rows.length - 8) + '개 더 보기'; b.addEventListener('click', function () { rows.slice(8).forEach(function (p, i) { var a = line(p); box.appendChild(a); if (!i) a.focus(); }); b.remove(); }); list.appendChild(b); }
    }
    if (!words.length) { group('많이 찾는 쪽', d.hot.map(function (f) { return d.p.filter(function (p) { return p[0] === f; })[0]; }).filter(Boolean)); note.textContent = ''; return; }
    // 넣은 말이 모두 들어 있는 쪽. 이름이 그 말로 시작하는 것, 이름에 든 것, 검색어에만 든 것 순서
    var hit = d.p.map(function (p, i) { var n = bare(p[1]), k = n + ' ' + bare(p[3] + ' ' + p[2]), all = words.every(function (w) { return k.indexOf(w) >= 0; }); return all && [n.indexOf(words[0]) === 0 ? 0 : words.every(function (w) { return n.indexOf(w) >= 0; }) ? 1 : 2, i, p]; }).filter(Boolean)
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
    [['계산기', ['계산기']], ['표·자료, 서식', ['표·자료', '서식']], ['안내 글', ['안내 글']], ['용어', ['용어']]].forEach(function (g) { group(g[0], hit.filter(function (p) { return g[1].indexOf(p[2]) >= 0; })); });
    note.textContent = many ? '검색 결과 ' + many + '개' : '맞는 쪽이 없습니다. 짧은 낱말로 바꿔 보세요.';
  }
  function paintFind() {
    var note = findBox.querySelector('.find-n'); if (!window.SITE_FIND) note.textContent = '불러오는 중입니다.';
    findData().then(drawFind, function () { note.textContent = '검색 목록을 불러오지 못했습니다. 닫았다가 다시 눌러 보세요.'; });
  }
  function closeFind() {
    if (!findBox || findBox.hidden) return;
    findBox.hidden = true; document.documentElement.classList.remove('finding'); $$('[data-was-find]').forEach(function (e) { e.inert = false; e.removeAttribute('data-was-find'); });
    if (findFrom && findFrom.offsetParent) findFrom.focus({ preventScroll: true });
  }
  function openFind(from) {
    S_closeMenus(); findFrom = from;
    if (!findBox) {
      findBox = document.createElement('div'); findBox.className = 'find'; findBox.setAttribute('role', 'dialog'); findBox.setAttribute('aria-modal', 'true'); findBox.setAttribute('aria-label', '사이트 검색');
      findBox.innerHTML = '<div class="find-in"><div class="find-bar"><input type="search" autocomplete="off" enterkeyhint="search" placeholder="예: 취득세, 월세, 청약" aria-label="계산기, 자료, 안내 글, 용어 찾기"><button type="button">닫기</button></div><p class="find-n" role="status"></p><div class="find-list"></div></div>';
      document.body.appendChild(findBox); var q = findBox.querySelector('input');
      q.addEventListener('input', paintFind); findBox.querySelector('.find-bar button').addEventListener('click', closeFind);
      findBox.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); closeFind(); }
        if (e.key === 'Enter' && e.target === q && !e.isComposing) { var a = q.value.trim() && findBox.querySelector('.find-list a'); if (a) location.href = a.getAttribute('href'); }
      });
    }
    findBox.hidden = false; document.documentElement.classList.add('finding');
    [].forEach.call(document.body.children, function (e) { if (e !== findBox && !e.inert && e.id !== 'toast' && e.tagName !== 'SCRIPT') { e.inert = true; e.setAttribute('data-was-find', ''); } });   // 뒤쪽 화면으로 초점이 넘어가지 않게
    var box = findBox.querySelector('input'); box.focus(); box.select(); paintFind();   // 누른 그 자리에서 초점을 줘야 아이폰에서도 자판이 뜬다
  }
  function initFind() {
    $$('[data-find]').forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); openFind(b); }); });
    // 폰에서 내리면 머리의 첫 줄이 위로 올라가고(css의 top) 빠른 메뉴 줄만 남는다. 그때만 그 줄에 돋보기를 보인다
    var head = document.querySelector('.site-header'), row = document.querySelector('.header-row'), nav = document.querySelector('.tool-nav'); if (!head || !row) return;
    function stuck() { var on = window.scrollY >= row.offsetHeight; if (head.classList.contains('stuck') === on) return; head.classList.toggle('stuck', on); if (nav) nav.dispatchEvent(new Event('scroll')); }
    window.addEventListener('scroll', stuck, { passive: true }); stuck();
  }

  // ---- 내비: 현재 페이지 표시 ----
  function markCurrentNav() {
    var here = location.pathname.split('/').pop() || 'index.html';
    $$('.tool-nav a, .menu-panel a, .footer-links a').forEach(function (a) {
      var href = (a.getAttribute('href') || '').split('?')[0].split('#')[0];
      if (href === here || (here === 'index.html' && (href === './' || href === '.' || href === ''))) a.setAttribute('aria-current', 'page');
    });
  }

  // ---- 빠른 이동 가로 스크롤 ----
  // 좁은 화면에서 목록이 넘치면 스크롤바를 숨겨 두어서, 마우스만 있는 사람은 넘길 방법이 없었다.
  // 세로 휠을 가로 스크롤로 돌리고, 더 있는 쪽 가장자리를 흐리게 해서 넘친다는 걸 보여준다.
  function initNavScroll() {
    var nav = document.querySelector('.tool-nav');
    if (!nav) return;
    function mark() {
      var over = nav.scrollWidth - nav.clientWidth > 2;
      var left = nav.scrollLeft > 2, right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2;
      nav.setAttribute('data-overflow', !over ? 'none' : left && right ? 'both' : left ? 'left' : 'right');
    }
    nav.addEventListener('wheel', function (e) {
      if (nav.scrollWidth - nav.clientWidth <= 2) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // 트랙패드 가로 제스처는 그대로
      e.preventDefault(); nav.scrollLeft += e.deltaY;
    }, { passive: false });
    nav.addEventListener('scroll', mark, { passive: true });
    window.addEventListener('resize', mark);
    // 현재 페이지 항목이 가려져 있으면 보이게 당겨 온다
    var cur = nav.querySelector('a[aria-current="page"]');
    if (cur && cur.offsetLeft + cur.offsetWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - 16;
    mark();
  }

  // ---- 모바일 하단 요약 바 ----
  // 계산기(wireCalc)에서는 값을 넣거나 예시 버튼을 누르기 전에는 띄우지 않는다(2026-11). 열자마자 「0원」 막대가 떠서
  // 고장 난 것처럼 보였고, 취득세 계산기는 이 막대가 첫 입력칸을 가렸다
  var stickyWant = false, stickyGate = false, calcTouched = false;
  function paintSticky() { var bar = $('sticky-summary'); if (bar) bar.classList.toggle('show', stickyWant && (!stickyGate || calcTouched)); }
  function bindStickySummary(targetId) {
    var bar = $('sticky-summary'), target = $(targetId);
    if (!bar || !target || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { stickyWant = !en.isIntersecting && en.boundingClientRect.top > 0; paintSticky(); });
    }, { threshold: 0.2 });
    io.observe(target);
  }
  // 넓은 화면(2027-01-01): 입력하는 동안 결과 숫자가 화면 밖(머리에 가린 것 포함)으로 나가면 오른쪽 칸 아래에 작은 막대로 보인다.
  // 입력 카드가 화면에 없을 때(아래 설명을 읽을 때)는 띄우지 않는다
  function bindWideSummary() {
    var bar = $('sticky-summary'), res = $('result'), form = $('calc-form'), col = document.querySelector('main .layout > .col-sticky');
    if (!bar || !res || !form || !col || !window.matchMedia) return;
    var wide = window.matchMedia('(min-width: 900px)'), big = res.querySelector('.result-big') || res, queued = false;
    function paint() {
      queued = false;
      var on = false;
      if (wide.matches && calcTouched) {
        var head = document.querySelector('.site-header'), top = head ? head.getBoundingClientRect().bottom : 0, r = big.getBoundingClientRect(), f = form.getBoundingClientRect(), c = col.getBoundingClientRect();
        on = (r.top < top || r.bottom > window.innerHeight) && f.bottom > top + 60 && f.top < window.innerHeight - 60;
        bar.style.left = c.left + 'px'; bar.style.width = c.width + 'px';
      } else if (!wide.matches) { bar.style.left = bar.style.width = ''; }
      bar.classList.toggle('show-wide', on);
    }
    function later() { if (!queued) { queued = true; window.requestAnimationFrame(paint); } }
    window.addEventListener('scroll', later, { passive: true }); window.addEventListener('resize', later);
    form.addEventListener('input', later); form.addEventListener('change', later); document.addEventListener('click', later);
    later();
  }

  // 아무것도 넣지 않은 첫 화면: 결과의 0을 흐리게 하고 안내를 보인다. 값을 넣거나 저장·공유된 값을 불러오면 사라진다
  function paintEmpty() {
    var r = $('result'), s = $('sticky-monthly');
    if (!r) return;
    var v = s ? s.textContent.trim() : '';
    var empty = !calcTouched && /^(—|-|0|0원|0[.,]0+%?|0%)?$/.test(v);
    r.classList.toggle('is-empty', empty);
    var hint = r.querySelector('.empty-hint');
    if (empty && !hint) {
      hint = document.createElement('p'); hint.className = 'empty-hint';
      hint.textContent = ($$('#calc-form input[placeholder^="예"]').length ? '입력칸의 「예:」 숫자는 예시입니다. ' : '') + '값을 넣으면 바로 계산됩니다.' +
        ($$('.chip[data-preset]').length ? ' 위의 예시 버튼을 누르면 예시 값이 채워집니다.' : '');
      r.insertBefore(hint, r.firstChild);
    }
    if (hint) hint.hidden = !empty;
  }
  function touchCalc() {
    if (calcTouched) return;
    calcTouched = true; document.documentElement.classList.add('calc-touched');
    paintSticky(); paintEmpty();
  }

  // 데스크톱 2단: 결과 쪽(표)이 훨씬 길면 입력 카드가 따라 내려온다. 화면보다 긴 입력 카드는 아래 끝이 화면 바닥에 닿은 뒤 멈춘다
  // (top을 음수로 줘서). 결과 쪽이 짧으면 예전처럼 결과 쪽이 따라온다(css .layout > .col-sticky)
  var stickLeft = function () {};
  function initStickLeft() {
    var lay = document.querySelector('main .layout');
    if (!lay || !$('calc-form') || !window.matchMedia) return;
    var left = lay.firstElementChild, right = lay.querySelector(':scope > .col-sticky');
    if (!left || !right || left === right) return;
    if (lay.classList.contains('has-aside')) return;   // 왼쪽 아래에 칸이 하나 더 있는 배치(월세)는 입력 카드가 자기 줄 안에서만 움직일 수 있어 따라오기를 쓰지 않는다
    stickLeft = function () {
      var on = window.matchMedia('(min-width: 900px)').matches && right.offsetHeight > left.offsetHeight + 160;
      lay.classList.toggle('stick-left', on);
      var head = document.querySelector('.site-header'), hh = (head ? head.offsetHeight : 0) + 16;   // 위에 붙어 있는 머리(메뉴) 아래로
      left.style.top = on ? Math.min(hh, window.innerHeight - left.offsetHeight - 16) + 'px' : '';
    };
    stickLeft(); window.addEventListener('resize', stickLeft);
  }

  // ---- 앱 설치(서비스 워커) ----
  function initServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    try { navigator.serviceWorker.register('sw.js').catch(function () { /* 등록 실패는 무시 */ }); } catch (e) { /* 무시 */ }
  }

  // ---- 홈 화면에 추가 안내 ----
  // 모바일 첫 방문에만 한 번 뜨고, 닫으면 다시 뜨지 않는다.
  // 안드로이드 크롬은 브라우저가 준 설치 프롬프트를 바로 띄우고,
  // 아이폰 사파리는 자동 설치를 막아놓아 공유 버튼 경로를 글로 안내한다.
  var INSTALL_KEY = STORAGE_PREFIX + 'install-dismissed';
  var onInstallReady = null;
  var installEvent = null;                                // 안드로이드 크롬이 주는 설치 창. 아래 안내와 자료 쪽의 「홈 화면에 추가」 단추가 같이 쓴다
  window.addEventListener('beforeinstallprompt', function (e) { if ($('add-btn')) e.preventDefault(); installEvent = e; if (onInstallReady) onInstallReady(); });

  // 네이버·카카오톡 같은 앱 안의 브라우저에서는 설치 창이나 캘린더가 열리지 않을 수 있어 바깥 브라우저로 옮기게 돕는다.
  // 「홈 화면에 추가」 단추와 청약 달력의 「캘린더에 넣기」(js/cal-add.js)가 같이 쓴다
  var UA = navigator.userAgent, inApp = /NAVER\(|KAKAOTALK|Instagram|FBA[NV]|; wv\)/i.test(UA);
  var isIos = /iPad|iPhone|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  // 안드로이드 앱 안에서 같은 쪽을 크롬으로 여는 주소. 그 밖에는 빈 글자. hash: 주소 끝에 붙일 「#…」
  function chromeUrl(hash) { return /Android/.test(UA) && inApp ? 'intent://' + location.host + location.pathname + (hash || '') + '#Intent;scheme=https;package=com.android.chrome;end' : ''; }
  function copyPageUrl(url) { copyText(url).then(function () { toast('주소를 복사했습니다'); }).catch(function () { toast('복사하지 못했습니다. 주소창의 주소를 길게 눌러 복사하세요'); }); }

  // 자료 쪽(청약 달력·경쟁률·LH 임대·실거래가) 제목 옆 단추(site_core.with_add). 창을 띄울 수 있으면 띄우고, 아니면 기기에 맞는 방법을 글로 보인다
  function initAddButton() {
    var btn = $('add-btn'), tip = $('add-tip');
    if (!btn || !tip) return;
    // 앱 안의 브라우저는 쪽에서 설치 창을 띄울 수 없다. 안드로이드면 같은 쪽을 크롬으로 연다
    var chrome = chromeUrl();
    function ask() { var e = installEvent; installEvent = null; tip.hidden = true; btn.setAttribute('aria-expanded', 'false'); e.prompt(); }
    // 크롬은 쪽을 연 뒤 얼마 지나서야 창을 준다. 그 사이에 눌러 안내가 펼쳐져 있으면 바로 추가하는 단추로 바꾼다
    onInstallReady = function () {
      if (tip.hidden) return;
      tip.innerHTML = '<p>이제 바로 추가할 수 있습니다.</p><button type="button" class="btn btn-primary btn-sm">추가</button>';
      tip.querySelector('button').addEventListener('click', function () { if (installEvent) ask(); });
    };
    function how() {
      if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) return '<strong>' + (/Mac/.test(navigator.platform) ? '⌘ + D' : 'Ctrl + D') + '</strong>를 누르면 이 페이지가 브라우저 즐겨찾기에 들어갑니다.';
      if (inApp && chrome) return '지금 열어 본 앱에서는 바로 추가할 수 없습니다. <strong>「크롬으로 열기」</strong>를 누르고, 크롬에서 이 단추를 한 번 더 누르세요.';
      if (inApp) return '지금 열어 본 앱에서는 바로 추가되지 않을 수 있습니다. 주소를 복사해 <strong>' + (isIos ? '사파리' : '크롬') + '</strong>에 붙여 연 뒤 이 단추를 다시 누르세요.';
      if (isIos) return '브라우저의 <strong>공유 단추</strong>(네모에서 화살표가 나오는 모양)를 누르고 <strong>「홈 화면에 추가」</strong>를 고르세요. 공유 단추가 안 보이면 <strong>⋯</strong>를 먼저 누르세요.';
      return '브라우저 메뉴(<strong>⋮</strong> 또는 <strong>≡</strong>)를 열고 <strong>「홈 화면에 추가」</strong>를 고르세요.';
    }
    btn.addEventListener('click', function () {
      if (installEvent) { ask(); return; }
      var open = tip.hidden;
      if (open) {
        tip.innerHTML = '<p>' + how() + '</p>' + (chrome ? '<a class="btn btn-primary btn-sm" href="' + chrome + '">크롬으로 열기</a> ' : '') + '<button type="button" class="btn btn-ghost btn-sm">주소 복사</button>';
        tip.querySelector('button').addEventListener('click', function () { copyPageUrl(location.href); });
      }
      tip.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  function initInstallPrompt() {
    if (location.protocol === 'file:') return;
    if ($('add-btn')) return;                             // 제목 옆에 추가 단추가 있는 쪽
    if (lsGet(INSTALL_KEY)) return;                       // 이미 닫았거나 추가함
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return;  // 이미 설치해서 연 화면
    if (navigator.standalone) return;                     // iOS 홈 화면에서 연 경우
    if (!window.matchMedia || !window.matchMedia('(max-width: 899px)').matches) return;        // 모바일 폭에서만

    var ua = navigator.userAgent;
    var isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
    var isSafari = isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    var deferred = null;

    function dismiss(bar) { lsSet(INSTALL_KEY, '1'); if (bar) bar.classList.remove('show'); setTimeout(function () { if (bar && bar.parentNode) bar.parentNode.removeChild(bar); }, 300); }

    function build(mode) {
      var bar = document.createElement('div');
      bar.className = 'install-bar';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', '홈 화면에 추가 안내');
      var actionHTML = mode === 'ios'
        ? '<p class="t">홈 화면에 추가하면 앱처럼 쓸 수 있어요</p><p class="d">아래 <strong>공유</strong> 버튼을 누르고 <strong>홈 화면에 추가</strong>를 고르세요</p>'
        : '<p class="t">홈 화면에 추가하면 앱처럼 쓸 수 있어요</p><p class="d">설치 없이 아이콘만 생깁니다</p>';
      bar.innerHTML = '<div class="install-mark" aria-hidden="true"></div><div class="install-text">' + actionHTML + '</div>' +
        (mode === 'ios' ? '' : '<button type="button" class="btn btn-primary btn-sm install-go">추가</button>') +
        '<button type="button" class="install-close" aria-label="안내 닫기">✕</button>';
      document.body.appendChild(bar);
      requestAnimationFrame(function () { bar.classList.add('show'); });
      bar.querySelector('.install-close').addEventListener('click', function () { dismiss(bar); });
      var go = bar.querySelector('.install-go');
      if (go) go.addEventListener('click', function () {
        if (!deferred) { dismiss(bar); return; }
        deferred.prompt();
        deferred.userChoice.then(function () { deferred = null; dismiss(bar); }).catch(function () { dismiss(bar); });
      });
      return bar;
    }

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferred = e;
      setTimeout(function () { if (!lsGet(INSTALL_KEY)) build('android'); }, 2500);
    });
    window.addEventListener('appinstalled', function () { lsSet(INSTALL_KEY, '1'); });
    if (isSafari) setTimeout(function () { if (!lsGet(INSTALL_KEY)) build('ios'); }, 2500);
  }

  // ---- 준비 중 링크 토스트 ----
  function initSoonLinks() {
    $$('[data-soon]').forEach(function (el) {
      el.addEventListener('click', function (e) { e.preventDefault(); toast(el.getAttribute('data-soon') + ' — 준비 중'); });
    });
  }

  // 표가 상자보다 넓으면 줄마다 세로로 푼다(css .tbl.stack). 글자 칸 줄바꿈과 좁은 글자로도 안 들어가는 표만 해당한다.
  // 2026-11: 폰에서 표 오른쪽이 잘려 안 보였음. 화면 폭·글꼴·줄 내용이 바뀌면 다시 잰다
  function heads_of(t) { return t.querySelectorAll('thead th').length; }
  function fitTables() {
    var wraps = document.querySelectorAll('.table-wrap');
    for (var k = 0; k < wraps.length; k++) {
      var w = wraps[k], t = w.querySelector('table.tbl');
      if (!t || t.classList.contains('schedule')) continue;
      t.classList.remove('stack');
      if (!w.clientWidth) continue;
      var tight = w.scrollWidth - w.clientWidth > 1;
      if (!tight && heads_of(t) >= 3) {                                       // 넘치지는 않아도 글자 칸이 여섯 줄 넘게 꺾이면 읽기 어렵다
        var tx = t.querySelectorAll('td.tx');
        for (var q = 0; q < tx.length && !tight; q++) tight = tx[q].clientHeight > 6.5 * parseFloat(getComputedStyle(tx[q]).lineHeight);
      }
      if (!tight) continue;
      var heads = [].map.call(t.querySelectorAll('thead th'), function (h) { return h.textContent.trim(); });
      [].forEach.call(t.querySelectorAll('tbody tr'), function (tr) {
        [].forEach.call(tr.children, function (c, j) {
          if (c.tagName === 'TD' && j > 0 && c.colSpan === 1 && heads[j]) c.setAttribute('data-th', heads[j]); else c.removeAttribute('data-th');
        });
      });
      t.classList.add('stack');
    }
  }
  function initTables() {
    if (!document.querySelector('.table-wrap')) return;
    var queued = false;
    function later() { if (queued) return; queued = true; (window.requestAnimationFrame || setTimeout)(function () { queued = false; fitTables(); }); }
    fitTables();
    window.addEventListener('resize', later);
    document.addEventListener('toggle', later, true);                       // 접힌 묶음을 펼칠 때
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    if (window.MutationObserver) {                                            // 계산할 때마다 줄을 새로 그리는 표
      var mo = new MutationObserver(later);
      [].forEach.call(document.querySelectorAll('.table-wrap tbody'), function (b) { mo.observe(b, { childList: true }); });
    }
  }
  function ready(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }

  // ---- 폼 직렬화: 계산기 입력을 {id: 값} 객체로 (공유 링크·기억 기능 공용) ----
  function formState(form) {
    var st = {};
    $$('input, select', form).forEach(function (el) {
      if (el.id === 'remember-toggle') return;
      if (el.type === 'radio') { if (el.checked && el.name) st[el.name] = el.value; return; }
      if (!el.id) return;
      if (el.type === 'checkbox') st[el.id] = el.checked ? '1' : '0';
      // 빈 금액 칸은 빈 칸으로 둔다. 0으로 담으면 다시 열 때 「비우면 자동 계산」 칸(중개보수 등)이 0원으로 바뀐다(2026-12-22). 처음부터 값이 있던 칸을 지운 것만 0
      else if (el.hasAttribute('data-money')) st[el.id] = el.value.trim() === '' && !el._start ? '' : String(parseMoney(el.value));
      else st[el.id] = el.value;
    });
    return st;
  }
  function isField(form, k) { var el = $(k); return !!(el && form.contains(el)) || $$('input[type="radio"]', form).some(function (r) { return r.name === k; }); }
  function applyState(form, st) {
    if (!st) return;
    Object.keys(st).forEach(function (k) {
      var v = st[k];
      var radios = $$('input[type="radio"]', form).filter(function (r) { return r.name === k; });   // 주소에서 온 이름을 선택자에 넣지 않는다
      if (radios.length) { radios.forEach(function (r) { r.checked = r.value === v; }); return; }
      var el = $(k);
      if (!el || !form.contains(el) || el.id === 'remember-toggle') return;
      if (el.type === 'checkbox') el.checked = v === '1' || v === 'true';
      else if (el.hasAttribute('data-money')) setMoney(k, v === '' ? null : parseMoney(v));
      else el.value = v;
    });
  }

  // ---- 계산기 페이지 배선 ----
  // o = { key, recalc, share: () => {title, text}, card: () => 이미지 카드, preset?: (name) => void, onApply?: () => void }
  function wireCalc(o) {
    var form = $('calc-form');
    $$('input', form).forEach(function (el) { el._start = el.value; });
    // 저장할 때 어느 링크에서 넣은 값인지(#v) 같이 적는다. 다른 링크로 뒤로 가기 했으면 최근 값이 아니라 그 링크의 값을 채운다
    var mem = remember({ key: o.key, get: function () { var st = formState(form); st['#v'] = linked; return st; }, set: function (st) {
      if (linked && st['#v'] !== linked) return false;
      applyState(form, st); if (o.onApply) o.onApply(); touchCalc();
    } });
    function recalc() { o.recalc(); updateMoneyHints(); mem.save(); paintEmpty(); stickLeft(); }
    function edited() { touchCalc(); recalc(); }
    stickyGate = true;
    bindMoneyInputs(document, edited);
    $$('input[type="number"], input[type="date"], input[type="text"]:not([data-money]), select', form).forEach(function (el) { el.addEventListener('input', edited); el.addEventListener('change', edited); });
    $$('input[type="radio"], input[type="checkbox"]', form).forEach(function (el) { if (el.id !== 'remember-toggle') el.addEventListener('change', edited); });
    form.addEventListener('submit', function (e) {
      e.preventDefault(); $$('input[data-money]', form).forEach(function (el) { formatMoneyField(el, true); }); recalc();
      var r = $('result'); if (r && r.scrollIntoView) r.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    $$('.chip[data-preset]').forEach(function (c) {
      c.addEventListener('click', function () {
        if (o.preset) o.preset(c.getAttribute('data-preset'));
        $$('.chip[data-preset]').forEach(function (x) { x.classList.toggle('active', x === c && c.getAttribute('data-preset') !== 'clear'); });
        touchCalc(); recalc();
      });
    });
    var shareUrl = function () {
      return buildShareUrl(formState(form), $$('input', form).filter(function (el) { return el.id && !/^(checkbox|radio)$/.test(el.type) && !el.hasAttribute('data-money') && el.value === '' && el._start; }).map(function (el) { return el.id; }));
    };
    bindShareButton('share-btn', shareUrl);
    bindNativeShare('native-share-btn', function () { var s = o.share(); return { title: s.title, text: s.text, url: shareUrl() }; });
    bindImageSave('image-btn', o.card);
    // 공유 링크나 안내 글의 「이 조건 그대로 계산기에서 열기」(#v=…)로 열었으면 그 값을 채운다. 새로 고침이면 이 링크에서 고쳐 기억해 둔 값이 먼저다
    if (linkedNow || (!mem.load() && linked)) { applyState(form, readQuery(linked)); if (o.onApply) o.onApply(); touchCalc(); }
    initStickLeft();
    recalc();
    // 뒤로 가기로 돌아오면 브라우저가 스위치와 고르는 칸을 이 스크립트보다 늦게 되살린다. 그대로 두면 「생애최초」가 켜져 있는데 감면 없는 세금이 보인다(2027-01-02)
    var seen = JSON.stringify(formState(form));
    window.addEventListener('pageshow', function () { if (JSON.stringify(formState(form)) === seen) return; if (o.onApply) o.onApply(); recalc(); });
    bindStickySummary('result'); bindWideSummary();
    return recalc;
  }

  // 날짜 유틸
  function parseDate(str) { if (!str) return null; var d = new Date(str + 'T00:00:00'); return isNaN(d.getTime()) ? null : d; }
  function today() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function monthsBetween(a, b) { // a→b 경과 개월(내림), 음수면 0
    if (!a || !b || b < a) return 0;
    var m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
    if (b.getDate() < a.getDate()) m -= 1;
    return Math.max(0, m);
  }
  function daysBetween(a, b) { if (!a || !b) return 0; return Math.round((b - a) / 86400000); }
  function addMonths(d, m) { var x = new Date(d.getTime()); x.setMonth(x.getMonth() + m); return x; }
  // 달 더하기, 그 달에 같은 날이 없으면 말일로(3월 31일의 1개월 전 = 2월 28일). addMonths는 이때 다음 달로 넘어가므로 법정 기한을 셀 때는 이것을 쓴다
  function shiftMonths(d, m) { var x = new Date(d.getFullYear(), d.getMonth() + m, 1), end = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); x.setDate(Math.min(d.getDate(), end)); return x; }
  // 첫날부터 세는 기간의 마지막 날(민법 160조): 4월 1일부터 3개월이면 6월 30일, 마지막 달에 같은 날이 없으면 그 달 말일
  function termEnd(first, m) { var x = shiftMonths(first, m); return x.getDate() === first.getDate() ? new Date(x.getFullYear(), x.getMonth(), x.getDate() - 1) : x; }
  function fmtDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  // 계산기 여러 개를 더하는 계산기(집 살 때 현금·보유세)는 원래 계산기의 스크립트를 <script data-lib>로 먼저 불러 식을 그대로 쓴다.
  // 원래 스크립트는 S.asLib(이름, {calc…})로 식을 내놓고, data-lib로 불렸으면(true) 화면을 잇지 않고 끝낸다. 세율은 원래 파일에서만 고치면 된다
  var calcs = {};
  function asLib(name, api) { calcs[name] = api; var c = document.currentScript; return !!(c && c.hasAttribute('data-lib')); }

  global.Site = {
    calcs: calcs, asLib: asLib,
    $: $, $$: $$, parseMoney: parseMoney, parseNonNegative: parseNonNegative, parseNumber: parseNumber,
    fmtWon: fmtWon, fmtRate: fmtRate, fmtPct: fmtPct, fmtNum: fmtNum, fmtKorean: fmtKorean, setText: setText,
    fitTables: fitTables, bindMoneyInputs: bindMoneyInputs, setMoney: setMoney, formatMoneyField: formatMoneyField,
    toast: toast, copyText: copyText, inApp: inApp, isIos: isIos, chromeUrl: chromeUrl, copyPageUrl: copyPageUrl, buildShareUrl: buildShareUrl, readQuery: readQuery,
    bindShareButton: bindShareButton, bindNativeShare: bindNativeShare, bindImageSave: bindImageSave,
    remember: remember, bindStickySummary: bindStickySummary, ready: ready,
    formState: formState, applyState: applyState, wireCalc: wireCalc,
    parseDate: parseDate, today: today, monthsBetween: monthsBetween, daysBetween: daysBetween, addMonths: addMonths, shiftMonths: shiftMonths, termEnd: termEnd, fmtDate: fmtDate,
    lsGet: lsGet, lsSet: lsSet, getFavs: getFavs
  };

  // 주소에 담긴 입력값을 방문 통계 스크립트보다 먼저 뗀다. 열린 쪽에서 주소 끝만 바뀐 경우도 통계보다 먼저 듣는다
  // 앞쪽 주소(referrer)도 통계가 읽는다. 값을 떼기 전에 다른 쪽으로 넘어왔으면 거기 남은 ? 뒤를 뺀다. 없어진 일정 파일(cal/…)의 안내 쪽에서 왔으면 공고 번호가 든 주소라 홈으로 적는다
  try { var ref = document.referrer, top = location.origin + '/', cut = ref.indexOf(top) !== 0 ? ref : ref.indexOf(top + 'cal/') === 0 ? top : ref.split('?')[0]; if (cut !== ref) Object.defineProperty(document, 'referrer', { configurable: true, value: cut }); }
  catch (e) { global.Site.noStats = true; }
  takeLink(); ['popstate', 'hashchange'].forEach(function (t) { window.addEventListener(t, function () { takeLink(true); }); });

  // 테마는 화면 깜빡임을 줄이기 위해 즉시 적용
  applyTheme(lsGet(THEME_KEY));
  // 주소 끝 #이 접힌 묶음을 가리키면 펼친다(안내 글 목록의 주제 묶음: 4편 + 「더 보기」, 2026-11)
  function openHashTarget() {
    var id = decodeURIComponent((location.hash || '').slice(1)); if (!id) return;
    var t = document.getElementById(id); if (!t) return;
    var d = t.matches('details') ? t : t.querySelector('details.more-cards'); if (d) d.open = true;
  }
  // 광고 배너(쿠팡 파트너스, site_core.PROMO): 처음부터 보인다. data-until(그날까지)이 지났거나 그림을 못 불러오면(오프라인·차단)
  // data-off를 달고 숨긴다. 광고라 오프라인에서는 눌러도 갈 곳이 없어 서비스 워커에 미리 담지 않는다. 홈 검색(js/home.js)은 data-off인 배너를 다시 보이지 않는다.
  // 스크립트가 쪽 맨 끝에 있어 바로 돈다(홈 스크립트보다 먼저 상태가 정해지게 ready를 기다리지 않음)
  function initPromo() {
    var d = new Date(), ymd = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    [].forEach.call(document.querySelectorAll('.promo[data-until]'), function (p) {
      var off = function () { p.setAttribute('data-off', ''); p.hidden = true; };
      var from = p.getAttribute('data-from'), until = p.getAttribute('data-until');   // 비어 있으면 기한 없는 배너
      if (from) { if (ymd < from) return off(); p.hidden = false; }   // 앞선 행사 배너가 끝난 다음 날부터 보이는 상시 배너
      if (until && ymd > until) return off();
      var img = p.querySelector('img');
      if (img) { img.addEventListener('error', off); if (img.complete && !img.naturalWidth) return off(); }   // 이 스크립트보다 먼저 실패했으면 error가 이미 지나갔다
    });
  }
  initPromo();
  ready(function () { initTheme(); initMenu(); initFind(); markCurrentNav(); initNavScroll(); initSoonLinks(); initServiceWorker(); initInstallPrompt(); initAddButton(); initFavButton(); initTables(); openHashTarget(); });
  window.addEventListener('hashchange', openHashTarget);
})(window);
