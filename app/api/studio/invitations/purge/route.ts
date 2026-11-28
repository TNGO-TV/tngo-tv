import { env } from "cloudflare:workers";
import { createClerkClient } from "@clerk/backend";
import { getD1 } from "../../../../../db";
import { requireInvitationOwner as requireStudioOwner } from "../../../../../lib/server/invitations-auth";
import { getMediaBucket } from "../../../../../lib/server/storage";
import { runAccountPurgeBatch } from "../../../../../lib/server/account-deletion";
import type { ClerkEnvironment } from "../../../../../lib/server/clerk-configuration";
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const secret = (env as ClerkEnvironment).CLERK_SECRET_KEY;
  if (!secret) return Response.json({ error: "CLERK_UNAVAILABLE" }, { status: 503 });
  const clerk = createClerkClient({ secretKey: secret });
  return Response.json(
    await runAccountPurgeBatch(getD1(), getMediaBucket(), (id) => clerk.users.deleteUser(id)),
    { headers: { "cache-control": "private, no-store" } },
  );
}
