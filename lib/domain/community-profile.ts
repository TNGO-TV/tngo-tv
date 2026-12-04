export const COMMUNITY_INTERESTS = [
  { id: "sport-shooting", label: "Shooting sports" },
  { id: "precision", label: "Precision shooting" },
  { id: "clay-target", label: "Clay target sports" },
  { id: "hunting", label: "Hunting & conservation" },
  { id: "collecting", label: "History & collecting" },
  { id: "craftsmanship", label: "Design & craftsmanship" },
  { id: "training", label: "Responsible ownership & training" },
] as const;
import { CONTENT_LIMITS, characterCount } from "./content-limits";
export type CommunityProfile = { displayName: string; bio: string; interests: string[]; version: number };
export class CommunityProfileError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
export function validateCommunityProfile(input: unknown): CommunityProfile {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new CommunityProfileError("PROFILE_INVALID", "Enter your profile details.");
  const data = input as Record<string, unknown>;
  if (Object.keys(data).some(key => !["displayName", "bio", "interests", "version"].includes(key))) throw new CommunityProfileError("PROFILE_INVALID", "Only profile details can be changed here.");
  if (typeof data.displayName !== "string" || typeof data.bio !== "string" || !Array.isArray(data.interests)) throw new CommunityProfileError("PROFILE_INVALID", "Check your profile details.");
  const displayName = data.displayName.trim(), bio = data.bio.trim();
  const name = CONTENT_LIMITS.displayName, about = CONTENT_LIMITS.bio;
  if (characterCount(displayName) < name.min || characterCount(displayName) > name.max || /[\p{Cc}\p{Cf}]/u.test(displayName)) throw new CommunityProfileError("PROFILE_INVALID", `Use a display name of ${name.min}–${name.max} characters.`);
  if (characterCount(bio) > about.max || /[\p{Cf}]/u.test(bio)) throw new CommunityProfileError("PROFILE_INVALID", `Keep your bio within ${about.max} characters.`);
  const allowed = new Set<string>(COMMUNITY_INTERESTS.map(item => item.id));
  if (data.interests.length > 5 || data.interests.some(value => typeof value !== "string" || !allowed.has(value)) || new Set(data.interests).size !== data.interests.length) throw new CommunityProfileError("PROFILE_INVALID", "Choose up to five different interests.");
  if (!Number.isSafeInteger(data.version) || (data.version as number) < 0) throw new CommunityProfileError("PROFILE_INVALID", "Reload your profile before saving.");
  return { displayName, bio, interests: data.interests as string[], version: data.version as number };
}
