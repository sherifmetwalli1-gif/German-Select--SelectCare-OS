# Compliance for health, medical and aesthetic accounts

Read this before handing over any script, caption or ad for a clinic, doctor, surgeon or health product. This
is a checklist for spotting risk, not legal advice: final copy needs the clinician's sign-off and, for paid
campaigns, a lawyer's.

## Contents
1. Germany: HWG § 11
2. Case law to know
3. Platform rules (Meta)
4. Other markets
5. Pre-flight checklist
6. Safe swaps

## 1. Germany: HWG § 11 (advertising to the public)
Source: https://www.gesetze-im-internet.de/heilmwerbg/__11.html
- **§ 11 (1) sentence 3 no. 1:** for operative plastic-surgical procedures that aren't medically necessary,
  no advertising that compares the body or appearance **before and after** the procedure.
- **Nr. 3:** no patient case histories that are abusive, repulsive or misleading, or that could lead to false
  self-diagnosis.
- **Nr. 5:** no images that misuse illness-related body changes or a treatment's effect.
- **Nr. 7:** no implying health worsens without the treatment or improves with it.
- **Nr. 11:** no third-party statements (thanks, recommendations) used in a misleading or abusive way.
- **Nr. 12:** nothing aimed mainly at children under 14. For aesthetic surgery, nothing aimed mainly at minors.

## 2. Case law to know
- **BGH, 31 July 2025, I ZR 170/24 ("Rick & Nick", Aesthetify):** hyaluronic filler injections that change
  the nose or chin count as operative plastic-surgical procedures. Before/after images in their advertising,
  including on Instagram, are banned. A cut isn't needed, and the procedure being reversible doesn't matter.
  https://www.lto.de/recht/nachrichten/n/izr17024-bgh-vorher-nachher-bildern-schoenheitsoperation-dr-rick-und-nick-aesthetify
  A constitutional complaint (1 BvR 2656/25) is pending, so check its status before relying on the details.
- The person's own knowledge base also cites an OLG Frankfurt decision applying the ban to Story sequences.
  Treat any sequence that implies a transformation as a before/after.

## 3. Platform rules (Meta)
- Ads must not create negative self-perception to promote weight loss or health products. Before/after
  weight-loss imagery is non-compliant.
  https://transparency.meta.com/policies/ad-standards/objectionable-content/personal-health-and-appearance
- Weight loss and cosmetic procedure ads must target people **18+**.
  https://transparency.meta.com/policies/ad-standards/content-specific-restrictions/cosmetic-procedures-and-wellness
- No clickbait or promises of specific results within a set time in a health context.
  https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness

## 4. Other markets
For Egypt, the Gulf, the UK and other markets the person targets, flag the copy for local review. Check the
medical syndicate or council advertising rules for each market. Never assume German rules are the strictest
everywhere.

## 5. Pre-flight checklist (copy and tick)
```
- [ ] No before/after, side-by-side, "transformation" reveal or Story sequence implying one
- [ ] No weight-loss figures (kg/lbs) or time-bound results
- [ ] No patient testimonials, thank-you quotes or "success stories" as persuasion
- [ ] No fear appeals ("without surgery you will…") and no guarantees ("risk-free", "painless", "100%")
- [ ] Medical statements are accurate, sourced and signed off by the treating clinician
- [ ] Prices or "all-inclusive" offers checked against professional rules
- [ ] Ads targeted 18+; nothing aimed at minors
- [ ] python3 -I scripts/score_script.py passes with 0 compliance flags (or each flag explained)
```

## 6. Safe swaps
| Risky element | Compliant alternative |
|---|---|
| Before/after photos | The surgeon explains what changes inside the body, with diagrams and models |
| "-37 kg" testimonial | "What the first 12 months of follow-up look like", as a process |
| Patient success story | An anonymised FAQ answered by the surgeon |
| "Painless, risk-free" | "What recovery usually involves, and the risks we discuss with every patient" |
| Price-led "all inclusive" | "What should be included in any package: a checklist before you book" |
