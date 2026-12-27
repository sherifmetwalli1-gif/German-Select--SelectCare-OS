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

## Local

Put the three secrets in `.dev.vars` (ignored by git), then run `npm run dev:ehr`.

## Impressum, proofs and backups

- **Impressum:** the company details are in `src/data/legal.ts`. Fill in every field that is `null`. Until then the page `/impressum` says which details are missing. Have a lawyer check it.
- **Migration 0006** adds the lists "Data given to others" and "Data protection". Run `npx wrangler d1 migrations apply` as usual.
- **HIPAA and backups:** see [HIPAA_SETUP.md](HIPAA_SETUP.md).
