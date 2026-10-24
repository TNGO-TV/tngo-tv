# Safe test deployment correction

Owner approval relayed on 24 October 2026 explicitly covers this PR from
`codex/command-safe-test-20261024` into `claude/integrate-lanes-20261009` and a
minimal authenticated mode check. Production remains owner-only.

The normal test job verifies the immutable candidate with Node 22.23.4, checks
that integration has not advanced, preserves existing settings, and performs a
GET-only Cloudflare preflight before any test D1 migration. It no longer generates
tokens, writes secrets/settings or provisions accounts, appointments or catalogue
setup. Missing credentials, denied reads, ambiguous accounts, foreign storage,
live modes and unknown/opaque modes stop deployment. No denial is retried.

`GET /api/studio/test-mode-attestation` uses the existing authenticated Studio
owner context and membership check. Caller-supplied identity headers cannot
authorize it. It is available only on the two existing test origins and returns
schema version plus mode booleans, privately and without caching. It does not
return credentials, fragments, account details or provider responses, and performs
no setup/write. It checks environment, Clerk, Stripe and Academy target modes;
provider availability and functional acceptance remain separate.

## Bootstrap limitation — do not bypass

The existing deployment credential can read Worker metadata, but Cloudflare does
not return secret values. The current setup script stores provider flags/keys as
secrets. The preflight therefore refuses such bindings with `TEST_MODE_OPAQUE`;
a secret's name is not evidence of its mode. Runtime owner inspection is separately
prepared, but the old deployed Worker does not contain this new endpoint and the
workflow has no existing authenticated owner session. No new session, token,
secret, probe deployment or reviewer override is introduced to bootstrap it.

Thus this PR is a reviewable safety correction, not evidence that the current
remote environment has passed. A supported authenticated inspection of the
currently deployed configuration is still required before deployment can pass.
Do not accept a stale/manual boolean receipt in place of current configuration
evidence, expose secrets as plaintext, or deploy first to obtain the missing proof.

Branch pushes and PRs run the ordinary verifier only. Merging into integration
would run the corrected verify/deploy chain; its preflight must pass before remote
writes. Existing auxiliary marker jobs are outside this correction and remain
prohibited. Never add special trigger markers or change release/production jobs.

Cloudflare API contracts: [account list](https://developers.cloudflare.com/api/resources/accounts/methods/list/),
the installed Wrangler SDK's `scriptAndVersionSettings.get` at
`GET /accounts/{account_id}/workers/scripts/tngo-tv-test/settings`, and
[secret visibility](https://developers.cloudflare.com/workers/configuration/secrets/).

## Validation

Tests exercise the actual deployment shell, refusing wrong/stale commits, failed
builds and unknown modes before any migration/deploy invocation. Separate tests
exercise mode classification, secret-redacted failures, GET-only/no-retry metadata
reads, storage isolation, owner authorization and production-origin refusal.
The PR records final full-verifier results separately from hosted acceptance.
