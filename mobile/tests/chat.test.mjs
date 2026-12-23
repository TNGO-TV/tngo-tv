import test from "node:test";
import assert from "node:assert/strict";
import { createChatTransport, parseMessageContacts } from "../src/messages-data.ts";
import { socialPathAllowed } from "../src/social-data.ts";

/* The chats themselves are tested in tests/chat-app.test.mjs, against the server. */
test("the app asks for chat only with the member's own token and hides nothing about failures", async () => {
  const sent = [];
  const transport = createChatTransport(
    async () => "token",
    async (url, init) => {
      sent.push([url, init]);
      return Response.json({ error: "CHAT_CLOCK" }, { status: 409 });
    },
  );
  await assert.rejects(transport.request({ signed: "x" }), { code: "CHAT_CLOCK" });
  const [[url, init]] = sent;
  assert.equal(url, "https://tngo.tv/api/social/chat");
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  assert.deepEqual(Object.keys(init.headers).sort(), ["Authorization", "Content-Type"]);
  assert.throws(() => createChatTransport(async () => "token", fetch, "https://elsewhere.example"));
  await assert.rejects(createChatTransport(async () => null, assert.fail).request(), {
    code: "AUTH_REQUIRED",
  });
  const slow = createChatTransport(
    async () => "token",
    (_url, { signal }) =>
      new Promise((_done, fail) => signal.addEventListener("abort", () => fail(signal.reason))),
  );
  const waiting = slow.request();
  await new Promise(setImmediate);
  slow.clear();
  await assert.rejects(waiting, { code: "CHAT_UNAVAILABLE" });

  assert.equal(socialPathAllowed("/api/social/messages", false, "GET"), true);
  for (const [path, write, method] of [
    ["/api/social/messages/peer", false, "GET"],
    ["/api/social/messages/peer", true, "POST"],
    ["/api/social/messages?accountUserId=another", false, "GET"],
    ["/api/social/chat", true, "POST"],
  ])
    assert.equal(socialPathAllowed(path, write, method), false, path);
  const peer = { id: "peer", name: "Name", type: "viewer" };
  assert.deepEqual(parseMessageContacts({ contacts: [{ ...peer, verified: 1 }] }), [peer]);
  for (const contacts of [[peer, peer], [{ ...peer, type: "owner" }], null])
    assert.throws(() => parseMessageContacts({ contacts }));
});
