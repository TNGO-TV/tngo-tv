# Actual booking HTTP composition — 8 October 2026

The application now exposes the fixed booking bridge POST route using the dedicated commerce capability and the primary database session. Catalog, CRM, browser credentials, request origins, query strings, content encoding and oversized bodies are rejected before service access. Responses are private/no-store and omit provider diagnostics.

The integration fixture now runs the real VPS reader/client through the actual application route and real booking service. Only external provider/native responses and hosted database bindings are isolated fixtures. Thirty-four focused checks pass, including all protected-file checks under an owner-private fixture root. Tests cover paid/refund/dispute state, stale sources, secret boundaries, concurrent journal recovery and lost acknowledgements.

Historical recovery is limited to the exact observation that advanced the requested financial sequence. A new reconciliation at the existing sequence refreshes independent Stripe proof even if its incoming amounts match the previous receipt. It cannot quietly acknowledge stale paid evidence after a provider dispute change.

The environment type declares the commerce capability; no actual token, live deployment, native mutation, schedule or listener has been created. Combined canonical verification is recorded separately.
