import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { CREATOR_SIGN_UP_PATH } from "../../lib/domain/creator-signup";
import { getCreatorHomeRows, type CreatorHomeRows } from "../../lib/server/creator-home";
import { AgeGateBoundary } from "../age-gate";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/creators.json";
import { creatorHomeBindings } from "./creators-exact-bindings";
export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators | TNGO TV",
};
export const dynamic = "force-dynamic";
export default async function CreatorsPage() {
  let rows: CreatorHomeRows = { films: [], stories: [], flares: [] };
  try {
    rows = await getCreatorHomeRows();
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.creators.index", error);
    }
    /* The frame's branded slots remain visible. */
  }
  const frames = layouts as unknown as RouteLayouts;
  return (
    <>
      <AgeGateBoundary />
      <FigmaLayoutView
        layouts={frames}
        bindings={creatorHomeBindings(frames,CREATOR_SIGN_UP_PATH, {
          Films: rows.films[0],
          Stories: rows.stories[0],
          Flares: rows.flares[0],
        })}
      />
    </>
  );
}
