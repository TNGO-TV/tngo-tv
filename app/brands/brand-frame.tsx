import type { DeviceBindings, RouteLayouts } from "../figma-layouts/figma-layout-view";
import { BrandDirectoryFrame } from "./brand-directory-frame";
import { BrandChannelFrame } from "../manufacturers/brand-channel-frame";

/** The server uses the layout to bind approved data. Send only those bindings
 * to the browser. Both frames load their own immutable geometry from Vite. */
export function BrandFrame({
  layouts,
  bindings,
}: {
  layouts: RouteLayouts;
  bindings: DeviceBindings;
}) {
  return layouts.route === "/brands" ? (
    <BrandDirectoryFrame bindings={bindings} />
  ) : (
    <BrandChannelFrame bindings={bindings} />
  );
}
