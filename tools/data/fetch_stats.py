#!/usr/bin/env python3
"""부동산 통계 받기(2026-12-31). 한국부동산원 부동산통계정보시스템(R-ONE) 공개 API.

「부동산 통계」 쪽(housing-stats.html)에 쓰는 달·분기 통계를 tools/data/rstats.json에 모은다. 저장소에는 두지 않고(.gitignore) aptprice.yml이 하루 한 번 받아 캐시(rstats-…)로 배포에 넘긴다.
- 서버가 짧은 사이에 여러 번 물으면 연결을 끊고, 10분쯤 응답을 멈추기도 한다(2026-12-31). 하나씩 GAP초 간격으로 묻고, 끊기면 WAIT초 쉬었다 다시 묻는다. 끝내 못 받은 통계는 나머지를 다 물은 뒤 한 번 더 묻는다.
  정한 시간(--seconds)이 지나면 거기까지만 저장하고 다음 날 이어 받는다.
- 새 달이 나왔을 때를 먼저 묻고(이미 있으면 묻지 않는다), 남은 시간에 지난 달을 KEEP만큼 거꾸로 채운다.
- 새 달을 물을 때 앞 두 달도 같이 받아 고쳐진 값으로 바꾼다. 지수의 기준 시점이 바뀌었으면(겹친 달의 값이 크게 다름) 그 통계를 처음부터 다시 받는다.
- 열쇠는 환경변수 RONE_API_KEY. 주소에 실리므로 주소와 예외 원문은 찍지 않는다.

자료 모양: {"fetched": 날짜, "s": {통계: {"p": [달, 옛것부터], "d": {지역: [값, …]}}}}. 지역은 시·군·구 코드, 시·도 이름, 전국·수도권·그 외 지역.
나이대별 매수는 지역 대신 「서울|30대」처럼 적는다.
"""
import argparse, datetime, http.client, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from fetch_rone import KST, SGG, codes

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "rstats.json")
GAP, SLOW, WAIT, TRIES, PAGE = 12, 30, 40, 3, 1000   # 한 번 끊기면 그날은 SLOW초 간격으로
KEEP = {"MM": 37, "QY": 13}   # 두는 달·분기 수. 지수는 하나가 더 있어야 3년 치 변동률이 나온다
SIDO = ["서울", "부산", "대구", "인천", "광주·전남", "대전", "울산", "세종", "경기", "강원", "충북", "충남", "전북", "경북", "경남", "제주"]
# 통계: (표, 주기, 한 번에 묻는 달 수, 그 밖). item = 항목 번호(땅값은 변동률 100001, 올해 누계 100002), grp = 지역이 그룹 칸에 있음, cls = 이 분류만, each = 지역마다 따로 물음(표가 커서), idx = 지수
STATS = {
    "sale": ("A_2024_00045", "MM", 5, {"idx": 1}), "jeonse": ("A_2024_00050", "MM", 5, {"idx": 1}), "wolse": ("A_2024_00054", "MM", 5, {"idx": 1}),
    "real": ("A_2024_00178", "MM", 32, {"idx": 1}), "offi": ("A_2024_00615", "MM", 10, {"idx": 1, "grp": 1, "cls": "전체"}),
    "trade": ("A_2024_00554", "MM", 3, {"item": 100001}),
    "shop": ("TT248473134635539", "QY", 3, {"idx": 1}),
    "price": ("A_2024_00060", "MM", 6, {}), "jprice": ("A_2024_00064", "MM", 6, {}), "ratio": ("A_2024_00072", "MM", 6, {}),
    "demand": ("A_2024_00076", "MM", 30, {}), "landtrade": ("A_2024_00536", "MM", 3, {"item": 100001}),
    "yield": ("T245503133561624", "MM", 10, {"grp": 1, "cls": "전체"}),
    "vac": ("T267693143622612", "QY", 3, {"old": "T249633134845544", "from": "202603"}), "svac": ("T262053143683833", "QY", 3, {"old": "T241833134686576", "from": "202603"}),
    "land": ("A_2024_00903", "MM", 37, {"each": "cls", "item": 100001}), "age": ("A_2024_00610", "MM", 37, {"each": "grp", "item": 100001}),
}
OLDEST = {"vac": "202403", "svac": "202403"}   # 표본이 바뀌기 전 자료는 잇지 않는다


class Failed(Exception):
    """받기 실패. 문구에는 주소나 열쇠를 넣지 않는다"""


class Out(Exception):
    """정한 시간이 다 됨"""


def per(c): return 12 if c == "MM" else 4
def move(p, n, c):
    k = int(p[:4]) * per(c) + int(p[4:]) - 1 + n
    return f"{k // per(c)}{k % per(c) + 1:02d}"
def span(a, b, c): return (int(b[:4]) - int(a[:4])) * per(c) + int(b[4:]) - int(a[4:])
def ended(now, c):
    """이미 끝난 마지막 달·분기"""
    return move(f"{now.year}{now.month if c == 'MM' else (now.month - 1) // 3 + 1:02d}", -1, c)


