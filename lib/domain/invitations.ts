export const invitationRoles = ["viewer", "brand", "creator", "instructor"] as const;
export type InvitationRole = (typeof invitationRoles)[number];
export const invitationRoleLabels: Record<InvitationRole, string> = {
  viewer: "Viewer",
  brand: "Brand",
  creator: "Creator",
  instructor: "Instructor",
};
export function invitationRole(value: unknown): InvitationRole | null {
  return invitationRoles.includes(value as InvitationRole) ? (value as InvitationRole) : null;
}
export function invitationEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null;
}
export const invitationOnboarding: Record<InvitationRole, string> = {
  viewer: "/welcome",
  brand: "/channel-studio",
  creator: "/creators/onboarding",
  instructor: "/academy/teach/onboarding",
};
export const invitationTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export function randomInvitationToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}
