"use client";
import { useEffect, useState, type FormEvent } from "react";

type Channel = {
  id: string;
  name: string;
  role: string;
  verificationStatus: string;
  publishingStatus: string;
};

export function Handoff() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/brand-studio/session", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const data = (await response.json()) as { channels: Channel[] };
      setChannels(
        data.channels.filter(
          (c) =>
            ["owner", "brand_editor"].includes(c.role) &&
            c.verificationStatus === "verified" &&
            c.publishingStatus === "active",
        ),
      );
    }
    void load().catch(() => {
      if (!controller.signal.aborted)
        setMessage("Channel access is unavailable. Refresh to try again.");
    });
    return () => controller.abort();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("Checking the approved export…");
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    try {
      const result = await fetch("/api/studio/media-review/handoff", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      setMessage(
        result.ok
          ? result.status === 201
            ? "Added to private Media Review. Confirm rights before processing."
            : "Already in Media Review."
          : result.status === 503
            ? "Studio handoff is unavailable. Try again later."
            : "Check the channel and request a fresh approved export.",
      );
    } catch {
      setMessage("Could not confirm the handoff. Retry with the same export.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="director">
      <summary>Import a Broadcast Studio export</summary>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <p>
          Choose the destination channel and paste the manifest key from an approved export within
          five minutes.
        </p>
        <label>
          Channel{" "}
          <select required name="channelId" defaultValue="">
            <option value="">Choose a channel</option>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Manifest key <input name="manifestKey" required maxLength={128} autoComplete="off" />
        </label>
        <label>
          Caption language <input name="language" defaultValue="en" required maxLength={12} />
        </label>
        <button type="submit" disabled={busy || !channels.length}>
          Verify and import
        </button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
