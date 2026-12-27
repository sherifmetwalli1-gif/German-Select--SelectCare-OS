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

## 7. Invoices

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
