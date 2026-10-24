import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("small spaces use the G mark and wide headers keep the wordmark", async () => {
  const [header, broadcast, tv, footer, partner] = await Promise.all([
    read("../app/site-header.tsx"),
    read("../app/broadcast.css"),
    read("../app/tv/page.tsx"),
    read("../app/editorial/public-shell.tsx"),
    read("../app/homepage-partner-slot.tsx"),
  ]);
  assert.match(header, /className="siteBrandWordmark" src="\/branding\/tngo-white\.png"/);
  assert.match(header, /className="siteBrandMark" src="\/branding\/tngo-icon\.png"/);
  assert.match(broadcast, /max-width:900px\)\{\s*\.siteHeader \.siteBrand\{width:40px/);
  assert.match(broadcast, /\.siteBrandWordmark\{display:none\}/);
  assert.match(broadcast, /\.siteBrandMark\{display:block/);
  assert.match(tv, /className="tvBrand"[\s\S]*src="\/branding\/tngo-white\.png"/);
  assert.match(tv, /className="cardMark" src="\/branding\/tngo-icon\.png"/);
  assert.match(footer, /className="edWordmark"[\s\S]*src="\/branding\/tngo-white\.png"/);
  assert.match(partner, /className="partnerHouseMark" src="\/branding\/tngo-icon\.png"/);
});
