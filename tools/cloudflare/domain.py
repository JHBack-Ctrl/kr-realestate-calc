"""사이트가 클라우드플레어에서 나오는지와 http·www 넘김을 본다(2027-01-02, 도메인을 옮길 때 만듦).

    python3 -I domain.py <진짜 주소>

https의 www 없는 주소가 클라우드플레어에서 200으로 열리고, http와 www는 같은 쪽의 그 주소로 한 번에 301로 넘어가는지 확인한다. 다르면 종료 코드 1.
"""
import http.client, socket, ssl, sys, time
from urllib.parse import urlsplit

BASE = sys.argv[1].rstrip('/'); HOST = urlsplit(BASE).netloc
bad = []

def once(scheme, host, path):
    try:
        c = http.client.HTTPSConnection(host, timeout=10, context=ssl.create_default_context()) if scheme == 'https' else http.client.HTTPConnection(host, timeout=10)
        c.connect()
        who = dict(x[0] for x in c.sock.getpeercert()['issuer']).get('organizationName', '') if scheme == 'https' else ''
        c.request('GET', path, headers={'User-Agent': 'Mozilla/5.0 (site check)'})
        r = c.getresponse(); r.read(); c.close()
        return r.status, {a.lower(): v for a, v in r.getheaders()}, who
    except (OSError, http.client.HTTPException) as e:
        return 0, {'error': f'{type(e).__name__}: {e}'}, ''

def get(*a):
    """한 번 끊기거나 서버가 잠깐 5xx를 내면 세 번까지 다시 묻는다. 여기서 실패하면 배포가 실패로 남는다"""
    for k in range(3):
        r = once(*a)
        if 0 < r[0] < 500 and r[0] != 429: break
        time.sleep(2 * (k + 1))
    return r

for h in (HOST, 'www.' + HOST):   # 보여 주기만 한다. 정말 찾지 못하면 아래 요청이 실패한다
    try: print(f'{h}: {", ".join(sorted({x[4][0] for x in socket.getaddrinfo(h, 443, socket.AF_INET)}))}')
    except OSError as e: print(f'{h}: 주소를 찾지 못함({e})')

s, h, who = get('https', HOST, '/')
where = '클라우드플레어' if 'cf-ray' in h else '깃허브' if 'x-github-request-id' in h else '모름'
print(f'{BASE}/ : {s}, 내보내는 곳 {where}(server: {h.get("server")}), 인증서 {who}, 저장 시간 {h.get("cache-control")} {h.get("error", "")}')
if s != 200 or where != '클라우드플레어': bad.append(f'{BASE}/ 가 클라우드플레어에서 200으로 열리지 않음')
if 'x-robots-tag' in h: bad.append('진짜 주소에 검색 제외 표시가 붙음')

for path in ('/', '/rent.html', '/apt-price.html', '/rent.html?utm_source=x&a=1', '/no-such-page.html'):
    for scheme, host in (('http', HOST), ('https', 'www.' + HOST), ('http', 'www.' + HOST)):
        s, h, _ = get(scheme, host, path); to = h.get('location', '')
        ok = s == 301 and to == BASE + path
        print(f'{"맞음" if ok else "다름"} {scheme}://{host}{path} → {s} {to or h.get("error", "")}')
        if not ok: bad.append(f'{scheme}://{host}{path}: {s} {to}')

for x in bad: print('::error::' + x)
print('넘김과 주소가 모두 맞음' if not bad else f'다른 것 {len(bad)}개')
sys.exit(1 if bad else 0)
