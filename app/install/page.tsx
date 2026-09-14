import Link from "next/link";
import "./install.css";
import { InstallControls } from "./install-client";
export const metadata = { title: "Install TNGO TV" };
export default function InstallPage() {
  return (
    <main
      className="installPage"
      style={{
        maxWidth: "44rem",
        margin: "3rem auto",
        padding: "1.5rem",
        lineHeight: 1.7,
      }}
    >
      <Link href="/">TNGO TV home</Link>
      <h1>Install TNGO TV</h1>
      <p>
        Keep TNGO on your home screen. Video, courses and accounts still need an
        internet connection.
      </p>
      <InstallControls />
      <h2>iPhone and iPad</h2>
      <p>
        Open this site in Safari. Tap Share, then Add to Home Screen. If shown,
        turn on Open as Web App, then tap Add.
      </p>
      <h2>Android</h2>
      <p>
        Open this site in Chrome. In the browser menu choose Install app or Add
        to Home screen. The wording depends on your browser.
      </p>
      <h2>Desktop</h2>
      <p>
        Use the install icon in Chrome or Edge’s address bar when available.
        Other browsers can use a bookmark.
      </p>
      <h2>Offline and updates</h2>
      <p>
        Only a connection-help page and install icons are saved offline. We do
        not download videos, lessons or account pages. Failed changes are never
        replayed in the background.
      </p>
      <p>
        When an update is ready, finish playback and save your work, then close
        every TNGO tab and installed window. Reopen TNGO to use the update. No
        update button interrupts your current session.
      </p>
    </main>
  );
}
