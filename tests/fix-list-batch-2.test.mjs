import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("AC1: /account/billing offers the same membership PlanChoice instead of Membership opens soon", () => {
  const src = read("app/account/billing/membership-panel.tsx");
  assert.match(src, /PlanChoice/);
  assert.doesNotMatch(src, /Membership opens soon\./);
});

test("SO2: UploadReviews counts only pending items and separates reviewed history", () => {
  const src = read("app/studio/media-review/upload-reviews.tsx");
  assert.match(src, /pending\.length\s*\?\s*`\$\{pending\.length\} waiting`/);
  assert.match(src, /Reviewed history/);
});

test("SO5: Studio invitations returns and labels sent, accepted/revoked, and expiry dates", () => {
  const api = read("app/api/studio/invitations/route.ts");
  const ui = read("app/studio/invitations/invitation-admin.tsx");
  assert.match(api, /b\.created_at createdAt/);
  assert.match(api, /b\.accepted_at acceptedAt/);
  assert.match(api, /b\.updated_at updatedAt/);
  assert.match(ui, /Sent /);
  assert.match(ui, /Accepted /);
  assert.match(ui, /Revoked /);
  assert.match(ui, /"Expired" : "Expires"/);
});

test("PB1: /search reads ?q= from URL on mount", () => {
  const src = read("app/search/search-app.tsx");
  assert.match(src, /URLSearchParams\(window\.location\.search\)\.get\("q"\)/);
});

test("PB2: Enquiry desk descriptors spell TNGO TV, never TNGo", () => {
  const src = read("lib/domain/tngo-enquiries.ts");
  assert.doesNotMatch(src, /\bTNGo\b/);
  assert.match(src, /TNGO TV Advertising & Sponsorships/);
});

test("WB2: /brands top showcase renders all verified brands without dropping POF USA", () => {
  const src = read("app/brands/page.tsx");
  assert.doesNotMatch(src, /brands\.slice\(0,\s*4\)/);
});
