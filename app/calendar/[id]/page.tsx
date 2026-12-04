import { logError } from "../../../lib/server/log";
import type { Metadata } from "next";
import React from "react";
import { notFound } from "next/navigation";
import { getCalendarEvent, listCalendarEvents } from "../../../lib/server/calendar";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/calendar--_id.json";
import { eventBindings } from "./event-exact-bindings";
const readEvent = React.cache(getCalendarEvent);
type Props = { params: Promise<{ id: string }> };
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await readEvent((await params).id).catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.calendar.metadata", error);
    }
    return null;
  });
  return { title: e ? `${e.name} | TNGO TV` : "Sporting calendar | TNGO TV" };
}
export default async function EventPage({ params }: Props) {
  const { id } = await params;
  const [event, upcoming] = await Promise.all([
    readEvent(id).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.calendar.detail", error);
      }
      return null;
    }),
    listCalendarEvents({ upcoming: true, limit: 4 }).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.calendar.related", error);
      }
      return [];
    }),
  ]);
  if (!event) notFound();
  const related = upcoming.filter((e) => e.id !== event.id).slice(0, 3);
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={eventBindings(frames, event, related)} />;
}
