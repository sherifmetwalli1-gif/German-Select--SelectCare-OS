# Handover

For Codex and GenCode on the Mac, or a developer. Last updated 1 January 2027. Codex reads `AGENTS.md` by itself. If a tool does not find this page, tell it: "Read docs/HANDOVER.md and continue." Keep the section "Where we are" current with every push.

## Start on the Mac

```bash
git clone https://github.com/sherifmetwalli1-gif/German-Select--SelectCare-OS.git
cd German-Select--SelectCare-OS
git checkout claude/optimistic-bohr-lfo55d     # all current work is here, not on main
npm install                                    # Node.js 22.13 or newer
npm run build:node
JWT_SECRET=$(openssl rand -hex 32) DATA_KEY=$(openssl rand -hex 32) EHR_BOOTSTRAP_TOKEN=local-test DATA_DIR=./data-local PORT=3003 npm run start:node
```

Then open http://localhost:3003 (patients) and http://localhost:3003/ehr (staff). The first visit to `/ehr` sets up the clinic with the bootstrap token. Local tests use invented people only. `data-local` must never be committed.

## Working at the same time

Two tools in one folder or on one branch overwrite each other. So each gets its own folder and branch:

```bash
git fetch origin
git worktree add ../selectcare-codex   -b codex/<topic>   origin/claude/optimistic-bohr-lfo55d
git worktree add ../selectcare-gencode -b gencode/<topic> origin/claude/optimistic-bohr-lfo55d
```

1. Take a task from "Next steps" with your name on it, or a free one. One task, one branch. Run `npm install` in the new folder.
2. Push your branch after every finished step, so that the other tools can see it: `git push -u origin <branch>`.
3. `claude/optimistic-bohr-lfo55d` is changed only by Claude. **If Claude has stopped** (the owner says so), one tool takes over that branch, and the owner says which.
4. Before starting and before finishing: `git fetch origin && git merge origin/claude/optimistic-bohr-lfo55d`. Never force-push.
5. Migrations are numbered. Reserved so that they do not collide: Claude 0014 to 0019, Codex 0020 to 0029, GenCode 0030 to 0039. Never change one that is already pushed.
6. `src/ehr/texts.js` and `src/platform/texts.js` are changed by everybody. In a conflict keep both sides' lines.

## What this is

One app for German Select: website, booking, video consultation, patient account and the staff record **Global Select EHR** (`/ehr`). Germany first. It runs on one server with Node.js and SQLite (planned: Hostinger VPS in the EU, `app.germanselect.org`), and also on Cloudflare.

| Part | Where |
|---|---|
| Staff record, server | `src/ehr/routes.ts` (core) and one file per subject beside it |
| Staff record, screens | `src/ehr/*client.js`, joined in `src/ehr/page.ts` |
| Booking, video, accounts, mail | `src/platform/` |
| Server for Node.js, backups | `src/server/` |
| Database | `migrations/` |
| Set-up and operation | `docs/CLINICAL_SETUP.md`, `docs/HOSTINGER.md` |

## Where we are

Done and tested: calendar with waiting list and arrival; encrypted video calls; questionnaire, letters, text modules; files in the record; follow-ups; messages; invoices; draft notes; access log; backups; German and Arabic for patients, German for staff; branded shell, home page and phone icons.

Also done: **connection to openEHR and OpenEMR**, tried in the browser against a real EHRbase and a real OpenEMR with invented data. Set-up: `docs/EXCHANGE.md`.

- `src/ehr/openehr.ts`, `openehr-summary.ts`: each record's summary goes to an openEHR server, without name or birth date. VIP and restricted records and patients who object are never sent.
- `src/ehr/fhir-read.ts`, `exchange.ts`, `exchange-client.js`: allergies, diagnoses, medicines, vaccinations and procedures from a FHIR file or an OpenEMR server. Staff tick what is taken over.
- Medicines prescribed elsewhere count in the safety check.

