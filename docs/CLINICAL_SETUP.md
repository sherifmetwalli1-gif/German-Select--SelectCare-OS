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

## 4. Optional

- `KV` (KV namespace binding): keeps a second copy of the access log fingerprint, so that a shortened log is noticed.
- `VIDEO_DOMAIN`: your own Jitsi server. Without it, video calls use the public `meet.jit.si`.

## Local

Put the three secrets in `.dev.vars` (ignored by git), then run `npm run dev:ehr`.
