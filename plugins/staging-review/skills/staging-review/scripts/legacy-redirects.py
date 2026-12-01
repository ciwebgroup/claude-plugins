#!/usr/bin/env python3
"""Legacy-URL redirect check (SKILL.md, step 6d-3).

    python3 legacy-redirects.py <work-dir> <old-site-url> <target-url> [--max N] [--paths FILE]
    python3 legacy-redirects.py /tmp/review/examplehvac https://www.examplehvac.com \
        https://examplehvac-stg.ciwebgroup.com

Before cutover, <old-site-url> is still the client's old site. The script reads its
sitemap(s) ONCE (a handful of requests, never a crawl of every page, so it can't trip the
client's firewall), then requests every old path on <target-url> (staging before launch,
the production host after) and follows the redirects itself.

After cutover the old sitemap is gone: pass --paths with a file of old paths (one per
line, from an earlier crawl or a Search Console export); <old-site-url> is then ignored.

Each old path is graded:
  ok        ends on a 200 in one hop or less (or serves 200 directly)
  404       ends on a 4xx/5xx: the visitor and the ranking are lost
  chain     2+ redirect hops before the final page
  generic   lands on the homepage or a top-level hub when the old address named a
            specific service or town (the final page shares under half the old slug's
            words). Review these by hand: some are deliberate retirements.
  loop      redirect loop or more than 5 hops
  error     no answer at all (DNS, TLS or timeout): re-run before reporting

Writes <work-dir>/legacy-redirects.tsv (grade, old path, final path, status, hops) and
prints a summary. Plain GETs only, no form submissions, ~8 requests in flight.
"""
import re
import sys
import subprocess
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

argv = sys.argv[1:]
opts = {}
for flag in ("--max", "--paths"):
    if flag in argv:
        i = argv.index(flag)
        opts[flag] = argv[i + 1]
        del argv[i : i + 2]
args = [a for a in argv if not a.startswith("--")]
if len(args) != 3:
    sys.exit(__doc__)
wd, old, target = args[0], args[1].rstrip("/"), args[2].rstrip("/")
cap = int(opts.get("--max", 5000))
UA = {"User-Agent": "Mozilla/5.0 (staging-review legacy-redirect check)"}
STOP = {"service", "services", "and", "the", "in", "of", "html", "htm", "php", "page"}


def get(url, body=False):
    """One GET with curl (the skill already needs it; macOS Python often lacks CA certs).
    Returns (status, Location, body bytes). Status 0 = no answer (DNS, TLS, timeout)."""
    cmd = ["curl", "-s", "--max-time", "20", "-A", UA["User-Agent"], "-o", "-" if body else "/dev/null",
           "-w", "\n%{http_code} %{redirect_url}", url]
    try:
        out = subprocess.run(cmd, capture_output=True, timeout=30).stdout
    except Exception:
        return 0, None, b""
    data, _, meta = out.rpartition(b"\n")
    parts = meta.decode("utf-8", "ignore").split(" ", 1)
    status = int(parts[0]) if parts[0].isdigit() else 0
    loc = parts[1].strip() if len(parts) > 1 and parts[1].strip() else None
    return status, loc, data


def sitemap_paths(url, seen):
    if url in seen or len(seen) > 50:
        return set()
    seen.add(url)
    status, _, body = get(url, body=True)
    if status != 200:
        return set()
    locs = re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", body.decode("utf-8", "ignore"))
    paths = set()
    for loc in locs:
        if re.search(r"sitemap[^/]*\.xml(\?|$)", loc):
            paths |= sitemap_paths(loc, seen)
        else:
            paths.add(urllib.parse.urlsplit(loc).path or "/")
    return paths


def words(path):
    last = [s for s in path.strip("/").split("/") if s][-1:] or [""]
    return {w for w in re.split(r"[-_.]+", last[0].lower()) if w and w not in STOP and not w.isdigit()}


def follow(path):
    url, hops, seen = target + path, 0, set()
    while True:
        status, loc, _ = get(url)
        if status in (301, 302, 307, 308) and loc:
            hops += 1
            url = urllib.parse.urljoin(url, loc)
            if url in seen or hops > 5:
                return "loop", url, status, hops
            seen.add(url)
            continue
        final = urllib.parse.urlsplit(url).path or "/"
        if status == 0:
            return "error", final, status, hops
        if status != 200:
            return "404", final, status, hops
        if hops >= 2:
            return "chain", final, status, hops
        before, after = words(path), words(final)
        shallow = final.strip("/").count("/") == 0
        if hops and before and shallow and len(before & after) < len(before) / 2:
            return "generic", final, status, hops
        return "ok", final, status, hops


paths = set()
if "--paths" in opts:
    for line in open(opts["--paths"]):
        line = line.strip()
        if line:
            paths.add(urllib.parse.urlsplit(line).path if "://" in line else line)
else:
    for sm in ("/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"):
        paths |= sitemap_paths(old + sm, set())
paths = sorted(p for p in paths if p not in ("", "/"))[:cap]
if not paths:
    sys.exit(f"No sitemap URLs found on {old}. Get the legacy URL list another way (old crawl, GSC export).")

with ThreadPoolExecutor(8) as ex:
    rows = list(ex.map(lambda p: (p,) + follow(p), paths))

order = {"error": 0, "404": 1, "loop": 2, "generic": 3, "chain": 4, "ok": 5}
rows.sort(key=lambda r: (order[r[1]], r[0]))
with open(f"{wd}/legacy-redirects.tsv", "w") as f:
    f.write("grade\told_path\tfinal_path\tstatus\thops\n")
    for p, grade, final, status, hops in rows:
        f.write(f"{grade}\t{p}\t{final}\t{status}\t{hops}\n")

count = {g: sum(1 for r in rows if r[1] == g) for g in order}
print(
    f"{len(rows)} legacy URLs on {target}: ok {count['ok']}, 404 {count['404']}, "
    f"generic {count['generic']}, chain {count['chain']}, loop {count['loop']}, error {count['error']} "
    f"-> {wd}/legacy-redirects.tsv"
)
