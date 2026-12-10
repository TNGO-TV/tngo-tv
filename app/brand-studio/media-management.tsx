"use client";
import { useCallback, useEffect, useState } from "react";
import "./content-tools.css";
type Item = {
  id: string;
  title: string;
  label: string;
  kind: "film" | "story" | "flare";
  version: number;
  status: string;
  featured: number;
  /** Verified paid members and free viewers, always shown as separate lines. */
  memberViews: number | null;
  freeViews: number | null;
};
const kinds = [
  { kind: "film", label: "Films" },
  { kind: "story", label: "Stories" },
  { kind: "flare", label: "Flares" },
] as const;
export function MediaManagement({ slug, canEdit }: { slug: string; canEdit: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState("");
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(slug)}/media-management`;
  const load = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok) throw new Error("Media unavailable.");
    const body = (await response.json()) as { items: Item[] };
    setItems(body.items);
  }, [endpoint]);
  useEffect(() => {
    let active = true;
    void fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Media unavailable.");
        const body = (await response.json()) as { items: Item[] };
        if (active) setItems(body.items);
      })
      .catch((error) => {
        if (active) setError(error instanceof Error ? error.message : "Load failed.");
      });
    return () => {
      active = false;
    };
  }, [endpoint]);
  async function mutate(body: object) {
    if (busy || !canEdit) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(result.message ?? "Save failed.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setBusy(false);
      setDragged("");
    }
  }
  function reorder(kind: Item["kind"], source: string, target: string) {
    const ids = items.filter((item) => item.kind === kind).map((item) => item.id);
    const from = ids.indexOf(source),
      to = ids.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    void mutate({ action: "reorder", kind, ids });
  }
  return (
    <section className="bsManagement" aria-label="Manage media">
      <h2>Manage media</h2>
      {error && <p role="alert">{error}</p>}
      {kinds.map(({ kind, label }) => {
        const row = items.filter((item) => item.kind === kind);
        return (
          <section key={kind} aria-label={label}>
            <h3>{label}</h3>
            <ol>
              {row.map((item, index) => (
                <li
                  key={item.id}
                  onDragOver={(event) => {
                    if (canEdit) event.preventDefault();
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    reorder(kind, dragged, item.id);
                  }}
                >
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void mutate({
                        action: "save",
                        id: item.id,
                        version: item.version,
                        title: item.title,
                        label: item.label,
                      });
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Move ${item.title}`}
                      draggable={canEdit && !busy}
                      onDragStart={() => setDragged(item.id)}
                      disabled={!canEdit || busy}
                    >
                      ↕
                    </button>
                    <label>
                      Title
                      <input
                        maxLength={160}
                        value={item.title}
                        disabled={!canEdit || busy}
                        onChange={(event) =>
                          setItems((current) =>
                            current.map((value) =>
                              value.id === item.id
                                ? { ...value, title: event.target.value }
                                : value,
                            ),
                          )
                        }
                      />
                    </label>
                    {kind === "flare" && (
                      <label>
                        Photo description
                        <input
                          maxLength={160}
                          value={item.label}
                          disabled={!canEdit || busy}
                          onChange={(event) =>
                            setItems((current) =>
                              current.map((value) =>
                                value.id === item.id
                                  ? { ...value, label: event.target.value }
                                  : value,
                              ),
                            )
                          }
                        />
                      </label>
                    )}
                    <span>
                      {item.memberViews === null ? (
                        "—"
                      ) : (
                        <>
                          {item.memberViews} member views
                          <br />
                          {item.freeViews ?? 0} free views
                        </>
                      )}
                    </span>
                    {canEdit && (
                      <div className="bsManagementActions">
                        <button type="submit" disabled={busy}>
                          Save
                        </button>
                        <button
                          type="button"
                          disabled={busy || index === 0}
                          onClick={() => reorder(kind, item.id, row[index - 1].id)}
                        >
                          Move up
                        </button>
                        <button
                          type="button"
                          disabled={busy || index === row.length - 1}
                          onClick={() => reorder(kind, item.id, row[index + 1].id)}
                        >
                          Move down
                        </button>
                        {kind === "film" && (
                          <button
                            type="button"
                            disabled={busy || item.status !== "public_preview"}
                            aria-pressed={Boolean(item.featured)}
                            onClick={() =>
                              void mutate({ action: "feature", id: item.id, version: item.version })
                            }
                          >
                            Play button film
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void mutate({ action: "unpublish", id: item.id, version: item.version })
                          }
                        >
                          Unpublish
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void mutate({ action: "delete", id: item.id, version: item.version })
                          }
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </form>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </section>
  );
}
