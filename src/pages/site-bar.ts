/**
 * The one header of all public information pages: original emblem on German Navy, the same destinations everywhere.
 * Self-contained on purpose, because every page brings its own style sheet.
 */
const LINKS = [['/doctors', 'Doctors'], ['/services', 'Treatments'], ['/packages', 'Packages'], ['/retreats', 'Retreats'], ['/calculators', 'Calculators'], ['/medisense', 'MediSense'], ['/account', 'My account']]

export const siteBar = (current = '') => `<style>
.gs-bar{background:#1a1a2e;color:#fff;font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;position:relative;z-index:60}.gs-bar>div{max-width:1240px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;gap:8px 24px}
.gs-bar img{width:64px;height:auto;display:block;max-width:none}.gs-bar nav{display:flex;gap:4px 20px;flex:1;overflow-x:auto}.gs-bar nav a{color:#fff;text-decoration:none;padding:8px 0;border-bottom:2px solid transparent;white-space:nowrap}.gs-bar nav a:hover,.gs-bar nav a[aria-current]{border-color:#c9a227}
.gs-bar a.gs-book{background:#c9a227;color:#1a1a2e;font-weight:700;padding:9px 18px;border-radius:8px;text-decoration:none;white-space:nowrap}.gs-bar a:focus-visible{outline:3px solid #c9a227;outline-offset:2px}
@media (max-width:760px){.gs-bar>div{flex-wrap:wrap;padding:8px 12px}.gs-bar nav{order:3;flex:1 0 100%}.gs-bar a.gs-book{margin-inline-start:auto}}@media print{.gs-bar{display:none}}
</style><header class="gs-bar"><div><a href="/" aria-label="Home"><img src="/static/images/brand/german-select-emblem.png" alt="German Select" width="500" height="458"></a>
<nav aria-label="Main">${LINKS.map(([href, name]) => `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav><a class="gs-book" href="/booking">Book an appointment</a></div></header>`
