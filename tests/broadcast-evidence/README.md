# Broadcast typography and homepage evidence

Working branch: `work/tngo-broadcast-type-home-polish`.
Base: `be1b8897c6497e8011c9a4c7ab7a1cb51437c708` (verified against remote `main`).

`before/` contains captures from the unchanged main production build at 1440×900 and 390×844. `after/` contains captures from the local built Worker. These are development acceptance evidence, not a deployment or live-site verification.

Implemented in the assigned files:

- Self-hosted Barlow Condensed 600/700/800 and Barlow 400/500/600/700, with Latin, extended Latin and Vietnamese subsets and SIL licenses.
- Broadcast headings and body/UI type throughout the shared shell, readable owned CSS sizes, no legacy mono font token.
- Real POF Flare, Archon Story and Berger sport shooting Flare artwork in an accessible phone carousel. Prev/Next, selector tabs, arrow keys, mouse and native touch swipe. Channel links only; no simulated reactions, commerce actions, or weapon operation functionality.
- Header/channel icon geometry, homepage redundant headings, footer help-link removal without disabling service-worker updates.
- Contact page with Support, Advertise, Pro Squad and Inquiries destinations.

## Ownership blockers (not applied)

`ownership-pending.patch` is a reviewable proposed patch, **not part of the running app**. It applies cleanly but requires authorization to extend the assigned paths:

1. `lib/domain/access.ts` and `lib/domain/public-browsing.ts`: register `/contact` as a public destination. The real footer click currently opens Members only; the existing access-map test correctly fails on the missing rule.
2. `app/calendar/calendar-showcase.tsx` and `.css`: replace the duplicate animated logo rail with one static centered wrap, remove logo tiles, cap Shot Bonus and league logos at 160×44, and remove the two redundant headings. These defects actually live in the calendar component, not the owned homepage or shooting-sports files.
3. `app/academy/academy-home-view.tsx`: remove the repeated TNGO Academy eyebrow.

The calendar screenshots still show those known unimplemented items. They are not evidence that the logo requirements passed. The new Contact route cannot pass anonymous navigation until its access rule is added. No social, Studio or Account source files have been changed.

## Commands

```sh
PLAYWRIGHT_BROWSERS_PATH=/workspace/pw-browsers TNGO_TEST_CONCURRENCY=8 TNGO_TEST_TIMEOUT_MS=2400000 node scripts/cloud-verify.mjs
PLAYWRIGHT_BROWSERS_PATH=/workspace/pw-browsers node tests/broadcast-home.browser.mjs
PLAYWRIGHT_BROWSERS_PATH=/workspace/pw-browsers node scripts/acceptance/rendered-pages-check.mjs --only=/,/contact,/shooting-sports,/watch,/academy,/news
```

The browser test deliberately includes the real footer-to-Contact click and fails while the route registration is blocked. It asserts visible SVG aspect ratios, overflow, local fonts, loaded artwork, controls, keyboard and native swipe input at both requested viewports.
