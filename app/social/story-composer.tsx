"use client";
import { socialResponseError } from "./access-prompts";

import type { SocialProfile } from "../../lib/domain/social";
import { SocialFrame } from "./social-frames";
import { bindLabels, type Kit } from "./frame-kit";
import { useEffect, useRef, useState } from "react";

export function StoryComposer({ me }: { me: SocialProfile }) {
  const fileInput = useRef<HTMLInputElement>(null),
    [panel, setPanel] = useState<"crop" | "trim">("crop");
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    stream = useRef<MediaStream | null>(null),
    recorder = useRef<MediaRecorder | null>(null),
    urls = useRef<string[]>([]),
    cancel = useRef(false),
    finishRequested = useRef(false);
  const [source, setSource] = useState(""),
    [camera, setCamera] = useState(false),
    [shapeValid, setShapeValid] = useState(false),
    [duration, setDuration] = useState(0),
    [start, setStart] = useState(0),
    [end, setEnd] = useState(60),
    [caption, setCaption] = useState(""),
    [visibility, setVisibility] = useState("public"),
    [busy, setBusy] = useState(false),
    [isRecording, setIsRecording] = useState(false),
    [error, setError] = useState(""),
    [draft, setDraft] = useState<{ id: string; status: string } | null>(null),
    [offset, setOffset] = useState({ x: 0.5, y: 0.5 }),
    [zoom, setZoom] = useState(1),
    [elapsed, setElapsed] = useState(0);
  useEffect(
    () => () => {
      cancel.current = true;
      recorder.current?.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      urls.current.forEach((u) => URL.revokeObjectURL(u));
    },
    [],
  );
  useEffect(() => {
    if (video.current) {
      video.current.srcObject = camera ? stream.current : null;
      if (camera) video.current.play().catch(() => {});
    }
  }, [camera, source]);
  async function cameraOn() {
    setError("");
    setShapeValid(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("CAMERA_UNAVAILABLE");
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          width: 1080,
          height: 1920,
          aspectRatio: { ideal: 9 / 16 },
          facingMode: "environment",
        },
        audio: true,
      });
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = media;
      if (video.current) {
        video.current.muted = true;
        video.current.srcObject = media;
        void video.current.play().catch(() => {});
      }
      setCamera(true);
      setSource("");
      setDraft(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function create() {
    const v = video.current,
      c = canvas.current;
    if (!v || !c || !v.videoWidth || busy) return;
    setBusy(true);
    setError("");
    setElapsed(0);
    cancel.current = false;
    finishRequested.current = false;
    let output: MediaStream | null = null;
    try {
      if (typeof MediaRecorder === "undefined" || !c.captureStream)
        throw new Error("RECORDING_UNAVAILABLE");
      c.width = 720;
      c.height = 1280;
      const context = c.getContext("2d");
      if (!context) throw new Error("RECORDING_UNAVAILABLE");
      const limit = camera ? 60 : Math.min(60, end - start);
      if (limit <= 0) throw new Error("INVALID_TRIM");
      // Capture audio from the same source where supported; never silently drop it.
      const capture = v as HTMLVideoElement & {
        captureStream?: () => MediaStream;
        mozCaptureStream?: () => MediaStream;
      };
      await v.play();
      const input = camera
        ? stream.current
        : (capture.captureStream?.() ?? capture.mozCaptureStream?.());
      if (!input) throw new Error("VIDEO_CAPTURE_UNAVAILABLE");
      if (!camera) {
        v.pause();
        v.currentTime = start;
        if (v.seeking)
          await new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(
              () => (v.seeking ? reject(new Error("VIDEO_SEEK_UNAVAILABLE")) : resolve()),
              3000,
            );
            v.addEventListener(
              "seeked",
              () => {
                clearTimeout(timeout);
                resolve();
              },
              { once: true },
            );
          });
      }
      const drawFrame = () => {
        const ratio = 9 / 16,
          base = Math.min(v.videoWidth, v.videoHeight * ratio),
          w = base / zoom,
          h = w / ratio,
          x = (v.videoWidth - w) * offset.x,
          y = (v.videoHeight - h) * offset.y;
        context.drawImage(v, x, y, w, h, 0, 0, 720, 1280);
      };
      drawFrame();
      output = c.captureStream(30);
      input.getAudioTracks().forEach((t) => output!.addTrack(t.clone()));
      const audio = output.getAudioTracks().length > 0,
        canvasTrack = output.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
      const mime = (
        audio
          ? ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"]
          : ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"]
      ).find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("WEBM_RECORDING_UNAVAILABLE");
      const parts: Blob[] = [];
      const recording = new MediaRecorder(output, {
        mimeType: mime,
        videoBitsPerSecond: 1800000,
        audioBitsPerSecond: 96000,
      });
      recorder.current = recording;
      recording.onstart = () => canvasTrack.requestFrame?.();
      const finished = new Promise<Blob>((resolve, reject) => {
        recording.ondataavailable = (e) => {
          if (e.data.size) parts.push(e.data);
        };
        recording.onerror = () => reject(new Error("RECORDING_FAILED"));
        recording.onstop = () => resolve(new Blob(parts, { type: "video/webm" }));
      });
      recording.start(1000);
      setIsRecording(true);
      await v.play();
      const begun = performance.now();
      let animation = 0;
      await new Promise<void>((resolve) => {
        const deadline = setTimeout(resolve, limit * 1000),
          done = () => {
            clearTimeout(deadline);
            resolve();
          };
        const draw = () => {
          if (
            cancel.current ||
            finishRequested.current ||
            v.ended ||
            performance.now() - begun >= limit * 1000
          ) {
            done();
            return;
          }
          drawFrame();
          canvasTrack.requestFrame?.();
          setElapsed(Math.min(limit, (performance.now() - begun) / 1000));
          animation = requestAnimationFrame(draw);
        };
        draw();
      });
      cancelAnimationFrame(animation);
      setIsRecording(false);
      recording.stop();
      const blob = await finished;
      recorder.current = null;
      v.pause();
      output.getTracks().forEach((t) => t.stop());
      output = null;
      if (cancel.current) return;
      if (blob.size < 20) throw new Error("RECORDING_FAILED");
      if (blob.size > 20 * 1024 * 1024) throw new Error("STORY_TOO_LARGE");
      const response = await fetch("/api/social/stories", {
        method: "POST",
        headers: { "content-type": "video/webm" },
        body: blob,
      });
      const value = (await response.json()) as { id: string; status: string; error?: string };
      if (!response.ok) throw socialResponseError(response, value.error, "STORY_UNAVAILABLE");
      setDraft(value);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      output?.getTracks().forEach((t) => t.stop());
      setIsRecording(false);
      setBusy(false);
    }
  }
  async function check() {
    if (!draft) return;
    setBusy(true);
    try {
      const r = await fetch("/api/social/stories/" + draft.id + "/status", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
        value = (await r.json()) as { id: string; status: string; error?: string };
      if (!r.ok) throw socialResponseError(r, value.error);
      setDraft(value);
      if (value.status === "error") setError(value.error ?? "VIDEO_PROCESSING_FAILED");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!draft) return;
    setBusy(true);
    try {
      const r = await fetch("/api/social/stories/" + draft.id + "/publish", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ caption, visibility }),
        }),
        value = (await r.json()) as { id: string; status: string; error?: string };
      if (!r.ok) throw socialResponseError(r, value.error);
      location.assign("/social/stories/" + draft.id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const mmss = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  const primary =
    draft?.status === "processing"
      ? { label: "Check processing", run: check, disabled: busy }
      : camera && isRecording
        ? {
            label: "Stop recording",
            run: async () => {
              finishRequested.current = true;
            },
            disabled: false,
          }
        : !draft
          ? {
              label: camera ? "Record" : source ? "Save draft" : "Publish Story",
              run: create,
              disabled: busy || !shapeValid || (!source && !camera),
            }
          : { label: "Publish Story", run: publish, disabled: busy || draft.status !== "draft" };
  const range = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (n: number) => void,
    text: string,
  ) => (
    <label className="figmaSocialRange">
      <span>{label}</span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={busy || max <= min}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>{text}</output>
    </label>
  );
  const bind = (k: Kit) => {
    if (!k.content) return;
    bindLabels(k, k.content, {
      View: { href: "/social" },
      Create: { onClick: () => undefined, pressed: true },
      "Crop 9:16": {
        onClick: () => setPanel("crop"),
        pressed: panel === "crop",
        disabled: !source && !camera,
      },
      Trim: {
        onClick: () => setPanel("trim"),
        pressed: panel === "trim",
        disabled: camera || !source,
      },
      "Record in app": { onClick: () => void cameraOn(), pressed: camera, disabled: busy },
      Upload: { onClick: () => fileInput.current?.click(), disabled: busy },
      Public: { onClick: () => setVisibility("public"), pressed: visibility === "public" },
      Followers: { onClick: () => setVisibility("followers"), pressed: visibility === "followers" },
      Cancel: { href: "/social" },
      Preview: {
        onClick: () => {
          void video.current?.play().catch(() => {});
        },
        disabled: !source || busy,
      },
      "Publish Story": {
        onClick: () => void primary.run(),
        disabled: primary.disabled,
        label: primary.label,
      },
    });
    const publishButton = k.controls(k.content).find((node) => k.textOf(node) === "Publish Story");
    if (publishButton) k.set(k.texts(publishButton)[0], { text: primary.label });
    const tile = k.first(k.content, "Tile / Story");
    const media =
      tile && (k.tree.children(tile).find((node) => k.tree.base(node) === "Media") ?? tile);
    // Until there is a video or a camera, the frame's own Story placeholder shows.
    if (media && (source || camera || draft)) k.set(media, { element: STAGE });
    const input = (name: string, element: React.ReactNode) => {
      for (const node of k
        .controls(k.content!)
        .filter((item) => k.tree.base(item) === "Input / " + name))
        k.set(node, { element });
    };
    k.set(k.first(k.content, "Trim range"), {
      meter: { value: duration ? ((end - start) / duration) * 100 : 0, label: "Trimmed length" },
    });
    input(
      "Start · mm:ss",
      range(
        "Start",
        start,
        0,
        Math.max(0, duration - 0.1),
        0.1,
        (n) => {
          setStart(n);
          setEnd(Math.min(duration, n + 60));
        },
        mmss(start),
      ),
    );
    input(
      "End · mm:ss",
      range("End", end, start + 0.1, Math.min(duration, start + 60), 0.1, setEnd, mmss(end)),
    );
    input(
      "Position X",
      range(
        "Position X",
        offset.x,
        0,
        1,
        0.01,
        (x) => setOffset((old) => ({ ...old, x })),
        Math.round(offset.x * 100) + "%",
      ),
    );
    input(
      "Position Y",
      range(
        "Position Y",
        offset.y,
        0,
        1,
        0.01,
        (y) => setOffset((old) => ({ ...old, y })),
        Math.round(offset.y * 100) + "%",
      ),
    );
    input("Zoom", range("Zoom", zoom, 1, 3, 0.01, setZoom, zoom.toFixed(2) + "×"));
    input(
      "Position",
      <input className="figmaSocialInput" aria-label="Position" placeholder="Position" disabled />,
    );
    const captionLayer = k.first(k.content, "Caption");
    const captionInput =
      captionLayer &&
      k.tree.descendants(captionLayer).find((node) => k.tree.base(node).startsWith("Input /"));
    if (captionInput)
      k.set(captionInput, {
        element: (
          <textarea
            className="figmaSocialInput"
            aria-label="Caption"
            placeholder="Caption"
            rows={2}
            maxLength={2200}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        ),
      });
  };
  const STAGE = (
    <div
      className="socialStoryPicture socialStoryCrop"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 1 && !busy) {
          const box = e.currentTarget.getBoundingClientRect();
          setOffset((old) => ({
            x: Math.max(0, Math.min(1, old.x - e.movementX / box.width)),
            y: Math.max(0, Math.min(1, old.y - e.movementY / box.height)),
          }));
        }
      }}
    >
      <video
        ref={video}
        src={source || undefined}
        controls={!camera && !busy}
        muted={camera}
        playsInline
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (!v.videoWidth) {
            setError("Video unavailable");
            setShapeValid(false);
            stream.current?.getTracks().forEach((t) => t.stop());
            setCamera(false);
            setSource("");
            return;
          }
          setShapeValid(true);
          const bounds = () => {
            const d = v.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
              setEnd(Math.min(60, d));
            }
          };
          if (Number.isFinite(v.duration)) bounds();
          else if (source) {
            v.addEventListener(
              "seeked",
              () => {
                bounds();
                v.currentTime = 0;
              },
              { once: true },
            );
            v.currentTime = 1e9;
          }
        }}
        style={{
          objectPosition: `${offset.x * 100}% ${offset.y * 100}%`,
          transform: `scale(${zoom})`,
        }}
      />
    </div>
  );
  return (
    <SocialFrame route="/social/stories/create" me={me} active="New Flare" bind={bind}>
      <input
        ref={fileInput}
        hidden
        type="file"
        accept="video/*"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          setError("");
          setShapeValid(false);
          stream.current?.getTracks().forEach((t) => t.stop());
          setCamera(false);
          const url = URL.createObjectURL(file);
          urls.current.push(url);
          setSource(url);
          setDraft(null);
          setStart(0);
          setOffset({ x: 0.5, y: 0.5 });
          setZoom(1);
        }}
      />
      <canvas ref={canvas} hidden />
      {busy && (
        <p className="figmaExactStatus" role="status">
          {elapsed.toFixed(0)} s
        </p>
      )}
      {error && (
        <p className="figmaExactStatus" role="alert">
          {error.replaceAll("_", " ")}
        </p>
      )}
      {draft && !busy && (
        <p className="figmaExactStatus" role="status">
          {draft.status === "processing"
            ? "Processing"
            : draft.status === "draft"
              ? "Draft saved · ready to publish"
              : "Error"}
        </p>
      )}
    </SocialFrame>
  );
}
