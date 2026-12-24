"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  clampCoordinate,
  HOTSPOT_MAX_PINS,
  type HotspotPlacement,
  type HotspotStatus,
  type StudioHotspotCatalogProduct,
  type StudioHotspotDesk,
  type StudioHotspotScene,
} from "../../../lib/domain/shop-hotspots";
import { shopMoney } from "../../../lib/domain/shop-money";
import "../directory.css";
import "./hotspots-studio.css";

type EditablePin = {
  localId: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
};

type NewSceneDraft = {
  title: string;
  subtitle: string;
  placement: HotspotPlacement;
  status: HotspotStatus;
  imageAlt: string;
};

type EditorDraft = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  placement: HotspotPlacement;
  status: HotspotStatus;
  imageAlt: string;
  sortOrder: number;
  image: string | null;
  pins: EditablePin[];
};

const EMPTY_NEW_SCENE: NewSceneDraft = {
  title: "",
  subtitle: "",
  placement: "both",
  status: "draft",
  imageAlt: "",
};

const PLACEMENT_LABELS: Record<HotspotPlacement, string> = {
  shop: "Store",
  "live-shopping": "Live Shopping",
  both: "Store & Live Shopping",
};

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) {
    throw new Error(body.message || "Request failed. Try again.");
  }
  return body;
}

function sceneToEditor(scene: StudioHotspotScene): EditorDraft {
  return {
    id: scene.id,
    slug: scene.slug,
    title: scene.title,
    subtitle: scene.subtitle,
    placement: scene.placement,
    status: scene.status,
    imageAlt: scene.imageAlt,
    sortOrder: scene.sortOrder,
    image: scene.image,
    pins: scene.pins.map((pin) => ({
      localId: pin.id,
      productId: pin.productId,
      xPct: pin.xPct,
      yPct: pin.yPct,
      label: pin.label,
    })),
  };
}

