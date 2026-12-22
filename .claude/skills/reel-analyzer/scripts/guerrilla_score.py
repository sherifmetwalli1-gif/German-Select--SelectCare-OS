#!/usr/bin/env python3
"""Score guerrilla / out-of-the-box ideas and block unsafe ones.

Usage:
  python3 guerrilla_score.py ideas.json [--out ideas_ranked.md]

ideas.json: a list of objects (see templates/guerrilla_ideas.json):
{
 "name": "...", "description": "...", "message": "the one thing people must remember",
 "scores": {"surprise": 0-5, "message_fit": 0-5, "sendability": 0-5,
            "earned_media": 0-5, "cost_efficiency": 0-5, "capture_ready": 0-5},
 "public_space": true|false, "permit_plan": "who/when or empty",
 "gift_value_eur": 0, "prize_draw": false, "uses_patients": false,
 "third_party_marks": false, "can_damage_property": false
}

Weights (references/guerrilla_marketing.md): message fit and sendability count double, because the
surprise must carry the message and sends drive reach. Any gate failure = BLOCKED regardless of score.
"""
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compliance import flags  # noqa: E402

WEIGHTS = {"surprise": 1, "message_fit": 2, "sendability": 2, "earned_media": 1,
           "cost_efficiency": 1, "capture_ready": 1}
MAX = 5 * sum(WEIGHTS.values())
GIFT_LIMIT_EUR = 1.00  # BGH 17.7.2025 I ZR 43/24 (PAYBACK): trivial-gift limit in public health advertising


def gates(i):
    g = []
    if i.get("public_space") and not (i.get("permit_plan") or "").strip():
        g.append("public space without a permit plan (Sondernutzungserlaubnis)")
    if float(i.get("gift_value_eur") or 0) > GIFT_LIMIT_EUR:
        g.append(f"gift worth > EUR {GIFT_LIMIT_EUR:.2f} (HWG § 7)")
    if i.get("prize_draw"):
        g.append("prize draw linked to treatment (HWG § 7 / § 11 risk)")
    if i.get("uses_patients"):
        g.append("uses patients / their identity or results")
    if i.get("third_party_marks"):
        g.append("uses other brands' or events' protected marks")
    if i.get("can_damage_property"):
        g.append("can damage property / stickers / paint")
    if (i.get("scores") or {}).get("message_fit", 0) <= 1:
        g.append("idea works without the message (message_fit <= 1)")
    for name, why, hit in flags(" ".join([i.get("name", ""), i.get("description", ""), i.get("message", "")])):
        g.append(f"copy flag '{name}': '{hit}'")
    return g


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--out", default="ideas_ranked.md")
    a = ap.parse_args()
    ideas = json.load(open(a.file, encoding="utf-8"))
    rows = []
    for i in ideas:
        s = i.get("scores", {})
        bad = [k for k in WEIGHTS if not isinstance(s.get(k), (int, float)) or not 0 <= s[k] <= 5]
        if bad:
            raise SystemExit(f"Idea '{i.get('name')}': scores missing or outside 0-5: {', '.join(bad)}")
        total = sum(s[k] * w for k, w in WEIGHTS.items())
        rows.append((i, round(100 * total / MAX), gates(i)))
    rows.sort(key=lambda r: (bool(r[2]), -r[1]))
    out = ["# Guerrilla ideas ranked", "", "| # | idea | score /100 | status | why blocked |", "|---|---|---|---|---|"]
    for n, (i, sc, g) in enumerate(rows, 1):
        out.append(f"| {n} | {i.get('name')} | {sc} | {'BLOCKED' if g else 'GO to review'} | {'; '.join(g) or '-'} |")
    out += ["", "GO means: worth a legal/ethics review and a capture plan, not approved."]
    open(a.out, "w").write("\n".join(out) + "\n")
    print("\n".join(out))


if __name__ == "__main__":
    main()
