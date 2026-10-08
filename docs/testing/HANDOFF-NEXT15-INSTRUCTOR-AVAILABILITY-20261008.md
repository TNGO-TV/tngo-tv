# Instructor availability implementation — 8 October 2026

The existing reviewed Instructor page now includes a seven-day availability check with starting date, time zone and party size. It preserves the approved dark/charcoal and lime palette, responsive page structure and courses. Availability comes through the existing native calendar adapter and exact server-owned account/offering mapping contract; no second scheduling system or reservation promise was introduced.

The new service resolves only a current verified active Instructor/workspace, rechecks its versions after native reads, verifies the same account, bounds the final observation and returns only reviewed display identity and times. The endpoint is private/no-store, same-origin and bounded JSON; it accepts no native account, instructor ID, price or provider URL. Session keys and abort/request sequencing discard stale replies and remove private state on account changes.

Independent review reproduced and closed two issues before this checkpoint: malformed gateway401/403 responses now always show the sign-in action and do not expose parser/body details; valid calendar days whose DST transition skips midnight now use their first actual instant. Exhausted short windows and entirely skipped dates reject before a request. Native errors, empty calendars and unconfigured offerings remain distinct.

Verification:29 focused endpoint/native/DST tests and16 actual browser journeys at390/1440 pass. Independent review includes29 test passes,12 normal browser journeys,six malformed gateway observations and13 time-zone observations. Evidence and exact hashes are under evidence/INSTRUCTOR-AVAILABILITY-INTEGRATION-20261008.

Runtime composition remains an explicit outstanding integration: the default Worker native factory has no configured protected native reader or account/offering mappings and correctly returns unavailable. No live Odoo read/write, reservation, cancellation, charge, person-verification grant, tariff, provider activation or production deployment occurred. Native atomic reservation/cancellation and paid-booking settlement remain separate required Task5/9/11 work.
