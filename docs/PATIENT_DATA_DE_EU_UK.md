# Patient data from Germany, the EU and the United Kingdom

What the app does, and what the company still has to do. This is a working list, not legal advice, and **not a statement that the app or a server is compliant**. A data protection lawyer has to confirm it before the first real patient. Sources were read on 27 December 2026 through search results, so check the current wording.

## What the app does

| Need | In the app |
|---|---|
| Only the right people see a record | Roles, two-step login, records restricted to the care team, emergency access with a reason |
| Traceable access | Every view, change and download is logged; the log is chained, so that later changes are noticed |
| Encryption | Files, ID numbers, notes in follow-ups, messages and contact details of bookings are encrypted with `DATA_KEY`. **Names, birth dates and clinical entries of the record are not encrypted separately in the database**, so the server's disk must be encrypted. HTTPS for all connections |
| Nothing disappears unnoticed | Entries and files are withdrawn with a reason, not deleted |
| Copy for the patient | Export of the record; files can be downloaded one by one |
| Patient access | Staff check who the person is and give a code that works once. Patients see only what is shared with them; opening, sending and disconnecting are logged |
| Backups | Encrypted, tested when written. Patient files are copied separately, see [HOSTINGER.md](HOSTINGER.md), 6 |

## Which rules apply where

| | Germany and EU | United Kingdom |
|---|---|---|
| Law | GDPR, in Germany also BDSG, section 203 StGB (medical secrecy) and section 630f BGB (record) | UK GDPR and Data Protection Act 2018 |
| Company outside the country | Representative in the EU (Art. 27 GDPR), unless an exception applies | [Representative in the UK, appointed in writing](https://www.legislation.gov.uk/eur/2016/679/article/27/data.html), unless an exception applies |
| Server in the EU | Allowed | Allowed: [EEA countries have full adequacy](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/a-brief-guide-to-international-transfers/) |
| EU to UK | [Adequacy decisions renewed until 27 December 2031](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/international-transfers/receiving-personal-information-from-the-eea/) | – |
| Access from Egypt | No adequacy decision: safeguards such as standard contractual clauses, and a transfer assessment | Not covered by adequacy: UK transfer agreement or addendum, and a transfer risk assessment |
| Keeping records | Usually ten years after treatment ends (section 630f BGB) | NHS code: [adult records 8 years](https://digital.nhs.uk/data-and-information/information-governance/guidance/records-management-code-of-practice/appendix-ii/retention-schedule-care-records), other periods for some records. Whether it binds a private clinic abroad has to be clarified |
| Cloud | [Section 393 SGB V](https://www.gesetze-im-internet.de/sgb_5/__393.html) asks providers in the statutory health system for a C5 attestation of the cloud service. According to [BVMed](https://www.bvmed.de/download/c5-testat-393-sgb-v-cloud-einsatz-im-gesundheitswesen) it does not cover purely private treatment; law firms see mixed practices differently | No rule found that names one certificate |
| Treating patients there | Licence and professional law of the place of treatment | [CQC says it does not normally regulate providers based outside England](https://www.cqc.org.uk/care-services/help-choosing-care/choosing-online-healthcare-service). A site or staff in the UK changes that |

A server in the EU can hold the records of all three groups. The location alone is not enough: people who open the records from Egypt count as a transfer.

## Before the first real patient

- [ ] Processing agreement with the host signed (Hostinger's: https://www.hostinger.com/legal/dpa). Ask in writing: may health data be stored on this plan, in which country, is the disk encrypted, which subcontractors, which attestations (ISO 27001, C5)? No answer to these was found in public search results.
- [ ] A server used by nobody else (VPS or dedicated) rather than shared hosting, as our recommendation for patient records
- [ ] Data protection impact assessment (Art. 35, in both laws). Draft: [CONTROLLER_PACK.md](CONTROLLER_PACK.md), 2
- [ ] Data protection officer: check whether one is needed
- [ ] Representatives in the EU and the UK named, then enter them in `src/data/legal.ts`
- [ ] Contracts and assessment for access from Egypt
- [ ] Confidentiality agreement for everybody who can reach patient data, also technicians (section 203 StGB)
- [ ] Record of processing activities, and a plan for data breaches (72 hours to the authority, in both laws). Drafts: CONTROLLER_PACK.md, 1 and 3
- [ ] How long each kind of data is kept, decided and written down
- [ ] Penetration test by an outside company
