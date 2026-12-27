# Going live

`npm run preflight` lists what is still missing. The steps are in [CLINICAL_SETUP.md](CLINICAL_SETUP.md).

## Checks by people

Enter who checked it and when, for example `Dr. Example, 2027-01-15`.

| Check | Confirmed by, date |
|---|---|
| A doctor has reviewed the MediSense rules (MEDISENSE.md) |  |
| A lawyer has decided whether MediSense is a medical device |  |
| A lawyer has checked the Impressum and the privacy notice |  |
| Contracts for data processing with the hosting and mail provider are signed |  |
| All doctors shown on the website agreed to their profile and prices |  |
| An Arabic speaker has read the patient texts |  |
| A backup was made and restored as a test |  |

## Each release

1. The check on GitHub is green.
2. Make a backup: `scripts/backup.sh`.
3. Apply new migrations, then `npm run deploy:prod`.
4. Open `/api/health`, book a test appointment and cancel it.

To go back, choose the previous deployment in Cloudflare Pages. Migrations only add to the database, so the previous version keeps working.
