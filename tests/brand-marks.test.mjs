import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("the site header keeps the wordmark at every width and small spaces use the G mark", async () => {
  const [header, partner] = await Promise.all([
    read("../app/site-header.tsx"),
    read("../app/homepage-partner-slot.tsx"),
  ]);
  assert.match(header, /src="\/branding\/tngo-white-380\.webp"/);
  assert.match(header, /alt="TNGO"/);
  assert.match(partner, /className="partnerHouseMark"\s+src="\/branding\/tngo-icon\.png"/);
});
