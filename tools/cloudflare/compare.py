"""클라우드플레어에 올린 사이트가 깃허브에 올린 묶음과 같은지 본다(2027-01-02).

    python3 -I compare.py <푼 묶음 폴더> <시험 주소> [--live <진짜 주소>]

묶음의 모든 파일을 넘김 없이 200으로 받아 내용이 한 글자까지 같은지, 사이트맵의 모든 주소와 넘김 규칙, 404, 검색 제외 표시가 맞는지 확인한다.
--live를 주면 진짜 주소도 같은 묶음인지와 파일 종류(content-type)가 같은지도 견준다. 다르면 종료 코드 1.
"""
import hashlib, os, re, sys, time, http.client, ssl
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit, quote

SITE, TEST = sys.argv[1], sys.argv[2].rstrip('/')
LIVE = sys.argv[sys.argv.index('--live') + 1].rstrip('/') if '--live' in sys.argv else ''
OWN = ('_headers', '_redirects', 'CNAME')   # 앞의 둘은 클라우드플레어가 읽기만 하고 내보내지 않는다. CNAME은 깃허브 Pages 설정이라 아무도 열지 않는다
bad = []

def get(base, path):
    """넘김을 따라가지 않고 (상태, 머리말, 내용). 새 배포가 퍼지는 동안을 생각해 끊기면 세 번까지"""
    u = urlsplit(base)
    for k in range(3):
        try:
            c = (http.client.HTTPSConnection(u.netloc, timeout=30, context=ssl.create_default_context()) if u.scheme == 'https' else http.client.HTTPConnection(u.netloc, timeout=30))
            c.request('GET', path, headers={'User-Agent': 'Mozilla/5.0 (site check)', 'Accept-Encoding': 'identity'})
            r = c.getresponse(); b = r.read(); c.close()
            if r.status < 500 and r.status != 429: return r.status, {a.lower(): v for a, v in r.getheaders()}, b
        except (OSError, http.client.HTTPException): pass
        time.sleep(2 * (k + 1))
    return 0, {}, b''

def kind(h):
    t = h.get('content-type', '').split(';')[0].strip().lower()
    return {'application/javascript': 'text/javascript', 'image/x-icon': 'image/vnd.microsoft.icon', 'text/xml': 'application/xml'}.get(t, t)

files = sorted(os.path.relpath(os.path.join(d, f), SITE).replace(os.sep, '/') for d, _, fs in os.walk(SITE) for f in fs)
files = [f for f in files if f not in OWN]

def one(f):
    want = open(os.path.join(SITE, f), 'rb').read(); out = []; p = '/' + quote(f)
    s, h, b = get(TEST, p)
    if s != 200: out.append(f'{f}: 시험 주소 {s}')
    elif b != want: out.append(f'{f}: 시험 주소 내용이 묶음과 다름({len(b)} / {len(want)}바이트)')
    if s == 200 and 'noindex' not in h.get('x-robots-tag', '') and '.workers.dev' in TEST: out.append(f'{f}: 시험 주소에 검색 제외 표시가 없음')
    if LIVE:
        s2, h2, b2 = get(LIVE, p)
        if s2 != 200: out.append(f'{f}: 진짜 주소 {s2}')
        elif b2 != want: out.append(f'{f}: 진짜 주소 내용이 묶음과 다름')
        if s == s2 == 200 and kind(h) != kind(h2): out.append(f'{f}: 파일 종류 {h2.get("content-type")} → {h.get("content-type")}')
        if 'x-robots-tag' in h2: out.append(f'{f}: 진짜 주소에 검색 제외 표시')
    return out

home = open(os.path.join(SITE, 'index.html'), 'rb').read()
# 새로 올린 것은 클라우드플레어 서버마다 퍼지는 때가 달라 잠깐 옛것이나 404가 섞여 나온다(2027-01-02 첫 배포 뒤 40초 동안 겪음).
# 맞지 않은 파일만 다시 물어 몇 초 만에 가라앉는지 적고, 5분이 지나도 남은 것만 다른 것으로 친다
start, left = time.time(), files
while True:
    with ThreadPoolExecutor(24) as ex: res = list(ex.map(one, left))
    left, bad = [f for f, r in zip(left, res) if r], [x for r in res for x in r]
    if not left: break
    print(f'{time.time() - start:.0f}초: 아직 맞지 않는 파일 {len(left)}개 (예: {bad[0]})', flush=True)
    if time.time() - start > 300: break
    time.sleep(10)

def rule(path, status, where=None, body=None):
    s, h, b = get(TEST, path)
    loc = h.get('location', ''); loc = loc[len(TEST):] if loc.startswith(TEST) else loc
    if s != status or (where is not None and loc != where) or (body is not None and b != body): bad.append(f'{path}: {s} {loc} (기대값 {status} {where or ""})')

nf = open(os.path.join(SITE, '404.html'), 'rb').read()
rule('/', 200, body=home); rule('/index', 301, '/'); rule('/rent?utm_source=x', 301, '/rent.html?utm_source=x')
for p in ('/없는-쪽.html', '/a/b/c.html', '/_redirects', '/_headers', '/tools/verify.js', '/CLAUDE.md', '/README.md', '/.github/workflows/pages.yml', '/apt/'): rule(quote(p), 404, body=nf)
pages = [f for f in files if f.endswith('.html') and '/' not in f and f != 'index.html']
with ThreadPoolExecutor(24) as ex: list(ex.map(lambda f: rule('/' + f[:-5], 301, '/' + f), pages))

urls = re.findall(r'<loc>https?://[^/]+(/[^<]*)</loc>', open(os.path.join(SITE, 'sitemap.xml'), encoding='utf-8').read())
with ThreadPoolExecutor(24) as ex:
    for u, (s, h, b) in zip(urls, ex.map(lambda u: get(TEST, u), urls)):
        if s != 200: bad.append(f'사이트맵 {u}: {s}')

print(f'파일 {len(files)}개(apt 자료 {sum(f.startswith("apt/") for f in files)}개), 쪽 {len(pages) + 1}개, 사이트맵 주소 {len(urls)}개를 견줌{" (진짜 주소와도)" if LIVE else ""}')
for x in bad[:60]: print('다름:', x)
if bad: print(f'::warning::클라우드플레어와 다른 것이 {len(bad)}개 있습니다'); sys.exit(1)
print('모두 같음')
