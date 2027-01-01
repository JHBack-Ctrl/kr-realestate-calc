#!/usr/bin/env python3
"""배포가 끝난 뒤 새로 생기거나 바뀐 쪽의 주소를 네이버에 알린다(IndexNow, 2026-12-29). .github/workflows/pages.yml이 부른다.

보내는 것은 우리 쪽 주소와 IndexNow 열쇠뿐이다. 이 열쇠는 비밀이 아니다: 사이트 맨 위의 <열쇠>.txt로 누구나 볼 수 있어야 네이버가 우리 사이트인지 확인한다.
무엇을 이미 알렸는지는 Actions 캐시의 상태 파일에 둔다. 사이트맵에 있는 쪽 가운데 page_dates.json의 수정일·내용 해시가 달라진 것만 보낸다.
날마다 바뀌는 자료 쪽(DAILY)은 하루 여러 번 받아도 한 번만 알리게 수정일만 견준다. 받지 못하면 상태를 고치지 않아 다음 배포 때 다시 보낸다.
언제나 0으로 끝난다. 알림이 안 돼도 배포는 이미 끝난 것이다."""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

ENDPOINT = "https://searchadvisor.naver.com/indexnow"
UA = "indexnow-client"   # 적지 않으면 파이썬 기본 이름(Python-urllib)으로 나가고, 클라우드플레어가 그 이름을 403으로 막는다(2027-01-02 확인)
DAILY = {"subscription-schedule.html", "subscription-results.html", "lh-rental.html", "apt-price.html", "villa-price.html", "officetel-price.html", "public-auction.html", "rent-price.html", "my-town.html", "apt-weekly.html"}

def marks(sitemap, dates):
    """{주소: 표시}. 표시가 지난번과 다르면 바뀐 쪽"""
    out = {}
    for url in re.findall(r"<loc>([^<]+)</loc>", sitemap):
        f = urllib.parse.urlsplit(url).path.lstrip("/") or "index.html"; d = dates.get(f) or {}
        out[url] = d.get("modified", "") + ("" if f in DAILY else "/" + str(d.get("hash", "")))
    return out

def changed(now, old): return [u for u in now if now[u] != old.get(u)]

def body(urls, key):
    p = urllib.parse.urlsplit(urls[0])
    return {"host": p.netloc, "key": key, "keyLocation": f"{p.scheme}://{p.netloc}/{key}.txt", "urlList": urls}

def live(url, key):
    """방금 올린 열쇠 파일이 사이트에서 읽힐 때까지 잠깐 기다린다"""
    for _ in range(9):
        try:
            if urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=10).read().decode("utf-8", "replace").strip() == key: return True
        except (urllib.error.URLError, OSError): pass
        time.sleep(10)
    return False

def main(sitemap_file, dates_file, state_file, key):
    now = marks(open(sitemap_file, encoding="utf-8").read(), json.load(open(dates_file, encoding="utf-8")))
    try: old = json.load(open(state_file, encoding="utf-8"))
    except (OSError, ValueError): old = {}
    urls = changed(now, old)
    if not urls: print("IndexNow: 바뀐 쪽이 없습니다"); return
    b = body(urls, key)
    if not live(b["keyLocation"], key): print("::warning::IndexNow 열쇠 파일이 아직 열리지 않아 다음 배포 때 알립니다"); return
    req = urllib.request.Request(ENDPOINT, json.dumps(b).encode(), {"Content-Type": "application/json; charset=utf-8", "User-Agent": UA})
    try: code = urllib.request.urlopen(req, timeout=30).status
    except urllib.error.HTTPError as e: code = e.code
    except (urllib.error.URLError, OSError) as e: code = type(e).__name__
    if code in (200, 202):
        json.dump(now, open(state_file, "w", encoding="utf-8")); print(f"IndexNow: 바뀐 쪽 {len(urls)}개를 네이버에 알렸습니다({code})")
        for u in urls[:20]: print("  " + u)
    else: print(f"::warning::IndexNow 알림이 받아들여지지 않았습니다({code}). 다음 배포 때 다시 보냅니다")

if __name__ == "__main__":
    try: main(*sys.argv[1:5])
    except Exception as e: print(f"::warning::IndexNow 알림을 건너뜁니다({type(e).__name__})")
