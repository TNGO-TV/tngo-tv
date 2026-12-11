"use client";
import { useEffect, useState } from "react";
import {
  sectionNames,
  newItem,
  emptyImage,
  type HomepageContent,
  type HomeSection,
  type HomeItem,
  type HomeImage,
} from "../../../lib/domain/homepage";
import { HomepageView } from "../../homepage-view";
import { HomepageSlotsPanel, compressToSlotWebp } from "./homepage-slots-panel";
import "./homepage-editor.css";
type Workspace = {
  draft: HomepageContent;
  version: number;
  publishedVersion: number;
  publishedAt: string | null;
  hasUnpublishedChanges: boolean;
};
// Home v3.1: the editor sets the media for the four Features blocks; everything else is fixed by the brief.
const lists = new Set<string>();
const sectionImages = new Set(["hero", "brands", "academy", "creators", "events"]);
function Field({
  label,
  value,
  onChange,
  type = "text",
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  multiline?: boolean;
}) {
  return (
    <label className="homeCMSField">
      <span>{label}</span>
      {multiline ? (
        <textarea
          value={value}
          rows={3}
          maxLength={1600}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          value={value}
          type={type}
          maxLength={1200}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}
function Picture({
  value,
  onChange,
  upload,
}: {
  value: HomeImage;
  onChange: (v: HomeImage) => void;
  upload: (file: File) => Promise<string>;
}) {
  const preview = value.src.replace("/api/v1/homepage/assets/", "/api/studio/partner-assets/");
  return (
    <fieldset className="homeCMSPicture">
      <legend>Image & attribution</legend>
      {preview && <img src={preview} alt={value.alt || "Selected artwork"} />}
      <label className="homeCMSField">
        <span>Upload JPG, PNG or WebP · up to 8 MB</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              const src = await upload(file);
              if (src) onChange({ ...value, src });
            }
            e.target.value = "";
          }}
        />
      </label>
      <Field
        label="Existing public image path"
        value={value.src}
        onChange={(src) => onChange({ ...value, src })}
      />
      <Field
        label="Image description"
        value={value.alt}
        onChange={(alt) => onChange({ ...value, alt })}
      />
      <Field
        label="Photo credit / archive caption"
        value={value.credit}
        onChange={(credit) => onChange({ ...value, credit })}
      />
      <Field
        label="Photo source link"
        value={value.creditUrl}
        onChange={(creditUrl) => onChange({ ...value, creditUrl })}
      />
      <div className="homeCMSTwo">
        <Field
          label="License name"
          value={value.license}
          onChange={(license) => onChange({ ...value, license })}
        />
        <Field
          label="License link"
          value={value.licenseUrl}
          onChange={(licenseUrl) => onChange({ ...value, licenseUrl })}
        />
      </div>
      {value.src && (
        <button type="button" onClick={() => onChange({ ...emptyImage })}>
          Remove image
        </button>
      )}
    </fieldset>
  );
}
export default function HomepageEditor() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null),
    [content, setContent] = useState<HomepageContent | null>(null),
    [selected, setSelected] = useState("hero"),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [preview, setPreview] = useState(false),
    [rights, setRights] = useState(false),
    [approved, setApproved] = useState(false);
  async function load() {
    setBusy(true);
    try {
      const r = await fetch("/api/studio/homepage", { cache: "no-store" });
      const d = (await r.json()) as Workspace & { message?: string; asset: { id: string } };
      if (!r.ok) throw Error(d.message || "The homepage editor could not load.");
      setWorkspace(d);
      setContent(d.draft);
      setDirty(false);
      setRights(false);
      setApproved(false);
      setMessage("Saved draft reloaded. Review this edition before publishing.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Load failed.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/homepage", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const d = (await r.json()) as Workspace & { message?: string; asset: { id: string } };
        if (!r.ok) throw Error(d.message || "The homepage editor could not load.");
        if (!controller.signal.aborted) {
          setWorkspace(d);
          setContent(d.draft);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setMessage(e.message);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const fn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);
  function change(next: HomepageContent) {
    setContent(next);
    setDirty(true);
    setApproved(false);
    setRights(false);
  }
  function updateSection(values: Partial<HomeSection>) {
    if (content)
      change({
        ...content,
        sections: content.sections.map((s) => (s.id === selected ? { ...s, ...values } : s)),
      });
  }
  function moveSection(index: number, offset: number) {
    if (!content) return;
    const sections = [...content.sections],
      next = index + offset;
    if (next < 0 || next >= sections.length) return;
    [sections[index], sections[next]] = [sections[next], sections[index]];
    change({ ...content, sections });
  }
  function updateItem(index: number, values: Partial<HomeItem>) {
    if (section)
      updateSection({
        items: section.items.map((i, j) => (j === index ? { ...i, ...values } : i)),
      });
  }
  function moveItem(index: number, offset: number) {
    if (!section) return;
    const items = [...section.items],
      next = index + offset;
    if (next < 0 || next >= items.length) return;
    [items[index], items[next]] = [items[next], items[index]];
    updateSection({ items });
  }
  async function upload(file: File) {
    setBusy(true);
    setMessage("Optimizing & uploading…");
    try {
      const readyFile =
        file.size > 2 * 1024 * 1024 || file.type === "image/png"
          ? await compressToSlotWebp(file, 1920, 1080)
          : file;
      const form = new FormData();
      form.set("file", readyFile);
      const r = await fetch("/api/studio/partner-assets", { method: "POST", body: form });
      const d = (await r.json()) as Workspace & { message?: string; asset: { id: string } };
      if (!r.ok) throw Error(d.message || "Upload failed.");
      setMessage(
        readyFile !== file
          ? `Image optimized (${(file.size / 1024 / 1024).toFixed(1)} MB → ${Math.round(readyFile.size / 1024)} KB WebP) and uploaded.`
          : "Image uploaded.",
      );
      return "/api/v1/homepage/assets/" + d.asset.id;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Upload failed.");
      return "";
    } finally {
      setBusy(false);
    }
  }
  async function submit(action: "save" | "publish") {
    if (!content || !workspace) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/studio/homepage", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          expectedVersion: workspace.version,
          content: action === "save" ? content : undefined,
          publishConfirmed: approved,
          rightsConfirmed: rights,
        }),
      });
      const d = (await r.json()) as Workspace & { message?: string; asset: { id: string } };
      if (!r.ok) throw Error(d.message || "Save failed.");
      setWorkspace(d);
      setContent(d.draft);
      setDirty(false);
      setApproved(false);
      setRights(false);
      setMessage(action === "save" ? "Draft saved." : "Homepage published.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }
  const section = content?.sections.find((s) => s.id === selected);
  if (preview && content) {
    const draft = structuredClone(content);
    for (const s of draft.sections)
      for (const image of [s.image, ...s.items.map((i) => i.image)])
        image.src = image.src.replace("/api/v1/homepage/assets/", "/api/studio/partner-assets/");
    return (
      <div className="homepageEditorPreview">
        <div className="homeCMSPreviewBar">
          <strong>Draft</strong>
          <span>{dirty ? "Includes unsaved changes" : "Saved draft"}</span>
          <button onClick={() => setPreview(false)}>Back to editor</button>
        </div>
        <HomepageView content={draft} preview />
      </div>
    );
  }
  return (
    <main className="homeCMS">
      <header>
        <a href="/studio">← TNGO Studio</a>
        <h1>Homepage Studio</h1>
        <p>Shape the front page. Save privately, preview, then publish the edition you approve.</p>
      </header>
      {message && (
        <p className="homeCMSMessage" role="status">
          {message}
        </p>
      )}
      {!content || !workspace || !section ? (
        <div>
          <p>Loading your homepage workspace…</p>
          <button onClick={load} disabled={busy}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="homeCMSToolbar">
            <span>
              {dirty
                ? "Unsaved changes"
                : workspace.hasUnpublishedChanges
                  ? "Saved draft · not yet published"
                  : "Published edition"}
              {workspace.publishedAt &&
                ` · Last published ${new Date(workspace.publishedAt).toLocaleString()}`}
            </span>
            <button disabled={busy} onClick={() => setPreview(true)}>
              Preview homepage
            </button>
            <button
              className="homeCMSPrimary"
              disabled={busy || (!dirty && workspace.version > 0)}
              onClick={() => submit("save")}
            >
              {busy ? "Working…" : "Save draft"}
            </button>
          </div>
          <div className="homeCMSLayout">
            <aside aria-label="Homepage sections">
              <p>SECTION ORDER</p>
              {content.sections.map((s, index) => (
                <div key={s.id} className={selected === s.id ? "selected" : ""}>
                  <button disabled={busy} onClick={() => setSelected(s.id)}>
                    {sectionNames[s.id]}
                    {!s.enabled && <small>Hidden</small>}
                  </button>
                  <button
                    disabled={busy || index === 0}
                    aria-label={`Move ${sectionNames[s.id]} up`}
                    onClick={() => moveSection(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    disabled={busy || index === content.sections.length - 1}
                    aria-label={`Move ${sectionNames[s.id]} down`}
                    onClick={() => moveSection(index, 1)}
                  >
                    ↓
                  </button>
                </div>
              ))}
            </aside>
            <section className="homeCMSForm">
              <fieldset disabled={busy}>
                <h2>{sectionNames[section.id]}</h2>
                <label className="homeCMSCheck">
                  <input
                    type="checkbox"
                    checked={section.id === "news" ? true : section.enabled}
                    disabled={section.id === "news"}
                    onChange={(e) => updateSection({ enabled: e.target.checked })}
                  />
                  {section.id === "news"
                    ? "News is always visible on the homepage"
                    : "Show this section"}
                </label>
                {section.id !== "explore" && (
                  <>
                    {section.id !== "footer" && (
                      <Field
                        label="Section label"
                        value={section.label}
                        onChange={(label) => updateSection({ label })}
                      />
                    )}
                    <Field
                      label="Heading (one line per line break)"
                      multiline
                      value={section.title}
                      onChange={(title) => updateSection({ title })}
                    />
                    <Field
                      label="Introduction"
                      multiline
                      value={section.text}
                      onChange={(text) => updateSection({ text })}
                    />
                    {!["brands", "coming-up"].includes(section.id) && (
                      <Field
                        label="Supporting text / disclosure"
                        multiline
                        value={section.detail}
                        onChange={(detail) => updateSection({ detail })}
                      />
                    )}
                  </>
                )}
                {sectionImages.has(section.id) && (
                  <Picture
                    value={section.image}
                    onChange={(image) => updateSection({ image })}
                    upload={upload}
                  />
                )}
                {sectionImages.has(section.id) && (
                  <p className="homeCMSNote">
                    Video playback is managed through Mux in Channel Studio and TNGO Watch.
                  </p>
                )}

                {lists.has(section.id) && (
                  <div className="homeCMSItems">
                    <h3>
                      {section.id === "events"
                        ? "Events"
                        : section.id === "news"
                          ? "Stories"
                          : "Items"}
                    </h3>
                    {section.items.map((i, index) => (
                      <details key={i.id} open={index === 0}>
                        <summary>
                          {index + 1}. {i.title}
                        </summary>
                        <div className="homeCMSItemTools">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => moveItem(index, -1)}
                          >
                            Move up
                          </button>
                          <button
                            type="button"
                            disabled={index === section.items.length - 1}
                            onClick={() => moveItem(index, 1)}
                          >
                            Move down
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateSection({ items: section.items.filter((v) => v.id !== i.id) })
                            }
                          >
                            Remove
                          </button>
                        </div>
                        <Field
                          label="Title"
                          value={i.title}
                          onChange={(title) => updateItem(index, { title })}
                        />
                        {["explore", "news", "events", "coming-up"].includes(section.id) && (
                          <Field
                            label="Category / label"
                            value={i.label}
                            onChange={(label) => updateItem(index, { label })}
                          />
                        )}
                        {section.id !== "brands" && (
                          <Field
                            label="Summary"
                            multiline
                            value={i.text}
                            onChange={(text) => updateItem(index, { text })}
                          />
                        )}
                        {section.id !== "charter" && section.id !== "brands" && (
                          <Field
                            label="Destination / original story URL"
                            value={i.href}
                            onChange={(href) => updateItem(index, { href })}
                          />
                        )}
                        {["news", "events", "coming-up"].includes(section.id) && (
                          <Field
                            label={
                              section.id === "coming-up" ? "Status" : "Original source / organiser"
                            }
                            value={i.source}
                            onChange={(source) => updateItem(index, { source })}
                          />
                        )}
                        {["news", "events"].includes(section.id) && (
                          <Field
                            label={section.id === "news" ? "Publication date" : "Start date"}
                            type="date"
                            value={i.date}
                            onChange={(date) => updateItem(index, { date })}
                          />
                        )}
                        {section.id === "events" && (
                          <>
                            <Field
                              label="End date"
                              type="date"
                              value={i.endDate}
                              onChange={(endDate) => updateItem(index, { endDate })}
                            />
                            <Field
                              label="Location"
                              value={i.location}
                              onChange={(location) => updateItem(index, { location })}
                            />
                            <label className="homeCMSField">
                              <span>Coverage</span>
                              <select
                                value={i.coverage}
                                onChange={(e) =>
                                  updateItem(index, {
                                    coverage: e.target.value as HomeItem["coverage"],
                                    status: "scheduled",
                                  })
                                }
                              >
                                <option value="external">
                                  External event listing — not a TNGO stream
                                </option>
                                <option value="tngo">TNGO broadcast</option>
                              </select>
                            </label>
                            <label className="homeCMSField">
                              <span>Status</span>
                              <select
                                value={i.status}
                                onChange={(e) =>
                                  updateItem(index, {
                                    status: e.target.value as HomeItem["status"],
                                  })
                                }
                              >
                                <option value="scheduled">Scheduled</option>
                                {i.coverage === "tngo" && (
                                  <option value="live">Live now — stream is running</option>
                                )}
                                <option value="replay">Replay / recap available</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                            </label>
                            {i.status === "live" && (
                              <Field
                                label="Live badge expires (UTC, e.g. 2026-09-12T21:00:00Z)"
                                value={i.liveUntil}
                                onChange={(liveUntil) => updateItem(index, { liveUntil })}
                              />
                            )}
                            <p>
                              <a href="/studio/broadcasts">Broadcast Studio</a>
                            </p>
                          </>
                        )}
                        {["news", "events", "brands", "coming-up"].includes(section.id) && (
                          <Picture
                            value={i.image}
                            onChange={(image) => updateItem(index, { image })}
                            upload={upload}
                          />
                        )}
                      </details>
                    ))}
                    {section.items.length < 12 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSection({
                            items: [
                              ...section.items,
                              newItem({
                                title:
                                  section.id === "events"
                                    ? "New event"
                                    : section.id === "news"
                                      ? "New story"
                                      : "New item",
                              }),
                            ],
                          })
                        }
                      >
                        Add{" "}
                        {section.id === "events"
                          ? "event"
                          : section.id === "news"
                            ? "story"
                            : "item"}
                      </button>
                    )}
                  </div>
                )}
              </fieldset>
            </section>
          </div>
          <section className="homeCMSPublish">
            <h2>Publish this edition</h2>
            <p>
              Publishing updates the homepage for every visitor. Save your changes and review the
              preview first.
            </p>
            <label className="homeCMSCheck">
              <input
                type="checkbox"
                checked={rights}
                onChange={(e) => setRights(e.target.checked)}
                disabled={busy || dirty}
              />
              I have checked sources, image rights and event viewing details.
            </label>
            <label className="homeCMSCheck">
              <input
                type="checkbox"
                checked={approved}
                onChange={(e) => setApproved(e.target.checked)}
                disabled={busy || dirty}
              />
              I have reviewed this saved edition and approve publication.
            </label>
            <button
              className="homeCMSPrimary"
              disabled={busy || dirty || !approved || !rights || workspace.version === 0}
              onClick={() => submit("publish")}
            >
              Publish homepage
            </button>
            {dirty && <p>Save the draft before publishing.</p>}
            <details>
              <summary>Reload saved content</summary>
              <button onClick={load} disabled={busy}>
                Discard unsaved edits and reload
              </button>
            </details>
          </section>
          <HomepageSlotsPanel />
        </>
      )}
    </main>
  );
}
