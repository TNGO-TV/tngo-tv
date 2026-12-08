import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("the site header keeps the wordmark at every width and small spaces use the G mark", async () => {
  const [header, tv, partner] = await Promise.all([
    read("../app/site-header.tsx"),
    read("../app/tv/page.tsx"),
    read("../app/homepage-partner-slot.tsx"),
  ]);
  assert.match(header, /src="\/branding\/tngo-white-380\.webp"/);
  assert.match(header, /alt="TNGO"/);
  // /tv draws its approved frame (360:2356 family), whose header carries the wordmark.
  assert.match(tv, /figma-layouts\/data\/tv\.json/);
  assert.match(partner, /className="partnerHouseMark" src="\/branding\/tngo-icon\.png"/);
});
