#!/usr/bin/env python3
"""공동주택 공시가격 받기 (2027-01-02). 국토교통부 「주택 공시가격 정보」(공공데이터포털 3073746, 한 해에 한 번, 이용허락 제한 없음, 인증키 없음).

아파트·연립·다세대 1,585만 호의 공시가격이 CSV 하나에 들어 있다(압축 155MB, 풀면 3.5GB). 풀어 두지 않고 한 줄씩 읽어 건물과 면적마다 세대 수, 최저, 가운데, 최고만 남긴다.
호수와 층은 아파트와 빌라를 가르는 데만 쓰고 버린다. 만든 것은 tools/data/pubprice.zip 하나이고 저장소에는 두지 않는다(.gitignore).
aptprice.yml의 public 작업이 캐시에 두고, 배포(pages.yml)가 apt/에 푼다. 계산기의 「공시가격 불러오기」(js/gong-load.js)가 그 파일을 읽는다.

  apt/p-index.json   {"y":2026,"d":"20260101","r":[["11110","서울","종로구"],…]}   인천 중구·동구·서구는 이름 옆에 「(지금 제물포구·영종구)」처럼 적는다
  apt/p-<코드>.json  {"y":2026,"s":"서울","n":"종로구","d":["청운동",…],"h":[[동 순번,"번지","이름","v"|"a",[[전용 ㎡,세대,최저,가운데,최고],…]],…]}   금액은 만원(버림), 이름이 없는 건물은 빈 문자열

돌리는 법:
  지금 파일 번호  fetch_pubprice.py --id                          포털에 지금 올라온 파일의 번호만 찍는다. 캐시 열쇠로 쓴다
  받기           fetch_pubprice.py                               받아서 셈하고 pubprice.zip을 만든다. 1분 남짓, 메모리 1.2GB쯤
  받아 둔 파일로  fetch_pubprice.py --zip 파일.zip [--out 폴더]     포털에 묻지 않는다. 폴더를 주면 묶지 않고 그 폴더에 쓴다
  낡았는지 보기  fetch_pubprice.py --late                        있는 묶음의 연도를 본다. 묶음이 없거나, 11월부터인데 올해 것이 아니면 1
  시험           fetch_pubprice.py --csv sample/pubprice_raw_sample.csv --out 폴더   지어낸 CSV. 줄 수와 시·군·구 수, 연도를 보지 않는다
끝낼 때의 값: 0 됨, 1 자료가 이상함(아무것도 남기지 않음), 3 포털에 닿지 못함(그날은 건너뛴다), 4 포털은 열리는데 있어야 할 것이 없음(쪽의 모양이 바뀌었거나 점검 안내)
"""
import argparse, array, csv, datetime, hashlib, html, http.client, io, json, os, re, sys, tempfile, time, urllib.error, urllib.parse, urllib.request, zipfile, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "pubprice.zip")
SITE, PK = "https://www.data.go.kr", "3073746"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36", "Referer": f"{SITE}/data/{PK}/fileData.do"}
TRIES = 5   # 포털이 가끔 연결을 끊는다(2027-01-02, 세 번에 한 번쯤)
MIN_ROWS, MIN_SGG = 15_000_000, 240   # 설명에 건수가 없을 때 보는 줄 수와, 언제나 보는 시·군·구 수(2026년 파일은 15,851,336줄, 252곳). 시·도는 하나라도 빠지면 안 된다
MIN_YEAR, LATE = 2026, 11   # 이보다 앞선 해의 파일은 받지 않는다(지난 묶음이 있으면 그 연도보다 앞선 것도). 새해 파일은 10월 초에 올라오니(포털의 다음 등록 예정일이 10월 1일) 이 달부터는 올해 것이 있어야 한다
SMALL = 5_000_000   # 온전히 왔는데 압축 파일이 아니고 이보다 작으면 점검 안내로 본다
COLS = ("기준연도", "기준월", "법정동코드", "시도", "시군구", "읍면", "동리", "특수지코드", "본번", "부번", "특수지명", "단지명", "동명", "호명", "전용면적", "공시가격", "단지코드")

