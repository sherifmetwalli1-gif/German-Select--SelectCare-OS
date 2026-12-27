# Third-party files served from our own site

Pages must not load anything from other servers, because that would pass on visitors' IP addresses.

| Folder | Package (npm) | Version | Licence |
|---|---|---|---|
| `fontawesome` | `@fortawesome/fontawesome-free` | 6.4.0 | Icons CC BY 4.0, fonts OFL 1.1, code MIT |
| `inter` | `@fontsource-variable/inter` | 5.3.2 | OFL 1.1 |
| `chart.js` | `chart.js` | 4.6.4 | MIT |
| `canvas-confetti` | `canvas-confetti` | 1.6.0 | ISC |

The only changes are: TTF fallbacks and source map references removed, and local paths in the style sheets.
`/static/site.css` is built from the classes used in `src` by `npm run build` (Tailwind CSS, MIT).
