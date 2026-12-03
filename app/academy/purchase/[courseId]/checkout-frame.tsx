"use client";
import { useState } from "react";
import type { PublishedAcademyCourseDetail } from "../../../../lib/server/academy-public";
import { bindDevices, linkLine } from "../../../figma-layouts/bind";
import {
  FigmaLayoutView,
  type Device,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import data from "../../../figma-layouts/data/academy--purchase--_courseId.json";
import { formatCourseDuration, humanize } from "../../academy-components";
import { formatCoursePrice } from "../../_ui/media";
import { EmbeddedPayment, money, type Order } from "./payment";
import "./checkout.css";

export function CheckoutFrame({ course }: { course: PublishedAcademyCourseDetail }) {
  const [order, setOrder] = useState<Order | null>(null);
  const layouts = data as unknown as RouteLayouts;
  const panels: Partial<Record<Device, string>> = {};
  const bindings = bindDevices(layouts, (tree, set, device) => {
    const card = tree.section("Course card")!;
    set(card, { href: "/academy/courses/" + encodeURIComponent(course.slug), label: course.title });
    const title = tree.textNamed(card, "Course title");
    set(title, { text: course.title, cmsText: true });
    set(tree.textNamed(card, "Instructor"), { text: course.instructorName ?? "" });
    set(tree.textNamed(card, "Price"), { text: formatCoursePrice(course) ?? "" });
    set(tree.textNamed(card, "Level / Lessons / Hours"), {
      text: [
        course.level && humanize(course.level),
        course.lessonCount > 0 &&
          course.lessonCount + (course.lessonCount === 1 ? " lesson" : " lessons"),
        formatCourseDuration(course.estimatedDurationMinutes),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    const media = tree.find(card, "Media")[0];
    if (course.coverUrl) set(media, { image: { src: course.coverUrl, alt: "" } });
    const rating = tree.find(card, "Rating").find((n) => n.text === null);
    if (rating) {
      const reviews = course.reviews ?? [];
      const average = reviews.length
        ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
        : null;
      for (const n of tree.children(rating)) {
        if (n.text === "Rating") set(n, { text: average?.toFixed(1) ?? "" });
        if (n.text === "(Reviews)")
          set(n, { text: reviews.length ? "(" + reviews.length + ")" : "" });
        if (!reviews.length && n.text === null) set(n, { covered: true });
      }
    }
    set(tree.textNamed(tree.root, "Checkout"), { heading: "h1" });
    const summary = tree.section("Order summary")!;
    for (const row of tree.children(summary)) {
      const value = tree.children(row).filter((n) => n.text !== null)[1];
      const name = tree.base(row);
      if (!value) continue;
      if (name === "Product") set(value, { text: order?.name ?? course.title, cmsText: true });
      else if (name === "Subtotal" || name === "Tax" || name === "Total") {
        const key = name === "Subtotal" ? "subtotal" : name === "Tax" ? "tax" : "amount";
        set(value, { text: order ? money(order[key], order.currency) : "—" });
      }
    }
    const panel = tree.section("Stripe payment")!;
    panels[device] = panel.id;
    set(panel, { covered: true });
    const footer = tree.section("Footer")!;
    const line = tree.textIn(footer);
    if (line?.text)
      set(line, {
        links: linkLine(line.text, {
          Terms: "/legal/terms",
          Privacy: "/legal/privacy",
          Community: "/legal/community",
          Copyright: "/legal/copyright",
        }),
      });
  });
  return (
    <FigmaLayoutView
      layouts={layouts}
      bindings={bindings}
      overlay={{
        nodes: panels,
        label: "Stripe payment",
        element: (
          <div className="acLight courseCheckout">
            <EmbeddedPayment courseId={course.id} onOrder={setOrder} />
          </div>
        ),
      }}
    />
  );
}
