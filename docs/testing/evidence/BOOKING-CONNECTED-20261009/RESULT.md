# Fresh copy native booking acceptance — 9 October 2026

The fresh activated copy completed one native reserve/cancel journey for 12 October, 10:00–11:00 America/Los_Angeles (17:00–18:00 UTC). The shared isolated application verified both native receipts, reopened both customer and instructor histories, confirmed cancellation, and showed the exact hour available again. Final native receipt readback and fixture archival passed; the native window was released at 07:30 UTC.

## Identity and setup

Only `https://tngo-tv-qa-20261009.odoo.com`, UUID `7b5caf59-f1b2-4360-ad45-d40e02741794`, company 1/site 1 were used. The existing secure key loader remained unchanged. Fresh module `tngo_booking_operations_copy_20261009` installed through the supported import wizard. Discovered IDs: type/resource/slot 3, customer 63, reserve action 1546, cancel action 1545, availability action 1547, precise snapshot action 1548. Each action is administrator-only, unbound and unpublished. The offering stayed unpublished and in America/Los_Angeles throughout.

The first import failed because explicitly clearing the resource calendar violated a native required field; readback verified rollback. Removing that explicit false value retained the native default calendar 2. The corrected archive SHA256 is `303fb687cfab59dbeb6fee7cce03c1942730d1342b32077ef67dc8b8cc410639`. Original artifacts, both failed receipts, correction and successful install readback are preserved.

## Actual native evidence

- `connected-la.json`: event 1, one confirmed reserve and one confirmed cancel in `connected-la.sqlite`; both operation versions are 3. Reserve replay did not create another event. Customer and instructor history reopen checks passed. Native cancellation used precise revision `2026-10-09T07:10:05.893Z`.
- That first run ends with a failed restored-slot assertion. It remains unchanged and is not labeled a wholly passing run.
- `cancel-capacity-readback.json` and `active-slot-comparison.json`: cancellation correctly archived the event. The availability caller's `active_test:false` included archived occupancy; true returned the exact 17:00–18:00 UTC hour.
- `availability-restored.json`: the corrected actual shared application returned that hour and both confirmed cancelled histories. Both existing operation rows have identical before/after hashes; no reserve/cancel was repeated.
- `final-native-readback.json`: both exact stored native receipts match journal requests and hashes, UUID before/after matches, event remains cancelled. Only type 3, resource 3 and customer 63 were archived. Outgoing mail count is zero. Events, receipt fields and action/schema evidence remain retained.
- `native-window-released.json`: the serialized native window is released; no further native calls are planned by this lane.

## Source correction and checks

A separate named fresh-copy composition pins this UUID, fixture IDs and all four action hashes. Existing production and old-copy profiles retain their defaults. Fresh availability and fresh reservation execution use `active_test:true`; evidence/receipt/history reads and cancellation execution retain false. Installed action source and hashes were unchanged by this context correction.

101 JavaScript checks pass (`rebooking-verified.log`), including actual reservation adapter dispatch and the closed JSON2 context guard. All 30 Python booking XML checks pass (`python-final.log`). The new archived-occupancy regression executes the actual fresh reservation XML with ORM doubles: a new operation can reserve after cancellation, active occupancy still blocks it, and an archived receipt replay cannot create a duplicate. This rebooking regression is source-only; no second native reservation was made. Changed-source lint passes (`lint-final.log`).

Required `node scripts/cloud-verify.mjs` stops at the inherited missing Commerce `lib/server/creator-posting-bridge` import (`cloud-verify-post-rebooking.log`). No full lane verification pass is claimed. Command has that file in its integration checkout and owns merged TypeScript and integration checks.

## Preservation and limits

All 104 files in the prior backup evidence manifest and all six old SQLite databases remain byte-identical (`preservation.json`). The old UUID's unknown cancellation remains unresolved historical evidence and was never reconciled against this copy. The dirty build cache and generated Python cache are excluded from source commits.

This is controlled shared-handler acceptance using synthetic Clerk ingress, real native JSON2 actions, and a durable SQLite journal. It does not prove an external user login or complete production rollout. Original Task 5 acceptance scoring remains with Parent/Command. No payments, jobs, access, credentials, deployment or DNS were changed. The observed trial expiration parameter is not a guaranteed SaaS lifetime. The new source/evidence/SQLite backup receipt is recorded separately after its restore verification.
