#!/usr/bin/env python3
"""Validate a reel script / beat sheet before it is handed over (plan -> validate -> execute).

Usage:
  python3 score_script.py beat_sheet.json [--authority]

beat_sheet.json (see templates/beat_sheet.json):
{
  "title": "...", "goal": "reach|leads|authority", "platform": "instagram|tiktok|shorts|meta_ad",
  "beats": [ {"start": 0.0, "end": 2.5, "visual": "...", "on_screen": "...", "voice": "...", "role": "hook"} , ...],
  "caption": "...", "cta": "..."
}
roles: hook, body, proof, cta (others allowed).

Prints PASS/WARN/FAIL per check and exits 1 if any FAIL. Every threshold cites its source
(references/evidence_library.md, hooks_and_structures.md).
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compliance import flags  # noqa: E402

# TikTok: introduce the proposition in the first 3 s (Grade A).
HOOK_DEADLINE_S = 3.0
# Authority accounts: expert/brand visible early; ABCD "brand early" (Grade A, correlational). 5 s = Shorts' early window.
BRAND_DEADLINE_S = 5.0
# TikTok guidance: 5-10 on-screen words per second (Grade A). Above 10 is unreadable.
MAX_TEXT_WPS = 10.0
# Conversational speech range; above ~190 wpm comprehension drops for general audiences (Grade C).
WPM_RANGE = (130, 190)
# Practitioner length bands by goal (Grade C): test inside these, let account data decide.
LENGTH_BANDS = {"reach": (7, 35), "leads": (15, 60), "authority": (20, 90)}


def words(s):
    return len((s or "").split())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--authority", action="store_true", help="expert/brand must appear early")
    ap.add_argument("--brand-terms", default="", help="comma list, e.g. 'Dr. Sherif,German Select'")
    a = ap.parse_args()
    s = json.load(open(a.file, encoding="utf-8"))
    beats = sorted(s.get("beats", []), key=lambda b: b.get("start", 0))
    results = []

    def add(level, check, msg):
        results.append((level, check, msg))

    if not beats:
        print("FAIL structure: no beats")
        sys.exit(1)
    end = max(b.get("end", 0) for b in beats)

    hook = [b for b in beats if b.get("role") == "hook"]
    if not hook:
        add("FAIL", "hook", "no beat has role 'hook'")
    elif hook[0]["start"] > 0.01 or hook[0]["end"] > HOOK_DEADLINE_S + 0.01:
        add("WARN", "hook", f"hook runs {hook[0]['start']}-{hook[0]['end']}s; land it by {HOOK_DEADLINE_S}s")
    else:
        add("PASS", "hook", f"hook lands by {hook[0]['end']}s")
    first = beats[0]
    if not (first.get("visual") and first.get("on_screen")):
        add("WARN", "first frame", "first beat should have both a visual and on-screen text (hook seen + heard)")
    else:
        add("PASS", "first frame", "visual + on-screen text in first beat")

    terms = [t.strip().lower() for t in a.brand_terms.split(",") if t.strip()]
    if a.authority:
        early = " ".join((b.get("visual", "") + " " + b.get("on_screen", "") + " " + b.get("voice", "")).lower()
                         for b in beats if b.get("start", 0) < BRAND_DEADLINE_S)
        hit = any(t in early for t in terms) if terms else any(k in early for k in ("dr.", "dr ", "surgeon", "chirurg", "arzt"))
        add("PASS" if hit else "WARN", "authority", f"expert/brand {'shown' if hit else 'not shown'} in first {BRAND_DEADLINE_S}s")

    worst = 0.0
    for b in beats:
        dur = max(0.1, b.get("end", 0) - b.get("start", 0))
        worst = max(worst, words(b.get("on_screen")) / dur)
    add("PASS" if worst <= MAX_TEXT_WPS else "FAIL", "text density",
        f"max {worst:.1f} on-screen words/s (limit {MAX_TEXT_WPS})")

    voice_words = sum(words(b.get("voice")) for b in beats)
    voiced = sum(max(0.1, b["end"] - b["start"]) for b in beats if b.get("voice"))
    if voice_words:
        wpm = voice_words / voiced * 60
        lo, hi = WPM_RANGE
        add("PASS" if lo <= wpm <= hi else "WARN", "speech rate", f"{wpm:.0f} wpm over {voiced:.1f}s (aim {lo}-{hi})")

    goal = s.get("goal", "reach")
    lo, hi = LENGTH_BANDS.get(goal, (7, 90))
    add("PASS" if lo <= end <= hi else "WARN", "length", f"{end:.1f}s for goal '{goal}' (test band {lo}-{hi}s)")

    ctas = [b for b in beats if b.get("role") == "cta"]
    if not (ctas or s.get("cta")):
        add("FAIL", "cta", "no CTA beat and no cta field")
    elif len(ctas) > 1:
        add("WARN", "cta", f"{len(ctas)} CTA beats: keep one")
    else:
        add("PASS", "cta", "single CTA")

    all_text = " ".join([s.get("title", ""), s.get("caption", ""), s.get("cta", "")] +
                        [b.get(k, "") for b in beats for k in ("visual", "on_screen", "voice")])
    f = flags(all_text)
    if f:
        for name, why, hit in f:
            add("FAIL", "compliance", f"{name}: '{hit}' ({why})")
    else:
        add("PASS", "compliance", "0 flags")

    for level, check, msg in results:
        print(f"{level:4} {check}: {msg}")
    fails = sum(1 for r in results if r[0] == "FAIL")
    warns = sum(1 for r in results if r[0] == "WARN")
    print(f"\n{fails} fail, {warns} warn, {len(results) - fails - warns} pass")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
