import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

async function sourceFiles(dir) {
  const files = [];
  for (const entry of await readdir(new URL("../" + dir + "/", import.meta.url), {
    withFileTypes: true,
    recursive: true,
  })) {
    if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name))
      files.push(entry.parentPath + "/" + entry.name);
  }
  return files;
}

test("TNGO is one host: no section subdomains, host routing or link rewriting", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /HTMLRewriter|sectionRequest|sectionDocument|site-origin/);
  const headers = await readFile(new URL("../worker/security-headers.ts", import.meta.url), "utf8");
  assert.doesNotMatch(headers, /publicSectionLink|a\[href/);
  const clerk = await readFile(
    new URL("../lib/server/customer-authentication.ts", import.meta.url),
    "utf8",
  );
  assert.match(
    clerk,
    /const CUSTOMER_ORIGINS = \["https:\/\/tngo\.tv", "https:\/\/shop\.tngo\.tv"\];/,
  );
  // Video code is outside this check: Stream playback origins go with the Stream removal.
  for (const dir of ["app", "worker", "lib/domain", "lib/auth"]) {
    for (const file of await sourceFiles(dir)) {
      const source = await readFile(file, "utf8");
      assert.doesNotMatch(source, /(?:academy|brands|creators|studio)\.tngo\.tv/, file);
    }
  }
});

test("retired manufacturer routes have no worker redirect aliases", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /legacyWebsiteRedirect|manufacturers.*redirect/i);
});
