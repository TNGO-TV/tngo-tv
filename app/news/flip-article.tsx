"use client";
import { useState } from "react";

export function FlipArticle({ url, title }: { url: string; title: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ url, title });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch {
      setMessage(url);
    }
  }
  return (
    <div>
      <button type="button" onClick={share}>
        Flip
      </button>{" "}
      <output>{message}</output>
    </div>
  );
}
