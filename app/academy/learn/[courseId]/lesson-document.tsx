"use client";
import { OutboundLink } from "../../../outbound-link";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

/** Render an authorized private lesson document as slide/page images. */
export function LessonDocument({
  source,
  title,
  slides,
}: {
  source: string;
  title: string;
  slides: boolean;
}) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let destroy: (() => Promise<void>) | undefined;
    void Promise.all([
      import("pdfjs-dist"),
      fetch(source, { cache: "no-store", signal: controller.signal }),
    ])
      .then(async ([pdf, response]) => {
        if (!response.ok || response.headers.get("content-type") !== "application/pdf")
          throw new Error("Document preview unavailable");
        const bytes = await response.arrayBuffer();
        if (controller.signal.aborted) return;
        if (bytes.byteLength > 24_000_000) throw new Error("Document preview unavailable");
        pdf.GlobalWorkerOptions.workerSrc = workerUrl;
        const task = pdf.getDocument({
          data: new Uint8Array(bytes),
          enableXfa: false,
          useSystemFonts: true,
        });
        destroy = () => task.destroy();
        const loaded = await task.promise;
        if (controller.signal.aborted) return;
        if (loaded.numPages > 1000) throw new Error("Document preview unavailable");
        setDocument(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Document preview unavailable");
      });
    return () => {
      controller.abort();
      void destroy?.();
    };
  }, [source]);
  return (
    <section className="acPdfViewer">
      {document && (
        <div className={slides ? "acSlideLayout" : "acDocumentLayout"}>
          <PdfPage document={document} page={page} title={title} />
          {slides && (
            <nav aria-label="Slide list">
              <ol className="acSlideList">
                {Array.from({ length: document.numPages }, (_, index) => (
                  <li key={index}>
                    <button
                      aria-current={page === index + 1 ? "page" : undefined}
                      onClick={() => setPage(index + 1)}
                    >
                      Slide {index + 1}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </div>
      )}
      <div className="acPlayerControls">
        {document && (
          <>
            <button disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
              Previous
            </button>
            <label>
              {slides ? "Slide" : "Page"}
              <select
                aria-label={slides ? "Slide" : "Page"}
                value={page}
                onChange={(event) => setPage(Number(event.target.value))}
              >
                {Array.from({ length: document.numPages }, (_, index) => (
                  <option key={index} value={index + 1}>
                    {index + 1} / {document.numPages}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={page === document.numPages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </button>
          </>
        )}
        <OutboundLink privateDestination href={source} target="_blank">
          Download
        </OutboundLink>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
function PdfPage({
  document,
  page,
  title,
}: {
  document: PDFDocumentProxy;
  page: number;
  title: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let task: RenderTask | undefined;
    void document
      .getPage(page)
      .then(async (pdfPage) => {
        if (!active || !canvas.current) return;
        const native = pdfPage.getViewport({ scale: 1 });
        const viewport = pdfPage.getViewport({
          scale: Math.min(2, 2048 / native.width, 4096 / native.height),
        });
        canvas.current.width = Math.ceil(viewport.width);
        canvas.current.height = Math.ceil(viewport.height);
        task = pdfPage.render({ canvas: canvas.current, viewport });
        await task.promise;
        const content = await pdfPage.getTextContent();
        if (active) {
          setText(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
          setError("");
        }
      })
      .catch(() => {
        if (active) setError("Page unavailable");
      });
    return () => {
      active = false;
      task?.cancel();
    };
  }, [document, page]);
  return (
    <div className="acPdfPage">
      <canvas ref={canvas} role="img" aria-label={`${title} · ${page}`} />
      <span className="acPdfText">{text}</span>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function LessonImage({ source, title }: { source: string; title: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <section>
      {!failed && (
        <img
          src={source}
          alt={title}
          style={{ display: "block", maxWidth: "100%", height: "auto" }}
          onError={() => setFailed(true)}
        />
      )}
      {failed && <p role="alert">Image unavailable</p>}
      <OutboundLink privateDestination href={source} target="_blank">
        Download
      </OutboundLink>
    </section>
  );
}
