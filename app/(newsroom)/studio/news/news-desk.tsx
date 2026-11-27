"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  FigmaLayoutView,
  type RouteLayouts,
} from "../../../figma-layouts/figma-layout-view";
import frames from "../../../figma-layouts/data/studio--news.json";
import { bindDevices } from "../../../figma-layouts/bind";
import {
  NEWS_SERIES,
  NEWS_SECTIONS,
  parseBody,
} from "../../../../lib/domain/news";
import { launchManufacturerChannels } from "../../../../lib/domain/manufacturer-channels";
import type { StudioArticle, NewsRole } from "../../../../lib/server/newsroom";
import "./newsroom.css";

type Block = {
  file?: File;
  type: string;
  text?: string;
  src?: string;
  alt?: string;
  credit?: string;
  id?: string;
};
const blockTypes = {
  p: "Paragraph",
  h2: "Heading",
  h3: "Subheading",
  quote: "Quote",
  image: "Image",
  film: "TNGO film",
};
const blank = (type: string): Block =>
  type === "image"
    ? { type, src: "", alt: "", credit: "" }
    : type === "film"
      ? { type, id: "" }
      : { type, text: "" };
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const result = await fetch(url, { cache: "no-store", ...init });
  const data = await result.json();
  if (!result.ok)
    throw new Error(
      (data as { message?: string })?.message ??
        "The request could not be completed.",
    );
  return data as T;
}
export function NewsDesk({
  initial,
  role,
  owner,
  accountId,
}: {
  initial: StudioArticle[];
  role: NewsRole;
  owner: boolean;
  accountId: string;
}) {
  const [articles, setArticles] = useState(initial),
    [current, setCurrent] = useState<StudioArticle | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [schedule, setSchedule] = useState(""),
    [session, setSession] = useState(0);
  const [opened, setOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (opened && !dialog.current?.open) dialog.current?.showModal();
  }, [opened]);
  const editable =
    !current || (current.source === "studio" && current.state === "Draft");
  async function task(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  function edit(article: StudioArticle | null) {
    setCurrent(article);
    setDirty(false);
    setSchedule("");
    setMessage("");
    setSession((n) => n + 1);
    setBlocks(
      parseBody(article?.bodyJson).map((b) =>
        "spans" in b
          ? { type: b.type, text: b.spans.map((s) => s.t).join("") }
          : b.type === "film" || b.type === "image"
            ? b
            : blank("p"),
      ),
    );
    setOpened(true);
  }
  async function refresh() {
    setArticles(await request<StudioArticle[]>("/api/studio/news"));
  }
  async function open(slug: string) {
    await task(async () =>
      edit(
        await request<StudioArticle>(
          "/api/studio/news?slug=" + encodeURIComponent(slug),
        ),
      ),
    );
  }
  function changeBlock(i: number, patch: Partial<Block>) {
    setBlocks((old) => old.map((b, j) => (i === j ? { ...b, ...patch } : b)));
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const { photo, focalY, ...fields } = Object.fromEntries(form);
    const upload = new FormData();
    const body = blocks.map(({ file, ...block }, i) => {
      if (file) upload.set("bodyPhoto-" + i, file);
      return block;
    });
    upload.set(
      "article",
      JSON.stringify({ ...fields, version: current?.version, body }),
    );
    if (photo instanceof File) upload.set("photo", photo);
    upload.set("focalY", String(focalY));
    await task(async () => {
      edit(
        await request<StudioArticle>("/api/studio/news", {
          method: "POST",
          body: upload,
        }),
      );
      await refresh();
      setMessage("Draft saved.");
    });
  }
  async function transition(action: string) {
    await task(async () => {
      edit(
        await request<StudioArticle>("/api/studio/news", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            slug: current?.slug,
            version: current?.version,
            action,
            schedule:
              schedule && action === "Published"
                ? new Date(schedule).toISOString()
                : undefined,
          }),
        }),
      );
      await refresh();
    });
  }
  const layout = frames as unknown as RouteLayouts;
  const bindings = bindDevices(layout, (tree, set) => {
    const table = tree.section("Data table"),
      room = tree.section("Newsroom");
    const items =
      table &&
      tree
        .children(table)
        .filter((n) => n.name.startsWith("Record placeholder"));
    const section = tree.section("Published articles");
    if (section && articles.some((article) => article.state !== "Published")) {
      set(tree.textNamed(section, "Published articles"), { text: "Articles" });
    }
    if (items?.[0] && articles.length) {
      const row = items[0],
        label = tree.textIn(row),
        header = tree.children(table!)[0];
      if (label)
        set(table, {
          list: [
            { key: "columns", template: header.id },
            ...articles.map((a) => ({
              key: a.slug,
              template: row.id,
              bindings: {
                [row.id]: {
                  onClick: () => void open(a.slug),
                  label: a.headline,
                },
                [label.id]: {
                  text: [
                    a.headline,
                    NEWS_SERIES.find((s) => s.id === a.series)?.heading,
                    a.state === "Published" ? a.editionDate : null,
                    a.state,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                },
              },
            })),
            ...items.slice(articles.length).map((slot) => ({
              key: slot.id,
              template: slot.id,
            })),
          ],
        });
    }
    if (room) {
      const button = tree.find(room, "Button")[0];
      if (button) {
        set(button, { onClick: () => edit(null), label: "Write article" });
        set(tree.textIn(button), { text: "Write article" });
      }
    }
  });
  const next: Record<string, string[]> = {
    Draft: ["In review"],
    "In review": role === "editor" ? ["Draft", "Approved"] : ["Draft"],
    Approved: ["Draft", "Published"],
    Published: ["Unpublished"],
    Unpublished: ["Draft"],
  };
  const names: Record<string, string> = {
    Draft: "Return to draft",
    "In review": "Request review",
    Approved: "Approve",
    Published: schedule ? "Schedule" : "Publish",
    Unpublished: "Unpublish",
  };
  return (
    <>
      <FigmaLayoutView layouts={layout} bindings={bindings} />
      {message && !opened && <output className="deskNotice">{message}</output>}
      <dialog
        className="deskDialog"
        ref={dialog}
        onClose={() => setOpened(false)}
      >
        <div className="deskActions">
          <h1>{current?.headline || "Write article"}</h1>
          <button onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <details className="deskTools">
          <summary>Newsroom tools</summary>
          <button
            type="button"
            onClick={() =>
              void task(async () => {
                await refresh();
                setMessage("Articles refreshed.");
              })
            }
          >
            Refresh articles
          </button>
          {owner && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void task(async () => {
                    const r = await request<{
                      imported: string[];
                      skipped: { reason: string }[];
                      error?: string;
                      writeBackFailed: string[];
                    }>("/api/studio/news/import", { method: "POST" });
                    await refresh();
                    setMessage(
                      [
                        r.imported.length + " published",
                        ...r.skipped.map((s) => s.reason),
                        ...r.writeBackFailed.map(
                          (s) => "Notion update failed for " + s,
                        ),
                        r.error,
                      ]
                        .filter(Boolean)
                        .join(" · "),
                    );
                  })
                }
              >
                Import approved Notion articles
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fields = Object.fromEntries(
                    new FormData(e.currentTarget),
                  );
                  void task(async () => {
                    await request("/api/studio/news/access", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify(fields),
                    });
                    setMessage(
                      "Newsroom access updated. Reload the desk to use the new role.",
                    );
                  });
                }}
              >
                <label>
                  Team member’s account ID
                  <input name="accountId" required defaultValue={accountId} />
                </label>
                <label>
                  Newsroom access
                  <select name="role" defaultValue="writer">
                    <option value="writer">Writer</option>
                    <option value="editor">Editor</option>
                    <option value="remove">Remove access</option>
                  </select>
                </label>
                <button type="submit" disabled={busy}>
                  Update access
                </button>
              </form>
            </>
          )}
        </details>
        {current && (
          <p>
            {current.source === "notion" ? "Notion · " : ""}
            {current.state}
            {current.scheduledAt &&
              " · Scheduled " + new Date(current.scheduledAt).toLocaleString()}
          </p>
        )}
        {current?.editorNote && <p><strong>Editorial note</strong> {current.editorNote}</p>}
        {current?.source !== "notion" && (
          <form key={session} onSubmit={save} onChange={() => setDirty(true)}>
            <fieldset disabled={!editable || busy}>
              <label>
                Headline
                <input
                  name="headline"
                  required
                  maxLength={200}
                  defaultValue={current?.headline}
                />
              </label>
              <label>
                Slug
                <input
                  name="slug"
                  required
                  readOnly={!!current}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  minLength={3}
                  maxLength={100}
                  defaultValue={current?.slug}
                />
              </label>
              <div className="deskPair">
                <label>
                  Series
                  <select
                    name="series"
                    defaultValue={current?.series ?? "monday-muse"}
                  >
                    {NEWS_SERIES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.heading}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Section
                  <select name="section" defaultValue={current?.section}>
                    {NEWS_SECTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Standfirst
                <textarea
                  name="blurb"
                  maxLength={600}
                  defaultValue={current?.blurb}
                />
              </label>
              <h2>Body</h2>
              {blocks.map((b, i) => (
                <fieldset key={i} className="deskBlock">
                  <legend>
                    {i + 1}. {blockTypes[b.type as keyof typeof blockTypes]}
                  </legend>
                  {b.type === "film" ? (
                    <label>
                      TNGO film ID
                      <input
                        value={b.id}
                        onChange={(e) => changeBlock(i, { id: e.target.value })}
                      />
                    </label>
                  ) : b.type === "image" ? (
                    <>
                      <label>
                        Upload body image
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) =>
                            changeBlock(i, { file: e.target.files?.[0] })
                          }
                        />
                      </label>
                      {(["src", "alt", "credit"] as const).map((field, j) => (
                        <label key={field}>
                          {["TNGO image URL", "Alt text", "Credit"][j]}
                          <input
                            value={b[field]}
                            onChange={(e) =>
                              changeBlock(i, { [field]: e.target.value })
                            }
                          />
                        </label>
                      ))}
                    </>
                  ) : (
                    <textarea
                      aria-label={blockTypes[b.type as keyof typeof blockTypes]}
                      value={b.text}
                      onChange={(e) => changeBlock(i, { text: e.target.value })}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDirty(true);
                      setBlocks(blocks.filter((_, j) => j !== i));
                    }}
                  >
                    Remove block
                  </button>
                </fieldset>
              ))}
              {editable && (
                <label>
                  Add block
                  <select
                    value=""
                    onChange={(e) =>
                      setBlocks([...blocks, blank(e.target.value)])
                    }
                  >
                    <option value="">Choose a block</option>
                    {Object.entries(blockTypes).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <h2>Lead photo</h2>
              {current?.heroImageKey && (
                <img
                  className="deskPhoto"
                  src={
                    "/api/studio/news/photo?slug=" +
                    current.slug +
                    "&v=" +
                    current.version
                  }
                  alt={current.imageAlt}
                />
              )}
              <label>
                Landscape original · 1920 px or wider
                <input
                  name="photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
              <label>
                Vertical focal point (top to bottom)
                <input
                  name="focalY"
                  type="range"
                  min="0"
                  max="1"
                  step=".01"
                  defaultValue=".5"
                />
              </label>
              <label>
                Alt text
                <input
                  name="imageAlt"
                  maxLength={300}
                  defaultValue={current?.imageAlt}
                />
              </label>
              <label>
                Photo credit
                <input
                  name="imageCredit"
                  maxLength={300}
                  defaultValue={current?.imageCredit}
                />
              </label>
              <label>
                Tags, separated by commas
                <input
                  name="tags"
                  defaultValue={JSON.parse(current?.tagsJson ?? "[]").join(
                    ", ",
                  )}
                />
              </label>
              <label>
                Related brand
                <select
                  name="brandSlug"
                  defaultValue={current?.brandSlug ?? ""}
                >
                  <option value="">None</option>
                  {launchManufacturerChannels.map((b) => (
                    <option key={b.slug} value={b.slug}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              {editable && <button type="submit">Save draft</button>}
            </fieldset>
          </form>
        )}
        {current && (
          <div className="deskWorkflow">
            <a
              href={"/studio/news?preview=" + current.slug}
              target="_blank"
              rel="noopener"
            >
              Preview saved article
            </a>
            {current.source === "studio" && (
              <>
                {current.state === "Approved" && (
                  <label>
                    Publication time (local)
                    <input
                      type="datetime-local"
                      value={schedule}
                      onChange={(e) => setSchedule(e.target.value)}
                    />
                  </label>
                )}
                {next[current.state]?.map((action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={busy || dirty}
                    onClick={() => void transition(action)}
                  >
                    {names[action]}
                  </button>
                ))}
              </>
            )}
          </div>
        )}
        <output aria-live="polite">{message}</output>
      </dialog>
    </>
  );
}
