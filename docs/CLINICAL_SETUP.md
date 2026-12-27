# Setting up accounts, bookings and the clinical record

Until all of this is in place, `/ehr`, patient accounts, bookings and video requests answer "not set up" (503) and store nothing.

**At Hostinger or on another Node.js server, follow [HOSTINGER.md](HOSTINGER.md) instead of steps 1 and 2.** Those are for Cloudflare.

## 1. Database

```bash
npx wrangler d1 create selectcareos-production
```

Add the printed ID to `wrangler.jsonc`. While that file has `pages_build_output_dir`, Cloudflare Pages reads its bindings from there.

```jsonc
"d1_databases": [{ "binding": "DB", "database_name": "selectcareos-production", "database_id": "<ID>", "migrations_dir": "migrations" }]
```

```bash
npx wrangler d1 migrations apply selectcareos-production --remote
```

## 2. Secrets

Set each one with `npx wrangler pages secret put <NAME> --project-name selectcareos-app`. Create values with `openssl rand -hex 32`. Never commit them.

| Name | Purpose |
|---|---|
| `JWT_SECRET` | Signs sessions. Changing it signs everybody out. |
| `DATA_KEY` | Encrypts ID numbers, notes, bookings, patient accounts and two-step login. Must differ from `JWT_SECRET`. |
| `EHR_BOOTSTRAP_TOKEN` | Creates the first clinic and administrator. Remove it afterwards. |

**Keep a copy of `DATA_KEY` in a safe outside Cloudflare. If it is lost, the encrypted data cannot be recovered. It cannot simply be replaced either: existing data needs the old key.**

## 3. First administrator

```bash
curl -X POST https://<site>/api/ehr/auth/bootstrap -H 'Content-Type: application/json' -d '{"token":"<EHR_BOOTSTRAP_TOKEN>","facilityName":"<Clinic>","country":"AE","hie":"nabidh","name":"<Name>","email":"<Email>","password":"<12+ characters>"}'
```

Sign in at `/ehr`, set up two-step login and keep the recovery codes. Create a second administrator, so that one can reset the other's password and two-step login.

For a clinic in Germany send `"country":"DE"` and leave out `hie`. The country sets the clinic's clock.

### Staff passwords

You give new staff a first password; at the first sign-in they have to choose their own. Everybody changes their password by clicking their name at the top. If somebody forgot it, an administrator opens **Team** and selects **New password**. It is shown once, works for one sign-in and signs out all their devices. Two-step login stays as it is.

If no administrator can sign in, run this on the server. It gives one a new password and resets their two-step login, and the access log records it:

```bash
node dist-node/server.js reset-admin <email>
```

### Patients from another program

**Patients**, then **Import patients** (administrators only). Export the list as CSV; the page finds separator, encoding and the usual German and English column names, and you can correct them. First it only checks. Then it registers everybody who is new, leaves out those who already exist, and lists rows with errors. The old file number is kept and can be searched. Medical records are not imported. Try it with ten rows first.

### Documents for patients

A patient sees nothing of the record until staff share a file or letter. To give access: open the record, **Online access**, check who the person is, create the code. The patient enters it with the birth date at `/account`. It works once and for 7 days, and five wrong guesses end it. Patients can also send files; they appear in **My work** until a doctor or nurse marks them as checked. **Decide who looks at them each day.** With email set up, patients hear that there is something new, without any detail.

### System page

Administrators see under **System** whether backups, the access log, file storage, emails and disk space are in order, and what is still open. Look at it once a day.

## 4. Before patients can book

1. **Staff**: create each physician, then choose their public profile in the same table.
2. **Hours and visit types**: enter working hours. A doctor without working hours cannot be booked online. Check the starter visit types and their length.
3. Physicians who want requests without an appointment turn on "Take requests" under **Video**.

Without section 5 the system sends no email. Staff copy the text with the private link and send it themselves. It never sends text messages (SMS).

## 5. Emails to patients

Run migration 0007 (`npx wrangler d1 migrations apply selectcareos-production --remote`) **before** deploying this version, also if you do not want emails.

### What is sent

| When | To whom |
|---|---|
| Request received, appointment confirmed, moved or cancelled, or booked from the waiting list | Everyone with an email address in the booking |
| 24 hours before, and for video one hour before with the link | Only people who ticked the reminder in the booking form, or agreed when staff booked for them. They can turn it off with their private link. |
| New password: link, code from the clinic, "password changed"; confirmation of the address | People with a patient account |

The emails contain the clinic's name, the time and the private link. They do not name the reason, the doctor, the type of visit or the patient. They come in the language the patient used: German, English or Arabic. If your clinic's name itself says what is treated there, that name is still in the email text (never in the subject).

### Set-up

