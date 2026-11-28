"use client";

import { FormEvent, useState } from "react";
import { readImageInfo } from "../../lib/domain/news-image";
import { uploadStandardProblem } from "../../lib/domain/upload-standard";

export function BrandFlareComposer({
  channelSlug,
  canPost,
}: {
  channelSlug: string;
  canPost: boolean;
}) {
  const [body, setBody] = useState("");
  const [alt, setAlt] = useState("");
  const [rights, setRights] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    if (rights) form.set("rightsConfirmed", "on");
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const file = form.get("file");
      if (!(file instanceof File) || file.size <= 0 || file.size > 8 * 1024 * 1024) {
        throw new Error("Choose a JPG or PNG under 8 MB.");
      }
      const info = readImageInfo(new Uint8Array(await file.arrayBuffer()));
      const problem = uploadStandardProblem("flare", info?.width ?? null, info?.height ?? null);
      if (!info || !["image/jpeg", "image/png"].includes(info.type) || problem) {
        throw new Error(problem || "Choose a JPG or PNG.");
      }
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/flares`,
        { method: "POST", body: form },
      );
      const payload = (await response.json().catch(() => null)) as {
        status?: string;
        message?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok)
        throw new Error(
          payload?.error?.message || payload?.message || "The Flare could not be posted.",
        );
      setBody("");
      setAlt("");
      setRights(false);
      setMessage(payload?.status === "live" ? "Published" : "Submitted for review");
      formElement.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The Flare could not be posted.");
    } finally {
      setWorking(false);
    }
  }

  if (!canPost) return null;
  return (
    <form className="bsPanel" onSubmit={(event) => void submit(event)}>
      <div className="bsPanelHead">
        <div>
          <p>FLARES</p>
          <h2>Post a 4:5 photo.</h2>
        </div>
      </div>
      <p>
        Flares are the brand message board. Export the photo at 4:5, at least 1080×1350. Hit, Miss,
        Bunker and Flip are the words visitors see.
      </p>
      <label>
        Message
        <textarea
          name="body"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={500}
          required
          rows={3}
        />
      </label>
      <label>
        Photo description
        <input
          name="alt"
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
          maxLength={200}
          required
        />
      </label>
      <label>
        Photo
        <input name="file" type="file" accept="image/jpeg,image/png" required />
      </label>
      <label>
        <input
          type="checkbox"
          checked={rights}
          onChange={(event) => setRights(event.target.checked)}
        />
        <span>The business has the rights to post this photo.</span>
      </label>
      <button type="submit" disabled={working || !rights || !body.trim() || !alt.trim()}>
        {working ? "Posting…" : "Post Flare"}
      </button>
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert">
          <b>{error.includes("must be") ? "Wrong shape rejected · " : ""}</b>
          {error}
        </p>
      )}
    </form>
  );
}
