import type { Metadata } from "next";
import { notFound } from "next/navigation";
import React from "react";
import { recordedShow } from "../../../lib/server/live-shows";
import { AgeGateBoundary } from "../../age-gate";
import { TngoPlayer } from "../../player/tngo-player";
import Link from "../../visitor-navigation";
import { ShowProductCard } from "../show-product";
import { ShowRow } from "../show-row";
import "../../ui/photo-page.css";
import "../live-shopping.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ showId: string }> };
const readShow = React.cache(recordedShow);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { showId } = await params;
  const show = await readShow(showId);
  if (!show) return {};
  return {
    title: `${show.title} | Live Shopping | TNGO TV`,
    description: `Watch ${show.title} from ${show.brand} with ${show.host}, and shop the products in the show.`,
    alternates: { canonical: `/live-shopping/${encodeURIComponent(show.id)}` },
  };
}

/** A past show: its recording and the products that were in it, at today's store price. */
export default async function PastShowPage({ params }: Props) {
  const { showId } = await params;
  const show = await readShow(showId);
  if (!show) notFound();
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <div className="showRecording">
        <TngoPlayer
          mode="film"
          title={show.title}
          endpoint={`/api/v1/live-shopping/shows/${encodeURIComponent(show.id)}/playback`}
          poster={show.image}
          priorityPoster
        />
      </div>
      <div className="tv-container showRecordingTitle">
        <header className="channelTitle">
          <h1>{show.title}</h1>
          <p>
            {show.brand}, with {show.host}
          </p>
        </header>
        <Link prefetch={false} href="/live-shopping" className="tv-btn-ghost">
          Go to Live Shopping
        </Link>
      </div>
      {show.products.length > 0 ? (
        <ShowRow id="recording-products" title="Shop this show">
          {show.products.map((product) => (
            <li key={product.id}>
              <ShowProductCard product={product} />
            </li>
          ))}
        </ShowRow>
      ) : null}
    </main>
  );
}