class Client:
    def __init__(self, key, seconds, gap=GAP, wait=WAIT):
        self.key, self.end, self.gap, self.wait, self.last, self.n = key, time.time() + seconds, gap, wait, 0, 0

    def _wait(self, s):
        if time.time() + s > self.end: raise Out
        if s > 0: time.sleep(s)

    def call(self, svc, **q):
        why = ""
        for k in range(TRIES):
            self._wait(self.wait if k else max(0, self.last + self.gap - time.time())); self.n += 1
            try:
                with urllib.request.urlopen(urllib.request.Request(f"https://www.reb.or.kr/r-one/openapi/{svc}.do?" + urllib.parse.urlencode({"KEY": self.key, "Type": "json", **q}), headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r: d = json.loads(r.read())
                if svc in d: return int(d[svc][0]["head"][0]["list_total_count"]), d[svc][1]["row"]
                if (d.get("RESULT") or {}).get("CODE") == "INFO-200": return 0, []   # 해당하는 데이터가 없습니다
                why = "오류 응답"
            except urllib.error.HTTPError as e: why = f"HTTP {e.code}"
            except (OSError, http.client.HTTPException) as e: why = type(getattr(e, "reason", e)).__name__   # 원문에는 주소가 있을 수 있어 종류만
            except (ValueError, KeyError, IndexError, TypeError, AttributeError): why = "자료가 아닌 응답"
            finally: self.last = time.time()
            self.gap = max(self.gap, SLOW)
        raise Failed(why)

    def rows(self, table, cyc, a, b, **q):
        out, page = [], 1
        while True:
            n, got = self.call("SttsApiTblData", STATBL_ID=table, DTACYCLE_CD=cyc, START_WRTTIME=a, END_WRTTIME=b, pIndex=page, pSize=PAGE, **q); out += got; page += 1
            if len(out) >= n: return out
            if not got or page > 9: raise Failed("쪽이 모자람")


def region():
    """부동산원 지역 이름 → 시·군·구 코드나 시·도 이름. 주간 지수와 같은 규칙에 거래 표의 옛 이름과 「지방」을 더한다"""
    base = codes()
    def f(name):
        name = str(name or "")
        if name in ("지방", "비수도권"): return "그 외 지역"
        p = name.split(">")
        if p[0] == "전남광주" and len(p) > 1 and p[1] not in ("광주", "전남"): name = ">".join(["전남광주", "전남" if p[1] == "(구)전남" else "광주" if p[1] == "(구)광주" else "전남", *(p[2:] if p[1].startswith("(구)") else p[1:])])
        return base(name)
    return f


def tidy(key, got, reg=region()):
    """줄 목록 → {달: {지역: 값}}"""
    o, out = STATS[key][3], {}
    for r in got:
        try: p, v = str(r["WRTTIME_IDTFR_ID"]), r["DTA_VAL"]
        except (KeyError, TypeError): raise Failed("줄의 모양이 다름")
        if o.get("item") and int(r["ITM_ID"]) != o["item"]: continue
        if key == "age": c = reg(r["GRP_FULLNM"]); c = f"{c}|{r['CLS_FULLNM'].split('>')[-1]}" if c and c not in SGG or c == "36110" else None
        elif o.get("grp"): c = reg(r["GRP_FULLNM"]) if r["CLS_FULLNM"] == o["cls"] else None
        else: c = reg(r["CLS_FULLNM"])
        if c and v not in (None, ""): out.setdefault(p, {})[c] = round(float(v), 6 if o.get("idx") else 4)
    return out


def ids(cl, key, st):
    """지역마다 따로 묻는 표의 전국·시·도 번호. 한 번 받아 두고 다시 묻지 않는다"""
    if st.get("ids"): return st["ids"]
    table, _, _, o = STATS[key]; reg, tag, page, got = region(), "그룹" if o["each"] == "grp" else "분류", 1, []
    while True:   # 땅값 표는 읍·면·동까지 있어 줄이 많지만 시·도는 앞쪽에 있다
        n, r = cl.call("SttsApiTblItm", STATBL_ID=table, pIndex=page, pSize=PAGE); got += r; page += 1
        out = {}
        for x in got:
            c = reg(x["ITM_FULLNM"]) if x.get("ITM_TAG") == tag else None
            if c in SIDO or c == "전국" or c == "36110": out.setdefault("세종" if c == "36110" else c, x["ITM_ID"])
        if len(out) == len(SIDO) + 1 or len(got) >= n or not r or page > 12: break
    if len(out) < len(SIDO): raise Failed("시·도 번호가 모자람")
    st["ids"] = out; return out


def ask(cl, key, st, a, b):
    table, cyc, _, o = STATS[key]; q = {"ITM_ID": o["item"]} if o.get("item") else {}
    if o.get("each"):
        part = st.get("part") or {}
        if part.get("r") != [a, b]: part = {"r": [a, b], "d": {}}
        st["part"], out = part, {}   # 지역마다 물어 오래 걸리므로 시간이 다 되면 받은 지역까지 두고 다음 날 잇는다
        for c, i in ids(cl, key, st).items():
            if c not in part["d"]: part["d"][c] = tidy(key, cl.rows(table, cyc, a, b, **q, **{"GRP_ID" if o["each"] == "grp" else "CLS_ID": i}))
        for m in part["d"].values():
            for p, v in m.items(): out.setdefault(p, {}).update(v)
        del st["part"]; return out
    got = []
    if o.get("old") and a < o["from"]: got += cl.rows(o["old"], cyc, a, min(b, move(o["from"], -1, cyc)), **q)
    if not o.get("old") or b >= o["from"]: got += cl.rows(table, cyc, max(a, o.get("from", a)), b, **q)
    return tidy(key, got)


def merge(key, st, got, cyc):
    """받은 달을 넣는다. 지수의 겹친 달이 크게 다르면 기준 시점이 바뀐 것이라 지난 값을 버린다"""
    m = {p: {c: v[i] for c, v in st["d"].items() if v[i] is not None} for i, p in enumerate(st["p"])}
    if STATS[key][3].get("idx") and any(m[p].get(c) and abs(v / m[p][c] - 1) > .02 for p in got if p in m for c, v in got[p].items()): m = {}
    m.update(got); ps = sorted(m)[-KEEP[cyc]:]; cs = sorted({c for p in ps for c in m[p]})
    st["p"], st["d"] = ps, {c: [m[p].get(c) for p in ps] for c in cs}


def ok(key, got):
    """전국이나 서울이 없거나 말이 안 되는 값이면 쓰지 않는다"""
    for p, m in got.items():
        if not ({"전국", "서울", "전국|합계"} & set(m)): raise Failed(f"{p}의 전국 값이 없음")
        if STATS[key][3].get("idx") and not all(10 < v < 1000 for v in m.values()): raise Failed(f"{p}의 지수가 이상함")


def step(cl, key, data, now, back):
    """한 통계에서 한 번 물어볼 것을 묻는다. 물은 것이 있으면 True"""
    table, cyc, chunk, o = STATS[key]; st = data["s"].setdefault(key, {"p": [], "d": {}}); new = ended(now, cyc)
    if not back:
        if st["p"] and st["p"][-1] >= new: return False
        b = new; a = move(st["p"][-1], -1, cyc) if st["p"] else move(new, 1 - chunk, cyc)
        if span(a, b, cyc) >= chunk * 2: a = move(b, 1 - chunk, cyc); st["p"], st["d"] = [], {}   # 오래 못 받았으면 최근 것부터 다시
    else:
        if not st["p"] or len(st["p"]) >= KEEP[cyc] or st.get("start"): return False
        b = move(st["p"][0], -1, cyc); a = max(move(b, 1 - chunk, cyc), move(new, 1 - KEEP[cyc], cyc), OLDEST.get(key, "0"))
        if a > b: st["start"] = 1; return False
    if o.get("each") and st["p"] and not st.get("part") and not cl.rows(table, cyc, move(st["p"][-1], 1, cyc), b, ITM_ID=o["item"], **{"GRP_ID" if o["each"] == "grp" else "CLS_ID": ids(cl, key, st)["전국"]}): return True   # 새 달이 아직 안 나왔으면 전국만 묻고 만다
    got = ask(cl, key, st, a, b)
    if back and not got: st["start"] = 1; return True   # 더 옛 자료가 없음
    if got: ok(key, got); merge(key, st, got, cyc); st["at"] = now.strftime("%Y-%m-%d")
    return True


def load(p):
    try: d = json.load(open(p, encoding="utf-8")); return d if isinstance(d.get("s"), dict) else None
    except (OSError, ValueError, AttributeError): return None


def run(cl, data, now):
    bad = set()
    def one(k, back):
        nonlocal bad
        if k in bad: return False
        try: return step(cl, k, data, now, back)
        except Failed as e: print(f"::warning::통계 {k}를 받지 못했습니다: {e}", flush=True); bad.add(k); return False
    try:
        for k in STATS: one(k, False)
        again, bad = list(bad), set()
        for k in again: one(k, False)
        while any([one(k, True) for k in STATS]): pass
    except Out: print(f"시간이 다 되어 여기까지 받았습니다(물은 횟수 {cl.n})")
    return bad


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--seconds", type=int, default=1500); a = ap.parse_args()
    key, now, data = os.environ.get("RONE_API_KEY", "").strip(), datetime.datetime.now(KST), load(OUT) or {"fetched": "", "s": {}}
    if not key: print("::notice::RONE_API_KEY가 없어 부동산 통계를 받지 않습니다"); return 0
    before = json.dumps(data, sort_keys=True); run(Client(key, a.seconds), data, now); changed = json.dumps(data, sort_keys=True) != before
    if changed:
        data["fetched"] = now.strftime("%Y-%m-%d")
        with open(OUT, "w", encoding="utf-8", newline="\n") as f: json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as f: f.write(f"changed={'true' if changed else 'false'}\n")
    for k, s in data["s"].items(): print(f"{k}: {s['p'][0] if s['p'] else '—'}~{s['p'][-1] if s['p'] else '—'} {len(s['p'])}, 지역 {len(s['d'])}")
    return 0


if __name__ == "__main__": sys.exit(main())
