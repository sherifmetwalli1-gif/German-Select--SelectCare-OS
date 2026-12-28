# German Select brand assets

**Rule: use only the original German Select logo and emblem.** Never retype "German Select" as a wordmark, never rebuild the logo in a font, and never recolour, stretch, outline or animate parts of it. If a design needs the brand mark and these files don't fit, ask the founder instead of improvising.

## Files

| File | What it is | Size |
|---|---|---|
| `public/static/images/brand/german-select-logo.png` | Full logo: silver "GERMAN" above the gold script "SELECT", transparent background | 1000 × 410 px |
| `public/static/images/brand/german-select-emblem.png` | GS emblem: the gold G and S monogram with the infinity loop, transparent background | 500 × 458 px |

Both files were taken from the live website (`germanselect.org/wp-content/uploads/2025/11/Logo-GS.webp` and `Icon-GS.webp`) on 23.12.2026, with their transparency kept. They are good for social media and screens. For print, signage or anything larger than about 1000 px wide, ask the web designer (Loukie Design) for the vector originals and replace these files.

## How to use them

- **Backgrounds:** both marks work on German Navy `#1a1a2e` and on Warm Cream `#faf8f5`. On photos or video, darken or blur the background behind the mark so that it stays legible.
- **Clear space:** keep at least the height of the gold "S" free on every side of the logo.
- **Minimum size:** logo at least 240 px wide on screen; emblem at least 64 px.
- **Emblem or logo:** use the emblem where space is square or small (profile picture, watermark, top of an end card). Use the full logo wherever the name must be read.
- **End cards for reels and ads:** emblem at the top, full logo below it, then the tagline and the date or CTA in plain text.
- **Text in the brand palette** (headlines, taglines, dates) is fine, as long as it does not imitate the logo.

## Palette (from `docs/BRANDING_CONCEPT_MEDICAL_SHOP.md`)

German Navy `#1a1a2e` · Primary Gold `#C9A227` · Warm Cream `#faf8f5`

## In the app

- Staff app: called "Global Select EHR" in plain text. Emblem on the navy side rail, full logo on the sign-in page, letters and invoices.
- Patient pages (home, booking, video, MediSense, account): `src/platform/site-header.js`. Information pages: `src/pages/site-bar.ts`. Change the header there, not page by page.
- Home-screen icons in `public/static/app/`: the original emblem, unchanged, centred on German Navy.
