import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import {
  contentCheckLabel,
  contentCheckState,
  isContentCheckOutcome,
  storedReviewStatus,
} from "../lib/domain/content-check.ts";

test("the content check has two outcomes: cleared or removed as illegal", () => {
  assert.equal(isContentCheckOutcome("cleared"), true);
  assert.equal(isContentCheckOutcome("removed"), true);
  for (const old of ["approved", "changes_requested", "approve", "request_changes", ""])
    assert.equal(isContentCheckOutcome(old), false, old);
  assert.equal(storedReviewStatus("cleared"), "approved");
  assert.equal(storedReviewStatus("removed"), "changes_requested");
  assert.equal(contentCheckState("approved"), "cleared");
  assert.equal(contentCheckState("changes_requested"), "removed");
  assert.equal(contentCheckState("pending"), "pending");
  assert.equal(contentCheckLabel("changes_requested"), "Removed as illegal");
  assert.equal(contentCheckLabel(null), "Awaiting check");
});

async function sources(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sources(file)));
    else if (/\.(tsx?)$/.test(entry.name)) out.push(file);
  }
  return out;
}

test("no editorial outcome is offered or shown anywhere: no 'changes requested'", async () => {
  const root = new URL("..", import.meta.url).pathname;
  const files = [
    ...(await sources(path.join(root, "app"))),
    ...(await sources(path.join(root, "lib"))),
  ];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    // Opli's pinned machine contract requires this one enum literal. It is never display copy.
    const copy =
      file === path.join(root, "lib/client/director-artifacts.ts")
        ? text.replace(/^  revise: "request_changes",$/m, "")
        : text;
    assert.doesNotMatch(copy, /changes requested|request changes|"request_changes"/i, file);
  }
  const operator = await readFile(
    path.join(root, "app/studio/media-review/upload-reviews.tsx"),
    "utf8",
  );
  assert.match(operator, /Remove as illegal/);
  assert.match(operator, /review\(item, "cleared"\)/);
  const mail = await readFile(path.join(root, "lib/server/studio-media-mail.ts"), "utf8");
  assert.match(mail, /removed because it is illegal/);
});
