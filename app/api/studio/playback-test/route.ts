import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { getMediaBucket } from "../../../../lib/server/storage";

import { getCustomerContext } from "../../../../lib/server/customer-context";
import master from "../../../../lib/server/studio-playback-master.json";
const TEST_STORAGE_KEY = "tngo/private-checks/owner/playback-v2.mp4";
const assetId = "asset_owner_playback_check";

export async function POST(request: Request) {
  if (!getCustomerContext()?.user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in required.", 401);
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  const db = getD1();

  const bytes = Uint8Array.from(atob(master), (character) => character.charCodeAt(0));
  const sha256 = await sha256Hex(bytes.buffer);
  const now = new Date().toISOString();

  await getMediaBucket().put(TEST_STORAGE_KEY, bytes, {
    httpMetadata: {
      contentType: "video/mp4",
      cacheControl: "private, no-store",
    },
    customMetadata: {
      owner: "TNGO TV",
      purpose: "playback-system-test",
      sha256,
    },
  });

  await db.batch([
    db
      .prepare(
        `INSERT INTO media_assets (id,organization_id,kind,status,archive_provider,storage_key,filename,mime_type,byte_size,sha256,duration_ms,created_by,created_at,updated_at)
      VALUES(?,?,'video_master','ready','r2_private_test',?,'playback-check.mp4','video/mp4',?,?,10000,?,?,?)
      ON CONFLICT(id) DO UPDATE SET byte_size=excluded.byte_size,sha256=excluded.sha256,updated_at=excluded.updated_at`,
      )
      .bind(
        assetId,
        auth.organizationId,
        TEST_STORAGE_KEY,
        bytes.byteLength,
        sha256,
        auth.actor,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
      VALUES(?,?,?,'media.system_test.installed','media_asset',?,?,?,?)`,
      )
      .bind(
        "audit_" + crypto.randomUUID(),
        auth.organizationId,
        auth.actor,
        assetId,
        requestId(request),
        JSON.stringify({ byteSize: bytes.byteLength, sha256 }),
        now,
      ),
  ]);
  return Response.json(
    {
      ready: true,
      playbackUrl: "/api/studio/playback-test",
      archive: { provider: "r2_private_test", byteSize: bytes.byteLength, sha256 },
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}

export async function GET(request: Request) {
  if (!getCustomerContext()?.user)
    return apiError("AUTHENTICATION_REQUIRED", "Sign in required.", 401);
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const object = await getMediaBucket().get(TEST_STORAGE_KEY);
  if (!object) return apiError("PLAYBACK_CHECK_MISSING", "Install the playback check first.", 404);
  return new Response(object.body, {
    headers: {
      "content-type": "video/mp4",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-length": String(object.size),
    },
  });
}
