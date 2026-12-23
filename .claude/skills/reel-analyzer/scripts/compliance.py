#!/usr/bin/env python3
"""Flag phrases that need a compliance review in health / medical / aesthetic advertising.

Usage as a tool:   python3 compliance.py "text to check"   or   python3 compliance.py --file draft.txt
Usage as a module: from compliance import flags

Keyword flags only: a match means "a human must look at this", never "this is illegal".
Languages: German, English, Arabic. Rules map to references/compliance_health.md.
"""
import re, sys

# name -> (regex, why it matters)
RULES = {
    "before/after": (
        r"vorher[\s/&-]*(und\s*)?nachher|nachher[\s-]*bild|before\s*(and|&|/|-)?\s*after|transformation|verwandlung|قبل\s*و\s*بعد",
        "HWG §11(1) s.3 no.1 bans before/after for non-necessary plastic-surgical procedures (BGH I ZR 170/24 incl. injections); Meta bans before/after weight-loss imagery"),
    "weight-loss figure": (
        r"[-–]\s?\d{1,3}\s?(kg|kilo|lbs?)\b|\d{1,3}\s?(kg|kilo|lbs?)\s*(weniger|abgenommen|verloren|lost|down)|خسارة\s*\d+|\d+\s*كيلو",
        "Specific results promise outcomes (Meta: no time-bound/specific results; HWG §11 Nr. 3/7 risk)"),
    "guarantee / no risk": (
        r"garantiert|garantie|risikofrei|risk[- ]?free|guarantee|100\s?%|مضمون|بدون\s*مخاطر",
        "Guarantees are misleading for medical outcomes"),
    "pain or ease claim": (
        r"schmerzfrei|ohne schmerzen|painless|pain[- ]free|ohne beschwerden|ganz einfach|بدون\s*ألم",
        "Minimises risk; misleading"),
    "testimonial": (
        r"erfahrungsbericht|erfolgsgeschichte|patientin\s+\w+\s+(sagt|erzählt)|success stor|testimonial|bereuen keine|tausend dank|تجربة\s*مريض",
        "HWG §11 Nr. 3 and Nr. 11 restrict case histories and third-party statements"),
    "fear appeal": (
        r"ohne (op|operation|behandlung).{0,30}(sterben|krank|gefahr)|before it'?s too late|bevor es zu spät|you will die|lebensgefahr",
        "HWG §11 Nr. 7: no implying health worsens without the treatment"),
    "price lure": (
        r"\d+\s?(€|eur|euro|\$|usd|£)|ab\s?\d+\s?€|alles inklusive|all[- ]inclusive|rabatt|discount|% off",
        "Price-led medical offers: check professional rules (MBO-Ä) and Meta clickbait rules"),
    "urgency": (
        r"nur noch|nur heute|limited time|only today|last chance|letzte chance|jetzt sofort",
        "Pressure tactics in a health context invite clickbait enforcement"),
    "gift / prize": (
        r"gratis|kostenlos\w*\s+(op|behandlung|beratung|konsultation)|geschenk|gewinnspiel|verlosung|gutschein|zu gewinnen|free (consultation|treatment|surgery)|giveaway|win a|voucher|مجان",
        "HWG § 7: advertising gifts > EUR 1 (BGH I ZR 43/24) and treatment prizes are high-risk"),
    "superlative / comparison": (
        r"\bbeste[rn]?\b|\bnr\.?\s?1\b|nummer eins|best in|(?<!\w)#\s?1\s+(in|bei|für|clinic|klinik|surgeon|chirurg)|führend|leading|besser als|better than|الأفضل",
        "UWG/MBO-Ä § 27: promotional or comparative claims by doctors need proof or are not allowed"),
    "minors": (
        r"teen|jugendlich|schüler|unter 18|under 18|kids?\b",
        "HWG §11 Nr. 12 / aesthetic surgery: nothing aimed at minors; Meta: 18+ targeting"),
}


def flags(text):
    """Return [(rule, why, matched_text)] for every rule that matches."""
    t = (text or "").lower()
    out = []
    for name, (rx, why) in RULES.items():
        m = re.search(rx, t)
        if m:
            out.append((name, why, m.group(0)))
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if sys.argv[1] == "--file":
        text = open(sys.argv[2], encoding="utf-8").read()
    else:
        text = " ".join(sys.argv[1:])
    f = flags(text)
    if not f:
        print("0 compliance flags.")
        return
    print(f"{len(f)} compliance flag(s) for human review:")
    for name, why, hit in f:
        print(f"- {name}: matched '{hit}'. {why}")
    sys.exit(1)


if __name__ == "__main__":
    main()
