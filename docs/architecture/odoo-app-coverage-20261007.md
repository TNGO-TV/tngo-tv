# Odoo app coverage for the TNGo Beta

**Checkpoint date:** 7 October 2026  
**Tenant boundary:** `tngo-tv.odoo.com`; TNGo company 1 / website 1; Shot Bonus company 3  
**Evidence rule:** this cloud checkout has no tenant credential and made no tenant call. “Not verified” means exactly that; catalogue availability and a proposed use are not installation evidence. The historical receipts supplied by the owner establish three CRM pipelines (teams 4–6 / stages 5–19), nine templates, six workboards and private learning scaffolds, but do not establish the current installed-app list or transport activation.

The TNGo frontend remains authoritative for identity, learner access/progress, publication and media. Odoo records support business operations. Nothing in this checkpoint sends a message, installs an app, confirms an order, posts a journal entry or publishes content.

| Family | Odoo app / capability | Current installed state evidenced here | Selected TNGo use | Existing implementation / evidence | Next bounded increment |
| --- | --- | --- | --- | --- | --- |
| Records | Contacts | **Not verified** | Company-scoped customers, creators, instructors, sponsors and suppliers; stable external IDs | Newsletter bridge now emits a deterministic TNGo external ID and requests reconciliation to Contacts; enquiry bridge supplies CRM lead intake | Execute read-only model/app inventory on tenant, then reconcile contact company sharing rules |
| Records | Activities | **Not verified** | Follow-ups on leads, support, contracts and production | Historical CRM/workboard receipts only | Map activity types and owners without scheduling or sending |
| Records | Import / export | **Not verified** | Controlled migrations and reconciliation extracts | Existing private bridge contracts; no bulk tenant operation in cloud | Define redacted dry-run import and rollback receipt |
| Records | Property fields / Data Cleaning | **Not verified** | Stable TNGo IDs, duplicate review and company scope | Stable newsletter external IDs implemented locally | Audit model fields and duplicate rules before enabling merge automation |
| Sales | CRM | **Historical records supplied; current app state not verified** | Advertising/sponsorship and other intake pipelines | Durable consented enquiry outbox, private read and lead-ID acknowledgement already exist; historical teams 4–6 / stages 5–19 | Run bridge against a safe tenant fixture lead and reconcile retry receipts |
| Sales | Sales | **Not verified** | Sponsor quotations, physical and digital product orders | No cloud tenant evidence; Academy checkout authority remains TNGo | Specify draft-quotation contract; do not confirm orders automatically |
| Sales | Subscriptions | **Not verified** | Recurring memberships where commercially approved | No implementation evidence; Stripe remains test-only | Decide entitlement versus billing responsibilities before adapter work |
| Sales | Point of Sale | **Not verified** | Possible event retail | None | Defer until an event/POS journey is approved |
| Sales | Rental | **Not verified** | Possible equipment/event rental | None | Defer pending an owned operational requirement |
| Websites | Website | **Tenant app state not verified** | Odoo service surface while approved TNGo UI remains public experience | Existing TNGo Site and Odoo catalogue bridge; no replacement frontend | Inventory website 1 settings read-only; preserve TNGo presentation authority |
| Websites | eCommerce | **Not verified** | Physical books and approved digital publications | No settled-payment or fulfilment bridge evidence | Design product/order projection without bypassing TNGo entitlements |
| Websites | eLearning | **Historical private scaffolds supplied; current app state not verified** | Course record metadata | Existing signed catalogue snapshot and explicit course mapping; TNGo keeps learner UI/access/progress | Verify course model fields and reconcile mapping freshness |
| Websites | Blog / Forum | **Not verified** | Editorial/support use only if approved | No native integration | Defer; do not duplicate TNGo editorial/community authority |
| Websites | Live Chat | **Not verified** | Customer support | No native integration | Assess support ownership and consent/retention before enablement |
| Marketing | Email Marketing | **Not verified** | Consented TNGo newsletter list | **Implemented locally:** explicit subscribe/unsubscribe preference, consent version, latest-state outbox, private bridge read and mailing-contact receipt | Tenant dry run: upsert Contact + Mailing Contact/list membership without sending a mailing |
| Marketing | Marketing Automation | **Not verified** | Draft onboarding/follow-up campaigns | No automation enabled; double opt-in may send when started | Prepare inactive campaign definitions only after Email Marketing audit |
| Marketing | Social Marketing | **Not verified** | Approved editorial campaigns | No integration; no posts sent | Define approval-only draft contract; never auto-publish private media |
| Marketing | SMS Marketing | **Not verified** | Explicitly consented notifications if later approved | No integration | Defer provider, legal and preference design |
| Marketing | Events | **Not verified** | Registration and event operations | No native integration | Map a draft event and TNGo identity linkage |
| Marketing | Surveys | **Not verified** | Course/event feedback | No native integration | Define anonymous/account-linked data boundary |
| Marketing | Marketing Card | **Not verified** | Approved campaign assets | No integration | Defer to Public/Studio presentation owners |
| Finance | Accounting | **Not verified** | Existing ledger, draft entries and reporting | No tenant ledger evidence in cloud | Read-only localization/chart/journal audit; preserve ledger; never post during audit |
| Finance | Invoicing | **Not verified** | Draft sponsor/customer invoices | No adapter | Design draft-only invoice contract with explicit company and currency |
| Finance | Expenses | **Not verified** | Staff/production expense capture | No adapter | Define draft expense intake and document attachment boundary |
| Finance | Payments | **Not verified** | Reconciliation after confirmed provider payment | Stripe test-only; no live financial activation | Map provider receipt to draft reconciliation without granting entitlement |
| Finance | Localization / financial books | **Not verified** | Preserve legal books and localization | No cloud evidence | Tenant administrator performs read-only configuration evidence capture |
| Finance | ESG | **Not verified** | Optional reporting | None | Defer until a reporting requirement exists |
| Services | Project | **Historical workboards supplied; current app state not verified** | Production, content and course workboards | Historical six workboards; no fresh tenant query | Inventory project IDs, companies, stages and archived state |
| Services | Timesheets | **Not verified** | Production effort where appropriate | No adapter | Defer until staff policy and billing use are defined |
| Services | Planning | **Not verified** | Production scheduling | No adapter | Define read-only schedule projection after Project audit |
| Services | Helpdesk | **Not verified** | Member/customer support tickets | No adapter | Define company-scoped ticket intake, PII and SLA contract |
| Services | Field Service | **Not verified** | Possible event/on-location work | None | Defer pending owned requirement |
| Services | Appointments | **Not verified** | Interviews or support bookings | None | Assess against account and calendar authority |
| Productivity | Documents | **Not verified** | Rights, contracts and restricted evidence | Existing TNGo rights records remain authoritative; no Odoo adapter | Design restricted document reference, never public URL projection |
| Productivity | Sign | **Not verified** | Rights and commercial agreements | No adapter | Define template/version/signature receipt contract with legal review |
| Productivity | Knowledge | **Not verified** | Internal operational reference | Historical templates do not prove app installation | Inventory approved internal articles before projection |
| Productivity | Spreadsheet / Dashboards | **Not verified** | Operational reporting | Existing TNGo Studio status views only | Specify aggregate, company-scoped metrics without exporting private source fields |
| Productivity | Calendar / Discuss / To-do | **Not verified** | Internal coordination | No adapter | Defer until notification and ownership rules are approved |
| Productivity | Approvals | **Not verified** | Publication, spending and contract gates | TNGo retains publication approval | Map Odoo approvals as supporting records, never implicit TNGo publication |
| Productivity | WhatsApp / Phone | **Not verified** | Support/follow-up only with consent | No integration | Defer provider and recording/consent decisions |
| Supply chain | Inventory | **Not verified** | Physical books/merch stock | No adapter | Define product/SKU and warehouse read model |
| Supply chain | Purchase | **Not verified** | Supplier purchase orders | No adapter | Draft-only contract after company/accounting audit |
| Supply chain | Barcode | **Not verified** | Warehouse handling | None | Defer until Inventory is evidenced and required |
| Supply chain | Manufacturing / PLM / Quality | **Not verified** | Optional publication/merch production | None | Defer; not required for initial Beta flow |
| Supply chain | Maintenance / Repairs / IoT | **Not verified** | Equipment operations where useful | None | Defer pending Studio operational requirement |
| People | Employees / Recruitment / Attendances / Time Off / Appraisals / Payroll / Referrals / Fleet / Frontdesk / Lunch | **Not verified** | Applicable internal staff operations only | No adapter and no employee data accessed | Separate HR/privacy assessment; do not duplicate creator CRM |
| Customization | Studio / automation rules / webhooks | **Not verified** | Native fields, inactive automation and approved integration points | Existing token-authenticated JSON bridge; cloud code does not require arbitrary Python runtime | Audit fields/rules/webhooks and record active/inactive state before changes |
| Customization | Importable XML/JS modules | **Not verified** | Online-compatible extensions if genuinely needed | Official research supplied by owner says Online-compatible imports do not require hosting migration | Prefer native models/bridge; assess only after gap is demonstrated |
| Customization | AI tools | **Not verified** | Optional assisted internal work | No integration | Defer until data, review and provider boundaries are approved |

## Safe tenant execution handoff

Central Command or the authorized VPS operator can exercise the bridge without exposing the key in shell history by loading the existing secret from its server-side secret facility, then POSTing `{"operation":"next"}` to `/api/internal/odoo/newsletter-preferences`. For each event, POST `read` with `eventId` and `expectedVersion`; upsert the Odoo Contact using `preference.externalId`, reconcile the mailing contact/list state to `preference.status`, then POST `ack` with the unchanged source digest and the positive Odoo `contactId` and `mailingContactId`. Do not acknowledge a partial write. Retrying the same acknowledgement is safe; a newer preference version supersedes an unprocessed older event. No operation in this contract sends a mailing.

The operator must capture, without secrets: tenant/database identity, company and website scope, installed-module query output, model/field availability, IDs created or reused, source digest, acknowledgement response and rollback/reconciliation result. A tenant run is still not proof of email delivery or human Beta acceptance.
