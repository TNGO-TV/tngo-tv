"use client";
import { useEffect, useState } from "react";
type Row = { id: string; status: string; errorCode: string | null };
export function MuxUploadStatus({ slug }: { slug: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const response = await fetch(
          `/api/brand-studio/channels/${encodeURIComponent(slug)}/mux-uploads`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) return;
        const body = (await response.json()) as { uploads: Row[] };
        if (controller.signal.aborted) return;
        setRows(body.uploads);
        if (body.uploads.some((row) => row.status === "processing" || row.status === "reserved"))
          timer = setTimeout(() => void load(), 5000);
      } catch {
        /* Existing channel readiness remains visible if status cannot refresh. */
      }
    }
    void load();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [slug]);
  if (!rows.length) return null;
  return (
    <section aria-label="Upload status">
      <h3>Upload status</h3>
      {rows.map((row, index) => (
        <p key={row.id}>
          {index + 1} ·{" "}
          {row.errorCode === "MUX_STANDARD_REJECTED"
            ? "Upload rejected · Film requires exactly 16:9 at 1920×1080 or larger. Story requires exactly 9:16 at 1080×1920 or larger, up to 3 minutes."
            : row.status === "ready"
              ? "Ready"
              : row.status === "processing"
                ? "Processing"
                : row.status === "reserved"
                  ? "Uploading"
                  : "Upload needs inspection"}
        </p>
      ))}
    </section>
  );
}
