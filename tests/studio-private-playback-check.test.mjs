import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("only the signed-in owner can retrieve the private playback master", async (t) => {
  const fixture = await studiosFixture();
  t.after(() => fixture.close());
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
  const oldKey = "tngo/system-tests/v1/tngo-system-test.mp4";
  const newKey = "tngo/private-checks/owner/playback-v2.mp4";
  const objects = new Map([[oldKey, bytes]]);
  const { GET, POST } = await load("app/api/studio/playback-test/route.ts", {
    ...fixture.deps,
    requireStudioOwner: async (request, options) => {
      if (request.method === "POST") assert.equal(options.sameOrigin, true);
      return !user
        ? { response: apiError("AUTHENTICATION_REQUIRED", "Sign in required.", 401) }
        : owner
          ? fixture.auth
          : { response: apiError("FORBIDDEN", "Forbidden", 403) };
    },
    apiError,
    master,
    getMediaBucket: () => ({
      put: async (key, value) => objects.set(key, Buffer.from(value)),
      delete: async (key) => objects.delete(key),
      get: async (key) => {
        reads++;
        assert.equal(key, newKey);
        const object = objects.get(key);
        return object && { body: object, size: object.length };
      },
    }),
  });
  const request = new Request("https://tngo.tv/api/studio/playback-test");
  const install = () =>
    POST(new Request(request, { method: "POST", headers: { origin: "https://tngo.tv" } }));
  assert.equal((await GET(request)).status, 401);
  assert.equal((await install()).status, 401);
  user = { accountUserId: "owner" };
  assert.equal((await GET(request)).status, 403);
  assert.equal((await install()).status, 403);
  assert.deepEqual([...objects.keys()], [oldKey]);
  assert.equal(reads, 0);
  owner = true;
  assert.equal((await install()).status, 201);
  assert.deepEqual([...objects.keys()], [newKey]);
  assert.equal((await install()).status, 201);
  const response = await GET(request);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
});
