# Public booking operation composition

The actual account API now composes the existing native request service and durable operation journal. Only local booking/instructor identifiers, time selection, request ID and the prior account-scope token enter the public API. Server-owned mappings derive all native IDs. Browser sessions cannot supply a native RPC, customer identity or action descriptor.

The native-commerce composition accepts an explicit protected bookingRequests dependency. Unconfigured production/runtime composition rejects before preparing or mutating and availability still reports canReserve=false. A configured executor enables the scoped test reservation UI; this increment does not claim actual Enterprise Appointment acceptance or install a provider configuration.

The Instructor panel preserves one exact reservation request across lost native/HTTP replies, disables fresh selection while an outcome is pending, reconciles the existing request, clears prior-account results on session change and exposes confirmation only after the journal observes the current native booking. A slot that changed before preparation returns to a fresh availability check. The existing separate cancellation-request workflow remains available; the new authenticated operation endpoint additionally composes verified native cancellation when configured.

Verification:64 focused tests passed across actual route/service/native interface/journal/reader and migrated SQLite.10 actual React/HTTP/SQLite browser journeys passed at390/1440 widths:confirmation,lost native reply,lost HTTP reply,changed slot,late previous-account reply.16 pre-existing actual Instructor page/availability browser journeys passed. Mobile confirmed screenshot inspected. Native rows/calendar/mutation and verified-session ingress are synthetic, explicitly separate from native Enterprise execution.

Focused TypeScript at capture reported only the pending separately developed creator-posting-bridge import, whose route is an uncommitted integration dependency. Full canonical verification is scheduled after that module is integrated; no full-build success is claimed for this interim checkpoint. Browser harness initially omitted the fixture's node:test mock tracker; this setup error was corrected before the passing run.

No native action was installed, no live D1 migration was applied, and no application was deployed.
