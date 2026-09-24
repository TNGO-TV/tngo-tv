"use client";
import { useEffect, useState } from "react";
type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
export function InstallControls() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const display = matchMedia("(display-mode: standalone)");
    const update = () =>
      setInstalled(
        display.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone,
          ),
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
  return (
    <div>
      {installed ? (
        <p>This window is running as an installed app.</p>
      ) : prompt ? (
        <button
          type="button"
          onClick={async () => {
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
              setMessage(
                "Use your browser menu to install, or continue in your browser.",
              );
            }
          }}
        >
          Install TNGO TV
        </button>
      ) : null}
      <p role="status">{message}</p>
    </div>
  );
}
