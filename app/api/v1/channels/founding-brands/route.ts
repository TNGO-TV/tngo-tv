import { getVerifiedFoundingBrandChannels } from "../../../../../lib/server/founding-brand-channels";

export async function GET() {
  const channels = await getVerifiedFoundingBrandChannels();

  return Response.json(
    { channels },
    { headers: { "cache-control": "private, no-store" } },
  );
}
