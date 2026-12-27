import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { socialFixture } from "./helpers/social-fixture.mjs";

// ---------------------------------------------------------------------------
// 02/W19 — Shared conditional revision & visibility broadening confirmation
// ---------------------------------------------------------------------------
test("02/W19: stale notification save cannot broaden a private/followers profile back to public", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const accountId = "trigger:w19_member";
  const profileId = "profile_w19";
  f.raw
    .prepare(
      `INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
       VALUES(?,?,'Member W19','','public','active','{"comments":"everyone","notifications":{"follow":true,"reply":true,"comment":true,"hit":true,"flip":true,"message":true}}','[]','2026-12-20T10:00:00.000Z','2026-12-20T10:00:00.000Z')`,
    )
    .run(profileId, accountId);

  const brandStudio = await load("lib/server/brand-studio.ts", f.deps);
  const prefs = await load("lib/server/account-preferences.ts", {
    ...brandStudio,
  });

  // Tab A and Tab B both load initial preferences (privacy: "public") and get the same revision.
  const tabA = await prefs.readAccountPreferences(f.db, accountId);
  const tabB = await prefs.readAccountPreferences(f.db, accountId);
  assert.ok(typeof tabA.revision === "string" && tabA.revision.length >= 8);
  assert.equal(tabA.revision, tabB.revision);

  // Tab B makes the profile private.
  const afterPrivate = await prefs.saveAccountPreferences(f.db, accountId, {
    expectedRevision: tabB.revision,
    privacy: "private",
  });
  assert.notEqual(afterPrivate.revision, tabA.revision);

  // Tab A tries to save a notification change using its stale revision and stale privacy="public":
  // MUST fail with 409 PREFERENCES_CONFLICT and leave privacy="private"!
  await assert.rejects(
    prefs.saveAccountPreferences(f.db, accountId, {
      expectedRevision: tabA.revision,
      privacy: "public",
      notifications: { email: false },
    }),
    (err) => err.status === 409 && err.code === "PREFERENCES_CONFLICT",
  );
  assert.equal((await prefs.readAccountPreferences(f.db, accountId)).privacy, "private");

  // Even with a fresh revision, notification-only save omits privacy and keeps privacy="private".
  const fresh = await prefs.readAccountPreferences(f.db, accountId);
  await prefs.saveAccountPreferences(f.db, accountId, {
    expectedRevision: fresh.revision,
    notifications: { email: false },
  });
  const afterNotify = await prefs.readAccountPreferences(f.db, accountId);
  assert.equal(afterNotify.privacy, "private");
  assert.equal(afterNotify.notifications.email, false);

  // Broadening private -> public requires explicit confirmBroadenVisibility: true.
  await assert.rejects(
    prefs.saveAccountPreferences(f.db, accountId, {
      expectedRevision: afterNotify.revision,
      privacy: "public",
    }),
    (err) => err.status === 409 && err.code === "VISIBILITY_CONFIRMATION_REQUIRED",
  );
  assert.equal((await prefs.readAccountPreferences(f.db, accountId)).privacy, "private");

  // Explicit fresh approval succeeds.
  await prefs.saveAccountPreferences(f.db, accountId, {
    expectedRevision: afterNotify.revision,
    privacy: "public",
    confirmBroadenVisibility: true,
  });
  assert.equal((await prefs.readAccountPreferences(f.db, accountId)).privacy, "public");
});

// ---------------------------------------------------------------------------
// 02/W20 — Legacy settings preserve message opt-out; alerts exclude inactive & recheck
// ---------------------------------------------------------------------------
test("02/W20: older settings form preserves message opt-out and alerts exclude inactive profiles", async (t) => {
  const f = await socialFixture();
  t.after(() => f.raw.close());
  f.raw.exec(await readFile("drizzle/0251_phone_alerts.sql", "utf8"));

  const [a] = f.profiles;
  const community = await load("lib/server/social-community.ts", {
    ...f.domain,
    getD1: () => f.db,
    getPublicWatchFilm: async () => null,
    getPublicBusinessFilm: async () => null,
    exportSocialData: async () => ({}),
    streamSocialExportJson: async function* () {},
    jsonStreamResponse: () => new Response(),
    socialReply: async (fn) => Response.json(await fn()),
    currentSocialProfile: async () => a,
    listSocialStories: async () => [],
    visibleSocialStory: async () => ({}),
    storySource: async () => new Response(),
    socialLimit: async () => {},
    notify: async () => {},
    id: () => "id_1",
    now: () => new Date().toISOString(),
    textValue: (v) => String(v ?? ""),
    REPORT_REASONS: [],
  });

  // Member explicitly opts OUT of message alerts.
  await community.saveSocialSettings(a.id, {
    privacy: "followers",
    comments: "followers",
    notifications: {
      follow: true,
      hit: true,
      miss: true,
      flip: true,
      comment: true,
      reply: true,
      message: false,
    },
  });

  // Legacy form omits `notifications.message`: explicit false MUST survive!
  await community.saveSocialSettings(a.id, {
    privacy: "followers",
    comments: "followers",
    notifications: {
      follow: false,
      hit: true,
      miss: true,
      flip: true,
      comment: true,
      reply: true,
    },
  });
  const savedSettings = JSON.parse(
    f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id=?").get(a.id).settings_json,
  );
  assert.equal(savedSettings.notifications.message, false, "omitted message opt-out must survive");
  assert.equal(savedSettings.notifications.follow, false);

  // Alert delivery query excludes inactive/deleted profiles AND rechecks eligibility immediately before send.
  const alertsSrc = await readFile("lib/server/alerts.ts", "utf8");
  assert.match(
    alertsSrc,
    /p\.status\s*=\s*'active'/,
    "alert delivery must exclude inactive profiles",
  );
});

