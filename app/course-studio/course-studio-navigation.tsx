"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import "./course-sidebar.css";

const CURRICULUM_LINKS = [
  { label: "All Courses", href: "/course-studio" },
  { label: "Course Outline", href: "/course-studio?tab=outline" },
  { label: "Lesson Editor", href: "/course-studio?tab=editor" },
  { label: "Pricing", href: "/course-studio?tab=pricing" },
  { label: "Students", href: "/course-studio?tab=students" },
  { label: "Analytics", href: "/course-studio?tab=analytics" },
] as const;

const OPERATIONS_LINKS = [
  { label: "Bookings & Availability", href: "/course-studio/bookings" },
  { label: "Channel Studio", href: "/channel-studio" },
  { label: "Academy Home", href: "/academy" },
] as const;

export function CourseStudioNavigation() {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const pathname = usePathname() ?? "/course-studio";
  const isBookings = pathname.startsWith("/course-studio/bookings");
  const currentLabel = isBookings ? "Bookings & Availability" : "Course Studio";

  return (
    <>
      <div className="acsMobileBar">
        <div className="acsMobileLeft">
          <button
            type="button"
            className="acsMenuButton"
            aria-expanded={drawerOpen}
            aria-controls="course-studio-sidebar"
            onClick={() => setDrawerOpen((open) => !open)}
          >
            {drawerOpen ? "Close" : "Menu"}
          </button>
          <Link href="/course-studio" prefetch={false} className="acsMobileBrand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="acsBadge">ACADEMY</span>
          </Link>
        </div>
        <div className="acsMobileRight">
          <span className="acsMobileCurrent">{currentLabel}</span>
          <Link href="/" prefetch={false} className="acsSiteLink">
            Website ↗
          </Link>
        </div>
      </div>

      <aside
        id="course-studio-sidebar"
        className={drawerOpen ? "acsSidebar acsSidebarOpen" : "acsSidebar"}
      >
        <div className="acsSidebarHead">
          <Link
            href="/course-studio"
            prefetch={false}
            className="acsBrand"
            onClick={() => setDrawerOpen(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/branding/tngo-white.png" alt="TNGO" />
            <span className="acsBadge">ACADEMY</span>
          </Link>
          <p className="acsSidebarSub">Course Studio</p>
        </div>

        <nav className="acsNav" aria-label="Course Studio navigation">
          <div className="acsGroup">
            <p className="acsGroupLabel">CURRICULUM</p>
            <div className="acsGroupLinks">
              {CURRICULUM_LINKS.map((item) => {
                const active = !isBookings && item.href === "/course-studio";
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setDrawerOpen(false)}
                    className={active ? "acsNavItem acsNavItemActive" : "acsNavItem"}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="acsGroup">
            <p className="acsGroupLabel">INSTRUCTOR TOOLS</p>
            <div className="acsGroupLinks">
              {OPERATIONS_LINKS.map((item) => {
                const active = isBookings && item.href === "/course-studio/bookings";
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setDrawerOpen(false)}
                    className={active ? "acsNavItem acsNavItemActive" : "acsNavItem"}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="acsSidebarFoot">
          <Link href="/" prefetch={false} className="acsSiteButton">
            View live website ↗
          </Link>
        </div>
      </aside>
    </>
  );
}
