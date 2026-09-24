# Direct tngo.tv URLs — 24 September 2026

Owner reported ACCOUNT_ORIGIN_FORBIDDEN on /academy, then clarified tngo.tv is the primary website and only tngotv.com should redirect. Branding remains held for logo approval.

Reproduced production HTTP403/ACCOUNT_ORIGIN_FORBIDDEN on /academy, /account and /sign-in with unfollowed GET requests. Root cause: customer middleware omitted tngo.tv despite the active hostname. Added the exact HTTPS origin to request and verified-session authorized-party checks; old accepted origins retained for compatibility, not used as the primary website origin. No wildcard host or relaxed identity check.

Metadata base, sitemap/robots, account return-path normalization, test-checkout return URLs, processing source origin and internal partner URL normalization now use tngo.tv. Ordinary app links are relative and therefore stay on the new host. One Worker rule moves GET/HEAD website navigation from tngotv.com to the identical path/query at tngo.tv. It never redirects tngo.tv itself; registered API/provider callbacks and mutation methods are excluded to avoid breaking existing integrations. This is an old-host rule, not page-by-page wrappers or proxying to the former domain.

Upcoming-course URLs render published course content in place instead of redirecting to a different page. Partner cards link directly to validated destinations, with non-blocking click tracking; the tracking endpoint returns JSON rather than302. Existing saved partner links to either owned origin normalize to relative website paths.

Required verifier passed identity, type-check, lint, production build and472 tests. New coverage exercises trusted new-origin anonymous/authenticated contexts, hostile origins, exact path/query preservation and no redirect on new-host/API/mutation requests. No branding, policy activation, external posting, billing activation, DNS or Clerk-instance configuration change.

Registered external OAuth callbacks and Clerk issuer remain their existing configured values until coordinated provider migration; ordinary website URLs no longer use them as their base. Email links retain existing mail addresses pending Zoho. Existing Stream asset origin restrictions and real-account/provider acceptance remain distinct migration work; do not claim those complete from HTTP page checks.

Evidence: evidence/direct-urls-20260924/cloud-verify.log. Deployment and live unfollowed-GET results will follow. Prior production release v88.

Published **v89**, source4a5babbbc85566288ea6f8167c73473f0353f2e7, deployment appgdep_6ab52cacdf3881919f82a5a951869d7b, native status succeeded at2026-09-24T13:59:57Z. Post-deployment unfollowed GET checks:12 new-domain URLs returned200 without Location or ACCOUNT_ORIGIN_FORBIDDEN;10 were HTML pages, plus sitemap/robots. Academy, account, sign-in and sign-up are among the direct200 pages. Two old-host GETs returned308 to exact new-host path/query. Evidence: evidence/direct-urls-20260924/hosted-get-checks.json. These are live anonymous HTTP checks, not completed authenticated-user or provider-media acceptance.
