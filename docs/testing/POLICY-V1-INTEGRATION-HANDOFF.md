# Policy v1 integration candidate

Prepared from Legal's 14 September 2026 five-document release. Local only; production remains v86.

- Added `/legal` and five policy routes with complete original Markdown bundled in `app/legal/policies.json`; SHA-256 values match the Legal manifest.
- Added semantic headings, lists, tables, accessible links and shared navigation including the Creator Agreement available from Studio. No internal Legal notes are rendered.
- Site identity, types, lint, production build and 443 tests passed. Eleven built-browser scenarios passed: all five documents at mobile/desktop sizes, exact full-text comparison, source hashes, 200% text without horizontal overflow, approved mail/cross-links, index keyboard entry and unknown-route 404.
- No migration, inferred assent, provider change, import or publication. Exact-version account and creator assent remains work for existing owners.
- Release hold: Legal's mailbox, privacy and reporting operations remain unverified. No public employee name is required. Proposed effective date must be updated across documents and hashes if publication is later.

Evidence and preserved Legal handoff: `/srv/ammosync/workspaces/ammosync-housekeeping-v51/docs/coordination/tngo-policy-release-v1/`. Read `RELEASE-GATES.md` before integrating this candidate into any release.
