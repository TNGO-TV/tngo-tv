import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { socialFixture } from "./helpers/social-fixture.mjs";
import { load } from "./helpers/studios-fixture.mjs";
async function setup() {
  const f = await socialFixture();
  f.raw.exec(await readFile("drizzle/0140_social_moderation_warnings.sql", "utf8"));
  return {
    ...f,
    moderation: await load("lib/server/social-moderation.ts", {
      ...f.domain,
      ...f.service,
      getD1: () => f.db,
    }),
  };
}
test("Report reaches queue; warning is durable, scoped and acknowledged by its recipient only", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      report = await f.service.reportSocial(b, {
        targetType: "flare",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      });
    assert.equal((await f.moderation.listSocialReports()).reports[0].id, report.id);
    await f.moderation.resolveSocialReport("owner", report.id, {
      action: "warn",
      message: "Review community rules",
    });
    const warnings = (await f.moderation.socialWarnings(a)).warnings;
    assert.equal(warnings.length, 1);
    assert.equal((await f.moderation.socialWarnings(b)).warnings.length, 0);
    await assert.rejects(
      f.moderation.acknowledgeSocialWarning(b, warnings[0].id),
      (e) => e.status === 404,
    );
    assert.equal((await f.moderation.socialWarnings(a)).warnings.length, 1);
    await f.moderation.acknowledgeSocialWarning(a, warnings[0].id);
    await f.moderation.acknowledgeSocialWarning(a, warnings[0].id);
    assert.equal((await f.moderation.socialWarnings(a)).warnings.length, 0);
    assert.equal((await f.moderation.listSocialReports()).reports.length, 0);
    await assert.rejects(
      f.moderation.resolveSocialReport("owner", report.id, { action: "ban" }),
      (e) => e.status === 404,
    );
    assert.equal((await f.service.socialProfile(b, a)).status, "active");
  } finally {
    f.raw.close();
  }
});
test("Remove and ban immediately revoke detail and feed visibility", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      report = await f.service.reportSocial(b, {
        targetType: "flare",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      });
    await f.moderation.resolveSocialReport("owner", report.id, { action: "remove" });
    await assert.rejects(f.service.getSocialFlare(b, flare.id), (e) => e.status === 404);
    const profileReport = await f.service.reportSocial(b, {
      targetType: "profile",
      targetId: a,
      reason: "Spam",
      details: "",
    });
    await f.moderation.resolveSocialReport("owner", profileReport.id, { action: "ban" });
    await assert.rejects(f.service.socialProfile(b, a), (e) => e.status === 404);
    assert.equal(
      f.raw
        .prepare("SELECT resolved_by,status FROM social_reports WHERE id=?")
        .get(profileReport.id).status,
      "banned",
    );
  } finally {
    f.raw.close();
  }
});
test("Invalid warning rolls back report claim; no partial resolution", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      report = await f.service.reportSocial(b, {
        targetType: "flare",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      });
    await assert.rejects(
      f.moderation.resolveSocialReport("owner", report.id, { action: "warn", message: "" }),
    );
    assert.equal((await f.moderation.listSocialReports()).reports.length, 1);
    assert.equal((await f.moderation.socialWarnings(a)).warnings.length, 0);
  } finally {
    f.raw.close();
  }
});
test("Moderation HTTP always requires owner access and same-origin on writes", async () => {
  let called;
  const domain = await load("lib/domain/social.ts"),
    http = await load("lib/server/social-http.ts", domain);
  const route = await loadD1Module("app/api/social/[...path]/route.ts", {
    ...domain,
    ...http,
    requireStudioOwner: async (req, options) => {
      called = options;
      return { response: new Response(null, { status: 403 }) };
    },
  });
  const result = await route.POST(
    new Request("https://offline.invalid/api/social/moderation/report", { method: "POST" }),
    { params: Promise.resolve({ path: ["moderation", "report"] }) },
  );
  assert.equal(result.status, 403);
  assert.deepEqual(called, { sameOrigin: true });
});
test("Warnings export only recipient data and cascade when the profile is deleted", async () => {
  const f = await setup();
  try {
    const [a, b] = f.profiles.map((p) => p.id),
      flare = await f.create(a),
      report = await f.service.reportSocial(b, {
        targetType: "flare",
        targetId: flare.id,
        reason: "Spam",
        details: "",
      });
    await f.moderation.resolveSocialReport("owner-private@fixture.invalid", report.id, {
      action: "warn",
    });
    const community = await load("lib/server/social-community.ts", {
        ...f.domain,
        ...f.service,
        getD1: () => f.db,
      }),
      data = await community.socialExport(a);
    assert.equal(data.warnings.length, 1);
    assert.equal("issued_by" in data.warnings[0], false);
    assert.equal("report_id" in data.warnings[0], false);
    f.raw.prepare("DELETE FROM social_profiles WHERE id=?").run(a);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM social_warnings").get().n, 0);
  } finally {
    f.raw.close();
  }
});
