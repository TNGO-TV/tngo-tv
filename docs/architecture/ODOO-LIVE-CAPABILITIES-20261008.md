# Odoo live application coverage — 8 October 2026

Read-only API inventory succeeded at 2026-10-08T03:13:16.461188+00:00. Fixed tenant https://tngo-tv.odoo.com, TNGo company1, website1. Existing protected VPS credential was used without copying it into source. No tenant data was changed.

All 80 application modules were enumerated without truncation; 36 are installed. This supersedes earlier unknown/historical installation counts. Installation does not establish that TNGo transport, campaigns, bookkeeping or payments are activated.

TNGo Media remains South Africa/ZAR in Odoo. The earlier US/USD request was for Shot Bonus. The existing USD test-commerce contract does not authorize changing TNGo's fiscal configuration.

| Installed module | Selected or potential TNGo use |
| --- | --- |
| account | Draft invoice and refund preparation; do not post journals during development. |
| accountant | Ledger/reconciliation workflows after validated source and company/currency mapping. |
| appointment | Instructor booking models and availability; rates remain unset. |
| approvals | Supporting approval records; TNGo publication authority remains explicit. |
| calendar | Booking/production calendar infrastructure. |
| contacts | Stable TNGo contact IDs; preserve company and shared-contact boundaries. |
| crm | Company-scoped sponsorship, advertising and creator/instructor intake via the existing outbox. |
| documents | Restricted rights, agreement and invoice references; no public document URLs. |
| helpdesk | Customer support intake with company scope and retention controls. |
| hr | Existing staff records; excluded from public customer/creator projection. |
| hr_expense | Draft internal expense capture; no payment or ledger posting. |
| hr_skills | Internal staff skills only; no inference about creator verification. |
| im_livechat | Support entry point once ownership and availability are configured. |
| knowledge | Internal operational reference content. |
| mail | Internal messages and activities; no unsolicited sends. |
| marketing_automation | Inactive workflow definitions using consented events; no campaign start. |
| mass_mailing | Explicit newsletter consent and list reconciliation; no mail send. |
| mrp | Available manufacturing infrastructure; no Beta implementation need established. |
| planning | Instructor/production scheduling support. |
| project | Existing production and course workboards. |
| project_todo | Internal task capture linked to existing workboards. |
| purchase | Draft supplier purchasing workflows; no order confirmation. |
| sale_management | Draft commercial quotations and orders, with explicit TNGo source identity. |
| sale_subscription | Creator monthly subscription record preparation; no activation or charge in this phase. |
| sign | Versioned contract/signature evidence; no agreement execution. |
| social | Approved social drafts and scheduling metadata; no automatic publication. |
| stock | Merchandise SKU, quantity and fulfilment projections. |
| stock_barcode | Warehouse operations when fulfilment is introduced. |
| survey | Course/event feedback with explicit account/anonymous boundaries. |
| timesheet_grid | Operational effort records if a corresponding staff workflow is introduced. |
| web_studio | Native model and field customization after confirming a concrete integration gap. |
| website | Native Odoo business surface; retain approved TNGo frontend. |
| website_event | Event and registration infrastructure with company-scoped records. |
| website_sale | Approved books and merchandise product/order records; keep verified payment evidence separate. |
| website_slides | Native course records; keep TNGo learner access/progress and reviewed media authoritative. |
| whatsapp | Available but not activated for TNGo messaging in this phase. |

The other 44 application modules and their exact states remain in the full JSON receipt. No extra installation is assumed or requested. Essential dependencies base_automation and website_appointment are also installed. This is an integration mapping, not a claim that each listed feature has been delivered.

Receipt: docs/testing/evidence/NEXT15-20261008/odoo-app-inventory.json (SHA256 9d712640d7be8acd5567d2d8f9b7285bb69b523993557c6a843a9ff6266d5715).
