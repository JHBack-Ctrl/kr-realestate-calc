# 이번 달 청약 글(guide-subscription-this-month)에 쓸 단지를 배포 기록에서 뽑는다.
# 쓰는 법: 배포 실행 기록(gh api …/actions/jobs/<id>/logs)을 파일로 받고
#   python3 -I tools/data/pick_month.py <기록 파일> 2027-01 2027-01-01 > tools/data/month_subs.json
# 셋째 값은 그 자료를 받은 날. 단지의 짧은 이름과 시·군·구는 pages_guides6.py의 SHORT에 적는다(없으면 빌드가 멈춤).
import datetime, json, re, sys

KEEP = ("id", "src", "sub", "kind", "name", "region", "addr", "units", "flags", "notice", "rcpt", "special", "r1", "r2", "winner", "contract", "movein")

def main(path, month, got):
    rows = []
    for line in open(path, encoding="utf-8"):
        line = re.sub(r"^\d{4}-\d\d-\d\dT[\d:.]+Z ", "", line)
        if not line.startswith("APPLYHOME {"): continue
        i = json.loads(line[10:]); r = i.get("rcpt") or []
        # 그 달에 접수하는 공고. LH는 임대주택만(상가·토지는 달력에), 1년 내내 받는 공고는 뺀다
        if len(r) != 2 or not (r[0][:7] <= month <= r[1][:7]) or i["src"] in ("lh01", "lh22"): continue
        if i["src"] == "lh06" and r[0][:7] != month: continue
        if (datetime.date.fromisoformat(r[1]) - datetime.date.fromisoformat(r[0])).days > 180: continue
        rows.append({k: i[k] for k in KEEP if i.get(k)})
    rows.sort(key=lambda i: (i["rcpt"], i["id"]))
    print(json.dumps({"month": month, "got": got, "rows": rows}, ensure_ascii=False, indent=1))

if __name__ == "__main__": main(*sys.argv[1:4])
