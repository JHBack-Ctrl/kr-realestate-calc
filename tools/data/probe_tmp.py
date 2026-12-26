#!/usr/bin/env python3
"""새로 신청한 자료의 실제 응답 모양을 보는 임시 시험(머지 전에 지운다). 키와 주소는 찍지 않는다."""
import csv, io, json, os, re, time, urllib.error, urllib.parse, urllib.request
import xml.etree.ElementTree as ET, zipfile

KEY = urllib.parse.unquote(os.environ.get("APPLYHOME_API_KEY", "").strip())
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64)"}


def get(url, q=None, limit=None, timeout=60, data=None):
    t = time.monotonic()
    full = url + ("?" + urllib.parse.urlencode(q) if q else "")
    try:
        with urllib.request.urlopen(urllib.request.Request(full, headers=UA, data=data), timeout=timeout) as r:
            return r.status, r.read(limit) if limit else r.read(), dict(r.headers), time.monotonic() - t
    except urllib.error.HTTPError as e:
        return e.code, e.read(400), {}, time.monotonic() - t
    except Exception as e:
        return 0, type(e).__name__.encode(), {}, time.monotonic() - t


def show(label, *a): print("PROBE", label, "|", *a, flush=True)


def rtms(name, op, code, ym, rows):
    st, raw, _, sec = get(f"https://apis.data.go.kr/1613000/{name}/{op}", {"serviceKey": KEY, "LAWD_CD": code, "DEAL_YMD": ym, "pageNo": 1, "numOfRows": rows})
    try: root = ET.fromstring(raw)
    except ET.ParseError:
        m = re.search(rb"[A-Z]+(?:_[A-Z]+)+", raw)
        return show(op, code, ym, "HTTP", st, "XML 아님", m.group(0).decode() if m else raw[:60].decode("utf-8", "replace").replace(KEY, "***"))
    items = root.findall(".//item")
    show(op, code, ym, "HTTP", st, f"{sec:.1f}초", "결과코드", root.findtext(".//resultCode"), root.findtext(".//resultMsg") or root.findtext(".//returnAuthMsg"), "총", root.findtext(".//totalCount"), "받음", len(items))
    return items


def fields(label, items):
    names = []
    for it in items:
        for c in it:
            if c.tag not in names: names.append(c.tag)
    for n in names:
        vals = [(it.findtext(n) or "").strip() for it in items]
        full = [v for v in vals if v]
        show(label, n, f"채움 {len(full)}/{len(vals)}", "예", sorted(set(full))[:4])


def lh():
    base = "https://apis.data.go.kr/B552555/"
    for upp in ("01", "22", "06"):
        st, raw, _, _ = get(base + "lhLeaseNoticeInfo1/lhLeaseNoticeInfo1", {"ServiceKey": KEY, "PG_SZ": 100, "PAGE": 1, "UPP_AIS_TP_CD": upp, "PAN_ST_DT": "20261020", "PAN_ED_DT": "20261226"})
        try: d = json.loads(raw)
        except ValueError: show("LH목록", upp, "HTTP", st, "JSON 아님"); continue
        box = {}
        for p in d if isinstance(d, list) else [d]: box.update(p if isinstance(p, dict) else {})
        rows = box.get("dsList") or []
        show("LH목록", upp, "ALL_CNT", rows[0].get("ALL_CNT") if rows else None, "받음", len(rows), "칸", sorted(rows[0]) if rows else "")
        seen = set()
        for x in rows:
            kind = (x.get("AIS_TP_CD"), x.get("SPL_INF_TP_CD"))
            if kind in seen or len(seen) >= 7: continue
            seen.add(kind)
            st, raw, _, sec = get(base + "lhLeaseNoticeDtlInfo1/getLeaseNoticeDtlInfo1", {"ServiceKey": KEY, "SPL_INF_TP_CD": x.get("SPL_INF_TP_CD"), "CCR_CNNT_SYS_DS_CD": x.get("CCR_CNNT_SYS_DS_CD"), "PAN_ID": x.get("PAN_ID"), "UPP_AIS_TP_CD": x.get("UPP_AIS_TP_CD"), "AIS_TP_CD": x.get("AIS_TP_CD")})
            try: dd = json.loads(raw)
            except ValueError:
                m = re.search(rb"[A-Z]+(?:_[A-Z]+)+", raw)
                show("LH상세", upp, x.get("AIS_TP_CD_NM"), "HTTP", st, m.group(0).decode() if m else "JSON 아님"); continue
            show("LH상세", upp, x.get("AIS_TP_CD_NM"), x.get("SPL_INF_TP_CD"), x.get("PAN_NM"), "마감", x.get("CLSG_DT"), f"{sec:.1f}초")
            for p in dd if isinstance(dd, list) else [dd]:
                for k, v in (p.items() if isinstance(p, dict) else []):
                    if k in ("dsSch",): continue
                    show("  ", k, json.dumps(v, ensure_ascii=False)[:900])


