import { AssentFixture, RightsFixture } from "./assent";
import React from "react";
import { createRoot } from "react-dom/client";
import Homepage from "../../../app/studio/homepage/page";
import Enquiries from "../../../app/studio/enquiries/page";
import Partners from "../../../app/studio/partners/page";
import Review from "../../../app/studio/media-review/page";
import Processing from "../../../app/studio/processing/page";
import StudioApp from "../../../app/brand-studio/studio-app";
const ChannelStudio = () => <StudioApp kind="channel" />;
import Brands from "../../../app/studio/brands/page";
import Preview from "../../../app/brand-studio/brand-media-private-preview";
import Appearance from "../../../app/brand-studio/channel-appearance";
import "../../../app/brand-studio/studio-tools.css";
const pages: Record<string, React.ReactNode> = {
  "/fixture/assent": <AssentFixture />,
  "/fixture/rights": <RightsFixture />,
  "/channel-studio": <ChannelStudio />,
  "/studio/media-review": <Review />,
  "/studio/homepage": <Homepage />,
  "/studio/enquiries": <Enquiries />,
  "/studio/partners": <Partners />,
  "/studio/processing": <Processing />,
  "/fixture/preview": (
    <Preview
      channelSlug="pof-usa"
      mediaId="media_missing"
      title="Private fixture film"
      artwork={null}
      disclosure="Local private fixture"
    />
  ),
  "/studio/brands": <Brands />,
  "/fixture/artwork": (
    <Appearance
      channelSlug="pof-usa"
      canEdit={!location.search.includes("viewer")}
      isOwner={!location.search.includes("viewer")}
    />
  ),
};
createRoot(document.getElementById("root")!).render(pages[location.pathname] ?? <Brands />);
