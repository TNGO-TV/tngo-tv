import { readMobileSession } from "../../../../../lib/server/mobile-session";

export async function GET(request: Request) {
  const session = await readMobileSession(request);
  return Response.json(session, {
    headers: { "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
