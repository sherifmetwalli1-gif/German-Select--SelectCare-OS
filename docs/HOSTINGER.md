# Running the app at Hostinger

The website `germanselect.org` already runs WordPress at Hostinger. **The app gets its own address, `app.germanselect.org`.** Never deploy it to `germanselect.org`: a deployment replaces everything that is there.

Not tried at Hostinger yet. The same package was tested on an ordinary Linux machine with Node.js 22.

## 1. What is needed

- A Hostinger plan that runs Node.js web apps, with Node.js **22.13 or newer**.
- A server location that suits health data, and a signed data processing agreement with Hostinger. See [PATIENT_DATA_DE_EU_UK.md](PATIENT_DATA_DE_EU_UK.md). A lawyer or data protection officer decides whether shared hosting is good enough for patient records. A server of your own (VPS) runs the same package, see 8. **We recommend the VPS for patient records.**

## 2. Create the app

1. In hPanel create a **new website** of the type Node.js web app with the address `app.germanselect.org`. Do not open the existing website.
2. Source: this repository, or a ZIP made with `git archive --format=zip -o app.zip HEAD`.
3. Settings:

| Setting | Value |
|---|---|
| Node.js version | 22 or newer |
| Install | `npm ci --include=dev` (the build needs the developer packages) |
| Build | `npm run build:node` |
| Output folder | `dist-node` |
| Start file | `dist-node/server.js` |

`dist-node` is complete. It also runs alone: `node dist-node/server.js`.

## 3. Environment variables

Enter them in hPanel, never in the repository. Create secrets with `openssl rand -hex 32`, a different one for each name.

| Name | Purpose |
|---|---|
| `JWT_SECRET` | Signs sessions. |
| `DATA_KEY` | Encrypts patient data. **Keep a copy in a safe. Without it the data is lost.** |
| `EHR_BOOTSTRAP_TOKEN` | Creates the first administrator. Remove it afterwards. |
| `BACKUP_KEY` | Encrypts the daily backups. Keep a copy in a safe. Without it no backups are made. |
| `DATA_DIR` | Folder for the database, for example `/home/<user>/selectcare-data`. It must be outside the app and outside `public_html`. Default: `selectcare-data` in the home folder. |
| `BACKUP_DIR` | Optional, best on another disk. Default: `backups` in `DATA_DIR`. If it is set, each patient file is also stored there at once, in `files`. |
| `PROXY_HOPS` | How many of Hostinger's own servers pass a request on, see 5. |
| `SITE_URL` | `https://app.germanselect.org` |
| `MAIL_URL`, `MAIL_KEY`, `MAIL_FROM` | Optional, see [CLINICAL_SETUP.md](CLINICAL_SETUP.md), 5. |
| `OPENEHR_…`, `FHIR_…` | Optional, see [EXCHANGE.md](EXCHANGE.md). |
| `TURN_URLS`, `TURN_SECRET` | Optional, see CLINICAL_SETUP.md, 6. |

Never set `DEMO`: it opens example screens with invented data.

The host sets `PORT` itself. The database is created and updated at every start. No cron job is needed: the app sends due emails and makes the backups by itself while it runs.

## 4. First administrator

See [CLINICAL_SETUP.md](CLINICAL_SETUP.md), 3. For a clinic in Germany use `"country":"DE"` and leave out `hie`.

## 5. Visitor addresses

The limits against mass registration and the access log need the visitor's real address. Set `PROXY_HOPS=1`, sign in, and open **Access log**. If it shows your own internet address, the value is right. If it shows an address of Hostinger, or of a delivery network (CDN) in front, try `2`. Do not choose a higher value than needed: visitors could then invent an address.

Repeat this check whenever a CDN is switched on or off.

## 6. Backups

Every 24 hours the app writes an encrypted copy, reads it back as a test, and keeps the newest 14. They hold the database. **Patient files (scans, reports, pictures) are not in them:** they lie encrypted in `files` in `DATA_DIR`, one file per document, and never change. Both are on the same server, so **copy both, `backups` and `files`, to another place regularly**. Look for `Backup written` in the app's log; `BACKUP FAILED` needs attention at once.

Restore, with `BACKUP_KEY` set:

```bash
node dist-node/server.js restore /path/selectcare-<date>.scb /path/new.db
```

Stop the app. Move `selectcare.db`, `selectcare.db-wal` and `selectcare.db-shm` out of `DATA_DIR`, put `new.db` there as `selectcare.db`, make sure that `files` is there too, and start the app. The files open only with the same `DATA_KEY`. Practise this before the first patient.

## 7. After each deployment

```bash
npm run preflight -- https://app.germanselect.org
```

Then book a test appointment and cancel it. Check that `selectcare.db` is still the same file in `DATA_DIR`. The app must run as one process.

## 8. Own server (VPS)

Choose a VPS with **Ubuntu 24.04** in an EU data centre, at least 2 GB of memory, nothing else on it. Let `app.germanselect.org` point to its address (an `A` record; leave the records of the website alone). Then, signed in as root:

```bash
git clone https://github.com/sherifmetwalli1-gif/German-Select--SelectCare-OS.git /opt/selectcare
bash /opt/selectcare/scripts/install-vps.sh app.germanselect.org
```

The script installs Node.js and the web server Caddy (which gets the HTTPS certificate), creates a user without rights for the app, makes the secrets, opens only the ports for SSH and the web, and starts the app. It asks before it changes anything.

- Secrets are in `/etc/selectcare.env`. **Copy `DATA_KEY` and `BACKUP_KEY` to a safe at once.**
- Data are in `/var/lib/selectcare`, backups in `/var/backups/selectcare`. Copy the backup folder to another place every day: the database and all patient files are in it.
- New version: `git -C /opt/selectcare pull`, then run the script again. Secrets and data stay.
- Rescue and restore: `selectcare reset-admin <email>`, `selectcare restore <backup> <new.db>`
- Log: `journalctl -u selectcare`
- Ask Hostinger whether the disk is encrypted, see [PATIENT_DATA_DE_EU_UK.md](PATIENT_DATA_DE_EU_UK.md). The script does not encrypt it.
- Sign in with an SSH key and switch off password sign-in for SSH.

The script was checked for errors and its parts were tried in a container, but it has not run on a Hostinger VPS yet.
