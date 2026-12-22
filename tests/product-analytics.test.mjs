import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  ANALYTICS_FUNNELS,
  flaresRollout,
  publicAnalyticsConfig,
  sanitizeAnalyticsProperties,
  dropClickText,
} from "../lib/domain/product-analytics.ts";

test("analytics stays off until a project key is configured, and the host is the US cloud", () => {
  assert.deepEqual(publicAnalyticsConfig({}), { enabled: false });
  assert.deepEqual(publicAnalyticsConfig({ POSTHOG_PROJECT_KEY: "phx_personalkey" }), {
    enabled: false,
  });
  const config = publicAnalyticsConfig({ POSTHOG_PROJECT_KEY: "phc_publicproject" });
  assert.equal(config.enabled, true);
  if (config.enabled) {
    assert.equal(config.host, "https://us.i.posthog.com");
    assert.equal(config.environment, "live");
    assert.equal(config.projectKey, "phc_publicproject");
  }
});

test("analytics properties drop names, emails and secrets", () => {
  assert.deepEqual(
    sanitizeAnalyticsProperties({
      brand_slug: "hardy-rifles",
      film_id: "official_media_film",
      email: "person@example.com",
      name: "Zenas",
      token: "secret",
      note: "person@example.com",
      comment: "x".repeat(200),
    }),
    { brand_slug: "hardy-rifles", film_id: "official_media_film" },
  );
});

test("the website and the app ask PostHog to mask inputs and stay anonymous", async () => {
  const [site, app, phone, layout] = await Promise.all([
    readFile(new URL("../app/analytics/site-analytics.tsx", import.meta.url), "utf8"),
    readFile(new URL("../mobile/src/analytics.ts", import.meta.url), "utf8"),
    readFile(new URL("../mobile/src/App.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(site, /maskAllInputs: true/);
  assert.match(site, /person_profiles: "never"/);
  assert.match(site, /api_host: POSTHOG_US_HOST/);
  assert.match(site, /ui_host: "https:\/\/us\.posthog\.com"/);
  assert.match(site, /ACCOUNT_TEXT_MASK/);
  assert.match(site, /dropClickText/);
  assert.match(site, /capture_copied_text: false/);
  assert.doesNotMatch(site + app, /eu\.i\.posthog\.com|eu\.posthog\.com/);
  assert.doesNotMatch(site, /posthog\.identify/);
  assert.match(app, /maskAllTextInputs: true/);
  assert.match(app, /host: POSTHOG_US_HOST/);
  assert.match(app, /dropClickText/);
  assert.match(phone, /PostHogSurveyProvider/);
  assert.match(phone, /<PostHogMaskView[^>]*>\s*<MessagesScreen/);
  // Sheets open in a window of their own, outside that mask. Each needs its own.
  const messages = await readFile(
    new URL("../mobile/src/messages-screen.tsx", import.meta.url),
    "utf8",
  );
  const sheets = messages.match(/<Modal\b[\s\S]*?<\/Modal>/g);
  assert.ok(sheets.length);
  for (const sheet of sheets)
    assert.match(sheet, /^<Modal[^>]*>\s*(?:\{\/\*.*?\*\/\}\s*)?<PostHogMaskView/);
  assert.match(layout, /<SiteAnalytics \/>/);
  const domain = await readFile(
    new URL("../lib/domain/product-analytics.ts", import.meta.url),
    "utf8",
  );
  assert.match(domain, /flares-\$\{brandSlug\}/);
  assert.deepEqual(
    ANALYTICS_FUNNELS.map((funnel) => funnel.id),
    ["watch", "sign_up", "flares"],
  );
  assert.equal(
    flaresRollout(() => undefined, "pof-usa"),
    null,
  );
  assert.equal(
    flaresRollout((key) => (key === "flares" ? false : undefined), "pof-usa"),
    false,
  );
  assert.equal(
    flaresRollout((key) => (key === "flares-pof-usa" ? true : false), "pof-usa"),
    true,
  );
  const properties = {
    $el_text: "Zenas",
    $selected_content: "person@example.com",
    brand_slug: "pof-usa",
    $elements: [{ text: "Zenas" }],
  };
  dropClickText(properties);
  assert.equal(properties.$el_text, undefined);
  assert.equal(properties.$selected_content, undefined);
  assert.equal(properties.$elements[0].text, undefined);
  assert.equal(properties.brand_slug, "pof-usa");
});
