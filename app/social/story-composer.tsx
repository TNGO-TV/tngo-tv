"use client";
import { socialResponseError } from "./access-prompts";

import type { SocialProfile } from "../../lib/domain/social";
import { Icon, ICONS } from "./social-chrome";
import { SocialLink } from "./social-data";
import { PageHead, Tabs } from "./social-ui";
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
  // What the main button does now. The handler is looked up on click, never during render.
  const primary: {
    kind: "check" | "stop" | "create" | "publish";
    label: string;
    disabled: boolean;
  } =
    draft?.status === "processing"
      ? { kind: "check", label: "Check processing", disabled: busy }
      : camera && isRecording
        ? { kind: "stop", label: "Stop recording", disabled: false }
        : !draft
          ? {
              kind: "create",
              label: camera ? "Record" : source ? "Save draft" : "Publish Story",
              disabled: busy || !shapeValid || (!source && !camera),
            }
          : {
              kind: "publish",
              label: "Publish Story",
              disabled: busy || draft.status !== "draft",
            };
  function runPrimary() {
    if (primary.kind === "check") return check();
    if (primary.kind === "stop") {
      finishRequested.current = true;
      return;
    }
    if (primary.kind === "create") return create();
    return publish();
  }
  const STAGE = (
    <div
      className="sx-storyPicture sx-storyCrop socialStoryCrop"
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
  const hasVideo = Boolean(source || camera || draft);
  return (
    <div className="sx-create story">
      <PageHead
        eyebrow="New Story"
        title="Post a Story"
        lead={"Posting as " + me.name + ". A short vertical video, up to 60 seconds."}
      />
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
      <div className="sx-createGrid">
        <section className="sx-createStage story" aria-label="Video">
          {hasVideo ? (
            STAGE
          ) : (
            <div className="sx-storyPicture sx-storyEmpty">
              <span className="sx-dropHint">
                <Icon size={30}>{ICONS.video}</Icon>
                <strong>Add a video</strong>
                <small>Upload one, or record it here.</small>
              </span>
            </div>
          )}
          <div className="sx-sourceButtons">
            <button
              type="button"
              className="sx-btn ghost"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Icon size={18}>{ICONS.image}</Icon>
              Upload
            </button>
            <button
              type="button"
              className="sx-btn ghost"
              aria-pressed={camera}
              disabled={busy}
              onClick={() => void cameraOn()}
            >
              <Icon size={18}>{ICONS.video}</Icon>
              Record
            </button>
            <button
              type="button"
              className="sx-btn ghost"
              disabled={!source || busy}
              onClick={() => {
                void video.current?.play().catch(() => {});
              }}
            >
              Preview
            </button>
          </div>
        </section>
        <section className="sx-panel sx-createFields" aria-label="Details">
          <Tabs
            label="Adjust"
            items={[
              ["crop", "Crop 9:16"],
              ["trim", "Trim"],
            ]}
            value={panel}
            onChange={(value) => {
              if (value === "trim" && (camera || !source)) return;
              setPanel(value);
            }}
          />
          {panel === "crop" ? (
            <div className="sx-ranges">
              <Range
                label="Position X"
                value={offset.x}
                min={0}
                max={1}
                step={0.01}
                disabled={busy}
                onChange={(x) => setOffset((old) => ({ ...old, x }))}
                text={Math.round(offset.x * 100) + "%"}
              />
              <Range
                label="Position Y"
                value={offset.y}
                min={0}
                max={1}
                step={0.01}
                disabled={busy}
                onChange={(y) => setOffset((old) => ({ ...old, y }))}
                text={Math.round(offset.y * 100) + "%"}
              />
              <Range
                label="Zoom"
                value={zoom}
                min={1}
                max={3}
                step={0.01}
                disabled={busy}
                onChange={setZoom}
                text={zoom.toFixed(2) + "×"}
              />
              <small className="sx-quiet">You can also drag the video to position it.</small>
            </div>
          ) : (
            <div className="sx-ranges">
              <meter
                className="sx-meter"
                aria-label="Trimmed length"
                min={0}
                max={100}
                value={duration ? ((end - start) / duration) * 100 : 0}
              />
              <Range
                label="Start"
                value={start}
                min={0}
                max={Math.max(0, duration - 0.1)}
                step={0.1}
                disabled={busy}
                onChange={(n) => {
                  setStart(n);
                  setEnd(Math.min(duration, n + 60));
                }}
                text={mmss(start)}
              />
              <Range
                label="End"
                value={end}
                min={start + 0.1}
                max={Math.min(duration, start + 60)}
                step={0.1}
                disabled={busy}
                onChange={setEnd}
                text={mmss(end)}
              />
            </div>
          )}
          <label className="sx-field">
            <span>Caption</span>
            <textarea
              className="sx-input"
              aria-label="Caption"
              placeholder="Say something about it"
              rows={3}
              maxLength={2200}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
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
              onChange={setVisibility}
            />
          </div>
        </section>
      </div>
      <div className="sx-publishBar">
        <div className="sx-publishStatus">
          {busy && (
            <p className="sx-note" role="status">
              Working · {elapsed.toFixed(0)} s
            </p>
          )}
          {error && (
            <p className="sx-alert" role="alert">
              {error.replaceAll("_", " ")}
            </p>
          )}
          {draft && !busy && (
            <p className="sx-note" role="status">
              {draft.status === "processing"
                ? "Processing your video"
                : draft.status === "draft"
                  ? "Draft saved · ready to publish"
                  : "Something went wrong with this video"}
            </p>
          )}
        </div>
        <SocialLink className="sx-btn ghost" href="/social">
          Cancel
        </SocialLink>
        <button
          type="button"
          className="sx-btn primary"
          disabled={primary.disabled}
          onClick={() => void runPrimary()}
        >
          {primary.label}
        </button>
      </div>
    </div>
  );
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
  text,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  text: string;
  disabled: boolean;
}) {
  return (
    <label className="sx-range">
      <span>{label}</span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled || max <= min}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>{text}</output>
    </label>
  );
}
