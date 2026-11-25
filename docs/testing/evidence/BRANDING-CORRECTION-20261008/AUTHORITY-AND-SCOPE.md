# Owner artwork correction

Owner supplied the TNGO Logo Pack folder and identified the prior artwork as unapproved. The originals were obtained using the supported Google Drive raw-file/base64 response, transferred unchanged to the VPS, hash/dimension verified and visually inspected.

Direct-human authorization relayed by the coordinator:
Assistant: "The favicon correction is covered by your earlier request. The approval check stopped the wider live-site logo change because the placement wasn't specified. May I also replace the existing TNGO header and page logos on tngo.tv with your supplied white/charcoal versions? That will change the branding visitors see."
User: "100%"
Owner: "I did that myself no AI"

Release baseline:40c7e76bc30a5c77012b6604683f48dd1f681901, whose only additions to deployed sourcefa140b5510c15d6df1a17694a0db51067ffc7697 are release-evidence documents. No next15 feature is included.

WHITE is used on all verified existing dark logo backgrounds. Charcoal is preserved as an original for light backgrounds; none of the current logo placements requires it. Original pixels/colors/proportions remain unchanged. Favicon embeds the entire original two-part icon in a transparent square; install/Apple icons preserve existing dark platform background and safe padding. The native mobile icon asset is updated by the same deterministic generator, but an installed native app requires its own future build.

The old files remain recoverable in Git and the saved production bundle. Historical claims that the prior logo was approved are superseded by the owner's correction. Customer artwork/placement guides, palette, data, permissions and feature logic remain unchanged. Static install-cache revision changes only to refresh replaced icon bytes; its existing privacy and lifecycle restrictions remain.

Validation at this checkpoint: original hashes/dimensions verified on VPS; original and favicon pixels visually inspected; TypeScript and production build passed;45 focused public/install regressions passed. Exact post-release Worker, live asset hashes and browser evidence are recorded separately.
