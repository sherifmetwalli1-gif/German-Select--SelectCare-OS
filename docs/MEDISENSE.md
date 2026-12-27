# MediSense

MediSense answers one question for patients: how soon should a doctor look at this? It never names an illness and never shows a percentage.

| Part | File |
|---|---|
| Urgency rules and symptom search | `src/platform/triage.js` |
| Page | `src/platform/medisense.js`, served at `/medisense` |
| Symptom list | `src/services/medisense-pro.ts` |
| Clinical cases that must stay correct | `tests/medisense.test.ts` |

## How it decides

There are four results: emergency, doctor today, appointment in the next days, wait and watch. Each symptom has a starting level. Strength, duration, a sudden start, getting worse, age, pregnancy, illnesses and certain combinations can raise it. The page always shows the reasons.

Everything runs in the patient's browser. Answers are not sent or stored. Only if the patient chooses to book with the summary does it go into the message field of the booking form, where it can be read and changed first.

## Before patients use it

- **A doctor has to check the rules and the cases, and sign that off.** The rules follow common emergency guidance and general medical knowledge. No doctor has reviewed them, and there has been no clinical study.
- **A lawyer or regulatory expert has to check whether it is a medical device.** Under the EU Medical Device Regulation, software that advises patients on urgency probably is one. It then needs a conformity assessment before it is offered.
- Someone who speaks Arabic as a first language should read the Arabic texts.

Guidance used: [NHS, when to call 999](https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/), [NHS, sepsis](https://www.nhs.uk/conditions/sepsis/), [NHS, symptoms in pregnancy](https://www.nhs.uk/pregnancy/common-symptoms/pregnancy-symptoms-you-need-to-get-help-for/), [gesund.bund.de, emergency numbers](https://gesund.bund.de/notfallnummern). These rules had no published source at hand and need particular attention: testicular pain, black stool, back pain with bladder problems, meningitis signs, being unable to pass urine, fever with a weak immune system.

## Changing a rule

Add the case to `tests/medisense.test.ts` first, then change the rule. A test also checks that more or stronger symptoms never lead to a less urgent result.
