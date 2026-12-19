# Brand Studio compatibility entry

Canonical main `be1b8897c6497e8011c9a4c7ab7a1cb51437c708` deliberately retired the duplicate Brand Studio page in commit `888cfe945f071e97bbe6bef696f653aa17937565`, merged PR [#430](https://github.com/TNGO-TV/tngo-tv/pull/430). Its canonical authenticated workspace is `/channel-studio`.

The owner subsequently explicitly authorized the minimal compatibility redirect required by the dashboard brief. `/brand-studio` now uses a GET compatibility handler that authenticates through `requireCustomerUser`, checks `brandStudioAccessForEmail` with the verified account ID, and redirects to `/channel-studio`. A supplied channel must appear in that principal’s authorized channel list. Arrays, arbitrary URLs and other tenants’ selectors are rejected. The destination repeats its existing authorization and all APIs retain their existing membership, tenant and publication checks.

The entry renders no workspace or assets. There is still exactly one Studio implementation. No wildcard or public access was added: the registry has one exact protected entry and session initialization recognizes only that path, optional trailing slash, and its RSC document. `/brand-access` and `/studio/brand-access` remain retired.

The owner’s explicit scope loan covers `app/brand-studio/route.ts`, the exact additions in `lib/domain/access.ts` and `lib/server/clerk-customer.ts`, its rendered-page fixture registration, and directly related assertions in `tests/retired-routes.test.mjs`, `tests/studio-frame.test.mjs`, `tests/clerk-customer.integration.test.mjs` and the T9 browser helper. The separate mobile helper loan covers T9, T10 and the Overview comparison helper.

Tests assert the real redirect and rendered canonical dashboard for an authorized viewer, login for signed-out visitors, denial for an authenticated outsider and another channel, exact session-path matching, and absence of any duplicate workspace. The strict browser matrix keeps its HTTP 200 requirement after following the authorized redirect and checks the final canonical pathname and selected channel. It does not count a missing route or authentication page as dashboard success.
