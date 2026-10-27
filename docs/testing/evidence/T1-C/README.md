# T1-C: Feedback

Depends on earlier T1 packages. Adds a signed-in Feedback button throughout the app, message plus optional private R2 screenshot, and owner-only `/studio/beta/feedback` with role/status filters and new/seen/fixed transitions. D1 records verified account, server role, path and width. Query strings/fragments are removed. Screenshot type/signature/size and bounded request bodies are checked; rate limits run before upload parsing and before persistence. Failed D1 writes erase their orphan screenshot.

## Validation
Real SQLite tests cover ownership/role persistence, URL secrecy, upload limits, rate limiting and R2 rollback. Route tests deny signed-out/cross-origin writes and non-owner reads, including screenshot access. Feedback acknowledgement uses the shared email template and account-bound preferences; the feedback funnel follows committed storage after #75.

## Blocked
Authenticated button/dialog/inbox captures at 390/1440 require an isolated Clerk user/owner session, unavailable here. Real acknowledgement delivery requires the SES bindings from #66. No private session or delivery was fabricated. [Foundations reference](https://www.figma.com/design/OuJqkqHVlyF6IQvoGm5vuC/TNGO-TV?node-id=60-2).

Migration: 0102. OWNER TO CONFIRM: Feedback, Message, Screenshot, Send feedback, Feedback received, New, Seen, Fixed. Full aggregate verification is in T1-F. Draft, unmerged, not deployed.
