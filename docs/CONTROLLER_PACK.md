# Papers for the data controller

Drafts for whoever is the controller (Verantwortlicher). They describe what the app does and leave open what only the controller can decide. **Not legal advice and not a statement of compliance.** Have a data protection lawyer check them before the first real patient. Do not fill them in here: this repository is public. Copy them to a private place.

Which law applies where: [PATIENT_DATA_DE_EU_UK.md](PATIENT_DATA_DE_EU_UK.md).

## 1. Record of processing activities (Art. 30 GDPR and UK GDPR)

Controller: ____ (name, address, contact). Representative in the EU / UK, if needed: ____. Data protection officer, if needed: ____ (cannot be the controller).

| Activity | Purpose | People | Data | Recipients | Kept in the app |
|---|---|---|---|---|---|
| Bookings, waiting list | Appointments | Patients | Name, contact, reason, questionnaire answers | Clinic staff, host | Until deleted by a decision still to be made: ____ |
| Patient account | Appointments, documents | Patients | Name, contact, password (hashed) | Host | Until the patient deletes it |
| Patient record | Treatment, documentation duty | Patients | Health data, ID and insurance numbers, files | Clinic staff, host; others only if entered under "Data protection" | No automatic deletion. Period: ____ |
| Documents online | Handing over findings, receiving documents | Patients | Shared files and letters, files sent by patients | The patient, clinic staff, host | As part of the record |
| Video consultation | Treatment | Patients, doctors | Picture and sound, directly between the two or through the relay | Relay provider, if used: ____ | Not recorded |
| Invoices | Billing | Patients | Name, address, services, diagnosis, payments | Tax adviser: ____ | Period under tax law: ____ |
| Emails | Confirmations, reminders | Patients | Address, clinic, time, link; no health details | Mail provider: ____ | Content until sent; proof of sending 90 days |
| Access log | Security, proof | Staff, patients | Who opened what and when, IP address | Administrators, auditors | No automatic deletion. Period: ____ |
| Staff accounts | Access | Staff | Name, email, role, licence number | Administrators | Deactivated, not deleted |
| Backups | Recovery | All above | Encrypted copy of the database; files as encrypted copies | Host, second storage place: ____ | The newest 14 daily copies |

Transfers outside the EU/UK (for example staff in Egypt opening records): country ____, legal basis ____, assessment dated ____.

## 2. Impact assessment, draft (Art. 35)

Health data on a larger scale usually needs one. **Purpose:** records, documents and appointments for treatment. **Why needed:** the clinic has to document treatment. **Less data possible?** ____

| Risk | Already in the app | Still open for the controller |
|---|---|---|
| Stranger signs in as staff | Two-step login, lock after failed attempts, sign-out after 15 minutes without activity and at the latest after 8 hours | No shared accounts; remove people on the day they leave |
| Staff open records out of curiosity | Roles, restricted records, emergency access with a reason, log of every access | Check the log regularly: who ____, how often ____ |
| Documents go to the wrong person | One-time code after an identity check, birth date, five guesses, warning if the email differs from the record | Written rule for checking identity, also for parents and guardians |
| Patient's account is taken over | Long password, lock, single-use reset links | Accounts have **no two-step login for patients yet**. Accept the risk or wait: ____ |
| Server is stolen or copied | Files, ID numbers, messages and contact details of bookings are encrypted | **Names, birth dates and clinical entries are readable in the database**: the disk must be encrypted. Confirmed by the host on ____ |
| Data are lost | Daily encrypted backup, checked when written | Copy to a second place, keys in a safe, restore practised on ____ |
| Harmful file from a patient | Only PDF, pictures and DICOM, checked by content | No virus scan: keep browsers and computers up to date |
| New document is overlooked | Shown under "My work" until checked | Who looks each day: ____, deputy: ____ |
| Access from outside the EU/UK | Log shows the address | Contract, transfer assessment |

Result: remaining risk ____ . If it stays high, ask the authority first (Art. 36). Date, name: ____

## 3. If something goes wrong

1. **Stop it.** Team: deactivate the account or give it a new password (this signs out all its devices). Record, "Online access": disconnect. If the server itself is affected, take it off the network, but do not delete or reinstall it.
2. **Write down** when it was noticed and by whom, what happened, whose data, how many people. Keep the latest backup and a new copy of the database: the access log is in it.
3. **Within 72 hours** of becoming aware, report to the data protection authority, unless a risk to people is unlikely (Art. 33). Details can follow later. Which authority: ____ (Germany: of the federal state; UK: ICO). Let the lawyer say whether more than one is responsible.
4. **Tell the patients** without delay if the risk to them is high (Art. 34).
5. Tell the lawyer, the insurer and the host. Numbers: ____
6. Keep a record of every incident, also of those that were not reported.

## 4. When a patient asks for their data

Check who is asking. Answer within one month (Art. 12). Copy: "Print the record", "Export (FHIR)" and the files one by one. Correction: signed notes get an addendum and stay as they were. Changed contact details replace the old ones; the log keeps which field changed and by whom, not the old value. Deletion: treatment records usually have to be kept, so ask the lawyer before refusing or deleting.

## 5. Start of work

| Decision | Name, date |
|---|---|
| Contract with the host signed | |
| Contract with the mail provider signed, if emails are used | |
| Confidentiality agreements of all staff and technicians | |
| Periods for keeping data decided | |
| Impact assessment finished | |
| Lawyer has checked these papers | |
| Second administrator named | |
| Daily check of patient documents and System page assigned | |
