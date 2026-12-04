import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { embedClient, embedRequest, type EmbedClient } from "@/lib/server/embed-client";
import { publishedFilm } from "@/lib/server/published-film";
import { createStreamPlaybackToken, streamSignedHlsUrl } from "@/lib/server/cloudflare-stream";
import { getD1 } from "@/db";
import { issueMuxPlayback } from "@/lib/server/mux-playback";
import { confirmedMoments } from "@/lib/server/zinzan-timeline";
import { EmbedPlayer } from "../../embed-player";

export const dynamic = "force-dynamic";

export default async function EmbedPage({
  params,
}: {
  params: Promise<{ key: string; video: string }>;
}) {
  const { key, video } = await params;
  const client = embedClient(env.TNGO_EMBED_CLIENTS, key, await headers());
  const request = embedRequest.getStore();
  if (!client || !request) notFound();
  // RSC and HTML rendering share this request's one authorized film lookup and signature.
  const media = await (request.media ??= loadMedia(video, client));
  if (!media) notFound();
  return <EmbedPlayer {...media} />;
}

async function loadMedia(video: string, client: EmbedClient) {
  const film = await publishedFilm(video, client.channelId);
  if (!film) return null;
  const moments = confirmedMoments(video, client);
  const source = await (
    film.videoProvider === "mux"
      ? issueMuxPlayback(getD1(), film.assetId)
      : createStreamPlaybackToken(film.providerAssetId).then(streamSignedHlsUrl)
  ).catch(() => null);
  return { title: film.title, channel: film.channelName, source: source ?? undefined, moments };
}
