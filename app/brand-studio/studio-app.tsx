"use client";

import { OutboundLink } from "../outbound-link";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ChannelAppearance from "./channel-appearance";
import ChannelMediaUploader from "./brand-media-uploader";
import { BrandFlareComposer } from "./brand-flare-composer";
import BrandMediaRightsEditor from "./brand-media-rights-editor";
import BrandMediaPrivatePreview from "./brand-media-private-preview";
import { BrandVideoCategoryEditor } from "./brand-video-category";
import BrandPublicProfile from "./brand-public-profile";
import "./studio-tools.css";
import "./distribution-tools.css";
import { StudioFrame, isStudioArea, type StudioArea } from "./studio-frame";
import { useStudioOverview } from "./studio-overview";
import { StudioCaptions } from "./studio-captions";
import CreatorSubmissions from "./creator-submissions";
import { PublisherTrust } from "./publisher-trust";
import { ZinZanAccess } from "./zinzan-access";
import { UploadReviewStatus } from "./upload-review-status";
import { MediaManagement } from "./media-management";
import { ChannelViewTotals } from "./channel-view-totals";
import MediaProcessingReceipt from "./media-processing-receipt";

type StoredChannelRole = "owner" | "brand_admin" | "brand_editor" | "brand_viewer";

type SessionChannel = {
  trustedPublisher?: number;
  zinzanEnabled?: number;
  id: string;
  slug: string;
  name: string;
  role: StoredChannelRole;
  channelType?: string;
  verificationStatus?: string;
  publishingStatus?: string;
  verificationLabel?: string;
  publicPath?: string;
};

type SessionPayload = {
  actor: string | { email?: string; displayName?: string; name?: string };
  isOwner: boolean;
  channels: SessionChannel[];
  config?: {
    youtubeOauth?: boolean;
    youtubeOAuthConfigured?: boolean;
    youtubeConfigured?: boolean;
    secureCredentialVault?: boolean;
    socialDispatchEnabled?: boolean;
    dispatchEnabled?: boolean;
  };
};

type ChannelRecord = {
  id: string;
  slug: string;
  name: string;
  role?: StoredChannelRole;
  channelType?: string;
  verificationStatus?: string;
  publishingStatus?: string;
  verificationLabel?: string;
  publicPath?: string;
  officialChannelDisclosure?: string | null;
};

export type MediaRecord = {
  workingEditorialVersion?: number;
  workingEditorialStatus?: string;
  workingEditorialTitle?: string | null;
  publishedEditorialVersion?: number;
  publishedEditorialTitle?: string | null;
  processingJobId?: string | null;
  processingErrorCode?: string | null;
  id: string;
  title: string;
  kind?: string;
  mediaKind?: string;
  orientation?: string;
  durationSeconds?: number | null;
  archiveStatus?: string | null;
  playbackStatus?: string | null;
  processingStatus?: string | null;
  releaseStatus?: string | null;
  distributionStatus?: string | null;
  readyForDistribution?: boolean | number;
  distributionReady?: boolean | number;
  thumbnailUrl?: string | null;
  posterUrl?: string | null;
  artworkUrl?: string | null;
  uploadId?: string | null;
  rightsOwner?: string | null;
  rightsConfirmed?: boolean | number | null;
  musicRightsStatus?: string | null;
  publicReleaseConfirmed?: boolean | number | null;
  rightsDeclarationVersion?: number | null;
  muxUpload?: boolean | number | null;
  privatePlaybackReady?: boolean | number | null;
  videoCategory?: string;
  videoFormat?: "standard" | "short_form";
  shortFormEligible?: boolean | number;
  shortFormSelectionReady?: boolean | number;
  videoCategoryVersion?: number;
  showOnChannel?: boolean | number;
  publicApprovedAt?: string | null;
};

type SocialLinkRecord = {
  id: string;
  provider: string;
  label: string;
  handle?: string | null;
  profileUrl?: string | null;
  url?: string | null;
  visibility?: string;
  status?: string;
  version?: number;
};

type ConnectionRecord = {
  id: string;
  provider: string;
  name?: string | null;
  displayName?: string | null;
  status: string;
  authMode?: string | null;
  version: number;
};

type DestinationRecord = {
  id: string;
  provider: string;
  name?: string | null;
  label?: string | null;
  status: string;
  connectionId?: string | null;
  destinationType?: string | null;
  capabilities?: string[];
  profileUrl?: string | null;
  version?: number;
};

type ReviewRecord = {
  status?: string | null;
  actor?: string | null;
  createdAt?: string | null;
};

export type PlanRecord = {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  distributionKind: "vod_publish" | "live_simulcast";
  version?: number;
  revisionNumber?: number;
  mediaId?: string | null;
  mediaTitle?: string | null;
  media?: { id?: string; title?: string } | null;
  destinationIds?: string[];
  destinations?: Array<{ id?: string; name?: string; provider?: string; status?: string }>;
  privacy?: string | null;
  scheduledFor?: string | null;
  screeningStatus?: string | null;
  screeningFindings?: Array<{ code: string; destinationId?: string | null }>;
  ownerApproval?: ReviewRecord | null;
  finalConfirmation?: ReviewRecord | null;
  destinationsReady?: boolean;
  updatedAt?: string | null;
};

type ChannelPayload = {
  channel: ChannelRecord;
  media: MediaRecord[];
  socialLinks: SocialLinkRecord[];
  connections: ConnectionRecord[];
  destinations: DestinationRecord[];
  plans: PlanRecord[];
};

type ApiMessage = { message?: string; error?: { message?: string } };

const emptyChannel: ChannelPayload = {
  channel: { id: "", slug: "", name: "" },
  media: [],
  socialLinks: [],
  connections: [],
  destinations: [],
  plans: [],
};

