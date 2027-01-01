// 두 주소의 모든 쪽을 같은 브라우저로 열어 화면, 글자, 계산 결과가 같은지 본다(2027-01-02, 클라우드플레어로 옮길 때).
//   node compare.js <기준 주소> <견줄 주소> <몇 번째>/<몇 대> <그림 폴더>
// 우리 주소가 아닌 곳(방문 통계, 글꼴)은 막는다. 진짜 주소를 열어도 방문 통계에 잡히지 않는다. 기준 주소의 그림은 폴더에 남긴다
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const [A, B] = process.argv.slice(2, 4).map(u => u.replace(/\/$/, '')), [part, of] = (process.argv[4] || '0/1').split('/').map(Number), OUT = process.argv[5] || 'shots';
const pages = ['index.html', ...fs.readFileSync(path.join(__dirname, '_redirects'), 'utf8').split('\n').map(l => l.split(' ')[1]).filter(p => /\.html$/.test(p || '') && p !== '/index.html').map(p => p.slice(1))].filter((p, i) => i % of === part);
const MORE = ['apt-price.html#11110', 'villa-price.html#11110', 'officetel-price.html#11110', 'rent-price.html#o-11110', 'my-town.html#11110', 'apt-weekly.html#11110', 'housing-stats.html#sale/서울', 'public-auction.html', 'my-home.html'];   // 자료 파일을 받아 그리는 화면
const hash = b => require('crypto').createHash('sha256').update(b).digest('hex');
const NOW = new Date(), diff = [], seen = { 화면: 0, 계산: 0, 자료: 0 };
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const br = await chromium.launch();
  const ctx = async (w, sw) => { const c = await br.newContext({ viewport: { width: w, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce', serviceWorkers: sw ? 'allow' : 'block', isMobile: w < 500, hasTouch: w < 500 });
    if (!sw) await c.clock.setFixedTime(NOW);
    await c.route(u => ![A, B].some(x => u.href.startsWith(x + '/')) && /^https?:/.test(u.protocol), r => r.abort()); return c; };
  // 한 쪽을 열어 글자, 예시 버튼마다의 결과, 그림, 스크립트 오류를 모은다
  async function look(p, base, f, w, calc) {
    const err = [], on = e => err.push(String(e.message).split('\n')[0]); p.on('pageerror', on);
    await p.goto('about:blank'); await p.goto(base + '/' + (f === 'index.html' ? '' : f), { waitUntil: 'networkidle', timeout: 45000 });
    await p.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }' });   // 메뉴가 내려오는 도중에 찍히지 않게
    await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 15)); } scrollTo(0, 0); await document.fonts.ready; await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 4000); }))); });
    await p.waitForTimeout(150);
    const shot = await p.screenshot({ fullPage: true, type: 'jpeg', quality: 60, animations: 'disabled' }), text = await p.evaluate(() => document.body.innerText), out = [];
    if (calc) { const n = await p.$$eval('.chip[data-preset]:not([data-preset="clear"])', c => c.length);
      for (let i = 0; i < n; i++) out.push(await p.evaluate(i => { const c = document.querySelectorAll('.chip[data-preset]:not([data-preset="clear"])')[i]; c.click(); const r = document.getElementById('result'); return c.textContent.trim() + ': ' + (r ? r.innerText : ''); }, i)); }
    p.off('pageerror', on); return { shot, text, out, err: err.join(' | ') };
  }
  async function both(pa, pb, f, w, calc) {
    // 같은 주소를 거듭 찍어도 로고 가장자리의 점 몇 개가 가끔 다르게 그려진다. 여섯 번까지 찍어 두 주소가 낸 그림 가운데 완전히 같은 것이 있으면 같은 것으로 본다
    let a, b, same = false; const sa = new Set(), sb = new Set();
    for (let k = 0; k < 6; k++) { try { [a, b] = await Promise.all([look(pa, A, f, w, calc), look(pb, B, f, w, calc)]); } catch (e) { if (k === 5) { diff.push(`${f} ${w}px 열지 못함: ${String(e.message).split('\n')[0]}`); return; } continue; } sa.add(hash(a.shot)); sb.add(hash(b.shot)); same = [...sa].some(x => sb.has(x)); if (same && a.text === b.text && a.out.join() === b.out.join() && a.err === b.err) break; }
    const name = `${f.replace(/[^\w-]+/g, '_')}-${w}`; fs.writeFileSync(path.join(OUT, name + '.jpg'), a.shot);
    if (!same) { fs.writeFileSync(path.join(OUT, name + '-다름.jpg'), b.shot); diff.push(`${f} ${w}px 화면`); }
    if (a.text !== b.text) diff.push(`${f} ${w}px 글자`); if (a.out.join() !== b.out.join()) diff.push(`${f} ${w}px 계산 결과`); if (a.err !== b.err) diff.push(`${f} ${w}px 오류: ${a.err} / ${b.err}`);
    seen.화면++; seen.계산 += a.out.length; if (f.includes('#') || f === 'public-auction.html') seen.자료++;
    return a;
  }
  const base = {};
  await Promise.all([390, 1280].map(async w => { const c = await ctx(w), pa = await c.newPage(), pb = await c.newPage();
    for (const f of pages.concat(MORE.filter((x, i) => i % of === part && !pages.includes(x)))) { const a = await both(pa, pb, f, w, w === 390); if (a && w === 390) base[f] = { text: a.text.length, results: a.out }; } await c.close(); }));
  fs.writeFileSync(path.join(OUT, `results-${part}.json`), JSON.stringify(base, null, 1));
  // 서비스 워커: 켜지고, 담은 파일 수가 같고, 연결이 끊겨도 열리는지
  if (part === 0) { const r = []; for (const u of [A, B]) { const c = await ctx(390, true), p = await c.newPage(); await p.goto(u + '/rent.html', { waitUntil: 'load' });
      const s = await p.evaluate(async () => { const g = await Promise.race([navigator.serviceWorker.ready, new Promise(f => setTimeout(f, 20000))]); if (!g) return '안 켜짐'; await new Promise(f => setTimeout(f, 1500)); const k = await caches.keys(); return k.join() + ' ' + (await (await caches.open(k[0])).keys()).length + '개'; });
      await p.reload(); await c.setOffline(true); let off = '끊기면 안 열림'; try { await p.reload({ timeout: 15000 }); off = '끊겨도 열림: ' + await p.title(); } catch (e) { /* 그대로 */ } r.push(s + ' / ' + off); await c.close(); }
    console.log('서비스 워커:', r[0]); if (r[0] !== r[1]) diff.push('서비스 워커: ' + r.join(' ↔ ')); }
  await br.close();
  console.log(`쪽 ${pages.length}개를 폭 390·1280에서 견줌: 화면 ${seen.화면}장, 예시 계산 ${seen.계산}번, 자료를 받아 그리는 화면 ${seen.자료}장`);
  for (const d of diff) console.log('다름:', d);
  if (diff.length) { console.log(`::warning::화면이나 결과가 다른 곳이 ${diff.length}군데 있습니다`); process.exit(1); }
  console.log('모두 같음');
})();
