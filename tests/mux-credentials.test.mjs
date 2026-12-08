import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("pasted Mux keys lose quotes and stray whitespace, and their shape is reported without values", async () => {
  const { cleanMuxCredential, muxCredentialShape } = await load("lib/server/mux-credentials.ts");
  const id = "0f8b5c1e-3a2d-4c6b-9e7f-1a2b3c4d5e6f";
  assert.equal(cleanMuxCredential(` "${id}"\n`), id);
  assert.equal(cleanMuxCredential(`'abc+/=='`), "abc+/==");
  assert.equal(cleanMuxCredential(undefined), undefined);
  const shape = muxCredentialShape(`"${id}"`, "c2VjcmV0c2VjcmV0c2VjcmV0\n");
  assert.equal(shape.idLooksLikeTokenId, true);
  assert.equal(shape.hadSurroundingSpaceOrQuotes, true);
  assert.equal(shape.looksSwapped, false);
  assert.ok(!JSON.stringify(shape).includes(id));
  assert.equal(muxCredentialShape("c2VjcmV0", id).looksSwapped, true);
});
