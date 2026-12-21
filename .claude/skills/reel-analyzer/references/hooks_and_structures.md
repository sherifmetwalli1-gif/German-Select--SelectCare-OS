# Hooks, structures and the iteration ladder

## Contents
1. Hook taxonomy
2. Structures that work for expert and medical accounts
3. Modular building blocks
4. The iteration ladder
5. Beat-sheet rules

## 1. Hook taxonomy
Name every hook with one of these types so they can be compared across reels.

| Type | Pattern | Evidence | Example (medical, compliant) |
|---|---|---|---|
| Mistake / stop | "Stop doing X" | C | "Stop drinking with meals after a sleeve: here's why." |
| Myth vs fact | Claim → "false" → fact | C | "Myth: the operation does the work for you." |
| Question / curiosity | An open loop | A (suspense +16% watch time, TikTok) | "Why do some patients regain weight after 2 years?" |
| Surprise | Unexpected visual or fact | A (1.7× VTR, TikTok) | A surgeon holding the actual stapler and explaining it |
| Number / list | "3 things…" | C | "3 questions to ask any bariatric surgeon." |
| Story in progress | Drop into the middle of a scene | A (System1: stories unfolding) | "6 a.m., pre-op check, here's what we look for." |
| Authority | Expert, name and credential up front | A (physician credibility) | "I've done {{n}} sleeves. Here's what I tell my sister." |
| POV / relatable | The viewer's own situation | C | "POV: you've tried every diet and your doctor mentions surgery." |

Use `{{n}}`-style blanks for any figure the person hasn't supplied.

## 2. Structures for expert and medical accounts
- **Hook → Teach (1 idea) → Proof → CTA**: the default for education. One idea per reel.
- **Myth → Why it's wrong → What's true → Save/Send CTA**: built for sends and saves.
- **Process / day in clinic**: timed steps (check-in, consult, prep, recovery talk). Builds trust in the
  process. Show no outcomes on the body.
- **Expert Q&A**: a real question as on-screen text, then the answer straight to camera. Good for comments
  and DMs.
- **Checklist ("before you book anywhere")**: authority plus sends. Works well against competitors who sell
  on price.
- **Patient-voice journey**: used heavily by competitors, but in Germany testimonials, weight figures and any
  implied before/after are high-risk. See `compliance_health.md`. Replace it with the surgeon explaining the
  journey.

## 3. Modular building blocks
Break every ad into interchangeable blocks: a **hook visual**, **hook line**, **body**, **proof**, **CTA**
and **sound**. Write 3–5 hooks for each body. The practitioner rule that a winning ad is winning footage plus
a winning voiceover (Grade C) means testing them separately.

## 4. The iteration ladder
When a reel or ad wins, change one variable at a time, in this order:
1. **New hook**, with the same speaker and message. This is the smallest change.
2. **New first frame or visual**, with the same words.
3. **New format** for the same message (talking head → green screen → text-led).
4. **New angle** on the same pain (fear → curiosity, logic → emotion).
5. **New speaker or setting.**
Log which step each version is on, so a result can be traced to one change.

## 5. Beat-sheet rules
These are the checks `scripts/score_script.py` runs:
- The payoff or tension is stated by **3 s**, and something moves or a face appears in the first frame.
- The expert, brand or series name shows in the **first 5 s** for authority accounts.
- On-screen text is **≤ 10 words per second** at any beat.
- Speech is **130–190 wpm**, the normal conversational range. Faster than that hurts comprehension for older
  viewers.
- There is one idea and one CTA, and the CTA fits the goal: sends or saves for reach, a DM or a
  consultation for leads.
- Length suits the purpose: reach reels are usually short (test 7–30 s), while education can run longer if
  the hold rate holds up. Let the account's data decide.
- Nothing in the text trips the compliance checker.
