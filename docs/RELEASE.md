# Going live

`npm run preflight -- https://<address of the app>` lists what is still missing. Set-up: [HOSTINGER.md](HOSTINGER.md) and [CLINICAL_SETUP.md](CLINICAL_SETUP.md). For Cloudflare use `--cloudflare`.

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
| A tax adviser and a GOÄ billing expert have checked sample invoices (only if invoices are used) |  |
| A backup was made and restored as a test, including one patient file |  |
| It is decided who looks each day at documents sent by patients, and at the System page |  |
| The list in [PATIENT_DATA_DE_EU_UK.md](PATIENT_DATA_DE_EU_UK.md) is done |  |

## Each release

1. The check on GitHub is green.
2. Make sure that a backup from today exists in another place.
3. Deploy ([HOSTINGER.md](HOSTINGER.md)). The app updates its database at the start.
4. Run the preflight, book a test appointment and cancel it.

To go back, deploy the previous version. Updates only add to the database, so the previous version keeps working.

On Cloudflare: `scripts/backup.sh`, then the new migrations, then `npm run deploy:prod`.
