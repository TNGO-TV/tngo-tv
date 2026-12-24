"use client";

import { useEffect, useState } from "react";
import { PhotoHero, PointList } from "../ui/photo-page";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const STEPS = [
  {
    title: "iPhone and iPad",
    body: "Open this site in Safari. Tap Share, then Add to Home Screen. If shown, turn on Open as Web App, then tap Add.",
  },
  {
    title: "Android",
    body: "Open this site in Chrome. In the browser menu choose Install app or Add to Home screen. The wording depends on your browser.",
  },
  {
    title: "Computer",
    body: "Use the install icon in Chrome or Edge’s address bar when available. Other browsers can use a bookmark.",
  },
] as const;

const GOOD_TO_KNOW = [
  {
    title: "Without a connection",
    body: "TNGO needs the internet to play films and lessons. Offline, you will see a page that helps you reconnect.",
  },
  {
    title: "Updates",
    body: "When an update is ready, finish what you are watching and save your work. Then close every TNGO tab and window, and open TNGO again.",
  },
] as const;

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
      <PhotoHero
        title="Install TNGO TV"
        lede="Add TNGO TV to your home screen or desktop and open it like an app."
      >
        <button
          type="button"
          className="tv-btn-lime"
          disabled={installed}
          onClick={() => void install()}
        >
          {installed ? "Installed" : "Install app"}
        </button>
        <p role="status" className="w-full">
          {installed ? "This window is running as an installed app." : message}
        </p>
      </PhotoHero>
      <section className="photoSection">
        <div className="tv-container">
          <h2>Steps for your device</h2>
          <PointList points={STEPS} />
        </div>
      </section>
      <section className="photoSection photoSection--raised">
        <div className="tv-container">
          <h2>Good to know</h2>
          <PointList points={GOOD_TO_KNOW} />
        </div>
      </section>
    </main>
  );
}
