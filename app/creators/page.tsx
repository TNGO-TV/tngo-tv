import type { Metadata } from "next";
import { CREATOR_SIGN_UP_PATH } from "../../lib/domain/creator-signup";
import { getCreatorHomeRows, type CreatorHomeRows } from "../../lib/server/creator-home";
import { AgeGateBoundary } from "../age-gate";
import { FrameFooter } from "../frame-footer";
import { SiteHeader } from "../site-header";
import { CreatorRow, CreatorTiles } from "./creator-rows";
import "../public-frame.css";
import "./creators.css";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
  description: "Make films. Share what you know. Build a channel with a point of view.",
};

export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  let rows: CreatorHomeRows = { channels: [], films: [], stories: [], flares: [] };
  try { rows = await getCreatorHomeRows(); } catch { /* every row keeps its placeholder tiles */ }
  return <><AgeGateBoundary /><SiteHeader /><main className="creatorHome">
    <section className="creatorHero" aria-labelledby="creator-home-title">
      <div className="creatorHeroMedia" data-slot="creator_hero" aria-hidden="true" />
      <div className="creatorHeroCopy">
        <h1 id="creator-home-title">THE NEXT STORY COULD BE YOURS.</h1>
        <p>Make films. Share what you know. Build a channel with a point of view.</p>
        <a className="creatorPrimary" href={CREATOR_SIGN_UP_PATH}>Become a creator</a>
      </div>
    </section>
    <CreatorRow id="creator-channels" title="Creators">
      <CreatorTiles kind="channel" items={rows.channels.map(channel => ({ id: channel.slug, title: channel.name, href: channel.href, image: channel.image, alt: channel.alt }))} />
    </CreatorRow>
    <CreatorRow id="creator-films" title="Films"><CreatorTiles kind="film" items={rows.films} /></CreatorRow>
    <CreatorRow id="creator-stories" title="Stories" panel><CreatorTiles kind="story" items={rows.stories} /></CreatorRow>
    <CreatorRow id="creator-flares" title="Flares"><CreatorTiles kind="flare" items={rows.flares} /></CreatorRow>
    <FrameFooter />
  </main></>;
}
