# Creator invoice response recovery

Root reproduced an HTTP200 history body of {} crashing the actual React invoice panel before it could show an alert. The retained before.log records the page error and recovery timeout.

The panel now validates the private history projection before rendering: exact test/Odoo scope, bounded record count, unique invoice IDs, allowed states, finite safe minor-unit amounts, consistent native/null status and canonical observation times. Malformed reads clear the old private records and expose refresh recovery. Billing text now uses customer language and a readable last-checked time while retaining explicit test-invoice labels.

All ten actual-component/API/native-transport browser journeys pass at390/1440, including four malformed successful response shapes per viewport, successful refresh, exact PDF bytes and held-download account switching. Nonincremental TypeScript, focused lint and diff-check pass. The fixture/native ingress limitations are unchanged and documented in after-browser.json. No live provider, invoice or payment was changed.
