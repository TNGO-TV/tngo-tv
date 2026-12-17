# Manual local load rehearsal

Build the app and install k6 separately, then run:

```sh
npm run build
node scripts/load/run-local.mjs
```

The runner creates a disposable loopback Worker, migrates synthetic fixtures, and issues a run-only synthetic account session. All provider requests use the existing local substitutes or are denied. The session stays in the child environment and is never printed or persisted. The runner accepts no destination URL or real session. Set `TNGO_K6_BINARY` for a separately verified k6 binary outside PATH.

The k6 script checks public pages, anonymous rejection by the actual sandbox checkout route, and authenticated synthetic enquiries until D1 returns its quota response. Enquiries must return 201/202 or 429; authentication/validation errors fail the check. It disables redirects and accepts loopback HTTP only. Default: 2 virtual users, 30 seconds, capped at 10 users. `TNGO_LOAD_VUS` and `TNGO_LOAD_DURATION` adjust the manual rehearsal. This does not measure paid-order capacity or call a payment provider.

Run manually after review, never automatically in PR CI. Record k6 version, fixture revision, duration, VUs, request/status counts and p95 latency. No production measurements were taken.
