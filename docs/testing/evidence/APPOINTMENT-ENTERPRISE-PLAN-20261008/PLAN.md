# Synthetic Enterprise Appointment acceptance preparation

This is a plan, not execution evidence or permission to mutate a tenant. Parent reports conditional owner approval for a temporary neutralized Odoo Online copy at no additional charge, with disclosure that existing business/customer records are copied inside the same Odoo account. Creation belongs to a separate assigned owner. No copy identity or neutralization/access proof has been supplied here. No duplicate copy, key, user/role change, scheduler, email/payment activation or production repoint is performed or authorized by this plan.

`cases.json` contains 38 precise cases, all `planned_not_executed`. `source-hashes.json` pins the existing implementation and exact action bodies. No heavy test/build/browser batch was launched. Existing source and failed evidence remain intact.

## Target handoff required from parent

Receive the exact HTTPS origin and database identity, verified version/edition and Appointments module state; no aliases inferred from production. Receive the existing permitted access mechanism and precise operations/roles, plus neutralization evidence covering mail/SMS, payments, scheduled jobs, webhooks and calendar connectors. No new key creation is part of this task. Confirm the copy is access-controlled and synthetic offering publication, test action import, test fixture writes and concurrent native sessions are allowed before executing those cases. A field or method being installed is not execution proof.

The copy contains existing records. Never use those records as test customers, staff calendars, bookings, recipients or negative-scope fixtures. Tests may use only newly authorized synthetic records with an explicit run prefix and retained exact IDs. Company 1/site 1 must be verified, not assumed from names; company 3/ShotBonus remains excluded. No customer-record exports or source-code copies from the database are needed. Existing fiscal configuration stays unchanged; the initial booking policy has no native payment step, no invented gross amount and null data tariffs.

## Minimum fixture requirements (not created)

- One random run identifier, such as `TNGO_APPT_<UUID>`, used in every synthetic name/reference. A private fixture manifest stores exact IDs, type/assignment/account mapping revision, initial timestamps and hashes. Never discover fixtures by broad customer-email/name matching.
- Two newly authorized synthetic customer partners A/B, company 1 or explicitly allowed shared synthetic partners, active, with reserved `.invalid` email addresses and no copied customer details. Corresponding application-only synthetic Clerk subjects and instructor-channel memberships remain exact and separate.
- Three resource fixtures: capacity 1 nonshareable, capacity 3 shareable, capacity 3 nonshareable; active and company 1. Each offering has exactly one assigned resource. Do not borrow a copied resource whose availability may traverse real calendars.
- Staff-user cases need a separately supplied/authorized synthetic staff user with a synthetic partner and calendar. Prefer an already approved test identity. Do not add an internal user or assume it is licence-free; if no such identity is covered by the confirmed no-charge scope, retain these cases as unavailable. Do not substitute a copied real employee.
- Initial offering policy: active, website 1, published only inside the permitted access-controlled copy, schedule based on resources or users as applicable, one selected assignment, appointment_duration 1 hour, category recurring, has_payment_step false, empty questions, max_bookings 0. Use a bounded working schedule, min_schedule_hours 1, max_schedule_days 31 and min_cancellation_hours 1 unless the actual schema constrains these values. Resource cases set manage_capacity true; user capacity is 1. These are proposed synthetic settings, not production policy changes.
- Select the first actual native available one-hour interval at least 48 hours ahead, leaving cutoff/headroom. Retain exact UTC start/stop and the returned availability/source fingerprint. Use native schedule-derived intervals; never invent a successful slot. DST cases use America/Los_Angeles and a supported future transition; if unreachable within the allowed horizon, record deferred rather than changing clocks.
- Test events use x_tngo_booking_test true and a fresh exact operation key. Events must have one booking line, the precise type/booker/resource or user, requested capacity, correct native recipient set and exact start/stop. Native resulting request versus booked status remains authoritative.
- Approved private XML module uses appointment+website dependencies, no Python addon. Resolve action/model/group IDs from actual XML identities, not hardcoded IDs from another database. Verify base.group_system-only access, unbound/unpublished actions and the pinned code hashes. Four event fields are x_tngo_booking_test, x_tngo_booking_request_key, x_tngo_booking_reservation and x_tngo_booking_cancellation. Installation is a separate future operation only within parent-supplied scope.

## Transport and isolation details

Existing availability and native JSON2 transports target the production Odoo hostname; the existing booking CLI also accepts only current application origins. Do not run that CLI or reuse its production credential loader for this copy. Once parent supplies the exact copy identity, Command must compose a reviewed test-only target and existing permitted authentication with closed model/method/domain/action rules, no redirects and no arbitrary host override. Record actual destination separately from logical adapter URLs if an injected test transport is used; do not call a rewritten synthetic endpoint production integration proof. Production constants/configuration remain unchanged.

