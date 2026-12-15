/** Built TNGO UI -> real server boundary -> pinned real Opli HTTP/SQLite/FFmpeg engine, loopback only. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { launchBrowser } from "../../tests/support/browser.mjs";
import {
  startDirectorEngine,
  OPLI_HEAD,
  ARTIFACT_OPLI_HEAD,
} from "../../tests/support/director-opli-engine.mjs";
import { startCheckerWorker } from "../local-page-worker.mjs";
import { AGE_COOKIE } from "./rendered-pages-rules.mjs";

export async function runDirectorReview({ artifactDecisions = false, outputDirectory } = {}) {
  const output = resolve(
    outputDirectory ??
      (artifactDecisions
        ? "docs/evidence/director-artifact-decisions"
        : "docs/evidence/director-opli-review"),
  );
  await mkdir(output, { recursive: true });
  const owner = { route: "/studio", identity: { id: "fixture_owner", email: "owner@tngo.test" } };
  const viewer = {
    route: "/studio",
    identity: { id: "fixture_social", email: "social@tngo.test" },
  };
  let engine, worker, browser;
  const proof = {
    engine: artifactDecisions ? ARTIFACT_OPLI_HEAD : OPLI_HEAD,
    mode: "real pinned offline engine with synthetic originals and brand",
    interceptions: "external requests blocked; no API/media response substitution",
    widths: [],
    ranges: [],
    checks: {},
  };
  try {
    console.log("Director join: starting exact offline engine and rendering neutral footage");
    engine = await startDirectorEngine({ artifactDecisions });
    console.log("Director join: real first render complete");
    proof.initialVersion = engine.initial.job.version;
    browser = await launchBrowser(chromium, { headless: true, args: ["--no-sandbox"] });
    async function contextFor(width, identity = owner) {
      const context = await browser.newContext({ viewport: { width, height: 1000 } });
      context.setDefaultTimeout(30000);
      await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      if (identity) await worker.configure(context, identity);
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === worker.origin ? route.continue() : route.abort(),
      );
      return context;
    }
    worker = await startCheckerWorker(
      process.cwd(),
      [owner, viewer],
      {},
      { directorService: engine.service },
    );
    const off = await contextFor(1440);
    const offPage = await off.newPage();
    assert.equal((await offPage.goto(worker.origin + "/studio")).status(), 200);
    assert.equal(await offPage.locator(".director").count(), 0);
    assert.equal(
      (await off.request.get(`${worker.origin}/api/studio/director/opli/projects`)).status(),
      404,
    );
    proof.checks.offGate = true;
    await off.close();
    await worker.close();
    worker = await startCheckerWorker(
      process.cwd(),
      [owner, viewer],
      {},
      { directorEnabled: true, directorService: engine.service },
    );
    for (const identity of [null, viewer]) {
      const context = await contextFor(390, identity);
      assert.ok(
        [401, 403].includes(
          (
            await context.request.get(`${worker.origin}/api/studio/director/opli/projects`)
          ).status(),
        ),
      );
      await context.close();
    }
    proof.checks.deniedRoles = true;
    const sessions = [];
    const browserJson = [];
    async function view(session, detail, stage) {
      const { page, width, context } = session;
      const artifact = Object.keys(detail.job.review_artifacts).find(
        (name) =>
          name.startsWith("pilot-") &&
          name.endsWith(width === 390 ? "-vertical.mp4" : "-landscape.mp4"),
      );
      assert.ok(artifact);
      await page.getByRole("button", { name: "Refresh project", exact: true }).click();
      await page.getByTestId("opli-version").filter({ hasText: detail.job.version }).waitFor();
      await page.locator(".director-artifacts button").filter({ hasText: artifact }).click();
      await page.getByRole("button", { name: "Open private review", exact: true }).click();
      const video = page.locator("video[aria-label='Private render review']");
      await video.waitFor();
      await video.evaluate(async (element) => {
        element.muted = true;
        await element.play();
      });
      await page.waitForFunction(() => {
        const video = document.querySelector(".director video");
        return video && video.currentTime > 0.2 && video.videoWidth > 0;
      });
      const metrics = await video.evaluate((element) => ({
        width: element.videoWidth,
        height: element.videoHeight,
        currentTime: element.currentTime,
        readyState: element.readyState,
        url: element.getAttribute("src"),
      }));
      assert.deepEqual([metrics.width, metrics.height], width === 390 ? [720, 1280] : [1280, 720]);
      assert.match(metrics.url, /^\/api\/studio\/director\/opli\/media\/[a-f0-9-]{36}$/);
      const range = await context.request.get(worker.origin + metrics.url, {
        headers: { range: "bytes=0-1023" },
      });
      assert.equal(range.status(), 206);
      assert.match(range.headers()["content-range"], /^bytes 0-1023\/\d+$/);
      assert.equal((await range.body()).length, 1024);
      const full = await context.request.get(worker.origin + metrics.url);
      assert.equal(full.status(), 200);
      assert.equal(
        createHash("sha256")
          .update(await full.body())
          .digest("hex"),
        detail.job.review_artifacts[artifact],
      );
      assert.equal(range.headers()["cache-control"], "private, no-store");
      assert.equal(range.headers()["referrer-policy"], "no-referrer");
      proof.ranges.push({
        width,
        stage,
        status: range.status(),
        contentRange: range.headers()["content-range"],
      });
      assert.equal(await page.getByRole("button", { name: /publish/i }).count(), 0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false);
      await page.locator(".director").screenshot({ path: `${output}/${stage}-${width}.png` });
      await video.evaluate((element) => element.pause());
      const state = await (
        await engine.api("editorial_a", `/api/projects/${engine.project}`)
      ).json();
      assert.equal(state.job.approval, null, "Review cannot approve a render");
      proof.widths.push({
        width,
        stage,
        version: detail.job.version,
        artifact,
        sha256: detail.job.review_artifacts[artifact],
        decoded: true,
        readyState: metrics.readyState,
        overflow,
      });
      return metrics.url;
    }
    for (const width of [1440, 390]) {
      const context = await contextFor(width);
      const page = await context.newPage();
      const errors = [];
      page.on("response", (response) => {
        if (
          response.url().includes("/api/studio/director/opli/") &&
          response.headers()["content-type"]?.includes("application/json")
        ) {
          browserJson.push(response.text());
        }
      });
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto(`${worker.origin}/studio?director=${engine.project}`, {
        waitUntil: "domcontentloaded",
      });
      assert.equal(response.status(), 200);
      await page
        .getByTestId("opli-version")
        .filter({ hasText: engine.initial.job.version })
        .waitFor();
      const session = { context, page, width, errors };
      session.oldUrl = await view(session, engine.initial, "before-approval");
      sessions.push(session);
    }
    const desktop = sessions[0];
    let originalCatalog;
    let initialDecisionBody;
    const catalogUrl = () =>
      `${worker.origin}/api/studio/director/opli/projects/${engine.project}/artifact-reviews`;
    const getCatalog = async () => {
      const response = await desktop.context.request.get(catalogUrl());
      assert.equal(response.status(), 200);
      return response.json();
    };
    const catalogRow = (session, artifact) =>
      session.page.locator(`.director-artifact-decisions li[data-artifact="${artifact}"]`);
    async function refreshCatalog(session) {
      await session.page.getByRole("button", { name: "Refresh decisions", exact: true }).click();
      await session.page.waitForFunction(
        () => !document.querySelector(".director-artifact-decisions button")?.disabled,
      );
    }
    if (artifactDecisions) {
      originalCatalog = await getCatalog();
      const realCatalog = await (
        await engine.api("editorial_a", `/api/v1/projects/${engine.project}/artifact-reviews`)
      ).json();
      assert.deepEqual(originalCatalog.artifacts, realCatalog.artifacts);
      assert.ok(originalCatalog.artifacts.every((row) => row.decision === null));
      assert.deepEqual([...new Set(originalCatalog.artifacts.map((row) => row.kind))].sort(), [
        "captions",
        "episode",
        "teaser_highlights",
        "thumbnail",
      ]);
      for (const session of sessions) {
        await refreshCatalog(session);
        assert.deepEqual(
          await session.page
            .locator(".director-artifact-decisions li")
            .evaluateAll((rows) => rows.map((row) => row.dataset.artifact)),
          originalCatalog.artifacts.map((row) => row.artifact),
        );
      }
      for (const [index, kind] of [
        "episode",
        "teaser_highlights",
        "thumbnail",
        "captions",
      ].entries()) {
        const session = sessions[index % 2];
        await refreshCatalog(session);
        const artifact = originalCatalog.artifacts.find((row) => row.kind === kind).artifact;
        const decision = kind === "captions" ? "request_changes" : "approve";
        await catalogRow(session, artifact)
          .getByRole("button", {
            name: decision === "approve" ? "Approve artifact" : "Needs revision",
            exact: true,
          })
          .click();
        await catalogRow(session, artifact)
          .getByTestId("artifact-decision")
          .filter({
            hasText: decision === "approve" ? "Approved for this artifact" : "Revision needed",
          })
          .waitFor();
        const saved = (await getCatalog()).artifacts.find(
          (row) => row.artifact === artifact,
        ).decision;
        assert.equal(saved.decision, decision);
        assert.equal(saved.version, engine.initial.job.version);
        assert.equal(saved.previous_decision_id, null);
        if (kind === "episode")
          initialDecisionBody = {
            version: originalCatalog.version,
            manifest_sha256: originalCatalog.manifest_sha256,
            artifact,
            sha256: saved.sha256,
            decision,
            request_id: saved.request_id,
            expected_decision_id: null,
          };
      }
      // A competing browser's old prior-event expectation cannot overwrite the saved decision.
      const stalePrior = await desktop.context.request.post(catalogUrl() + "/decisions", {
        headers: { origin: worker.origin },
        data: {
          ...initialDecisionBody,
          decision: "request_changes",
          request_id: "stale-prior-" + Date.now(),
        },
      });
      assert.equal(stalePrior.status(), 409);
      const current = await getCatalog();
      const episode = current.artifacts.find(
        (row) => row.artifact === initialDecisionBody.artifact,
      );
      const replay = await desktop.context.request.post(catalogUrl() + "/decisions", {
        headers: { origin: worker.origin },
        data: { ...initialDecisionBody, expected_decision_id: episode.decision.id },
      });
      assert.equal(replay.status(), 409);
      await refreshCatalog(desktop);
      await catalogRow(desktop, episode.artifact)
        .getByRole("button", { name: "Needs revision", exact: true })
        .click();
      await catalogRow(desktop, episode.artifact)
        .getByTestId("artifact-decision")
        .filter({ hasText: "Revision needed" })
        .waitFor();
      const changed = (await getCatalog()).artifacts.find(
        (row) => row.artifact === episode.artifact,
      ).decision;
      assert.equal(changed.previous_decision_id, episode.decision.id);
      assert.equal(
        (await (await engine.api("editorial_a", `/api/projects/${engine.project}`)).json()).job
          .approval,
        null,
      );
      for (const session of sessions) {
        await refreshCatalog(session);
        assert.equal(
          await session.page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        await session.page
          .locator(".director-artifact-decisions")
          .screenshot({ path: `${output}/decisions-${session.width}.png` });
      }
      assert.equal(
        (
          await desktop.context.request.get(
            `${worker.origin}/api/studio/director/opli/projects/${engine.foreign}/artifact-reviews`,
            { headers: { "x-opli-tenant": "editorial_b" } },
          )
        ).status(),
        404,
      );
      assert.equal(
        (
          await engine.api(
            "editorial_b",
            `/api/v1/projects/${engine.foreign}/artifact-reviews/decisions`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(initialDecisionBody),
            },
          )
        ).status,
        403,
      );
      proof.checks.artifactKindsAndExactRows = true;
      proof.checks.artifactDecisionsDoNotApproveVersion = true;
      proof.checks.priorDecisionAndRequestReplayRejected = true;
      proof.checks.artifactTenantAndRoleIsolation = true;
      proof.artifactDecisions = {
        contract: originalCatalog.contract,
        initialManifest: originalCatalog.manifest_sha256,
        initialArtifacts: originalCatalog.artifacts.map(({ artifact, sha256, kind }) => ({
          artifact,
          sha256,
          kind,
        })),
        changedDecision: changed,
      };
    }
    const scoped = await desktop.context.request.get(
      `${worker.origin}/api/studio/director/opli/projects/${engine.foreign}`,
    );
    assert.equal(scoped.status(), 404);
    const forged = await desktop.context.request.get(
      `${worker.origin}/api/studio/director/opli/projects/${engine.foreign}`,
      { headers: { "x-tngo-principal": "org_tngo:other-owner", "x-opli-tenant": "editorial_b" } },
    );
    assert.equal(forged.status(), 404);
    assert.equal(
      (
        await desktop.context.request.post(
          `${worker.origin}/api/studio/director/opli/projects/${engine.project}/approve`,
          {
            headers: { origin: "https://external.invalid" },
            data: { version: engine.initial.job.version },
          },
        )
      ).status(),
      403,
    );
    proof.checks.crossTenantAndForgedHeaders = true;
    proof.checks.sameOrigin = true;
    await desktop.page
      .getByLabel("Replacement caption", { exact: true })
      .fill("Synthetic replacement caption");
    await desktop.page
      .getByLabel("Reason for revision", { exact: true })
      .fill("Clarify the neutral colour-study sequence.");
    await desktop.page.getByRole("button", { name: "Render revised version", exact: true }).click();
    await desktop.page.waitForFunction(
      (version) =>
        !document.querySelector("[data-testid='opli-version']")?.textContent.includes(version),
      engine.initial.job.version,
    );
    for (const session of sessions) {
      const stale = await session.context.request.get(worker.origin + session.oldUrl, {
        headers: { range: "bytes=0-1023" },
      });
      assert.equal(stale.status(), 409);
    }
    proof.checks.staleHandlesRejected = true;
    const replacement = await engine.waitDone();
    assert.notEqual(replacement.job.version, engine.initial.job.version);
    assert.equal(replacement.job.approval, null);
    proof.replacementVersion = replacement.job.version;
    for (const session of sessions) await view(session, replacement, "replacement-review");
    if (artifactDecisions) {
      const replacementCatalog = await getCatalog();
      assert.notEqual(replacementCatalog.manifest_sha256, originalCatalog.manifest_sha256);
      assert.ok(replacementCatalog.artifacts.every((row) => row.decision === null));
      assert.equal(
        (
          await desktop.context.request.post(catalogUrl() + "/decisions", {
            headers: { origin: worker.origin },
            data: { ...initialDecisionBody, request_id: "stale-version-" + Date.now() },
          })
        ).status(),
        409,
      );
      for (const session of sessions) {
        await refreshCatalog(session);
        assert.equal(
          await session.page
            .getByTestId("artifact-decision")
            .filter({ hasText: "No decision for this render" })
            .count(),
          replacementCatalog.artifacts.length,
        );
        await session.page
          .locator(".director-artifact-decisions")
          .screenshot({ path: `${output}/replacement-decisions-${session.width}.png` });
      }
      proof.checks.replacementNeverInheritsDecisions = true;
      proof.checks.staleArtifactVersionRejected = true;
      proof.artifactDecisions.replacementManifest = replacementCatalog.manifest_sha256;
    }
    await desktop.page
      .getByRole("button", { name: "Approve this render version", exact: true })
      .click();
    await desktop.page
      .getByTestId("opli-approval")
      .filter({ hasText: "This render version is approved." })
      .waitFor();
    const approved = await (
      await engine.api("editorial_a", `/api/projects/${engine.project}`)
    ).json();
    assert.equal(approved.job.approval.version, replacement.job.version);
    assert.ok(
      Object.keys(approved.job.approval.files).length >
        Object.keys(approved.job.review_artifacts).length,
    );
    proof.checks.separateVersionWideApproval = true;
    if (artifactDecisions) {
      assert.ok((await getCatalog()).artifacts.every((row) => row.decision === null));
      proof.checks.versionApprovalDoesNotFillArtifactDecisions = true;
    }
    const responses = await Promise.all(browserJson);
    assert.ok(responses.length > 6);
    for (const response of responses) {
      assert.doesNotMatch(
        response,
        /token=|tenant_id|editorial_[ab]|opli_studio_session|eyJ[A-Za-z0-9_-]+\.|\/tmp\/|\/workspace\//,
      );
    }
    proof.checks.browserResponsesContainNoUpstreamCredentials = true;
    for (const session of sessions) {
      assert.deepEqual(session.errors, []);
      await session.context.close();
    }
    assert.ok(!engine.calls.some((call) => /publish|publication|training|r2|mux/i.test(call.path)));
    proof.checks.publicationTransportClosed = true;
    proof.checks.noLiveProviders = true;
    proof.requests = engine.calls.filter(
      (call) => call.method !== "GET" || /\/review\//.test(call.path),
    );
    await writeFile(`${output}/receipt.json`, JSON.stringify(proof, null, 2) + "\n");
    console.log(
      "Director join passed: desktop/phone decoding, range streaming, stale denial, replacement and explicit bundle approval",
    );
  } finally {
    await browser?.close();
    await worker?.close();
    await engine?.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await runDirectorReview();
