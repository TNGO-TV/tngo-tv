# Integrated isolated QA adapters

Verified source 820b4982264952779fb7d37b901dd7f0c898bf33: identity, nonincremental typecheck, lint, production build and full suite pass. 3566 tests passed, 1 expected skip, zero failures.

Commerce uses a fixed QA-copy Bearer transport with privately injected existing credentials and isolated synthetic application storage. Appointments uses an injected existing-session executor with exact copy, scope and expiry checks. Neither adapter is wired to a route or has executed against the native copy. Production adapters are unchanged. Focused source evidence and the inherited Templates lane typecheck failure remain retained; the canonical typecheck passes.

Original technical acceptance remains 8/15; no criterion or acceptance flag changed. Native lifecycle, configured runtime and regional evidence remain separate. Nothing deployed. Prior full canonical, D1, browser and checkpoint evidence remains intact.
