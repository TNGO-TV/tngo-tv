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

The calendar screenshots still show those known unimplemented items. They are not evidence that the logo requirements passed. The new Contact route still returns HTTP 404 directly, and cannot pass anonymous footer navigation until its access rules are added. No social, Studio or Account source files have been changed.

## Commands

```sh
WRANGLER_REGISTRY_PATH=/workspace/broadcast-wrangler-registry TNGO_CHROMIUM_PATH=/usr/bin/chromium TNGO_TEST_CONCURRENCY=2 TNGO_TEST_TIMEOUT_MS=2400000 node scripts/cloud-verify.mjs
TNGO_CHROMIUM_PATH=/usr/bin/chromium node tests/broadcast-home.browser.mjs
TNGO_CHROMIUM_PATH=/usr/bin/chromium node scripts/acceptance/rendered-pages-check.mjs --only=/,/contact,/shooting-sports,/watch,/academy,/news
```

The browser test deliberately includes the real footer-to-Contact click and fails while the route registration is blocked. It asserts visible SVG aspect ratios, overflow, local fonts, loaded artwork, controls, keyboard and native swipe input at both requested viewports.

Diagnostic screenshot capture (does **not** constitute a green acceptance run):

```sh
TNGO_CHROMIUM_PATH=/usr/bin/chromium node tests/broadcast-home.browser.mjs --capture-blockers
```

The diagnostic mode records Contact's blocked click and 404 explicitly, then continues the independent homepage, shooting-sports, Watch, Academy and News checks at both requested sizes. Default mode retains the required successful Contact navigation assertion. System Chromium is required here because the downloaded Playwright browser lacks H.264/AAC decoding.

## Screenshot index

| View                           | Before desktop                   | After desktop                          | Before mobile                  | After mobile                         |
| ------------------------------ | -------------------------------- | -------------------------------------- | ------------------------------ | ------------------------------------ |
| Hero                           | [1440](before/hero-1440.png)     | [1440](after/hero-1440.png)            | [390](before/hero-390.png)     | [390](after/hero-390.png)            |
| POF Flare                      | [1440](before/phone-1440.png)    | [1440](after/phone-pof-1440.png)       | [390](before/phone-390.png)    | [390](after/phone-pof-390.png)       |
| Archon Story                   | [1440](before/phone-1440.png)    | [1440](after/phone-archon-1440.png)    | [390](before/phone-390.png)    | [390](after/phone-archon-390.png)    |
| Berger sports Flare            | [1440](before/phone-1440.png)    | [1440](after/phone-berger-1440.png)    | [390](before/phone-390.png)    | [390](after/phone-berger-390.png)    |
| League logos (blocked)         | [1440](before/logos-1440.png)    | [1440](after/logos-1440.png)           | [390](before/logos-390.png)    | [390](after/logos-390.png)           |
| Event Calendar (blocked)       | [1440](before/calendar-1440.png) | [1440](after/calendar-1440.png)        | [390](before/calendar-390.png) | [390](after/calendar-390.png)        |
| Homepage Academy               | [1440](before/academy-1440.png)  | [1440](after/academy-1440.png)         | [390](before/academy-390.png)  | [390](after/academy-390.png)         |
| Footer                         | [1440](before/footer-1440.png)   | [1440](after/footer-1440.png)          | [390](before/footer-390.png)   | [390](after/footer-390.png)          |
| Contact direct (still 404)     | [1440](before/contact-1440.png)  | [1440](after/contact-direct-1440.png)  | [390](before/contact-390.png)  | [390](after/contact-direct-390.png)  |
| Contact footer click (blocked) | [1440](before/contact-1440.png)  | [1440](after/contact-blocked-1440.png) | [390](before/contact-390.png)  | [390](after/contact-blocked-390.png) |
