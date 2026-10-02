# Odoo community operations and brand Shorts

Owner direction, 2 October 2026: investigate Odoo as the foundation we can customise for premium verification and membership; add a YouTube Shorts / Instagram-style vertical video experience to brand pages. Odoo verification integration remains unimplemented. The standard short-form brand-video checkpoint is now implemented; see ../testing/HANDOFF-SHORT-FORM.md for scope and validation. The owner postponed public naming; use neutral short-form video wording.

## Odoo recommendation

Keep TNGO's Cloudflare application responsible for public video/social experience and participation enforcement. Use Odoo for member operations, recurring commercial records and assisted review workflows. Preserve the distinction between account authentication, identity assurance and paid entitlement.

- Contacts: person/company records mapped to a stable TNGO account ID; record type is not proof of identity. https://www.odoo.com/documentation/19.0/applications/essentials/contacts.html
- Membership / Partnership and Subscriptions: membership administration, renewals and invoicing. https://www.odoo.com/documentation/19.0/applications/sales/crm/optimize/member_partner_module.html and https://www.odoo.com/documentation/19.0/applications/sales/subscriptions.html
- Studio: staff forms, custom fields, automation and approval rules; a candidate for a pilot, with security-sensitive transitions implemented in tested code. https://www.odoo.com/documentation/19.0/applications/studio.html
- Sign: agreements and selected stronger signer authentication, not universal proof of personhood or uniqueness. Itsme coverage is regional; Aadhaar is India-specific. Official documentation warns that additional authentication is skipped when credits run out. Signed completion alone MUST NOT approve a TNGO verification. Require confirmed method evidence, account matching, validity and revocation handling. https://www.odoo.com/documentation/19.0/applications/productivity/sign/security_authentication.html

Odoo Online does not support custom modules; Odoo.sh supports our modules and dependencies. External API access on hosted plans requires Custom. Confirm the actual TNGO hosting, version, plan and installed apps before selecting JSON-2 (Odoo 19) or another supported integration. No account configuration was inspected and no purchase is authorised by this recommendation. Sources: https://www.odoo.com/documentation/19.0/administration/odoo_online.html, https://www.odoo.com/documentation/19.0/administration/odoo_sh/first_module.html, https://www.odoo.com/documentation/19.0/developer/reference/external_api.html

Proposed custom modules: tngo_membership and tngo_identity_review. Fields: stable account/contact mapping, private request, completed method, opaque evidence reference, reviewer, outcome, expiry/revocation and separate payment state. Deliver changes through a versioned authenticated outbox with replay protection and reconciliation. Keep raw identity documents out of general contact notes and public profiles. Do not allow an Odoo outage or stale event to grant access.

Existing patterns to reuse: lib/server/odoo-catalog.md (monotonic metadata bridge), lib/server/odoo-bridge-auth.ts (server authentication), lib/server/odoo-enquiry-delivery.ts (acknowledged outbox) and the Academy adapter's separation of informational metadata from native access. These are not existing person-verification integrations. Add a dedicated contract without altering catalogue/enquiry behaviour.

Community is LGPLv3; Enterprise requires appropriate licensing. Owning TNGO modules does not make Enterprise apps freely redistributable. https://www.odoo.com/documentation/19.0/th/legal/licenses.html

## Next build checkpoint: standard brand Shorts

Proposed standard: 9:16 vertical, recommended source 1080x1920, maximum three minutes for the first release. These are TNGO product choices. YouTube accepts square or vertical uploads up to three minutes; TNGO can be deliberately stricter to keep channel presentation consistent. https://support.google.com/youtube/answer/15424877?hl=en-EN

- Add a separate optional Shorts rail to the shared brand template. Hide it completely when there are no approved Shorts. Preserve existing three-featured/three-instructional limits.
- Open portrait cards into a vertical viewer: swipe on touch, accessible previous/next and keyboard controls on desktop, one active player, captions and sound control. Never play every card simultaneously.
- Give each Short a permanent URL and title; link back to its brand. Older Shorts stay available in that brand's public library after approved publication.
- Reuse the existing approved media records, upload/provider abstraction and native publishing controls. Validate actual width, height, duration and readiness from trusted media metadata; do not relabel landscape files as portrait or crop existing assets silently.
- Studio adds a clearly labelled Shorts workflow with private upload, processing, preview, review and publication states. Update the setup guide with exact dimensions, thumbnail ratio and title/caption requirements.
- Reserve cross-brand discovery, follows and member discussions for subsequent social checkpoints with their own access/moderation tests; the brand Shorts checkpoint must deliver a complete, usable brand viewing/upload flow without claiming those features exist.

Acceptance: real metadata validation, no fabricated content, optional empty-state disappearance, no duplicate card/video records, portrait layout at mobile/desktop widths, keyboard navigation, single playback, private/public boundaries, removal propagation and existing long-form regressions.
