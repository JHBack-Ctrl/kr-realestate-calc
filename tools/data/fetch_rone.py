#!/usr/bin/env python3
"""주간 아파트 매매·전세가격지수 받기(2026-12-31). 한국부동산원 부동산통계정보시스템(R-ONE) 공개 API.

전국주택가격동향조사의 주간 지수를 받아 tools/data/rone_week.json에 둔다. 저장소에는 두지 않고(.gitignore) 배포가 캐시로 넘긴다. 빌드(pages_weekly.py)가 apt-weekly.html의 변동률을 그린다.
- 새 주는 목요일 오후에 나온다. 배포 때마다 마지막으로 받은 주부터만 물어 새 주가 있으면 이어 붙인다. 마지막 주의 값이 지난번과 다르면(기준 시점이 바뀌거나 고친 것) 처음부터 다시 받는다.
- 변동률은 앞 주 지수와 견준 값이고 소수 둘째 자리까지다. 부동산원이 발표하는 숫자와 같다(2026년 12월 14·21일 서울 -0.10·-0.11%로 맞춰 봄).
- 열쇠는 환경변수 RONE_API_KEY. 주소에 실리므로 주소와 예외 원문은 찍지 않는다.
- 이상하면 하나도 고치지 않고 지난 자료를 쓴다.
"""
import datetime, http.client, json, os, sys, urllib.error, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "rone_week.json")
KST = datetime.timezone(datetime.timedelta(hours=9))
TABLES = {"sale": "T244183132827305", "rent": "T247713133046872"}
WEEKS, PAGE, TRIES = 14, 1000, 3   # 두는 주(변동률은 13주), 한 번에 받는 줄, 다시 묻는 횟수
SGG = json.load(open(os.path.join(HERE, "sgg.json"), encoding="utf-8"))
BIG = {"전국": "전국", "수도권": "수도권", "지방권": "그 외 지역"}


class Failed(Exception):
    """받기 실패. 문구에는 주소나 열쇠를 넣지 않는다"""


def call(key, table, start, page):
    q = {"KEY": key, "Type": "json", "STATBL_ID": table, "DTACYCLE_CD": "WK", "START_WRTTIME": start, "END_WRTTIME": f"{int(start[:4]) + 1}53", "pIndex": page, "pSize": PAGE}
    why = ""
    for _ in range(TRIES):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do?" + urllib.parse.urlencode(q), headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r: raw = r.read()
            b = json.loads(raw)["SttsApiTblData"]; return int(b[0]["head"][0]["list_total_count"]), b[1]["row"]
        except urllib.error.HTTPError as e: why = f"HTTP {e.code}"
        except (OSError, http.client.HTTPException) as e: why = type(e).__name__
        except (ValueError, KeyError, IndexError, TypeError): why = "자료가 아닌 응답"
    raise Failed(why)


def rows(key, table, start):
    out, page = [], 1
    while True:
        n, got = call(key, table, start, page); out += got; page += 1
        if len(out) >= n: return out
        if not got or page > 20: raise Failed("쪽이 모자람")


def codes():
    """부동산원 지역 이름(「서울>강북지역>도심권>종로구」) → 시·군·구 코드 또는 시·도 이름"""
    by = {tuple(v): c for c, v in SGG.items()}; sidos = {v[0] for v in SGG.values()}
    def code(name):
        if name in BIG: return BIG[name]
        p = name.split(">"); sido = p[0]
        if sido == "전남광주":   # 광주와 전남은 자료가 하나의 시·도로 온다
            if len(p) == 1: return "광주·전남"
            sido, p = "광주·전남", p[1:]
            if len(p) == 1: return None
        rest = " ".join(x for x in p[1:] if not x.endswith(("권", "지역")))
        if not rest: return ("36110" if sido == "세종" else sido if sido in sidos else None) if len(p) == 1 else None
        return by.get((sido, rest))
    return code