SGG = json.load(open(os.path.join(HERE, "sgg.json"), encoding="utf-8"))
SIDO = {"서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구", "인천광역시": "인천", "광주광역시": "광주·전남", "전라남도": "광주·전남", "전남광주통합특별시": "광주·전남", "대전광역시": "대전", "울산광역시": "울산",
        "세종특별자치시": "세종", "경기도": "경기", "강원특별자치도": "강원", "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주"}
# 공시가격 파일은 그해 1월 1일의 행정구역이다. 2026년 7월에 나뉜 인천의 세 구는 지금 이름도 적어 찾게 한다. 어느 동이 어느 구가 됐는지까지 나누지는 않는다
NOW = {"28110": "제물포구·영종구", "28140": "제물포구", "28260": "서해구·검단구"}


class Failed(Exception):
    """자료가 이상하다. 아무것도 만들지 않는다"""


class Unreachable(Exception):
    """포털에 닿지 못했거나 끝까지 받지 못했다"""


class Changed(Exception):
    """포털은 열리는데 번호 자리가 없다. 쪽의 모양이 바뀌었거나 점검 안내가 왔다"""


class Broken(Exception):
    """한 번 받다가 끊겼다. 다시 묻는다"""


# ---------- 포털 ----------

def ask(path, then, timeout=25):
    """열어서 then(응답)을 돌려준다. 끊기면 다시. then이 ValueError를 내면 열리기는 했는데 모양이 다른 것이다"""
    why, odd = "", False
    for i in range(TRIES):
        try:
            with urllib.request.urlopen(urllib.request.Request(SITE + path, headers=UA), timeout=timeout) as r: return then(r)
        except urllib.error.HTTPError as e: why, odd = f"HTTP {e.code}", False
        except ValueError as e: why, odd = str(e)[:120], True
        except Broken as e: why, odd = str(e), False
        except (OSError, http.client.HTTPException) as e: why, odd = type(getattr(e, "reason", e)).__name__, False
        print(f"포털 {i + 1}번째: {why}", file=sys.stderr, flush=True)
        if i < TRIES - 1: time.sleep(2 * (i + 1))
    raise Changed(why) if odd else Unreachable(why)


def info():
    """포털에 지금 올라온 파일: 번호와, 설명에 적힌 자료 건수와 SHA-256(없으면 None)"""
    def key(r):
        m = re.search(r'name="publicDataDetailPk"\s+value="(uddi:[\w-]+)"', r.read().decode("utf-8", "replace"))
        if not m: raise ValueError("자료 번호를 찾지 못함")
        return m[1]
    q = urllib.parse.urlencode({"publicDataPk": PK, "publicDataDetailPk": ask(f"/data/{PK}/fileData.do", key), "atchFileId": "", "fileDetailSn": "1", "recommendDataYn": "Y"})
    return ask("/tcs/dss/selectFileDataDownload.do?" + q, lambda r: read_info(json.loads(r.read())))


def read_info(j):
    """파일 번호와 설명. 건수는 설명에서 읽고, 설명에 없으면 포털이 따로 적어 둔 건수(atchFileCo)를 쓴다"""
    num, sn = (str(j.get("atchFileId") or ""), str(j.get("fileDetailSn") or "1")) if isinstance(j, dict) else ("", "")
    if not re.fullmatch(r"FILE_\d+", num) or not sn.isdigit(): raise ValueError("파일 번호가 없는 응답")
    d = j.get("dataSetFileDetailInfo"); d = d if isinstance(d, dict) else {}; t = re.sub(r"<[^>]+>", "\n", html.unescape(str(d.get("publicDataDc") or "")))
    rows = re.search(r"자료\s*건수[^\d\n]{0,12}([\d,]+)\s*건", t) or re.fullmatch(r"\s*([\d,]{7,})\s*", str(d.get("atchFileCo") or "")); sha = re.search(r"SHA-?256\D{0,8}?\b([0-9A-Fa-f]{64})\b", t)
    return {"id": num, "sn": sn, "rows": int(rows[1].replace(",", "")) if rows else None, "sha": sha[1].lower() if sha else None}


