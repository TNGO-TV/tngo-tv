import { StudioDirectory } from "../studio-directory";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--academy.json";

const destinations = {
  "Manage paywalls": "/course-studio",
  "Open Course Studio": "/course-studio",
};

export default function AcademyStudio() {
  return (
    <StudioDirectory layouts={layouts as unknown as RouteLayouts} destinations={destinations} />
  );
}
