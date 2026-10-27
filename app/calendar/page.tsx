import { EditorialTvNavigation } from "../editorial/tv-navigation";
import type { Metadata } from "next";
import { listCalendarEvents } from "../../lib/server/calendar";
import { EditorialHeader, EditorialFooter } from "../editorial/public-shell";
import { CalendarSection } from "./calendar-ui";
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
  const events = await listCalendarEvents({ month }).catch(() => []);
  return (
    <div id="ed-surface">
      <EditorialHeader />
      <main className="edPage">
        <CalendarSection events={events} full month={month} />
      </main>
      <EditorialFooter />
      <EditorialTvNavigation />
    </div>
  );
}
