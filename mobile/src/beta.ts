import { AppError } from './contracts.ts';
import { TEST_SITE } from './runtime.ts';
export const betaRoles = ['viewer', 'brand', 'creator', 'instructor', 'owner', 'platform_owner', 'staff'] as const;
export type BetaAccess = { gate: boolean; accepted: boolean; role: typeof betaRoles[number] | null; next: string | null };
const onboarding = ['/social/onboarding', '/brand-studio', '/creators/onboarding', '/academy/teach', '/studio'];
/** Only an authenticated server response can establish membership or role. */
export function parseBetaAccess(value: unknown): BetaAccess {
  if (!value || typeof value !== 'object') throw new AppError('INVALID_RESPONSE');
  const data = value as Record<string, unknown>;
  const gate = data.gate === 'on' ? true : data.gate === 'off' ? false : data.gate;
  if (typeof gate !== 'boolean' || typeof data.accepted !== 'boolean' ||
      (data.role !== null && !betaRoles.includes(data.role as typeof betaRoles[number])) ||
      (data.next !== null && !onboarding.includes(data.next as string))) throw new AppError('INVALID_RESPONSE');
  return { gate, accepted: data.accepted, role: data.role as BetaAccess['role'], next: data.next as BetaAccess['next'] };
}
/** Tokens stay in fragments, never in navigation params, storage, analytics or role inputs. */
export function invitationWebURL(value: string): string | null {
  if (value.length > 2048 || /[\\\s]/.test(value)) return null;
  try {
    const url = new URL(value);
    const native = url.protocol === 'tngo-preview:' && url.hostname === 'beta' && url.pathname === '/invite';
    const web = ['https://tngo.tv', TEST_SITE].includes(url.origin) && url.pathname === '/beta/invite';
    if ((!native && !web) || url.username || url.password || url.port || url.search) return null;
    const match = /^#invite=([A-Za-z0-9_-]{43})$/.exec(url.hash);
    return match ? `${TEST_SITE}/beta/invite#invite=${match[1]}` : null;
  } catch { return null; }
}
