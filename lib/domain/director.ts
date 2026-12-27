/** A4 UI boundary proposal. This is not evidence of a connected render worker. */
export const DIRECTOR_CONTRACT = "tngo.director.v1" as const;
export const artifactKinds = ["episode", "teaser", "vertical", "thumbnail", "vtt"] as const;
export type ArtifactKind = (typeof artifactKinds)[number];
export type Brief = { story: string; targetSeconds: number; mustUse: string; omit: string };
export type RenderBinding = { artifactId: string; renderVersion: string; sha256: string };
export type Artifact = RenderBinding & {
  kind: ArtifactKind;
  title: string;
  rationale: string;
  status: "pending" | "approved" | "changes_requested";
  reviewMs: number;
  editMs: number;
  reworkMs: number;
};
export type Source = {
  id: string;
  filename: string;
  bytes: number;
  fingerprint: string;
  offset: number;
  durable: boolean;
};
export type DirectorJob = {
  id: string;
  revision: number;
  title: string;
  brief: Brief;
  state: "uploading" | "queued" | "rendering" | "review" | "failed" | "migration_required";
  safeToClose: boolean;
  sources: Source[];
  artifacts: Artifact[];
  revisions: Array<{ revision: number; note: string }>;
  newsroomDraft: null | {
    id: string;
    href: string;
    status: "draft";
    sources: Array<{ id: string; href: string }>;
  };
};
export type DirectorSnapshot = {
  contract: typeof DIRECTOR_CONTRACT;
  enabled: true;
  fixture: boolean;
  role: "director";
  jobs: DirectorJob[];
};
export type DirectorCommand =
  | {
      action: "create";
      brief: Brief;
      files: Array<{ filename: string; bytes: number; fingerprint: string }>;
    }
  | { action: "close_upload"; jobId: string; expectedRevision: number }
  | ({
      action: "review";
      jobId: string;
      expectedRevision: number;
      decision: "approved" | "changes_requested";
      note: string;
    } & RenderBinding)
  | ({ action: "revise"; jobId: string; expectedRevision: number; note: string } & RenderBinding)
  | ({
      action: "record_time";
      jobId: string;
      expectedRevision: number;
      kind: "review" | "edit" | "rework";
      elapsedMs: number;
    } & RenderBinding);
