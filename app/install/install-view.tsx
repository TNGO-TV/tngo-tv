"use client";

import { useEffect, useState } from "react";
import { Facts, PhotoHero } from "../ui/photo-page";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
const STEPS = [
  {
    title: "iPhone and iPad",
    body: "Open tngo.tv in Safari, tap Share, then Add to Home Screen. If you see Open as Web App, turn it on, then tap Add.",
  },
  {
    title: "Android",
    body: "Open tngo.tv in Chrome, open the menu, and tap Install app or Add to Home screen. The name depends on your browser.",
  },
  {
    title: "Computer",
    body: "In Chrome or Edge, click the install icon in the address bar. In any other browser, bookmark tngo.tv.",
  },
] as const;

const GOOD_TO_KNOW = [
  {
    title: "Watching films",
    body: "Films and Academy lessons stream, so you need an internet connection to play them.",
  },
  {
    title: "Getting the latest version",
    body: "Close every TNGO tab and window, then open TNGO again. It updates when it starts.",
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
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Install TNGO TV"
        lede="Put TNGO on your phone, tablet or computer and open it from an icon, like any other app."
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
          <h2>How to install</h2>
          <Facts items={STEPS} />
        </div>
      </section>
      <section className="photoSection photoSection--raised">
        <div className="tv-container">
          <h2>Once it is installed</h2>
          <Facts items={GOOD_TO_KNOW} />
        </div>
      </section>
    </main>
  );
}
