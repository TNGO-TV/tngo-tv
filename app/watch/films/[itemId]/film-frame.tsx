"use client";

import {
  FigmaLayoutView,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import { bindDevices, type frameTree } from "../../../figma-layouts/bind";
import { bindFooter } from "../../../figma-layouts/footer";
import type { ZinzanExperience } from "../../zinzan-overlay";
import { enterFilmFullscreen, FilmPlayer } from "../../film-player";
import { useFilmActions } from "../../film-actions";
import type { WatchTile } from "../../watch-ui";
import layouts from "../../../figma-layouts/data/watch--films--_itemId.json";

import { usePublishedShopping } from "./published-shopping";
import { useState } from "react";
import type { shopFrames, CheckoutPreview } from "./shop-frames";
import { bindFilmSurfaces } from "./film-surfaces";
export type FilmFrameFilm = {
  frameEligible?: boolean;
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
export function FilmFrame({
  film,
  more,
  zinzan,
  checkoutPreview,
  shoppingLayouts,
}: {
  film: FilmFrameFilm;
  more: WatchTile[];
  zinzan?: ZinzanExperience;
  checkoutPreview?: CheckoutPreview;
  shoppingLayouts?: typeof shopFrames;
}) {
  const published = usePublishedShopping(film.id, !zinzan && film.frameEligible !== false);
  zinzan ??= published?.experience;
  if (published) shoppingLayouts ??= published.layouts;
  const path = `/watch/films/${encodeURIComponent(film.id)}`;
  const actions = useFilmActions({ title: film.title, path, filmId: film.id });
  const [shopState, setShopState] = useState<"dots" | "detail" | "added" | "cart-error">("dots");
  const frames = (zinzan && shoppingLayouts
    ? shoppingLayouts[checkoutPreview ?? shopState]
    : layouts) as unknown as RouteLayouts;
  const slots: Record<string, string | undefined> = {};
  const bindings = bindDevices(frames, (tree, set, device) => {
    bindFooter(tree, set);
    const slot = playerSlot(tree);
    slots[device] = slot?.id;
    if (zinzan && shoppingLayouts) bindFilmSurfaces(tree, device, set);
    if (slot && film.frameEligible !== false) {
      // The phone may name the same media and tile differently. Match their
      // positions in the player subtree across device and shopping layouts.
      let ancestor: LayoutNode | undefined = slot;
      let depth = 0;
      while (ancestor) {
        set(ancestor, { renderKey: `published-film-${depth++}` });
        ancestor = ancestor.parent ? tree.byId.get(ancestor.parent) : undefined;
      }
    }
    if (zinzan && slot) {
      for (const dot of tree.sections("Zin.Zan dot")) set(dot, { externalSlot: true });
      const layer = tree.section("Zin.Zan overlay");
      set(layer, { anchor: "zinzan-tracked-layer" });
      const panel = tree.section("Zin.Zan panel");
      set(panel, {
        externalSlot: !checkoutPreview,
        anchor: checkoutPreview ? "zinzan-checkout-preview" : "zinzan-product-panel",
      });
    }
    const panel = zinzan && tree.section("Zin.Zan panel");
    if (checkoutPreview && panel) {
      if (device === "phone") {
        const paintBorder = (node: LayoutNode, name: string) => {
          if (node.box)
            set(node, {
              surfaceAsset: `/figma-assets/player-surfaces/phone-${name}-${node.box[3]}.png`,
            });
        };
        paintBorder(panel, "panel");
        for (const input of tree.find(panel, "Input")) paintBorder(input, "input");
        for (const row of tree.find(panel, "Row")) {
          const style = frames[device].styles[row.style];
          paintBorder(row, style.strokes?.length ? "selected-row" : "row");
        }
      }
      for (const mark of tree.find(panel, "Icon/Check"))
        set(mark, {
          symbolAsset: `/figma-assets/player-surfaces/${device === "phone" ? "phone" : "wide"}-cart-check.png`,
        });
      if (device !== "phone") {
        for (const input of tree.find(panel, "Input"))
          set(input, { anchor: "zinzan-input-" + input.id });
        for (const row of tree.find(panel, "Row")) {
          const selected = frames[device].styles[row.style].strokes?.length;
          set(row, { anchor: (selected ? "zinzan-selected-row-" : "zinzan-row-") + row.id });
        }
      }
      for (const button of tree.find(panel, "Button")) {
        if (!button.box) continue;
        const height = button.box[3];
        if (height === 39 && button.parent)
          set(tree.byId.get(button.parent), { surfaceClip: "row" });
        const muted = (frames[device].styles[button.style].opacity ?? 1) < 1;
        const mode = height === 39 && device !== "phone" ? "wide" : device;
        set(button, {
          surfaceAsset: `/figma-assets/player-surfaces/${mode}-panel-button-${muted ? "muted" : height}.png`,
          anchor: muted ? "zinzan-muted-preview-button" : undefined,
        });
      }
    }
    const panelIds =
      panel && !checkoutPreview
        ? Object.fromEntries([
            ["panel", panel.id],
            ...tree.descendants(panel).map((node) => [node.name, node.id]),
          ])
        : {};
    if (panel) {
      if (shopState === "detail" && !checkoutPreview) {
        panelIds.dismiss = { phone: "627:188", desktop: "627:191", tv: "627:194" }[device];
        panelIds.dismissGlyph = { phone: "627:189", desktop: "627:192", tv: "627:195" }[device];
      }
      const heading = tree.children(panel).find((node) => node.name === "Label");
      if (heading) panelIds.heading = heading.id;
      const badge = tree.find(panel, "Slot type")[0];
      if (badge) panelIds.badgeLabel = tree.textIn(badge)?.id;
      const check = tree.find(panel, "Icon/Check")[0];
      if (check) {
        panelIds.check = check.id;
        const vectors = tree.find(check, "Vector");
        panelIds.checkBox = vectors[0]?.id;
        panelIds.checkPath = vectors[1]?.id;
      }
    }
    if (film.frameEligible !== false)
      set(slot, {
        element: (
          <FilmPlayer
            className="publishedFilm"
            zinzan={zinzan}
            panelNodes={panelIds}
            dotNodes={
              zinzan
                ? tree
                    .sections("Zin.Zan dot")
                    .map((dot) => [dot.id, ...tree.children(dot).map((child) => child.id)])
                : undefined
            }
            onZinzanView={zinzan ? setShopState : undefined}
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
      set(tree.textNamed(tile, "Title"), { cmsText: true, text: film.title, heading: "h1" });
      set(tree.textNamed(tile, "Meta"), {
        cmsText: true,
        text: film.channelName,
        href: film.channelHref,
      });
    } else {
      set(
        tree
          .descendants(tree.root)
          .find((node) => node.text !== null && tree.base(node) === "Film title"),
        { cmsText: true, text: film.title, heading: "h1", grow: true },
      );
      set(
        tree.descendants(content).find((node) => node.text === "TNGO TV"),
        { cmsText: true, text: film.channelName, href: film.channelHref },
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
        if (element) enterFilmFullscreen(element.closest(".filmPlayer"), element);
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
