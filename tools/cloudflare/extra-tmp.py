import http.client, sys, difflib
H = sys.argv[1]
V = {'identity': {'Accept-Encoding': 'identity'}, 'none': {}, 'browser': {'Accept': 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity', 'Accept-Language': 'ko', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate'}, 'accept-any': {'Accept': '*/*'}, 'yeti': {'User-Agent': 'Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)', 'Accept-Encoding': 'identity'}}
UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36'}
want = open(sys.argv[2], 'rb').read()
for name, h in V.items():
    c = http.client.HTTPSConnection(H, timeout=20); c.putrequest('GET', '/404.html', skip_accept_encoding=True)
    for k, v in {**UA, **h}.items(): c.putheader(k, v)
    c.endheaders(); r = c.getresponse(); b = r.read(); c.close()
    print('VAR', name, r.status, len(b), r.getheader('content-encoding'), r.getheader('server-timing'), r.getheader('nel'), r.getheader('cf-cache-status'))
    if b != want and not r.getheader('content-encoding'):
        i = next(i for i in range(len(want)) if b[i] != want[i]); n = len(b) - len(want)
        print('ADD', name, '앞:', want[i-40:i].decode('utf-8', 'replace').replace('\n', ' '), '| 넣은 것:', b[i:i + n].decode('utf-8', 'replace').replace('\n', ' '))
