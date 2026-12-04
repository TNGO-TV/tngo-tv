export type UploadSummary = {
  id: string;
  channelId: string;
  targetMediaId?: string | null;
  intakeSource?: string;
  assetId: string;
  manufacturerName: string;
  channelName?: string;
  channelVerification?: string;
  title: string;
  contentCategory: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  clientFingerprintSha256: string;
  uploadedBytes: number;
  partSize: number;
  totalParts: number;
  uploadedParts: number | Array<{ partNumber: number }>;
  status: string;
  failureCode?: string | null;
  archiveVerificationStatus?: string;
  archiveVerifiedAt?: string | null;
  rightsConfirmed?: number;
  rightsOwner?: string;
  musicRightsStatus?: string;
  publicReleaseConfirmed?: number;
  commercialDisclosure?: string;
  rightsDeclarationVersion?: number;
  assetStatus?: string;
  providerAssetId?: string | null;
  streamAccessPolicy?: string;
  processingJobId?: string | null;
  processingStatus?: string | null;
  processingProvider?: string | null;
  processingErrorCode?: string | null;
  directStream?: number;
  attachedMediaId?: string | null;
  attachedMediaTitle?: string | null;
  attachedInclusionStatus?: string | null;
  attachedReleaseStatus?: string | null;
  attachedReleaseVersion?: number | null;
  expiresAt?: string;
  createdAt?: string;
};

export type OfficialMediaCandidate = {
  id: string;
  channelId: string;
  title: string;
  collection: string;
  mimeType: string;
  byteSize: number | null;
  archiveAssetId: string | null;
  inclusionStatus: string;
  releaseStatus: string;
  releaseVersion: number;
};

export type UploadDetail = UploadSummary & {
  uploadedParts: Array<{ partNumber: number; byteSize: number; sha256: string }>;
};

export type RightsDraft = {
  rightsOwner: string;
  rightsConfirmed: boolean;
  musicRightsStatus: string;
  publicReleaseConfirmed: boolean;
  commercialDisclosure: string;
};

export const categories = [
  ["product_overview", "Product overview"],
  ["setup", "Setup and familiarisation"],
  ["cleaning", "Cleaning"],
  ["maintenance", "Maintenance"],
  ["safety_101", "Firearms 101 / Safety"],
  ["promotion", "Promotion"],
  ["event", "Event"],
  ["behind_the_scenes", "Behind the scenes"],
];

export function display(value: string) {
  return value.replaceAll("_", " ");
}

export function formatBytes(value: number) {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${value} bytes`;
}

export function inferredMimeType(file: File) {
  if (file.type) return file.type;
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "mov") return "video/quicktime";
  if (extension === "m4v") return "video/x-m4v";
  if (extension === "webm") return "video/webm";
  if (extension === "mkv") return "video/x-matroska";
  return "video/mp4";
}

export async function errorMessage(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as { error?: string; message?: string };
    return { code: payload.error ?? "", message: payload.message ?? fallback };
  } catch {
    return { code: "", message: fallback };
  }
}

export async function fileResumeFingerprint(file: File) {
  const sampleSize = Math.min(1024 * 1024, file.size);
  const offsets = Array.from(
    new Set([
      0,
      Math.max(0, Math.floor((file.size - sampleSize) / 2)),
      Math.max(0, file.size - sampleSize),
    ]),
  );
  const chunks = await Promise.all(
    offsets.map(
      async (offset) => new Uint8Array(await file.slice(offset, offset + sampleSize).arrayBuffer()),
    ),
  );
  const metadata = new TextEncoder().encode(`${file.size}:${offsets.join(",")}:`);
  const hashInput = new Uint8Array(
    metadata.byteLength + chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
  );
  hashInput.set(metadata, 0);
  let cursor = metadata.byteLength;
  for (const chunk of chunks) {
    hashInput.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", hashInput));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function requestFingerprint(payload: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload)),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
