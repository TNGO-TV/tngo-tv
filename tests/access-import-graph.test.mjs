import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

test("the transitive access graph excludes payment code and the Workers runtime", async () => {
  const { metafile } = await build({
    entryPoints: ["lib/server/access.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    metafile: true,
    treeShaking: false,
    external: ["cloudflare:workers"],
  });
  const inputs = Object.keys(metafile.inputs);
  assert.ok(inputs.includes("lib/server/membership-state.ts"));
  for (const [source, { imports }] of Object.entries(metafile.inputs)) {
    assert.doesNotMatch(source, /(?:^|\/)stripe-academy\.ts$/);
    for (const dependency of imports) {
      assert.notEqual(dependency.path, "cloudflare:workers", source);
    }
  }
});
