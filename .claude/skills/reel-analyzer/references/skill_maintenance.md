# Maintaining this skill

How this skill is built and kept working, following Anthropic's skill-authoring guidance
(https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) and its skill-creator eval
approach (https://claude.com/blog/improving-skill-creator-test-measure-and-refine-agent-skills).

## Design rules this skill follows
- **Progressive disclosure:** SKILL.md stays under 500 lines and routes to references that are one level
  deep. Each reference over 100 lines has a table of contents.
- **Scripts for anything that must be exact:** counts, cuts, timings, ranking and compliance phrase checks
  are done by `scripts/`. Judgement is left to Claude.
- **Plan → validate → execute:** new scripts are written as `beat_sheet.json` and checked with
  `score_script.py` before they're handed over.
- **One term per concept:** hook, body, CTA, style card, style library, long runner.
- **No unexplained constants:** every threshold in the scripts has a comment giving its source.

## Evals
`evals/evals.json` holds realistic prompts with expected behaviour, plus prompts that should and shouldn't
trigger the skill. After any change:
1. Run each eval prompt with the skill and without it (the baseline), in fresh sessions.
2. Check every `expected_behavior` item. A step Claude skips in every run is probably dead weight.
3. Keep the description sharp: if a should-trigger prompt doesn't load the skill, add its words to the
   description.

## Refresh schedule
- **Every 6 months:** re-check the platform guidance in `evidence_library.md` and `platform_playbooks.md`,
  and update the "Checked" date.
- **When the law changes:** update `compliance_health.md`. Watch BVerfG 1 BvR 2656/25.
- **When new data comes in:** add the person's own results to `styles/LIBRARY.md`. Their own data outranks
  every benchmark.
