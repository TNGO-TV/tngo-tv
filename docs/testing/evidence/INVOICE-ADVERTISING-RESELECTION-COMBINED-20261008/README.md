# TNGo integration and native execution checkpoint — 8 October 2026

Original isolated technical acceptance remains **5/15**: shared template controls2, Brand3, Creator4, Business6, Personal7. There are no reopened accepted tasks and no new acceptance gates. Shot Bonus uses separate workspaces/tasks and remains isolated from org_tngo/company1/website1.

## Verified integrated source

Verified and archived revision: 6a123b5eee2ab2dcab99f52e152524496137b8b6.
Type-check, lint, production build and all tests pass:1,850total,1,840passed,10skipped,0failed. All61numbered migrations preserve96baseline tables and37fixture rows; foreign-key violations0,integrityOK.
After verification,73d2320 adds only previously executed native acceptance tests/tools/documentation; it changes no application behavior.

The integration includes Creator invoice PDF download with exact account/source/native-report verification, abort on account/session switch, bounded malformed-response recovery and plain customer wording. It includes advertising0060 accounting and navigation, independent payment/refund proof, corrected refund-order scoping and verified native currency on18%allocations. It includes merchandise current-provider/test-mode proof, exact checkout-order/source checks, shipping outage recovery and rate-claim correction, and receipt-preserving delivery re-selection with checkout conflict handling. Existing Creator/Business social and artwork corrections remain accepted.

Integrated browser evidence passes: Creator invoice10, advertising10, shipping/re-selection10. Retained unchanged-surface evidence: Studio/social/artwork30,five templates30,Creator release6,Instructor availability16. Independent advertising14 and re-selection service/native/browser probes also pass.

## Restore-verified VPS source backup

Receipt: /home/ammosync/.tngo-odoo/backups/next15-invoice-advertising-reselection-20261008T114440Z/CHECKPOINT-RECEIPT.json
SHA-256: 419e7af992ff65e5e408c3b263a391ef1b807df64a76923b28488dfbeaec94fe

Bundle verification and bare restore fsck pass. All1,707archived files match their Git blobs. Media,Merchandise andCommerce lane HEADs were separately bundled/archived/restored; unfinished overlays have stable capture hashes and remain explicitly unaccepted as complete tasks. Prior backups are retained. This is a source/evidence backup; production databases,customer media,secrets and provider state are excluded.

## Actual isolated native Odoo acceptance

Receipt: /home/ammosync/.tngo-odoo/backups/next15-invoice-advertising-reselection-20261008T114440Z/NATIVE-ADDON-ACCEPTANCE-RECEIPT.json
SHA-256: 8c6d5a5bcd13da51f264166f4ea4ab0411c160ac8b2a718324733a5a48c6f769

The same shipping addon code (SHA-256 c95181a270e84d664a3bd2622231d8de6a982d9958e32038811f3fd182aec5a3) passed8native tests in Odoo19.0-20260908/PostgreSQL16. A separate two-transaction test observed a real PostgreSQL lock wait; the competing transaction received40001, its fresh conflicting retry rejected, and the original receipt replay left one delivery line. All temporary test containers,three anonymous volumes and the internal network were removed and absence verified. Initial fixture failures remain preserved.

This proves the isolated19method/locking contract. It does not prove installed SaaS20hosting/compatibility, actual concurrent payment creation sharing the lock,external payment/shipping-provider behavior or production activation.

## Continuing work

- Commerce is implementing0061paid-booking evidence from the inspected native calendar.booking/event/order-line/invoice/payment chain. Instructor monthly fee stays0; measured-data tariff staysnull.
- Media is correcting the reproduced legacy R2 original-custody recovery gap; broadcast independent capture and provider/regional evidence remain open.
- Templates continues authenticated native composition and remaining refund/fulfillment execution.
- Protected app-route/backend composition is still missing for some native functions. Creator provisioning/invoice creation/posting and native atomic booking reservation/cancellation remain open implementation work.
- The remaining original domain/service routing,all-stream accounting and real selected-provider/regional checks remain open; they are not counted complete by these increments.

The current owner workflow is byte-identical in all four workspaces: routine building,fixing,testing and integration are authorized; lane/file boundaries coordinate edits and checkpoints do not stop the work. Academy homepage/category redesign stays on hold. No next15production deployment,live provider/financial activation or credential/access change occurred.
