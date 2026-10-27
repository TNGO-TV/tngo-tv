# T1-A2: Bulk invitation delivery

Depends on T1-A (#61). Implementation in progress.

## Blocked
SES sender and sending quota cannot yet be verified: the base branch has no SES implementation or documented binding names. No live secrets or production configuration have been touched. Dot must connect the existing SES credentials to the documented runtime bindings, read GetSendQuota and GetAccount, and request SES production access if sandboxed or below 1000 messages/day. The queue must remain paused until these checks pass.

## Needs from thread 4
Use the invitation contract in #61; server roles are authoritative.
