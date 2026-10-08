# Protected runtime integration

Application source a61e9f6da93406f87fd1df1efe65ebf8fb847c04 passes type checking, lint, production build and 2849 tests (2848 pass, one expected unsupported-platform skip). Original criteria and acceptance remain unchanged at8/15. No deployment or native/provider configuration was installed.

Creator recurring observation now has a fixed JSON2 runtime with current Clerk identity and existing reviewed mapping/source receipt guards. Its transport responses in tests are synthetic. Enterprise create/renew/cancel execution remains unestablished.

Merchandise runtime captures fixed app/provider/action configuration and protected credential/fetch loaders. It accepts only current matching Clerk identity before and after operations, credential loading and native responses. Fixed JSON2/Stripe transports preserve endpoint and operation allowlists, exact native action hashes and test-only proof. HTTP composition rejects a mismatched app origin before service execution; default exported routes remain unconfigured. Tests cover mutable configuration/loader replacement, foreign account/binding, live key rejection and account replacement during credential/native reads.

The first runtime test file passed8 checks but the following typecheck reported possibly-null reviewed record access. An explicit null rejection corrected the narrowing;11 protected runtime checks now pass, together with15 recurring composition cases. The initial typecheck diagnostic remains in the chat command output. No native secret was loaded in these synthetic tests.

Owner-reviewed merchandise account registry and exact captured authority guards are the next source increment and are not included in this verified revision. Native refund/credit-note acceptance evidence at04ac527f is included, including the unsafe default refund-initiation replay finding; the new guarded refund primitive remains in progress.
