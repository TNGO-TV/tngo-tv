/** Synthetic contract simulator only. Never import into app/, lib/server/ or worker/. */
import {
  artifactKinds,
  binding,
  DIRECTOR_CONTRACT,
  parseSnapshot,
  sameRender,
  type DirectorCommand,
  type DirectorSnapshot,
  type DirectorJob,
} from "../../lib/domain/director";

export const syntheticDirector = (): DirectorSnapshot =>
  parseSnapshot({
    contract: DIRECTOR_CONTRACT,
    enabled: true,
    fixture: true,
    role: "director",
    jobs: [
      {
        id: "harbor",
        revision: 1,
        title: "Harbor restoration · synthetic editorial",
        brief: {
          story: "How volunteers restored the harbor path.",
          targetSeconds: 120,
          mustUse: "Volunteer interview and opening walk",
          omit: "Unverified attendance estimates",
        },
        state: "review",
        safeToClose: true,
        sources: [
          {
            id: "source_1",
            filename: "synthetic-harbor.mp4",
            bytes: 24,
            offset: 24,
            durable: true,
            fingerprint: "a".repeat(64),
          },
        ],
        artifacts: artifactKinds.map((kind, index) => ({
          artifactId: `artifact_${kind}`,
          renderVersion: "render_1",
          sha256: String(index + 1).repeat(64),
          kind,
          title: kind === "vertical" ? "Volunteer voices · 9:16" : `Harbor ${kind}`,
          rationale:
            "Open with the volunteer's account, then show the restored path. Omit unverified numbers; preserve the source's meaning.",
          status: "pending",
          reviewMs: 0,
          editMs: 0,
          reworkMs: 0,
        })),
        revisions: [
          { revision: 1, note: "Initial synthetic cut. All artifacts await separate review." },
        ],
        newsroomDraft: null,
      },
    ],
  });
