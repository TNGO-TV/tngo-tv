"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeNewsletterEmail } from "../../lib/domain/newsletter-preferences";
import "./newsletter-preferences.css";

type Preference = {
  email: string;
  version: number;
  subscribed: boolean;
  updatedAt: string | null;
  preferenceScope: string;
};
type PreferenceBody = {
  subscribed: boolean;
  consentConfirmed: boolean;
  preferenceScope: string;
  expectedVersion: number;
};
type Attempt = {
  key: string;
  body: PreferenceBody;
  resolution: "uncertain" | "accepted" | "rejected";
};
type RequestState = {
  phase: "load" | "save" | "verify";
  controller: AbortController;
  timer: ReturnType<typeof setTimeout> | null;
};
class PreferenceError extends Error {}
const endpoint = "/api/v1/newsletter-preferences";
function readPreference(value: unknown, expectedEmail: string): Preference | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (
    normalizeNewsletterEmail(item.email) !== expectedEmail ||
    typeof item.subscribed !== "boolean" ||
    !Number.isSafeInteger(item.version) ||
    Number(item.version) < 0 ||
    typeof item.preferenceScope !== "string" ||
    !/^[a-f0-9]{64}$/.test(item.preferenceScope) ||
    !(
      item.updatedAt === null ||
      (typeof item.updatedAt === "string" &&
        /^\d{4}-\d{2}-\d{2}T/.test(item.updatedAt) &&
        Number.isFinite(Date.parse(item.updatedAt)))
    )
  )
    return null;
  return {
    email: expectedEmail,
    version: item.version as number,
    subscribed: item.subscribed,
    updatedAt: item.updatedAt as string | null,
    preferenceScope: item.preferenceScope,
  };
}

export function NewsletterPreferences({
  accountId,
  email,
  sessionId,
}: {
  accountId: string;
  email: string;
  sessionId: string;
}) {
  const normalized = normalizeNewsletterEmail(email);
  if (!accountId || !sessionId || !normalized) return null;
  return (
    <NewsletterPreferenceForm key={`${accountId}:${normalized}:${sessionId}`} email={normalized} />
  );
}

