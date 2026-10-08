# Creator PDF Odoo 20 Binary compatibility

The current invoice document reader formerly rejected Odoo 20's native Binary object as CREATOR_DOCUMENT_INVALID. The before-probe reproduces that incompatibility against the earlier reader; its passing result means the defect was reproduced.

decodeOdooBinaryValue in lib/server/odoo-binary-value.ts now accepts the exact native {content,size,filename?} envelope and the existing canonical legacy base64 string. It bounds the encoded size, requires exact decoded attachment size, and ignores the native filename. Creator invoice access still requires the current account's committed provider/native receipts, exact tenant/company/site/partner/product/invoice mapping, a private posted report attachment, PDF header/EOF, the native ir.attachment SHA-1 checksum, and native/source/mapping rereads. No generic attachment endpoint was added.

Native provenance: pinned official Odoo 20.0-20260926 image/source preserved by the Templates lane. Binary.convert_to_read returns the object; ir.attachment._compute_checksum remains SHA-1. BinaryValue's internal SHA-256 does not change the attachment column. The reader continues account.move.invoice_pdf_report_file; it does not read removed legacy datas.

Validation: 49 Creator document tests; eight actual component/HTTP/service journeys at 390px and 1440px; type-check without incremental output; focused lint; production build. Browser fixtures use migrated SQLite, synthetic verified identity, synthetic native/provider records and a synthetic PDF, and block external traffic. No actual tenant PDF was downloaded and no live provider/native/account changes occurred.

Commands:
TMPDIR=$PWD/.sites-runtime/tmp node --test tests/creator-invoice-documents.test.mjs
TNGO_PLAYWRIGHT_MODULE=/srv/ammosync/workspaces/tngo-next15-integration-20261008/.sites-runtime/browser-tools/node_modules/playwright/index.mjs TNGO_CHROMIUM_PATH=/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell TNGO_EVIDENCE_DIR=docs/testing/evidence/CREATOR-PDF-ODOO20-20261008/browser node scripts/acceptance/creator-invoice-documents-browser.mjs
npx tsc --noEmit --incremental false
npx eslint lib/server/odoo-binary-value.ts lib/server/creator-invoice-document-reader.ts
npm run build

The first helper extraction test attempt exposed a missing fixture dependency injection; after loading the actual helper, all tests passed. The first typecheck exposed a widened Uint8Array generic; the explicit ArrayBuffer return type corrected the response/checksum contract. Final evidence is from the corrected source hashes in checks.json.

The historical generated browser bundle is preserved as `browser/fixture.js.snapshot.txt` (SHA256 `93cfe00b3876dbf55995bf7fde27d6bd4fde5da11c39a5cdcbbe4df0fa93913a`). The acceptance runner rebuilds `fixture.js` from application source before serving it; it does not use this archived bundle as an input. The extension change preserves exact evidence bytes and prevents archived bundled React internals entering repository lint. Existing screenshots/results and original run command remain unchanged.
