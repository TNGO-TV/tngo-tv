import assert from "node:assert/strict";
import test from "node:test";
import { loadDirector } from "./helpers/director-loader.mjs";
const { createOpliDirectorClient, parseOpliProject, OPLI_CAPABILITIES } = await loadDirector(
  "lib/client/director-opli.ts",
);
// Shapes checked against web.py and director-api.md at Opli 0f035bf72bf66baf6b093f4985bfc3ec98831898.
const completed = () => ({
  project: { id: "fixture_project", title: "Synthetic coastal interview" },
  job: {
    id: "job_2",
    state: "done",
    review_state: "ready_for_review",
    publication_state: "unapproved",
    detail: "Complete",
    version: "render_bundle_2",
    attempts: 1,
    approval: null,
  },
  cuts: [
    {
      stem: "pilot",
      revision: "edl_same_hash",
      files: {
        landscape:
          "/api/projects/fixture_project/versions/render_bundle_2/files/pilot-landscape.mp4",
        vtt: "/api/projects/fixture_project/versions/render_bundle_2/files/pilot.vtt",
      },
    },
  ],
});
test("Opli status uses job.version independently of the EDL revision and never infers approval", () => {
  assert.equal(parseOpliProject(completed()).job.approval, null);
  for (const state of ["idle", "queued", "working", "failed"]) {
    const value = completed();
    value.job = { ...value.job, state, version: null, review_state: "unavailable" };
    value.cuts = [];
    assert.equal(parseOpliProject(value).job.state, state);
  }
  const stale = completed();
  stale.job.approval = { version: "render_bundle_1", files: {} };
  assert.throws(() => parseOpliProject(stale), /Approval does not match/);
  const approved = completed();
  approved.job.approval = { version: approved.job.version, files: { "pilot.vtt": "a".repeat(64) } };
  approved.job.publication_state = "approved";
  assert.equal(parseOpliProject(approved).job.review_state, "ready_for_review");
  const inconsistent = completed();
  inconsistent.job.publication_state = "approved";
  assert.throws(() => parseOpliProject(inconsistent), /review or publication state/);
  assert.deepEqual(Object.values(OPLI_CAPABILITIES), [false, false, false, false]);
});
test("bundle approval and correction send exact render version, refresh detail, and keep EDL revision separate", async () => {
  let current = completed();
  const calls = [];
  const client = createOpliDirectorClient(async (path, init) => {
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, body, credentials: init.credentials });
    if (path.endsWith("/approve"))
      return Response.json({ approval: { version: current.job.version, files: {} } });
    if (path.endsWith("/correct")) {
      current = {
        ...current,
        cuts: [],
        job: {
          ...current.job,
          state: "queued",
          version: null,
          approval: null,
          review_state: "unavailable",
          publication_state: "unapproved",
        },
      };
      return Response.json({ revision: "new_edl", parent: "edl_same_hash", job: current.job });
    }
    return Response.json(current);
  });
  const refreshed = await client.approve(current);
  assert.equal(refreshed.job.approval, null, "POST alone must not mark the project approved");
  assert.deepEqual(calls[0].body, { version: "render_bundle_2" });
  const result = await client.correct(current, "pilot", [
    {
      revision: "edl_same_hash",
      item: "item_1",
      author: "Synthetic director",
      reason: "Use the verified statement",
      op: "drop",
    },
  ]);
  assert.equal(result.job.state, "queued");
  assert.equal(result.job.approval, null);
  assert.equal(calls[2].body.version, "render_bundle_2");
  assert.equal(calls[2].body.corrections[0].revision, "edl_same_hash");
  assert.ok(
    calls.every(
      (call) =>
        call.path.startsWith("/api/studio/director/opli/projects/") &&
        call.credentials === "same-origin",
    ),
  );
  await assert.rejects(client.approve(result), /completed render/);
});
test("Opli conflicts require refresh; failed jobs alone can retry; external artifact paths fail closed", async () => {
  const client = createOpliDirectorClient(async () => new Response(null, { status: 409 }));
  await assert.rejects(
    client.approve(completed()),
    /Refresh and review the current completed version/,
  );
  await assert.rejects(
    client.correct(completed(), "pilot", [
      {
        revision: "wrong_edl",
        item: "item_1",
        author: "Director",
        reason: "Correction",
        op: "drop",
      },
    ]),
    /EDL revision/,
  );
  await assert.rejects(client.retry(completed()), /Only failed jobs/);
  const unsafe = completed();
  unsafe.cuts[0].files.landscape = "https://external.invalid/raw.mp4";
  assert.throws(() => parseOpliProject(unsafe), /private artifact link/);
});
