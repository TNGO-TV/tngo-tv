# Private community verification checkpoint

Builds on private profiles and the isolated social infrastructure prototype. Three fresh helpers implemented records, responsive member experience and independent authorization review; Central Command integrated the owner desk, API, schema and release.

Members can request private assisted identity review at /account/community. The central owner desk at /studio/community-verification supports approval, rejection and revocation, with paginated requests. Approval requires an opaque review reference, explicit completed-check confirmation and future expiry. Owners cannot review themselves. No identity documents are uploaded or stored by this workflow. This is assisted review, not automated document, biometric or uniqueness verification.

Migration 0041 adds private verification records and an append-only audit. Database triggers make history atomic with status changes; optimistic versions reject conflicting requests and reviews. Expiry is derived on reads. Revoked, expired and rejected members can request another review. Routes require authenticated subjects, owner review requires bound owner membership, and writes require same-origin bounded JSON. Member responses exclude evidence references and reviewer identities.

Evidence: evidence/COMMUNITY-VERIFICATION. Database tests cover concurrent decisions, expiry, audit failure rollback, immutable history, private projections and reaching/revoking a member after 100 requests. API tests cover real authorization/origin/body boundaries with controlled account contexts. Browser fixtures render actual components and shared CSS at 390/1440px, including approval requirements, errors/retries, pagination and revocation. Full-page profile regression also passed. These are isolated fixtures, not completed checks of real members.

Publication receipt is deployment.json in the evidence directory. No identity provider, paid membership or public social participation is activated. A completed profile, email verification and payment remain distinct from identity assurance.

Next bounded checkpoint: independent premium membership entitlements and access lifecycle, keeping Stripe test-only. Automated verification provider/assurance selection and supported hosted real-time transport remain open; do not claim bot elimination or production transport capacity.

Final verification: Site identity, type-check, lint, production build and all 83 test files passed. Lint retains 65 existing warnings and no errors. Browser checks at both widths passed.
