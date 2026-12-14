import { notFound } from "next/navigation";
import { embedRequest, type EmbedClient } from "@/lib/server/embed-client";
import { publishedFilm } from "@/lib/server/published-film";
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
  const { video } = await params;
  // The Worker authorized this request (the iframe document or its RSC follow-up) for one client.
  const request = embedRequest.getStore();
  const client = request?.client;
  if (!client || !request) notFound();
  // RSC and HTML rendering share this request's one authorized film lookup and signature.
  const media = await (request.media ??= loadMedia(video, client));
  if (!media) notFound();
  return <EmbedPlayer {...media} client={{ name: client.name, logo: client.logo }} />;
}

async function loadMedia(video: string, client: EmbedClient) {
  const film = await publishedFilm(video, client.channelId);
  if (!film) return null;
  const moments = confirmedMoments(video, client);
  const source =
    film.videoProvider === "mux"
      ? await issueMuxPlayback(getD1(), film.assetId).catch(() => null)
      : null;
  return { title: film.title, channel: film.channelName, source: source ?? undefined, moments };
}
