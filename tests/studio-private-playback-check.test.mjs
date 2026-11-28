import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

test("only the signed-in owner can retrieve the private playback master", async () => {
  const master = JSON.parse(await readFile("lib/server/studio-playback-master.json", "utf8"));
  const bytes = Buffer.from(master, "base64");
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    "852191575825a46425b15a3a3ed24947968a640f2b4ef173df67b50a5713c678",
  );
  let user = null,
    owner = false,
    reads = 0;
  const apiError = (code, message, status) => Response.json({ code, message }, { status });
  const { GET, POST } = await load("app/api/studio/playback-test/route.ts", {
    getCustomerContext: () => ({ user }),
    requireStudioOwner: async () => ({
      response: owner ? null : apiError("FORBIDDEN", "Forbidden", 403),
    }),
    apiError,
    master,
    getMediaBucket: () => ({
      get: async (key) => {
        reads++;
        assert.equal(key, "tngo/private-checks/owner/playback-v2.mp4");
        return { body: bytes, size: bytes.length };
      },
    }),
  });
  const request = new Request("https://tngo.tv/api/studio/playback-test");
  for (const handler of [GET, POST]) assert.equal((await handler(request)).status, 401);
  user = { accountUserId: "owner" };
  for (const handler of [GET, POST]) assert.equal((await handler(request)).status, 403);
  assert.equal(reads, 0);
  owner = true;
  const response = await GET(request);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
});
