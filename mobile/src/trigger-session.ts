import {
  authorizationCode,
  authFailure,
  AuthUnavailable,
  discover,
  issuerKeys,
  verifyTokens,
  type Discovery,
  type Session,
  type TokenResponse,
} from "./trigger-oidc.ts";
import { TRIGGER_REDIRECT_URI, type TriggerConfig } from "./trigger-config.ts";
export type AuthState = {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  cleanupIncomplete?: boolean;
};
export type TriggerDependencies = {
  send: typeof fetch;
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  wipe: () => Promise<void>;
  clearAccount: (userId: string) => Promise<void>;
  readLogoutDecision?: () => Promise<boolean>;
  writeLogoutDecision?: (pending: boolean) => Promise<void>;
  authorize: (
    config: TriggerConfig,
    discovery: Discovery,
    signup: boolean,
  ) => Promise<{ url: string; state: string; nonce: string; codeVerifier: string } | null>;
  now?: () => number;
};
/** Tokens and pending PKCE material never enter React state, logs or ordinary disk storage. */
export function createTriggerSession(config: TriggerConfig | null, deps: TriggerDependencies) {
  let state: AuthState = { isLoaded: false, isSignedIn: false, userId: null };
  let session: Session | null = null;
  let pendingCleanup: Session | null = null;
  // Saved on this device, but the issuer could not be reached yet to verify it.
  let unverified: Session | null = null;
  let generation = 0;
  let initialized: Promise<void> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const listeners = new Set<() => void>();
  const now = deps.now ?? Date.now;
  const publish = (value: Session | null, loaded = true) => {
    session = value;
    state = { isLoaded: loaded, isSignedIn: !!value, userId: value?.userId ?? null };
    listeners.forEach((listener) => listener());
  };
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  };
  const check = (version: number) => {
    if (version !== generation) throw authFailure();
  };
  /** Tells "no connection" apart from "refused", so only a refusal ends a session. */
  const send: typeof fetch = async (input, init) => {
    const response = await deps.send(input, init).catch(() => {
      throw new AuthUnavailable("Sign-in is temporarily unavailable.");
    });
    if (response.status >= 500 || response.status === 429)
      throw new AuthUnavailable("Sign-in is temporarily unavailable.");
    return response;
  };
  const tokenRequest = async (
    discovery: Discovery,
    fields: Record<string, string>,
  ): Promise<TokenResponse> => {
    const response = await send(discovery.tokenEndpoint, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ client_id: config!.clientId, ...fields }).toString(),
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
      throw authFailure();
    const body = await response.json();
    if (
      !body ||
      typeof body.access_token !== "string" ||
      typeof body.token_type !== "string" ||
      (body.id_token !== undefined && typeof body.id_token !== "string") ||
      (body.refresh_token !== undefined && typeof body.refresh_token !== "string")
    )
      throw authFailure();
    return {
      accessToken: body.access_token,
      refreshToken: body.refresh_token,
      idToken: body.id_token,
      tokenType: body.token_type,
      expiresIn: body.expires_in,
    };
  };
  const persist = async (value: Session, version: number) => {
    check(version);
    await deps.write(JSON.stringify(value));
    await deps.writeLogoutDecision?.(false).catch(() => {});
    check(version);
    unverified = null;
    publish(value);
  };
  const refresh = async (old: Session, version: number) => {
    if (!config || !old.refreshToken) throw authFailure();
    const discovery = await discover(config, send);
    // Fetched first: once the refresh token is exchanged, nothing else may fail for lack of signal.
    const keys = await issuerKeys(discovery, send);
    check(version);
    const tokens = await tokenRequest(discovery, {
      grant_type: "refresh_token",
      refresh_token: old.refreshToken,
    });
    const next = await verifyTokens(
      config,
      discovery,
      { ...tokens, refreshToken: tokens.refreshToken ?? old.refreshToken },
      send,
      { userId: old.userId, nonce: old.nonce, keys },
      now(),
    );
    pendingCleanup = next;
    await persist(next, version);
    pendingCleanup = null;
    return next.accessToken;
  };
  const cleanup = async (old: Session | null, options?: { offlineOnly?: boolean }) => {
    // Revocation failure must not prevent local key/token removal; retain only an in-memory retry.
    const tasks: Promise<unknown>[] = [deps.wipe()];
    if (old) {
      tasks.push(deps.clearAccount(old.userId));
      if (!options?.offlineOnly) {
        tasks.push(
          (async () => {
            if (!config) throw authFailure();
            const discovery = await discover(config, deps.send);
            const revocations = await Promise.allSettled(
              [
                [old.refreshToken, "refresh_token"],
                [old.accessToken, "access_token"],
              ]
                .filter(([token]) => !!token)
                .map(async ([token, hint]) => {
                  const response = await deps.send(discovery.revocationEndpoint, {
                    method: "POST",
                    credentials: "omit",
                    redirect: "error",
                    cache: "no-store",
                    signal: AbortSignal.timeout(15000),
                    headers: { "Content-Type": "application/x-www-form-urlencoded" },
                    body: new URLSearchParams({
                      token: token!,
                      token_type_hint: hint!,
                      client_id: config.clientId,
                    }).toString(),
                  });
                  if (!response.ok) throw authFailure();
                }),
            );
            if (revocations.some((result) => result.status === "rejected")) throw authFailure();
          })(),
        );
      }
    }
    const results = await Promise.allSettled(tasks);
    const failed = results.some((result) => result.status === "rejected");
    if (!failed) {
      await deps.writeLogoutDecision?.(false).catch(() => {});
      pendingCleanup = null;
    }
    state = { ...state, cleanupIncomplete: failed };
    listeners.forEach((listener) => listener());
    if (failed) throw new Error("Sign-out cleanup incomplete. Try again.");
  };
  const parseSaved = (raw: string | null): Session | null => {
    if (!raw || !config) return null;
    const old = JSON.parse(raw) as Session;
    if (
      typeof old.nonce !== "string" ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(old.nonce) ||
      old.issuer !== config.issuer ||
      old.clientId !== config.clientId ||
      typeof old.userId !== "string" ||
      !/^trigger:[A-Za-z0-9_-]{1,180}$/.test(old.userId) ||
      typeof old.refreshToken !== "string" ||
      !/^[A-Za-z0-9_-]{32,2048}$/.test(old.refreshToken)
    )
      throw authFailure();
    return old;
  };
  const initialize = () =>
    (initialized ??= serial(async () => {
      const version = generation;
      if (!config) {
        publish(null);
        return;
      }
      let saved: Session | null = null;
      try {
        const logoutPending = (await deps.readLogoutDecision?.().catch(() => false)) === true;
        const raw = await deps.read();
        check(version);
        if (logoutPending) {
          // A prior explicit sign-out did not finish cleanup: fail closed and never silently restore.
          let prior: Session | null = null;
          try {
            prior = parseSaved(raw);
          } catch {
            prior = null;
          }
          pendingCleanup = pendingCleanup ?? prior;
          publish(null);
          await cleanup(pendingCleanup).catch(() => {});
          return;
        }
        if (!raw) {
          publish(null);
          return;
        }
        saved = parseSaved(raw);
        if (!saved) {
          publish(null);
          return;
        }
        // A persisted flag/userId is never sufficient authentication: restore through a verified refresh.
        await refresh(saved, version);
      } catch (error) {
        if (version === generation && saved && error instanceof AuthUnavailable) {
          // No connection at start-up: stay signed out, keep the session, and verify it next time.
          unverified = saved;
          initialized = undefined;
          publish(null);
        } else if (version === generation) {
          // Definitive refusal on cold start: clean up the validated prior account before allowing another sign-in.
          pendingCleanup = pendingCleanup ?? saved;
          publish(null);
          await cleanup(pendingCleanup).catch(() => {});
        }
      } finally {
        if (version === generation && !state.isLoaded) publish(null);
      }
    }));
  const start = async (signup: boolean, consent?: { commsTermsAccepted: boolean }) => {
    if (signup && consent?.commsTermsAccepted !== true)
      throw new Error("Consent is required to create an account.");
    if (!config) throw new Error("Sign-in is unavailable right now. Update the app and try again.");
    const version = generation;
    const signedIn = !!session;
    await initialize();
    check(version);
    // The saved session was verified just now, so there is nothing to sign in to.
    if (!signedIn && session) return true;
    return serial(async () => {
      check(version);
      if (pendingCleanup || session || state.cleanupIncomplete)
        throw new Error("Sign out before switching accounts.");
      try {
        const discovery = await discover(config, deps.send);
        check(version);
        const result = await deps.authorize(config, discovery, signup);
        check(version);
        if (!result) return false;
        if (
          !result.state ||
          !result.nonce ||
          !/^[A-Za-z0-9._~-]{43,128}$/.test(result.codeVerifier)
        )
          throw authFailure();
        const code = authorizationCode(result.url, result.state, config.issuer);
        const tokens = await tokenRequest(discovery, {
          grant_type: "authorization_code",
          code,
          code_verifier: result.codeVerifier,
          redirect_uri: TRIGGER_REDIRECT_URI,
        });
        const next = await verifyTokens(
          config,
          discovery,
          tokens,
          deps.send,
          { nonce: result.nonce, requireIdToken: true },
          now(),
        );
        // Keep issued credentials available for cleanup if persistence fails or sign-out wins the race.
        pendingCleanup = next;
        await persist(next, version);
        pendingCleanup = null;
        return true;
      } catch {
        if (pendingCleanup) await cleanup(pendingCleanup).catch(() => {});
        throw authFailure();
      }
    });
  };
  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    initialize,
    signIn: () => start(false),
    signUp: (consent: { commsTermsAccepted: boolean }) => start(true, consent),
    async getToken() {
      const version = generation;
      await initialize();
      check(version);
      return serial(async () => {
        check(version);
        if (!session) return null;
        if (session.expiresAt > now() + 60000) return session.accessToken;
        try {
          return await refresh(session, version);
        } catch (error) {
          if (error instanceof AuthUnavailable) {
            if (session.expiresAt > now()) return session.accessToken;
            throw error;
          }
          if (version === generation) {
            pendingCleanup = pendingCleanup ?? session;
            publish(null);
            await cleanup(pendingCleanup).catch(() => {});
          }
          throw authFailure();
        }
      });
    },
    signOut() {
      generation++;
      pendingCleanup = session ?? pendingCleanup ?? unverified;
      unverified = null;
      publish(null);
      return serial(async () => {
        await deps.writeLogoutDecision?.(true).catch(() => {});
        await cleanup(pendingCleanup);
      });
    },
    /** Local-only offline recovery: wipes tokens and local account data on this device without waiting for issuer revocation. */
    forgetDeviceOffline() {
      generation++;
      pendingCleanup = session ?? pendingCleanup ?? unverified;
      unverified = null;
      publish(null);
      return serial(async () => {
        await deps.writeLogoutDecision?.(true).catch(() => {});
        await cleanup(pendingCleanup, { offlineOnly: true });
      });
    },
  };
}
