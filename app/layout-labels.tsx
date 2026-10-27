"use client";
import { useEffect } from "react";

/**
 * Owner walkthrough switch (owner, 26 Oct): design labels (size labels, slot-type badges,
 * placeholder text bars) are hidden from beta invitees. Open any page with ?labels=on to show
 * them on this device, ?labels=off to hide them again. Not a security boundary: the labels
 * contain no private data, only layout guidance.
 */
export function LayoutLabels() {
  useEffect(() => {
    try {
      const value = new URLSearchParams(location.search).get("labels");
      if (value === "on") localStorage.setItem("tngo_layout_labels", "1");
      if (value === "off") localStorage.removeItem("tngo_layout_labels");
      if (localStorage.getItem("tngo_layout_labels") === "1") document.documentElement.dataset.layoutLabels = "on";
      else delete document.documentElement.dataset.layoutLabels;
    } catch { /* storage unavailable: labels stay hidden */ }
  }, []);
  return null;
}
