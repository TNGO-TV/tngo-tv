import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { mediaShape, visibleHomeMedia } from "../lib/domain/home-editorial.ts";

test("live-broadcast-trailer and channel-social slots use 16:9 ratio and pass visibleHomeMedia", () => {
  assert.equal(mediaShape("live-broadcast-trailer"), 16 / 9);
  assert.equal(mediaShape("channel-social"), 16 / 9);

  const visible = visibleHomeMedia([
    {
      slot: "live-broadcast-trailer",
      muxPlaybackId: null,
      image: "/homepage/live-broadcast-trailer.mp4",
      width: 1920,
      height: 1080,
      title: "TNGO Live Broadcasts Trailer",
      alt: "TNGO Live Broadcasts Trailer",
      href: "",
      published: 1,
    },
    {
      slot: "channel-social",
      muxPlaybackId: null,
      image: "/homepage/channel-social.mp4",
      width: 1920,
      height: 1080,
      title: "TNGO Social + TV Interaction",
      alt: "TNGO Social + TV Interaction",
      href: "",
      published: 1,
    },
  ]);

  assert.equal(visible.length, 2);
  assert.equal(visible[0].slot, "live-broadcast-trailer");
  assert.equal(visible[1].slot, "channel-social");
});

test("live-broadcast-trailer is wired into Studio slots API, Homepage, and /shooting-sports with zero cropping and below-stage sound bar", () => {
  const root = process.cwd();
  const slotsRoute = fs.readFileSync(
    path.join(root, "app/api/studio/homepage/slots/route.ts"),
    "utf8",
  );
  const slotsPanel = fs.readFileSync(
    path.join(root, "app/studio/homepage/homepage-slots-panel.tsx"),
    "utf8",
  );
  const homeView = fs.readFileSync(path.join(root, "app/homepage-view.tsx"), "utf8");
  const shootingSports = fs.readFileSync(path.join(root, "app/shooting-sports/page.tsx"), "utf8");
  const trailerTsx = fs.readFileSync(
    path.join(root, "app/homepage/live-broadcast-trailer.tsx"),
    "utf8",
  );
  const trailerCss = fs.readFileSync(
    path.join(root, "app/homepage/live-broadcast-trailer.css"),
    "utf8",
  );
  const homeCss = fs.readFileSync(path.join(root, "app/homepage/home-redesign.css"), "utf8");

  assert.match(slotsRoute, /"live-broadcast-trailer"/);
  assert.match(slotsPanel, /slot:\s*"live-broadcast-trailer"/);
  assert.match(slotsPanel, /fit:\s*"contain"/);
  assert.match(homeView, /<LiveBroadcastTrailer\b/);
  assert.match(shootingSports, /<LiveBroadcastTrailer\b/);
  assert.match(trailerCss, /object-fit:\s*contain/);

  // Sound toggle lives in a thin matte bar immediately below .lbt-stage, never overlaid on the 16:9 frame.
  const stageIdx = trailerTsx.indexOf('className="lbt-stage"');
  const barIdx = trailerTsx.indexOf('className="lbt-controlBar"');
  const soundBtnIdx = trailerTsx.indexOf('className="lbt-soundBtn"');
  assert.ok(stageIdx > 0 && barIdx > stageIdx && soundBtnIdx > barIdx);
  const soundBtnCss = trailerCss.match(/\.lbt-soundBtn\s*\{[^}]*\}/)?.[0] ?? "";
  assert.doesNotMatch(soundBtnCss, /position:\s*(?:absolute|fixed)/);

  // Pure matte broadcast surfaces only — zero AI sheen/gradients/glow.
  for (const css of [trailerCss, homeCss]) {
    assert.doesNotMatch(css, /radial-gradient|linear-gradient|background-clip:\s*text|text-shadow/);
  }

  assert.match(homeCss, /\.homeFlaresMedia\s*\{[^}]*object-fit:\s*contain/);
});

test("the broadcast section is plain type: no boxes, capitals, numbering or feed labels", () => {
  const root = process.cwd();
  const tsx = fs.readFileSync(path.join(root, "app/homepage/live-broadcast-trailer.tsx"), "utf8");
  const css = fs.readFileSync(path.join(root, "app/homepage/live-broadcast-trailer.css"), "utf8");
  assert.doesNotMatch(tsx, /TELEMETRY FEED|LIVE BROADCASTS ·|code: "0\d"/);
  assert.doesNotMatch(css, /text-transform:\s*uppercase|border:\s*1px/);
});
