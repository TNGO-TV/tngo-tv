# Task 3 Brand acceptance checkpoint - 2026-10-08

The existing Brand video acceptance now runs through actual components, handlers, account-bound channel/owner guards and migrated SQLite. Its former canned API responses have been replaced with a reusable isolated fixture built on the existing public-profile fixture. The only media played is the existing system-test.mp4.

## Product corrections

The before browser evidence reproduced that the channel's fourth section was labelled Short-form videos and appeared before Featured. Channel presentation now reads Featured (separate Featured and Product rails), Instructional, User Experiences, then Flares. Library short-form presentation and playback guards are preserved.

The owner capacity control now says Capacity setting. Its internal standard=3+3 option and saved state are labelled Unconfirmed fallback, with explicit text that the policy is not confirmed. Premium's 12 Featured and 12 Product placements remain the direct owner requirement. No billing, schema or capacity algorithm changed.

## Verified paths

Both 390px and 1440px Chromium runs pass ten journeys:

1. Owner saves Premium through the real capacity panel; 12+12 persists across reload without publishing a draft channel.
2. Explicit profile review enables the real public resolver, and exact owner editorial handlers approve the synthetic titles.
3. A scoped editor saves twelve Featured and twelve Product selections, Instructional and a Flare. Private selection and owner-capability escalation fail.
4. User Experience selection stays draft until the owner reviews that saved profile.
5. Four main sections render with separate 12-item Featured/Product rails, no repeated films, approved font roles and no horizontal overflow.
6. The existing local test video loads and progresses in the actual player, pauses and closes with Escape, returning focus to its keyboard trigger.
7. A thirteenth selection evicts only its own oldest rail item. The displaced film remains playable in the full library.
8. Stale save preserves choices; actual saved-version refresh allows an explicit retry.
9. Temporary transport failure retries; foreign-channel, revoked-member, signed-out and viewer writes fail.
10. Owner withdrawal removes public projection while saved editor selections remain; library loading failure offers a working retry.

The existing capacity browser also passes five actual-handler journeys, including mobile keyboard access and saved-state conflict/revocation behavior.

206 affected backend, review and public-render tests pass with no failures or skips. Type-check and canonical lint pass (0 errors, 70 existing warnings). Desktop channel and mobile player screenshots were visually inspected. Exact commands, source/artifact hashes and synthetic boundaries are recorded in NEXT15-BRAND-LIBRARY-VERIFICATION-20261008.json; browser reports, before evidence, screenshots and logs are under evidence/NEXT15-BRAND-LIBRARY-20261008/.

## Evidence boundaries and continuation

Identity-provider ingress, prerequisite fixture release/artwork records and short-form provider metadata are synthetic. Actual channel membership, request origin, owner checks, database writes, CAS, projection and player behavior run in the harness. No live accounts, customer media, provider calls, uploads or production changes occurred. Flares navigation is checked against the actual public projection; real provider HLS playback is not claimed.

This checkpoint does not prove the complete deployed application or all five templates. Root owns combined verification and integration. Apply after 0e0638caf3d0f743741fbbf10d2d42c46b077c07; no migration or shared journal edits. Next work is the original Task 2 five-template controls/permissions acceptance. Existing source branches and ignored runtime evidence remain preserved.
