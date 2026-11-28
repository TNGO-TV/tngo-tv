import { logError } from "../../lib/server/log";
import type { Metadata } from "next";
import { listCalendarEvents } from "../../lib/server/calendar";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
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
  return <FigmaLayoutView layouts={frames} bindings={calendarBindings(frames, events, month)} />;
}
