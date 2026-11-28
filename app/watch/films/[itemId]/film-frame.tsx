"use client";

import {
  FigmaLayoutView,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import { bindDevices, type frameTree } from "../../../figma-layouts/bind";
import { bindFooter } from "../../../figma-layouts/footer";
import { FilmPlayer } from "../../film-player";
import { useFilmActions } from "../../film-actions";
import type { WatchTile } from "../../watch-ui";
import layouts from "../../../figma-layouts/data/watch--films--_itemId.json";

export type FilmFrameFilm = {
  id: string;
  title: string;
  channelName: string;
  channelHref: string;
  endpoint: string;
  captionsEndpoint?: string;
  poster?: string;
  moreHref: string;
};
type Tree = ReturnType<typeof frameTree>;

/** The film's player slot: the desktop/TV Tile's Media, or the phone's "Film 16:9" box. */
function playerSlot(tree: Tree) {
  const content = tree.section("Content") ?? tree.root;
  const tile = tree.children(content).find((node) => tree.base(node) === "Tile");
  return tile
    ? tree.find(tile, "Media")[0]
    : tree
        .descendants(tree.root)
        .find((node) => node.text === null && tree.base(node) === "Film 16:9");
}
function video(slot: string | undefined) {
  return slot
    ? document.querySelector<HTMLVideoElement>(`[data-figma-node="${CSS.escape(slot)}"] video`)
    : null;
}

/** /watch/films/[itemId] (Player frames): the film plays in the frame's 16:9 slot; title and
 * channel, Captions / Full screen, Flip · Hit · Miss · Bunker and the brand's other films bind
 * to the frame's own layers. */
export function FilmFrame({ film, more }: { film: FilmFrameFilm; more: WatchTile[] }) {
  const path = `/watch/films/${encodeURIComponent(film.id)}`;
  const actions = useFilmActions({ title: film.title, path, filmId: film.id });
  const frames = layouts as unknown as RouteLayouts;
  const slots: Record<string, string | undefined> = {};
  const bindings = bindDevices(frames, (tree, set, device) => {
    bindFooter(tree, set);
    const slot = playerSlot(tree);
    slots[device] = slot?.id;
    set(slot, {
      element: (
        <FilmPlayer
          priorityPoster
          title={film.title}
          endpoint={film.endpoint}
          captionsEndpoint={film.captionsEndpoint}
          poster={film.poster}
          progressEndpoint={`/api/v1/watch/progress?film=${encodeURIComponent(film.id)}`}
        />
      ),
    });
    const content = tree.section("Content") ?? tree.root;
    const tile = tree.children(content).find((node) => tree.base(node) === "Tile");
    if (tile) {
      set(tree.textNamed(tile, "Title"), { text: film.title, heading: "h1" });
      set(tree.textNamed(tile, "Meta"), { text: film.channelName, href: film.channelHref });
    } else {
      set(
        tree
          .descendants(tree.root)
          .find((node) => node.text !== null && tree.base(node) === "Film title"),
        { text: film.title, heading: "h1", grow: true },
      );
      set(
        tree.descendants(content).find((node) => node.text === "TNGO TV"),
        { text: film.channelName, href: film.channelHref },
      );
    }
    const button = (label: string) =>
      tree.find(tree.root, "Button").find((node) => tree.textIn(node)?.text === label);
    const act = (label: string, binding: NodeBinding) => {
      const node = button(label);
      set(node, { label, ...binding });
    };
    const failed = (kind: string) => actions.retry?.kind === kind;
    act("Flip", { onClick: () => void actions.flip(), pressed: actions.state.flipped });
    act("Hit", {
      onClick: () => void actions.save("hit", actions.state.reaction !== "hit"),
      pressed: actions.state.reaction === "hit",
      disabled: actions.busy,
    });
    act("Miss", {
      onClick: () => void actions.save("miss", actions.state.reaction !== "miss"),
      pressed: actions.state.reaction === "miss",
      disabled: actions.busy,
    });
    act("Bunker", {
      onClick: () => void actions.save("bunker", !actions.state.bunker),
      pressed: actions.state.bunker,
      disabled: actions.busy,
    });
    for (const kind of ["Flip", "Hit", "Miss", "Bunker"])
      if (failed(kind.toLowerCase())) {
        const node = button(kind);
        set(node && tree.textIn(node), { text: "Retry" });
        set(node, {
          label: `Retry ${kind}`,
          onClick: () =>
            void (kind === "Flip"
              ? actions.flip()
              : actions.save(actions.retry!.kind as "hit", actions.retry!.active)),
        });
      }
    act("Full screen", {
      onClick: () => {
        const element = video(slots[device]);
        void (element?.requestFullscreen?.() ?? Promise.resolve()).catch(() => undefined);
      },
    });
    act("Captions", {
      onClick: () => {
        const track = video(slots[device])?.textTracks[0];
        if (track) track.mode = track.mode === "showing" ? "hidden" : "showing";
      },
    });
    const films = tree.section("Films");
    if (films) {
      const header = tree.find(films, "Row header")[0];
      if (header) set(tree.find(header, "More")[0], { href: film.moreHref });
      tree.find(films, "Tile").forEach((node: LayoutNode, index) => {
        const item = more[index];
        if (!item) return;
        set(node, { href: item.href, label: item.title });
        set(tree.find(node, "Media")[0], { image: { src: item.image, alt: "" } });
        set(tree.textNamed(node, "Title"), { text: item.title });
        set(tree.textNamed(node, "Meta"), { text: item.channelName });
      });
    }
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