def tidy(got):
    """줄 목록 → ({주: 날짜}, {지역: {주: 지수}})"""
    code, weeks, val = codes(), {}, {}
    for r in got:
        try: w, d, v = str(r["WRTTIME_IDTFR_ID"]), datetime.date.fromisoformat(r["WRTTIME_DESC"]).isoformat(), r["DTA_VAL"]
        except (KeyError, ValueError, TypeError): raise Failed("줄의 모양이 다름")
        c = code(str(r.get("CLS_FULLNM")))
        weeks[w] = d
        if c and v not in (None, ""): val.setdefault(c, {})[d] = round(float(v), 6)
    return weeks, val


def check(new, old):
    ws = new["weeks"]
    if len(ws) < 3 or ws != sorted(set(ws)): raise Failed("주가 모자람")
    for k in TABLES:
        s = new[k]
        if "전국" not in s or "서울" not in s or sum(c in SGG for c in s) < 150: raise Failed("지역이 모자람")
        for v in s.values():
            if len(v) != len(ws): raise Failed("주 수가 다름")
            if any(a and b and not (a > 0 and abs(b / a - 1) < .08) for a, b in zip(v, v[1:])): raise Failed("값이 이상함")
        if s["전국"][-1] is None or s["서울"][-1] is None: raise Failed("마지막 주가 비어 있음")
    if old and ws[-1] < old["weeks"][-1]: raise Failed("지난 자료보다 옛것")


def refresh(key, now, old, get=rows):
    first = (now - datetime.timedelta(days=7 * WEEKS + 2)).isocalendar(); base = f"{first[0]}{first[1]:02d}"
    start = old["last"] if old else base
    for start in dict.fromkeys((start, base)):
        got = {k: tidy(get(key, t, start)) for k, t in TABLES.items()}
        ends = {max(w) if w else "" for w, _ in got.values()}
        if len(ends) != 1 or not max(ends): raise Failed("매매와 전세의 마지막 주가 다름")
        if old and start == old["last"]:   # 마지막 주부터 이어 붙인다. 그 주의 값이 바뀌었으면 처음부터
            at = old["weeks"][-1]
            if any(v[-1] is not None and got[k][1].get(c, {}).get(at) != v[-1] for k in TABLES for c, v in old[k].items()): old = None; continue
        break
    weeks = sorted(set(got["sale"][0].values()) | set(old["weeks"] if old and start == old["last"] else []))
    new = {"fetched": now.strftime("%Y-%m-%d"), "last": max(ends), "weeks": weeks[-WEEKS:]}
    for k in TABLES:
        had = {c: dict(zip(old["weeks"], v)) for c, v in old[k].items()} if old and start == old["last"] else {}
        all_ = {c: {**had.get(c, {}), **got[k][1].get(c, {})} for c in {**had, **got[k][1]}}
        new[k] = {c: [all_[c].get(w) for w in new["weeks"]] for c in sorted(all_)}
    return new


def load(p):
    try: d = json.load(open(p, encoding="utf-8")); return d if d["weeks"] and d["last"] and all(k in d for k in TABLES) else None
    except (OSError, ValueError, KeyError, TypeError): return None


def main():
    now, old, key = datetime.datetime.now(KST), load(OUT), os.environ.get("RONE_API_KEY", "").strip()
    if not key: print("::notice::RONE_API_KEY가 없어 주간 변동률을 받지 않습니다"); return 0 if old else 1
    try:
        new = refresh(key, now, old); check(new, old)
        if old and all(new[k] == old[k] for k in ("weeks", *TABLES)): new["fetched"] = old["fetched"]   # 값이 그대로면 받은 날도 그대로
        with open(OUT, "w", encoding="utf-8", newline="\n") as f: json.dump(new, f, ensure_ascii=False, separators=(",", ":"))
        print(f"주간 변동률 {new['weeks'][-1]}까지 {len(new['weeks'])}주, 시·군·구 {sum(c in SGG for c in new['sale'])}곳"); return 0
    except Failed as e: print(f"::warning::주간 변동률을 받지 못했습니다: {e}"); return 1


if __name__ == "__main__": sys.exit(main())
