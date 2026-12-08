"use client";

import { useEffect, useState } from "react";
import { PageHead } from "../ui/page-head";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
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

/** /install: Install app uses the browser's install prompt where offered; each platform has its
 * own steps. */
export function InstallView() {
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
  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        narrow
        eyebrow="TNGO TV"
        title="Install TNGO TV"
        lede="Add TNGO TV to your home screen or desktop and open it like an app."
      >
        <div className="tv-actions">
          <button
            type="button"
            className="tv-btn-lime"
            disabled={installed}
            onClick={() => void install()}
          >
            {installed ? "Installed" : "Install app"}
          </button>
        </div>
        <p role="status" className="mt-4 text-sm text-tv-muted">
          {installed ? "This window is running as an installed app." : message}
        </p>
      </PageHead>
      <section className="tv-section">
        <div className="tv-container tv-container--narrow grid gap-6 md:grid-cols-2">
          {Object.entries(COPY).map(([title, text]) => (
            <section key={title} className="tv-panel" aria-label={title}>
              <h2 className="mb-3 text-lg font-bold">{title}</h2>
              {text.split("\n\n").map((paragraph) => (
                <p key={paragraph} className="mb-3 text-tv-muted last:mb-0">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
