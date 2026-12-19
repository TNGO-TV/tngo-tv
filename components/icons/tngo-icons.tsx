import type { ReactElement } from "react";
import {
  TNGO_ICON_ACTIVE_LIME,
  TNGO_ICON_GRID,
  TNGO_ICON_NAMES,
  TNGO_ICON_OUTER_RADIUS,
  TNGO_ICON_SPECS,
  TNGO_ICON_STROKE_LINECAP,
  TNGO_ICON_STROKE_LINEJOIN,
  TNGO_ICON_STROKE_RADIUS,
  TNGO_ICON_STROKE_WIDTH,
  TNGO_ICON_VIEWBOX,
  type TngoIconCategory,
  type TngoIconName,
  type TngoIconPathSpec,
  type TngoIconSpec,
} from "../../lib/icons/tngo-icon-specs";

export {
  TNGO_ICON_ACTIVE_LIME,
  TNGO_ICON_GRID,
  TNGO_ICON_NAMES,
  TNGO_ICON_OUTER_RADIUS,
  TNGO_ICON_SPECS,
  TNGO_ICON_STROKE_LINECAP,
  TNGO_ICON_STROKE_LINEJOIN,
  TNGO_ICON_STROKE_RADIUS,
  TNGO_ICON_STROKE_WIDTH,
  TNGO_ICON_VIEWBOX,
};
export type { TngoIconCategory, TngoIconName, TngoIconPathSpec, TngoIconSpec };

export interface TngoIconProps {
  /** Pixel width & height (16, 20, 24, 32 recommended). Defaults to 24. */
  size?: number;
  /** Toggle between idle outline and locked/solid active state. Defaults to false. */
  active?: boolean;
  /** Stroke/fill color. Defaults to "currentColor". */
  color?: string;
  /** Optional CSS class applied to the root `<svg>`. */
  className?: string;
  /** Accessible label. When provided, sets `role="img"`; otherwise `aria-hidden="true"`. */
  "aria-label"?: string;
}

export interface TngoDynamicIconProps extends TngoIconProps {
  name: TngoIconName;
}

/**
 * Proprietary TNGO Web SVG Icon renderer.
 * Draws directly from the shared 24x24 TNGO rounded-square spec (`lib/icons/tngo-icon-specs.ts`).
 */
export function TngoIcon({
  name,
  size = TNGO_ICON_GRID,
  active = false,
  color = "currentColor",
  className,
  "aria-label": ariaLabel,
}: TngoDynamicIconProps): ReactElement {
  const spec = TNGO_ICON_SPECS[name];
  const paths = active ? spec.active : spec.idle;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={TNGO_ICON_VIEWBOX}
      width={size}
      height={size}
      fill="none"
      className={className}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      focusable="false"
      data-tngo-icon={name}
      data-tngo-state={active ? "active" : "idle"}
    >
      {paths.map((path, index) =>
        path.mode === "fill" ? (
          <path
            key={index}
            d={path.d}
            fill={color}
            stroke="none"
            fillRule={path.fillRule}
            clipRule={path.fillRule}
          />
        ) : (
          <path
            key={index}
            d={path.d}
            fill="none"
            stroke={color}
            strokeWidth={path.strokeWidth ?? TNGO_ICON_STROKE_WIDTH}
            strokeLinecap={TNGO_ICON_STROKE_LINECAP}
            strokeLinejoin={TNGO_ICON_STROKE_LINEJOIN}
          />
        ),
      )}
    </svg>
  );
}

function makeIcon(name: TngoIconName) {
  function NamedTngoIcon(props: TngoIconProps): ReactElement {
    return <TngoIcon name={name} {...props} />;
  }
  NamedTngoIcon.displayName = TNGO_ICON_SPECS[name].componentName;
  return NamedTngoIcon;
}

// Part 1 — Hero Proprietary Social Action Icons
export const TngoHitIcon = makeIcon("hit");
export const TngoMissIcon = makeIcon("miss");
export const TngoFlipIcon = makeIcon("flip");
export const TngoBunkerIcon = makeIcon("bunker");

// Part 2A — 5 Primary Bottom Tabs
export const TngoHomeIcon = makeIcon("home");
export const TngoFeedIcon = makeIcon("feed");
export const TngoWatchIcon = makeIcon("watch");
export const TngoStoreIcon = makeIcon("store");
export const TngoEventsIcon = makeIcon("events");

// Part 2B — Watch Sub-Tabs & Content
export const TngoSquadIcon = makeIcon("squad");
export const TngoRangeDayIcon = makeIcon("range-day");
export const TngoFeaturedIcon = makeIcon("featured");
export const TngoAcademyIcon = makeIcon("academy");

// Part 2C — Messaging & Zero-Access Security
export const TngoMessagesIcon = makeIcon("messages");
export const TngoGroupSquadIcon = makeIcon("group-squad");
export const TngoE2eeLockIcon = makeIcon("e2ee-lock");
export const TngoDisappearingTimerIcon = makeIcon("disappearing-timer");

// Part 2D — Commerce, Events & Utility
export const TngoSearchIcon = makeIcon("search");
export const TngoAlertsIcon = makeIcon("alerts");
export const TngoStageGuideIcon = makeIcon("stage-guide");
export const TngoOfflineSavedIcon = makeIcon("offline-saved");
export const TngoFflShieldIcon = makeIcon("ffl-shield");
export const TngoExternalHandoffIcon = makeIcon("external-handoff");
export const TngoMoreMenuIcon = makeIcon("more-menu");
export const TngoReportFlagIcon = makeIcon("report-flag");
export const TngoBlockUserIcon = makeIcon("block-user");
export const TngoShareIcon = makeIcon("share");
