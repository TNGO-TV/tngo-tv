# Native booking operation journal — implementation checkpoint, 8 October 2026

Base267c6c5009f4b89f7fd6b2fb27ef1f214fbc85c1, continuation branchcodex/tngo-native-bookings-20261008 in the existing assigned VPS checkout. This is an additive Task5 implementation increment; reservation/cancellation feature acceptance remains open and work continues.

Implemented:
- Migration0063 adds immutable account/company/instructor/request identity, execution claims and versioned operation outcomes. It preserves all existing booking observations, cancellation requests, payment evidence and usage rows. Cancellation remains available to the owning customer after public instructor withdrawal.
- Strict request/native-receipt parsing, exact account scope, request hashes and conflict rejection.
- Execution claims and outcomes require paired exact audit/outbox receipts in the same atomic D1 batch; ignored audit/outbox rows roll back. Both normal-return and lost-ack paths assert the exact resulting version and claim.
- Lost initial INSERT or claim acknowledgements recover; a lost native reply is completed only through exact read-only receipt reconciliation and the existing audited native booking observation pipeline.
- Completion checks current committed event/type/booker/account/assignment/mapping/period identity. Cancellation preparation additionally binds its source hash/revision to the existing owned booking. A fabricated observer result cannot create completion.
- New expired slots reject before persistence. Terminal/private projections contain no native IDs, emails, mapping or receipt internals.

Verification:
65 focused tests pass (26 journal tests/subtests plus existing bookings, native composition and availability). Nonincremental TypeScript, focused ESLint and git diff whitespace checks pass.
The tests use real migrated SQLite/audit/outbox/current native-observation code. Native execute/receipt lookup is an explicitly synthetic contract fixture; no real Enterprise Appointment execution or SaaS reservation is claimed.

Current implementation deliberately does not configure or expose a native executor or new public route. A native mutation error without a stored receipt remains ambiguous and cannot show a reserved success. An execution-process crash before the native call is also ambiguous; safe same-operation redispatch requires the fixed installed atomic native receipt action, which is the next implementation. This is not a completed reservation feature or a reason to stop the build.

Schema integration is root-owned. schema-appendix.ts.txt is the exact Drizzle appendix; append0063 to the shared journal and perform fresh/upgrade rehearsal centrally. No shared schema/journal file was edited in this lane.

## Native contract discovery

Existing actual tenant audit: Odoo Online20.0+e, no website1 appointment types at audit time; exact native model/field/cancellation methods are already preserved in ODOO-APPOINTMENT-* evidence.

Additional installed public source was retrieved read-only:
- /appointment/static/src/views/appointment_calendar/appointment_calendar_model.js
- /appointment/static/src/views/appointment_calendar/appointment_calendar_view.js
- /appointment/static/src/views/appointment_calendar/common/appointment_calendar_common_renderer.js

The actual backend client calls calendar_get_available_slots(typeId,startUtc,endUtc). Its renderer consumes an array of{start,end,allday}; it does not supply per-assignment identity or capacity. This is a distinct native method contract from the website's nested calendar payload. Hashes and bounded evidence are saved here. No code or appointment was created in the live tenant.

No existing authorized Enterprise Appointment server source/runtime was found in the inspected Odoo workspaces, and Commerce had no populated native response or Enterprise executor. Shipping's actual Community20 runtime proof is not substituted for Enterprise Appointment behavior.

Next implementation uses current native type/assignment and slot/capacity checks inside a restricted Online data action with scoped reservation and cancellation receipts. Locks must serialize competing TNGo operations; they must not be represented as controlling unrelated native writers whose lock participation is unproved. Real Enterprise execution and current tenant configuration remain separate acceptance requirements.
