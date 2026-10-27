"use client";
import { useEffect } from "react";
/** Keep the requested month visible inside the phone's horizontal tab strip. */
export function CalendarMonthFocus({ month }: { month?: string }) {
  useEffect(() => {
    const strip = document.querySelector<HTMLElement>(".edMonthTabs");
    const selected = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !selected || strip.scrollWidth <= strip.clientWidth) return;
    const delta = selected.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    strip.scrollLeft += delta - (strip.clientWidth - selected.clientWidth) / 2;
  }, [month]);
  return null;
}
