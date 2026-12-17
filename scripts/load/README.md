# Manual local load rehearsal

Start the repository's disposable local Worker with synthetic fixtures and provider forwarding disabled. Install k6 separately, then run:

```sh
TNGO_LOAD_LOCAL=1 TNGO_LOAD_ORIGIN=http://127.0.0.1:3000 k6 run scripts/load/studio-public.js
```

Only loopback HTTP is accepted. Redirects are disabled; no cookies, payment keys or production hosts are accepted by this script. Default: 2 virtual users, 30 seconds, capped at 10 users. Do not point a local reverse proxy at production. The intake scenario checks safe responses and quota saturation; inspect the status distribution to confirm 429 responses after valid intake fixtures. The checkout scenario proves anonymous denial, not paid-order capacity. An authenticated paid-flow load rehearsal requires a separate approved synthetic checkout fixture; this script does not claim one.

Run manually after review, never automatically in PR CI. Record k6 version, fixture revision, duration, VUs, request/status counts and p95 latency. No production measurements were taken.