export function createDirectorFixture(initial = syntheticDirector()) {
  let snapshot = structuredClone(initial);
  const receipts = new Map<string, { body: string; result: DirectorSnapshot }>();
  const grants = new Map<
    string,
    { jobId: string; artifactId: string; renderVersion: string; sha256: string; expiresAt: number }
  >();
  const respond = (status: number, body: unknown) =>
    Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
  const saved = () => respond(200, parseSnapshot(structuredClone(snapshot)));
  return {
    snapshot: () => structuredClone(snapshot),
    async fetch(request: Request): Promise<Response> {
      const role = request.headers.get("x-fixture-role");
      if (!role) return respond(401, {});
      if (role !== "director") return respond(403, {});
      const url = new URL(request.url);
      if (!url.pathname.startsWith("/api/studio/director")) return respond(404, {});
      if (request.method !== "GET" && request.headers.get("origin") !== url.origin)
        return respond(403, {});
      if (url.pathname.startsWith("/api/studio/director/media/")) {
        const grant = grants.get(url.searchParams.get("token") ?? "");
        const artifact = snapshot.jobs
          .find((job) => job.id === grant?.jobId)
          ?.artifacts.find((item) => item.artifactId === grant?.artifactId);
        if (
          !grant ||
          !artifact ||
          grant.expiresAt <= Date.now() ||
          !sameRender(grant, artifact) ||
          url.pathname !== `/api/studio/director/media/${artifact.artifactId}`
        )
          return respond(403, {});
        return respond(200, { fixtureMedia: artifact.kind }); // Harness supplies generated local bytes after grant validation.
      }
      const upload = /^\/api\/studio\/director\/jobs\/([^/]+)\/sources\/([^/]+)$/.exec(
        url.pathname,
      );
      if (upload && request.method === "PUT") {
        const job = snapshot.jobs.find((item) => item.id === upload[1]);
        const source = job?.sources.find((item) => item.id === upload[2]);
        if (!job || !source) return respond(404, {});
        if (
          job.state !== "uploading" ||
          source.fingerprint !== request.headers.get("x-source-fingerprint") ||
          source.offset !== Number(request.headers.get("upload-offset"))
        )
          return respond(409, {});
        const bytes = (await request.arrayBuffer()).byteLength;
        if (!bytes || bytes > 4 * 1024 * 1024 || source.offset + bytes > source.bytes)
          return respond(400, {});
        source.offset += bytes;
        source.durable = source.offset === source.bytes;
        return saved();
      }
      const playback = /^\/api\/studio\/director\/jobs\/([^/]+)\/playback$/.exec(url.pathname);
      if (playback && request.method === "POST") {
        const job = snapshot.jobs.find((item) => item.id === playback[1]);
        const body = (await request.json()) as ReturnType<typeof binding>;
        const artifact = job?.artifacts.find((item) => item.artifactId === body.artifactId);
        if (!job || !artifact) return respond(404, {});
        if (job.state !== "review" || !sameRender(artifact, body)) return respond(409, {});
        const token = crypto.randomUUID();
        const expiresAt = Date.now() + 60_000;
        grants.set(token, { jobId: job.id, ...binding(artifact), expiresAt });
        return respond(200, {
          contract: DIRECTOR_CONTRACT,
          ...binding(artifact),
          url: `/api/studio/director/media/${artifact.artifactId}?token=${token}`,
          expiresAt: new Date(expiresAt).toISOString(),
          contentType:
            artifact.kind === "vtt"
              ? "text/vtt"
              : artifact.kind === "thumbnail"
                ? "image/png"
                : "video/mp4",
        });
      }
      if (url.pathname !== "/api/studio/director") return respond(404, {});
      if (request.method === "GET") return saved();
      if (request.method !== "POST") return respond(405, {});
      const bodyText = await request.text();
      const command = JSON.parse(bodyText) as DirectorCommand;
      const key = request.headers.get("idempotency-key");
      if (!key) return respond(400, {});
      const receipt = receipts.get(key);
      if (receipt)
        return receipt.body === bodyText ? respond(200, receipt.result) : respond(409, {});
      if (command.action === "create") {
        if (!command.files.length || command.files.length > 20 || !command.brief.story.trim())
          return respond(400, {});
        const job: DirectorJob = {
          id: `job_${snapshot.jobs.length + 1}`,
          revision: 1,
          title: command.brief.story.slice(0, 80),
          brief: command.brief,
          state: "uploading",
          safeToClose: false,
          sources: command.files.map((file, index) => ({
            id: `source_${index}`,
            filename: file.filename,
            bytes: file.bytes,
            fingerprint: file.fingerprint,
            offset: 0,
            durable: false,
          })),
          artifacts: [],
          revisions: [{ revision: 1, note: "Producer brief saved; waiting for originals." }],
          newsroomDraft: null,
        };
        snapshot.jobs.push(job);
      } else {
        const job = snapshot.jobs.find((item) => item.id === command.jobId);
        if (!job) return respond(404, {});
        if (job.revision !== command.expectedRevision) return respond(409, {});
        if (command.action === "close_upload") {
          if (job.sources.some((source) => !source.durable)) return respond(409, {});
          job.safeToClose = true;
          job.state = "queued";
        } else {
          const artifact = job.artifacts.find((item) => item.artifactId === command.artifactId);
          if (!artifact || job.state !== "review" || !sameRender(artifact, command))
            return respond(409, {});
          if (command.action === "review") {
            if (command.decision === "changes_requested" && !command.note.trim())
              return respond(400, {});
            artifact.status = command.decision;
          } else if (command.action === "record_time") {
            if (
              !Number.isSafeInteger(command.elapsedMs) ||
              command.elapsedMs < 0 ||
              command.elapsedMs > 60_000
            )
              return respond(400, {});
            artifact[`${command.kind}Ms`] += command.elapsedMs;
          } else if (command.action === "revise") {
            if (!command.note.trim()) return respond(400, {});
            job.revision++;
            job.newsroomDraft = null;
            // A fixture render appears immediately. No encoder or durable worker is exercised.
            job.artifacts = job.artifacts.map((item, index) => ({
              ...item,
              renderVersion: `render_${job.revision}`,
              sha256: (index + job.revision).toString(16).slice(-1).repeat(64),
              status: "pending",
              editMs: 0,
              reviewMs: 0,
              reworkMs: 0,
            }));
            job.revisions.push({ revision: job.revision, note: command.note });
          } else return respond(400, {});
        }
      }
      snapshot = parseSnapshot(snapshot);
      receipts.set(key, { body: bodyText, result: structuredClone(snapshot) });
      return saved();
    },
  };
}
