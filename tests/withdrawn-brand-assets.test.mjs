import assert from "node:assert/strict";
import { access, readdir } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("the release has no packaged brand catalogue or brand image directory", async () => {
  const { launchManufacturerChannels } = await load("lib/domain/manufacturer-channels.ts");
  assert.deepEqual(launchManufacturerChannels, []);
  assert.equal((await readdir(new URL("../public/", import.meta.url))).includes("brands"), false);
  await access(new URL("../app/brands/[slug]/page.tsx", import.meta.url));
});