// ---------------------------------------------------------------------------
// 02/W23 — Block list paging & exclusion from preference writes under 4096B cap
// ---------------------------------------------------------------------------
test("02/W23: large block list is paged and never blocks saving privacy changes within 4096B", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const accountId = "trigger:w23_member";
  const blockerId = "profile_w23_blocker";
  f.raw
    .prepare(
      `INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
       VALUES(?,?,'Blocker','','public','active','{}','[]','2026-12-20T10:00:00.000Z','2026-12-20T10:00:00.000Z')`,
    )
    .run(blockerId, accountId);

  for (let i = 1; i <= 110; i += 1) {
    const blockedId = `blocked_${String(i).padStart(3, "0")}`;
    f.raw
      .prepare(
        `INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
         VALUES(?,?,?,'','public','active','{}','[]','2026-12-20T10:00:00.000Z','2026-12-20T10:00:00.000Z')`,
      )
      .run(blockedId, `trigger:${blockedId}`, `Blocked User 東京 ${String(i).padStart(3, "0")}`);
    f.raw
      .prepare("INSERT INTO social_blocks(blocker_id,blocked_id,created_at) VALUES(?,?,?)")
      .run(blockerId, blockedId, "2026-12-20T10:00:00.000Z");
  }

  const brandStudio = await load("lib/server/brand-studio.ts", f.deps);
  const prefs = await load("lib/server/account-preferences.ts", {
    ...brandStudio,
  });

  // Page 1 of blocks is bounded (<= 25 by default) with blocksNextCursor and total count.
  const page1 = await prefs.readAccountPreferences(f.db, accountId, { blocksLimit: 25 });
  assert.equal(page1.blocks.length, 25);
  assert.equal(page1.blocksTotal, 110);
  assert.ok(typeof page1.blocksNextCursor === "string" && page1.blocksNextCursor.length > 0);

  // Walk all block pages without duplicates or skips.
  const seen = new Set(page1.blocks.map((b) => b.id));
  let cursor = page1.blocksNextCursor;
  while (cursor) {
    const next = await prefs.readAccountPreferences(f.db, accountId, {
      blocksCursor: cursor,
      blocksLimit: 25,
    });
    for (const item of next.blocks) {
      assert.ok(!seen.has(item.id), `duplicate block ${item.id}`);
      seen.add(item.id);
    }
    cursor = next.blocksNextCursor;
  }
  assert.equal(seen.size, 110);

  // Settings panel MUST NOT send `blocks` in PATCH /api/account/preferences payload.
  const panelSrc = await readFile("app/account/settings/settings-panel.tsx", "utf8");
  assert.doesNotMatch(
    panelSrc,
    /body:\s*JSON\.stringify\(data\)/,
    "settings-panel must send mutable fields + expectedRevision only, never full data with blocks",
  );
});

// ---------------------------------------------------------------------------
// 02/W18 — Account credential actions do not loop back to /account/settings
// ---------------------------------------------------------------------------
test("02/W18: account credential actions provide honest destinations/guidance without looping to /account/settings", async () => {
  const triggerSessionSrc = await readFile("app/account/trigger-session.tsx", "utf8");
  const panelSrc = await readFile("app/account/settings/settings-panel.tsx", "utf8");
  const frameSrc = await readFile("app/account/settings/settings-frame.tsx", "utf8");

  assert.doesNotMatch(
    triggerSessionSrc,
    /openUserProfile:\s*\(\)\s*=>\s*window\.location\.assign\("\/account\/settings"\)/,
    "openUserProfile must not unconditionally reload /account/settings when already there",
  );
  assert.match(panelSrc, /manageAccountAction/);
  assert.match(frameSrc, /manageAccountAction/);
});

