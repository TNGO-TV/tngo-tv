import { StudioDirectory } from "../studio-directory";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--brands.json";

const destinations: Record<string, string> = {
  "Manage capacity": "/studio/brands/capacity",
  "Open Channel Studio": "/channel-studio",
  "Upload media": "/studio/intake",
  "Review media": "/studio/media-review",
  "Open enquiries": "/studio/enquiries",
};

export default function BrandsStudio() {
  return (
    <StudioDirectory layouts={layouts as unknown as RouteLayouts} destinations={destinations} />
  );
}
