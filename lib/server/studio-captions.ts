import { readPageCursor, cursorPage } from "../domain/page-cursor";
import { logError } from "./log";
import { getD1 } from "../../db";
import {
  BrandStudioInputError,
  type BrandStudioChannel,
  type BrandStudioPrincipal,
} from "./brand-studio";
import { validateVtt } from "./studio-vtt";
import type { StudioCaptionProvider } from "./studio-mux-captions";
type Scope = { channel: BrandStudioChannel; principal: BrandStudioPrincipal };
type Row = {
  createdAt: string;
  mediaId: string;
  title: string;
  assetId: string;
  provider: string;
  providerId: string;
  status: string | null;
  source: string | null;
  language: string | null;
  vtt: string | null;
  vttSha256: string | null;
  providerTrackId: string | null;
  version: number | null;
  generationKey: string | null;
  generationCount: number | null;
};

const BCP47_LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

function normalizeCaptionLanguage(value: unknown): string {
  if (value === undefined || value === null || value === "") return "en";
  if (typeof value !== "string")
    throw new BrandStudioInputError(
      "CAPTION_LANGUAGE_INVALID",
      "Choose a valid caption language code.",
      400,
    );
  const trimmed = value.trim();
  if (!BCP47_LANGUAGE.test(trimmed))
    throw new BrandStudioInputError(
      "CAPTION_LANGUAGE_INVALID",
      "Choose a valid caption language code.",
      400,
    );
  return trimmed;
}

async function captionSha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function buildRevisionToken(
  assetId: string,
  language: string,
  version: number,
  vttSha256: string,
): string {
  return `${assetId}:${language}:${version}:${vttSha256}`;
}

const sql = `SELECT media.created_at AS createdAt,media.id AS mediaId,media.title,asset.id AS assetId,asset.video_provider AS provider,asset.provider_asset_id AS providerId,
 captions.status,captions.source,captions.language,captions.vtt,captions.vtt_sha256 AS vttSha256,captions.provider_track_id AS providerTrackId,captions.version,captions.generation_key AS generationKey,captions.generation_count AS generationCount
 FROM official_channel_media media JOIN media_assets asset ON asset.id=media.archive_asset_id AND asset.organization_id=media.organization_id
 LEFT JOIN studio_media_captions captions ON captions.media_id=media.id AND captions.asset_id=asset.id AND captions.channel_id=media.channel_id AND captions.organization_id=media.organization_id
 WHERE media.organization_id=? AND media.channel_id=? AND media.media_kind='video' AND media.inclusion_status<>'excluded'`;

export async function listStudioCaptions(
  scope: Scope,
  provider?: StudioCaptionProvider,
  cursor?: string | null,
) {
  const db = getD1();
  const scopeKey = `captions:${scope.principal.organizationId}:${scope.channel.id}`;
  const after = readPageCursor(cursor, scopeKey, () => {
    throw new BrandStudioInputError("INVALID_CURSOR", "Refresh the captions list.", 400);
  });
  const rows = await db
    .prepare(
      sql +
        " AND (? IS NULL OR media.created_at<? OR (media.created_at=? AND media.id<?)) ORDER BY media.created_at DESC,media.id DESC LIMIT 201",
    )
    .bind(
      scope.principal.organizationId,
      scope.channel.id,
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[0] ?? null,
      after?.[1] ?? null,
    )
    .all<Row>();
  const page = cursorPage(rows.results, 200, scopeKey, (row) => [row.createdAt, row.mediaId]);
  for (const row of page) {
    if (
      provider &&
      row.source === "mux" &&
      ["processing", "uncertain"].includes(row.status ?? "") &&
      row.generationKey
    ) {
      try {
        const vtt = await provider.read(row.providerId, row.generationKey);
        if (vtt === null) continue;
        validateVtt(vtt);
        const digest = await captionSha256(vtt);
        const result = await db
          .prepare(
            "UPDATE studio_media_captions SET vtt=?,vtt_sha256=?,status='ready',version=version+1,updated_at=? WHERE media_id=? AND channel_id=? AND asset_id=? AND generation_key=? AND version=?",
          )
          .bind(
            vtt,
            digest,
            new Date().toISOString(),
            row.mediaId,
            scope.channel.id,
            row.assetId,
            row.generationKey,
            row.version,
          )
          .run();
        if (result.meta.changes) {
          row.vtt = vtt;
          row.vttSha256 = digest;
          row.status = "ready";
          row.version = (row.version ?? 0) + 1;
        }
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError"))
          logError("studio.captions.refresh", error);

        /* Keep the scoped receipt retryable; never expose provider errors or signed URLs. */
      }
    }
  }
  const items = page.map(
    ({
      mediaId,
      title,
      assetId,
      status,
      source,
      language,
      vtt,
      vttSha256,
      providerTrackId,
      version,
    }) => {
      const lang = language ?? "en";
      const ver = version ?? 0;
      const digest = vttSha256 ?? "";
      return {
        mediaId,
        title,
        assetId,
        status: status ?? "missing",
        source,
        language: lang,
        vtt: vtt ?? "",
        vttSha256: digest,
        providerTrackId: providerTrackId ?? null,
        version: ver,
        revisionToken: digest ? buildRevisionToken(assetId, lang, ver, digest) : null,
      };
    },
  );
  return Object.assign(items, { nextCursor: page.nextCursor });
}