export type PlaybackGrant = RenderBinding & {
  contract: typeof DIRECTOR_CONTRACT;
  url: string;
  expiresAt: string;
  contentType: "video/mp4" | "image/png" | "text/vtt";
};

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Director contract: object required.");
  return value as Record<string, unknown>;
}
function text(value: unknown): asserts value is string {
  if (typeof value !== "string" || value.length > 20_000)
    throw new Error("Director contract: invalid text.");
}
function id(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,160}$/.test(value))
    throw new Error("Director contract: invalid identifier.");
}
function number(value: unknown, min = 0): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min)
    throw new Error("Director contract: invalid integer.");
}
function oneOf(value: unknown, values: readonly unknown[]) {
  if (!values.includes(value)) throw new Error("Director contract: unexpected value.");
}
function array(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > 100)
    throw new Error("Director contract: invalid collection.");
  return value;
}
function digest(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    throw new Error("Director contract: invalid digest.");
}
export function binding(value: Artifact): RenderBinding {
  return { artifactId: value.artifactId, renderVersion: value.renderVersion, sha256: value.sha256 };
}
export function sameRender(a: RenderBinding, b: RenderBinding) {
  return (
    a.artifactId === b.artifactId && a.renderVersion === b.renderVersion && a.sha256 === b.sha256
  );
}
function checkBinding(value: Record<string, unknown>) {
  id(value.artifactId);
  id(value.renderVersion);
  digest(value.sha256);
}
function normalizeJobState(value: unknown): DirectorJob["state"] {
  if (value === "migration-required" || value === "migration_required") return "migration_required";
  oneOf(value, ["uploading", "queued", "rendering", "review", "failed"]);
  return value as DirectorJob["state"];
}
export function parseSnapshot(value: unknown): DirectorSnapshot {
  const root = record(value);
  oneOf(root.contract, [DIRECTOR_CONTRACT]);
  oneOf(root.enabled, [true]);
  oneOf(root.role, ["director"]);
  oneOf(root.fixture, [true, false]);
  const jobIds = new Set();
  const normalizedJobs: DirectorJob[] = [];
  for (const item of array(root.jobs)) {
    const job = record(item);
    id(job.id);
    number(job.revision, 1);
    text(job.title);
    if (jobIds.has(job.id)) throw new Error("Director contract: duplicate job.");
    jobIds.add(job.id);
    const normalizedState = normalizeJobState(job.state);
    oneOf(job.safeToClose, [true, false]);
    const brief = record(job.brief);
    text(brief.story);
    text(brief.mustUse);
    text(brief.omit);
    number(brief.targetSeconds, 1);
    const sourceIds = new Set();
    for (const item of array(job.sources)) {
      const source = record(item);
      id(source.id);
      text(source.filename);
      number(source.bytes, 1);
      number(source.offset);
      digest(source.fingerprint);
      oneOf(source.durable, [true, false]);
      if (
        sourceIds.has(source.id) ||
        Number(source.offset) > Number(source.bytes) ||
        (source.durable && source.offset !== source.bytes)
      )
        throw new Error("Director contract: invalid source receipt.");
      sourceIds.add(source.id);
      if (job.safeToClose && !source.durable)
        throw new Error("Director contract: unsafe close receipt.");
    }
    if (job.safeToClose && (normalizedState === "uploading" || !sourceIds.size))
      throw new Error("Director contract: upload not durably queued.");
    if (normalizedState === "migration_required" && job.safeToClose)
      throw new Error("Director contract: migration-required job cannot be queued.");
    const artifactIds = new Set();
    for (const item of array(job.artifacts)) {
      const artifact = record(item);
      checkBinding(artifact);
      oneOf(artifact.kind, artifactKinds);
      text(artifact.title);
      text(artifact.rationale);
      oneOf(artifact.status, ["pending", "approved", "changes_requested"]);
      number(artifact.reviewMs);
      number(artifact.editMs);
      number(artifact.reworkMs);
      if (artifactIds.has(artifact.artifactId))
        throw new Error("Director contract: duplicate artifact.");
      artifactIds.add(artifact.artifactId);
    }
    for (const item of array(job.revisions)) {
      const revision = record(item);
      number(revision.revision, 1);
      text(revision.note);
    }
    if (job.newsroomDraft !== null) {
      const draft = record(job.newsroomDraft);
      id(draft.id);
      oneOf(draft.status, ["draft"]);
      if (draft.href !== `/studio/news?draft=${encodeURIComponent(draft.id as string)}`)
        throw new Error("Director contract: newsroom destination required.");
      const links = array(draft.sources);
      if (!links.length || links.length !== sourceIds.size)
        throw new Error("Director contract: draft sources missing.");
      const linked = new Set();
      for (const item of links) {
        const source = record(item);
        id(source.id);
        if (
          linked.has(source.id) ||
          !sourceIds.has(source.id) ||
          source.href !== `/studio?director=${job.id}&source=${source.id}`
        )
          throw new Error("Director contract: invalid source link.");
        linked.add(source.id);
      }
    }
    normalizedJobs.push({ ...(job as unknown as DirectorJob), state: normalizedState });
  }
  return { ...(root as unknown as DirectorSnapshot), jobs: normalizedJobs };
}
export function parsePlayback(
  value: unknown,
  expected: RenderBinding,
  now = Date.now(),
): PlaybackGrant {
  const grant = record(value);
  checkBinding(grant);
  oneOf(grant.contract, [DIRECTOR_CONTRACT]);
  if (!sameRender(grant as unknown as RenderBinding, expected))
    throw new Error("The preview belongs to a different render. Refresh the job.");
  text(grant.url);
  text(grant.expiresAt);
  const url = new URL(grant.url);
  // Media stays behind the same-origin authenticated signed-content boundary.
  if (
    url.origin !== "https://director.invalid" ||
    !/^\/api\/studio\/director\/media\/[a-zA-Z0-9_-]+$/.test(url.pathname) ||
    !url.searchParams.get("token")
  )
    throw new Error("Director contract: private signed playback required.");
  const expiry = Date.parse(grant.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now || expiry > now + 15 * 60_000)
    throw new Error("Private preview has expired. Request a fresh preview.");
  oneOf(grant.contentType, ["video/mp4", "image/png", "text/vtt"]);
  return value as PlaybackGrant;
}