def download(f, path):
    def save(r):
        size, n = int(r.headers.get("Content-Length") or 0), 0
        with open(path, "wb") as w:
            while b := r.read(1 << 20): w.write(b); n += len(b)
        if size and n != size or not size and not zipfile.is_zipfile(path): raise Broken(f"{n:,}/{size:,}바이트에서 끊김")
        if not zipfile.is_zipfile(path):   # 적힌 크기만큼 다 왔으니 다시 받아도 같다. 작거나 HTML이면 점검 안내라 다시 묻는다
            with open(path, "rb") as r_: head = r_.read(512).lstrip(b"\xef\xbb\xbf \t\r\n").lower()
            if n < SMALL or head.startswith((b"<!doctype", b"<html", b"<?xml")): raise Broken(f"압축 파일 대신 {n:,}바이트짜리 안내가 옴")
            raise Failed(f"받은 {n:,}바이트가 압축 파일이 아님")
        return n
    t = time.monotonic(); n = ask("/cmm/cmm/fileDownload.do?" + urllib.parse.urlencode({"atchFileId": f["id"], "fileDetailSn": f["sn"], "insertDataPrcus": "N"}), save, 60)
    print(f"받음 {n:,}바이트, {time.monotonic() - t:.0f}초", flush=True)


# ---------- 셈 ----------

def floor(unit):
    """호명에서 지상 몇 층인지. 지하와 알 수 없는 것은 0. 「1203」 12층, 「101-1001」 10층, 「3층 2호」 3층, 「B01」·「지층1」 지하, 「B1001」과 「B-401」은 B동"""
    if "지" in unit or re.match(r"\s*(?:[Bb]|비)[01]?\d?\d(?!\d)", unit): return 0
    m = re.search(r"(\d+)\s*층", unit)
    if m: return int(m[1]) if len(m[1]) < 3 else 0
    m = re.search(r"(\d+)\D*$", unit); n = len(m[1]) if m else 0
    return int(m[1]) // 1000 if n == 5 else int(m[1]) // 100 if n in (3, 4) else 0


def kind(floors, homes, name):
    """파일에 아파트와 빌라를 가르는 칸이 없어 사람이 사는 층으로 어림한다. 법으로는 5개 층부터 아파트지만, 5층 작은 건물은 1층을 주차장으로 쓴 빌라와 호명만으로 갈리지 않고
    은행 시세도 대개 없어 50세대부터 아파트로 둔다. 2026-12에 받은 온비드 공매 물건의 종류와 견주면 다세대·연립 108곳 가운데 107곳이 v, 아파트 63곳 가운데 60곳이 a이고,
    아파트 실거래에 나온 단지 22,398곳은 96%가 a다(나머지는 대부분 5층 50세대 미만). 완벽하지 않으니 이 값으로 방문자를 막지 말 것"""
    return "a" if floors >= 6 or homes >= 50 and (floors == 5 or "아파트" in name) else "v"


def lot_of(special, main, sub, block):
    """번지. 산은 「산10-2」. 아직 번지가 없어 블록과 롯트로 적힌 새 단지(2026년 245곳)는 적힌 말을 그대로 쓴다"""
    n = main.lstrip("0") + ("-" + sub.lstrip("0") if sub.strip("0") else "")
    if special in ("0", "1") and main.strip("0"): return ("산" if special == "1" else "") + n
    return block if re.search("[가-힣A-Za-z]", block) else n if main.strip("0") else ""


def name_of(s, lot):
    """이름 없는 빌라는 「(12-316)」처럼 번지만 적혀 온다. 그런 것은 비우고, 이름 뒤에 같은 번지를 붙인 것(「현대빌라(158-164)」)은 번지를 뗀다"""
    s = re.sub(r"\s+", " ", s).strip()
    m = re.fullmatch(r"(\()?(산?\d+)(?:-(\d+))?\)?", s)
    if m and (m[1] or m[3] or s == lot): return ""
    m = re.fullmatch(r"(.+?)\s*\((산?\d+)(?:-(\d+))?\)", s)
    if m and m[2] + ("-" + m[3] if (m[3] or "").strip("0") else "") == lot: return m[1]
    return s[1:-1].strip() if re.fullmatch(r"\([^()]+\)", s) else s


