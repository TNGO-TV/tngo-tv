"use client";
import {
  FigmaLayoutView,
  type DeviceBindings,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brands--_slug.json";

// Static geometry is a cacheable module. Only the live bindings cross the RSC boundary.
export function BrandChannelFrame({ bindings }: { bindings: DeviceBindings }) {
  return <FigmaLayoutView layouts={layouts as unknown as RouteLayouts} bindings={bindings} />;
}