const profileProviders = [
  ["website", "Website"],
  ["youtube", "YouTube"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["x", "X"],
  ["tiktok", "TikTok"],
  ["rumble", "Rumble"],
  ["twitch", "Twitch"],
  ["linkedin", "LinkedIn"],
] as const;

const liveProviders = [
  ["youtube", "YouTube Live"],
  ["facebook", "Facebook Live"],
  ["instagram", "Instagram Live"],
  ["x", "X Live"],
  ["tiktok", "TikTok Live"],
  ["rumble", "Rumble Live"],
  ["twitch", "Twitch Live"],
  ["custom", "Other RTMPS / SRT destination"],
] as const;

function humanize(value: string | null | undefined) {
  if (!value) return "Not configured";
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function channelRoleLabel(role: StoredChannelRole) {
  if (role === "owner") return "TNGO owner";
  if (role === "brand_admin") return "Channel administrator";
  if (role === "brand_editor") return "Channel editor";
  return "Channel viewer";
}

function actorName(actor: SessionPayload["actor"] | undefined) {
  if (!actor) return "Signed-in member";
  if (typeof actor === "string") return actor;
  return actor.displayName || actor.name || actor.email || "Signed-in member";
}

function formatDate(value: string | null | undefined) {
  if (!value) return "Not scheduled";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function formatDuration(seconds: number | null | undefined) {
  if (!seconds || seconds < 1) return null;
  const rounded = Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function safeArtwork(record: MediaRecord, slug?: string) {
  const candidate = record.thumbnailUrl || record.posterUrl || record.artworkUrl || "";
  if (candidate.startsWith("/") && !candidate.startsWith("//")) return candidate;
  const kind = (record.mediaKind || record.kind || "video").toLowerCase();
  const isVideo = kind.includes("video") || kind === "film";
  if (slug && isVideo && record.privatePlaybackReady) {
    return `/api/brand-studio/channels/${encodeURIComponent(slug)}/media/${encodeURIComponent(record.id)}/thumbnail`;
  }
  return null;
}

function safeProfileUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function isReadyMedia(media: MediaRecord) {
  if (typeof media.readyForDistribution === "boolean") return media.readyForDistribution;
  if (typeof media.readyForDistribution === "number") return media.readyForDistribution === 1;
  if (typeof media.distributionReady === "boolean") return media.distributionReady;
  if (typeof media.distributionReady === "number") return media.distributionReady === 1;
  const distribution = String(media.distributionStatus || "").toLowerCase();
  if (["ready", "verified", "validated"].includes(distribution)) return true;
  const archive = String(media.archiveStatus || "").toLowerCase();
  const processing = String(media.processingStatus || media.playbackStatus || "").toLowerCase();
  return (
    ["ready", "verified", "validated"].includes(archive) &&
    ["ready", "completed", "stream_ready"].includes(processing)
  );
}

function mediaProviderFailed(media: MediaRecord) {
  return [media.archiveStatus, media.processingStatus, media.playbackStatus].some((value) =>
    new Set(["provider_error", "processing_failed", "stream_error", "failed"]).has(
      value?.toLowerCase() ?? "",
    ),
  );
}

function mediaStillProcessing(media: MediaRecord) {
  if (mediaProviderFailed(media) || Boolean(media.privatePlaybackReady)) return false;
  return [media.archiveStatus, media.processingStatus, media.playbackStatus].some((value) =>
    new Set(["stream_processing", "submitting", "processing"]).has(value?.toLowerCase() ?? ""),
  );
}

function isAvailableDestination(destination: DestinationRecord) {
  const status = destination.status.toLowerCase();
  return ["ready", "connected", "active", "enabled", "available"].includes(status);
}

function planProgress(plan: PlanRecord) {
  const status = plan.status.toLowerCase();
  const screening = String(plan.screeningStatus || "").toLowerCase();
  const approval = String(plan.ownerApproval?.status || "").toLowerCase();
  const confirmation = String(plan.finalConfirmation?.status || "").toLowerCase();
  const screened =
    ["passed", "warning", "screened"].includes(screening) ||
    ["screened", "plan_approved", "approved", "final_confirmed", "confirmed", "ready"].includes(
      status,
    );
  const approved =
    ["approved", "accepted"].includes(approval) ||
    ["plan_approved", "approved", "final_confirmed", "confirmed", "ready"].includes(status);
  const confirmed =
    ["confirmed", "accepted"].includes(confirmation) ||
    ["final_confirmed", "confirmed", "ready"].includes(status);
  return { screened, approved, confirmed };
}

class ChannelStudioRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
const authorizationLost = (reason: unknown) =>
  reason instanceof ChannelStudioRequestError && (reason.status === 401 || reason.status === 403);

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  let payload: (T & ApiMessage) | ApiMessage = {};
  try {
    payload = (await response.json()) as T & ApiMessage;
  } catch {
    // A failed upstream may not return JSON. The status-safe message below is still used.
  }
  if (!response.ok) {
    throw new ChannelStudioRequestError(
      payload.message ||
        payload.error?.message ||
        "Channel Studio could not complete that request.",
      response.status,
    );
  }
  return payload as T;
}

function ProviderMark({ provider }: { provider: string }) {
  const letters: Record<string, string> = {
    youtube: "YT",
    facebook: "f",
    instagram: "IG",
    x: "X",
    custom: "↗",
  };
  return (
    <span className="bsProviderMark" aria-hidden="true">
      {letters[provider.toLowerCase()] || provider.slice(0, 2).toUpperCase()}
    </span>
  );
}

function StatusPill({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const good = [
    "ready",
    "playback_ready",
    "connected",
    "active",
    "enabled",
    "available",
    "public",
    "approved",
    "confirmed",
    "screened",
    "verified",
  ].includes(normalized);
  const caution = ["pending_review", "submitted", "warning", "draft", "screening"].includes(
    normalized,
  );
  const failed = ["provider_error", "processing_failed", "stream_error", "failed"].includes(
    normalized,
  );
  return (
    <span
      className="studioTag"
      data-state={good ? "good" : caution ? "caution" : failed ? "failed" : undefined}
    >
      {humanize(status)}
    </span>
  );
}

/** The one Channel Studio app for every brand and channel, drawn in the route's Studio frame. */
export default function StudioApp() {
  const loadSequence = useRef(0);
  const authoritySequence = useRef(0);
  const [activeArea, setActiveArea] = useState<StudioArea>("overview");
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [data, setData] = useState<ChannelPayload>(emptyChannel);
  const [loadingSession, setLoadingSession] = useState(true);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [loadingChannel, setLoadingChannel] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [socialProvider, setSocialProvider] = useState("youtube");
  const [socialLabel, setSocialLabel] = useState("");
  const [socialUrl, setSocialUrl] = useState("");

  const [manualProvider, setManualProvider] = useState("facebook");
  const [manualName, setManualName] = useState("");
  const [manualProtocol, setManualProtocol] = useState("rtmps");
  const [manualServerUrl, setManualServerUrl] = useState("");
  const [manualStreamKey, setManualStreamKey] = useState("");

  const [planMediaId, setPlanMediaId] = useState("");
  const [planDestinationIds, setPlanDestinationIds] = useState<string[]>([]);
  const [planMode, setPlanMode] = useState<"vod" | "live">("vod");
  const [planPrivacy, setPlanPrivacy] = useState("private");
  const [planSchedule, setPlanSchedule] = useState("");
  const [planTitle, setPlanTitle] = useState("");
  const [planDescription, setPlanDescription] = useState("");

  const clearProtectedWorkspace = useCallback(() => {
    authoritySequence.current += 1;
    loadSequence.current += 1;
    setSession(null);
    setSelectedSlug("");
    setData(emptyChannel);
    setLoadingChannel(false);
    setBusy("");
    setNotice("");
    setSocialProvider("youtube");
    setSocialLabel("");
    setSocialUrl("");
    setManualProvider("facebook");
    setManualName("");
    setManualProtocol("rtmps");
    setManualServerUrl("");
    setManualStreamKey("");
    setPlanDestinationIds([]);
    setPlanMediaId("");
    setPlanMode("vod");
    setPlanPrivacy("private");
    setPlanSchedule("");
    setPlanTitle("");
    setPlanDescription("");
  }, []);

  const loadChannel = useCallback(
    async (slug: string, options: { silent?: boolean; reportError?: boolean } = {}) => {
      if (!slug) return;
      const silent = options.silent === true;
      if (options.reportError) setError("");
      const sequence = ++loadSequence.current;
      if (!silent) {
        setLoadingChannel(true);
        setError("");
      }
      try {
        const payload = await requestJson<ChannelPayload>(
          `/api/brand-studio/channels/${encodeURIComponent(slug)}`,
        );
        if (sequence !== loadSequence.current) return;
        setSession((current) =>
          current
            ? {
                ...current,
                isOwner: payload.channel.role === "owner",
                channels: current.channels.map((channel) =>
                  channel.slug === slug
                    ? { ...channel, ...payload.channel, role: payload.channel.role ?? channel.role }
                    : channel,
                ),
              }
            : current,
        );
        setData({
          channel: payload.channel,
          media: Array.isArray(payload.media) ? payload.media : [],
          socialLinks: Array.isArray(payload.socialLinks) ? payload.socialLinks : [],
          connections: Array.isArray(payload.connections) ? payload.connections : [],
          destinations: Array.isArray(payload.destinations) ? payload.destinations : [],
          plans: Array.isArray(payload.plans) ? payload.plans : [],
        });
      } catch (reason) {
        if (sequence !== loadSequence.current) return;
        if (authorizationLost(reason)) clearProtectedWorkspace();
        if (authorizationLost(reason) || !silent || options.reportError) {
          setError(reason instanceof Error ? reason.message : "This channel could not be loaded.");
        }
      } finally {
        if (sequence === loadSequence.current && !silent) setLoadingChannel(false);
      }
    },
    [clearProtectedWorkspace],
  );

  useEffect(() => {
    const syncAreaFromHash = () => {
      const requested = window.location.hash.replace(/^#/, "");
      if (isStudioArea(requested)) setActiveArea(requested);
    };
    syncAreaFromHash();
    window.addEventListener("hashchange", syncAreaFromHash);
    return () => window.removeEventListener("hashchange", syncAreaFromHash);
  }, []);

  useEffect(() => {
    let active = true;
    const authority = authoritySequence.current;
    void requestJson<SessionPayload>("/api/brand-studio/session")
      .then((payload) => {
        if (!active || authority !== authoritySequence.current) return;
        const channels = Array.isArray(payload.channels) ? payload.channels : [];
        const requested = new URLSearchParams(window.location.search).get("channel");
        if (requested && !channels.some((channel) => channel.slug === requested)) {
          throw new Error(
            "This channel is not available to your account. Open your channel list or ask TNGO Operations to check access.",
          );
        }
        setSession({ ...payload, channels });
        const firstSlug = requested || channels[0]?.slug || "";
        setLoadingChannel(Boolean(firstSlug));
        setSelectedSlug(firstSlug);
      })
      .catch((reason: unknown) => {
        if (active && authority === authoritySequence.current) {
          if (authorizationLost(reason)) clearProtectedWorkspace();
          setError(
            reason instanceof Error ? reason.message : "Channel Studio could not be opened.",
          );
        }
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });
    return () => {
      active = false;
    };
  }, [sessionAttempt, clearProtectedWorkspace]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const outcome = url.searchParams.get("youtube");
    if (!outcome) return;
    const messages: Record<string, { kind: "notice" | "error"; text: string }> = {
      pending_owner_review: {
        kind: "notice",
        text: "YouTube returned the selected channel. A TNGO owner must review its official identity before it becomes selectable.",
      },
      connection_failed: {
        kind: "error",
        text: "YouTube account linking did not complete. No destination was activated.",
      },
      state_expired: {
        kind: "error",
        text: "The YouTube linking window expired. Start a new secure connection.",
      },
      state_used: {
        kind: "error",
        text: "That YouTube linking request was already used. Start a new secure connection.",
      },
      access_required: {
        kind: "error",
        text: "This account no longer has access to that channel.",
      },
      not_connected: {
        kind: "error",
        text: "YouTube did not return a complete authorization response.",
      },
    };
    const message = messages[outcome];
    url.searchParams.delete("youtube");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    if (!message) return;

    const feedbackTimer = window.setTimeout(() => {
      if (message.kind === "notice") setNotice(message.text);
      if (message.kind === "error") setError(message.text);
    }, 0);
    return () => window.clearTimeout(feedbackTimer);
  }, []);

  useEffect(() => {
    // The state updates occur after the channel request resolves, not synchronously in this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (selectedSlug) void loadChannel(selectedSlug);
  }, [loadChannel, selectedSlug]);

  useEffect(() => {
    let cancelled = false;
    const refreshSlug = selectedSlug;
    const muxUploadsProcessing = data.media.some(
      (media) => Boolean(media.muxUpload) && mediaStillProcessing(media),
    );
    if (activeArea !== "content" || !selectedSlug || !data.media.some(mediaStillProcessing)) {
      return;
    }
    const statusTimer = window.setInterval(() => {
      // Listing Mux uploads re-reads every processing asset from Mux before the channel reloads.
      void Promise.allSettled(
        muxUploadsProcessing
          ? [
              fetch(`/api/brand-studio/channels/${encodeURIComponent(refreshSlug)}/mux-uploads`, {
                cache: "no-store",
                headers: { accept: "application/json" },
              }),
            ]
          : [],
      ).finally(() => {
        if (!cancelled) return loadChannel(refreshSlug, { silent: true });
      });
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(statusTimer);
    };
  }, [activeArea, data.media, loadChannel, selectedSlug]);

  const selectedAccess = useMemo(
    () => session?.channels.find((channel) => channel.slug === selectedSlug) || null,
    [selectedSlug, session],
  );
  const role = selectedAccess?.role || data.channel.role || "brand_viewer";
  const canEdit = role === "owner" || role === "brand_admin" || role === "brand_editor";
  const canAdminister = role === "owner" || role === "brand_admin";
  const selectedChannelType =
    selectedAccess?.channelType || data.channel.channelType || "manufacturer";
  const selectedVerificationStatus =
    selectedAccess?.verificationStatus || data.channel.verificationStatus || "pending";
  const selectedPublishingStatus =
    selectedAccess?.publishingStatus || data.channel.publishingStatus || "draft";
  const selectedIsVerified = selectedVerificationStatus === "verified";
  const youtubeConfigured = Boolean(
    session?.config?.youtubeOauth ??
    session?.config?.youtubeOAuthConfigured ??
    session?.config?.youtubeConfigured,
  );
  const credentialVaultConfigured = Boolean(session?.config?.secureCredentialVault);
  const youtubeConnectionReady = youtubeConfigured && credentialVaultConfigured;
  const dispatchEnabled = Boolean(
    session?.config?.socialDispatchEnabled ?? session?.config?.dispatchEnabled,
  );

  const changeChannel = (slug: string) => {
    if (!slug || slug === selectedSlug || busy) return;
    authoritySequence.current += 1;
    loadSequence.current += 1;
    setNotice("");
    setError("");
    setData(emptyChannel);
    setLoadingChannel(true);
    setSelectedSlug(slug);
    setSocialProvider("youtube");
    setSocialLabel("");
    setSocialUrl("");
    setManualProvider("facebook");
    setManualName("");
    setManualProtocol("rtmps");
    setManualServerUrl("");
    setManualStreamKey("");
    setPlanDestinationIds([]);
    setPlanMediaId("");
    setPlanMode("vod");
    setPlanPrivacy("private");
    setPlanSchedule("");
    setPlanTitle("");
    setPlanDescription("");
    window.history.replaceState(
      {},
      "",
      `${window.location.pathname}?channel=${encodeURIComponent(slug)}#${activeArea}`,
    );
  };

  const selectArea = (area: StudioArea) => {
    setActiveArea(area);
    const url = new URL(window.location.href);
    url.hash = area;
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  };

  const runMutation = async (key: string, action: () => Promise<string | void>) => {
    if (busy) return;
    const authority = authoritySequence.current;
    const mutationSlug = selectedSlug;
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const message = await action();
      if (authority !== authoritySequence.current) return;
      await loadChannel(mutationSlug);
      if (authority === authoritySequence.current && message) setNotice(message);
    } catch (reason) {
      if (authority !== authoritySequence.current) return;
      if (authorizationLost(reason)) clearProtectedWorkspace();
      setError(
        reason instanceof Error
          ? reason.message
          : "Channel Studio could not complete that request.",
      );
    } finally {
      if (authority === authoritySequence.current) setBusy("");
    }
  };

  const addSocialLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation("social", async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/social-links`,
        {
          method: "POST",
          body: JSON.stringify({
            provider: socialProvider,
            label: socialLabel.trim(),
            profileUrl: socialUrl.trim(),
          }),
        },
      );
      setSocialLabel("");
      setSocialUrl("");
      return session?.isOwner
        ? "The profile link was saved for review. It is not public until explicitly approved."
        : "The profile link was submitted to TNGO for review. It is not public yet.";
    });
  };

  const reviewSocialLink = async (link: SocialLinkRecord, visibility: "public" | "hidden") => {
    await runMutation(`social-${link.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/social-links/${encodeURIComponent(link.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ visibility, version: link.version }),
        },
      );
      return visibility === "public"
        ? "The approved profile link can now appear on the public channel."
        : "The profile link is hidden from public view.";
    });
  };

  const startYouTube = async () => {
    setBusy("youtube");
    setError("");
    setNotice("");
    try {
      const result = await requestJson<{ authorizationUrl?: string; url?: string }>(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/youtube/start`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
      const next = result.authorizationUrl || result.url;
      if (!next) throw new Error("YouTube authorization could not be started.");
      const parsed = new URL(next, window.location.origin);
      if (parsed.protocol !== "https:" || parsed.hostname === window.location.hostname) {
        throw new Error("YouTube authorization returned an invalid destination.");
      }
      window.location.assign(parsed.toString());
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "YouTube authorization could not be started.",
      );
      setBusy("");
    }
  };

  const reviewDestination = async (destination: DestinationRecord) => {
    await runMutation(`destination-${destination.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/destinations/${encodeURIComponent(destination.id)}/review`,
        {
          method: "POST",
          body: JSON.stringify({ version: destination.version }),
        },
      );
      return "The official account identity was owner-approved. It is ready for exact planning; nothing has been sent.";
    });
  };

  const addManualConnection = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation("manual", async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/connections/manual`,
        {
          method: "POST",
          body: JSON.stringify({
            provider: manualProvider,
            name: manualName.trim(),
            protocol: manualProtocol,
            serverUrl: manualServerUrl.trim(),
            streamKey: manualStreamKey,
          }),
        },
      );
      setManualName("");
      setManualServerUrl("");
      setManualStreamKey("");
      return "The secure destination was saved. Its stream credentials are sealed and are not shown in Channel Studio.";
    });
  };

  const revokeConnection = async (connection: ConnectionRecord) => {
    const reason = window.prompt(
      "This permanently revokes the connection, removes its destinations from planning, and destroys every stored credential version. Enter a short audit reason (3–500 characters):",
    );
    if (reason === null) return;
    const normalizedReason = reason.trim();
    if (
      normalizedReason.length < 3 ||
      normalizedReason.length > 500 ||
      /[\u0000-\u001f\u007f]/.test(normalizedReason)
    ) {
      setError("Enter a single-line revocation reason between 3 and 500 characters.");
      return;
    }

    const revokedDestinationIds = new Set(
      data.destinations
        .filter((destination) => destination.connectionId === connection.id)
        .map((destination) => destination.id),
    );
    await runMutation(`revoke-${connection.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/connections/${encodeURIComponent(connection.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action: "revoke",
            expectedVersion: connection.version,
            reason: normalizedReason,
          }),
        },
      );
      setPlanDestinationIds((current) =>
        current.filter((destinationId) => !revokedDestinationIds.has(destinationId)),
      );
      return "The connection was revoked, its destinations were removed from planning, and its stored credentials were permanently destroyed. Nothing was sent.";
    });
  };

  const toggleDestination = (id: string) => {
    setPlanDestinationIds((current) =>
      current.includes(id) ? current.filter((candidate) => candidate !== id) : [...current, id],
    );
  };

  const selectPlanMedia = (id: string) => {
    setPlanMediaId(id);
    const selected = data.media.find((item) => item.id === id);
    if (selected && !planTitle.trim()) setPlanTitle(selected.title);
  };

  const createPlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation("plan", async () => {
      await requestJson(`/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/plans`, {
        method: "POST",
        body: JSON.stringify({
          mediaId: planMediaId,
          destinationIds: planDestinationIds,
          mode: planMode,
          privacy: planPrivacy,
          scheduledFor: planSchedule ? new Date(planSchedule).toISOString() : null,
          title: planTitle.trim(),
          description: planDescription.trim(),
        }),
      });
      setPlanMediaId("");
      setPlanDestinationIds([]);
      setPlanMode("vod");
      setPlanPrivacy("private");
      setPlanSchedule("");
      setPlanTitle("");
      setPlanDescription("");
      return "The distribution plan was saved as a draft. Nothing has been sent.";
    });
  };

  const submitPlan = async (plan: PlanRecord) => {
    await runMutation(`submit-${plan.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/plans/${encodeURIComponent(plan.id)}/submit`,
        {
          method: "POST",
          body: JSON.stringify({ version: plan.version }),
        },
      );
      return "The exact plan version was submitted for screening and TNGO owner review. Nothing has been sent.";
    });
  };

  const finalConfirmPlan = async (plan: PlanRecord) => {
    await runMutation(`confirm-${plan.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/plans/${encodeURIComponent(plan.id)}/final-confirm`,
        {
          method: "POST",
          body: JSON.stringify({ version: plan.version }),
        },
      );
      return "Final confirmation was recorded for this exact plan version. Screened and ready — not sent.";
    });
  };

  const ownerApprovePlan = async (plan: PlanRecord) => {
    await runMutation(`approve-${plan.id}`, async () => {
      await requestJson(
        `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/plans/${encodeURIComponent(plan.id)}/owner-approve`,
        {
          method: "POST",
          body: JSON.stringify({ version: plan.version }),
        },
      );
      return "TNGO owner approval was recorded for this exact plan version. Nothing has been sent.";
    });
  };

  const [contentAction, setContentAction] = useState<"upload" | "flare" | null>(null);
  const [profileRevision, setProfileRevision] = useState(0);
  const kind = selectedChannelType === "manufacturer" ? "brand" : "channel";
  const overview = useStudioOverview({
    review: kind === "brand",
    authoritySequence,
    profileRevision,
    openProfile: () => selectArea("appearance"),
    slug: selectedSlug,
    channelType: selectedChannelType,
    canEdit,
    channels: session?.channels ?? [],
    changeChannel,
    openUpload: () => {
      setContentAction("upload");
      selectArea("content");
    },
    openFlare: () => {
      setContentAction("flare");
      selectArea("content");
    },
    artwork: (mediaId) => {
      const media = data.media.find((item) => item.id === mediaId);
      return media ? safeArtwork(media, selectedSlug) : null;
    },
  });
  const channelName = selectedAccess?.name || data.channel.name || undefined;
  const zinzan = kind === "brand" && Boolean(selectedAccess?.zinzanEnabled);
  const tabs = {
    area: activeArea === "zinzan" && !zinzan ? ("overview" as const) : activeArea,
    select: selectArea,
    invoices: ["creator", "instructor"].includes(selectedChannelType)
      ? "/channel-studio/settlements"
      : null,
    zinzan,
  };
  const alerts = (
    <>
      {error && (
        <div role="alert">
          <b>Action needed.</b> {error}
        </div>
      )}
      {notice && (
        <div role="status">
          <b>Saved.</b> {notice}
        </div>
      )}
    </>
  );

  if (loadingSession || !session || session.channels.length === 0) {
    return (
      <StudioFrame
        kind={kind}
        tabs={tabs}
        channelName={channelName}
        tool={
          loadingSession
            ? undefined
            : {
                heading: "Your channel",
                body: (
                  <>
                    <p role="alert">{error || "This account has no active authorised channel."}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        setLoadingSession(true);
                        setSessionAttempt((attempt) => attempt + 1);
                      }}
                    >
                      Retry
                    </button>
                  </>
                ),
              }
        }
      />
    );
  }

  if (tabs.area === "overview")
    return <StudioFrame kind={kind} tabs={tabs} channelName={channelName} overview={overview} />;

  const renderAreaBody = () => {
    switch (tabs.area) {
      case "content":
        return (
          <>
            <UploadReviewStatus key={selectedSlug} slug={selectedSlug} />
            <MediaManagement
              key={selectedSlug}
              slug={selectedSlug}
              canEdit={canAdminister}
              artwork={(id) => {
                const media = data.media.find((item) => item.id === id);
                return media ? safeArtwork(media, selectedSlug) : null;
              }}
            />
            {selectedAccess && data.channel.id && (
              <details className="bsContentDrawer" open={contentAction === "upload"}>
                <summary>Upload films &amp; Stories</summary>
                <ChannelMediaUploader
                  key={selectedAccess.id}
                  channel={selectedAccess}
                  disclosure={
                    data.channel.officialChannelDisclosure ||
                    `From ${selectedAccess.name}’s official channel.`
                  }
                  isOwner={Boolean(session.isOwner)}
                  onComplete={() => loadChannel(selectedSlug)}
                />
              </details>
            )}
            {selectedAccess && (
              <details className="bsContentDrawer" open={contentAction === "flare"}>
                <summary>Post a Flare</summary>
                <BrandFlareComposer
                  channelSlug={selectedSlug}
                  canPost={
                    canAdminister &&
                    (selectedChannelType === "manufacturer" ||
                      selectedChannelType === "business" ||
                      selectedChannelType === "creator") &&
                    selectedIsVerified &&
                    selectedPublishingStatus === "active"
                  }
                />
              </details>
            )}
            {session.isOwner &&
              selectedAccess &&
              ["manufacturer", "business"].includes(selectedChannelType) && (
                <PublisherTrust
                  key={selectedAccess.id}
                  slug={selectedSlug}
                  initialTrusted={Boolean(selectedAccess.trustedPublisher)}
                />
              )}

            <details className="bsContentDrawer">
              <summary>
                Processing, rights &amp; channel placement ({data.media.length} item
                {data.media.length === 1 ? "" : "s"})
              </summary>
              <section id="library" aria-label="Channel library">
                <div className="studioActions">
                  <h2>
                    Channel library · {data.media.length} item{data.media.length === 1 ? "" : "s"}
                  </h2>
                  <button
                    className="isQuiet"
                    type="button"
                    onClick={() =>
                      void loadChannel(selectedSlug, { silent: true, reportError: true })
                    }
                  >
                    Refresh status
                  </button>
                </div>
                {selectedChannelType === "manufacturer" && (
                  <p>
                    Your channel page shows Films, Stories and Flares. Select the Films (16:9) and
                    Stories (9:16) to feature. Other approved titles stay in your public library.
                  </p>
                )}
                {loadingChannel ? (
                  <p role="status">Loading the channel library…</p>
                ) : data.media.length === 0 ? (
                  <p className="tv-empty">No media in this channel yet.</p>
                ) : (
                  <div className="studioTiles">
                    {data.media.map((media) => {
                      const artwork = safeArtwork(media, selectedSlug);
                      const ready = isReadyMedia(media);
                      const kind = (media.mediaKind || media.kind || "video").toLowerCase();
                      const isVideo = kind.includes("video") || kind === "film";
                      const providerFailed = mediaProviderFailed(media);
                      const privatePlaybackReady = Boolean(media.privatePlaybackReady);
                      const status = !isVideo
                        ? media.releaseStatus || "private_artwork"
                        : providerFailed
                          ? "provider_error"
                          : ready
                            ? "ready"
                            : privatePlaybackReady
                              ? "playback_ready"
                              : "preparing";
                      return (
                        <article className="studioTile" key={media.id}>
                          <div
                            className="studioTileMedia"
                            aria-label={`${media.title} ${isVideo ? "video" : "artwork"}`}
                          >
                            {artwork && <img src={artwork} alt="" />}
                            {isVideo && privatePlaybackReady && (
                              <BrandMediaPrivatePreview
                                channelSlug={selectedSlug}
                                mediaId={media.id}
                                title={media.title}
                                artwork={artwork}
                                disclosure={
                                  data.channel.officialChannelDisclosure ||
                                  `From ${selectedAccess?.name || data.channel.name}’s official channel.`
                                }
                              />
                            )}
                          </div>
                          <span className="studioTag">
                            {humanize(status)}
                            {isVideo && formatDuration(media.durationSeconds)
                              ? ` · ${formatDuration(media.durationSeconds)}`
                              : ""}
                          </span>
                          <h3>{media.title}</h3>
                          <p>
                            {!isVideo
                              ? "Channel artwork. No video processing applies."
                              : providerFailed
                                ? "Mux could not prepare this film. Upload the original again."
                                : ready
                                  ? "Ready for distribution."
                                  : privatePlaybackReady
                                    ? "Private playback is ready. Rights checks remain."
                                    : "Mux is preparing private playback. This refreshes automatically."}
                          </p>
                          {isVideo && (
                            <MediaProcessingReceipt
                              media={media}
                              canEdit={canEdit}
                              isOwner={Boolean(session.isOwner)}
                              busy={Boolean(busy)}
                              reconcile={() =>
                                void runMutation(`reconcile-${media.id}`, async () => {
                                  await requestJson(
                                    `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/mux-uploads`,
                                  );
                                  return "Mux processing status checked. Review the current media readiness below.";
                                })
                              }
                            />
                          )}
                          {isVideo && selectedChannelType === "manufacturer" && (
                            <BrandVideoCategoryEditor
                              key={`${media.id}:${media.videoCategoryVersion ?? 0}`}
                              channelSlug={selectedSlug}
                              mediaId={media.id}
                              category={media.videoCategory}
                              videoFormat={media.videoFormat}
                              shortFormEligible={Boolean(media.shortFormEligible)}
                              shortFormSelectionReady={Boolean(media.shortFormSelectionReady)}
                              refreshMuxUploads={Boolean(media.muxUpload)}
                              version={media.videoCategoryVersion}
                              showOnChannel={media.showOnChannel}
                              canFeature={
                                media.releaseStatus === "public_preview" &&
                                Boolean(media.publicApprovedAt) &&
                                media.playbackStatus === "stream_ready"
                              }
                              canEdit={canEdit}
                              onSaved={() => loadChannel(selectedSlug)}
                            />
                          )}
                          {canAdminister &&
                            isVideo &&
                            (selectedChannelType === "manufacturer" ||
                              selectedChannelType === "business") &&
                            selectedIsVerified &&
                            selectedPublishingStatus === "active" &&
                            (media.releaseStatus === "public_preview" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(`takedown-${media.id}`, async () => {
                                    await requestJson(
                                      `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/official-media/${encodeURIComponent(media.id)}/publish`,
                                      {
                                        method: "POST",
                                        headers: { "content-type": "application/json" },
                                        body: JSON.stringify({ action: "takedown" }),
                                      },
                                    );
                                    await loadChannel(selectedSlug);
                                    return "The film was taken down. It is no longer on the public page.";
                                  })
                                }
                              >
                                Take down
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  void runMutation(`publish-${media.id}`, async () => {
                                    await requestJson(
                                      `/api/brand-studio/channels/${encodeURIComponent(selectedSlug)}/official-media/${encodeURIComponent(media.id)}/publish`,
                                      {
                                        method: "POST",
                                        headers: { "content-type": "application/json" },
                                        body: JSON.stringify({ action: "publish" }),
                                      },
                                    );
                                    await loadChannel(selectedSlug);
                                    return "The film is live. TNGO can still take it down.";
                                  })
                                }
                              >
                                Publish now
                              </button>
                            ))}
                          {canAdminister && Boolean(media.uploadId) && isVideo && (
                            <BrandMediaRightsEditor
                              media={media}
                              disclosure={
                                data.channel.officialChannelDisclosure ||
                                `From ${selectedAccess?.name || data.channel.name}’s official channel.`
                              }
                              onComplete={() => loadChannel(selectedSlug)}
                            />
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </details>
          </>
        );
      case "submissions":
        return selectedSlug ? (
          <>
            <StudioCaptions
              key={selectedSlug}
              slug={selectedSlug}
              canEdit={canAdminister}
              creator={selectedChannelType === "creator"}
            />
            <CreatorSubmissions
              key={selectedSlug}
              creatorChannel={selectedChannelType === "creator"}
              channelSlug={selectedSlug}
              media={data.media}
              canEdit={canEdit}
              isOwner={Boolean(session.isOwner)}
              openContent={() => selectArea("content")}
            />
          </>
        ) : null;
      case "appearance":
        return (
          <>
            {(selectedChannelType === "manufacturer" ||
              selectedChannelType === "creator" ||
              selectedChannelType === "business") && (
              <BrandPublicProfile
                onDraftSaved={() => setProfileRevision((revision) => revision + 1)}
                key={selectedSlug}
                channelSlug={selectedSlug}
                profileKind={
                  selectedChannelType === "business"
                    ? "business"
                    : selectedChannelType === "creator"
                      ? "creator"
                      : "brand"
                }
                identityVerified={selectedIsVerified}
                canEdit={canEdit}
                isOwner={Boolean(session.isOwner)}
                officialChannelDisclosure={data.channel.officialChannelDisclosure || ""}
              />
            )}
            <ChannelAppearance
              channelSlug={selectedSlug}
              canEdit={canEdit}
              key={selectedSlug}
              isOwner={Boolean(session.isOwner)}
              onAccessLost={clearProtectedWorkspace}
            />

            <section id="profiles" aria-label="Social profile links">
              <h2>Social profile links</h2>
              <div className="studioRows">
                {data.socialLinks.length === 0 ? (
                  <p>No social profile links have been submitted.</p>
                ) : (
                  data.socialLinks.map((link) => {
                    const url = safeProfileUrl(link.profileUrl || link.url);
                    const state = link.visibility || link.status || "draft";
                    return (
                      <div className="studioRow" key={link.id}>
                        <span>
                          <b>
                            {humanize(link.provider)} · {link.label}
                          </b>{" "}
                          {url ? (
                            <OutboundLink section="brand_studio" href={url} target="_blank">
                              {link.handle || url.replace(/^https:\/\//, "")}
                            </OutboundLink>
                          ) : (
                            <small>{link.handle || "Profile URL held for review"}</small>
                          )}
                        </span>
                        <StatusPill status={state} />
                        {session.isOwner &&
                          new Set(["pending_review", "public", "hidden"]).has(state) && (
                            <div className="studioActions">
                              {state !== "public" && (
                                <button
                                  type="button"
                                  onClick={() => reviewSocialLink(link, "public")}
                                  disabled={Boolean(busy)}
                                >
                                  Approve
                                </button>
                              )}
                              {state !== "hidden" && (
                                <button
                                  className="isQuiet"
                                  type="button"
                                  onClick={() => reviewSocialLink(link, "hidden")}
                                  disabled={Boolean(busy)}
                                >
                                  Hide
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    );
                  })
                )}
              </div>
              <p>
                Only a TNGO owner-approved link can appear on the public channel. Account
                credentials are never displayed here.
              </p>
            </section>

            <form onSubmit={addSocialLink} aria-label="Submit a public link">
              <h2>Submit a public link</h2>
              <fieldset disabled={!canEdit || Boolean(busy)}>
                <label>
                  Platform
                  <select
                    value={socialProvider}
                    onChange={(event) => setSocialProvider(event.target.value)}
                  >
                    {profileProviders.map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Public label
                  <input
                    value={socialLabel}
                    onChange={(event) => setSocialLabel(event.target.value)}
                    placeholder="Official YouTube channel"
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  HTTPS profile URL
                  <input
                    type="url"
                    inputMode="url"
                    value={socialUrl}
                    onChange={(event) => setSocialUrl(event.target.value)}
                    placeholder="https://…"
                    pattern="https://.*"
                    maxLength={500}
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={!canEdit || Boolean(busy) || !socialLabel.trim() || !socialUrl.trim()}
                >
                  {busy === "social" ? "Submitting…" : "Submit for review"}
                </button>
              </fieldset>
              {!canEdit && <p>Viewer access can inspect links but cannot submit changes.</p>}
            </form>
          </>
        );
      case "distribution":
        return (
          <>
            <p className="studioNotice">
              Nothing is posted, syndicated or made live automatically.
            </p>
            <section id="connections" aria-label="Connections">
              <h2>Connect accounts without exposing credentials.</h2>
              <div className="bsConnectionGrid">
                <article className="bsConnectionCard isYouTube">
                  <div className="bsConnectionTitle">
                    <ProviderMark provider="youtube" />
                    <div>
                      <h3>YouTube</h3>
                      <p>Authorize the official channel through Google&apos;s secure sign-in.</p>
                    </div>
                  </div>
                  {data.connections
                    .filter((connection) => connection.provider === "youtube")
                    .map((connection) => (
                      <div className="bsConnectionState" key={connection.id}>
                        <span>
                          {connection.displayName || connection.name || "YouTube channel"}
                        </span>
                        <StatusPill status={connection.status} />
                      </div>
                    ))}
                  <button
                    type="button"
                    onClick={startYouTube}
                    disabled={!canAdminister || !youtubeConnectionReady || Boolean(busy)}
                  >
                    {busy === "youtube"
                      ? "Opening authorization…"
                      : youtubeConnectionReady
                        ? "Connect YouTube"
                        : "Secure setup required"}
                  </button>
                  <small>
                    {youtubeConnectionReady
                      ? "You choose the Google account and channel. TNGO never sees your password; an owner reviews the returned channel before use."
                      : "TNGO Operations must activate both the approved OAuth application and secure credential vault before connection can begin."}
                  </small>
                </article>

                <form
                  className="bsConnectionCard bsManualConnection"
                  onSubmit={addManualConnection}
                >
                  <div className="bsConnectionTitle">
                    <ProviderMark provider="custom" />
                    <div>
                      <h3>Secure live destination</h3>
                      <p>Add a provider-issued RTMPS or SRT ingest destination.</p>
                    </div>
                  </div>
                  <fieldset
                    disabled={!canAdminister || !credentialVaultConfigured || Boolean(busy)}
                  >
                    <div className="studioSplit">
                      <label>
                        Provider
                        <select
                          value={manualProvider}
                          onChange={(event) => setManualProvider(event.target.value)}
                        >
                          {liveProviders.map(([value, label]) => (
                            <option value={value} key={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Protocol
                        <select
                          value={manualProtocol}
                          onChange={(event) => setManualProtocol(event.target.value)}
                        >
                          <option value="rtmps">RTMPS</option>
                          <option value="srt">SRT</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      Destination name
                      <input
                        value={manualName}
                        onChange={(event) => setManualName(event.target.value)}
                        placeholder="Official Facebook Live"
                        maxLength={100}
                        required
                      />
                    </label>
                    <label>
                      Secure server URL
                      <input
                        type="url"
                        inputMode="url"
                        value={manualServerUrl}
                        onChange={(event) => setManualServerUrl(event.target.value)}
                        placeholder={manualProtocol === "rtmps" ? "rtmps://…" : "srt://…"}
                        pattern={manualProtocol === "rtmps" ? "rtmps://.*" : "srt://.*"}
                        autoComplete="off"
                        maxLength={1000}
                        required
                      />
                    </label>
                    <label>
                      Stream key or passphrase
                      <input
                        type="password"
                        value={manualStreamKey}
                        onChange={(event) => setManualStreamKey(event.target.value)}
                        autoComplete="new-password"
                        maxLength={1000}
                        required
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={
                        !canAdminister ||
                        !credentialVaultConfigured ||
                        Boolean(busy) ||
                        !manualName.trim() ||
                        !manualServerUrl.trim() ||
                        !manualStreamKey
                      }
                    >
                      {busy === "manual"
                        ? "Securing destination…"
                        : credentialVaultConfigured
                          ? "Save secure destination"
                          : "Secure vault setup required"}
                    </button>
                  </fieldset>
                  <small>
                    {credentialVaultConfigured
                      ? "Secrets are encrypted when saved, never returned by the API and never shown again."
                      : "TNGO Operations must activate the secure credential vault before a live destination can be saved."}
                  </small>
                </form>
              </div>

              {data.connections.length > 0 && (
                <div
                  className="bsConnectionManager"
                  aria-label="Configured distribution connections"
                >
                  <div className="bsConnectionManagerHead">
                    <div>
                      <b>Configured connections</b>
                      <small>
                        Revoke an incorrect or obsolete connection. This permanently destroys its
                        stored credentials.
                      </small>
                    </div>
                  </div>
                  {data.connections.map((connection) => (
                    <div className="bsConnectionManagerRow" key={connection.id}>
                      <ProviderMark provider={connection.provider} />
                      <span>
                        <b>
                          {connection.displayName ||
                            connection.name ||
                            humanize(connection.provider)}
                        </b>
                        <small>
                          {humanize(connection.authMode)} · {humanize(connection.status)}
                        </small>
                      </span>
                      <StatusPill status={connection.status} />
                      {canAdminister && (
                        <button
                          type="button"
                          onClick={() => revokeConnection(connection)}
                          disabled={Boolean(busy)}
                        >
                          {busy === `revoke-${connection.id}` ? "Revoking…" : "Revoke connection"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {data.destinations.length > 0 && (
                <div className="bsDestinationStrip" aria-label="Available destinations">
                  {data.destinations.map((destination) => (
                    <div key={destination.id}>
                      <ProviderMark provider={destination.provider} />
                      <span>
                        <b>
                          {destination.label || destination.name || humanize(destination.provider)}
                        </b>
                        {safeProfileUrl(destination.profileUrl) ? (
                          <OutboundLink
                            section="brand_studio"
                            href={safeProfileUrl(destination.profileUrl) || undefined}
                            target="_blank"
                          >
                            Review official account ↗
                          </OutboundLink>
                        ) : null}
                        <small>{humanize(destination.status)}</small>
                      </span>
                      {session.isOwner && destination.status === "pending_review" && (
                        <button
                          type="button"
                          onClick={() => reviewDestination(destination)}
                          disabled={Boolean(busy)}
                        >
                          {busy === `destination-${destination.id}`
                            ? "Reviewing…"
                            : "Approve identity"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bsDistribution" id="plans">
              <form className="bsPlanComposer" onSubmit={createPlan}>
                <h2>Choose the programme and every destination.</h2>
                <fieldset disabled={!canEdit || Boolean(busy)}>
                  <label>
                    Media
                    <select
                      value={planMediaId}
                      onChange={(event) => selectPlanMedia(event.target.value)}
                      required
                    >
                      <option value="">Select ready media…</option>
                      {data.media.map((media) => (
                        <option value={media.id} disabled={!isReadyMedia(media)} key={media.id}>
                          {media.title}
                          {isReadyMedia(media) ? "" : " — preparing"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="studioSplit">
                    <label>
                      Distribution mode
                      <select
                        value={planMode}
                        onChange={(event) => {
                          setPlanMode(event.target.value as "vod" | "live");
                          setPlanDestinationIds([]);
                        }}
                      >
                        <option value="vod">On-demand upload</option>
                        <option value="live">Live simulcast</option>
                      </select>
                    </label>
                    <label>
                      Requested visibility
                      <select
                        value={planPrivacy}
                        onChange={(event) => setPlanPrivacy(event.target.value)}
                      >
                        <option value="private">Private</option>
                        <option value="unlisted">Unlisted</option>
                        <option value="public">Public</option>
                      </select>
                    </label>
                  </div>
                  <label>
                    {planMode === "live"
                      ? "Required live start time"
                      : "Requested publication time (optional)"}
                    <input
                      type="datetime-local"
                      value={planSchedule}
                      onChange={(event) => setPlanSchedule(event.target.value)}
                      required={planMode === "live"}
                    />
                  </label>
                  <label>
                    Programme title
                    <input
                      value={planTitle}
                      onChange={(event) => setPlanTitle(event.target.value)}
                      maxLength={100}
                      required
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      value={planDescription}
                      onChange={(event) => setPlanDescription(event.target.value)}
                      rows={5}
                      maxLength={5000}
                      required
                    />
                  </label>

                  <fieldset className="bsDestinationChoices">
                    <legend>Deploy this media to</legend>
                    {data.destinations.length === 0 ? (
                      <p>
                        No destinations are available. Connect an account or add a secure live
                        destination first.
                      </p>
                    ) : (
                      data.destinations.map((destination) => {
                        const requiredCapability =
                          planMode === "live" ? "live_simulcast" : "vod_upload";
                        const available =
                          isAvailableDestination(destination) &&
                          Boolean(destination.capabilities?.includes(requiredCapability));
                        return (
                          <label className={available ? "" : "isUnavailable"} key={destination.id}>
                            <input
                              type="checkbox"
                              checked={planDestinationIds.includes(destination.id)}
                              onChange={() => toggleDestination(destination.id)}
                              disabled={!available}
                            />
                            <ProviderMark provider={destination.provider} />
                            <span>
                              <b>
                                {destination.label ||
                                  destination.name ||
                                  humanize(destination.provider)}
                              </b>
                              <small>
                                {available
                                  ? planMode === "live"
                                    ? "Secure live endpoint"
                                    : "On-demand upload"
                                  : isAvailableDestination(destination)
                                    ? `Not available for ${planMode === "live" ? "live simulcast" : "on-demand upload"}`
                                    : humanize(destination.status)}
                              </small>
                            </span>
                          </label>
                        );
                      })
                    )}
                  </fieldset>

                  <div className="bsPlanSafety">
                    <b>No automatic posting</b>
                    <span>
                      Saving creates a versioned plan for TNGO screening. It does not upload,
                      schedule, stream or publish anything.
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={
                      !canEdit ||
                      Boolean(busy) ||
                      !planMediaId ||
                      planDestinationIds.length === 0 ||
                      !planTitle.trim() ||
                      !planDescription.trim() ||
                      (planMode === "live" && !planSchedule)
                    }
                  >
                    {busy === "plan" ? "Saving exact plan…" : "Save distribution plan"}
                  </button>
                </fieldset>
              </form>

              <article className="bsPlanQueue">
                <h2>Every decision follows the exact version.</h2>
                {data.plans.length === 0 ? (
                  <p>
                    <b>No distribution plans yet.</b> Select ready media and at least one ready
                    destination to create the first draft.
                  </p>
                ) : (
                  <div className="bsPlans">
                    {data.plans.map((plan) => {
                      const progress = planProgress(plan);
                      const planMedia =
                        plan.mediaTitle ||
                        plan.media?.title ||
                        data.media.find((media) => media.id === plan.mediaId)?.title ||
                        "Exact media selection";
                      const destinations =
                        plan.destinations
                          ?.map((destination) => destination.name || humanize(destination.provider))
                          .filter(Boolean) ||
                        plan.destinationIds?.map(
                          (id) =>
                            data.destinations.find((destination) => destination.id === id)?.name ||
                            "Selected destination",
                        ) ||
                        [];
                      const exactDestinationsReady =
                        plan.destinationsReady === true &&
                        Boolean(plan.destinations?.length) &&
                        plan.destinations?.every((destination) => destination.status === "ready");
                      const canSubmit =
                        canEdit && exactDestinationsReady && plan.status.toLowerCase() === "draft";
                      const canOwnerApprove =
                        session.isOwner &&
                        exactDestinationsReady &&
                        !progress.approved &&
                        progress.screened &&
                        plan.status.toLowerCase() === "pending_review";
                      const canFinalConfirm =
                        !session.isOwner &&
                        role === "brand_admin" &&
                        exactDestinationsReady &&
                        progress.approved &&
                        !progress.confirmed &&
                        plan.status.toLowerCase() === "awaiting_final_confirmation";
                      return (
                        <article className="bsPlan" key={plan.id}>
                          <header>
                            <div>
                              <span>EXACT CONTENT VERSION {plan.revisionNumber || 1}</span>
                              <h3>{plan.title}</h3>
                              <p>{planMedia}</p>
                            </div>
                            <StatusPill status={plan.status} />
                          </header>
                          <div className="bsPlanMeta">
                            <span>
                              <small>Destinations</small>
                              {destinations.length
                                ? destinations.join(" · ")
                                : "Exact selections retained"}
                            </span>
                            <span>
                              <small>Mode</small>
                              {plan.distributionKind === "live_simulcast"
                                ? "Live simulcast"
                                : "VOD upload"}
                            </span>
                            <span>
                              <small>Visibility</small>
                              {humanize(plan.privacy || "private")}
                            </span>
                            <span>
                              <small>Requested time</small>
                              {formatDate(plan.scheduledFor)}
                            </span>
                          </div>
                          <div className="bsPlanDescription">
                            <small>Exact programme description</small>
                            <p>{plan.description || "No description supplied."}</p>
                          </div>
                          <div className="bsPlanStages">
                            <div className={progress.screened ? "isComplete" : ""}>
                              <b>01</b>
                              <span>
                                Metadata screening
                                <small>{progress.screened ? "Complete" : "Waiting"}</small>
                              </span>
                            </div>
                            <div className={progress.approved ? "isComplete" : ""}>
                              <b>02</b>
                              <span>
                                TNGO owner approval
                                <small>{progress.approved ? "Recorded" : "Waiting"}</small>
                              </span>
                            </div>
                            <div className={progress.confirmed ? "isComplete" : ""}>
                              <b>03</b>
                              <span>
                                Channel final confirmation
                                <small>{progress.confirmed ? "Recorded" : "Waiting"}</small>
                              </span>
                            </div>
                          </div>
                          {plan.screeningFindings?.some(
                            (finding) => finding.code === "MANUAL_ENDPOINT_NOT_EXTERNALLY_VERIFIED",
                          ) && (
                            <div className="bsPlanWarning" role="status">
                              <b>Manual destination warning</b>
                              <span>
                                TNGO has securely stored this endpoint, but the provider has not
                                externally verified it. Owner approval records acceptance of this
                                warning; it does not send or start the programme.
                              </span>
                            </div>
                          )}
                          {!exactDestinationsReady &&
                            !new Set(["cancelled", "revoked", "rejected"]).has(
                              plan.status.toLowerCase(),
                            ) && (
                              <div className="bsPlanWarning" role="status">
                                <b>Destination action required</b>
                                <span>
                                  One or more exact destinations is no longer securely connected.
                                  Reconnect it before this plan can advance.
                                </span>
                              </div>
                            )}
                          {plan.status.toLowerCase() === "confirmed" &&
                            exactDestinationsReady &&
                            progress.screened &&
                            progress.approved &&
                            progress.confirmed &&
                            !dispatchEnabled && (
                              <div className="bsUnsentLabel">Screened and ready — not sent</div>
                            )}
                          {(canSubmit || canOwnerApprove || canFinalConfirm) && (
                            <footer>
                              {canSubmit && (
                                <button
                                  type="button"
                                  onClick={() => submitPlan(plan)}
                                  disabled={Boolean(busy)}
                                >
                                  {busy === `submit-${plan.id}`
                                    ? "Submitting…"
                                    : "Submit exact version"}
                                </button>
                              )}
                              {canOwnerApprove && (
                                <button
                                  type="button"
                                  onClick={() => ownerApprovePlan(plan)}
                                  disabled={Boolean(busy)}
                                >
                                  {busy === `approve-${plan.id}`
                                    ? "Recording approval…"
                                    : plan.screeningStatus === "warning"
                                      ? "Owner-approve with warning"
                                      : "Owner-approve exact version"}
                                </button>
                              )}
                              {canFinalConfirm && (
                                <button
                                  type="button"
                                  onClick={() => finalConfirmPlan(plan)}
                                  disabled={Boolean(busy)}
                                >
                                  {busy === `confirm-${plan.id}`
                                    ? "Confirming…"
                                    : "Final-confirm exact version"}
                                </button>
                              )}
                              <small>
                                Approval records this exact content version only. It does not
                                dispatch. A change requires a new distribution plan and fresh
                                screening.
                              </small>
                            </footer>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </article>
            </section>

            <section className="bsLive" id="live">
              <h2>One production feed. Selected channels only.</h2>
              <div className="bsLiveFlow" aria-label="Live distribution flow">
                <article>
                  <b>01</b>
                  <span>OBS or playout</span>
                  <small>Your approved production system originates the programme.</small>
                </article>
                <i aria-hidden="true">→</i>
                <article>
                  <b>02</b>
                  <span>Mux Live</span>
                  <small>One secure RTMPS contribution feed enters TNGO&apos;s Mux hub.</small>
                </article>
                <i aria-hidden="true">→</i>
                <article>
                  <b>03</b>
                  <span>Selected destinations</span>
                  <small>Mux fans out only to the destinations chosen for that live event.</small>
                </article>
              </div>
              <div className="bsLiveNote">
                <strong>Channel Studio does not play a video in the background.</strong>
                <p>
                  Prerecorded programming must be played in real time by OBS or an approved playout
                  system. A live event does not begin simply because a connection or plan exists.
                </p>
              </div>
            </section>
          </>
        );
      case "team":
        return (
          <>
            <section aria-label="Your access">
              <div className="studioActions">
                <h2>Your access</h2>
                <StatusPill status="active" />
              </div>
              <p>
                <b>{actorName(session.actor)}</b> · {channelRoleLabel(role)} ·{" "}
                {selectedAccess?.name || data.channel.name}
              </p>
              <div className="studioRows">
                <div className="studioRow">
                  <span>View channel</span>
                  <b>Allowed</b>
                </div>
                <div className="studioRow">
                  <span>Upload and edit</span>
                  <b>{canEdit ? "Allowed" : "Read only"}</b>
                </div>
                <div className="studioRow">
                  <span>Manage connections</span>
                  <b>{canAdminister ? "Allowed" : "Restricted"}</b>
                </div>
                <div className="studioRow">
                  <span>Team membership</span>
                  <b>{session.isOwner ? "Allowed" : "Owner only"}</b>
                </div>
              </div>
            </section>
            <section aria-label="Team">
              <h2>Team</h2>
              <p>
                Every member signs in individually. Access to this channel never grants access to
                TNGO or to another channel.
              </p>
              {session.isOwner ? (
                <Link className="studioButton" href="/studio/channel-access">
                  Manage channel access
                </Link>
              ) : (
                <p className="studioNotice">
                  <b>Ask TNGO Operations to add or change a channel member.</b> Never share a Studio
                  sign-in.
                </p>
              )}
            </section>
            {session.isOwner && selectedAccess && selectedChannelType === "manufacturer" && (
              <ZinZanAccess
                key={selectedAccess.id}
                slug={selectedSlug}
                initialEnabled={zinzan}
                changed={(enabled) =>
                  setSession(
                    (current) =>
                      current && {
                        ...current,
                        channels: current.channels.map((channel) =>
                          channel.id === selectedAccess.id
                            ? { ...channel, zinzanEnabled: enabled ? 1 : 0 }
                            : channel,
                        ),
                      },
                  )
                }
              />
            )}
          </>
        );
      case "analytics":
        return <ChannelViewTotals key={selectedSlug} slug={selectedSlug} />;
      case "zinzan":
        return (
          <p className="tv-empty">Zin.Zan product tagging for this channel is not ready yet.</p>
        );
      default:
        return null;
    }
  };

  return (
    <StudioFrame
      kind={kind}
      tabs={tabs}
      channelName={channelName}
      tool={{
        body: (
          <>
            {alerts}
            {renderAreaBody()}
          </>
        ),
      }}
    />
  );
}
