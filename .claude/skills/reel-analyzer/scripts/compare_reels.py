#!/usr/bin/env python3
"""Compare many analysed reels, optionally against their performance numbers.

Usage:
  python3 compare_reels.py REPORT_DIR [REPORT_DIR ...] [--perf perf.csv] [--out compare.md]

Each REPORT_DIR holds a report.json from analyze_reel.py.
perf.csv (optional) has a header row with `file` plus any of:
  views, likes, comments, shares, saves, followers
`file` must match the video's file name. A score is computed per reel:
  engagement = (likes + comments + 2*shares + 2*saves) / views
and, when followers is given, reach_ratio = views / followers.
Reels are split into the top and bottom half by that score and the
style measurements of each half are compared. With fewer than 6 reels
the split is only shown, never called a finding.
"""
import argparse, csv, json, os, statistics as st

FEATURES = [
    ("duration_s", lambda r: r["meta"]["duration_s"]),
    ("cuts_per_second", lambda r: r["pacing"]["cuts_per_second"]),
    ("cuts_in_first_3s", lambda r: r["pacing"]["cuts_in_first_3s"]),
    ("median_shot_s", lambda r: r["pacing"]["median_shot_s"]),
    ("first_cut_at_s", lambda r: r["pacing"]["first_cut_at_s"]),
    ("text_on_screen_share", lambda r: r["text_on_screen_share"]),
    ("words_per_minute", lambda r: r["speech"]["words_per_minute"]),
    ("first_speech_at_s", lambda r: r["hook"]["first_speech_at_s"]),
    ("loudness_lufs", lambda r: (r["audio"] or {}).get("loudness_lufs")),
    ("silence_share", lambda r: (r["audio"] or {}).get("silence_share")),
]


def num(x):
    try:
        return float(str(x).replace(",", ""))
    except (TypeError, ValueError):
        return None


def med(vals):
    vals = [v for v in vals if v is not None]
    return round(st.median(vals), 2) if vals else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dirs", nargs="+")
    ap.add_argument("--perf")
    ap.add_argument("--out", default="compare.md")
    a = ap.parse_args()

    reports = []
    for d in a.dirs:
        p = os.path.join(d, "report.json")
        if os.path.exists(p):
            with open(p) as fh:
                reports.append(json.load(fh))
    if not reports:
        raise SystemExit("No report.json found in the folders given.")

    perf = {}
    if a.perf:
        with open(a.perf, newline="", encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                perf[row["file"].strip()] = {k.strip().lower(): num(v) for k, v in row.items() if k != "file"}

    rows = []
    for r in reports:
        f = {name: get(r) for name, get in FEATURES}
        p = perf.get(r["file"], {})
        views = p.get("views")
        score = None
        if views:
            score = ((p.get("likes") or 0) + (p.get("comments") or 0) + 2 * (p.get("shares") or 0)
                     + 2 * (p.get("saves") or 0)) / views
        f["file"], f["engagement"] = r["file"], round(score, 4) if score is not None else None
        f["reach_ratio"] = round(views / p["followers"], 2) if views and p.get("followers") else None
        rows.append(f)

    names = [n for n, _ in FEATURES]
    out = ["# Reel comparison", "", f"{len(rows)} reels.", "",
           "| file | engagement | reach/followers | " + " | ".join(names) + " |",
           "|---" * (3 + len(names)) + "|"]
    for f in sorted(rows, key=lambda x: (x["engagement"] is None, -(x["engagement"] or 0))):
        out.append(f"| {f['file']} | {f['engagement']} | {f['reach_ratio']} | " +
                   " | ".join(str(f[n]) for n in names) + " |")

    scored = [f for f in rows if f["engagement"] is not None]
    out.append("")
    if len(scored) >= 2:
        scored.sort(key=lambda x: -x["engagement"])
        half = len(scored) // 2
        top, bot = scored[:half], scored[-half:]
        out += ["## Top half vs bottom half (medians)", "",
                "| measure | top half | bottom half |", "|---|---|---|"]
        for n in names:
            out.append(f"| {n} | {med([x[n] for x in top])} | {med([x[n] for x in bot])} |")
        if len(scored) < 6:
            out += ["", f"Only {len(scored)} reels have numbers: too few to call any difference a pattern."]
    else:
        out.append("No performance numbers matched, so only the measurements are listed. "
                   "Add perf.csv to rank them.")
    out += ["", "## Medians across all reels", ""]
    out += [f"- {n}: {med([x[n] for x in rows])}" for n in names]
    with open(a.out, "w") as fh:
        fh.write("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
