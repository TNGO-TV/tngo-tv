import { requireSameOrigin } from "../../../../lib/server/request";

/** Fail closed before reading contact data or acquiring any database/provider binding. */
export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  return Response.json(
    { error: "GUEST_CHECKOUT_PAUSED", message: "Guest checkout is currently unavailable." },
    { status: 503, headers: { "cache-control": "private, no-store" } },
  );
}