function NewsletterPreferenceForm({ email }: { email: string }) {
  const [preference, setPreference] = useState<Preference | null>(null);
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState<RequestState["phase"] | null>("load");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = useRef<RequestState | null>(null);
  const attemptRef = useRef<Attempt | null>(null);

  const begin = useCallback((phase: RequestState["phase"]) => {
    if (current.current) return null;
    const operation: RequestState = { phase, controller: new AbortController(), timer: null };
    current.current = operation;
    setBusy(phase);
    setError("");
    setNotice("");
    operation.timer = setTimeout(() => {
      if (current.current !== operation) return;
      current.current = null;
      operation.controller.abort();
      setBusy(null);
      setError(
        operation.phase === "save"
          ? "The save timed out and its result is unconfirmed. Retry the same request."
          : "Your current preference could not be checked in time. Refresh your preference to try again.",
      );
    }, 15000);
    return operation;
  }, []);
  const finish = useCallback((operation: RequestState) => {
    if (operation.timer !== null) clearTimeout(operation.timer);
    if (current.current === operation) {
      current.current = null;
      setBusy(null);
    }
  }, []);
  const readCurrent = useCallback(
    async (operation: RequestState) => {
      const response = await fetch(endpoint, {
        cache: "no-store",
        redirect: "error",
        signal: operation.controller.signal,
        headers: { accept: "application/json" },
      });
      const value = readPreference(await response.json().catch(() => null), email);
      if (current.current !== operation) return null;
      if (response.status === 401 || response.status === 403)
        throw new PreferenceError(
          "Sign in with your verified account to manage email preferences.",
        );
      if (!response.ok || !value)
        throw new PreferenceError(
          "Your current preference could not be loaded safely. Refresh your preference to try again.",
        );
      return value;
    },
    [email],
  );
  const reconcile = useCallback((value: Preference, attempt: Attempt | null) => {
    setPreference(value);
    setConsent(false);
    if (attempt?.resolution === "accepted") {
      setNotice(
        value.subscribed === attempt.body.subscribed
          ? "Your current email preference has been confirmed."
          : "Your current preference differs from that request. The latest saved preference is shown below.",
      );
      attemptRef.current = null;
      setPending(null);
    } else if (attempt?.resolution === "rejected") {
      attemptRef.current = null;
      setPending(null);
    }
  }, []);
  const load = useCallback(async () => {
    const operation = begin("load");
    if (!operation) return;
    setPreference(null);
    setConsent(false);
    try {
      const value = await readCurrent(operation);
      if (value) reconcile(value, attemptRef.current);
    } catch (reason) {
      if (current.current === operation)
        setError(
          reason instanceof PreferenceError
            ? reason.message
            : "Your current preference is unavailable. Refresh your preference to try again.",
        );
    } finally {
      finish(operation);
    }
  }, [begin, finish, readCurrent, reconcile]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      const operation = current.current;
      current.current = null;
      attemptRef.current = null;
      if (operation) {
        operation.controller.abort();
        if (operation.timer !== null) clearTimeout(operation.timer);
      }
    };
  }, [load]);

  const save = async (subscribed?: boolean) => {
    if (busy || (pending && pending.resolution !== "uncertain")) return;
    let attempt = attemptRef.current;
    if (!attempt) {
      if (
        !preference ||
        typeof subscribed !== "boolean" ||
        subscribed === preference.subscribed ||
        (subscribed && !consent)
      )
        return;
      attempt = {
        key: crypto.randomUUID(),
        body: {
          subscribed,
          consentConfirmed: subscribed && consent,
          preferenceScope: preference.preferenceScope,
          expectedVersion: preference.version,
        },
        resolution: "uncertain",
      };
    }
    const operation = begin("save");
    if (!operation) return;
    attemptRef.current = attempt;
    setPending(attempt);
    setPreference(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: operation.controller.signal,
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "idempotency-key": attempt.key,
        },
        body: JSON.stringify(attempt.body),
      });
      if (current.current !== operation) return;
      if (response.status >= 400 && response.status < 500) {
        const rejected: Attempt = { ...attempt, resolution: "rejected" };
        attemptRef.current = rejected;
        setPending(rejected);
        setConsent(false);
        throw new PreferenceError(
          response.status === 409
            ? "The account or preference changed. Refresh your preference before making a new choice."
            : response.status === 401 || response.status === 403
              ? "Account access could not be confirmed. Sign in with your verified account, then refresh your preference."
              : "This preference request was not accepted. Refresh your preference and make your choice again.",
        );
      }
      if (!response.ok)
        throw new PreferenceError(
          "The save result is unconfirmed. Retry the same request to check it safely.",
        );
      // A replay receipt describes the original request, not necessarily today's
      // preference. Only a new authenticated GET may update the displayed state.
      const accepted: Attempt = { ...attempt, resolution: "accepted" };
      attemptRef.current = accepted;
      setPending(accepted);
      operation.phase = "verify";
      setBusy("verify");
      const value = await readCurrent(operation);
      if (value) reconcile(value, accepted);
    } catch (reason) {
      if (current.current === operation)
        setError(
          reason instanceof PreferenceError
            ? reason.message
            : operation.phase === "save"
              ? "The save result is unconfirmed. Retry the same request to check it safely."
              : "The request was received, but your current preference could not be checked. Refresh your preference.",
        );
    } finally {
      finish(operation);
    }
  };
  return (
    <section className="accountNewsletter" aria-labelledby="newsletter-heading">
      <div>
        <h3 id="newsletter-heading">Email updates</h3>
        <p>Manage TNGo newsletter updates for your verified email.</p>
        <p className="newsletterEmail ph-mask">{email}</p>
      </div>
      {busy && (
        <p role="status">
          {busy === "load"
            ? "Checking your email preference…"
            : busy === "save"
              ? "Saving your preference…"
              : "Checking the latest saved preference…"}
        </p>
      )}
      {preference && (
        <p className="newsletterCurrent" role="status">
          Current preference:{" "}
          <strong>{preference.subscribed ? "Subscribed" : "Unsubscribed"}</strong>
        </p>
      )}
      {error && (
        <p className="newsletterNotice" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="newsletterNotice" role="status">
          {notice}
        </p>
      )}
      {pending?.resolution === "uncertain" && (
        <p>
          Your previous request is still unconfirmed. Retry that same request before making another
          choice.
        </p>
      )}
      {preference && !pending && (
        <>
          {!preference.subscribed && (
            <label className="newsletterConsent">
              <input
                type="checkbox"
                checked={consent}
                disabled={Boolean(busy)}
                onChange={(event) => setConsent(event.target.checked)}
              />
              <span>
                I agree to receive TNGo newsletter email updates. I can unsubscribe at any time.
              </span>
            </label>
          )}
          <button
            type="button"
            className={preference.subscribed ? "accountSecondary" : "accountPrimary"}
            disabled={Boolean(busy || (!preference.subscribed && !consent))}
            onClick={() => void save(!preference.subscribed)}
          >
            {preference.subscribed ? "Unsubscribe" : "Subscribe to updates"}
          </button>
        </>
      )}
      <div className="newsletterActions">
        {pending?.resolution === "uncertain" && (
          <button
            type="button"
            className="accountSecondary"
            disabled={Boolean(busy)}
            onClick={() => void save()}
          >
            Retry same request
          </button>
        )}
        <button
          type="button"
          className="accountSecondary"
          disabled={Boolean(busy)}
          onClick={() => void load()}
        >
          Refresh preference
        </button>
      </div>
    </section>
  );
}