class Tee(io.RawIOBase):
    """읽으면서 SHA-256을 함께 센다"""
    def __init__(self, f): self.f, self.h = f, hashlib.sha256()
    def readable(self): return True
    def readinto(self, b):
        d = self.f.read(len(b)); b[:len(d)] = d; self.h.update(d); return len(d)


def read(f):
    """CSV 한 번 훑기 → (건물, 시·군·구, 줄 수, 기준일, SHA-256). 같은 시·군·구가 떨어져 나오기도 해서(2026년 파일에 두 곳) 끝까지 모은 뒤에 셈한다"""
    tee = Tee(f); r = csv.reader(io.TextIOWrapper(io.BufferedReader(tee, 1 << 20), encoding="utf-8-sig", newline=""), strict=True)
    head = next(r, []); miss = [c for c in COLS if c not in head]
    if miss: raise Failed("없는 칸: " + ", ".join(miss))
    Y, M, CODE, SD, SG, EUP, RI, SP, MAIN, SUB, BLOCK, NAME, DONG, UNIT, AREA, PRICE, COMPLEX = (head.index(c) for c in COLS)
    wide, blds, regions, days, n, bad, flr, sqm = len(head), {}, {}, set(), 0, 0, {}, {}
    last = b = year = month = None
    for x in r:
        n += 1
        try:
            if len(x) != wide: raise ValueError
            k = (x[CODE], x[SP], x[MAIN], x[SUB], x[BLOCK], x[NAME])
            if k != last:
                if not (len(k[0]) == 10 and k[0].isdigit() and k[2].isdigit() and (k[3] or "0").isdigit()): raise ValueError
                b = blds.get(k); last = k
                if b is None:
                    b = blds[k] = [(x[EUP] + " " + x[RI]).strip(), {}, {}]   # 읍·면·동·리, 건물 동마다 사람이 사는 층(비트), 면적마다 금액
                    regions.setdefault(k[0][:5], (x[SD].strip(), x[SG].strip()))
            a = sqm.get(x[AREA])
            if a is None:
                v = float(x[AREA])   # 1㎡도 안 되거나 터무니없이 큰 면적은 틀린 줄로 본다
                if not 1 <= v < 5000: raise ValueError
                a = sqm[x[AREA]] = int(v)   # 실거래가와 같이 소수점 아래를 버린다(fetch_aptprice.tidy)
            p = int(x[PRICE])
            if p < 10000: raise ValueError
            u = flr.get(x[UNIT])
            if u is None: u = flr[x[UNIT]] = floor(x[UNIT])
            d = (x[COMPLEX], x[DONG]); b[1][d] = b[1].get(d, 0) | (1 << u if u else 0)
            (b[2].get(a) or b[2].setdefault(a, array.array("q"))).append(p)
            if x[Y] != year or x[M] != month: year, month = x[Y], x[M]; days.add((year, month))
        except ValueError:
            bad += 1; last = None
            if bad <= 3: print(f"틀린 줄 {n + 1}: {x[:20]}", file=sys.stderr)
    return blds, regions, n, bad, days, tee.h.hexdigest()


