# Personal private profile checkpoint — original Task 7
Saved 8 October 2026. Builds and tests executed in the assigned VPS worktree only.

The existing `/account/community` implementation is retained. This checkpoint closes two observed defects: an already-open Personal form could write the previous account's draft into a newly signed-in account with the same version; and `/viewers/[slug]` rendered a successful synthetic Viewer shell for arbitrary slugs.

Authenticated profile and review responses now carry a nonsecret account fingerprint (`profileScope`). Profile writes and explicit identity-review requests must send it in `x-tngo-profile-scope`. A mismatch returns `PROFILE_ACCOUNT_CHANGED` before reading or mutating the body. This value is a stale-account guard, never an authentication credential. Missing scope from an older browser version fails closed and requires reload. Current session identity still determines the target account; caller-supplied account/organization/grant/consent fields remain invalid.

The profile UI removes old private fields on account change or HTTP401 (including malformed response bodies). Ordinary write failures keep the draft. Existing version CAS remains authoritative; conflicting and committed-but-lost writes require read-back before another edit. The verification panel applies the same account guard. The legacy public Personal route now calls `notFound()` and never allocates or reads a profile slug.

## Acceptance closed in isolated fixtures
- Actual profile handlers persist and reload display name, private biography and up to five interests.
- Private default uses no email/legal-name autofill; saving a profile changes no other application table (all-table fixture snapshots).
- Account-bound profileScope blocks stale drafts and explicit review requests after account switching, including identical profile versions.
- Actual session boundary rejects signed-out, revoked, banned, locked and unverified fixtures plus forged legacy identity headers.
- Concurrent creates/updates have exactly one CAS winner; stale UI edits require reloading; committed-but-lost response cannot overwrite later state.
- Failed database writes preserve client draft and DB version; read failures retry; errors redact storage details.
- Identity-review request remains explicit, participation stays closed; review revocation remains revoked after profile edits and never restores grants or newsletter consent.
- Personal /viewers/[slug] fails closed for unknown names, display-name variants and account-ID variants without private profile reads.
- Mobile390 and desktop1440 actual page/handlers/database journeys pass with approved fonts, no overflow and no page errors.
- Other-account records remain isolated and no profile save grants membership, identity approval, marketing consent, publishing or access.

## Verification
- 92 focused Personal, community verification, Clerk boundary and newsletter regression tests passed; zero failures/skips.
- Typecheck passed. Lint passed with the exact canonical cloud-verifier exclusions for generated artifacts; existing warnings remain.
- The existing `scripts/acceptance/community-profile.mjs` was upgraded, not replaced by a second product. It now uses actual current request/session/service handlers and fully migrated isolated SQLite, injected Clerk provider responses, actual components/styles/fonts and policy footer.
- Browser journeys passed at 390 and 1440 px. Both screenshots were visually inspected. Every browser request is intercepted and restricted to the loopback fixture; no production/provider request or real account was used.
- Scope/body forgery, account isolation, concurrent CAS, redacted database failure, revoked/unverified/banned/locked sessions, explicit review revocation and safe unknown public Personal routes have real-handler tests.
- All unrelated database table counts are compared before/after a private profile save. Newsletter defaults remain unsubscribed.

## Remaining and deliberate limits
- Live Clerk session/provider revocation propagation was not exercised; provider responses are injected and no identities were created.
- Browser bundle uses the actual Personal page/form/review panel/styles/footer, but replaces SiteHeader and Next Link and invokes handlers through a fixture adapter. This is not a deployed full-Worker/browser acceptance claim.
- Combined integration build/full-suite and private testing deployment remain root-owned. This lane did not deploy, change live data or credentials.
- Personal profiles intentionally remain private: no public slug/directory/badge, paid membership or open community participation is introduced.

## Evidence and integration
- `docs/testing/NEXT15-PERSONAL-VERIFICATION-20261008.json`: exact source/evidence hashes, commands and gate status.
- `docs/testing/evidence/NEXT15-PERSONAL-20261008/browser.json`: request/status evidence and journey results.
- `docs/testing/evidence/NEXT15-PERSONAL-20261008/profile-390.png` and `profile-1440.png`: reviewed rendered fixture screenshots.
- `.sites-runtime/evidence/personal-{typecheck,lint,regression}-final.log`: local validation output.
- No migration, package version, billing, subscription, Business, Creator release or shared authentication source change.
- Root owns combined migration journal/full verification and any private test deployment. Do not claim overall Task 7 production acceptance solely from this fixture checkpoint.
