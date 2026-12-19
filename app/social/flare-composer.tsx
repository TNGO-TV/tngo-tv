"use client";
import { socialResponseError } from "./access-prompts";

import { flareCropRect } from "../../lib/domain/social-crop";
import { useEffect, useRef, useState } from "react";
import { socialApi } from "./social-data";
import type { SocialProfile } from "../../lib/domain/social";
import { Icon, ICONS } from "./social-chrome";
import { SocialLink } from "./social-data";
import { PageHead, Tabs } from "./social-ui";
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
  function imageStyle(item: Picture, viewportWidth: number) {
    const { w, h, scale } = geometry(item);
    const ratio = viewportWidth / width;
    const x = ((width - w * scale) / 2 + item.x * width) * ratio;
    const y = ((height - h * scale) / 2 + item.y * width) * ratio;
    return {
      left: 0,
      top: 0,
      width: w * scale * ratio,
      height: h * scale * ratio,
      transform: `translate(${x}px, ${y}px)`,
    };
  }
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
  const SURFACE = (
    <div
      ref={setCropSurface}
      className="sx-crop"
      tabIndex={0}
      role={picture ? "img" : "button"}
      aria-label={
        picture
          ? "Crop picture: drag or pinch. Arrow keys position; plus and minus zoom."
          : "Upload images"
      }
      onClick={() => {
        if (!picture && !busy && mode === "create") picker.current?.click();
      }}
      onKeyDown={(e) => {
        if (!picture && !busy && mode === "create" && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          picker.current?.click();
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
      {!picture && (
        <span className="sx-dropHint">
          <Icon size={30}>{ICONS.image}</Icon>
          <strong>Add pictures</strong>
          <small>Up to 10. Each is cropped to 4:5.</small>
        </span>
      )}
      {picture && (
        <img
          src={picture.url}
          alt={picture.alt}
          draggable={false}
          style={imageStyle(picture, width)}
        />
      )}
    </div>
  );
  function thumbnail(item: Picture, index: number) {
    return (
      <div
        className="sx-thumb flareThumb"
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
          <img src={item.url} alt={item.alt} draggable={false} style={imageStyle(item, 128)} />
        </button>
        {mode === "create" && (
          <button
            type="button"
            className="sx-thumbRemove flareRemove"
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
  const locked = busy || mode === "view";
  return (
    <div className="sx-create">
      <PageHead
        eyebrow={draft ? "Draft" : "New Flare"}
        title="Post a Flare"
        lead={"Posting as " + me.name + ". Show your gear, your range day, your latest build."}
        actions={
          <Tabs
            label="Mode"
            variant="chips"
            items={[
              ["create", "Edit"],
              ["view", "Preview"],
            ]}
            value={mode}
            onChange={setMode}
          />
        }
      />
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
      <div className="sx-createGrid">
        <section className="sx-createStage" aria-label="Pictures">
          {SURFACE}
          {picture && mode === "create" && (
            <p className="sx-cropHint">
              Drag to position. Pinch, or press plus and minus, to zoom.
            </p>
          )}
          <div className="sx-strip" aria-label={`Images · ${pictures.length} / 10`}>
            {pictures.map((item, index) => (
              <div className="sx-stripItem" key={item.key}>
                {thumbnail(item, index)}
                {mode === "create" && pictures.length > 1 && (
                  <div className="sx-stripMove">
                    {(
                      [
                        ["left", -1],
                        ["right", 1],
                      ] as const
                    ).map(([name, direction]) => (
                      <button
                        key={name}
                        type="button"
                        className="sx-iconBtn tiny"
                        aria-label={"Move image " + (index + 1) + " " + name}
                        disabled={
                          busy || index + direction < 0 || index + direction >= pictures.length
                        }
                        onClick={() => reorder(index, direction)}
                      >
                        <Icon size={14}>{ICONS.back}</Icon>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {pictures.length < 10 && mode === "create" && (
              <button
                type="button"
                className="sx-stripAdd"
                aria-label="Add image"
                disabled={busy}
                onClick={() => picker.current?.click()}
              >
                <Icon size={22}>{ICONS.add}</Icon>
              </button>
            )}
          </div>
          <p className="sx-quiet">{pictures.length} of 10 pictures</p>
        </section>
        <section className="sx-panel sx-createFields" aria-label="Details">
          <label className="sx-field">
            <span>Caption</span>
            <Field
              label="Caption"
              value={caption}
              disabled={locked}
              multiline
              maxLength={2200}
              onChange={(value) => {
                setCaption(value);
                setSaved(false);
              }}
            />
            <small>{caption.length} / 2200</small>
          </label>
          <div className="sx-field">
            <span>Who can see it</span>
            <Tabs
              label="Who can see it"
              variant="chips"
              items={[
                ["public", "Everyone"],
                ["followers", "Followers"],
              ]}
              value={visibility as "public" | "followers"}
              onChange={(value) => {
                if (locked) return;
                setVisibility(value);
                setSaved(false);
              }}
            />
          </div>
          <fieldset className="sx-tags" id="flare-tags">
            <legend>Tags</legend>
            {(["brand", "product", "people"] as const).map((type) => (
              <label className="sx-field" key={type}>
                <span>
                  {type === "brand" ? "Brands" : type === "product" ? "Products" : "People"}
                </span>
                <Field
                  label={"Tag " + type}
                  value={tags[type]}
                  disabled={locked}
                  onChange={(value) => {
                    setTags({ ...tags, [type]: value });
                    setSaved(false);
                  }}
                />
              </label>
            ))}
            <small>Separate several with commas.</small>
          </fieldset>
          <label className="sx-field">
            <span>{picture ? "Describe picture " + (selected + 1) : "Picture description"}</span>
            <Field
              label={picture ? "Alt text for image " + (selected + 1) : "Alt text"}
              value={picture?.alt ?? ""}
              disabled={locked}
              multiline
              onChange={(value) => update({ alt: value })}
            />
            <small>Helps people who use screen readers.</small>
          </label>
        </section>
      </div>
      <div className="sx-publishBar">
        <div className="sx-publishStatus">
          {error && (
            <p className="sx-alert" role="alert">
              {error.replaceAll("_", " ")}
            </p>
          )}
          {saved && (
            <p className="sx-note" role="status">
              Draft saved
            </p>
          )}
        </div>
        <SocialLink className="sx-btn ghost" href="/social">
          Cancel
        </SocialLink>
        <button
          type="button"
          className="sx-btn ghost"
          disabled={busy}
          onClick={() => void save("draft")}
        >
          Save draft
        </button>
        <button
          type="button"
          className="sx-btn primary"
          disabled={busy || !pictures.length}
          onClick={() => void save("published")}
        >
          {busy ? "Saving" : "Publish Flare"}
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  disabled,
  multiline = false,
  maxLength = 500,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  multiline?: boolean;
  maxLength?: number;
}) {
  return multiline ? (
    <textarea
      className="sx-input"
      aria-label={label}
      maxLength={maxLength}
      rows={3}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input
      className="sx-input"
      aria-label={label}
      maxLength={maxLength}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
