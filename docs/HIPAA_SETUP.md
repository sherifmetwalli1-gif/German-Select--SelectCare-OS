# HIPAA setup

This guide maps the app to the [HIPAA Security Rule](https://www.law.cornell.edu/cfr/text/45/164.312) and lists what people have to do. **It is not a statement that the clinic is compliant.** There is no official HIPAA certificate. Do not use "HIPAA compliant" in public before part 2 is done.

**Does HIPAA apply?** It binds health plans, clearinghouses and providers who send health data electronically in [certain US transactions](https://www.law.cornell.edu/cfr/text/45/160.103), such as claims to US insurers, and their service providers. A clinic in Egypt or Germany without US insurance claims is usually not covered. Have a lawyer confirm this. GDPR and local law apply regardless.

## 1. What the app does

| Rule | Function |
|---|---|
| Unique users, 164.312(a)(2)(i) | One account per person, roles with only the rights they need |
| Emergency access, (a)(2)(ii) | "Emergency access" with a reason, 4 hours, reviewed afterwards |
| Automatic logoff, (a)(2)(iii) | After 15 minutes without activity, and after 8 hours in any case |
| Encryption, (a)(2)(iv), (e)(2)(ii) | Transport by HTTPS. ID numbers, notes, letters, bookings and proofs are also encrypted in the database. Names, diagnoses and medication rely on the encryption of the hosting provider |
| Audit controls, (b) | Every view and change is logged. The log cannot be changed or deleted, and changes would be detected |
| Integrity, (c) | Signed notes and letters are locked |
| Authentication, (d) | Password and a second step for all staff |
| Accounting of disclosures, [164.528](https://www.law.cornell.edu/cfr/text/45/164.528) | Record > Privacy > "Data given to others", six years |
| Proof of duties, [164.308](https://www.law.cornell.edu/cfr/text/45/164.308), [164.316](https://www.law.cornell.edu/cfr/text/45/164.316) | Page "Data protection": duties, dates, incidents, automatic checks. Entries cannot be changed or deleted |

## 2. What people have to do

1. **Contract with the hosting provider.** A business associate agreement is required before patient data is stored. [Cloudflare signs one only with Enterprise customers](https://www.cloudflare.com/trust-hub/us-privacy-compliance/). Get written confirmation that Workers, Pages, D1 and KV are included. The same goes for every other provider that receives patient data (email, relay, backup storage).
2. **Name a security officer.**
3. **Risk analysis** and measures against each risk.
4. **Written rules**: access, passwords, lost devices, leaving staff, sanctions, incidents, emergencies.
5. **Train everyone**, and repeat it.
6. **Check** the access log, staff accounts and backups regularly.
7. **Notice of privacy practices** for patients, written or checked by a lawyer.

Record each one on the page "Data protection". The rule asks for "regular" checks. The intervals on that page are our own choice.

## 3. Backups

```bash
export BACKUP_KEY=<openssl rand -hex 32, kept in a safe>
scripts/backup.sh backup selectcareos-production --remote
scripts/backup.sh check backups/<file>.sql.gz.enc
```

`check` decrypts the copy, restores it into an empty database and recalculates the access log. Store copies in a second place, apart from `BACKUP_KEY` and `DATA_KEY`. Without `DATA_KEY` the encrypted fields in a backup cannot be read.

## 4. If something happens

1. Stop it: deactivate the account (Staff), or change `JWT_SECRET` to sign everybody out.
2. Keep the evidence: do not delete anything.
3. Record the incident under "Data protection".
4. Ask a lawyer at once who must be informed. GDPR generally allows 72 hours for the authority.
