import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CS5: Channel Studio uses Films and Stories terminology instead of legacy brand sections", () => {
  const editor = read("app/brand-studio/brand-video-category.tsx");
  assert.match(editor, /Film · 16:9/);
  assert.match(editor, /Story · 9:16/);
  assert.match(editor, /Show in \{format === "short_form" \? "Stories" : "Films"\}/);
  assert.doesNotMatch(editor, /Featured Videos|Instructional Videos|Short-form videos/);

  const app = read("app/brand-studio/studio-app.tsx");
  assert.doesNotMatch(app, /Featured Videos, Instructional Videos and/);
});

test("SO1: /studio/intake queue supports search, status filtering, and pagination", () => {
  const queue = read("app/studio/intake/intake-upload-queue.tsx");
  assert.match(queue, /QUEUE_PAGE_SIZE = 10/);
  assert.match(queue, /aria-label="Search master archive"/);
  assert.match(queue, /aria-label="Filter master archive by status"/);
  assert.match(queue, /aria-label="Master archive pagination"/);
});

test("SO6: Broadcast Studio offers live encoder drafts and omits the unused screening and profile panels", () => {
  const broadcasts = read("app/studio/broadcasts/page.tsx");
  assert.match(broadcasts, /Create live broadcast draft/);
  assert.match(broadcasts, /sourceType: "live_encoder"/);
  assert.doesNotMatch(
    broadcasts,
    /Official TNGO profiles|Scheduled uploaded programme|Scheduled prerecorded screening/,
  );
});

test("SO8: Studio billing pages explain their purpose clearly", () => {
  const advertising = read("app/studio/advertising/page.tsx");
  const settlements = read("app/studio/settlements/page.tsx");
  const enquiries = read("app/studio/enquiries/page.tsx");
  assert.match(advertising, /lede="Create a hosted Stripe advertising invoice/);
  assert.match(settlements, /lede="Review creator revenue share invoices/);
  assert.match(enquiries, /lede="Incoming messages submitted through tngo\.tv\/enquire/);
});
