import test from "node:test";
import assert from "node:assert/strict";
import { invitationWebURL } from "../src/invite-url.ts";

test("the final app scheme opens only canonical fragment-bound invitation links", () => {
  const token = "a".repeat(43);
  assert.equal(
    invitationWebURL("tngo://invite#invite=" + token),
    "https://tngo.tv/invite#invite=" + token,
  );
  assert.equal(invitationWebURL("tngo://invite?role=owner#invite=" + token), null);
});
