import type { ReactNode } from "react";

/**
 * Shared TNGO tactical action icon paths (24x24 viewBox) for Hit, Miss, Flip, and Bunker.
 * Used across Watch, Social Flares, Social Stories, Comments, and Bunker navigation.
 */
export const TNGO_ACTION_PATHS = {
  /** Precision crosshair bullseye — Hit (like / on-target). */
  hit: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
    </>
  ),
  /** Struck-through target — Miss (dislike / off-target). */
  miss: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M8.5 8.5 15.5 15.5M15.5 8.5 8.5 15.5" />
    </>
  ),
  /** Bold dual repost arrows — Flip (share / boost to followers). */
  flip: (
    <>
      <path d="M17 3 21 7l-4 4" />
      <path d="M3 11V9a2 2 0 0 1 2-2h16" />
      <path d="M7 21 3 17l4-4" />
      <path d="M21 13v2a2 2 0 0 1-2 2H3" />
    </>
  ),
  /** Reinforced tactical bunker / vault — Bunker (save for later). */
  bunker: (
    <>
      <path d="M3 19.5h18" />
      <path d="M4.5 19.5V12a7.5 7.5 0 0 1 15 0v7.5" />
      <path d="M9 19.5v-5a3 3 0 0 1 6 0v5" />
      <path d="M8 9.5h8" />
    </>
  ),
} as const;

export type TngoActionKind = keyof typeof TNGO_ACTION_PATHS;

export function TngoActionIcon({
  kind,
  size = 18,
  className,
}: {
  kind: TngoActionKind;
  size?: number;
  className?: string;
}): ReactNode {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {TNGO_ACTION_PATHS[kind]}
    </svg>
  );
}
