# Business page and identity-review integration

The Business workspace uses the existing shared public-profile pipeline with a server-fixed Business kind, active same-company workspace, exact approved artwork and reviewed public snapshot. Products/services use bounded public text and credential-free HTTPS links. Private contact recipients and identity evidence are never in the public DTO.

An explicit owner identity-review panel now supports Creator and Business verification/revocation. Verification alone cannot publish. Revocation makes the public profile unavailable and sets publication to draft. Both the active owner and channel version are checked in the atomic write/audit transaction. Business workspace creation retains pending identity; no access grants or actual identities are created by this change.

Evidence: 11 Business DB/API/privacy tests, 27 shared Brand/Creator regressions, 16 existing UI/template regressions and TypeScript passed during development. The browser report records five actual-component/handler/migrated-SQLite journeys: draft, separate identity/publication decisions, desktop/mobile, revocation/reverification, denied account. Identity ingress and artwork pixels are synthetic fixtures; no live publication or providers. Rendered pages were inspected; fixture HTML explicitly declares UTF-8.

Central integration registers migrations0053 (Creator test subscription lifecycle) and0054 (Business trigger support), with exact Drizzle schema for0053. Fresh and populated-upgrade rehearsal passed, preserving96 existing tables and37 synthetic rows. Full combined verification is recorded separately after Creator release migration0055 joins this checkout.

This is an integrated implementation checkpoint, not production deployment or a claim that all fifteen workstreams are complete. Business bookings/commerce, live provider acceptance, native Odoo invoicing, and the full acceptance matrix remain separate outstanding work.
