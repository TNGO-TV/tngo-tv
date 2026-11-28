import { academyChannels } from "./academy-layout";

export const instructorOnboardingSteps = [
  { slug: "account", name: "Account" },
  { slug: "profile", name: "Profile" },
  { slug: "channel", name: "Channel" },
  { slug: "payouts", name: "Payouts" },
  { slug: "review", name: "Review" },
] as const;
export type InstructorOnboardingStep = (typeof instructorOnboardingSteps)[number]["slug"];
export function onboardingStep(slug: string) {
  return instructorOnboardingSteps.find((step) => step.slug === slug) ?? null;
}

export class InstructorApplicationError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

const channelSlugs = new Set<string>(academyChannels.map((channel) => channel.slug));
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function required(field: string, value: unknown, max: number, min = 1) {
  const result = text(value);
  if (result.length < min) throw new InstructorApplicationError(field, `${field} is required.`);
  if (result.length > max) throw new InstructorApplicationError(field, `${field} is too long.`);
  return result;
}
function optional(field: string, value: unknown, max: number) {
  const result = text(value);
  if (result.length > max) throw new InstructorApplicationError(field, `${field} is too long.`);
  return result;
}
export function normalizeLinks(field: string, value: unknown, maxLinks = 8) {
  const raw = Array.isArray(value) ? value.map(text) : text(value).split(/[\s,]+/);
  const links = raw.filter(Boolean);
  if (links.length > maxLinks)
    throw new InstructorApplicationError(field, `Too many ${field} links.`);
  return links.map((link) => {
    let url: URL;
    try {
      url = new URL(link);
    } catch {
      throw new InstructorApplicationError(field, `${field} must be a web address.`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new InstructorApplicationError(field, `${field} must be a web address.`);
    if (link.length > 500) throw new InstructorApplicationError(field, `${field} is too long.`);
    return url.toString();
  });
}
export function normalizeChannels(value: unknown) {
  const raw = Array.isArray(value)
    ? value.map(text)
    : text(value)
        .split(",")
        .map((s) => s.trim());
  const channels = [...new Set(raw.filter(Boolean))];
  if (channels.length === 0)
    throw new InstructorApplicationError("channels", "Choose at least one channel.");
  for (const slug of channels)
    if (!channelSlugs.has(slug))
      throw new InstructorApplicationError("channels", "Unknown channel.");
  return academyChannels.map((c) => c.slug).filter((slug) => channels.includes(slug));
}

export type InstructorApplicationInput = {
  name: string;
  email: string;
  phone: string;
  country: string;
  channels: string[];
  experience: string;
  credentials: string;
  certificationLinks: string[];
  sampleVideoUrl: string;
  socialLinks: string[];
  agreed: true;
};

export function parseInstructorApplication(
  input: Record<string, unknown>,
): InstructorApplicationInput {
  const email = required("email", input.email, 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new InstructorApplicationError("email", "Enter a valid email.");
  const phone = required("phone", input.phone, 40, 5);
  if (!/^[+0-9 ()\-.]+$/.test(phone))
    throw new InstructorApplicationError("phone", "Enter a valid phone number.");
  const sample = normalizeLinks("sampleVideoUrl", input.sampleVideoUrl, 1);
  if (sample.length !== 1)
    throw new InstructorApplicationError("sampleVideoUrl", "Add a teaching video link.");
  if (input.agreed !== true && input.agreed !== "on" && input.agreed !== "true")
    throw new InstructorApplicationError("agreed", "Accept the instructor terms.");
  return {
    name: required("name", input.name, 160, 2),
    email,
    phone,
    country: required("country", input.country, 120, 2),
    channels: normalizeChannels(input.channels),
    experience: required("experience", input.experience, 4000, 10),
    credentials: optional("credentials", input.credentials, 4000),
    certificationLinks: normalizeLinks("certificationLinks", input.certificationLinks),
    sampleVideoUrl: sample[0],
    socialLinks: normalizeLinks("socialLinks", input.socialLinks),
    agreed: true,
  };
}

export type InstructorOnboardingInput = {
  displayName: string;
  bio: string;
  location: string;
  channel: string;
  courseTitle: string;
  courseOutline: string;
  modules: string[];
  payoutCountry: string;
  payoutAccountHolder: string;
};

export function parseInstructorOnboarding(
  input: Record<string, unknown>,
): InstructorOnboardingInput {
  const channel = normalizeChannels([input.channel]);
  const modules = (
    Array.isArray(input.modules)
      ? input.modules.map(text)
      : text(input.modules)
          .split("\n")
          .map((s) => s.trim())
  ).filter(Boolean);
  if (modules.length > 30) throw new InstructorApplicationError("modules", "Too many modules.");
  for (const title of modules)
    if (title.length > 200)
      throw new InstructorApplicationError("modules", "A module title is too long.");
  return {
    displayName: required("displayName", input.displayName, 160, 2),
    bio: required("bio", input.bio, 4000, 10),
    location: optional("location", input.location, 160),
    channel: channel[0],
    courseTitle: required("courseTitle", input.courseTitle, 160, 3),
    courseOutline: required("courseOutline", input.courseOutline, 8000, 10),
    modules,
    payoutCountry: optional("payoutCountry", input.payoutCountry, 120),
    payoutAccountHolder: optional("payoutAccountHolder", input.payoutAccountHolder, 160),
  };
}

export const certificationFileTypes = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const certificationFileMaxBytes = 10 * 1024 * 1024;
export const certificationFileMaxCount = 5;
