#!/usr/bin/env python3
"""새로 신청한 자료의 실제 응답 모양을 보는 임시 시험(머지 전에 지운다). 키와 주소는 찍지 않는다."""
import io, json, os, re, time, urllib.error, urllib.parse, urllib.request, zipfile

KEY = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)"}
LH = "https://apis.data.go.kr/B552555/"


def get(url, q=None, data=None, tries=4):
    full = url + ("?" + urllib.parse.urlencode(q) if q else "")
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(full, headers=UA, data=data), timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e: err = f"HTTP {e.code}"
        except Exception as e: err = type(e).__name__
        time.sleep(1 + 2 * i)
    print("PROBE 실패", err, flush=True)
    return b""


def show(label, *a): print("PROBE", label, "|", *a, flush=True)


def codes():
    raw = get("https://www.code.go.kr/etc/codeFullDown.do", data=urllib.parse.urlencode({"codeseId": "법정동코드", "codeseId_": "", "disuseAt": "0"}).encode())
    try: z = zipfile.ZipFile(io.BytesIO(raw)); t = z.read(z.namelist()[0]).decode("cp949")
    except Exception as e: return show("코드", type(e).__name__)
    rows = [l.split("\t") for l in t.splitlines()]
    show("코드", "줄", len(rows), rows[:2])
    sgg = [(r[0][:5], r[1], r[2].strip()) for r in rows[1:] if len(r) >= 3 and r[0].endswith("00000") and r[0][2:5] != "000"]
    live = [f"{c}={n}" for c, n, s in sgg if s == "존재"]
    show("코드", "존재하는 시군구", len(live))
    for i in range(0, len(live), 40): print("SGG", "|".join(live[i:i + 40]), flush=True)
    show("코드", "세종", [r for r in rows if len(r) > 2 and r[0].startswith("36") and r[0].endswith("00000")][:4])


def lh():
    for upp in ("01", "05", "06"):
        rows = []
        for page in (1, 2, 3):
            raw = get(LH + "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"ServiceKey": KEY, "PG_SZ": 100, "PAGE": page, "UPP_AIS_TP_CD": upp, "PAN_ST_DT": "20261012", "PAN_ED_DT": "20261226"})
            box = {}
            try:
                for p in json.loads(raw): box.update(p)
            except (ValueError, TypeError): break
            got = box.get("dsList") or []; rows += got
            show("LH목록", upp, "쪽", page, "ALL_CNT", got[0].get("ALL_CNT") if got else None, "받음", len(got), "서로 다른 공고", len({x["PAN_ID"] for x in rows}))
            if len(got) < 100: break
        seen = {}
        for x in rows:
            kind = (x.get("AIS_TP_CD_NM"), x.get("SPL_INF_TP_CD"))
            if seen.get(kind, 0) >= 2 or len(seen) >= 12: continue
            seen[kind] = seen.get(kind, 0) + 1
            raw = get(LH + "lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1", {"ServiceKey": KEY, "SPL_INF_TP_CD": x.get("SPL_INF_TP_CD"), "CCR_CNNT_SYS_DS_CD": x.get("CCR_CNNT_SYS_DS_CD"), "PAN_ID": x.get("PAN_ID"), "UPP_AIS_TP_CD": x.get("UPP_AIS_TP_CD"), "AIS_TP_CD": x.get("AIS_TP_CD")})
            box = {}
            try:
                for p in json.loads(raw): box.update(p)
            except (ValueError, TypeError): show("LH상세", upp, kind, "못 읽음"); continue
            show("LH상세", upp, kind, x.get("PAN_NM"), "공고", x.get("PAN_NT_ST_DT"), "마감", x.get("CLSG_DT"), x.get("PAN_SS"), "묶음", sorted(k for k in box if not k.endswith("Nm") and k != "resHeader"))
            show("  일정", json.dumps(box.get("dsSplScdl"), ensure_ascii=False)[:700]); show("  이름", json.dumps(box.get("dsSplScdlNm"), ensure_ascii=False)[:500])


def file_hint(num):
    html = get(f"https://www.data.go.kr/data/{num}/fileData.do").decode("utf-8", "replace")
    hits = re.findall(r"fn_fileDataDown\([^)]{0,200}\)|uddi:[0-9a-f-]{30,60}", html)
    show("파일", num, len(html), list(dict.fromkeys(hits))[:4], re.findall(r'"dateModified"\s*:\s*"[^"]*"', html)[:2])


codes(); lh(); file_hint("3039714"); file_hint("3073746")
