"use client";

// Prepared account flow. Do not mount until Central approves the shared contract,
// supplies verified presentations/receipt persistence and immutable policy links.
import { useRef, useState, type FormEvent } from "react";
import "./policy-acceptance.css";
import type {
  PolicyAction,
  PolicyIdentity,
  PolicyPresentationEnvelope,
  PolicyReceipt,
  PolicyReceiptEnvelope,
} from "../../lib/domain/policy-acceptance";

type DocumentKey = "terms" | "privacy" | "community" | "copyright";
type Action = PolicyAction;
export type PolicyDocument = PolicyIdentity<DocumentKey> & { title: string; action: Action };
export type PolicyPresentation = PolicyPresentationEnvelope & { documents: PolicyDocument[] };
export type PolicySubmission = {
  presentationId: string;
  idempotencyKey: string;
  items: Array<
    Pick<PolicyDocument, "documentKey" | "version" | "sha256" | "action"> & { confirmed: true }
  >;
};
type Receipt = PolicyReceipt<DocumentKey>;
export type PolicySaveResult = PolicyReceiptEnvelope & {
  receipts: Receipt[];
};
export class PolicySaveError extends Error {
  constructor(public code: "SESSION_REQUIRED" | "PRESENTATION_CHANGED" | "UNAVAILABLE") {
    super(code);
  }
}
type Props = {
  // Identity must come from the authenticated account boundary, not form input.
  accountUserId: string;
  presentation: PolicyPresentation;
  save: (submission: PolicySubmission) => Promise<unknown>;
  reload: () => void;
};

function validPresentation(p: PolicyPresentation, accountUserId: string) {
  return Boolean(
    accountUserId &&
    p &&
    p.accountUserId === accountUserId &&
    p.published === true &&
    typeof p.templateVersion === "string" &&
    p.templateVersion.trim().length > 0 &&
    typeof p.presentationId === "string" &&
    p.presentationId &&
    Array.isArray(p.documents) &&
    p.documents.length > 0 &&
    p.documents.length <= 4 &&
    new Set(p.documents.map((d) => d?.documentKey)).size === p.documents.length &&
    p.documents.every(
      (d) =>
        d &&
        ["terms", "privacy", "community", "copyright"].includes(d.documentKey) &&
        typeof d.version === "string" &&
        d.version.length > 0 &&
        d.version.length <= 100 &&
        typeof d.title === "string" &&
        d.title.length > 0 &&
        d.title.length <= 200 &&
        typeof d.sha256 === "string" &&
        /^[a-f0-9]{64}$/.test(d.sha256) &&
        (d.documentKey === "privacy" ? d.action === "acknowledge" : d.action === "assent"),
    ),
  );
}

function confirmedResult(value: unknown, p: PolicyPresentation): value is PolicySaveResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<PolicySaveResult>;
  if (
    result.accountUserId !== p.accountUserId ||
    result.presentationId !== p.presentationId ||
    result.templateVersion !== p.templateVersion ||
    !Array.isArray(result.receipts) ||
    result.receipts.length !== p.documents.length
  )
    return false;
  const receipts = result.receipts;
  return (
    new Set(receipts.map((r) => r?.id)).size === receipts.length &&
    p.documents.every((d) =>
      receipts.some(
        (r) =>
          r &&
          r.documentKey === d.documentKey &&
          r.version === d.version &&
          r.sha256 === d.sha256 &&
          r.action === d.action &&
          typeof r.id === "string" &&
          r.id.length > 0 &&
          typeof r.recordedAt === "string" &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(r.recordedAt) &&
          Number.isFinite(Date.parse(r.recordedAt)),
      ),
    )
  );
}

export function AccountPolicyAcceptance(props: Props) {
  if (!validPresentation(props.presentation, props.accountUserId)) {
    return (
      <section aria-label="Account policy review">
        <p role="alert">The policy versions could not be loaded for this account.</p>
        <button type="button" onClick={props.reload}>
          Reload policy versions
        </button>
      </section>
    );
  }
  // A changed actor, document tuple or presentation must never inherit prior assent.
  return (
    <PolicyReview key={JSON.stringify([props.accountUserId, props.presentation])} {...props} />
  );
}

