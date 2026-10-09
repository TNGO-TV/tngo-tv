# Activated 20261009 isolated booking profile

This is a separate private acceptance profile for
`https://tngo-tv-qa-20261009.odoo.com`, UUID
`7b5caf59-f1b2-4360-ad45-d40e02741794`. The prior copy profile and its unknown
journals remain historical and are not accepted by this profile.

The supported import creates only four administrator-only manual event fields,
four unbound/unpublished actions, and fresh XML-identified synthetic records:
a customer without email, company-1 capacity-one nonshareable resource,
unpublished Los Angeles offering, and Monday 10–12 availability. The native
resource calendar default must remain populated: clearing it violates the
underlying required calendar. No existing calendar, access membership, job,
payment module or provider is changed.

Fresh import readback in `BOOKING-CONNECTED-20261009/install-corrected.json`
discovered type/resource 3, customer 63, slot 3, cancellation 1545,
reservation 1546, slots reader 1547 and precise event reader 1548. These values
are evidence for this UUID only. The caller source pins those fixture values,
the four action code hashes and the new module XMLIDs in
`lib/server/odoo-booking-fresh-copy-profile.ts`. Existing private and production
factories retain their previous profiles; `createFreshIsolatedBookingApp`
selects the new JSON2 composition explicitly and verifies both native and local
database binding. It starts no server or route and changes no production default.

The slot helper normalizes native timezone-aware values to UTC before JSON2
serialization. The event helper returns native `write_date` with all six
fractional digits, retaining the existing request/action millisecond comparison.
Reservation/cancellation retain exact operation hashes, ownership, whole-event
checks, locks and receipts. No stale request, historical unknown outcome or
native receipt may be rewritten to finish acceptance.

After confirmed cancellation and exact slot restoration, archive only this
package's synthetic offering/resource/customer; preserve events, receipt fields,
source artifacts and the UUID-bound SQLite journal. Failed import receipts and
the first package are retained alongside the corrected package. Native acceptance
results are recorded separately from source tests and must not be inferred from
installation or the existence of this document.

Fresh availability and reservation dispatch use active-record filtering so an archived cancellation releases its hour. Receipt and history reads retain inactive records. The native action code hashes are unchanged; source rebooking regressions and actual restored-slot evidence are recorded in the acceptance result.
