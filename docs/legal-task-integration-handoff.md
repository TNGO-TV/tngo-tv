# Legal task: implementation handoff

Start drafting from the short list in `docs/legal-document-list.md`. This technical inventory is optional supporting context.

This is a technical inventory for the separate drafting task, not legal terms or a statement that any document is approved. Work is scoped to TNGO TV. Confirm the actual operating/contracting entities and their relationships with the owner; this repository does not establish them. Do not import AmmoSync or LOKD documents or credentials by implication.

## Product facts for drafting

- Viewer accounts use the dedicated TNGO Clerk application. Production identity cutover remains pending; real development account acceptance passed.
- Creators/instructors and official brand workspaces have scoped privileges. Official brand and editorial content remain separate.
- Courses support free enrollment or one-time paid access; paid checkout is currently Stripe test-only and USD-only. No live charges or creator payouts are enabled.
- Creators/editors choose draft course prices. Owners approve publication and activate checkout for exact approved terms. Pricing saves do not change existing orders.
- The owner proposed a one-time $10 creator application fee. Its collection, refund treatment and relationship to approval are not yet implemented or settled.
- Uploaded covers and videos remain private until the applicable owner-controlled publication workflow completes. Uploaders identify rights ownership. Automated moderation is not connected.
- Videos may contain music and third-party material. Courses can include essentials and recommended tools. Uploaded files have no automatic syndication grant or automatic publication.
- Course progression is learner-reported. The platform does not currently implement verified attendance or certification.
- The owner directs a USA-facing premium platform advocating lawful rights and the Second Amendment, with South African and international viewers from launch. Jurisdiction, age restrictions and territorial obligations require decisions from the drafting task.

## Integration points to resolve before implementation

| Flow | Approved material / decision needed | Technical connection to build |
| --- | --- | --- |
| Registration | Account terms, privacy notice, applicable entity | Versioned document links and server-side acceptance receipt tied to verified identity |
| Creator application | Creator agreement, any application fee and refund treatment | Application state, exact agreement version and separate payment receipt; payment alone must not grant publishing privileges |
| Instructor verification | Instructor obligations and credentials policy | Scoped verification evidence and approval/revocation history |
| Upload | Content rules, rights/music declarations and enforcement process | Document version plus immutable declaration attached to upload; moderation outcome and owner decision |
| Course purchase | Buyer terms, access duration, pricing/tax presentation and refunds | Checkout terms snapshot and acceptance linked to order; no retroactive rewriting of earlier acceptance |
| Creator compensation | Revenue share, deductions, payout eligibility and timing | Explicit commercial agreement configuration and payout ledger/provider integration; currently absent |
| Brand workspace | Brand authority, trademark/media permissions and sponsorship terms | Workspace-specific agreement assignment and official/editorial separation |
| Complaints and enforcement | Reporting, removal, appeals and lawful requests | Restricted case records, controlled access and audit trail |
| Cancellation and retention | Account closure, content retention/deletion and financial record treatment | Explicit retention rules and authorized workflows; no blanket automatic deletion |

## Document configuration contract for later implementation

Use a stable document key, actual contracting entity identifier, audience/flow, version, effective date, locale, approved document URL, content hash and approval status. Store acceptance server-side with verified account ID, document version/hash, timestamp and applicable transaction/application reference. Decide any additional evidence and retention through the drafting task. Do not overwrite historical accepted versions when text changes.

No generic checkbox should claim acceptance of unwritten terms. No entity names, revenue percentages, legal conclusions, or document URLs have been fabricated. The registry and acceptance integrations above remain to be implemented once the entity/document mapping is approved.
