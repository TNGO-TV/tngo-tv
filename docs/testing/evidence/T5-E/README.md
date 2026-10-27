# T5-E Search

The header search icon opens /search. All, Brands, Films, Stories, Flares, Courses, News and People use bounded FTS5 candidates and current source authorization. Candidate titles/counts/snippets are never exposed before permission checks. Follower privacy, bidirectional blocks, bans, expiry and publication revocation remain effective even if an index entry is stale. Search requires a viewer session, supports paired-device public results and limits each viewer to 60 requests/minute. No search text is stored.

| Surface | Figma foundation | 390 | 1440 | 1920 |
| --- | --- | --- | --- | --- |
| Search | [00 Foundations 60:2; Tab 60:28](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC?node-id=60-28) | [Phone](search-390.png) | [Desktop](search-1440.png) | [TV](search-1920.png) |

`browser-results.json` verifies eight tabs, Enter-to-results focus and no horizontal overflow at all widths. Captures use intercepted empty results; real SQLite tests separately exercise publication/edit/removal indexing, follower privacy, blocks, bans and stale private Watch candidates.

Migration 0142_search_fts.sql is journal-registered. It uses per-source views/triggers to avoid D1's compound-query limit. The entire baseline plus 0142 applied successfully to an isolated Wrangler local D1/workerd database. `d1-runtime.json` proves draft=0 → published=1 → old caption=0/new caption=1 → removed=0. No remote D1 or production connection was used. Fourteen focused Search/migration tests pass; final full checks are recorded on the PR.

Native Academy dependency (thread 3): append `...courseSearchStatements(courseId)` from lib/server/search-courses.ts to its existing publish/unpublish D1 batch, and backfill already-published native courses after 0142. The helper follows PR #62's courses schema; its publish/withdrawal behavior is tested transactionally. Legacy D1 courses remain indexed. Search course reads make zero Odoo calls. No thread 3 files were changed; native course indexing is not claimed complete until that hook is integrated.

Thread 1 account deletion must remove tngo_search_limits by SHA256("search\n" + normalized viewer email). OWNER TO CONFIRM: neutral fallback labels Flare and Story. No workflows, production, secrets or Odoo customization changed.

Final header audit: Search uses SiteHeader's Foundations variant so the existing account navigation follows the configured customer session. Header geometry remains scoped to the Search root. The empty mark has an explicit 32px containing box so the global image reset cannot stretch it to its source aspect ratio. All three browser captures were refreshed and pass.

Blocked / Needs from thread 6 or reviewer: `worker/owner-backup.ts` rejects every CREATE VIRTUAL TABLE at databaseSnapshot's schema guard, returning 422 “Schema requires provider snapshot”. The new FTS5 table therefore makes the existing original-custody recovery fixtures fail during database export. This is a real integration dependency, not a clock flake. Add supported recovery for the derived FTS index (preserve canonical source/document rows, rebuild the index safely on restore, and handle its shadow tables/triggers), or provide the approved provider-snapshot recovery path and corresponding acceptance coverage. Do not simply remove the guard. No recovery/exporter/production-backup code was changed in T5.
