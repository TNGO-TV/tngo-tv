# Three-person internal client test

Use the live `https://tngotv.com` site after Central confirms the candidate is released. Use each person's own browser/session. No pre-enrolment, account creation or role changes are part of this script. Nobody shares the owner's sign-in.

The three names below are testing jobs, not new application permissions. Start together with a five-minute role check. If someone already has channel access, use that assigned channel. If not, test the sign-in/denied-access journey and record it; do not treat expected denial as a bug or grant owner access to proceed. The existing owner may demonstrate Operations in their own session while testers observe and record findings. That demonstration does not prove a client role can perform owner actions.

## Tester 1 — entry and navigation

1. Open `/channel-studio` signed out. Expect sign-in. Open `/studio`; expect sign-in too. No private details should appear.
2. Sign in normally if an existing authorized session is available. A client without a channel should be denied. A scoped client sees only assigned channels. Do not enrol in a course to gain Studio access.
3. For an assigned channel, visit Overview, Media, Appearance and Team using keyboard Tab/Enter as well as the mouse. Check selected channel and page title agree.
4. Open a link naming an unassigned channel. It must not display that channel or silently substitute a different one. Return through Open your channel list.
5. Under Team, check that your displayed role is accurate. Channel admins can manage connections but cannot manage team membership. Do not open or change provider settings.

## Tester 2 — draft author and conflict observer

1. With an existing editor/admin role, use only the assigned channel's draft/pending workflow. Confirm viewer-only controls are disabled if your session is read-only. Do not change permissions to complete the test.
2. The existing owner demonstrates `/studio/homepage`: change a clearly marked draft text, Save draft, reload and compare. A second owner-controlled tab changes the saved version; the first must get a conflict rather than overwrite. Reload must clear publication confirmations. Do not Publish.
3. The owner demonstrates `/studio/partners` using only a named private test draft: create, edit, save, reload, confirm one record. Do not Activate, Schedule, Archive or Delete real partner records.
4. Review `/studio/enquiries` in the owner's session without copying personal details. Status changes and failed refreshes are already tested against synthetic local data; do not send/forward live enquiry messages.
5. Record whether failed requests have a visible recovery action. Use controlled local network-failure testing for write endpoints; do not repeatedly submit a live write after an uncertain response.

## Tester 3 — private media and keyboard recovery

1. Inspect the assigned channel's Media and Appearance if your existing role permits it. Pending/hidden artwork must not count as approved-ready. Do not replace authentic brand artwork for convenience.
2. The owner nominates one rights-cleared private test MP4 and destination at the session. Use the existing small-clip procedure in FINISH-STUDIOS-ACCEPTANCE.md (10–20 seconds, at most20MiB is a test budget, not a product limit). If no clip is nominated, mark upload/encode/playback NOT RUN and continue the other steps.
3. An already authorized editor/admin uploads the clip, interrupts once, then resumes the same reservation/file. Record IDs privately and verify one canonical record. Do not restart Drive migration or create a second transfer after an ambiguous response.
4. The owner checks `/studio/processing` and the exact version at `/studio/media-review`; clients cannot approve curation. Verify replacement/revision does not inherit stale approval. Approval here must not publish content.
5. In the channel private player, verify advancing playback and seek, close with Escape, and focus returning to the play control. Signed-out and wrong-channel access must fail. Confirm the test clip is absent from the public catalogue. Do not share signed URLs.
6. Keep completed test media private, record remaining IDs/bytes, and let the operator apply the approved cleanup/retention decision. Cancel only the deliberately interrupted unfinished test transfer. Do not delete originals or existing imports.

## Stop and record

Stop that journey for unauthorized data, accidental publication, duplicate media/payment/provider action, or a failure that could damage data. Continue independent read-only journeys. No Drive/OAuth reset, import restart, broadcasts, provider activation, payment, alert or enquiry delivery is authorized by this test.

Use this bug report:

```text
Tester / time / device and browser:
Live version shown by Central:
Route and actual role (owner/admin/editor/viewer/signed out/unassigned):
Channel and private test record ID, if relevant:
Steps (short, repeatable):
Expected:
Observed:
Severity: blocks testing / wrong result / usability issue
Reproduces: always / sometimes / once
Evidence: redacted screenshot or request ID/status
Workaround / safe to continue:
```

Never include passwords, cookies, bearer tokens, signed playback URLs, stream keys or personal enquiry contents. At the end, label each journey PASS, FAIL, DENIED AS EXPECTED or NOT RUN. Missing roles/material are NOT RUN, not a pass. Central records the hosted receipts and decides go/no-go.
