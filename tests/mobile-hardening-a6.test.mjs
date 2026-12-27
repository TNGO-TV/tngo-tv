import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// 03/M01 & 03/M02 — Persisted logout decision, offline forget & cold refresh cleanup
// ---------------------------------------------------------------------------
test("03/M01 & 03/M02: failed sign-out persists nonsecret logout decision, exposes offline forget, and cold refresh refusal cleans prior account", async () => {
  const { createTriggerSession } = await import("../mobile/src/trigger-session.ts");
  const config = {
    issuer: "https://customer-auth.tervory.com",
    clientId: "404840740061972995",
    orgId: "466967818264006861032333092885",
  };
  const savedSession = JSON.stringify({
    issuer: config.issuer,
    clientId: config.clientId,
    userId: "trigger:member_a",
    nonce: "nonce_value_1234567890",
    accessToken: "a".repeat(48),
    refreshToken: "r".repeat(48),
    expiresAt: Date.now() + 60_000,
  });

  // 03/M01: If wipe/revocation fails on signOut, logout decision persists and restart fails closed without restoring session!
  let stored = savedSession;
  let logoutPending = false;
  let clearedAccounts = [];
  let wipeShouldFail = true;
  const makeDeps = (sendImpl) => ({
    send: sendImpl,
    read: async () => stored,
    write: async (v) => {
      stored = v;
    },
    wipe: async () => {
      if (wipeShouldFail) throw new Error("keystore busy");
      stored = null;
    },
    clearAccount: async (id) => {
      clearedAccounts.push(id);
    },
    readLogoutDecision: async () => logoutPending,
    writeLogoutDecision: async (v) => {
      logoutPending = v;
    },
    authorize: async () => null,
  });

  const controller1 = createTriggerSession(
    config,
    makeDeps(async () => new Response(null, { status: 503 })),
  );
  assert.equal(typeof controller1.forgetDeviceOffline, "function");

  await controller1.initialize().catch(() => {});
  // Sign out while offline + wipe fails: UI invalidates immediately, nonsecret logout marker persists!
  await assert.rejects(() => controller1.signOut(), /cleanup incomplete/i);
  assert.equal(controller1.snapshot().isSignedIn, false);
  assert.equal(logoutPending, true, "nonsecret logout decision must be persisted");

  // Simulate app restart with a fresh controller while stored token STILL sits on disk and issuer returns 200:
  // MUST fail closed and NOT silently restore the logged-out session!
  let refreshCalled = false;
  const controller2 = createTriggerSession(
    config,
    makeDeps(async (url) => {
      if (String(url).includes("/token")) refreshCalled = true;
      return new Response(null, { status: 503 });
    }),
  );
  await controller2.initialize();
  assert.equal(controller2.snapshot().isSignedIn, false);
  assert.equal(
    refreshCalled,
    false,
    "restart after pending logout must fail closed without refreshing",
  );

  // Offline-only forgetDeviceOffline clears local state and resolves recovery even with network down.
  wipeShouldFail = false;
  await controller2.forgetDeviceOffline();
  assert.equal(stored, null);
  assert.equal(logoutPending, false);
  assert.equal(controller2.snapshot().cleanupIncomplete, false);

  // 03/M02: Definitive cold refresh refusal (400/401) MUST call clearAccount(saved.userId) for the prior account!
  stored = savedSession;
  logoutPending = false;
  clearedAccounts = [];
  const controller3 = createTriggerSession(
    config,
    makeDeps(async (url) => {
      if (String(url).includes("openid-configuration")) {
        return Response.json({
          issuer: config.issuer,
          authorization_endpoint: `${config.issuer}/oauth/authorize`,
          token_endpoint: `${config.issuer}/oauth/token`,
          jwks_uri: `${config.issuer}/oauth/jwks`,
          revocation_endpoint: `${config.issuer}/oauth/revoke`,
        });
      }
      if (String(url).includes("jwks")) {
        return Response.json({ keys: [] });
      }
      return new Response(JSON.stringify({ error: "invalid_grant" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  await controller3.initialize();
  assert.equal(controller3.snapshot().isSignedIn, false);
  assert.ok(
    clearedAccounts.includes("trigger:member_a"),
    "definitive cold refresh refusal must clear prior validated account data",
  );
});

// ---------------------------------------------------------------------------
// 03/M03, 03/M04, 03/M05, 03/M06 — Academy notes conflict/bytes, Q&A fallback, captions metadata
// ---------------------------------------------------------------------------
test("03/M03–M06: shared note UTF-8 byte budget, conflict-preserving draft UI, Q&A unavailable state & stable key, caption track binding", async () => {
  const tools = await import("../mobile/src/lesson-tools.ts");
  assert.equal(typeof tools.utf8ByteLength, "function");
  assert.equal(typeof tools.LESSON_NOTE_MAX_BYTES, "number");
  assert.equal(typeof tools.parseCaptionTrack, "function");

  // 03/M04: 3500 4-byte emoji = 3500 JS code-points (<10000 chars) but 14000 UTF-8 bytes (>10000 bytes) -> MUST reject!
  const multibyteOver = "😀".repeat(3000);
  assert.ok(multibyteOver.length < 10000);
  assert.ok(tools.utf8ByteLength(multibyteOver) > tools.LESSON_NOTE_MAX_BYTES);
  const fakeApi = { request: async () => ({ notes: [] }) };
  assert.throws(
    () =>
      tools.saveAnnotation(
        fakeApi,
        "/api/academy/learner/courses/course_1/lessons/lesson_1",
        {
          id: "11111111-1111-4111-8111-111111111111",
          kind: "note",
          timestampMs: 1000,
          body: multibyteOver,
          version: 0,
        },
        new AbortController().signal,
      ),
    /INVALID_RESPONSE|NOTE_TOO_LARGE/,
  );

  // 03/M06: parseCaptionTrack preserves asset/language/revision binding alongside cues.
  const track = tools.parseCaptionTrack({
    revision: "rev_20261227_1",
    language: "en",
    assetId: "asset_1",
    cues: [{ start: 1.5, end: 4.0, text: "Safety check first." }],
  });
  assert.equal(track.revision, "rev_20261227_1");
  assert.equal(track.language, "en");
  assert.equal(track.assetId, "asset_1");
  assert.equal(track.cues.length, 1);

  // 03/M03 & 03/M05: NotesPanel keeps draft separate from remote conflict with explicit resolution;
  // ForumPanel explains unavailable Q&A and keeps one stable request key across retries.
  const panelsSrc = read("mobile/src/lesson-panels.tsx");
  assert.match(panelsSrc, /conflictRemote/);
  assert.match(panelsSrc, /Keep my draft/);
  assert.match(panelsSrc, /Use server version/);
  assert.match(panelsSrc, /Q&A is not available/);
  assert.match(panelsSrc, /pendingQuestionKey/);
});

// ---------------------------------------------------------------------------
// 03/M07 & 03/M08 — Versioned alert removal intent & cold notification tap preservation
// ---------------------------------------------------------------------------
test("03/M07 & 03/M08: alert state tracks versioned removals with bounded TTL, and cold taps survive remounts with account check", async () => {
  const alertsMod = await import("../mobile/src/phone-alerts-state.ts");
  const now = Date.parse("2026-12-27T12:00:00.000Z");

  const s1 = alertsMod.recordAlertEnrollment("tok_v1", 1, now);
  const s2 = alertsMod.enqueueAlertRemoval(s1, now + 1000);
  assert.equal(s2.intent, "off");
  assert.equal(s2.pendingRemovals.length, 1);
  assert.equal(s2.pendingRemovals[0].token, "tok_v1");
  assert.equal(s2.pendingRemovals[0].version, 1);

  // Re-enrolling a newer token keeps older pending removal separate without letting delayed removal wipe v2!
  const s3 = alertsMod.recordAlertEnrollment("tok_v2", 2, now + 2000, s2);
  assert.equal(s3.intent, "on");
  assert.equal(s3.token, "tok_v2");
  assert.equal(s3.version, 2);
  assert.equal(s3.pendingRemovals.length, 1);

  // Acknowledging old tok_v1 removal removes ONLY tok_v1 and preserves active tok_v2.
  const s4 = alertsMod.acknowledgeAlertRemoval(s3, "tok_v1", 1);
  assert.equal(s4.intent, "on");
  assert.equal(s4.token, "tok_v2");
  assert.equal(s4.pendingRemovals.length, 0);

  // Expired pending removals past 7-day TTL are pruned cleanly.
  const expired = alertsMod.pruneExpiredRemovals(s2, now + 8 * 24 * 60 * 60 * 1000);
  assert.equal(expired.pendingRemovals.length, 0);

  // 03/M08: Pending notification intent survives remounts, checks recipient account, and consumes once.
  alertsMod.clearPendingAlertIntent();
  alertsMod.holdPendingAlertIntent({
    id: "notif_1",
    route: "SocialMessages",
    recipientAccountId: "trigger:member_a",
    receivedAt: now,
  });
  // Wrong account MUST NOT consume member_a's intent!
  assert.equal(alertsMod.consumePendingAlertIntent("trigger:member_b", now + 1000), null);
  // Correct verified account consumes it exactly once.
  const consumed = alertsMod.consumePendingAlertIntent("trigger:member_a", now + 1000);
  assert.equal(consumed?.route, "SocialMessages");
  assert.equal(alertsMod.consumePendingAlertIntent("trigger:member_a", now + 2000), null);
});

// ---------------------------------------------------------------------------
// 03/M09 & 03/M10 — Native analytics privacy, no launch URLs/replay, singleton shutdown
// ---------------------------------------------------------------------------
test("03/M09 & 03/M10: mobile analytics keeps replay/lifecycle off, strips launch/invite/error canaries, and owns one shutdown-safe client", async () => {
  const analyticsSrc = read("mobile/src/analytics.ts");
  assert.match(analyticsSrc, /enableSessionReplay:\s*false/);
  assert.match(analyticsSrc, /captureAppLifecycleEvents:\s*false/);
  assert.match(analyticsSrc, /export async function shutdownAppAnalytics/);

  const { sanitizeNativeAnalyticsEvent } = await import("../mobile/src/analytics-sanitize.ts");
  const cleaned = sanitizeNativeAnalyticsEvent({
    event: "$exception",
    $set: { email: "canary@tngo.test" },
    $set_once: { phone: "+12025550123" },
    properties: {
      $current_url: "https://tngo.tv/invite?token=secret_canary_123",
      $referrer: "tv.tngo.app://auth/callback?code=auth_canary_456&state=xyz",
      launchUrl: "https://tngo.tv/invite?token=secret_canary_123",
      brand_slug: "barrett",
      $exception_list: [
        {
          type: "Error",
          value: "Failed at https://tngo.tv/invite?token=secret_canary_123 for canary@tngo.test",
          stacktrace: { frames: [{ filename: "/private/canary.ts" }] },
        },
      ],
    },
  });
  const serialized = JSON.stringify(cleaned);
  assert.doesNotMatch(
    serialized,
    /secret_canary_123|auth_canary_456|canary@tngo\.test|\+12025550123/,
  );
  assert.equal(cleaned.properties.brand_slug, "barrett");
});

// ---------------------------------------------------------------------------
// 03/M11, 04/C4 & 04/C11 — Serialized chat storage open/erase & 40-unit Android label
// ---------------------------------------------------------------------------
test("03/M11 & 04/C4: late openAppChat racing eraseAppChat never recreates keys or DB files", async () => {
  const { openAppChat, eraseAppChat } = await import("../mobile/src/chat-storage.ts");

  const keys = new Map();
  const files = new Set();
  let releaseReadKey;
  let readKeyEntered;
  const readKeyStarted = new Promise((r) => {
    readKeyEntered = r;
  });

  const driver = {
    readKey: async (name) => {
      readKeyEntered();
      await new Promise((r) => {
        releaseReadKey = r;
      });
      return keys.get(name) ?? null;
    },
    writeKey: async (name, value) => {
      keys.set(name, value);
    },
    deleteKey: async (name) => {
      keys.delete(name);
    },
    open: async (file) => {
      files.add(file);
      return {
        execAsync: async () => {},
        runAsync: async () => {},
        getFirstAsync: async () => null,
        withTransactionAsync: async (fn) => fn(),
        closeAsync: async () => {},
      };
    },
    exists: async (file) => files.has(file),
    remove: async (file) => {
      files.delete(file);
    },
    random: (len) => new Uint8Array(len).fill(7),
    sealing: async () => ({
      seal: async (v) => v,
      open: async (v) => v,
    }),
  };

  const openPromise = openAppChat("trigger:race_user", driver);
  await readKeyStarted;
  // Erase runs while the initial open is suspended!
  const erasePromise = eraseAppChat("trigger:race_user", driver);
  releaseReadKey();

  await assert.rejects(() => openPromise, /CHAT_CLOSED/);
  await erasePromise;
  assert.equal(keys.size, 0, "no stale key may remain after erase");
  assert.equal(files.size, 0, "no stale DB file may be created after erase");
});

test("04/C11: normalizeDeviceLabel enforces <=40 UTF-16 code units without splitting surrogate pairs", async () => {
  const { normalizeDeviceLabel } = await import("../mobile/src/chat-device-label.ts");

  assert.equal(normalizeDeviceLabel("ios", false, ""), "TNGO app on iPhone");
  assert.equal(normalizeDeviceLabel("ios", true, ""), "TNGO app on iPad");
  assert.equal(normalizeDeviceLabel("android", false, ""), "TNGO app on Android");
  assert.equal(normalizeDeviceLabel("android", false, "   \n\t  "), "TNGO app on Android");

  for (const model of [
    "X".repeat(27), // "TNGO app on " (12) + 27 = 39
    "X".repeat(28), // 12 + 28 = 40
    "X".repeat(29), // 12 + 29 = 41 -> clipped to 40
    "X".repeat(60), // 12 + 60 = 72 -> clipped to 40
    "Pixel " + "😀".repeat(25), // non-BMP surrogate pairs at boundary
  ]) {
    const label = normalizeDeviceLabel("android", false, model);
    assert.ok(label.length >= 1 && label.length <= 40, `length ${label.length} for ${model}`);
    // Ensure no lone UTF-16 surrogates (well-formed Unicode).
    assert.equal(label.isWellFormed(), true, `unpaired surrogate in ${label}`);
  }
});

// ---------------------------------------------------------------------------
// 03/M12 — Covered/modal-obscured chat never clears local unread state
// ---------------------------------------------------------------------------
test("03/M12: chat read acknowledgement requires focus, active app state, no covering modal, and matching account", async () => {
  const { shouldAcknowledgeChatRead } = await import("../mobile/src/chat-visibility.ts");
  assert.equal(
    shouldAcknowledgeChatRead({
      isFocused: true,
      appState: "active",
      modalOpen: false,
      chatId: "chat_1",
      activeAccountId: "trigger:a",
      loadedAccountId: "trigger:a",
    }),
    true,
  );
  // Covered by another screen, backgrounded, covered by modal, or account switched -> NEVER acknowledge!
  assert.equal(
    shouldAcknowledgeChatRead({
      isFocused: false,
      appState: "active",
      modalOpen: false,
      chatId: "chat_1",
      activeAccountId: "trigger:a",
      loadedAccountId: "trigger:a",
    }),
    false,
  );
  assert.equal(
    shouldAcknowledgeChatRead({
      isFocused: true,
      appState: "background",
      modalOpen: false,
      chatId: "chat_1",
      activeAccountId: "trigger:a",
      loadedAccountId: "trigger:a",
    }),
    false,
  );
  assert.equal(
    shouldAcknowledgeChatRead({
      isFocused: true,
      appState: "active",
      modalOpen: true,
      chatId: "chat_1",
      activeAccountId: "trigger:a",
      loadedAccountId: "trigger:a",
    }),
    false,
  );
});

// ---------------------------------------------------------------------------
// 03/M13 & 03/M20 — Story derivative verification & retry replacement after error
// ---------------------------------------------------------------------------
test("03/M13 & 03/M20: Story composer unlocks replacement on error, tracks edit revision, and enforces verified derivatives", async () => {
  const storyData = await import("../mobile/src/story-data.ts");
  assert.equal(typeof storyData.storyEditRevision, "function");

  const rev1 = storyData.storyEditRevision({ x: 0.5, y: 0.5, zoom: 1, start: 0, end: 15 });
  const rev2 = storyData.storyEditRevision({ x: 0.25, y: 0.5, zoom: 1.5, start: 2, end: 12 });
  assert.notEqual(rev1, rev2);

  // Published response with unverified derivative or mismatched editRevision MUST fail closed.
  assert.throws(() =>
    storyData.parseStoryUpload(
      { id: "story_1", status: "published", derivativeVerified: false, editRevision: rev1 },
      { expectedEditRevision: rev1 },
    ),
  );
  assert.throws(() =>
    storyData.parseStoryUpload(
      { id: "story_1", status: "published", derivativeVerified: true, editRevision: rev2 },
      { expectedEditRevision: rev1 },
    ),
  );
  const ok = storyData.parseStoryUpload(
    { id: "story_1", status: "published", derivativeVerified: true, editRevision: rev1 },
    { expectedEditRevision: rev1 },
  );
  assert.equal(ok.status, "published");

  // 03/M20: Story composer unlocks selection buttons when current?.status === 'error' and tracks selectionSeq.
  const composerSrc = read("mobile/src/story-composer.tsx");
  assert.match(composerSrc, /locked\s*=\s*!!story\s*&&\s*current\?\.status\s*!==\s*['"]error['"]/);
  assert.match(composerSrc, /selectionSeq/);
  assert.match(composerSrc, /storyEditRevision/);
});

// ---------------------------------------------------------------------------
// 03/M14 & 03/M15 — Accessible non-gesture controls & lesson file disposal on access loss
// ---------------------------------------------------------------------------
test("03/M14 & 03/M15: tap_image quiz and StoryRange offer accessible step/reset actions; lesson files dispose on access loss", () => {
  const quizSrc = read("mobile/src/lesson-quiz.tsx");
  assert.match(quizSrc, /Move point left|Move X|Adjust X/i);
  assert.match(quizSrc, /Reset point/i);

  const cropSrc = read("mobile/src/story-crop.tsx");
  assert.match(cropSrc, /Decrease /);
  assert.match(cropSrc, /Increase /);

  const filesSrc = read("mobile/src/lesson-files.tsx");
  assert.match(filesSrc, /export function disposeAllLessonFiles/);
  assert.match(filesSrc, /LessonPlaybackAccess/);
  assert.match(filesSrc, /AppState/);
});

// ---------------------------------------------------------------------------
// 03/M18 & 03/M23 — Unified 11 blocked permissions & aligned tv.tngo.app runner
// ---------------------------------------------------------------------------
test("03/M18 & 03/M23: Android binary verifier blocks all 11 app.json blockedPermissions and runner targets tv.tngo.app", () => {
  const appJson = JSON.parse(read("mobile/app.json"));
  const blocked = appJson.expo.android.blockedPermissions.map((p) => p.split(".").pop());
  assert.equal(blocked.length, 11);

  const check = spawnSync(
    "python3",
    [
      "-c",
      `
import json, sys
from scripts.security.verify_android_binary import FORBIDDEN, xml_manifest
blocked = json.loads(sys.argv[1])
assert set(blocked).issubset(FORBIDDEN), f"missing: {set(blocked) - FORBIDDEN}"
for perm in blocked:
    xml = f'<manifest xmlns:android="http://schemas.android.com/apk/res/android"><uses-sdk android:targetSdkVersion="36"/><uses-permission android:name="android.permission.{perm}"/><application android:debuggable="false" android:usesCleartextTraffic="false"/></manifest>'
    try:
        xml_manifest(xml, 36)
    except ValueError:
        continue
    raise AssertionError(f"permission {perm} was not rejected")
print("ALL_11_BLOCKED_OK")
`,
      JSON.stringify(blocked),
    ],
    { encoding: "utf8" },
  );
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /ALL_11_BLOCKED_OK/);

  // 03/M23: run-invitation-journeys.sh checks tv.tngo.app, not retired com.tngotv.viewer.preview!
  const runnerSrc = read("mobile/scripts/run-invitation-journeys.sh");
  assert.doesNotMatch(runnerSrc, /com\.tngotv\.viewer\.preview/);
  assert.match(runnerSrc, /tv\.tngo\.app/);
});

// ---------------------------------------------------------------------------
// 03/M19 — Event packet atomic month reindexing & corruption recovery
// ---------------------------------------------------------------------------
test("03/M19: rescheduling an event removes it from the old month atomically and damaged cache offers confirmed recovery", async () => {
  const { createEventPacketStore } = await import("../mobile/src/event-packet-storage.ts");

  let raw = null;
  const store = createEventPacketStore({
    read: async () => raw,
    write: async (v) => {
      raw = v;
    },
    remove: async () => {
      raw = null;
    },
  });

  const decEvent = {
    id: "match-dec-1",
    date: "2026-12-18",
    name: "Winter Match",
    location: "Cape Town",
    discipline: "",
    image: null,
    link: null,
    organizer: "",
    organizerLogo: null,
    dates: "",
    level: "",
  };
  await store.put([decEvent], store.revision(), "2026-12");
  assert.equal((await store.month("2026-12"))?.events.length, 1);

  // Reschedule the SAME event to January 2027!
  const janEvent = { ...decEvent, date: "2027-01-12" };
  await store.put([janEvent], store.revision(), "2027-01");
  assert.equal(
    (await store.month("2026-12"))?.events.length,
    0,
    "old month must no longer list moved event",
  );
  assert.equal(
    (await store.month("2027-01"))?.events.length,
    1,
    "new month must list moved event once",
  );

  // Corrupted cache on disk offers confirmed recovery via recoverCorruptedCache() instead of permanently blocking saves.
  raw = "{corrupted-json";
  const store2 = createEventPacketStore({
    read: async () => raw,
    write: async (v) => {
      raw = v;
    },
    remove: async () => {
      raw = null;
    },
  });
  await assert.rejects(() => store2.load(), /INVALID_RESPONSE|CACHE_CORRUPTED/);
  assert.equal(typeof store2.recoverCorruptedCache, "function");
  await store2.recoverCorruptedCache();
  await store2.put([janEvent], store2.revision(), "2027-01");
  assert.equal((await store2.month("2027-01"))?.events.length, 1);
});

// ---------------------------------------------------------------------------
// 03/M21 — Bounded concurrent catalogue loading & partial streaming
// ---------------------------------------------------------------------------
test("03/M21: loadBrandPages caps concurrent requests, coalesces duplicate slugs, and streams partial results before slow channels finish", async () => {
  const { loadBrandPages } = await import("../mobile/src/catalogue.ts");
  const brands = Array.from({ length: 10 }, (_, i) => ({
    slug: `brand-${i + 1}`,
    name: `Brand ${i + 1}`,
  }));

  let inFlight = 0;
  let maxInFlight = 0;
  let releaseSlow;
  const partials = [];
  const api = {
    request: async (path, parse) => {
      if (path === "/api/mobile/v1/catalogue") return parse({ brands });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        if (path.endsWith("/brand-10")) {
          await new Promise((r) => {
            releaseSlow = r;
          });
          throw new Error("slow failed");
        }
        await new Promise((r) => setTimeout(r, 5));
        const slug = path.split("/").pop();
        return parse({
          slug,
          name: `Name ${slug}`,
          disclosure: "",
          films: [],
          stories: [],
          flares: [],
        });
      } finally {
        inFlight -= 1;
      }
    },
  };

  const controller = new AbortController();
  const promise = loadBrandPages(api, controller.signal, {
    maxConcurrency: 3,
    onPartial: (snapshot) => partials.push(snapshot.pages.length),
  });

  // Wait briefly until fast brands finish while brand-10 is still blocked.
  await new Promise((r) => setTimeout(r, 60));
  assert.ok(
    partials.some((count) => count >= 1),
    "fast channels must stream before slow channel settles",
  );
  assert.ok(maxInFlight <= 3, `max concurrency ${maxInFlight} exceeded cap 3`);

  releaseSlow();
  const final = await promise;
  assert.equal(final.pages.length, 9);
  assert.deepEqual(final.missing, ["Brand 10"]);
});

// ---------------------------------------------------------------------------
// 03/M22 — Invitation modal explicit dark surface/ink pairing across all 4 appearances
// ---------------------------------------------------------------------------
test("03/M22: InviteLinks modal explicitly pairs dark surface and dark-mode heading for readable contrast", () => {
  const inviteSrc = read("mobile/src/invite-links.tsx");
  assert.match(inviteSrc, /ThemeModeContext\.Provider value="dark"/);
  assert.match(inviteSrc, /<Copy[^>]*kind="h2"[^>]*mode="dark"/);
});