def tidy(blds, regions, year, day):
    """건물과 면적 → (파일 이름마다 내용, 건물 수)"""
    by, count = {}, 0
    for (code, sp, main, sub, block, raw), (dong, floors, areas) in blds.items():
        lot = lot_of(sp, main, sub, block.strip())
        h = by.setdefault(code[:5], {}).setdefault((dong, lot, name_of(raw, lot)), [(sp == "1", int(main), int(sub or 0)), {}, {}, raw])
        for k, v in floors.items(): h[1][(raw, *k)] = h[1].get((raw, *k), 0) | v
        for a, v in areas.items(): h[2].setdefault(a, array.array("q")).extend(v)
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode()
    files, index = {}, []
    for code, hs in sorted(by.items()):
        full, name = regions[code]
        if full not in SIDO: raise Failed(f"모르는 시·도 {full}({code})")
        sido, name = SGG.get(code) or (SIDO[full], name)
        if SIDO[full] != sido or not name: raise Failed(f"{code}의 이름이 맞지 않음: {full} {regions[code][1]}")
        dongs = sorted({k[0] for k in hs}); at = {d: i for i, d in enumerate(dongs)}; rows = []
        for (dong, lot, nm), (order, floors, areas, raw) in sorted(hs.items(), key=lambda x: (x[0][0], x[1][0], x[0][1], x[0][2])):
            line = []
            for a, v in sorted(areas.items()):
                v = sorted(v); n = len(v); line.append([a, n, v[0] // 10000, (v[(n - 1) // 2] + v[n // 2]) // 20000, v[-1] // 10000])
            rows.append([at[dong], lot, nm, kind(max(f.bit_count() for f in floors.values()), sum(x[1] for x in line), raw), line])
        files[f"p-{code}.json"] = dump({"y": year, "s": sido, "n": name, "d": dongs, "h": rows}); count += len(rows)
        index.append([code, sido, name + (f" (지금 {NOW[code]})" if code in NOW else "")])
    files["p-index.json"] = dump({"y": year, "d": day, "r": index})
    return files, count


def made():
    """있는 묶음의 연도. 없거나 못 읽으면 0"""
    try:
        with zipfile.ZipFile(OUT) as z: return int(json.loads(z.read("p-index.json"))["y"])
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile, zlib.error): return 0


def late(now):
    """묶음이 없거나 지난해 것이면 그 까닭. 배포는 지난 묶음을 계속 쓰므로, 포털이 바뀌어 새해 파일을 못 받고 있어도 여기서만 드러난다"""
    y = made()
    return "공시가격 묶음이 하나도 없습니다" if not y else f"{now.year}년 공시가격이 아직 들어오지 않아 {y}년 것을 쓰고 있습니다" if now.month >= LATE and y < now.year else ""


def make(f, want=None, loose=False):
    """열린 CSV → 파일들. want는 포털 설명에 적힌 건수와 해시. 2026년 설명의 해시는 CSV의 것이지만 압축 파일의 것이어도 맞는 것으로 본다"""
    t = time.monotonic(); blds, regions, n, bad, days, sha = read(f); want = want or {}; since = max(MIN_YEAR, made())
    print(f"읽음 {n:,}줄, 틀린 줄 {bad}, 시·군·구 {len(regions)}곳, 기준 {sorted(days)}, SHA-256 {sha}, {time.monotonic() - t:.0f}초", flush=True)
    wrong = []
    if bad: wrong.append(f"틀린 줄 {bad}개")
    if len(days) != 1: wrong.append(f"기준연도와 월이 {len(days)}가지")
    if not loose:
        if want.get("rows") and n != want["rows"]: wrong.append(f"줄 수가 설명과 다름({n:,}, 설명은 {want['rows']:,})")
        if want.get("sha") and want["sha"] not in (sha, want.get("zip")): wrong.append("SHA-256이 설명과 다름")
        if n < MIN_ROWS: wrong.append(f"줄이 {n:,}개뿐")
        if len(regions) < MIN_SGG: wrong.append(f"시·군·구가 {len(regions)}곳뿐")
        gone = sorted(set(SIDO.values()) - {SIDO.get(x[0]) for x in regions.values()})
        if gone: wrong.append("빠진 시·도: " + ", ".join(gone))
        if len(days) == 1 and min(days)[0] < str(since): wrong.append(f"{min(days)[0]}년 자료라 지금 쓰는 {since}년보다 앞섬")
    if wrong: raise Failed(", ".join(wrong))
    (y, m), = days
    if not re.fullmatch(r"20\d\d", y) or not re.fullmatch(r"0[1-9]|1[0-2]", m): raise Failed(f"기준일 {y}-{m}")
    files, count = tidy(blds, regions, int(y), f"{y}{m}01"); big = max((k for k in files if k != "p-index.json"), key=lambda k: len(files[k]))
    print(f"셈함 건물 {count:,}곳, 파일 {len(files)}개 {sum(map(len, files.values())) / 1e6:.1f}MB, 가장 큰 것 {big} {len(files[big]) / 1e3:.0f}KB, {time.monotonic() - t:.0f}초", flush=True)
    return files


def from_zip(path, want=None):
    """압축 안에는 자료 CSV 말고도 견본 CSV와 설명 그림이 있다. 가장 큰 CSV가 자료다"""
    with zipfile.ZipFile(path) as z:
        all_csv = [i for i in z.infolist() if i.filename.lower().endswith(".csv")]
        if not all_csv: raise Failed("압축 안에 CSV가 없음")
        if want and want["sha"]:
            with open(path, "rb") as f: want = {**want, "zip": hashlib.file_digest(f, "sha256").hexdigest()}
        with z.open(max(all_csv, key=lambda i: i.file_size)) as f: return make(f, want)


# ---------- 쓰기 ----------

def put_zip(files, path):
    """같은 자료면 같은 묶음이 나오게 날짜를 고정한다"""
    tmp = path + ".tmp"
    try:
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
            for k, v in sorted(files.items()):
                i = zipfile.ZipInfo(k, (1980, 1, 1, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED; i.external_attr = 0o644 << 16; z.writestr(i, v)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp): os.remove(tmp)
    print(f"{path} {os.path.getsize(path) / 1e6:.1f}MB", flush=True)


def put_dir(files, path):
    os.makedirs(path, exist_ok=True)
    for k in os.listdir(path):
        if re.fullmatch(r"p-(index|\d{5})\.json", k) and k not in files: os.remove(os.path.join(path, k))
    for k, v in files.items():
        with open(os.path.join(path, k), "wb") as f: f.write(v)
    print(f"{path}에 파일 {len(files)}개", flush=True)


def main():
    ap = argparse.ArgumentParser(); g = ap.add_mutually_exclusive_group()
    g.add_argument("--id", action="store_true"); g.add_argument("--late", action="store_true"); g.add_argument("--zip"); g.add_argument("--csv"); ap.add_argument("--out", help="묶지 않고 이 폴더에 쓴다"); a = ap.parse_args()
    if a.csv and not a.out: ap.error("--csv는 --out과 같이 씁니다")
    num = ""
    if a.late:
        why = late(datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))); print(why or f"{made()}년 공시가격을 쓰고 있습니다"); return 1 if why else 0
    try:
        if a.id: print(info()["id"]); return 0
        if a.csv:
            with open(a.csv, "rb") as f: files = make(f, loose=True)
        elif a.zip: files = from_zip(a.zip)
        else:
            f = info(); num = f["id"]; print(f"포털 파일 {f['id']}, 설명의 건수 {f['rows']}, SHA-256 {f['sha']}", flush=True)
            with tempfile.TemporaryDirectory() as d: p = os.path.join(d, "price.zip"); download(f, p); files = from_zip(p, f)
    except Unreachable as e: print(f"공시가격: 포털에서 받지 못함({e})", file=sys.stderr); return 3
    except Changed as e: print(f"공시가격: 포털은 열리는데 모양이 다름({e})", file=sys.stderr); return 4
    except (Failed, UnicodeDecodeError, csv.Error, zipfile.BadZipFile, zlib.error) as e: print(f"공시가격: 자료가 이상해 아무것도 만들지 않음({e})", file=sys.stderr); return 1
    (put_dir(files, a.out) if a.out else put_zip(files, OUT))
    if os.environ.get("GITHUB_OUTPUT"): open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8").write(f"changed=true\nid={num}\n")   # 번호는 받은 그 파일의 것. 먼저 물은 뒤에 새 파일이 올라왔을 수 있다
    return 0


if __name__ == "__main__":
    sys.exit(main())
