# T4-F: Owned lesson downloads

**Blocked — owned offline video and the Downloads list are not implemented.**

The current playback contract provides signed streaming manifests. It does not provide a server-authorized downloadable Mux rendition, permission to retain it, or an account-bound offline entitlement. The existing transient protected resource-file viewer is not offline video permission. Neither a public Mux ID, a streaming token nor an enrolled-course listing authorizes downloading a video rendition.

## Needs from thread 3

Document and implement an authenticated owned-lesson download contract that returns a downloadable asset only when the server confirms the current learner's enrolment, publication state and asset download permission. Define the permitted offline lifetime and what happens after sign-out, unenrolment, refund, removal or account deletion. The native app must not manufacture a Mux download URL or copy a streaming manifest into persistent storage.

This is not a request to change rights records or enable static renditions on all content. Use a rendition only where the content owner has already allowed it. Return a denied state for other lessons.

## App acceptance after that contract exists

- Download only the authorized rendition, with a size bound, cancellation and sufficient-space handling.
- Keep the file and manifest scoped to the signed-in account, and remove partial downloads on failure.
- Show actual completed, permitted local files in Downloads; never seed rows.
- Play the local file in airplane mode within its authorized lifetime.
- Revalidate and purge or disable it according to the server's lifetime/revocation contract, including account changes and deletion.
- Verify a second account cannot open the first account's lesson, and that a denied, removed or expired lesson cannot be replayed.

THREAD 4 owns the native implementation after the shared authorization contract is available. No D1 table, backend permission, download rights, Mux configuration, credential or production setting was invented or changed. No working Downloads screen, offline playback, device screenshot or acceptance is claimed.
