import { DEFAULT_SHOP_CMS } from "../../../../lib/domain/shop-cms";
import { getShopCmsState, saveShopCms } from "../../../../lib/server/shop-cms";
import { readJsonBody, JsonBodyError } from "../../../../lib/server/json-body";
import { logError, logEvent } from "../../../../lib/server/log";
import { requireStudioOwner } from "../../../../lib/server/studio";

export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const state = await getShopCmsState();
    return Response.json(state, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    logError("shop.cms.read", error, { request, status: 500 });
    return Response.json({ error: "CMS_UNAVAILABLE" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;

    const body = (await readJsonBody(request, 65536)) as {
      action?: "save_draft" | "publish" | "reset_defaults";
      data?: unknown;
    };
    const action = body?.action ?? "save_draft";
    const actor = auth.actor || "studio-owner";

    const next = await saveShopCms({
      data: action === "reset_defaults" ? DEFAULT_SHOP_CMS : body?.data,
      publish: action === "publish" || action === "reset_defaults",
      actor,
    });

    logEvent("shop.cms.saved", { request, status: 200 });
    return Response.json(next, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return Response.json({ error: error.code }, { status: 400 });
    }
    logError("shop.cms.save", error, { request, status: 500 });
    return Response.json({ error: "CMS_SAVE_FAILED" }, { status: 500 });
  }
}