No database creation, secret acquisition or native controller session is synthesized by these artifacts. Native form concurrency needs an authentic permitted test session and original CSRF protections. The shared heavy QA slot belongs to Command; native/browser/concurrency batches are scheduled through that owner. Planning, source inspection and this document do not occupy it.

## Execution order and evidence

1. Read-only ENV readiness and field/method discovery. Preserve actual module/version/state, safe target identity and parent scope reference without credential values or copied business payloads.
2. After verified target and permitted fixture/action scope exist, create only recorded synthetic fixtures and import only the pinned private test data module if needed. Record IDs and exact imported hashes. No jobs or dispatchers are enabled.
3. Capture actual populated native availability, then resource reservation and cancellation happy paths. Verify native event, line, private request/result receipt and current observation independently. Observe native capacity after cancellation; status alone is insufficient proof of released capacity.
4. Run bounds, policy and identity negatives using only synthetic fixture IDs or invalid scope values that fail before foreign record reads. Do not provision another company or access company 3 to create a negative test.
5. Run recovery and participating-action concurrency, then native-controller/nonparticipating-writer contention. A two-request client launch does not prove a database lock was held; report the overlap mechanism, actual responses and final committed occupancy. If stronger server barriers are unavailable on SaaS, record that limit. Do not claim unrelated writers are protected from participating-action results.
6. Run actual reader/bridge/journal/UI integration when its QA slot is assigned. Keep synthetic identity/provider boundaries explicit. Payment/refund and measured usage acceptance are separate; no refund follows merely from cancellation.

Each case records its fixture IDs, request/action/source hashes, native before/after revisions, exact bounded response/receipt, error class, event/booking-line count, current status/capacity and allowed side-effect observations. Redact all access tokens, private recipient details and credentials. Receipt equality and native current state both matter. Record actual effects separately from local adapters, ORM doubles, synthetic HTTP, native metadata and user-interface behavior. Cases needing unavailable fault injection, restricted test users or native sessions stay unexecuted/unproven; they are not silently replaced with mocks.

Keep fixture records, failed traces and receipts unless the parent later authorizes a specific cleanup. Do not delete the temporary database or purge copied data as a side effect of these tests. Parent owns its lifecycle.

## Scope limitations retained

The current private action supports a bounded one-assignment/no-payment/no-question policy. Multiple assignments, questionnaire/payment steps, nonzero max_bookings and group-event cancellation currently reject. Those rejection tests demonstrate safe boundaries, not completion of the broader Instructor feature requirements. Actual native import, availability, method effects, notification suppression, rollback and contention remain unproven until executed in the verified Enterprise copy. No Task 5/10 acceptance or closure count changes from this plan.

## Case index

| Case | Area | Required evidence |
| --- | --- | --- |
| ENV-01 | Read-only readiness | metadata |
| ENV-02 | Read-only readiness | metadata |
| ENV-03 | Read-only readiness | metadata |
| AVL-01 | Availability | native read |
| AVL-02 | Availability | native read + adapter |
| AVL-03 | Availability | native read + adapter |
| AVL-04 | Availability | native + adapter |
| RES-01 | Reservation | native action |
| RES-02 | Reservation | native action |
| RES-03 | Reservation | native action |
| RES-04 | Reservation | native action |
| RES-05 | Reservation | native action |
| RES-06 | Reservation | native action |
| RES-07 | Reservation | native action + adapter |
| RES-08 | Reservation | native action + observation |
| RES-09 | Reservation | native rejection |
| RES-10 | Reservation | native rejection |
| SCOPE-01 | Isolation | native + application |
| SCOPE-02 | Isolation | native rejection |
| SCOPE-03 | Isolation | native access |
| CAN-01 | Cancellation | native action |
| CAN-02 | Cancellation | native action |
| CAN-03 | Cancellation | native rejection |
| CAN-04 | Cancellation | native rejection |
| CAN-05 | Cancellation | native rejection |
| CAN-06 | Cancellation | native rejection |
| RACE-01 | Concurrency | native concurrency |
| RACE-02 | Concurrency | native concurrency |
| RACE-03 | Concurrency | native concurrency |
| RACE-04 | Concurrency | native concurrency |
| RACE-05 | Concurrency | native controller concurrency |
| RACE-06 | Concurrency | native concurrency |
| REC-01 | Recovery | native + transport recovery |
| REC-02 | Recovery | application + native recovery |
| REC-03 | Recovery | native + adapter rejection |
| REC-04 | Recovery | native rollback |
| SIDE-01 | Side effects | native effect observation |
| APP-01 | Customer semantics | application + native observation |
