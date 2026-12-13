import { requireStudioOwner } from "../../../../../lib/server/studio";
import { readJsonBody, JsonBodyError } from "../../../../../lib/server/json-body";
import { logError, logEvent } from "../../../../../lib/server/log";
import {
  getFflDirectoryStats,
  upsertFflDealerBatch,
} from "../../../../../lib/server/ffl-directory";
import type { FflDealerRecord } from "../../../../../lib/domain/ffl-directory";

export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const stats = await getFflDirectoryStats();
    return Response.json(
      { stats },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    logError("shop.cms.dealers.stats", error, { request, status: 500 });
    return Response.json({ error: "UNAVAILABLE" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;

    const body = (await readJsonBody(request, 512 * 1024)) as {
      dealers?: unknown[];
    };
    if (!Array.isArray(body?.dealers) || body.dealers.length === 0) {
      return Response.json({ error: "DEALERS_REQUIRED" }, { status: 400 });
    }
    if (body.dealers.length > 500) {
      return Response.json({ error: "BATCH_TOO_LARGE" }, { status: 400 });
    }

    const sanitized: FflDealerRecord[] = [];
    for (const raw of body.dealers) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      const licenseNumber =
        typeof item.licenseNumber === "string" ? item.licenseNumber.trim().slice(0, 32) : "";
      const businessName =
        typeof item.businessName === "string" ? item.businessName.trim().slice(0, 140) : "";
      const state =
        typeof item.state === "string" ? item.state.trim().toUpperCase().slice(0, 2) : "";
      const zip = typeof item.zip === "string" ? item.zip.replace(/\D/g, "").slice(0, 5) : "";
      if (!licenseNumber || !businessName || !/^[A-Z]{2}$/.test(state) || zip.length < 5) {
        continue;
      }
      const lat =
        typeof item.latitude === "number" && Number.isFinite(item.latitude) ? item.latitude : null;
      const lng =
        typeof item.longitude === "number" && Number.isFinite(item.longitude)
          ? item.longitude
          : null;
      sanitized.push({
        licenseNumber,
        licenseType:
          typeof item.licenseType === "string" ? item.licenseType.trim().slice(0, 4) || "01" : "01",
        businessName,
        dbaName: typeof item.dbaName === "string" ? item.dbaName.trim().slice(0, 140) : "",
        street: typeof item.street === "string" ? item.street.trim().slice(0, 160) : "",
        city: typeof item.city === "string" ? item.city.trim().slice(0, 80) : "",
        state,
        zip,
        phone: typeof item.phone === "string" ? item.phone.trim().slice(0, 32) : "",
        latitude: lat,
        longitude: lng,
        fflOnFile: Boolean(item.fflOnFile),
        preferred: Boolean(item.preferred),
        transferFeeMinor:
          typeof item.transferFeeMinor === "number" && Number.isSafeInteger(item.transferFeeMinor)
            ? item.transferFeeMinor
            : null,
        active: true,
      });
    }

    if (sanitized.length === 0) {
      return Response.json({ error: "NO_VALID_DEALERS" }, { status: 400 });
    }

    const upserted = await upsertFflDealerBatch(sanitized);
    logEvent("shop.cms.dealers.import", { request, status: 200 });
    return Response.json(
      { ok: true, upserted },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return Response.json({ error: error.code }, { status: 400 });
    }
    logError("shop.cms.dealers.import", error, { request, status: 500 });
    return Response.json({ error: "IMPORT_FAILED" }, { status: 500 });
  }
}
