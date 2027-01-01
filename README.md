# SelectCare OS

Website and practice software of [German Select](https://www.germanselect.org): treatments, online booking, video consultations and a clinical record.

Taking over? Start with [docs/HANDOVER.md](docs/HANDOVER.md).

Brand rules: [docs/brand/BRAND_ASSETS.md](docs/brand/BRAND_ASSETS.md). Use only the original logo files.

## What works

- `/booking`: visit type, doctor, free times from the real calendar, waiting list. No account needed.
- `/enquiry`: a question before booking. Staff answer it under "Enquiries".
- `/video`: waiting room and encrypted call in the browser, by appointment or while a doctor takes requests.
- `/account`: own bookings, questionnaire, data export, deletion.
- `/medisense`: symptom check. It says how soon to see a doctor and why. It makes no diagnosis.
- `/ehr`: staff workspace with calendar, waiting list, video, records, letters and access log.
- `/calculators`, `/wellness/exercises`, `/wellness/nutrition`, `/mindfulness`: general information and simple tools.
- `/doctors`, `/services`, `/retreats`, `/packages`: what German Select offers.

Booking, video, accounts and the staff workspace need a set-up clinic: [docs/CLINICAL_SETUP.md](docs/CLINICAL_SETUP.md).

## What only shows examples

`/dashboard`, `/premium`, `/doctor-dashboard`, `/admin`, `/analytics`, `/enterprise`, `/affiliate` and similar screens show made-up data and say so at the top. The list is `SAMPLE_PAGES` in `src/platform/access.ts`. `/marketplace` and `/subscription` are previews: nothing can be ordered there yet.

## Development

```bash
npm install
npm run dev        # website with live reload
npm run dev:ehr    # everything, with a local database
npm run build      # style sheet and app into dist/
npx vitest run     # tests
npx tsc --noEmit   # type check
```

| Folder | Content |
|--------|---------|
| `src/index.tsx` | Routes of the website and catalogue data |
| `src/pages/`, `src/components/` | Pages of the website |
| `src/platform/` | Booking, video, accounts, staff workspace, access rules |
| `src/styles/site.css` | Source of `public/static/site.css` (built with Tailwind, not checked in) |
| `public/static/vendor/` | Fonts, icons and scripts of others, each with its licence |
| `migrations/` | Database |
| `tests/` | Tests |

Built with Hono on Cloudflare Pages, D1 and KV. Deploy with `npm run deploy`.

## Rules for the website

- Nothing is loaded from other servers. The content security policy blocks it, and `tests/website.test.ts` checks it.
- No claims without proof: no ratings, patient counts, outcome figures, round-the-clock promises, reviews or certificates. `tests/website.test.ts` and `tests/compliance.test.ts` check it.
- A new API route stays closed until it is listed in `src/platform/access.ts`.
- Security functions: [docs/HIPAA_SETUP.md](docs/HIPAA_SETUP.md). This is not a statement of compliance.

## Contact

German Select, https://www.germanselect.org, info@germanselect.org
