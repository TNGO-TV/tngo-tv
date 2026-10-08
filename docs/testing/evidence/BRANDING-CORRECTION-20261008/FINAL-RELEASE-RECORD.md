# Owner-supplied branding correction: live verification

Deployed source c4ffae02ffa03cc4480dc286f6061ff323d05d10; Worker78b20f84-b8d8-4b07-bfa4-5137356633c1 at100%. Previous Worker6d07af63-0334-402f-9999-4b89a9540d44 remains the rollback version. This release contains only approved artwork replacement, original-aspect layout corrections and static icon cache refresh, plus evidence. No next15 features or database migrations were deployed.

Live favicon: https://tngo.tv/favicon.svg?v=20261008
White logo: https://tngo.tv/branding/tngo-white.png
Charcoal original: https://tngo.tv/branding/tngo-charcoal.png
Icon original: https://tngo.tv/branding/tngo-icon.png

All live artwork bytes match recorded originals/derivatives in live-assets.json. Both icon parts are retained, with no redraw/crop/stretch/recolor. Existing palette and page structure are preserved. The backward-compatible /tngo-logo.png is now byte-identical to WHITE. Current placements use dark backgrounds, so no Charcoal substitution was needed.

Typecheck, production build and45focused public/install tests passed; lint has0errors. Four live anonymous homepage/Academy checks at390/1440 passed: expected original dimensions, proportional rendering, correct favicon, no horizontal overflow and no page errors. The owner had previously confirmed18+; only the local entry screen was accepted, with no form/account/provider writes. Mobile homepage, desktop Academy and original artwork proof were visually inspected.

Non-asset bindings were compared exactly before/after; all19secrets and compatibility settings are preserved. The four existing custom domains and tngo.tv/* route remain configured. Native mobile icon bytes are updated in source, but installed native apps require a separate native build.

A fresh pre-release read-only D1 export restores to107tables/1933rows, integrity ok and0foreign-key violations. Verified source bundle/archive and original production rollback references remain in /home/ammosync/.tngo-odoo/backups/branding-release-20261008T074144Z. The final VPS-only receipt includes this post-release evidence and hashes; it does not claim an R2 object backup or decrypted-secret export.
