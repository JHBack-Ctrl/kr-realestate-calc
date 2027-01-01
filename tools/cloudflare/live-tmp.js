// 진짜 주소를 폰과 넓은 화면으로 열어 방문 통계·배너·실거래가 불러오기·확인 태그가 그대로인지 본다. 통계와 바깥 주소로 가는 요청은 막고 적기만 한다
const { chromium } = require('playwright'); const H = 'https://xn--989anm2s84p8on6teba611m.com';
(async () => {
  const b = await chromium.launch(); let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log((ok ? 'LIVE 맞음 ' : 'LIVE 다름 ') + t); };
  for (const [w, name] of [[390, '폰'], [1280, '넓은 화면']]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block' }); const p = await c.newPage(); const out = new Set(), err = [];
    await c.route(u => u.hostname !== 'xn--989anm2s84p8on6teba611m.com', r => { out.add(new URL(r.request().url()).hostname); r.abort(); });
    p.on('pageerror', e => err.push(e.message)); p.on('response', r => { if (r.url().startsWith(H) && r.status() >= 400) err.push(r.status() + ' ' + r.url()); });
    for (const path of ['/', '/dsr.html', '/guide-conversion.html', '/subscription-schedule.html']) {
      out.clear(); const r = await p.goto(H + path, { waitUntil: 'load' }); await p.waitForTimeout(1200);
      const o = [...out]; const html = await r.text();
      say(r.status() === 200, `${name} ${path} 200`);
      say(o.some(x => /googletagmanager/.test(x)) && o.some(x => /naver|pstatic/.test(x)), `${name} ${path} 구글·네이버 통계를 부름: ${o.join(', ')}`);
      say(!o.some(x => /cloudflareinsights/.test(x)) && !/cloudflareinsights|cdn-cgi/.test(html), `${name} ${path} 클라우드플레어 코드 없음`);
      const ad = await p.$$eval('aside.promo, .promo', a => a.filter(x => x.offsetParent && x.querySelector('img') && x.querySelector('img').naturalWidth > 0 && /link\.coupang\.com/.test((x.querySelector('a') || {}).href || '')).length);
      say(ad > 0, `${name} ${path} 쿠팡 배너 ${ad}개 보임`);
      if (path === '/') say(/naver-site-verification/.test(html) && /google-adsense-account/.test(html), `${name} 네이버 확인 태그와 애드센스 태그`);
    }
    await p.goto(H + '/apt-price.html#11110', { waitUntil: 'load' }); await p.waitForTimeout(1500);
    const t = await p.evaluate(() => document.querySelector('main').innerText); say(/종로구/.test(t), `${name} 실거래가 종로구 단지 자료`);
    say(!err.length, `${name} 스크립트 오류·빠진 파일 없음 ${err.slice(0, 3).join(' / ')}`);
    await c.close();
  }
  await b.close(); console.log(bad ? `LIVE 다른 것 ${bad}개` : 'LIVE 모두 맞음'); process.exit(bad ? 1 : 0);
})();