The mail service must accept this request. It is the format of [Resend](https://resend.com/docs/api-reference/emails/send-email); others may need a small adapter.

```
POST <MAIL_URL>
Authorization: Bearer <MAIL_KEY>
Idempotency-Key: <id of the message>
{ "from": "...", "to": ["..."], "subject": "...", "text": "...", "html": "..." }
```

Any 2xx answer counts as accepted. The service has to recognise a repeated `Idempotency-Key` for 24 hours. If it does not, a lost connection can lead to a second copy of an email.

| Name | Value |
|---|---|
| `MAIL_URL` | For example `https://api.resend.com/emails`. HTTPS only. |
| `MAIL_KEY` | Key of the mail service, with permission to send only (secret) |
| `MAIL_FROM` | For example `Praxis Muster <termine@praxis.example>`. Someone should read the replies. |
| `SITE_URL` | Address of this site, for example `https://care.example`. Links in emails start with it. |
| `JOB_SECRET` | At least 32 characters, from `openssl rand -hex 32` (secret). For the timer below. |

Set them like the secrets in section 2. If one of the first four is missing or wrong, nothing is sent and the pages do not promise emails.

Before you switch it on:

1. Sign a data processing agreement with the mail service and check where it stores data. That somebody is a patient of a clinic is health information.
2. Set up SPF, DKIM and DMARC for the sender's domain. The mail service shows the entries.
3. **Turn off tracking of opens and clicks.** Click tracking replaces the private links, and the service would then store them.
4. Keep the content of sent emails at the service as short as it allows.

### Timer for reminders and repeats

Emails are sent right after the action. Reminders and repeated attempts need a timer, which Cloudflare Pages does not have. The small Worker in `deploy/cron-worker/` calls the site every ten minutes. Put the address of the site into its `wrangler.jsonc`, then:

```bash
cd deploy/cron-worker
npx wrangler deploy
npx wrangler secret put JOB_SECRET
```

Any other timer works too:

```bash
curl -fsS -X POST https://<site>/api/jobs/mail -H "Authorization: Bearer $JOB_SECRET" -H 'Content-Type: application/json' -d '{}'
```

If the answer says `"more":true`, call again at once. Without a timer there are no reminders, and a failed email is only tried again when the next one is sent.

### When something fails

A failing mail service never blocks a booking. An attempt is repeated after 1, 5, 30, 120 and 360 minutes, then given up. A message that no longer fits the appointment is dropped. The calendar shows for each appointment whether the email was sent, is waiting or failed, with a button to send it again. "Sent" means that the mail service accepted it, not that it arrived.

### Forgotten password

With email: "Forgot your password?" at `/account` sends a link that works once and for 30 minutes. Without email, or if the patient has lost the mailbox: staff check who the person is, then create a code in the calendar under "Password code for a patient account". It works once and for 30 minutes, and the access log records who created it. A new password signs out all devices.

### Storage

Addresses and contents wait encrypted and are deleted as soon as an email is sent or given up. What remains (which appointment, when, sent or failed) is deleted after 90 days, or together with the appointment or account.

## 6. Video consultations

Picture, sound and chat run directly between the two browsers. The server only passes on the connection data, encrypted, and deletes it when the call ends.

Some company and mobile networks block direct connections. For those, run your own [coturn](https://github.com/coturn/coturn) relay with `use-auth-secret` and set:

- `TURN_URLS`: for example `turn:turn.example.org:3478,turns:turn.example.org:5349`
- `TURN_SECRET`: the relay's `static-auth-secret` (as a secret, like the ones above)

The relay sees internet addresses but cannot decrypt the call. Without it, calls in such networks fail.

**Germany:** the service is not certified under Annex 31b BMV-Ä. Do not bill it to statutory health insurance.

## 9. Optional

- `FILES` (R2 bucket binding): holds the encrypted patient files. Create the bucket with the EU jurisdiction (`npx wrangler r2 bucket create <name> --jurisdiction eu`). Without it the app works, but files cannot be stored. Not needed on a server of your own: there it is the folder `files` in `DATA_DIR`.
- `KV` (KV namespace binding): keeps a second copy of the access log fingerprint, so that a shortened log is noticed.

## 7. Writing aids for notes

Under **Notes**, clinicians can write freely and have the text sorted into sections. Quick phrases, templates and inserting vital signs, the questionnaire or the last note belong to it. This works by fixed rules in the browser, needs no set-up and sends nothing to anyone. Text that fits nowhere stays visible under "Not assigned".

Migration `0009_note_drafts.sql` must be applied. Unfinished drafts are stored encrypted, are visible only to their author, and are not part of the record until the author takes them over and signs.

### Optional services

Two services can be added separately. **Both are off until you set them up here and an administrator of the clinic switches them on.** There is no preset provider. Each needs all three values (set the keys as secrets):

| Name | Purpose |
|---|---|
| `SCRIBE_SPEECH_URL`, `SCRIBE_SPEECH_KEY`, `SCRIBE_SPEECH_MODEL` | Speech to text. Full `https` address of an OpenAI-compatible endpoint, usually ending in `/v1/audio/transcriptions`. It must accept WebM/Opus and MP4 and answer `{"text": "…"}`. |
| `SCRIBE_TEXT_URL`, `SCRIBE_TEXT_KEY`, `SCRIBE_TEXT_MODEL` | Sorting text. Full `https` address, usually ending in `/v1/chat/completions`. It must support `response_format: json_object` and `temperature: 0`. |
| `SCRIBE_TIMEOUT_SECONDS` | Optional, 1 to 300. Default: 180 for speech, 90 for text. |

A self-hosted or European service that offers these request forms can be used. The administrator then opens **Hours and visit types**, checks the address shown under "Writing aids for notes", enters the contract and switches the service on. If the address or model changes later, the service stays off until the contract is confirmed again.

### What the clinic must arrange first

Have these points checked by your data protection officer or a lawyer. This list is not legal advice.

1. **Contract:** a data processing agreement with each provider (Art. 28 GDPR), for the place of processing you want, with no use of the data for training and with deletion times. Because of medical confidentiality (§ 203 StGB) the provider must also be bound to secrecy.
2. **Risk assessment:** check whether a data protection impact assessment (Art. 35 GDPR) is needed, add the processing to your records and to your privacy notice.
3. **Consent to recording:** recording words not spoken in public without authority is a criminal offence in Germany (§ 201 StGB). Everybody who can be heard must agree **before** the recording starts, including relatives and interpreters. Prepare a short text that says what is recorded, which service receives it, that the sound is not stored in SelectCare OS, how long the provider keeps it, that agreeing is voluntary and can be withdrawn, and that treatment does not depend on it. The doctor ticks a box for each recording. The app stores who ticked it and when, as "verbal" consent. If you need written consent, record that under **Privacy** too.
4. **Checking by the doctor:** a draft can leave things out, mishear or invent. The app marks numbers, amounts, medicines, negations and statements that differ from the source text, using simple rules that do not find everything. Whoever signs must read the whole note.

**These functions have not been clinically evaluated, and no accuracy is claimed.** Have it checked whether medical device law applies to the way you use them.

### What is sent and stored

- **Speech:** the sound passes through the server's memory to the service. The app never writes it to storage. Longest recording: 30 minutes, 12 MB. The sound can contain names, and they cannot be taken out beforehand.
- **Text:** names, birth date, ID numbers, record number, phone, email and address from the record are taken out first. Misspelled names, names of other people and rare circumstances can remain. Inserted vital signs, questionnaires and last notes are not sent. "What was sent to the service" shows the exact text.
- **Never sent:** psychotherapy notes and anything about VIP patients. Recording is blocked during a video consultation.
- The access log shows consent, sending, answers and taking over, without contents. A signed note names the aids used.
- Nothing is added to diagnoses, prescriptions or orders. Codes that the source does not contain are removed and listed.
## 8. Invoices

An administrator fills in **Invoices > The clinic's details for invoices**. Without name, address, tax number and bank account nothing can be issued in Germany.

- **Who:** doctors and nurses write, issue and cancel. The front desk sees names and amounts, records payments and writes reminders, but sees no diagnoses or services. Administrators set prices and details. Doctors and administrators see totals and the CSV export.
- **Germany:** items come from the official text of the GOÄ (`src/ehr/goae-data.ts`, state of the text at the top of the file). When the law changes, run `scripts/goae-extract.mjs` again and check the tests. Laboratory services (section M) and rare sections are missing. Agreements above the highest multiplier (§ 2) are not supported. Warnings about services side by side cover only the notes to single items.
- **Other countries:** own services and the clinic's currency only.
- **Numbers** run without gaps for each clinic and year. Issued invoices cannot be changed or deleted, only cancelled by a second document. No automatic deletion is built in: decide with the tax adviser how long to keep them (§ 147 AO).
- **Nothing is sent.** Print invoices and reminders or save them as PDF. Reminders add no fees or interest.

Before the first real invoice, a tax adviser and a GOÄ billing expert have to check a few samples: VAT on each kind of service, own prices, wording of invoices and reminders, and the number range if other software was used before. The CSV is a plain table for the adviser, not a certified accounting export, and invoices are not electronic invoices in a structured format.

## Local

Put the three secrets in `.dev.vars` (ignored by git), then run `npm run dev:ehr`.

## Impressum, proofs and backups

- **Impressum:** the company details are in `src/data/legal.ts`. Fill in every field that is `null`. Until then the page `/impressum` says which details are missing. Have a lawyer check it.
- **Migration 0006** adds the lists "Data given to others" and "Data protection". Run `npx wrangler d1 migrations apply` as usual.
- **HIPAA and backups:** see [HIPAA_SETUP.md](HIPAA_SETUP.md).
