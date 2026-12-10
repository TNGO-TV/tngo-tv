import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("PH1 & PH4: worker scheduled() runs media recovery and account purge batches", () => {
  const src = read("worker/index.ts");
  assert.match(src, /recoverMediaJobs\(env\.DB,\s*"cron:media-recovery"\)/);
  assert.match(src, /runAccountPurgeBatch\(env\.DB/);
  assert.match(src, /publishScheduledNews\(env\.DB\)/);
});

test("D5 & D6: Create Programme API and legacy /studio/partners page are retired", () => {
  assert.equal(fs.existsSync(path.join(root, "app/api/studio/programmes/route.ts")), false);
  assert.equal(fs.existsSync(path.join(root, "app/studio/partners/page.tsx")), false);
});

test("SO4: Homepage Studio does not ask for a raw MP4 video path", () => {
  const src = read("app/studio/homepage/page.tsx");
  assert.doesNotMatch(src, /Published video path \(MP4\)/);
});

test("CS12 & SO8: Settlements explains Stripe payout connection and Enquiries uses TNGO TV enquiries", () => {
  const billing = read("app/billing-page.tsx");
  const enquiries = read("app/studio/enquiries/page.tsx");
  assert.match(billing, /Connect Stripe payout account/);
  assert.match(enquiries, /TNGO TV enquiries/);
  assert.doesNotMatch(enquiries, /Brand enquiries/);
});
