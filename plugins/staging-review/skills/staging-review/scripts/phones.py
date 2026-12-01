#!/usr/bin/env python3
"""Phone-number inventory for a crawled Hydra site (SKILL.md, step 6d-2).

    python3 phones.py <work-dir> [swap-number ...]

<work-dir> is the folder crawl.sh wrote. Lists every phone number the site shows, in
tel: links and in visible text, with how many pages carry it and an example page.

Pass the number(s) WhatConverts (or the client's call-tracking tool) is set to REPLACE.
Call tracking only swaps the exact number it's told about. Any other number on the site
is never swapped, so calls to it are never counted. Those are flagged "NOT SWAPPED".
Without swap numbers, the script only lists what it found.

Writes <work-dir>/phones.tsv and prints a summary. Reads local files only.
"""
import collections
import glob
import os
import re
import sys

wd = sys.argv[1]
swap = {re.sub(r"\D", "", n)[-10:] for n in sys.argv[2:]}
PHONE = re.compile(r"(?<!\d)(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})(?!\d)")

tel_pages = collections.defaultdict(set)
text_pages = collections.defaultdict(set)
for f in glob.glob(os.path.join(wd, "pages", "*.html")):
    page = os.path.basename(f)[:-5].replace("_", "/") or "/"
    page = "/" if page == "/home" else page
    raw = open(f, encoding="utf-8", errors="ignore").read()
    for m in re.finditer(r'href=["\']tel:([^"\']+)', raw):
        digits = re.sub(r"\D", "", m.group(1))[-10:]
        if len(digits) == 10:
            tel_pages[digits].add(page)
    txt_file = f[:-5] + ".txt"
    if os.path.exists(txt_file):
        for m in PHONE.finditer(open(txt_file, encoding="utf-8", errors="ignore").read()):
            text_pages["".join(m.groups())].add(page)

numbers = sorted(set(tel_pages) | set(text_pages), key=lambda n: -len(tel_pages[n] | text_pages[n]))
fmt = lambda n: f"({n[:3]}) {n[3:6]}-{n[6:]}"
with open(os.path.join(wd, "phones.tsv"), "w") as out:
    out.write("number\ttel_link_pages\ttext_pages\tstatus\texample_page\n")
    for n in numbers:
        status = "" if not swap else ("swapped" if n in swap else "NOT SWAPPED")
        example = sorted(tel_pages[n] | text_pages[n])[0]
        out.write(f"{fmt(n)}\t{len(tel_pages[n])}\t{len(text_pages[n])}\t{status}\t{example}\n")
        print(f"{fmt(n)}  tel: {len(tel_pages[n]):>4} pages  text: {len(text_pages[n]):>4} pages  {status}  e.g. {example}")
if not numbers:
    print("No phone numbers found. Check the crawl ran and that numbers aren't rendered only by JavaScript.")
missing = swap - set(numbers)
for n in sorted(missing):
    print(f"{fmt(n)}  is a swap number but appears nowhere on the site: tracking will never trigger")