/** Studio desk for authoring Shop-the-Build interactive hotspot scenes and click-to-place pins. */
export default function StudioHotspotsPage() {
  const [desk, setDesk] = useState<StudioHotspotDesk | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorDraft | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [repositionMode, setRepositionMode] = useState(false);

  const [newDraft, setNewDraft] = useState<NewSceneDraft>(EMPTY_NEW_SCENE);
  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [newFileResetKey, setNewFileResetKey] = useState(0);
  const [replaceFileResetKey, setReplaceFileResetKey] = useState(0);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);

  const applyDesk = useCallback((data: StudioHotspotDesk, preferredSceneId?: string | null) => {
    setDesk(data);
    setSelectedId((current) => {
      const targetId = preferredSceneId !== undefined ? preferredSceneId : current;
      const found =
        (targetId ? data.scenes.find((scene) => scene.id === targetId) : null) ??
        data.scenes[0] ??
        null;
      if (found) {
        setEditor(sceneToEditor(found));
        setSelectedPinId((prevPin) =>
          found.pins.some((pin) => pin.id === prevPin) ? prevPin : (found.pins[0]?.id ?? null),
        );
        setDirty(false);
        return found.id;
      }
      setEditor(null);
      setSelectedPinId(null);
      setDirty(false);
      return null;
    });
  }, []);

  const loadDesk = useCallback(
    async (preferredSceneId?: string | null) => {
      const data = await apiJson<StudioHotspotDesk>("/api/studio/hotspots");
      applyDesk(data, preferredSceneId);
    },
    [applyDesk],
  );

  useEffect(() => {
    let cancelled = false;
    apiJson<StudioHotspotDesk>("/api/studio/hotspots")
      .then((data) => {
        if (!cancelled) applyDesk(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setNotice(error instanceof Error ? error.message : "Could not load hotspots.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applyDesk]);

  const catalogue = desk?.catalogue ?? [];
  const productById = (id: string): StudioHotspotCatalogProduct | undefined =>
    catalogue.find((item) => item.id === id);

  function selectScene(scene: StudioHotspotScene) {
    setSelectedId(scene.id);
    setEditor(sceneToEditor(scene));
    setSelectedPinId(scene.pins[0]?.id ?? null);
    setRepositionMode(false);
    setDirty(false);
    setNotice("");
  }

  function updateEditor(updater: (current: EditorDraft) => EditorDraft) {
    setEditor((current) => {
      if (!current) return current;
      setDirty(true);
      return updater(current);
    });
  }

  async function uploadSceneImage(sceneId: string, file: File) {
    const form = new FormData();
    form.append("image", file);
    const saved = await apiJson<{ image: string }>(
      `/api/studio/hotspots/${encodeURIComponent(sceneId)}/image`,
      { method: "POST", body: form },
    );
    return saved.image;
  }

  async function handleCreateScene(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const { scene } = await apiJson<{ scene: StudioHotspotScene }>("/api/studio/hotspots", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(newDraft),
      });
      if (newPhoto) {
        await uploadSceneImage(scene.id, newPhoto);
      }
      setNewDraft(EMPTY_NEW_SCENE);
      setNewPhoto(null);
      setNewFileResetKey((n) => n + 1);
      await loadDesk(scene.id);
      setNotice("Build scene created. Click the photo to drop product pins.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not create build scene.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReplaceImage(file: File | null) {
    if (!file || !editor || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const imageUrl = await uploadSceneImage(editor.id, file);
      setEditor((current) => (current ? { ...current, image: imageUrl } : current));
      setDesk((current) =>
        current
          ? {
              ...current,
              scenes: current.scenes.map((scene) =>
                scene.id === editor.id ? { ...scene, image: imageUrl } : scene,
              ),
            }
          : current,
      );
      setReplaceFileResetKey((n) => n + 1);
      setNotice("Build photo uploaded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not upload build photo.");
    } finally {
      setBusy(false);
    }
  }

  async function persistEditor(nextStatus?: HotspotStatus) {
    if (!editor || busy) return;
    const statusToSave = nextStatus ?? editor.status;

    const missingProduct = editor.pins.find((pin) => !pin.productId);
    if (missingProduct) {
      setSelectedPinId(missingProduct.localId);
      setNotice("Assign a published store product to every pin before saving.");
      return;
    }

    if (statusToSave === "published" && !editor.image) {
      setNotice("Upload a build photo before publishing so it appears on public pages.");
      return;
    }

    setBusy(true);
    setNotice("");
    try {
      const { scene } = await apiJson<{ scene: StudioHotspotScene }>(
        `/api/studio/hotspots/${encodeURIComponent(editor.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: editor.title,
            subtitle: editor.subtitle,
            slug: editor.slug,
            placement: editor.placement,
            status: statusToSave,
            imageAlt: editor.imageAlt,
            sortOrder: editor.sortOrder,
            pins: editor.pins.map((pin, index) => ({
              productId: pin.productId,
              xPct: pin.xPct,
              yPct: pin.yPct,
              label: pin.label,
              sortOrder: index,
            })),
          }),
        },
      );
      await loadDesk(scene.id);
      if (nextStatus === "published") {
        setNotice(
          scene.pins.length > 0
            ? "Build scene published and live."
            : "Build scene marked published. Add at least one pin to display it publicly.",
        );
      } else if (nextStatus === "draft") {
        setNotice("Build scene unpublished and moved back to draft.");
      } else {
        setNotice("Build scene and pins saved.");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save build scene.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteScene(sceneId: string, title: string) {
    if (busy) return;
    if (!window.confirm(`Delete "${title}" and all of its pins?`)) return;
    setBusy(true);
    setNotice("");
    try {
      await apiJson(`/api/studio/hotspots/${encodeURIComponent(sceneId)}`, {
        method: "DELETE",
      });
      await loadDesk(selectedId === sceneId ? null : selectedId);
      setNotice("Build scene deleted.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not delete build scene.");
    } finally {
      setBusy(false);
    }
  }

  function handleCanvasClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!editor || !editor.image) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPct = clampCoordinate(((event.clientX - rect.left) / rect.width) * 100);
    const yPct = clampCoordinate(((event.clientY - rect.top) / rect.height) * 100);

    if (repositionMode && selectedPinId) {
      updateEditor((current) => ({
        ...current,
        pins: current.pins.map((pin) =>
          pin.localId === selectedPinId ? { ...pin, xPct, yPct } : pin,
        ),
      }));
      setRepositionMode(false);
      setNotice(`Pin repositioned to (${xPct}%, ${yPct}%). Remember to save.`);
      return;
    }

    if (editor.pins.length >= HOTSPOT_MAX_PINS) {
      setNotice(`A scene can hold up to ${HOTSPOT_MAX_PINS} pins.`);
      return;
    }

    const defaultProductId = catalogue[0]?.id ?? "";
    const localId = `new_${crypto.randomUUID()}`;
    updateEditor((current) => ({
      ...current,
      pins: [
        ...current.pins,
        {
          localId,
          productId: defaultProductId,
          xPct,
          yPct,
          label: "",
        },
      ],
    }));
    setSelectedPinId(localId);
    setNotice(
      defaultProductId
        ? `Pin #${editor.pins.length + 1} placed at (${xPct}%, ${yPct}%). Choose its product and save.`
        : `Pin placed at (${xPct}%, ${yPct}%). Publish a store product first to assign it.`,
    );
  }

  function updatePin(pinId: string, patch: Partial<EditablePin>) {
    updateEditor((current) => ({
      ...current,
      pins: current.pins.map((pin) => (pin.localId === pinId ? { ...pin, ...patch } : pin)),
    }));
  }

  function removePin(pinId: string) {
    if (!editor) return;
    const remaining = editor.pins.filter((pin) => pin.localId !== pinId);
    updateEditor((current) => ({ ...current, pins: remaining }));
    if (selectedPinId === pinId) {
      setSelectedPinId(remaining[0]?.localId ?? null);
      setRepositionMode(false);
    }
  }

  const selectedPin = editor?.pins.find((pin) => pin.localId === selectedPinId) ?? null;
  const selectedPinIndex = selectedPin
    ? (editor?.pins.findIndex((pin) => pin.localId === selectedPin.localId) ?? -1)
    : -1;

  return (
    <main className="studioDirectory hotspotDesk">
      <p>TNGO Studio</p>
      <h1>Shop Hotspots</h1>
      <div role="status" className="hotspotDeskNotice">
        {notice}
      </div>

      <section aria-labelledby="hotspot-scenes-heading">
        <div className="hotspotDeskSectionHead">
          <h2 id="hotspot-scenes-heading">Build scenes</h2>
          <span className="hotspotDeskCount">
            {desk ? `${desk.scenes.length} total` : "Loading…"}
          </span>
        </div>

        {desk && desk.scenes.length === 0 ? (
          <p className="hotspotDeskEmpty">
            No build scenes yet. Create your first interactive rifle or gear build below.
          </p>
        ) : (
          <ul className="hotspotDeskSceneList">
            {desk?.scenes.map((scene) => {
              const isSelected = scene.id === selectedId;
              return (
                <li
                  key={scene.id}
                  className={`hotspotDeskSceneRow${isSelected ? " hotspotDeskSceneRow--active" : ""}`}
                >
                  <div className="hotspotDeskSceneSummary">
                    <div className="hotspotDeskSceneBadges">
                      <span
                        className={`hotspotDeskBadge${scene.status === "published" ? " hotspotDeskBadge--live" : ""}`}
                      >
                        {scene.status === "published" ? "Published" : "Draft"}
                      </span>
                      <span className="hotspotDeskBadge">{PLACEMENT_LABELS[scene.placement]}</span>
                      <span className="hotspotDeskBadge">
                        {scene.pins.length} {scene.pins.length === 1 ? "pin" : "pins"}
                      </span>
                    </div>
                    <strong className="hotspotDeskSceneTitle">{scene.title}</strong>
                    {scene.subtitle ? (
                      <p className="hotspotDeskSceneSub">{scene.subtitle}</p>
                    ) : null}
                  </div>
                  <div className="hotspotDeskRowActions">
                    <button
                      type="button"
                      className={isSelected ? "hotspotDeskBtnLime" : "hotspotDeskBtnDark"}
                      onClick={() => selectScene(scene)}
                    >
                      {isSelected ? "Editing" : "Edit pins"}
                    </button>
                    <button
                      type="button"
                      className="hotspotDeskBtnGhost"
                      disabled={busy}
                      onClick={() => void handleDeleteScene(scene.id, scene.title)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {editor ? (
        <section aria-labelledby="hotspot-author-heading" className="hotspotDeskAuthor">
          <div className="hotspotDeskSectionHead">
            <div>
              <h2 id="hotspot-author-heading">Interactive pin canvas: {editor.title}</h2>
              <p className="hotspotDeskHint">
                {repositionMode && selectedPinIndex >= 0
                  ? `Click anywhere on the build photo to move Pin #${selectedPinIndex + 1}.`
                  : "Click anywhere on the 16:9 build photo to drop a new product pin, or click an existing pin to inspect it."}
              </p>
            </div>
            <div className="hotspotDeskRowActions">
              <button
                type="button"
                className="hotspotDeskBtnLime"
                disabled={busy}
                onClick={() => void persistEditor()}
              >
                {busy ? "Saving…" : dirty ? "Save scene & pins *" : "Save scene & pins"}
              </button>
              <button
                type="button"
                className="hotspotDeskBtnDark"
                disabled={busy}
                onClick={() =>
                  void persistEditor(editor.status === "published" ? "draft" : "published")
                }
              >
                {editor.status === "published" ? "Unpublish" : "Publish live"}
              </button>
            </div>
          </div>

          <div className="hotspotDeskWorkspace">
            <div className="hotspotDeskCanvasCol">
              <div className="hotspotDeskCanvasToolbar">
                <label className="hotspotDeskUploadLabel">
                  <span>{editor.image ? "Replace build photo" : "Upload build photo"}</span>
                  <input
                    key={replaceFileResetKey}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(event) => void handleReplaceImage(event.target.files?.[0] ?? null)}
                  />
                </label>
                {selectedPin ? (
                  <button
                    type="button"
                    className={repositionMode ? "hotspotDeskBtnLime" : "hotspotDeskBtnGhost"}
                    onClick={() => setRepositionMode((mode) => !mode)}
                  >
                    {repositionMode
                      ? `Cancel reposition (#${selectedPinIndex + 1})`
                      : `Reposition pin #${selectedPinIndex + 1}`}
                  </button>
                ) : null}
              </div>

              {editor.image ? (
                <div
                  className={`hotspotDeskStage${repositionMode ? " hotspotDeskStage--reposition" : ""}`}
                  onClick={handleCanvasClick}
                  role="application"
                  aria-label="Click to place or reposition product hotspot pins"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={editor.image}
                    alt={editor.imageAlt || editor.title}
                    className="hotspotDeskStageImg"
                  />
                  {editor.pins.map((pin, index) => {
                    const active = pin.localId === selectedPinId;
                    const assigned = productById(pin.productId);
                    return (
                      <button
                        key={pin.localId}
                        type="button"
                        className={`hotspotDeskCanvasPin${active ? " hotspotDeskCanvasPin--selected" : ""}`}
                        style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                        title={assigned ? `#${index + 1} ${assigned.title}` : `Pin #${index + 1}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedPinId(pin.localId);
                          setRepositionMode(false);
                        }}
                      >
                        {index + 1}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="hotspotDeskNoPhoto">
                  <p>Upload a 16:9 JPEG, PNG or WebP build photo above to start placing pins.</p>
                </div>
              )}

              <div className="hotspotDeskMetaGrid">
                <label className="hotspotDeskField">
                  <span>Title</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editor.title}
                    onChange={(event) =>
                      updateEditor((cur) => ({ ...cur, title: event.target.value }))
                    }
                  />
                </label>
                <label className="hotspotDeskField">
                  <span>Slug</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={editor.slug}
                    onChange={(event) =>
                      updateEditor((cur) => ({ ...cur, slug: event.target.value }))
                    }
                  />
                </label>
                <label className="hotspotDeskField hotspotDeskField--wide">
                  <span>Subtitle</span>
                  <input
                    type="text"
                    maxLength={280}
                    value={editor.subtitle}
                    onChange={(event) =>
                      updateEditor((cur) => ({ ...cur, subtitle: event.target.value }))
                    }
                  />
                </label>
                <label className="hotspotDeskField">
                  <span>Placement</span>
                  <select
                    value={editor.placement}
                    onChange={(event) =>
                      updateEditor((cur) => ({
                        ...cur,
                        placement: event.target.value as HotspotPlacement,
                      }))
                    }
                  >
                    <option value="both">Store &amp; Live Shopping</option>
                    <option value="shop">Store only</option>
                    <option value="live-shopping">Live Shopping only</option>
                  </select>
                </label>
                <label className="hotspotDeskField">
                  <span>Sort order</span>
                  <input
                    type="number"
                    min={-9999}
                    max={9999}
                    value={editor.sortOrder}
                    onChange={(event) =>
                      updateEditor((cur) => ({
                        ...cur,
                        sortOrder: Number.parseInt(event.target.value || "0", 10) || 0,
                      }))
                    }
                  />
                </label>
                <label className="hotspotDeskField hotspotDeskField--wide">
                  <span>Image description (alt text)</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={editor.imageAlt}
                    onChange={(event) =>
                      updateEditor((cur) => ({ ...cur, imageAlt: event.target.value }))
                    }
                  />
                </label>
              </div>
            </div>

            <aside className="hotspotDeskPinPanel" aria-label="Hotspot pins">
              <div className="hotspotDeskPanelHead">
                <h3>
                  Pins ({editor.pins.length}/{HOTSPOT_MAX_PINS})
                </h3>
              </div>

              {editor.pins.length === 0 ? (
                <p className="hotspotDeskEmpty">
                  No pins placed yet. Click anywhere on the build photo to add a pin.
                </p>
              ) : (
                <ul className="hotspotDeskPinList">
                  {editor.pins.map((pin, index) => {
                    const assigned = productById(pin.productId);
                    const active = pin.localId === selectedPinId;
                    return (
                      <li key={pin.localId}>
                        <button
                          type="button"
                          className={`hotspotDeskPinItem${active ? " hotspotDeskPinItem--active" : ""}`}
                          onClick={() => {
                            setSelectedPinId(pin.localId);
                            setRepositionMode(false);
                          }}
                        >
                          <span className="hotspotDeskPinNum">{index + 1}</span>
                          <span className="hotspotDeskPinItemText">
                            <strong>{assigned?.title || "Unassigned product"}</strong>
                            <span>
                              {pin.label ? `${pin.label} · ` : ""}
                              {pin.xPct}%, {pin.yPct}%
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {selectedPin ? (
                <div className="hotspotDeskInspector">
                  <h4>Edit pin #{selectedPinIndex + 1}</h4>

                  <label className="hotspotDeskField">
                    <span>Linked store product</span>
                    <select
                      value={selectedPin.productId}
                      onChange={(event) =>
                        updatePin(selectedPin.localId, { productId: event.target.value })
                      }
                    >
                      <option value="">Choose a published product…</option>
                      {catalogue.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.brand ? `${item.brand} — ` : ""}
                          {item.title} ({shopMoney(item.priceMinor, item.currency)})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="hotspotDeskField">
                    <span>Optional label override</span>
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="e.g. Chassis, Optic, Bipod"
                      value={selectedPin.label}
                      onChange={(event) =>
                        updatePin(selectedPin.localId, { label: event.target.value })
                      }
                    />
                  </label>

                  <div className="hotspotDeskCoords">
                    <label className="hotspotDeskField">
                      <span>X position ({selectedPin.xPct}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={0.1}
                        value={selectedPin.xPct}
                        onChange={(event) =>
                          updatePin(selectedPin.localId, {
                            xPct: clampCoordinate(Number(event.target.value)),
                          })
                        }
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={selectedPin.xPct}
                        onChange={(event) =>
                          updatePin(selectedPin.localId, {
                            xPct: clampCoordinate(Number(event.target.value)),
                          })
                        }
                      />
                    </label>
                    <label className="hotspotDeskField">
                      <span>Y position ({selectedPin.yPct}%)</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={0.1}
                        value={selectedPin.yPct}
                        onChange={(event) =>
                          updatePin(selectedPin.localId, {
                            yPct: clampCoordinate(Number(event.target.value)),
                          })
                        }
                      />
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        value={selectedPin.yPct}
                        onChange={(event) =>
                          updatePin(selectedPin.localId, {
                            yPct: clampCoordinate(Number(event.target.value)),
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="hotspotDeskInspectorActions">
                    <button
                      type="button"
                      className={repositionMode ? "hotspotDeskBtnLime" : "hotspotDeskBtnDark"}
                      onClick={() => setRepositionMode((mode) => !mode)}
                    >
                      {repositionMode ? "Click photo now" : "Reposition pin"}
                    </button>
                    <button
                      type="button"
                      className="hotspotDeskBtnGhost"
                      onClick={() => removePin(selectedPin.localId)}
                    >
                      Remove pin
                    </button>
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="hotspot-new-heading">
        <h2 id="hotspot-new-heading">New build scene</h2>
        <form className="hotspotDeskCreateForm" onSubmit={handleCreateScene}>
          <div className="hotspotDeskMetaGrid">
            <label className="hotspotDeskField">
              <span>Title</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                placeholder="e.g. Precision PRS Match Rifle"
                value={newDraft.title}
                onChange={(event) => setNewDraft({ ...newDraft, title: event.target.value })}
              />
            </label>
            <label className="hotspotDeskField">
              <span>Placement</span>
              <select
                value={newDraft.placement}
                onChange={(event) =>
                  setNewDraft({
                    ...newDraft,
                    placement: event.target.value as HotspotPlacement,
                  })
                }
              >
                <option value="both">Store &amp; Live Shopping</option>
                <option value="shop">Store only</option>
                <option value="live-shopping">Live Shopping only</option>
              </select>
            </label>
            <label className="hotspotDeskField hotspotDeskField--wide">
              <span>Subtitle</span>
              <input
                type="text"
                maxLength={280}
                placeholder="Click any component on the rifle to inspect specs and add directly to cart."
                value={newDraft.subtitle}
                onChange={(event) => setNewDraft({ ...newDraft, subtitle: event.target.value })}
              />
            </label>
            <label className="hotspotDeskField">
              <span>Status</span>
              <select
                value={newDraft.status}
                onChange={(event) =>
                  setNewDraft({ ...newDraft, status: event.target.value as HotspotStatus })
                }
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </label>
            <label className="hotspotDeskField">
              <span>Image description (alt text)</span>
              <input
                type="text"
                maxLength={200}
                placeholder="Full side profile of the precision build"
                value={newDraft.imageAlt}
                onChange={(event) => setNewDraft({ ...newDraft, imageAlt: event.target.value })}
              />
            </label>
            <label className="hotspotDeskField hotspotDeskField--wide">
              <span>Build photo (JPEG, PNG or WebP, max 8 MB)</span>
              <input
                key={newFileResetKey}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => setNewPhoto(event.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <div className="hotspotDeskRowActions">
            <button type="submit" className="hotspotDeskBtnLime" disabled={busy}>
              {busy ? "Creating…" : "Create build scene"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
