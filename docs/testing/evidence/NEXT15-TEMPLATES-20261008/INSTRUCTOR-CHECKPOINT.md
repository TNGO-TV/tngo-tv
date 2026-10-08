# Instructor public profile and profile browser checkpoint

This slice reuses the existing Academy instructor review and course publication system.

- /instructors/[slug] displays only an active verified same-company instructor with an active workspace.
- Public fields are an allowlist of display name and headline. Biography, private credentials, verification evidence and email addresses are excluded.
- Courses are filtered by that instructor while retaining catalogue publication, rights, profile and commerce gates.
- Course cards and detail pages link back to the available Instructor profile.
- The existing owner review form now accepts the actual display name and teaching headline to review instead of submitting a preset description. Approval persists through the existing review API; no new grant or review endpoint.
- Existing approved Instructor entries link to their public teaching profile.
- Creator layout includes the normal SiteHeader and age gate.
- Scoped Instructor styling preserves the approved palette. Visual inspection found and corrected low CTA contrast.

Verification:
- 25 targeted Instructor/Academy lifecycle, authoring and UI tests passed.
- TypeScript passed; focused lint has no errors (two pre-existing Course Studio image warnings).
- Browser acceptance used the real Creator editor plus actual GET/save/owner review handlers and reviewed-profile service against migrated in-memory SQLite.
- Browser draft save, owner publication and owner withdrawal passed. Withdrawal made the public Creator route 404.
- Actual Creator and Instructor server components rendered at 1440 and 390 widths with no horizontal overflow and no page errors.
- Mobile Creator and corrected Instructor screenshots visually inspected.
- Instructor browser rendering uses a reviewed DTO fixture; its real approval API and migrated read model are tested separately. Artwork is neutral fixture SVG; production exact-byte artwork handler is tested separately.
- Initial strict browser label lookup included the textarea's initial content in its label text; switching to the unambiguous partial label resolved the harness selector. No source permission logic was changed.
- No full suite rerun solely for the known lane migration gap; root is completing combined migration verification.

Evidence: browser/acceptance.json, screenshots, browser/harness-source.txt, instructor-tests.log.

Still outstanding: workshops/bookings, teaching merchandise, Creator released-media/series/Flares. Next lane slice is actual Creator release projection. No production deployment or live data changes.