def file_page(num, want=None):
    st, raw, _, _ = get(f"https://www.data.go.kr/data/{num}/fileData.do", limit=3_000_000)
    html = raw.decode("utf-8", "replace")
    urls = list(dict.fromkeys(re.findall(r'https?://www\.data\.go\.kr/cmm/cmm/fileDownload\.do\?[^"\'<> ]+', html)))
    title = re.search(r"<title>(.*?)</title>", html, re.S)
    show("파일쪽", num, "HTTP", st, title.group(1).strip()[:80] if title else "", "내려받기 주소", len(urls), [u.replace("&amp;", "&")[-90:] for u in urls[:4]])
    return [u.replace("&amp;", "&") for u in urls]


def peek(url, label, limit):
    st, raw, h, sec = get(url, limit=limit, timeout=120)
    show("내려받기", label, "HTTP", st, "길이", h.get("Content-Length"), h.get("Content-Disposition", "")[:160].encode("latin-1", "replace").decode("utf-8", "replace"), h.get("Content-Type"), "받은 바이트", len(raw), f"{sec:.1f}초", "앞", raw[:4])
    return raw


def xlsx_head(raw, label):
    try: z = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile: return show(label, "xlsx 아님")
    show(label, "안의 파일", [(i.filename, i.file_size) for i in z.infolist()][:12])
    ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        with z.open("xl/sharedStrings.xml") as f:
            for _, e in ET.iterparse(f):
                if e.tag.endswith("}si"): ss.append("".join(t.text or "" for t in e.iter() if t.tag.endswith("}t"))); e.clear()
                if len(ss) > 4000: break
    sheet = next((n for n in z.namelist() if n.startswith("xl/worksheets/sheet")), None)
    if not sheet: return
    n = 0
    with z.open(sheet) as f:
        for _, e in ET.iterparse(f):
            if not e.tag.endswith("}row"): continue
            row = []
            for c in e:
                v = c.findtext("{*}v") or "".join(t.text or "" for t in c.iter() if t.tag.endswith("}t"))
                if c.get("t") == "s" and v.isdigit() and int(v) < len(ss): v = ss[int(v)]
                row.append(v[:30])
            show(label, "줄", n + 1, row[:90]); n += 1; e.clear()
            if n >= 4: break


def main():
    if not KEY: return show("키 없음")
    for name, op in (("RTMSDataSvcAptTradeDev", "getRTMSDataSvcAptTradeDev"), ("RTMSDataSvcAptRent", "getRTMSDataSvcAptRent")):
        items = rtms(name, op, "11680", "202611", 1000)
        if items: fields(op, items)
        for code, ym in (("11680", "202612"), ("41135", "202611")):   # 강남구 이번 달, 분당구
            rtms(name, op, code, ym, 9999)
    # 2026년에 바뀐 행정구역 코드가 살아 있는지: 화성 옛 코드, 인천 중구·서구, 광주 서구, 목포
    for code in ("41590", "41591", "41593", "28110", "28260", "28275", "29140", "46110", "12140", "52111", "45111", "51110", "36110"):
        rtms("RTMSDataSvcAptTradeDev", "getRTMSDataSvcAptTradeDev", code, "202611", 1)
    lh()
    # 법정동 코드 전체(행정안전부)
    st, raw, h, sec = get("https://www.code.go.kr/etc/codeFullDown.do", data=urllib.parse.urlencode({"codeseId": "법정동코드", "codeseId_": "", "disuseAt": "0"}).encode())
    show("법정동코드", "HTTP", st, h.get("Content-Type"), len(raw), raw[:4])
    for num in ("3039714", "3073746", "15063424", "15123287"):
        urls = file_page(num)
        if not urls: continue
        if num == "3073746": peek(urls[0], num, 4000); continue
        raw = peek(urls[0], num, None if num == "3039714" else 6_000_000)
        if raw[:2] == b"PK": xlsx_head(raw, num)
        else:
            for enc in ("utf-8-sig", "cp949"):
                try: t = raw.decode(enc); break
                except UnicodeDecodeError: t = ""
            rows = list(csv.reader(io.StringIO(t)))
            show(num, "줄 수", len(rows), rows[:3])
            sgg = [r for r in rows if len(r) > 2 and re.fullmatch(r"\d{10}", r[0]) and r[0].endswith("00000") and not r[0].endswith("00000000")]
            for i in range(0, len(sgg), 12): show(num, "시군구", ["|".join(r[:9]) for r in sgg[i:i + 12]])


main()
