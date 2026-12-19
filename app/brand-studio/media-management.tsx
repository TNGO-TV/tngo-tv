"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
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

type FilterKind = "all" | Item["kind"];

const PAGE_SIZE = 10;

const filters: Array<{ kind: FilterKind; label: string }> = [
  { kind: "all", label: "All" },
  { kind: "film", label: "Films" },
  { kind: "story", label: "Stories" },
  { kind: "flare", label: "Flares" },
];

function formatKind(kind: Item["kind"]) {
  if (kind === "story") return "Story";
  if (kind === "flare") return "Flare";
  return "Film";
}

function formatStatus(status: string) {
  const normalized = status.toLowerCase();
  if (normalized === "public_preview" || normalized === "live") return "Live";
  if (normalized === "draft_only") return "Private";
  if (normalized === "pending") return "In review";
  return normalized.replaceAll("_", " ");
}

function thumbnailFor(slug: string, item: Item) {
  if (item.kind === "flare") {
    return `/api/v1/channels/${encodeURIComponent(slug)}/flares/${encodeURIComponent(item.id)}/image`;
  }
  return `/api/brand-studio/channels/${encodeURIComponent(slug)}/media/${encodeURIComponent(item.id)}/thumbnail`;
}

export function MediaManagement({
  slug,
  canEdit,
  artwork,
}: {
  slug: string;
  canEdit: boolean;
  artwork: (mediaId: string) => string | null;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState("");
  const [query, setQuery] = useState("");
  const [filterKind, setFilterKind] = useState<FilterKind>("all");
  const [page, setPage] = useState(1);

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

  const counts = useMemo(
    () => ({
      all: items.length,
      film: items.filter((item) => item.kind === "film").length,
      story: items.filter((item) => item.kind === "story").length,
      flare: items.filter((item) => item.kind === "flare").length,
    }),
    [items],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filterKind !== "all" && item.kind !== filterKind) return false;
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        item.label.toLowerCase().includes(needle) ||
        item.status.toLowerCase().includes(needle)
      );
    });
  }, [items, filterKind, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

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

      <div className="bsManagementToolbar">
        <div className="bsManagementFilters" role="group" aria-label="Filter media by type">
          {filters.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              className={filterKind === kind ? "bsManagementActive" : ""}
              aria-pressed={filterKind === kind}
              onClick={() => {
                setFilterKind(kind);
                setPage(1);
              }}
            >
              {label} ({counts[kind]})
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Search channel media"
          placeholder="Search titles…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
      </div>

      {visible.length === 0 ? (
        <p className="tv-empty">
          {items.length === 0
            ? "No media in this channel yet."
            : "No media matches the current filter."}
        </p>
      ) : (
        <ol>
          {visible.map((item) => {
            const thumbnail = item.kind === "flare" ? thumbnailFor(slug, item) : artwork(item.id);
            const sameKind = items.filter((entry) => entry.kind === item.kind);
            const kindIndex = sameKind.findIndex((entry) => entry.id === item.id);
            return (
              <li
                key={item.id}
                onDragOver={(event) => {
                  if (canEdit) event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  reorder(item.kind, dragged, item.id);
                }}
              >
                <div className="bsManagementRowHead">
                  <div className="bsManagementThumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {thumbnail && <img src={thumbnail} alt="" loading="lazy" />}
                  </div>
                  <div className="bsManagementMeta">
                    <strong>{formatKind(item.kind)}</strong>
                    <span>· {formatStatus(item.status)}</span>
                    <span>
                      ·{" "}
                      {item.memberViews === null
                        ? "—"
                        : `${item.memberViews} member views · ${item.freeViews ?? 0} free views`}
                    </span>
                  </div>
                </div>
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
                            value.id === item.id ? { ...value, title: event.target.value } : value,
                          ),
                        )
                      }
                    />
                  </label>
                  {item.kind === "flare" && (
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
                  {canEdit && (
                    <div className="bsManagementActions">
                      <button type="submit" disabled={busy}>
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={busy || kindIndex <= 0}
                        onClick={() => reorder(item.kind, item.id, sameKind[kindIndex - 1].id)}
                      >
                        Move up
                      </button>
                      <button
                        type="button"
                        disabled={busy || kindIndex < 0 || kindIndex === sameKind.length - 1}
                        onClick={() => reorder(item.kind, item.id, sameKind[kindIndex + 1].id)}
                      >
                        Move down
                      </button>
                      {item.kind === "film" && (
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
            );
          })}
        </ol>
      )}

      {totalPages > 1 && (
        <div className="bsManagementPager" aria-label="Media pagination">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
