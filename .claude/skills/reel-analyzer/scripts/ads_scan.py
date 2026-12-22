#!/usr/bin/env python3
"""Rank competitors' paid ads by how long they have been running, and flag risky claims.

Usage:
  python3 ads_scan.py ads.csv [--today YYYY-MM-DD] [--out ads_report.md]

ads.csv columns (header row; leave a cell empty when unknown):
  platform, advertiser, library_id, start_date (YYYY-MM-DD), active (yes/no),
  versions (number of ads using the creative, 1 if none shown), format (video/image/carousel),
  length_s, hook (first line or first words on screen), primary_text, cta, landing_url, notes

Why longevity: ad libraries do not show spend or results for commercial ads in most
countries, but advertisers stop ads that lose money. An ad still active after 30+ days,
especially with several versions, is the best public sign that it pays. It is a sign,
not proof: the report says so.
"""
import argparse, csv, datetime as dt, re, statistics as st
from collections import Counter, defaultdict

import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compliance import flags as compliance_flags  # one shared rule list (scripts/compliance.py)


def days(start, today):
    try:
        return (today - dt.date.fromisoformat(start.strip())).days
    except Exception:
        return None


def tier(d, versions):
    if d is None:
        return "unknown"
    if d >= 90:
        return "proven (90+ days)"
    if d >= 30:
        return "likely working (30-89 days)" + (" + versions" if versions > 1 else "")
    return "testing (<30 days)"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--today", default=dt.date.today().isoformat())
    ap.add_argument("--out", default="ads_report.md")
    a = ap.parse_args()
    today = dt.date.fromisoformat(a.today)

    with open(a.csv, newline="", encoding="utf-8-sig") as fh:
        ads = list(csv.DictReader(fh))
    for ad in ads:
        if None in ad:
            raise SystemExit(f"Row for {ad.get('advertiser')} has extra columns: put quotes around text with commas.")
        ad["cta"] = (ad.get("cta") or "").strip().capitalize()
        ad["days"] = days(ad.get("start_date", ""), today)
        try:
            ad["v"] = int(float(ad.get("versions") or 1))
        except ValueError:
            ad["v"] = 1
        ad["tier"] = tier(ad["days"], ad["v"])
        text = " ".join(ad.get(k, "") or "" for k in ("hook", "primary_text", "cta", "notes")).lower()
        ad["flags"] = [name for name, _why, _hit in compliance_flags(text)]

    ads.sort(key=lambda x: (x["days"] is None, -(x["days"] or 0), -x["v"]))
    out = [f"# Paid competition scan ({len(ads)} ads, as of {today})", "",
           "Ranked by days running. Long-running ads are the best public sign an ad pays, not proof.", "",
           "| # | advertiser | platform | days | tier | versions | format | length s | CTA | hook | flags |",
           "|---|---|---|---|---|---|---|---|---|---|---|"]
    for i, ad in enumerate(ads, 1):
        hook = (ad.get("hook") or "").replace("|", "/")[:80]
        out.append(f"| {i} | {ad.get('advertiser','')} | {ad.get('platform','')} | {ad['days']} | {ad['tier']} | "
                   f"{ad['v']} | {ad.get('format','')} | {ad.get('length_s','')} | {ad.get('cta','')} | {hook} | "
                   f"{', '.join(ad['flags']) or '-'} |")

    by_adv = defaultdict(list)
    for ad in ads:
        by_adv[ad.get("advertiser", "?")].append(ad)
    out += ["", "## By advertiser", "", "| advertiser | ads | longest running (days) | median length s | CTAs |",
            "|---|---|---|---|---|"]
    for adv, lst in sorted(by_adv.items(), key=lambda kv: -len(kv[1])):
        lens = [float(x["length_s"]) for x in lst if (x.get("length_s") or "").replace(".", "").isdigit()]
        longest = max((x["days"] for x in lst if x["days"] is not None), default=None)
        ctas = ", ".join(sorted({x.get("cta", "") for x in lst if x.get("cta")}))
        out.append(f"| {adv} | {len(lst)} | {longest} | {round(st.median(lens)) if lens else ''} | {ctas} |")

    proven = [x for x in ads if x["days"] is not None and x["days"] >= 90]
    out += ["", "## What the long runners share", ""]
    if proven:
        lens = [float(x["length_s"]) for x in proven if (x.get("length_s") or "").replace(".", "").isdigit()]
        out.append(f"- {len(proven)} ads have run 90+ days.")
        if lens:
            out.append(f"- Their median length: {round(st.median(lens))} s (range {round(min(lens))}–{round(max(lens))} s).")
        c = Counter(x.get("cta", "") for x in proven if x.get("cta"))
        if c:
            out.append("- CTAs: " + ", ".join(f"{k} ×{v}" for k, v in c.most_common()))
        f = Counter(fl for x in proven for fl in x["flags"])
        if f:
            out.append("- Claim types used: " + ", ".join(f"{k} ×{v}" for k, v in f.most_common()))
    else:
        out.append("- No ad has run 90+ days in this sample.")
    flagged = [x for x in ads if x["flags"]]
    out += ["", "## Compliance flags", "",
            f"{len(flagged)} of {len(ads)} ads use phrases that need review in health advertising. "
            "These are keyword flags for a human to check, not legal findings. Do not copy flagged elements.", ""]
    with open(a.out, "w") as fh:
        fh.write("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
