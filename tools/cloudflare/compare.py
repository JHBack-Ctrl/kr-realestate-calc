"""클라우드플레어에서 나오는 사이트가 깃허브에 올린 묶음과 같은지 본다(2027-01-02).

    python3 -I compare.py <푼 묶음 폴더> <주소>

묶음의 모든 파일을 넘김 없이 200으로 받아 내용이 한 글자까지 같은지, 사이트맵의 모든 주소와 넘김 규칙, 404, 검색 제외 표시가 맞는지 확인한다. 다르면 종료 코드 1.
클라우드플레어 화면에서 무엇을 켜서 쪽에 코드가 덧붙어도 여기서 잡힌다(2027-01-02 Web Analytics가 저절로 켜져 278쪽에 367바이트가 붙었음).
"""
import os, re, sys, time, http.client, ssl
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit, quote

SITE, BASE = sys.argv[1], sys.argv[2].rstrip('/')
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

files = sorted(os.path.relpath(os.path.join(d, f), SITE).replace(os.sep, '/') for d, _, fs in os.walk(SITE) for f in fs)
files = [f for f in files if f not in OWN]

def one(f):
    want = open(os.path.join(SITE, f), 'rb').read(); s, h, b = get(BASE, '/' + quote(f)); hide = 'noindex' in h.get('x-robots-tag', '')
    if s != 200: return [f'{f}: {s}']
    return ([f'{f}: 내용이 묶음과 다름({len(b)} / {len(want)}바이트)'] if b != want else []) + ([f'{f}: 검색 제외 표시가 {"있음" if hide else "없음"}'] if hide != ('.workers.dev' in BASE) else [])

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

# 파일이 한 번씩 다 맞아도 아직 옛것을 가진 서버가 섞여 있을 수 있어, 넘김과 사이트맵도 2분까지 다시 묻는다
end = time.time() + 120
def rule(path, status, where=None, body=None, name=''):
    while True:
        s, h, b = get(BASE, path)
        loc = h.get('location', ''); loc = loc[len(BASE):] if loc.startswith(BASE) else loc
        if s == status and where in (None, loc) and body in (None, b): return
        if time.time() > end: break
        time.sleep(5)
    bad.append(f'{name}{path}: {s} {loc} (기대값 {status} {where or ""})')

nf = open(os.path.join(SITE, '404.html'), 'rb').read()
rule('/', 200, body=home); rule('/index', 301, '/'); rule('/rent?utm_source=x', 301, '/rent.html?utm_source=x')
for p in ('/없는-쪽.html', '/a/b/c.html', '/_redirects', '/_headers', '/tools/verify.js', '/CLAUDE.md', '/README.md', '/.github/workflows/pages.yml', '/apt/'): rule(quote(p), 404, body=nf)
pages = [f for f in files if f.endswith('.html') and '/' not in f and f != 'index.html']
with ThreadPoolExecutor(24) as ex: list(ex.map(lambda f: rule('/' + f[:-5], 301, '/' + f), pages))

urls = re.findall(r'<loc>https?://[^/]+(/[^<]*)</loc>', open(os.path.join(SITE, 'sitemap.xml'), encoding='utf-8').read())
with ThreadPoolExecutor(24) as ex: list(ex.map(lambda u: rule(u, 200, name='사이트맵 '), urls))

# 청약 달력의 일정 파일은 형식이 text/calendar여야 아이폰이 「캘린더에 추가」 화면을 연다. wrangler가 확장자를 보고 적어 올리므로 규칙을 따로 두지 않았다. 틀려도 쪽은 멀쩡하니 알리기만 한다
cal = [f for f in files if f.startswith('cal/')]
if cal:
    kind = get(BASE, '/' + cal[0])[1].get('content-type', '없음'); print(f'일정 파일 {len(cal)}개, 형식 {kind}')
    if not kind.startswith('text/calendar'): print(f'::warning::일정 파일의 형식이 text/calendar가 아닙니다: {kind}')
print(f'파일 {len(files)}개(apt 자료 {sum(f.startswith("apt/") for f in files)}개, 일정 {len(cal)}개, {time.time() - start:.0f}초), 쪽 {len(pages) + 1}개, 사이트맵 주소 {len(urls)}개를 견줌')
for x in bad[:60]: print('다름:', x)
if bad: print(f'::error::사이트가 올린 묶음과 다른 것이 {len(bad)}개 있습니다'); sys.exit(1)
print('모두 같음')
