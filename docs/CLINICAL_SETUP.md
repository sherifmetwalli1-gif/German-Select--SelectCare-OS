# Setting up accounts, bookings and the clinical record

Until all of this is in place, `/ehr`, patient accounts, bookings and video requests answer "not set up" (503) and store nothing.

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

Sign in at `/ehr`, set up two-step login and keep the recovery codes. Create a second administrator, so that one can reset the other's two-step login.

For a clinic in Germany send `"country":"DE"` and leave out `hie`. The country sets the clinic's clock.

## 4. Before patients can book

1. **Staff**: create each physician, then choose their public profile in the same table.
2. **Hours and visit types**: enter working hours. A doctor without working hours cannot be booked online. Check the starter visit types and their length.
3. Physicians who want requests without an appointment turn on "Take requests" under **Video**.

The system sends no email or text message. Staff copy the text with the private link and send it themselves.

## 5. Video consultations

Picture, sound and chat run directly between the two browsers. The server only passes on the connection data, encrypted, and deletes it when the call ends.

Some company and mobile networks block direct connections. For those, run your own [coturn](https://github.com/coturn/coturn) relay with `use-auth-secret` and set:

- `TURN_URLS`: for example `turn:turn.example.org:3478,turns:turn.example.org:5349`
- `TURN_SECRET`: the relay's `static-auth-secret` (as a secret, like the ones above)

The relay sees internet addresses but cannot decrypt the call. Without it, calls in such networks fail.

**Germany:** the service is not certified under Annex 31b BMV-Ä. Do not bill it to statutory health insurance.

## 6. Optional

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

## Local

Put the three secrets in `.dev.vars` (ignored by git), then run `npm run dev:ehr`.

## Impressum, proofs and backups

- **Impressum:** the company details are in `src/data/legal.ts`. Fill in every field that is `null`. Until then the page `/impressum` says which details are missing. Have a lawyer check it.
- **Migration 0006** adds the lists "Data given to others" and "Data protection". Run `npx wrangler d1 migrations apply` as usual.
- **HIPAA and backups:** see [HIPAA_SETUP.md](HIPAA_SETUP.md).
