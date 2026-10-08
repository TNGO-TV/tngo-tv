# Combined checkout, refund and capture dispatch

Source cd8db9816b4928bcc00599a9d3018049d55e744a passed the full canonical verifier: 2,688 pass, one expected unsupported-platform skip, zero fail; type-check, lint and production build pass. Checkout preparation and settled refund accounting also pass 270 merged merchandise tests.

Integrated checkout preparation uses native order locking and exact replay evidence. It does not claim payment-provider dispatch or completed browser checkout. Native settled credits now require paid state and zero residual. Capture dispatcher cleanup is bound to the exact owned session, and retained originals survive lost replies and source EOF. Local native tests do not establish remote R2/provider durability or regional delivery results.

Original 8/15 technical acceptance and all original closure criteria remain unchanged. The newer source is separate from the prior 19:07 checkpoint. Generated TypeScript cache is preserved in a separate hash-checked cache copy by this checkpoint writer, never committed as application source or discarded. Changing lane files are excluded.
