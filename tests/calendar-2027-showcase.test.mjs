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

test("CalendarShowcase groups events under one organization logo, labels the invite form, and sizes Shot Bonus cleanly", () => {
  const tsx = fs.readFileSync(path.join(root, "app/calendar/calendar-showcase.tsx"), "utf8");
  const css = fs.readFileSync(path.join(root, "app/calendar/calendar-showcase.css"), "utf8");

  assert.match(tsx, /function OrganizerScheduleGroup/);
  assert.match(tsx, /className="calShow-orgGroup"/);
  assert.match(tsx, /className="calShow-orgLogoFrame"/);
  assert.match(tsx, /className="calShow-fixtureRow"/);
  assert.match(tsx, /htmlFor="calShow-org-email"/);
  assert.match(tsx, /className="calShow-label"/);
  assert.match(css, /\.calShow-sponsorLogo[\s\S]*height:\s*44px/);
  assert.match(css, /\.calShow-input[\s\S]*font-size:\s*16px/);
  assert.match(tsx, /SANCTIONING BODIES &amp; SERIES/);
  assert.match(css, /@keyframes calShowMarquee/);
  assert.match(css, /mask-image:\s*linear-gradient/);
  assert.match(css, /animation-play-state:\s*paused/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.calShow-marqueeItem[\s\S]*border:\s*0;[\s\S]*background:\s*transparent;/);
});
