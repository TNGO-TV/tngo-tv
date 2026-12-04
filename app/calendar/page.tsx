import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { listCalendarEvents } from "../../lib/server/calendar";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import layouts from "../figma-layouts/data/calendar.json";
import { calendarBindings } from "../news/news-exact-bindings";

export const metadata: Metadata = {
  title: "Sporting calendar | TNGO TV",
  alternates: { canonical: "/calendar" },
};
export const dynamic = "force-dynamic";
export default async function CalendarPage({
  searchParams,
}: {
  searchParams?: Promise<{ month?: string }>;
}) {
  const requested = (await searchParams)?.month;
  const month =
    requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
      ? requested
      : new Date().toISOString().slice(0, 7);
  const events = await listCalendarEvents({ month }).catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.index", error);
    }
    return [];
  });
  const frames = layouts as unknown as RouteLayouts;
  const bindings = calendarBindings(frames, events, month);
  // The frame's Headline box is one line of the sample word and grows in height. A month name
  // wider than the box ("November 2026" at 390) wraps onto a second line instead of being cut off.
  const wrapped = bindDevices(frames, (tree, set, device) => {
    const page = tree.section("Sporting calendar");
    const headline = page && tree.textNamed(page, "Headline");
    const text = headline && bindings[device]?.[headline.id]?.text;
    if (headline && text)
      set(headline, {
        text: undefined,
        element: <span style={{ whiteSpace: "pre-wrap" }}>{text}</span>,
        grow: true,
      });
  });
  for (const [device, own] of Object.entries(wrapped))
    for (const [id, binding] of Object.entries(own))
      bindings[device as keyof typeof bindings]![id] = {
        ...bindings[device as keyof typeof bindings]![id],
        ...binding,
      };
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
