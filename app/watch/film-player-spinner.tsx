"use client";
import "./film-player.css";

/**
 * The film player's loading spinner, also shown by the Watch loading screen. A client module, so
 * the Watch loading screen takes the player's stylesheet from the client build like the player
 * does, instead of the server build emitting a second copy of it.
 */
export function FilmPlayerSpinner({
  label,
  playing = false,
}: {
  label: string;
  playing?: boolean;
}) {
  return playing ? (
    <span className="filmPlayerSpinner" role="progressbar" aria-label={label} aria-busy="true" />
  ) : (
    <span className="filmPlayerSpinner" role="status" aria-label={label} />
  );
}
