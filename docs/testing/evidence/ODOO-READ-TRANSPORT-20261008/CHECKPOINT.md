# Bounded native Odoo read transport — 8 October 2026

Parent: 84050875a0df9895cc8c5e78b9014fd2ea7b0a1d.

createTngoOdooReadTransport provides the concrete HTTP boundary accepted by the existing native invoice and Appointment adapters. It is fixed to https://tngo-tv.odoo.com/json/2/<allowlisted model>/read. Only the inspected invoice/booking fields are allowed. Company 1, website 1 and active_test false are fixed; IDs, field count, uniqueness and body shape are bounded. Arbitrary models, URLs, methods, sudo/context fields and secret fields fail before credential access.

The in-memory credential callback must be supplied by trusted server composition. The module does not read files/environment, define a new credential location, provision secrets or activate a runtime/job. Redirects and substituted response origins are rejected. Requests omit cookies and use no-store. JSON bodies are bounded to 256 KiB and validated against the requested IDs/fields. Per-attempt deadlines abort fetch and response consumption; transient read failures get at most one retry. Provider response bodies, credential values, private store paths and underlying error messages are never included in returned errors.

Ten tests passed, including actual invoice and booking adapter composition through a synthetic HTTP transport, method/context denial, redirect/origin checks, retry limits, response-size checks and stalled-stream timeout. Typecheck and targeted lint passed. No browser/UI change and no production request occurred in this increment. The preceding 8405087 production build and sixteen browser checks remain the relevant UI evidence; an unchanged full build was not repeated.

Remaining original task gaps are unchanged: trusted runtime credential/transport and durable mapping composition are not installed, native invoice/credit creation/posting and real-account acceptance are absent, and the native atomic reservation/remote cancellation contract remains unresolved. The installed availability method is intentionally not exposed by this read client until its complete contract can be verified. There are no native write capabilities.
