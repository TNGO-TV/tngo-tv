import type { Metadata } from "next";
import { CREATOR_SIGN_UP_PATH } from "../../lib/domain/creator-signup";
import { getCreatorHomeRows, type CreatorHomeRows } from "../../lib/server/creator-home";
import { AgeGateBoundary } from "../age-gate";
import { FrameFooter } from "../frame-footer";
import { SiteHeader } from "../site-header";
import { CreatorHero, CreatorRow, CreatorTiles } from "./creator-rows";
import "../public-frame.css";
import "./creators.css";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
};

export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  let rows: CreatorHomeRows = { films: [], stories: [], flares: [] };
  try { rows = await getCreatorHomeRows(); } catch { /* every row keeps its placeholder tiles */ }
  return <><AgeGateBoundary /><SiteHeader /><main className="creatorHome">
    <CreatorHero id="creator-home-title" title="Creators">
      <a className="creatorPrimary" href={CREATOR_SIGN_UP_PATH}>Get started</a>
    </CreatorHero>
    <CreatorRow id="creator-films" title="Films" empty={!rows.films.length}><CreatorTiles kind="film" items={rows.films} /></CreatorRow>
    <CreatorRow id="creator-stories" title="Stories" panel empty={!rows.stories.length}><CreatorTiles kind="story" items={rows.stories} /></CreatorRow>
    <CreatorRow id="creator-flares" title="Flares" empty={!rows.flares.length}><CreatorTiles kind="flare" items={rows.flares} /></CreatorRow>
    <FrameFooter />
  </main></>;
}