export async function saveStudioCaptions(
  scope: Scope,
  input: Record<string, unknown>,
  provider?: StudioCaptionProvider,
) {
  const db = getD1();
  const row = await db
    .prepare(sql + " AND media.id=? LIMIT 1")
    .bind(scope.principal.organizationId, scope.channel.id, String(input.mediaId ?? ""))
    .first<Row>();
  if (!row) throw new BrandStudioInputError("MEDIA_NOT_FOUND", "Film unavailable.", 404);
  if (input.version !== (row.version ?? 0))
    throw new BrandStudioInputError("CAPTIONS_CHANGED", "Refresh captions.", 409);
  if (input.action !== undefined && !["generate", "upload"].includes(String(input.action)))
    throw new BrandStudioInputError("CAPTION_ACTION_INVALID", "Choose upload or generate.", 400);
  const language = normalizeCaptionLanguage(input.language ?? row.language);
  const automatic = input.action === "generate";
  const vtt = automatic
    ? ""
    : typeof input.vtt === "string"
      ? input.vtt.replace(/\r\n?/g, "\n")
      : "";
  if (!automatic) validateVtt(vtt);
  if (automatic && (!provider || row.provider !== "mux"))
    throw new BrandStudioInputError("CAPTIONS_UNAVAILABLE", "Captions unavailable.", 503);
  if (
    automatic &&
    row.source === "mux" &&
    ["reserved", "processing", "uncertain"].includes(row.status ?? "")
  )
    return {
      status: row.status,
      assetId: row.assetId,
      language: row.language ?? language,
      version: row.version ?? 0,
      vttSha256: row.vttSha256 ?? "",
      revisionToken: row.vttSha256
        ? buildRevisionToken(row.assetId, row.language ?? language, row.version ?? 0, row.vttSha256)
        : null,
    };
  if (automatic && (row.generationCount ?? 0) >= 5)
    throw new BrandStudioInputError("CAPTION_LIMIT", "Caption request limit reached.", 429);
  const key = `captions_${crypto.randomUUID()}`,
    now = new Date().toISOString(),
    vttSha256 = automatic ? "" : await captionSha256(vtt);
  const saved = await db
    .prepare(
      `INSERT INTO studio_media_captions(media_id,organization_id,channel_id,asset_id,status,source,language,vtt,vtt_sha256,provider_track_id,generation_key,generation_count,updated_by,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,NULL,?,?,?,?) ON CONFLICT(media_id) DO UPDATE SET asset_id=excluded.asset_id,status=excluded.status,source=excluded.source,language=excluded.language,vtt=excluded.vtt,vtt_sha256=excluded.vtt_sha256,provider_track_id=NULL,generation_key=excluded.generation_key,generation_count=CASE WHEN studio_media_captions.asset_id<>excluded.asset_id THEN excluded.generation_count ELSE studio_media_captions.generation_count+excluded.generation_count END,version=studio_media_captions.version+1,updated_by=excluded.updated_by,updated_at=excluded.updated_at
 WHERE (studio_media_captions.generation_count+excluded.generation_count<=5 OR studio_media_captions.asset_id<>excluded.asset_id) AND studio_media_captions.channel_id=excluded.channel_id AND studio_media_captions.organization_id=excluded.organization_id AND (studio_media_captions.version=? OR studio_media_captions.asset_id<>excluded.asset_id)
 RETURNING version`,
    )
    .bind(
      row.mediaId,
      scope.principal.organizationId,
      scope.channel.id,
      row.assetId,
      automatic ? "reserved" : "ready",
      automatic ? "mux" : "upload",
      language,
      vtt,
      vttSha256,
      key,
      automatic ? 1 : 0,
      scope.principal.actor,
      now,
      row.version ?? 0,
    )
    .first<{ version: number }>();
  if (!saved) throw new BrandStudioInputError("CAPTIONS_CHANGED", "Refresh captions.", 409);
  if (automatic) {
    try {
      await provider!.generate(row.providerId, key);
      await db
        .prepare(
          "UPDATE studio_media_captions SET status='processing' WHERE media_id=? AND generation_key=? AND status='reserved'",
        )
        .bind(row.mediaId, key)
        .run();
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        logError("studio.captions.generate", error);

      await db
        .prepare(
          "UPDATE studio_media_captions SET status='uncertain' WHERE media_id=? AND generation_key=? AND status='reserved'",
        )
        .bind(row.mediaId, key)
        .run();
    }
  }
  const version = Number(saved.version);
  return {
    status: automatic ? "processing" : "ready",
    assetId: row.assetId,
    language,
    version,
    vttSha256,
    revisionToken: vttSha256 ? buildRevisionToken(row.assetId, language, version, vttSha256) : null,
  };
}

// Opli supplies timed text, not a provider track. Convert only SRT timing lines,
// preserving numeric cue labels and punctuation in the spoken text.
export async function handoffCaptions(text: string, srt: boolean, language: unknown) {
  const normalized = text
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  const vtt = srt
    ? "WEBVTT\n\n" +
      normalized
        .split(/\n{2,}/)
        .map((block) => {
          const lines = block.split("\n");
          const index = /^\d+$/.test(lines[0]) ? 1 : 0;
          lines[index] = (lines[index] ?? "").replace(
            /^(\d{2,}:\d\d:\d\d),(\d{3} --> \d{2,}:\d\d:\d\d),(\d{3})$/,
            "$1.$2.$3",
          );
          return lines.join("\n");
        })
        .join("\n\n")
    : normalized;
  validateVtt(vtt);
  const lang = normalizeCaptionLanguage(language);
  return { vtt, language: lang, vttSha256: await captionSha256(vtt) };
}