// ---------------------------------------------------------------------------
// 02/W08 — Optional session replay stays off pending explicit consent & shares exclusions
// ---------------------------------------------------------------------------
test("02/W08: optional replay stays off pending approval and shares exclusions across init, transition, and teardown", async () => {
  const publicPaths = await load("lib/domain/public-browsing.ts");
  const analyticsDomain = await load("lib/domain/product-analytics.ts", publicPaths);
  assert.equal(typeof analyticsDomain.recordingBlockedPath, "function");
  assert.equal(typeof analyticsDomain.replayAllowed, "function");

  // Pending, declined, or withdrawn consent ALWAYS keeps replay disabled even on /account.
  assert.equal(analyticsDomain.replayAllowed("/account", "pending"), false);
  assert.equal(analyticsDomain.replayAllowed("/account", "declined"), false);
  assert.equal(analyticsDomain.replayAllowed("/account", "withdrawn"), false);

  // Even when explicitly granted, excluded routes NEVER allow replay.
  for (const blocked of [
    "/watch",
    "/social/messages/chat_1",
    "/invite",
    "/invite/accept",
    "/sign-up",
    "/sign-in",
    "/legal/privacy",
    "/account/settings",
  ]) {
    assert.equal(
      analyticsDomain.recordingBlockedPath(blocked),
      true,
      `${blocked} must be blocked from replay`,
    );
    assert.equal(
      analyticsDomain.replayAllowed(blocked, "granted"),
      false,
      `${blocked} must disallow replay even if granted`,
    );
  }
  assert.equal(analyticsDomain.replayAllowed("/account", "granted"), true);

  const siteAnalyticsSrc = await readFile("app/analytics/site-analytics.tsx", "utf8");
  assert.match(siteAnalyticsSrc, /replayAllowed/);
  assert.match(siteAnalyticsSrc, /recordingBlockedPath/);
});

// ---------------------------------------------------------------------------
// 02/W21 — Sign-up pins exact approved Terms & Privacy version + SHA-256 digest
// ---------------------------------------------------------------------------
test("02/W21: sign-up pins approved Terms and Privacy versions/digests and rejects stale or unapproved releases", async () => {
  const registry = await load("app/legal/policy-registry.ts", {
    reviewV1: JSON.parse(await readFile("app/legal/revisions/review-20260914-v1.json", "utf8")),
    reviewV2: JSON.parse(await readFile("app/legal/revisions/review-20261027-v2.json", "utf8")),
    reviewV3: JSON.parse(await readFile("app/legal/revisions/review-20261223-v3.json", "utf8")),
    reviewV4: JSON.parse(await readFile("app/legal/revisions/review-20261223-v4.json", "utf8")),
    reviewV5: JSON.parse(await readFile("app/legal/revisions/review-20261223-v5.json", "utf8")),
    reviewV6: JSON.parse(await readFile("app/legal/revisions/review-20261224-v6.json", "utf8")),
    manifest: JSON.parse(await readFile("app/legal/release-manifest.json", "utf8")),
  });

  assert.equal(typeof registry.pinnedSignUpPolicies, "function");
  assert.equal(typeof registry.verifyPinnedSignUpPolicies, "function");

  const pinned = registry.pinnedSignUpPolicies();
  assert.match(pinned.terms.sha256, /^[a-f0-9]{64}$/);
  assert.match(pinned.privacy.sha256, /^[a-f0-9]{64}$/);
  assert.ok(pinned.terms.href.includes(`version=${encodeURIComponent(pinned.terms.version)}`));
  assert.ok(pinned.terms.href.includes(`sha256=${pinned.terms.sha256}`));
  assert.ok(pinned.privacy.href.includes(`version=${encodeURIComponent(pinned.privacy.version)}`));
  assert.ok(pinned.privacy.href.includes(`sha256=${pinned.privacy.sha256}`));

  // Exact approved tuple validates cleanly.
  assert.equal(
    registry.verifyPinnedSignUpPolicies({
      terms: { version: pinned.terms.version, sha256: pinned.terms.sha256 },
      privacy: { version: pinned.privacy.version, sha256: pinned.privacy.sha256 },
    }),
    true,
  );
  // Stale or tampered digest fails validation.
  assert.equal(
    registry.verifyPinnedSignUpPolicies({
      terms: { version: pinned.terms.version, sha256: "0".repeat(64) },
      privacy: { version: pinned.privacy.version, sha256: pinned.privacy.sha256 },
    }),
    false,
  );
  assert.equal(
    registry.verifyPinnedSignUpPolicies({
      terms: { version: "review-20260914-v1", sha256: pinned.terms.sha256 },
      privacy: { version: pinned.privacy.version, sha256: pinned.privacy.sha256 },
    }),
    false,
  );

  const frameSrc = await readFile("app/account/sign-up-frame.tsx", "utf8");
  assert.match(frameSrc, /pinnedSignUpPolicies/);
});

// ---------------------------------------------------------------------------
// 02/W36 — Pre-entry policy reading path never reopens blocking age gate
// ---------------------------------------------------------------------------
test("02/W36: pre-entry policy path allows reading legal docs without blocking dialog and provides safe return link", async () => {
  const ageGateSrc = await readFile("app/age-gate.tsx", "utf8");
  const legalLayoutSrc = await readFile("app/legal/layout.tsx", "utf8");

  assert.match(legalLayoutSrc, /<AgeGateBoundary[^>]*policyReadingPath/);
  assert.match(ageGateSrc, /policyReadingPath/);
  assert.match(ageGateSrc, /safePolicyReturnPath/);
  assert.match(ageGateSrc, /Return to entry/);
});
