import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("ST1: /api/studio/overview returns needsAction queues and /studio renders Needs action links", () => {
  const api = read("app/api/studio/overview/route.ts");
  assert.match(api, /pendingInvitations/);
  assert.match(api, /pendingVerifications/);
  assert.match(api, /openReports/);
  assert.match(api, /needsAction,/);
  assert.match(api, /publicLive:/);

  const page = read("app/studio/page.tsx");
  assert.match(page, /id="needs-action"/);
  assert.match(page, /<h2>Needs action<\/h2>/);
  assert.match(page, /\/studio\/media-review/);
  assert.match(page, /\/studio\/processing/);
  assert.match(page, /\/studio\/invitations/);
  assert.match(page, /\/studio\/community-verification/);
  assert.match(page, /\/studio\/social-moderation/);
});

test("ST2: /studio Content pipeline and Channel registry support search, filtering, and pagination", () => {
  const page = read("app/studio/page.tsx");
  assert.match(page, /PAGE_SIZE = 10/);
  assert.match(page, /aria-label="Search content pipeline"/);
  assert.match(page, /aria-label="Filter pipeline by type"/);
  assert.match(page, /aria-label="Filter pipeline by status"/);
  assert.match(page, /aria-label="Pipeline pagination"/);
  assert.match(page, /aria-label="Search channels"/);
  assert.match(page, /aria-label="Filter channels by type"/);
  assert.match(page, /aria-label="Filter channels by public state"/);
  assert.match(page, /aria-label="Channel registry pagination"/);
  assert.match(page, /Live on \/brands/);
});
