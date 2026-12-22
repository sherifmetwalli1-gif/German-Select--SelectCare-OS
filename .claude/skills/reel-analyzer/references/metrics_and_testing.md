# Metrics, benchmarks and test design

## Contents
1. Formulas
2. Benchmarks (with caveats)
3. Diagnostic matrix
4. Test design
5. Organic vs paid

## 1. Formulas
- **Hook (thumbstop) rate** = 3-second video plays ÷ impressions × 100 (Meta). Some tools define thumbstop
  using 1-second plays, so say which one you mean.
- **Hold rate** = ThruPlays ÷ 3-second plays × 100. A ThruPlay is 15 s or the full video.
- **Sends per reach**, **likes per reach**, **saves per reach** = action ÷ accounts reached (Instagram Insights).
- **Engagement score** used by `compare_reels.py` = (likes + comments + 2×shares + 2×saves) ÷ views. Shares
  and saves are weighted double because they are the stronger distribution signals (see the evidence library,
  section 4).
- **Lead rate** = DMs or consultation requests ÷ reach. For a clinic this matters more than likes.

## 2. Benchmarks (use as orientation, not targets)
- **B.** Meta's average hook rate was 25.44% in H1 2026 (Billo, 88,329 sales ads). 30%+ beat every industry
  average. https://billo.app/blog/hook-rate-to-hold-rate
- **B.** Motion's rule of thumb is under 25% needs work, 25–35% is solid and over 35% is strong.
  https://motionapp.com/blog/key-creative-performance-metrics
- **C.** Industry benchmarks matter less than beating your own account's average.
Medical services are a high-consideration purchase, so a strong hook can still produce few consultations.
Always report lead rate next to the attention metrics.

## 3. Diagnostic matrix
| Hook | Hold | Clicks/DMs | Likely problem | Next test |
|---|---|---|---|---|
| Low | – | – | The opening | Ladder step 1–2: new hook or first frame |
| High | Low | – | The body doesn't deliver what the hook promised | Tighten the body, cut the setup, check the hook matches |
| High | High | Low | The CTA or offer | A clearer single CTA, a DM keyword, an offer that fits the stage |
| Low | – | High | The audience is right but the opening is weak | Keep the body and test hooks |
(Pattern from Motion's Evan Lee, Grade C.)

## 4. Test design
- Change **one variable** per variant (see the iteration ladder).
- Set a **minimum spend or impressions per variant** before judging it. Small samples mislead.
- Compare each variant with the **account's own median**, not with another brand.
- With under 6 data points, describe differences and call none of them a pattern (`compare_reels.py`
  enforces this).
- Expect about **1 in 20** creatives to win (Motion, Grade B). Plan batches accordingly.

## 5. Organic vs paid
- **Organic:** what spreads (sends, watch time). Use it for style discovery and to build authority.
- **Paid:** what competitors keep paying for (longevity in the ad libraries). Use it for offers and CTAs.
- The strongest candidates for paid tests are organic reels with high sends per reach.
