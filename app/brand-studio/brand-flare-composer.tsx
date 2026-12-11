"use client";

import { FormEvent, useState } from "react";
import { optimizeImageForSlot } from "../../lib/client/image-optimizer";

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
      if (!(file instanceof File) || file.size <= 0) {
        throw new Error("Choose a photo to post.");
      }
      const optimized = await optimizeImageForSlot(file, {
        width: 1080,
        height: 1350,
        fit: "cover",
        outputMime: "image/jpeg",
        quality: 0.9,
        maxBytes: 8 * 1024 * 1024,
      });
      form.set("file", optimized);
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
    <form onSubmit={(event) => void submit(event)}>
      <h2>Post a Flare</h2>
      <p>
        Flares are the brand message board. Drop any JPG, PNG or WebP — TNGO automatically frames it
        to 4:5 (1080×1350) and optimizes the file size for you. Hit, Miss, Bunker and Flip are the
        words visitors see.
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
        <input name="file" type="file" accept="image/*" required />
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
        {working ? "Optimizing & posting…" : "Post Flare"}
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
