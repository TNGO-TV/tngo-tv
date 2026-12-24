export type BroadcastStatus =
  | "draft"
  | "awaiting_source"
  | "prepared"
  | "armed"
  | "forwarding"
  | "stop_pending"
  | "stopped"
  | "error";
export type BroadcastAction = "prepare" | "arm" | "start" | "stop" | "reconcile";

const transitions: Record<BroadcastStatus, Partial<Record<BroadcastAction, BroadcastStatus>>> = {
  draft: { prepare: "awaiting_source" },
  awaiting_source: { reconcile: "prepared", stop: "stop_pending" },
  prepared: { arm: "armed", stop: "stop_pending" },
  armed: { start: "forwarding", stop: "stop_pending" },
  forwarding: { stop: "stop_pending" },
  stop_pending: { reconcile: "stopped" },
  stopped: {},
  error: { stop: "stop_pending", reconcile: "prepared" },
};

export function nextBroadcastStatus(input: {
  status: BroadcastStatus;
  action: BroadcastAction;
  sourceType: "live_encoder" | "prerecorded_programme";
  playoutReady: boolean;
  destinationCount: number;
  policyAcknowledged: boolean;
}) {
  const next =
    input.status === "draft" && input.action === "prepare" && input.sourceType === "live_encoder"
      ? "prepared"
      : transitions[input.status]?.[input.action];
  if (!next) throw new Error("BROADCAST_TRANSITION_INVALID");
  if (
    (input.action === "arm" || input.action === "start") &&
    input.destinationCount > 0 &&
    !input.policyAcknowledged
  ) {
    throw new Error("BROADCAST_DESTINATION_POLICY_REQUIRED");
  }
  if (
    input.sourceType === "prerecorded_programme" &&
    (input.action === "arm" || input.action === "start") &&
    !input.playoutReady
  ) {
    throw new Error("BROADCAST_PLAYOUT_EXECUTOR_REQUIRED");
  }
  return next;
}

/**
 * Account-issued RTMPS ingest endpoints for each simulcast service. The stream key is always
 * entered separately; Instagram issues a fresh key (and sometimes host) for every Live Producer
 * session, X issues one per Media Studio Producer source.
 */
export const BROADCAST_INGEST: Record<
  string,
  { label: string; hosts: RegExp[]; paths: string[]; defaultUrl: string | null }
> = {
  youtube: {
    label: "YouTube",
    hosts: [/^[ab]\.rtmps\.youtube\.com$/],
    paths: ["/live2"],
    defaultUrl: "rtmps://a.rtmps.youtube.com:443/live2",
  },
  facebook: {
    label: "Facebook",
    hosts: [/^live-api-s\.facebook\.com$/],
    paths: ["/rtmp/", "/rtmp"],
    defaultUrl: "rtmps://live-api-s.facebook.com:443/rtmp/",
  },
  instagram: {
    label: "Instagram",
    hosts: [/^edgetee-upload-[a-z0-9-]{2,40}\.xx\.fbcdn\.net$/, /^live-upload\.instagram\.com$/],
    paths: ["/rtmp/", "/rtmp"],
    defaultUrl: null,
  },
  x: {
    label: "X",
    hosts: [/^[a-z]{2,4}\.pscp\.tv$/],
    paths: ["/x", "/x/"],
    defaultUrl: null,
  },
};

export const BROADCAST_PROVIDERS = Object.keys(BROADCAST_INGEST);

export function validateBroadcastDestination(provider: string, raw: string) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("BROADCAST_DESTINATION_URL_INVALID");
  }
  const ingest = BROADCAST_INGEST[provider];
  const hostname = url.hostname.toLowerCase();
  const youtubeBackup = provider === "youtube" && url.search === "?backup=1";
  // Services print RTMPS URLs with and without the explicit :443; both mean the same endpoint.
  if (url.protocol === "rtmps:" && url.port === "") url.port = "443";
  if (
    !ingest ||
    url.protocol !== "rtmps:" ||
    url.port !== "443" ||
    url.username ||
    url.password ||
    (url.search && !youtubeBackup) ||
    url.hash ||
    !ingest.hosts.some((pattern) => pattern.test(hostname)) ||
    !ingest.paths.includes(url.pathname)
  ) {
    throw new Error("BROADCAST_DESTINATION_URL_INVALID");
  }
  if (
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    /^127\.|^10\.|^192\.168\.|^169\.254\./.test(hostname)
  ) {
    throw new Error("BROADCAST_DESTINATION_URL_INVALID");
  }
  return url.toString();
}

export function formatBroadcastSchedule(value: string, locales?: Intl.LocalesArgument) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("BROADCAST_SCHEDULE_INVALID");
  return new Intl.DateTimeFormat(locales, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export function assertDestinationPolicy(
  provider: string,
  contentPolicy: string,
  acknowledged: boolean,
) {
  if (!acknowledged) throw new Error("BROADCAST_POLICY_ACKNOWLEDGEMENT_REQUIRED");
  if (provider === "youtube" && contentPolicy === "firearm_handling")
    throw new Error("YOUTUBE_FIREARM_LIVE_BLOCKED");
}

export function validateOfficialSocialProfile(provider: string, raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("TNGO_SOCIAL_URL_INVALID");
  }
  const rules: Record<string, { host: string; path: RegExp }> = {
    youtube: { host: "www.youtube.com", path: /^\/@[A-Za-z0-9._-]{2,100}$/ },
    instagram: { host: "www.instagram.com", path: /^\/[A-Za-z0-9._]{2,100}\/?$/ },
    facebook: { host: "www.facebook.com", path: /^\/[A-Za-z0-9.]{2,100}\/?$/ },
    x: { host: "x.com", path: /^\/[A-Za-z0-9_]{2,100}\/?$/ },
  };
  const rule = rules[provider];
  if (
    !rule ||
    url.protocol !== "https:" ||
    url.hostname.toLowerCase() !== rule.host ||
    !rule.path.test(url.pathname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("TNGO_SOCIAL_URL_INVALID");
  return url.toString();
}
