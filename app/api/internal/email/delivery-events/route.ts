import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { failInvitationDelivery } from "../../../../../lib/server/invitation-delivery";
import { sha256Hex } from "../../../../../lib/server/crypto";
import { readBoundedJson } from "../../../../../lib/server/brand-studio";
/** SES event destination via an authenticated API destination. Never accept unsigned SNS bodies. */
export async function POST(request: Request) {
  const expected = (env as unknown as { SES_EVENT_TOKEN?: string }).SES_EVENT_TOKEN;
  const received = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (
    !expected ||
    expected.length < 32 ||
    (await sha256Hex(received)) !== (await sha256Hex(expected))
  )
    return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
  try {
    const body = await readBoundedJson<{ eventType?: string; mail?: { messageId?: string } }>(
      request,
      65536,
    );
    if (
      !["Bounce", "Complaint"].includes(body.eventType ?? "") ||
      typeof body.mail?.messageId !== "string" ||
      body.mail.messageId.length > 256
    )
      return Response.json({ error: "EVENT_INVALID" }, { status: 400 });
    await failInvitationDelivery(
      getD1(),
      body.mail.messageId,
      body.eventType as "Bounce" | "Complaint",
    );
    return Response.json({ received: true });
  } catch {
    return Response.json({ error: "EVENT_INVALID" }, { status: 400 });
  }
}