function PolicyReview({ presentation, save, reload }: Props) {
  const [checked, setChecked] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<"" | "session" | "changed">("");
  const [saved, setSaved] = useState<PolicySaveResult | null>(null);
  const retry = useRef<PolicySubmission | null>(null);
  const complete = checked.length === presentation.documents.length;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!complete || inFlight.current || blocked || saved) return;
    const submission = retry.current ?? {
      presentationId: presentation.presentationId,
      idempotencyKey: crypto.randomUUID(),
      items: presentation.documents.map(({ documentKey, version, sha256, action }) => ({
        documentKey,
        version,
        sha256,
        action,
        confirmed: true as const,
      })),
    };
    retry.current = submission;
    inFlight.current = true;
    setWorking(true);
    setError("");
    try {
      const result = await save(submission);
      if (!confirmedResult(result, presentation)) throw new Error("UNCONFIRMED");
      setSaved(result);
    } catch (reason) {
      if (reason instanceof PolicySaveError && reason.code === "PRESENTATION_CHANGED") {
        setChecked([]);
        retry.current = null;
        setBlocked("changed");
        setError(
          "The policy versions changed or expired. Reload and review them before making a new choice.",
        );
      } else if (reason instanceof PolicySaveError && reason.code === "SESSION_REQUIRED") {
        setChecked([]);
        retry.current = null;
        setBlocked("session");
        setError(
          "Sign in again before recording your choices. Nothing has been confirmed for this session.",
        );
      } else {
        setError(
          "Your choices could not be confirmed as saved. They are kept here so you can retry.",
        );
      }
    } finally {
      inFlight.current = false;
      setWorking(false);
    }
  }
  return (
    <section
      className="accountDetails accountPolicyReview"
      aria-labelledby="account-policy-heading"
    >
      <h2 id="account-policy-heading">Review your account policies</h2>
      <p>
        Review each document and make a separate choice. Privacy acknowledgement does not enable
        optional tracking.
      </p>
      {saved ? (
        <div role="status">
          <p>Recorded for the document versions shown below.</p>
          <ul>
            {saved.receipts.map((r) => (
              <li key={r.id}>
                {presentation.documents.find((d) => d.documentKey === r.documentKey)?.title} —
                version {r.version}, recorded <time dateTime={r.recordedAt}>{r.recordedAt}</time>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form onSubmit={submit}>
          <fieldset disabled={working || Boolean(blocked)}>
            <legend>Document choices</legend>
            {presentation.documents.map((document) => (
              <div key={document.documentKey}>
                <p>
                  <a
                    href={`/legal/${document.documentKey}?version=${encodeURIComponent(document.version)}&sha256=${document.sha256}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Read {document.title} (opens a new tab)
                  </a>
                  <br />
                  Version {document.version}
                </p>
                <details>
                  <summary>Document fingerprint</summary>
                  <code style={{ overflowWrap: "anywhere" }}>{document.sha256}</code>
                </details>
                <label>
                  <input
                    type="checkbox"
                    checked={checked.includes(document.documentKey)}
                    onChange={(event) => {
                      retry.current = null;
                      setError("");
                      setChecked((previous) =>
                        event.target.checked
                          ? [...previous, document.documentKey]
                          : previous.filter((key) => key !== document.documentKey),
                      );
                    }}
                  />
                  {document.action === "acknowledge"
                    ? `I acknowledge receiving the ${document.title}. This is not consent to optional tracking.`
                    : `I agree to the ${document.title}, version ${document.version}.`}
                </label>
              </div>
            ))}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          {blocked === "session" && (
            <a href="/sign-in?return_to=%2Faccount">Sign in to review your policies</a>
          )}
          {blocked === "changed" && (
            <button type="button" onClick={reload}>
              Reload policy versions
            </button>
          )}
          <button type="submit" disabled={!complete || working || Boolean(blocked)}>
            {working ? "Recording choices…" : "Record my choices"}
          </button>
        </form>
      )}
      <p>
        <a href="/account">Back to account</a>
      </p>
    </section>
  );
}
