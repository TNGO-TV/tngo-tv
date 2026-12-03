import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../../db";
import { requireViewer } from "../../../../../../lib/server/request";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { socialJson } from "../../../../../../lib/server/social-http";
import {
  readZinzanLink,
  zinzanLinkSettings,
} from "../../../../../../lib/server/zinzan/zinzan-link";
import { muxPlaybackConfigured, muxPlaybackIdFor } from "../../../../../../lib/server/mux-playback";
import { streamAssetPlaybackConfigured } from "../../../../../../lib/server/cloudflare-stream";
import { findPlayableOfficialFilm } from "../playback/route";

const issue = "/v1/services/tngo/zinzan/shopper";
const fields: Record<string, string[]> = {
  "timeline.read": [],
  "cart.read": [],
  "cart.add": ["product_id"],
  "checkout.submit": ["action"],
};
const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "private, no-store" } });

async function assertion(key: string, member: string, body: string) {
  const encoder = new TextEncoder();
  const claims = JSON.stringify({
    aud: "tngo-film-shopper",
    body_sha256: await sha256Hex(body),
    iat: Math.floor(Date.now() / 1000),
    method: "POST",
    nonce: crypto.randomUUID().replaceAll("-", ""),
    role: "member",
    target: issue,
    tenant_id: "00000000-0000-0000-0000-000000000001",
    user_id: member,
    v: 1,
  });
  const encoded = btoa(claims).replace(/=/g, "").replaceAll("+", "-").replaceAll("/", "_");
  const secret = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    secret,
    encoder.encode("tervory-user-v1\n" + encoded),
  );
  return (
    encoded + "." + Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("")
  );
}

export async function POST(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const auth = await requireViewer(request);
  if (auth.response) return auth.response;
  const { itemId } = await context.params;
  const vars = env as unknown as Record<string, unknown>;
  const tank = zinzanLinkSettings(vars);
  const edge =
    typeof vars.ZINZAN_SHOPPER_ORIGIN === "string" && URL.parse(vars.ZINZAN_SHOPPER_ORIGIN);
  if (!tank || !edge || edge.protocol !== "https:" || edge.href !== edge.origin + "/")
    return answer({}, 404);
  let input;
  try {
    input = await socialJson(request, 2048);
  } catch {
    return answer({}, 400);
  }
  const operation = input.operation;
  if (
    typeof operation !== "string" ||
    !Object.hasOwn(fields, operation) ||
    Object.keys(input).some((k) => k !== "operation" && !fields[operation].includes(k)) ||
    fields[operation].some((k) => !(k in input))
  )
    return answer({}, 400);
  const key = request.headers.get("Idempotency-Key");
  if (
    ["cart.add", "checkout.submit"].includes(operation) &&
    (!key || !/^[a-zA-Z0-9_-]{1,128}$/.test(key))
  )
    return answer({}, 400);
  try {
    const film = await findPlayableOfficialFilm(itemId);
    if (!film) return answer({}, 404);
    if (
      film.videoProvider === "mux" &&
      (!muxPlaybackConfigured() || !(await muxPlaybackIdFor(getD1(), film.assetId)))
    )
      return answer({}, 503);
    if (
      film.videoProvider === "cloudflare_stream" &&
      !streamAssetPlaybackConfigured(film.providerAssetId)
    )
      return answer({}, 503);
    const channel = { id: film.channelId, slug: film.channelSlug };
    const transport = (url: string, init: RequestInit) =>
      fetch(url, { ...init, redirect: "manual" });
    const binding = await readZinzanLink(tank, channel, transport);
    if (binding.state !== "linked") return answer({}, binding.state === "unavailable" ? 503 : 404);
    const member = await sha256Hex("tngo-film-shopper\n" + auth.principal.userEmail);
    const scope = {
      binding_id: binding.bindingId,
      channel_id: channel.id,
      film_id: itemId,
      cart_id: await sha256Hex(JSON.stringify([member, binding.bindingId, itemId])),
      operation,
    };
    const body = JSON.stringify(scope);
    const issued = await transport(tank.tankOrigin + issue, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + tank.serviceToken,
        "Content-Type": "application/json",
        "X-Tervory-User-Assertion": await assertion(tank.serviceToken, member, body),
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!issued.ok) return answer({}, issued.status === 403 ? 403 : 503);
    const proof = (await issued.json()) as Record<string, unknown>;
    if (
      Object.entries(scope).some(([k, v]) => proof[k] !== v) ||
      proof.member_id !== member ||
      typeof proof.authority !== "string" ||
      typeof proof.tenant_id !== "string"
    )
      return answer({}, 503);
    const grant = {
      ...scope,
      member_id: member,
      authority: proof.authority,
      tenant_id: proof.tenant_id,
    };
    const result = await transport(edge.origin + "/v1/zinzan/film-shopper/" + operation, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
      body: JSON.stringify({
        grant,
        ...Object.fromEntries(fields[operation].map((k) => [k, input[k]])),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!result.ok)
      return answer({}, [403, 404, 409, 422].includes(result.status) ? result.status : 503);
    const data = (await result.json()) as Record<string, unknown>;
    const exposed =
      operation === "timeline.read"
        ? ["video_id", "version", "moments"]
        : operation === "checkout.submit"
          ? ["id", "checkout_url"]
          : operation === "cart.add"
            ? ["lines", "confirmed_line", "cart_revision", "next_action"]
            : ["lines"];
    return answer(Object.fromEntries(exposed.map((k) => [k, data[k]])));
  } catch {
    return answer({}, 503);
  }
}
