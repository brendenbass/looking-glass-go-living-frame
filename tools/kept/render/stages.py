import json, re, sys
# stages.py <job log> <start HH:MM:SS> : stage times of one run of the daily job, from its own log lines
log, start = sys.argv[1], sys.argv[2]
lines, on = [], False
for l in open(log):
    if l.startswith(start) and "==== run started" in l:
        on = True
    if on:
        lines.append(l.rstrip("\n"))
        if re.match(r"^\S+ ==== (pushed|failed|unchanged|busy|refused|restarted)", l):
            break
def t(l):
    h, m, s = map(int, l[:8].split(":"))
    return h * 3600 + m * 60 + s
def find(pat):
    for l in lines:
        if re.search(pat, l):
            return l
    return None
t0 = t(lines[0])
marks = {}
for key, pat in [("forecast", r" forecast for "), ("checkGo", r" on the Go: \d+ show files"), ("renderStart", r" render: node "), ("renderDone", r" render done in "), ("manifest", r" manifest checked"), ("space", r" free on the Go"), ("reuse", r" re-used on the Go: \d+ of"), ("copyDone", r" copy done: "), ("verified", r" md5 of all \d+ files matched"), ("end", r" ==== (pushed|failed|unchanged|busy|refused|restarted)")]:
    l = find(pat)
    marks[key] = (t(l) if l else None, l)
def d(a, b):
    return None if marks[a][0] is None or marks[b][0] is None else marks[b][0] - marks[a][0]
out = {
    "forecast": marks["forecast"][0] - t0,
    "checkGo": d("forecast", "checkGo"),
    "render": d("renderStart", "renderDone"),
    "manifestAndSpace": d("renderDone", "space"),
    "copyOnGo": d("space", "reuse") if marks["reuse"][0] else 0,
    "copyWifi": d("reuse" if marks["reuse"][0] else "space", "copyDone"),
    "verifyMd5": d("copyDone", "verified"),
    "swapRestart": d("verified", "end"),
    "total": marks["end"][0] - t0,
}
for k in ["renderDone", "reuse", "copyDone", "end"]:
    if marks[k][1]:
        out[k + "Line"] = marks[k][1][9:200]
print(json.dumps(out, indent=1))
for l in lines:
    if re.search(r"re-used|copied |clip store|free on the Go|on the Go: (CLEARED|KEPT|SWAPPED|RESTART)|filming took|done in", l):
        print("  " + l[:170])
