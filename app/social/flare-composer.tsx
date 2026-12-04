"use client";
import { socialResponseError } from "./access-prompts";

import { flareCropRect } from "../../lib/domain/social-crop";
import { useEffect, useRef, useState } from "react";
import { socialApi } from "./social-app";
import type { SocialProfile } from "../../lib/domain/social";
import { SocialFrame } from "./social-frames";
import { bindLabels, type Kit } from "./frame-kit";
type Picture = {
  key: string;
  url: string;
  bitmap?: ImageBitmap;
  id?: string;
  alt: string;
  zoom: number;
  x: number;
  y: number;
};
export function FlareComposer({ me }: { me: SocialProfile }) {
  const [pictures, setPictures] = useState<Picture[]>([]),
    [selected, setSelected] = useState(0),
    [caption, setCaption] = useState(""),
    [visibility, setVisibility] = useState("public"),
    [tags, setTags] = useState({ brand: "", product: "", people: "" }),
    [draft, setDraft] = useState<{
      id: string;
      version: number;
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false),
    [width, setWidth] = useState(350),
    [mode, setMode] = useState<"view" | "create">("create");
  const saving = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const pointers = useRef(
      new Map<
        number,
        {
          x: number;
          y: number;
        }
      >(),
    ),
    gesture = useRef<{
      x: number;
      y: number;
      distance: number;
      cropX: number;
      cropY: number;
      zoom: number;
      key: string;
    } | null>(null),
    livePictures = useRef(pictures);
  useEffect(() => {
    livePictures.current = pictures;
  }, [pictures]);
  const [cropSurface, setCropSurface] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = cropSurface;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [cropSurface]);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("draft");
    if (!id) return;
    let active = true;
    socialApi("flares/" + encodeURIComponent(id))
      .then(({ flare }) => {
        if (!active) return;
        if (flare.status !== "draft") throw new Error("DRAFT_REQUIRED");
        setDraft({ id: flare.id, version: flare.version });
        setCaption(flare.caption);
        setVisibility(flare.visibility);
        setPictures(
          flare.images.map((im: { id: string; alt: string }) => ({
            key: im.id,
            id: im.id,
            alt: im.alt,
            url: "/api/social/images/" + im.id + "?width=1080",
            zoom: 1,
            x: 0,
            y: 0,
          })),
        );
        const stored = JSON.parse(flare.tags_json);
        setTags(
          Object.fromEntries(
            ["brand", "product", "people"].map((type) => [
              type,
              stored
                .filter((t: { type: string }) => t.type === type)
                .map((t: { value: string }) => t.value)
                .join(", "),
            ]),
          ) as typeof tags,
        );
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(
    () => () => {
      for (const p of livePictures.current) {
        if (p.url.startsWith("blob:")) URL.revokeObjectURL(p.url);
        p.bitmap?.close();
      }
    },
    [],
  );
  const picture = pictures[selected],
    height = (width * 5) / 4;
  const transformRef = useRef<{ key: string; x: number; y: number; zoom: number } | null>(null);
  const update = (change: Partial<Picture>) => {
    if (saving.current) return;
    setSaved(false);
    setPictures((old) =>
      old.map((p, i) =>
        i === selected
          ? {
              ...p,
              ...change,
              id:
                change.zoom !== undefined || change.x !== undefined || change.y !== undefined
                  ? undefined
                  : p.id,
            }
          : p,
      ),
    );
  };
  const geometry = (p: Picture) => {
    const w = p.bitmap?.width ?? 1080,
      h = p.bitmap?.height ?? 1350,
      scale = Math.max(width / w, height / h) * p.zoom;
    return {
      w,
      h,
      scale,
      dx: Math.max(0, (w * scale - width) / 2),
      dy: Math.max(0, (h * scale - height) / 2),
    };
  };
  const move = (x: number, y: number, zoom = picture?.zoom ?? 1) => {
    if (saving.current || mode === "view" || !picture) return;
    const crop = flareCropRect(
      picture.bitmap?.width ?? 1080,
      picture.bitmap?.height ?? 1350,
      zoom,
      x / width,
      y / width,
    );
    update({ zoom, x: crop.offsetX, y: crop.offsetY });
    transformRef.current = { key: picture.key, x: crop.offsetX, y: crop.offsetY, zoom };
  };
  const add = async (files: FileList | null) => {
    if (saving.current || !files) return;
    if (files.length + pictures.length > 10) {
      setError("MAXIMUM_10_IMAGES");
      return;
    }
    setError("");
    setBusy(true);
    const added: Picture[] = [];
    try {
      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024 || !file.type.startsWith("image/"))
          throw new Error("IMAGE_TOO_LARGE_OR_INVALID");
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        if (bitmap.width > 20000 || bitmap.height > 20000) {
          bitmap.close();
          throw new Error("IMAGE_TOO_LARGE");
        }
        added.push({
          key: crypto.randomUUID(),
          url: URL.createObjectURL(file),
          bitmap,
          alt: "",
          zoom: 1,
          x: 0,
          y: 0,
        });
      }
      setPictures((old) => [...old, ...added]);
      setSelected(pictures.length);
      setSaved(false);
    } catch (e) {
      for (const p of added) {
        URL.revokeObjectURL(p.url);
        p.bitmap?.close();
      }
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reorder = (index: number, direction: number) => {
    if (saving.current) return;
    const next = index + direction;
    if (next < 0 || next >= pictures.length) return;
    setPictures((old) => {
      const copy = [...old];
      const [item] = copy.splice(index, 1);
      copy.splice(next, 0, item);
      return copy;
    });
    setSelected(next);
    setSaved(false);
  };
  const upload = async (p: Picture) => {
    if (p.id) return p.id;
    let bitmap = p.bitmap,
      close = false;
    if (!bitmap) {
      const res = await fetch(p.url, { cache: "no-store" });
      if (!res.ok) throw new Error("IMAGE_UNAVAILABLE");
      bitmap = await createImageBitmap(await res.blob());
      close = true;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("CROP_UNAVAILABLE");
    const crop = flareCropRect(bitmap.width, bitmap.height, p.zoom, p.x, p.y);
    ctx.drawImage(bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, 1080, 1350);
    if (close) bitmap.close();
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("CROP_FAILED"))), "image/webp", 0.9),
    );
    if (blob.type !== "image/webp") throw new Error("WEBP_NOT_SUPPORTED");
    const response = await fetch("/api/social/images", {
      method: "POST",
      headers: { "content-type": "image/webp" },
      body: blob,
    });
    const result = (await response.json()) as {
      error?: string;
      image: {
        id: string;
      };
    };
    if (!response.ok) throw socialResponseError(response, result.error);
    return result.image.id as string;
  };
  const save = async (status: "draft" | "published") => {
    if (saving.current || busy) return;
    saving.current = true;
    setBusy(true);
    setError("");
    const snapshot = pictures;
    try {
      const images: Array<{
        id: string;
        alt: string;
      }> = [];
      for (const p of snapshot) images.push({ id: await upload(p), alt: p.alt });
      const { flare } = await socialApi("flares", {
        ...draft,
        caption,
        visibility,
        status,
        images,
        tags: Object.entries(tags).flatMap(([type, value]) =>
          value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((value) => ({ type, value })),
        ),
      });
      setDraft({ id: flare.id, version: flare.version });
      const uploaded = new Map(snapshot.map((p, i) => [p.key, { picture: p, id: images[i].id }]));
      setPictures((old) =>
        old.map((p) => {
          const match = uploaded.get(p.key);
          return match &&
            match.picture.zoom === p.zoom &&
            match.picture.x === p.x &&
            match.picture.y === p.y
            ? { ...p, id: match.id }
            : p;
        }),
      );
      if (status === "published") location.assign("/social/flares/" + flare.id);
      else {
        const url = new URL(location.href);
        url.searchParams.set("draft", flare.id);
        history.replaceState(history.state, "", url);
        setSaved(true);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const resetGesture = () => {
    const values = [...pointers.current.values()],
      transform = transformRef.current?.key === picture?.key ? transformRef.current : picture;
    gesture.current =
      values.length && picture && transform
        ? {
            x: values.length > 1 ? (values[0].x + values[1].x) / 2 : values[0].x,
            y: values.length > 1 ? (values[0].y + values[1].y) / 2 : values[0].y,
            distance:
              values.length > 1
                ? Math.hypot(values[1].x - values[0].x, values[1].y - values[0].y)
                : 0,
            cropX: transform.x,
            cropY: transform.y,
            zoom: transform.zoom,
            key: picture.key,
          }
        : null;
  };
  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    multiline = false,
    maxLength = 500,
  ) =>
    multiline ? (
      <textarea
        className="figmaSocialInput"
        aria-label={label}
        placeholder={
          label === "Caption"
            ? "Caption · 2 lines"
            : label.startsWith("Alt text")
              ? "Alt text"
              : label
        }
        maxLength={maxLength}
        value={value}
        disabled={busy || mode === "view"}
        onChange={(e) => onChange(e.target.value)}
      />
    ) : (
      <input
        className="figmaSocialInput"
        aria-label={label}
        placeholder={
          label === "Caption"
            ? "Caption · 2 lines"
            : label.startsWith("Alt text")
              ? "Alt text"
              : label
        }
        maxLength={maxLength}
        value={value}
        disabled={busy || mode === "view"}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  const bind = (k: Kit) => {
    if (!k.content) return;
    bindLabels(k, k.content, { Cancel: { href: "/social" } });
    for (const tab of k.named(k.content, "Tab")) {
      const label = k.textOf(tab);
      if (label === "View" || label === "Create") {
        const value = label === "View" ? "view" : "create";
        k.set(tab, { label, pressed: mode === value, onClick: () => setMode(value) });
      } else if (label === "Public" || label === "Squad") {
        const value = label === "Public" ? "public" : "followers";
        k.set(tab, {
          label,
          pressed: visibility === value,
          disabled: busy || mode === "view",
          onClick: () => {
            setVisibility(value);
            setSaved(false);
          },
        });
      }
    }
    const tile = k.first(k.content, "Tile / Flare");
    const media =
      tile && (k.tree.children(tile).find((node) => k.tree.base(node) === "Media") ?? tile);
    const bindMedia = (node: typeof media, element: React.ReactNode, populated: boolean) => {
      if (!node) return;
      k.set(node, { element, covered: !populated });
      if (populated)
        k.set(k.first(node, "Slot type"), { decoration: { surface: "flare-media-badge" } });
    };
    bindMedia(media, SURFACE, Boolean(picture));
    const strip = k.first(k.content, "Picture strip");
    if (strip) {
      k.set(strip, { scroller: true });
      const row = k.first(strip, "Reorder images");
      if (row) {
        const [addSlot, ...slots] = k.tree.children(row);
        k.set(addSlot, {
          label: "Add image",
          onClick: () => picker.current?.click(),
          disabled: busy || mode === "view" || pictures.length >= 10,
        });
        for (const [index, slot] of slots.entries()) {
          const item = pictures[index];
          const thumb = k.first(slot, "Media");
          if (item && thumb) bindMedia(thumb, thumbnail(item, index), true);
          for (const [name, direction] of [
            ["left", -1],
            ["right", 1],
          ] as const) {
            k.set(k.first(slot, "Move " + name), {
              label: "Move image " + (index + 1) + " " + name,
              onClick: () => reorder(index, direction),
              disabled:
                busy ||
                mode === "view" ||
                !item ||
                index + direction < 0 ||
                index + direction >= pictures.length,
            });
          }
        }
      }
    }
    const count = k.texts(k.content).find((node) => node.text?.startsWith("Images ·"));
    if (count) k.set(count, { text: `Images · ${pictures.length} / 10` });
    bindLabels(k, k.content, {
      "Drag · Pinch": {
        onClick: () => cropSurface?.focus(),
        disabled: !picture || mode === "view",
        label: "Crop: drag to position, pinch or plus/minus to zoom",
      },
    });
    const input = (name: string, populated: boolean, element: React.ReactNode) => {
      const node =
        k.controls(k.content!).find((item) => k.tree.base(item) === "Input / " + name) ??
        k.tree
          .descendants(k.first(k.content, name) ?? k.content!)
          .find((item) => k.tree.base(item) === "Input / " + name);
      if (node) k.set(node, { element, covered: populated });
    };
    input(
      "Caption",
      Boolean(caption),
      field(
        "Caption",
        caption,
        (value) => {
          setCaption(value);
          setSaved(false);
        },
        true,
        2200,
      ),
    );
    for (const type of ["brand", "product", "people"] as const)
      input(
        "Tag " + type,
        Boolean(tags[type]),
        field("Tag " + type, tags[type], (value) => {
          setTags({ ...tags, [type]: value });
          setSaved(false);
        }),
      );
    input(
      "Alt text",
      Boolean(picture?.alt),
      field(
        picture ? "Alt text for image " + (selected + 1) : "Alt text",
        picture?.alt ?? "",
        (value) => update({ alt: value }),
        true,
      ),
    );
    const bar = k.tree
      .children(k.tree.root)
      .find((node) => k.tree.base(node) === "Fixed publishing bar");
    if (bar) {
      k.set(bar, { pin: "bottom" });
      bindLabels(k, bar, {
        "Save draft": { onClick: () => void save("draft"), disabled: busy },
        "Publish Flare": {
          onClick: () => void save("published"),
          disabled: busy || !pictures.length,
          label: busy ? "Saving" : "Publish Flare",
        },
      });
    }
  };
  const SURFACE = (
    <div
      ref={setCropSurface}
      className="socialCrop"
      tabIndex={0}
      role={picture ? "img" : "button"}
      aria-label={
        picture
          ? "Crop picture: drag or pinch. Arrow keys position; plus and minus zoom."
          : "Upload images"
      }
      onKeyDown={(e) => {
        if (!picture && !busy && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          e.currentTarget.querySelector<HTMLInputElement>("input[type=file]")?.click();
          return;
        }
        if (saving.current || mode === "view" || !picture) return;
        const moves: Record<string, [number, number]> = {
          ArrowLeft: [-10, 0],
          ArrowRight: [10, 0],
          ArrowUp: [0, -10],
          ArrowDown: [0, 10],
        };
        if (moves[e.key]) {
          e.preventDefault();
          move(picture.x * width + moves[e.key][0], picture.y * width + moves[e.key][1]);
        } else if (e.key === "+" || e.key === "-") {
          e.preventDefault();
          move(
            picture.x * width,
            picture.y * width,
            Math.max(1, Math.min(5, picture.zoom + (e.key === "+" ? 0.1 : -0.1))),
          );
        }
      }}
      onPointerDown={(e) => {
        if (saving.current || mode === "view" || !picture) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        resetGesture();
      }}
      onPointerMove={(e) => {
        if (saving.current || mode === "view" || !pointers.current.has(e.pointerId) || !picture)
          return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const values = [...pointers.current.values()],
          old = gesture.current;
        if (old && old.key === picture.key) {
          if (values.length > 1) {
            const d = Math.hypot(values[1].x - values[0].x, values[1].y - values[0].y);
            if (old.distance) {
              const zoom = Math.max(1, Math.min(5, (old.zoom * d) / old.distance)),
                ratio = zoom / old.zoom;
              const box = e.currentTarget.getBoundingClientRect(),
                cx = box.left + box.width / 2,
                cy = box.top + box.height / 2;
              move(
                (values[0].x + values[1].x) / 2 - cx - (old.x - cx - old.cropX * width) * ratio,
                (values[0].y + values[1].y) / 2 - cy - (old.y - cy - old.cropY * width) * ratio,
                zoom,
              );
            }
          } else
            move(
              old.cropX * width + values[0].x - old.x,
              old.cropY * width + values[0].y - old.y,
              old.zoom,
            );
        }
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        resetGesture();
      }}
      onPointerCancel={(e) => {
        pointers.current.delete(e.pointerId);
        resetGesture();
      }}
      onLostPointerCapture={(e) => {
        pointers.current.delete(e.pointerId);
        resetGesture();
      }}
    >
      {picture ? (
        <img
          src={picture.url}
          alt={picture.alt}
          draggable={false}
          style={{
            width: geometry(picture).w * geometry(picture).scale,
            height: geometry(picture).h * geometry(picture).scale,
            transform: `translate(calc(-50% + ${picture.x * width}px),calc(-50% + ${picture.y * width}px))`,
          }}
        />
      ) : (
        <label className="socialPill">
          Upload
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={busy || mode === "view"}
            onChange={(e) => add(e.target.files)}
          />
        </label>
      )}
    </div>
  );
  function thumbnail(item: Picture, index: number) {
    return (
      <div
        className="flareThumb"
        draggable={!busy && mode === "create"}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", String(index))}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (busy || mode === "view") return;
          const raw = e.dataTransfer.getData("text/plain");
          if (!/^\d+$/.test(raw)) return;
          const from = Number(raw);
          if (from >= pictures.length) return;
          reorder(from, index - from);
        }}
      >
        <button
          type="button"
          className="socialThumb"
          aria-label={"Select image " + (index + 1)}
          aria-pressed={selected === index}
          onClick={() => setSelected(index)}
        >
          <img
            src={item.url}
            alt={item.alt}
            draggable={false}
            style={{
              width: (geometry(item).w * geometry(item).scale * 128) / width,
              height: (geometry(item).h * geometry(item).scale * 128) / width,
              transform: `translate(calc(-50% + ${item.x * 128}px),calc(-50% + ${item.y * 128}px))`,
            }}
          />
        </button>
        {mode === "create" && (
          <button
            type="button"
            className="flareRemove"
            disabled={busy}
            aria-label={"Remove image " + (index + 1)}
            onClick={() => {
              setPictures((old) => old.filter((_, n) => n !== index));
              setSelected(0);
              setSaved(false);
              if (item.url.startsWith("blob:")) URL.revokeObjectURL(item.url);
              item.bitmap?.close();
            }}
          >
            ×
          </button>
        )}
      </div>
    );
  }
  return (
    <SocialFrame route="/social/create" me={me} active="New Flare" bind={bind}>
      <input
        type="file"
        hidden
        ref={picker}
        accept="image/*"
        multiple
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = "";
        }}
      />
      {error && (
        <p className="figmaExactStatus" role="alert">
          {error.replaceAll("_", " ")}
        </p>
      )}
      {saved && (
        <p className="figmaExactStatus" role="status">
          Draft saved
        </p>
      )}
    </SocialFrame>
  );
}
