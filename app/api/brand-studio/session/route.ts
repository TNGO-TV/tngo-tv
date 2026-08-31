import { env } from "cloudflare:workers";
import { channelSecretEncryptionConfigured } from "../../../../lib/server/channel-secret-envelope";
import { requireBrandStudio } from "../../../../lib/server/brand-studio";
import { youtubeOauthConfigured } from "../../../../lib/server/youtube";

export async function GET(request: Request) {
  const auth = await requireBrandStudio(request);
  if (auth.response) return auth.response;

  return Response.json(
    {
      actor: auth.principal.actor,
      isOwner: auth.principal.isOwner,
      channels: auth.principal.channels,
      config: {
        cloudflareHub: true,
        secureCredentialVault: channelSecretEncryptionConfigured(),
        youtubeOauth: youtubeOauthConfigured(),
        dispatchEnabled: env.SOCIAL_DISPATCH_ENABLED === "true",
        distributionMode: "screened_plans",
        liveIngest: ["rtmps", "srt"],
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
