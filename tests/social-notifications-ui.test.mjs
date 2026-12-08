import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

// Compare code, not formatting: whitespace dropped and double quotes read as single quotes.
const source = async () =>
  (await readFile(new URL("../app/social/community-screens.tsx", import.meta.url), "utf8"))
    .replace(/\s+/g, "")
    .replaceAll('"', "'");

test("Settings and Notifications expose Miss alongside Hit and Flip", async () => {
  const text = await source();
  assert.match(text, /\['miss','Misses'\]/);
  assert.equal(
    (text.match(/\['miss','Misses'\]/g) || []).length,
    2,
    "Miss appears in settings toggles and notification tabs",
  );
  assert.match(text, /\['hit','Hits'\].*\['miss','Misses'\].*\['flip','Flips'\]/s);
});

test("Story comment notifications open the Story comments route; Story reactions open the Story", async () => {
  const text = await source();
  const start = text.indexOf("exportfunctionNotificationsScreen");
  const end = text.indexOf("functionClerkSecurity", start);
  const body = text.slice(start, end);
  assert.match(
    body,
    /\['comment','reply'\]\.includes\(n\.kind\)\?'\/social\/comments\/'\+n\.target_id\+\(n\.target_type==='story'\?'\/story':''\)/,
  );
  assert.match(body, /n\.target_type==='story'\?'\/social\/stories\/'\+n\.target_id/);
  const commentIdx = body.indexOf("['comment','reply'].includes(n.kind)");
  const storyIdx = body.indexOf("n.target_type==='story'?'/social/stories/'");
  assert.ok(
    commentIdx > -1 && storyIdx > commentIdx,
    "comment/reply routing must precede generic Story reaction routing",
  );
});
