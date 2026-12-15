import assert from "node:assert/strict";
import test from "node:test";
import { loadDirector } from "./helpers/director-loader.mjs";
const domain = await loadDirector("lib/domain/director.ts");
const { createDirectorClient } = await loadDirector("lib/client/director-api.ts");
const { createDirectorFixture, syntheticDirector } = await loadDirector(
  "tests/fixtures/director-worker.ts",
);
const origin = "http://localhost:4179";
function transport(fixture, role = "director") {
  return (url, init = {}) =>
    fixture.fetch(
      new Request(`${origin}${url}`, {
        ...init,
        headers: { ...init.headers, origin, ...(role ? { "x-fixture-role": role } : {}) },
      }),
    );
}
const commandFor = (job, action, more = {}) => ({
  action,
  jobId: job.id,
  expectedRevision: job.revision,
  ...domain.binding(job.artifacts[0]),
  ...more,
});

test("snapshot contract rejects unsafe close receipts, public drafts and incomplete source links", () => {
  assert.equal(domain.parseSnapshot(syntheticDirector()).jobs[0].artifacts.length, 5);
  for (const change of [
    (job) => {
      job.sources[0].durable = false;
    },
    (job) => {
      job.sources[0].offset = 25;
    },
    (job) => {
      job.artifacts.push(job.artifacts[0]);
    },
    (job) => {
      job.newsroomDraft = { id: "news", href: "/news/public", status: "published", sources: [] };
    },
    (job) => {
      job.newsroomDraft = {
        id: "news",
        href: "/studio/news?draft=news",
        status: "draft",
        sources: [],
      };
    },
  ]) {
    const snapshot = syntheticDirector();
    change(snapshot.jobs[0]);
    assert.throws(() => domain.parseSnapshot(snapshot));
  }
  const foreign = syntheticDirector();
  foreign.role = "viewer";
  assert.throws(() => domain.parseSnapshot(foreign));
});
test("anonymous, viewer, brand editor and producer cannot read or mutate fixture Director jobs", async () => {
  for (const role of [null, "viewer", "brand_editor", "producer", "foreign_director"]) {
    const fixture = createDirectorFixture();
    const fetcher = transport(fixture, role);
    for (const method of ["GET", "POST", "PUT"]) {
      assert.equal((await fetcher("/api/studio/director", { method })).status, role ? 403 : 401);
    }
    assert.equal(fixture.snapshot().jobs[0].artifacts[0].status, "pending");
  }
  assert.equal(
    (
      await createDirectorFixture().fetch(
        new Request(`${origin}/api/studio/director`, {
          method: "POST",
          headers: { "x-fixture-role": "director", origin: "https://external.invalid" },
          body: "{}",
        }),
      )
    ).status,
    403,
  );
});
test("each artifact requires its own exact render approval before a newsroom handoff", async () => {
  const client = createDirectorClient(transport(createDirectorFixture()));
  let job = (await client.snapshot()).jobs[0];
  await assert.rejects(client.newsroomDraft(job), /Review every current artifact/);
  for (const artifact of job.artifacts) {
    job = (
      await client.command({
        action: "review",
        jobId: job.id,
        expectedRevision: 1,
        ...domain.binding(artifact),
        decision: "approved",
        note: "",
      })
    ).jobs[0];
  }
  assert.ok(job.artifacts.every((artifact) => artifact.status === "approved"));
});
test("a revision invalidates approvals, draft, playback grants and stale review/timing writes", async () => {
  const fixture = createDirectorFixture();
  const fetcher = transport(fixture);
  const client = createDirectorClient(fetcher);
  const old = (await client.snapshot()).jobs[0];
  const grant = await client.playback(old, old.artifacts[0]);
  assert.equal((await fetcher(grant.url)).status, 200);
  await client.command(commandFor(old, "review", { decision: "approved", note: "" }));
  const revised = (
    await client.command(commandFor(old, "revise", { note: "Open on the interview." }))
  ).jobs[0];
  assert.equal(revised.revision, 2);
  assert.equal(revised.newsroomDraft, null);
  assert.ok(revised.artifacts.every((item) => item.status === "pending" && item.reviewMs === 0));
  for (const command of [
    commandFor(old, "review", { decision: "approved", note: "" }),
    commandFor(old, "record_time", { kind: "review", elapsedMs: 1000 }),
  ])
    await assert.rejects(client.command(command), /render changed/);
  const staleHash = commandFor(revised, "record_time", {
    kind: "review",
    elapsedMs: 1000,
    sha256: old.artifacts[0].sha256,
  });
  await assert.rejects(client.command(staleHash), /render changed/);
  assert.equal((await fetcher(grant.url)).status, 403);
});
test("timer receipt is idempotent, limited to 60 seconds and bound to one artifact", async () => {
  const client = createDirectorClient(transport(createDirectorFixture()));
  const job = (await client.snapshot()).jobs[0];
  const command = commandFor(job, "record_time", { kind: "review", elapsedMs: 1200 });
  await client.command(command, "same-receipt");
  const result = await client.command(command, "same-receipt");
  assert.equal(result.jobs[0].artifacts[0].reviewMs, 1200);
  assert.equal(result.jobs[0].artifacts[1].reviewMs, 0);
  await assert.rejects(client.command({ ...command, elapsedMs: 1300 }, "same-receipt"));
  await assert.rejects(client.command({ ...command, elapsedMs: 60_001 }));
});
test("resumable private upload resumes acknowledged bytes after interruption and never signals close early", async () => {
  const fixture = createDirectorFixture();
  const normal = transport(fixture);
  const file = new File([new Uint8Array(5 * 1024 * 1024)], "synthetic-footage.mp4", {
    type: "video/mp4",
  });
  let transfers = 0;
  const client = createDirectorClient(async (url, init) => {
    if (init?.method === "PUT" && ++transfers === 2) throw new Error("Synthetic connection loss");
    return normal(url, init);
  });
  const files = await client.prepare([file]);
  const created = await client.command({
    action: "create",
    brief: { story: "Synthetic coastal interview", targetSeconds: 60, mustUse: "", omit: "" },
    files,
  });
  const job = created.jobs[1];
  assert.equal(job.safeToClose, false);
  await assert.rejects(
    client.resume(job, [file], new AbortController().signal, () => {}),
    /connection loss/,
  );
  const saved = (await client.snapshot()).jobs[1];
  assert.equal(saved.sources[0].offset, 4 * 1024 * 1024);
  assert.equal(saved.safeToClose, false);
  await assert.rejects(
    client.resume(
      saved,
      [new File(["different bytes"], file.name)],
      new AbortController().signal,
      () => {},
    ),
    /same original/,
  );
  const recovered = (await client.resume(saved, [file], new AbortController().signal, () => {}))
    .jobs[1];
  assert.equal(recovered.safeToClose, true);
  assert.equal(recovered.state, "queued");
  assert.equal(recovered.sources[0].offset, file.size);
});
test("private preview rejects unsigned, external, expired and mismatched render grants", async () => {
  const fixture = createDirectorFixture();
  const fetcher = transport(fixture);
  const client = createDirectorClient(fetcher);
  const job = (await client.snapshot()).jobs[0];
  const artifact = job.artifacts[0];
  const grant = await client.playback(job, artifact);
  assert.equal((await fetcher("/api/studio/director/media/artifact_episode")).status, 403);
  for (const patch of [
    { url: "https://public.invalid/video.mp4" },
    { url: "https://director.invalid/api/studio/director/media/artifact_episode" },
    { expiresAt: new Date(0).toISOString() },
    { renderVersion: "stale" },
    { expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
  ])
    assert.throws(() =>
      domain.parsePlayback(
        { ...grant, url: `https://director.invalid${grant.url}`, ...patch },
        artifact,
      ),
    );
});
test("API errors do not surface response-body credentials", async () => {
  const client = createDirectorClient(
    async () => new Response("token=private-do-not-display", { status: 503 }),
  );
  await assert.rejects(
    client.snapshot(),
    (error) => !error.message.includes("private-do-not-display"),
  );
});
