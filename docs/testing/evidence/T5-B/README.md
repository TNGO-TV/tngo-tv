# T5-B moderation

Warn now resolves a pending report transactionally and writes a private warning. Only the recipient can see or acknowledge it; repeated acknowledgement is idempotent. Removal and ban immediately revoke Social visibility. Account deletion cascades warnings; personal export includes message/dates and excludes staff identity and report identifiers.

| Surface | Design reference | Phone | Desktop | TV |
| --- | --- | --- | --- | --- |
| Moderation controls | Existing Studio moderation page / Foundations | [390](moderation-390.png) | [1440](moderation-1440.png) | [1920](moderation-1920.png) |

These captures render the actual moderation component with intercepted local data. They are not an authenticated Studio journey. `preview-results.json` records the warning action at all three widths; owner HTTP authorization and persistence are separately tested against SQLite.

Existing bidirectional blocks, atomic posting/comment limits and the Social age gate are preserved. WebP metadata stripping is covered by the existing integration tests. `webm-privacy.json` adds a real Chromium VP8 encode → injected location tag → server sanitizer → native decode proof at 9:16, without ffmpeg or provider credentials. The optional ffmpeg-based case remains skipped when its binary is absent; this browser proof is not skipped.

Migration: `0140_social_moderation_warnings.sql`, registered in the Drizzle journal. Migration rehearsal preserves historical completeness/order/uniqueness and accepts the owner's deliberately gapped 0100–0159 night-run ranges. Fresh and populated-upgrade integrity checks pass. Supporting migration-order tests must merge with the first night-run schema change and are duplicated identically in D/E until then.

OWNER TO CONFIRM: Account warning, Acknowledge, Warning, Account unavailable. No production, workflow, secret or Odoo changes.
