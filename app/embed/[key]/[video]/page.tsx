import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { embedClient } from "@/lib/server/embed-client";
import { publishedFilm } from "@/lib/server/published-film";
import { createStreamPlaybackToken, streamSignedHlsUrl } from "@/lib/server/cloudflare-stream";
import { confirmedMoments } from "@/lib/server/zinzan-timeline";
import { EmbedPlayer } from "../../embed-player";

export const dynamic = "force-dynamic";

export default async function EmbedPage({ params }: { params: Promise<{ key: string; video: string }> }) {
  const { key, video } = await params;
  const client = embedClient(env.TNGO_EMBED_CLIENTS, key, await headers());
  if (!client) notFound();
  const film = await publishedFilm(video, client.channelId);
  if (!film) notFound();
  const moments = confirmedMoments(video, client);
  const source = await createStreamPlaybackToken(film.providerAssetId).then(streamSignedHlsUrl).catch(() => undefined);
  return <EmbedPlayer title={film.title} channel={film.channelName} source={source} moments={moments} />;
}
