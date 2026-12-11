import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const root = path.resolve(import.meta.dirname, "..");

test("2027 Event Calendar assets, Shot Bonus sponsor, and Jan-Feb 2027 schedule are complete", async () => {
  const mod = await loadD1Module("lib/domain/calendar-2027.ts");

  assert.equal(mod.SHOT_BONUS_SPONSOR.name, "Shot Bonus");
  assert.ok(
    fs.existsSync(path.join(root, "public", mod.SHOT_BONUS_SPONSOR.logo)),
    "Shot Bonus sponsor logo exists in public/",
  );

  assert.equal(mod.CALENDAR_ORGANIZER_LOGOS.length, 10);
  for (const org of mod.CALENDAR_ORGANIZER_LOGOS) {
    assert.ok(
      fs.existsSync(path.join(root, "public", org.logo)),
      `Organizer logo exists: ${org.logo}`,
    );
    assert.match(org.url, /^https:\/\//);
  }

  assert.equal(mod.BETA_JAN_FEB_2027_EVENTS.length, 25);
  for (const ev of mod.BETA_JAN_FEB_2027_EVENTS) {
    assert.ok(
      ev.month === "2027-01" || ev.month === "2027-02",
      `BETA event is in Jan/Feb 2027: ${ev.id}`,
    );
    assert.ok(fs.existsSync(path.join(root, "public", ev.logo)), `Event logo exists: ${ev.logo}`);
    assert.match(ev.organizerUrl, /^https:\/\//);
    assert.match(ev.mapsUrl, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
  }
});
