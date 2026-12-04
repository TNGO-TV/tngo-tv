import type { CalendarEvent } from "../../../lib/domain/calendar";
import { eventHasImage } from "../../../lib/domain/calendar";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";

const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/** /calendar/[id] (Sporting calendar · Event detail): the event's name, date, picture, details,
 * its Details link and the next upcoming events in Related events. */
export function eventBindings(
  layouts: RouteLayouts,
  event: CalendarEvent,
  related: readonly CalendarEvent[],
) {
  return bindDevices(layouts, (tree, set) => {
    bindFooter(tree, set);
    const detail = tree.section("Event detail") ?? tree.root;
    const tab = tree.find(detail, "Tab")[0];
    set(tab, { href: "/calendar" });
    const direct = tree.children(detail);
    set(
      direct.find((node) => node.text !== null && tree.base(node) === "Headline"),
      { text: event.name, heading: "h1", grow: true },
    );
    set(
      direct.find((node) => node.text !== null && tree.base(node) === "Label"),
      { text: longDate(event.date) },
    );
    const tile = direct.find((node) => tree.base(node) === "Tile");
    if (tile && eventHasImage(event))
      set(tree.find(tile, "Media")[0] ?? tile, {
        image: { src: event.image, alt: event.name, priority: true },
      });
    const details = direct.find((node) => tree.base(node) === "Event details");
    const value = (name: string, text: string) => {
      const row = details && tree.children(details).find((node) => tree.base(node) === name);
      if (row) set(tree.textNamed(row, "Label"), { text });
    };
    value("Date", longDate(event.date));
    value("Location", event.location || "—");
    value("Discipline", event.discipline || "—");
    // Events carry no description; the frame's body line stays empty rather than showing "Body".
    set(
      direct.find((node) => node.text !== null && tree.base(node) === "Body"),
      { text: "" },
    );
    const button = direct.find((node) => tree.base(node) === "Button");
    if (event.link) set(button, { href: event.link, label: `${event.name} details` });
    else set(button, { onClick: () => undefined, disabled: true, label: "Details not published" });
    const section = tree.section("Related events");
    if (section) {
      const header = tree.find(section, "Row header")[0];
      if (header) set(tree.find(header, "More")[0], { href: "/calendar" });
      tree.find(section, "Tile").forEach((node, index) => {
        const item = related[index];
        if (!item) return;
        set(node, { href: `/calendar/${encodeURIComponent(item.id)}`, label: item.name });
        if (eventHasImage(item))
          set(tree.find(node, "Media")[0], { image: { src: item.image, alt: item.name } });
        set(tree.textNamed(node, "Title"), { text: item.name });
        set(tree.textNamed(node, "Meta"), { text: longDate(item.date) });
      });
    }
  });
}
