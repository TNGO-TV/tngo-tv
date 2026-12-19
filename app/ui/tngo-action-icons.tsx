import type { ReactNode } from "react";
import { TNGO_ICON_SPECS, type TngoIconPathSpec } from "../../lib/icons/tngo-icon-specs";
import {
  TngoBunkerIcon,
  TngoFlipIcon,
  TngoHitIcon,
  TngoMissIcon,
} from "../../components/icons/tngo-icons";

function renderSpecPaths(paths: readonly TngoIconPathSpec[]): ReactNode {
  return (
    <>
      {paths.map((item, idx) => (
        <path
          key={idx}
          d={item.d}
          fill={item.mode === "fill" ? "currentColor" : "none"}
          stroke={item.mode === "stroke" ? "currentColor" : "none"}
          fillRule={item.fillRule}
        />
      ))}
    </>
  );
}

/**
 * Shared TNGO proprietary rounded-square action icon paths (24x24 viewBox) for Hit, Miss, Flip, and Bunker.
 * Backed by the single-source-of-truth specs in lib/icons/tngo-icon-specs.ts.
 */
export const TNGO_ACTION_PATHS = {
  hit: renderSpecPaths(TNGO_ICON_SPECS.hit.idle),
  miss: renderSpecPaths(TNGO_ICON_SPECS.miss.idle),
  flip: renderSpecPaths(TNGO_ICON_SPECS.flip.idle),
  bunker: renderSpecPaths(TNGO_ICON_SPECS.bunker.idle),
} as const;

export type TngoActionKind = keyof typeof TNGO_ACTION_PATHS;

export function TngoActionIcon({
  kind,
  size = 18,
  active = false,
  className,
}: {
  kind: TngoActionKind;
  size?: number;
  active?: boolean;
  className?: string;
}): ReactNode {
  if (kind === "hit") return <TngoHitIcon size={size} active={active} className={className} />;
  if (kind === "miss") return <TngoMissIcon size={size} active={active} className={className} />;
  if (kind === "flip") return <TngoFlipIcon size={size} active={active} className={className} />;
  return <TngoBunkerIcon size={size} active={active} className={className} />;
}
