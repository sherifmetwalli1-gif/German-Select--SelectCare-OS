# Performance marketing playbook (paid social and search) for 2026

Read this when planning paid campaigns, budgets, tests or measurement. Grades: A = first-party or
peer-reviewed; B = industry analysis with a disclosed method; C = practitioner opinion. Checked December 2026.

## Contents
1. How Meta delivery works now (Andromeda + GEM)
2. Creative diversity: concepts vs variants
3. Account structure and learning
4. Health advertisers: the data restrictions
5. Measurement you can trust
6. Funnel math and unit economics
7. Speed to lead: the cheapest conversion lever
8. Search and other channels
9. Weekly operating rhythm

## 1. How Meta delivery works now
- **Retrieval (Andromeda)** picks which few thousand ads, out of tens of millions, are eligible for each
  impression. **Ranking (GEM and other models)** then predicts the value of each one. Bids only buy delivery
  on top of the predicted value, so a bigger bid can't save an ad people are expected to scroll past (B).
  https://www.darkroomagency.com/observatory/meta-andromeda
- Andromeda reads what is inside the ad itself (visuals, captions, tone), not just its metadata (B).
  https://segwise.ai/blog/meta-andromeda-update-creative-strategy-2026
- Meta's own framing is that the lever has moved from niche targeting to creative diversification (A, via Meta
  for Business as quoted). https://theoptimizer.io/blog/how-metas-andromeda-algorithm-works-and-how-it-affects-your-ad-strategy
- **So:** the creative is the targeting. A message aimed at "women 35–55 who have tried GLP-1s" finds that
  audience through its content, not through ad set settings.

## 2. Creative diversity: concepts vs variants
- **Concept:** a genuinely different idea, made up of an angle, a persona, a format and an awareness level.
- **Variant:** the same concept with a new hook, first frame or length.
- You need both: concepts give the system range, and variants extend a winner without burning it out (B).
  https://www.adexchanger.com/data-driven-thinking/what-metas-andromeda-update-actually-changes-and-what-it-doesnt/
- Near-duplicates are clustered and compete with each other. Make concepts truly distinct (B).
- Fatigue windows are reported to have shortened from 6+ weeks to 2–3 weeks (C/B, agency-reported). Plan a
  steady refresh.
- **Concept matrix for a clinic (fill one cell per concept):**

| Angle → / Awareness ↓ | Safety & surgeon | Process & aftercare | Myths | Life after | Decision tools |
|---|---|---|---|---|---|
| Unaware (problem) | | | | | |
| Problem-aware | | | | | |
| Solution-aware | | | | | |
| Comparing providers | | | | | |

Formats per cell: talking head, green-screen explainer, whiteboard or model demo, FAQ text-led, day in clinic.

## 3. Account structure and learning
- Use Advantage+ defaults and broad audiences, with fewer campaigns and ad sets (B).
  https://www.jonloomer.com/meta-andromeda/
- Meta's internal test, as reported: one ad set with 25 creatives gave 17% more conversions at 16% lower cost
  than five ad sets with 5 creatives each (B, second-hand).
  https://segwise.ai/blog/meta-andromeda-update-creative-strategy-2026
- Don't edit live ads often, because edits reset learning. Make sure the budget can produce steady
  conversion data (B). https://searchengineland.com/meta-ai-driven-advertising-system-andromeda-gem-468020
- **Default structure:** one prospecting campaign (Advantage+, broad, 18+), creatives grouped by concept, plus
  a small separate test campaign for new concepts. Graduate winners into prospecting.

## 4. Health advertisers: the data restrictions
- Since early 2025, Meta can classify a data source as health and wellness and then restrict lower-funnel
  events, such as Purchase, Lead and Schedule, plus some audiences. Healthcare providers are included (B).
  https://www.triplewhale.com/blog/meta-health-and-wellness-brands ·
  https://searchengineland.com/meta-ads-restrictions-health-wellness-campaigns-453094
- From 2 September 2025, Meta also restricts custom audiences and custom conversions that suggest health
  conditions (B). https://docs.liveramp.com/connect/en/announcement--upcoming-meta-restrictions-on-certain-custom-audiences-and-custom-conversions--7-17-25-.html
- The Conversions API and third-party tools **cannot bypass** these restrictions (B).
  https://www.wetracked.io/de/post/meta-health-and-wellness-restrictions
- **What to do:**
  1. Check the data source's category in Events Manager. If it's wrong, request a review.
  2. Never send health information in URLs, event names or parameters. Use neutral page names
     (`/consultation`, not `/gastric-sleeve-bmi-40`).
  3. Optimise for events that are still available (landing page view, a neutral custom event, or
     messaging conversations), and measure real consultations in your own CRM.
  4. Lean more on creative quality and the account's organic authority, because the algorithm gets weaker
     signals.

## 5. Measurement you can trust
- **Platform numbers are estimates.** For a clinic, the truth is the CRM chain: lead → qualified →
  consultation booked → consultation held → surgery booked → surgery done.
- Tag every lead with its source (UTM, DM keyword or a tracking number) and its creative concept.
- **Incrementality:** run a simple geo or time holdout before trusting a channel. For example, pause one
  region for 3–4 weeks and compare consultations against the regions you kept on.
- **Blended view:** total new consultations ÷ total marketing spend, every month, whatever the platforms
  claim.

## 6. Funnel math and unit economics
Use `scripts/funnel_math.py`. Key formulas:
- **CAC** (per surgery) = spend ÷ surgeries.
- **Break-even CPL** = (contribution margin per surgery × lead→surgery rate). Above that cost per lead, each
  surgery loses money.
- **Leads needed** = target surgeries ÷ lead→surgery rate.
Fill in the person's real rates. If there are none yet, run the script with ranges and label the output as a
scenario, never a forecast.

## 7. Speed to lead
- **A.** HBR (Oldroyd, McElheran & Elkington, 2011) audited 2,241 companies. Firms that tried to contact a
  lead within an hour were nearly **7×** more likely to qualify it than those that tried an hour later, and
  more than **60×** more likely than those that waited 24+ hours. Only **37%** responded within an hour.
  https://customerthink.com/how-to-improve-sales-response-times-with-content/ ·
  https://scholarsarchive.byu.edu/facpub/9711
- The study is from 2011 and covers mostly US companies, so treat the size of the effect as directional. The
  direction is robust.
- **So:** a WhatsApp or DM reply within minutes, in the patient's language, staffed around the clock across
  time zones, is often worth more than any creative change. Set a speed-to-lead target and track it.

## 8. Search and other channels
- **Search captures intent, social creates it.** Build a small, exact-intent search campaign for procedure
  and location terms in each language, as healthcare ad policies allow, and check which certifications
  each market requires.
- **YouTube:** longer explainers by the surgeon build authority for high-consideration decisions. Use the
  ABCDs (see the evidence library).
- **Retargeting** is limited for health data on Meta. Use content sequences (explainer → FAQ → "meet the
  surgeon") to non-sensitive engaged audiences, where allowed.

## 9. Weekly operating rhythm
```
Mon  Review: blended CAC, cost per consultation, speed to lead, top concepts by consultation rate
Tue  Brief: 2 new concepts (empty matrix cells) + 3-5 variants on last week's best concept
Wed-Thu  Produce; validate every script with score_script.py; compliance pre-flight
Fri  Launch into test campaign; graduate winners; pause losers beyond the spend floor
Monthly  Holdout or geo check; competitor ad scan (ads_scan.py); refresh LIBRARY.md
```
