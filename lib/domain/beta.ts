export const betaRoles = ['viewer', 'brand', 'creator', 'instructor'] as const;
export type BetaRole = typeof betaRoles[number];
export const betaRoleLabels: Record<BetaRole, string> = { viewer: 'Viewer', brand: 'Brand', creator: 'Creator', instructor: 'Instructor' };
export function betaRole(value: unknown): BetaRole | null {
  return betaRoles.includes(value as BetaRole) ? value as BetaRole : null;
}
export function betaEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : null;
}
export const betaGateEnabled = (value?: string) => value !== 'off';
export const betaOnboarding: Record<BetaRole, string> = {
  viewer: '/social/onboarding', brand: '/brand-studio', creator: '/creators/onboarding', instructor: '/academy/teach/onboarding',
};
export const betaTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export function randomInvitationToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/g, '');
}