And **enquiries**: form at `/enquiry` (add `?utm_campaign=name` to links in ads), list for staff with owner, next contact, notes, reasons for closing, numbers by source, and "make a patient of it". Finished enquiries are deleted after twelve months. Files: `src/ehr/enquiries.ts`, `enquiry-client.js`, `src/platform/enquiry.js`.

## Next steps

| | Task | Who |
|---|---|---|
| 1 | Tasks for staff that belong to no patient, with a person, a due date and an overdue list. Follow-ups for patients exist already (`src/ehr/followups.ts`). | Claude |
| 2 | Treatment journey for international patients: travel plan, open documents and payments. The patient sees only the administrative stage, no medical content. | Claude |
| 3 | Email to the practice when an enquiry arrives (without its content), and a confirmation to the sender. Mail queue: `src/platform/mail.ts`, texts: `mail-texts.ts`. | Codex |
| 4 | Second sign-in step for patients, with recovery codes. Staff have it already (`src/ehr/routes.ts`, `/auth/mfa/…`). | Codex |
| 5 | Recovery: check-ins after treatment, asked in the patient account, and a list of missed ones for staff. Shows answers, makes no assessment. | GenCode |
| 6 | Review of all German and Arabic patient texts on a phone, page by page. | GenCode |
| 7 | Going live: `docs/HOSTINGER.md` and `docs/RELEASE.md`. Needs the server order and the contracts from the owner. | Owner first |

A task is finished when it has tests, German texts (patients also Arabic), a browser journey if it has a screen, all checks below are green, and "Where we are" is updated. The names are a proposal: the owner can change them.

Tasks 1, 2 and 5 come from the specification of Health OS and Growth OS. That document is private and lies on the owner's Mac in the folder `GermanSelect-AI-Lab/handoff`, not in this repository. Start there with `START-HERE.md`. Build the functions here as new code. Do not copy code from those projects into this public repository.

## Rules

- **This repository is public.** No passwords, keys, patient data, private documents or unfixed security gaps, in no commit.
- **Real patient data only after** the legal and security steps in `docs/HOSTINGER.md` are done. No claims of certification or compliance, no invented numbers, reviews or outcomes.
- The app keeps records. It makes no diagnosis and recommends no treatment.
- **Logo**: only the original files, see `docs/brand/BRAND_ASSETS.md`. Never retype or redraw it.
- `germanselect.org` is a live website. Never overwrite it. The app belongs on `app.germanselect.org`.
- Nothing copied from competitors or from OpenEMR (GPL). Connect through standards only.
- `src/routes/auth.ts` and `src/middleware/auth.ts` are old and unconnected. Do not mount them.
- No pull request, no deployment and no message to real people without the owner's word.

## How the code works

- Staff routes start with `openPatient(c, id, permission)` and end with `save(...)`, which writes data and access log together. Never write to a record another way.
- Entries are never changed or deleted in a record. They are withdrawn with a reason.
- Admins manage the clinic but cannot read charts.
- Screens are built only with `h()`, never with HTML strings. Nothing is loaded from other servers.
- Every visible text is `L('English text')`. German for staff goes into `src/ehr/texts.js`, German and Arabic for patients into `src/platform/texts.js`. `tests/texts.test.ts` fails if one is missing.

## Before every push

```bash
npx vitest run                      # all tests, database as on Cloudflare
TEST_DB=sqlite npx vitest run       # the same with the server database
npx tsc --noEmit                    # about 198 old errors; none in src/ehr, src/platform, src/server, tests
npm run build:node && tests/journeys/run.sh        # seven journeys in a real browser
./test-api.sh http://localhost:3003 && ./test-pages.sh http://localhost:3003
```

The last line needs a running server with a clinic already set up, otherwise one check fails.

`tests/live-exchange.test.ts` runs only when real test servers are given; its first lines say how.
