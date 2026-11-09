import { SITE } from './runtime.ts';
/** Tokens stay in fragments, never in navigation params, storage, analytics or role inputs. */
export function invitationWebURL(value: string): string | null {
  if (value.length > 2048 || /[\\\s]/.test(value)) return null;
  try {
    const url = new URL(value);
    // Retain links already issued to earlier internal builds while registering
    // only the final tngo scheme in new installs.
    const native = ['tngo:', 'tngo-preview:'].includes(url.protocol) && url.hostname === 'invite' && (url.pathname === '' || url.pathname === '/');
    const web = url.origin === SITE && url.pathname === '/invite';
    if ((!native && !web) || url.username || url.password || url.port || url.search) return null;
    const match = /^#invite=([A-Za-z0-9_-]{43})$/.exec(url.hash);
    return match ? `${SITE}/invite#invite=${match[1]}` : null;
  } catch { return null; }
}
