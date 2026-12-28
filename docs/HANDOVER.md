# Handover

For whoever continues: another AI tool on the Mac, or a developer. Last updated 28 December 2026. Keep the section "Where we are" current with every push.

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

## Working at the same time as Claude

Two tools on one branch overwrite each other. So:

1. `git pull` first, then work on your own branch: `git checkout -b gemini/<topic>`. Push that branch.
2. Take a task from the list below that is not marked "Claude", and write your name next to it in this file.
3. Claude's branch `claude/optimistic-bohr-lfo55d` is changed only by Claude, unless the owner says Claude has stopped. Then continue on it directly.
4. Migrations are numbered. Take the next free number and never change one that is already pushed.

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

**In progress (Claude): connection to openEHR and OpenEMR.** The server side is finished and was tried against a real EHRbase and a real OpenEMR with invented data:

- `src/ehr/openehr.ts`, `openehr-summary.ts`: each chart's summary goes to an openEHR server, without name or birth date. VIP and restricted records and patients who object are never sent.
- `src/ehr/fhir-read.ts`, `exchange.ts`: allergies, diagnoses, medicines, vaccinations and procedures from a FHIR file or an OpenEMR server. Staff tick what is taken over.
- Medicines prescribed elsewhere (`ehr_outside_medicines`) count in the interaction check.
- `scripts/openehr-template.mjs` prepares the openEHR server.

## Next steps, in this order

1. **Claude**: screens for the above. New tab in the record (`src/ehr/exchange-client.js`, add it to `page.ts` and `tests/texts.test.ts`): openEHR status with "send now"; file or server import with tick boxes, where a missing ICD-10 code or date is filled in. "Taken elsewhere" on the medication tab and in the printed record. State on the status page.
2. **Claude**: `scripts/fhir-key.mjs` (makes the key pair for OpenEMR) and `docs/EXCHANGE.md` (set-up).
3. Enquiries: form on the website, list for staff with owner, next follow-up, stages and reason for closing, then "make a patient or booking of it". Every step in the access log.
4. Tasks for staff with a person, a due date and an overdue list.
5. Treatment journey for international patients: travel plan, open documents and payments. The patient sees only the administrative stage.
6. Recovery: check-ins after treatment and a list of missed ones.
7. Second sign-in step for patients.
8. Going live: `docs/HOSTINGER.md` and `docs/RELEASE.md`. Needs the server order and the contracts from the owner.

Steps 3 to 6 come from the specification of Health OS and Growth OS. That document is private and lies on the owner's Mac, not in this repository. Build the functions here as new code. Do not copy code from those projects into this public repository.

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
npm run build:node && tests/journeys/run.sh        # five journeys in a real browser
./test-api.sh http://localhost:3003 && ./test-pages.sh http://localhost:3003
```

`tests/live-exchange.test.ts` runs only when real test servers are given; its first lines say how.
