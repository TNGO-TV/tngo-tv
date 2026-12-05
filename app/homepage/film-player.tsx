import { lazy, Suspense } from "react";
import type { FilmPlayerProps } from "../watch/film-player";

const Player = lazy(() =>
  import("../watch/film-player").then(({ FilmPlayer }) => ({ default: FilmPlayer })),
);

// A page of empty or image-only slots has no playback controls to load.
// Show the supplied poster while a published film's player is loading.
export function FilmPlayer(
  props: Pick<FilmPlayerProps, "title" | "endpoint" | "poster" | "priorityPoster">,
) {
  return (
    <Suspense
      fallback={
        props.poster ? (
          <img
            src={props.poster}
            alt={props.title}
            loading={props.priorityPoster ? "eager" : "lazy"}
            fetchPriority={props.priorityPoster ? "high" : undefined}
          />
        ) : null
      }
    >
      <Player {...props} />
    </Suspense>
  );
}
