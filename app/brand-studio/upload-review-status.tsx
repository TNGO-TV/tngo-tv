"use client";
import { useEffect, useState } from "react";
type Item = { id: string; title: string; status: string; note: string };
export function UploadReviewStatus({ slug }: { slug: string }) {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/brand-studio/channels/${encodeURIComponent(slug)}/media-reviews`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok) {
          const body = (await response.json()) as { items: Item[] };
          if (!controller.signal.aborted) setItems(body.items);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slug]);
  if (!items.length) return null;
  return (
    <section className="bsPanel" aria-label="Upload review">
      <h2>Upload review</h2>
      {items.map((item) => (
        <article key={item.id}>
          <h3>{item.title}</h3>
          <p>{item.status === "approved" ? "Approved" : "Changes requested"}</p>
          {item.note && <p>{item.note}</p>}
        </article>
      ))}
    </section>
  );
}
