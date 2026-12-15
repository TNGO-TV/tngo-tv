/** studio.artifact-review.v1 at Opli cf2f83497626325cbda182fe7153d167669e986f. */
export const ARTIFACT_CONTRACT = "studio.artifact-review.v1";
export const ARTIFACT_DECISIONS = {
  approve: "approve",
  revise: "request_changes",
} as const;
export type ArtifactDecision = (typeof ARTIFACT_DECISIONS)[keyof typeof ARTIFACT_DECISIONS];
export type ArtifactKind = "episode" | "teaser_highlights" | "thumbnail" | "captions";
export type ArtifactEvent = {
  id: string;
  request_id: string;
  role: "reviewer" | "producer";
  version: string;
  manifest_sha256: string;
  artifact: string;
  sha256: string;
  kind: ArtifactKind;
  decision: ArtifactDecision;
  decided_at: number;
  previous_decision_id: string | null;
};
export type ReviewArtifact = {
  artifact: string;
  sha256: string;
  kind: ArtifactKind;
  decision: ArtifactEvent | null;
};
export type ArtifactCatalog = {
  contract: typeof ARTIFACT_CONTRACT;
  project_id: string;
  role: "reviewer" | "producer" | "viewer";
  can_decide: boolean;
  version: string;
  manifest_sha256: string;
  artifacts: ReviewArtifact[];
};
const hash = /^[a-f0-9]{64}$/;
const id = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const eventId = /^[a-f0-9]{32}$/;
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid artifact review response.");
  return value as Record<string, unknown>;
}
function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}
export function parseArtifactCatalog(
  value: unknown,
  project: string,
  version: string,
): ArtifactCatalog {
  const raw = record(value);
  if (
    raw.contract !== ARTIFACT_CONTRACT ||
    raw.project_id !== project ||
    raw.version !== version ||
    !matches(raw.version, id) ||
    !matches(raw.manifest_sha256, hash) ||
    !["reviewer", "producer", "viewer"].includes(String(raw.role)) ||
    raw.can_decide !== (raw.role === "reviewer" || raw.role === "producer") ||
    !Array.isArray(raw.artifacts)
  )
    throw new Error("Refresh the current artifact decisions.");
  const manifest = raw.manifest_sha256;
  const seen = new Set<string>();
  const artifacts = raw.artifacts.map((value): ReviewArtifact => {
    const row = record(value);
    const patterns: Record<ArtifactKind, RegExp> = {
      episode: /^(?:pilot|multicam)-[A-Za-z0-9_-]+-(?:landscape|vertical)\.mp4$/,
      teaser_highlights: /^(?:teaser|highlights)-[A-Za-z0-9_-]+-(?:landscape|vertical)\.mp4$/,
      thumbnail: /^[A-Za-z0-9_-]+-(?:landscape|vertical)-thumbnail\.png$/,
      captions: /^[A-Za-z0-9_-]+\.(?:srt|vtt)$/,
    };
    const kind = row.kind as ArtifactKind;
    if (
      !Object.hasOwn(patterns, kind) ||
      !matches(row.artifact, patterns[kind]) ||
      !matches(row.sha256, hash) ||
      seen.has(row.artifact)
    )
      throw new Error("Invalid current artifact.");
    seen.add(row.artifact);
    let decision: ArtifactEvent | null = null;
    if (row.decision !== null) {
      const event = record(row.decision);
      if (
        !matches(event.id, eventId) ||
        !matches(event.request_id, id) ||
        !["reviewer", "producer"].includes(String(event.role)) ||
        event.version !== version ||
        event.manifest_sha256 !== raw.manifest_sha256 ||
        event.artifact !== row.artifact ||
        event.sha256 !== row.sha256 ||
        event.kind !== kind ||
        !Object.values(ARTIFACT_DECISIONS).some((decision) => decision === event.decision) ||
        typeof event.decided_at !== "number" ||
        !Number.isFinite(event.decided_at) ||
        event.decided_at <= 0 ||
        (event.previous_decision_id !== null && !matches(event.previous_decision_id, eventId))
      )
        throw new Error("Artifact decision does not match this render.");
      decision = {
        id: event.id,
        request_id: event.request_id,
        role: event.role as ArtifactEvent["role"],
        version,
        manifest_sha256: manifest,
        artifact: row.artifact,
        sha256: row.sha256,
        kind,
        decision: event.decision as ArtifactDecision,
        decided_at: event.decided_at,
        previous_decision_id: event.previous_decision_id as string | null,
      };
    }
    return { artifact: row.artifact, sha256: row.sha256, kind, decision };
  });
  return {
    contract: ARTIFACT_CONTRACT,
    project_id: project,
    role: raw.role as ArtifactCatalog["role"],
    can_decide: raw.can_decide as boolean,
    version,
    manifest_sha256: manifest,
    artifacts,
  };
}
