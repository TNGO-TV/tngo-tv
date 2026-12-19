import type { ReactElement } from "react";
import Svg, { Path } from "react-native-svg";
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
} from "../../../lib/icons/tngo-icon-specs.ts";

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
  /** Stroke/fill color. Defaults to "#F4F5EF". */
  color?: string;
  /** Native accessibility label (also accepts web-compatible `aria-label`). */
  accessibilityLabel?: string;
  "aria-label"?: string;
  /** Optional React Native test identifier. */
  testID?: string;
}

export interface TngoDynamicIconProps extends TngoIconProps {
  name: TngoIconName;
}

/**
 * Proprietary TNGO React Native SVG Icon renderer (`react-native-svg`).
 * Consumes the exact same 24x24 TNGO rounded-square path specs as Web (`lib/icons/tngo-icon-specs.ts`).
 */
export function TngoIcon({
  name,
  size = TNGO_ICON_GRID,
  active = false,
  color = "#F4F5EF",
  accessibilityLabel,
  "aria-label": ariaLabel,
  testID,
}: TngoDynamicIconProps): ReactElement {
  const spec = TNGO_ICON_SPECS[name];
  const paths = active ? spec.active : spec.idle;
  const label = accessibilityLabel ?? ariaLabel;

  return (
    <Svg
      width={size}
      height={size}
      viewBox={TNGO_ICON_VIEWBOX}
      fill="none"
      accessible={Boolean(label)}
      accessibilityRole={label ? "image" : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
      testID={testID}
    >
      {paths.map((path, index) =>
        path.mode === "fill" ? (
          <Path
            key={index}
            d={path.d}
            fill={color}
            stroke="none"
            fillRule={path.fillRule}
            clipRule={path.fillRule}
          />
        ) : (
          <Path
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
    </Svg>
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
