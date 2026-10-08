# Testing-domain association repair: bounded plan (not executed)
Recorded 2026-10-08. Intended destination is settled: tngotv.com belongs on owner-private existing Site appgprj_6ac6f3364178819182c81e6acd9dc067. Production tngo.tv stays on Worker tngo-tv. Preserve both Sites, all data, and the private audience.

Current association to remove only as an explicitly approved migration step:
project appgprj_6a8c3d1418188191a3467d4d3b44d2b5
domain appgdom_6a9219373d148191a16602d29a0f4a49
hostname tngotv.com
It targets the public legacy Site, now provider pending after validation refresh. Do not apply its refreshed TXT.

Read-only connector discovery exposes add/list/refresh/remove_custom_domain. There is no atomic transfer, ownership reassignment, dry-run or read-only target preview. The schema does not promise transactional remove-plus-add or guarantee how duplicate attachment is handled. add_custom_domain returns exact targets and proofs only after creating an association. Original acceptance/execution records cite MCP-32603 for the earlier testing association attempt; this checkpoint has not retried a mutating add, so persistence of that error cannot be claimed. Successful refresh of the old association does not prove private-Site attachment succeeds.

Sequence requiring separate association-change approval:
1. Preserve current DNS, domain association and private-audience metadata as rollback evidence. Reconfirm the exact private destination's owner-only audience and current platform URL work.
2. Detach ONLY tngotv.com/appgdom_6a9219373d148191a16602d29a0f4a49 from the public legacy Site, then attach hostname tngotv.com to appgprj_6ac6f3364178819182c81e6acd9dc067 through the supported connector. Do not touch the legacy tngo.tv association, production Worker, either Site deployment/data or audience.
3. Stop at the returned private-Site association metadata. Capture exact new domain ID, provider Worker, apex targets, CNAME and validation records. If either operation fails or times out, inspect with list_custom_domains before retrying; do not assume failure means no mutation. No DNS modification in this phase.
4. Prepare the exact DNS diff from those new private-Site values. Expected affected names are the testing apex and provider-specified verification TXT names; no record value is known yet. Existing www DNS-only CNAME to tngotv.com stays unchanged unless the returned supported setup requires otherwise. Preserve Clerk/mail records. Resolve missing visible apex versus cached/resolver targets before deciding create vs update.
5. After the record-level change is approved, apply only that DNS diff, refresh the NEW association, and verify TLS, anonymous denial, owner access and production unchanged.

Expected effect: testing hostname eventually reaches the existing private testing Site, not public legacy content or production. Provider association change alone can interrupt the already-broken testing hostname and does not repair DNS.

Partial-failure/rollback limits: remove-plus-add is not atomic. If attachment fails after detach, the private Site remains usable at its platform URL, production stays unchanged, and the old custom-domain association may be gone. Do not automatically restore a PUBLIC legacy testing route. Re-adding to the old Site would itself be a mutation requiring the authorized rollback scope, can produce a NEW domain ID/proofs and cannot guarantee restoring old IDs or TXT. DNS rollback restores saved records only; it cannot recreate a removed provider association or prove the old proof valid. Leave DNS untouched and report the exact partial state if protected private reassociation cannot finish.
