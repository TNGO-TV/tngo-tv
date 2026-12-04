"use client";

import { useEffect, useState } from "react";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import layouts from "../figma-layouts/data/install.json";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const frames = layouts as unknown as RouteLayouts;
const COPY: Record<string, string> = {
  "iPhone and iPad":
    "Open this site in Safari. Tap Share, then Add to Home Screen. If shown, turn on Open as Web App, then tap Add.",
  Android:
    "Open this site in Chrome. In the browser menu choose Install app or Add to Home screen. The wording depends on your browser.",
  Desktop:
    "Use the install icon in Chrome or Edge’s address bar when available. Other browsers can use a bookmark.",
  "Offline and updates":
    "Only a connection-help page and install icons are saved offline. We do not download videos, lessons or account pages. Failed changes are never replayed in the background.\n\nWhen an update is ready, finish playback and save your work, then close every TNGO tab and installed window. Reopen TNGO to use the update. No update button interrupts your current session.",
};

/** /install (356:1486 family): Install app uses the browser's install prompt where offered; each
 * platform section carries its own instructions. */
export function InstallFrame() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const display = matchMedia("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        display.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone),
      );
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
    };
    const done = () => {
      setInstalled(true);
      setPrompt(null);
    };
    update();
    display.addEventListener("change", update);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", done);
    return () => {
      display.removeEventListener("change", update);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  async function install() {
    if (!prompt) {
      setMessage("Use the steps for your device below.");
      return;
    }
    const event = prompt;
    setPrompt(null);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      setMessage(
        choice.outcome === "accepted"
          ? "Install accepted. Open TNGO from your home screen."
          : "Installation cancelled. You can continue in your browser.",
      );
    } catch {
      setMessage("Use your browser menu to install, or continue in your browser.");
    }
  }
  const bindings = bindDevices(frames, (tree, set) => {
    bindFooter(tree, set);
    for (const [name, text] of Object.entries(COPY)) {
      const section = tree.section(name);
      const copy =
        section &&
        tree.descendants(section).find((node) => node.text !== null && tree.base(node) !== name);
      // The frame's single-line boxes would keep this copy on one line; the span lets it wrap.
      set(copy, { element: <span style={{ whiteSpace: "pre-wrap" }}>{text}</span>, grow: true });
    }
    const card = tree.sections("Install TNGO TV").find((node) => tree.find(node, "Button").length);
    const button = card && tree.find(card, "Button")[0];
    set(button, {
      onClick: () => void install(),
      disabled: installed,
      label: installed ? "TNGO TV is installed" : "Install app",
    });
    if (button && (installed || message))
      set(tree.textIn(button), { text: installed ? "Installed" : "Install app" });
  });
  return (
    <>
      <FigmaLayoutView layouts={frames} bindings={bindings} />
      <p role="status" className="figmaVisuallyHidden">
        {installed ? "This window is running as an installed app." : message}
      </p>
    </>
  );
}
