# Resumed Command integration checkpoint

Source `2a6d34ea2cbfae4fb9d970da2165e7867707a9cb` passes typecheck, lint, build and 2,525 tests with one expected Linux platform skip and zero failures. All 65 numbered migrations pass isolated fresh/upgrade rehearsal, preserving 96 baseline tables and 37 rows; foreign-key violations zero, integrity ok. No live migration or deployment occurred.

Production URL source cleanup and reviewed booking mappings are integrated. The Academy origin failure was reproduced before correction. Health installation tests use temporary fixtures only; installed jobs and five-minute timers were not touched. Original criteria and 8/15 acceptance remain unchanged.

`receipt.json` pins source, evidence hashes, failed attempts and browser limitations. Full suite timeout was extended from 120 to 300 seconds after an observed timeout; the completed suite took 209.7 seconds with all existing filesystem opt-ins enabled. Browser metadata acceptance remains unverified because the existing browser runtime failed; no sandbox or host security changes were made.

Following work: integrate the frozen settlement service with actual protected HTTP route; integrate booking operation transport and public composition; integrate capture control and reserved migration0065. Task10 still needs native recurring subscription records; real Enterprise Appointment execution and provider/regional evidence remain unverified. Genuine live/DNS/access/design/backup holds persist.

Queued owner direction: `docs/testing/ODOO-SUPPORT-AUTOMATION-20261008.json` records the Odoo-first support/onboarding read-only inventory after this checkpoint; it neither changes the 15 original criteria nor creates a lane.
