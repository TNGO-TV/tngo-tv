"use client";

import { useState } from "react";
import {
  creatorReceiptMatches,
  validCreatorPresentation,
  type CreatorAssentRequest,
  type CreatorPresentation,
  type RepresentedParty,
} from "../../lib/domain/studio-creator-assent";

type Props = {
  presentation: CreatorPresentation | null;
  submit?: (request: CreatorAssentRequest) => Promise<Response>;
};

// Prepared component only: mount after Central approves the receipt service and immutable document delivery.
export default function CreatorAgreementAcceptance(props: Props) {
  if (!validCreatorPresentation(props.presentation) || !props.submit)
    return (
      <p role="status">
        Creator agreement acceptance is not available yet. No agreement has been recorded.
      </p>
    );
  return (
    <AcceptanceForm
      key={JSON.stringify(props.presentation)}
      presentation={props.presentation}
      submit={props.submit}
    />
  );
}
function AcceptanceForm({
  presentation,
  submit,
}: {
  presentation: CreatorPresentation;
  submit: NonNullable<Props["submit"]>;
}) {
  const [party, setParty] = useState<RepresentedParty>({ kind: "individual", legalName: "" });
  const [capacity, setCapacity] = useState(false);
  const [authority, setAuthority] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState("");
  function changed() {
    setKey(crypto.randomUUID());
    setMessage("");
  }
  async function save() {
    if (
      busy ||
      stale ||
      saved ||
      !capacity ||
      !authority ||
      !confirmed ||
      party.legalName.trim().length < 2
    )
      return;
    setBusy(true);
    setMessage("");
    const representedParty = { ...party, legalName: party.legalName.trim() };
    try {
      const response = await submit({
        presentationId: presentation.presentationId,
        idempotencyKey: key,
        entityType: presentation.entityType,
        entityId: presentation.entityId,
        templateVersion: presentation.templateVersion,
        representedParty,
        capacityConfirmed: true,
        authorityConfirmed: true,
        items: presentation.documents.map(({ documentKey, version, sha256, action }) => ({
          documentKey,
          version,
          sha256,
          action,
          confirmed: true,
        })),
      });
      if (response.status === 409 || response.status === 401 || response.status === 403) {
        setStale(true);
        setConfirmed(false);
        setCapacity(false);
        setAuthority(false);
        throw Error(
          "Your session or agreement changed. Reload the current agreement and review it again.",
        );
      }
      if (
        !response.ok ||
        !creatorReceiptMatches(await response.json(), presentation, representedParty)
      )
        throw Error(
          "Acceptance could not be confirmed. Retry with the same details; no saved agreement is claimed.",
        );
      setSaved(true);
      setMessage(
        "Agreement acceptance recorded for these exact documents and represented party. Asset rights and publication approval remain separate.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Acceptance could not be confirmed. Retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Creator agreement acceptance">
      <h2>Creator / Channel Agreement</h2>
      <p>
        Review the agreement and incorporated documents for this channel. This does not grant rights
        to a particular asset or approve public release.
      </p>
      <ul>
        {presentation.documents.map((doc) => (
          <li key={doc.documentKey}>
            <a
              href={`/legal/${doc.documentKey}?version=${encodeURIComponent(doc.version)}&sha256=${doc.sha256}`}
              target="_blank"
              rel="noreferrer"
            >
              {doc.title} — version {doc.version} (opens a new tab)
            </a>
            <small> SHA-256: {doc.sha256}</small>
          </li>
        ))}
      </ul>
      <fieldset disabled={busy || stale || saved}>
        <legend>Represented party and affirmative agreement</legend>
        <label>
          Accepting for
          <select
            value={party.kind}
            onChange={(e) => {
              setParty({ ...party, kind: e.target.value as RepresentedParty["kind"] });
              setAuthority(false);
              setConfirmed(false);
              changed();
            }}
          >
            <option value="individual">Myself</option>
            <option value="organization">An organisation</option>
          </select>
        </label>
        <label>
          Full legal name of the represented party
          <input
            value={party.legalName}
            maxLength={160}
            onChange={(e) => {
              setParty({ ...party, legalName: e.target.value });
              setAuthority(false);
              setConfirmed(false);
              changed();
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={capacity}
            onChange={(e) => {
              setCapacity(e.target.checked);
              changed();
            }}
          />
          I am at least 18 and have capacity to enter this agreement.
        </label>
        <label>
          <input
            type="checkbox"
            checked={authority}
            onChange={(e) => {
              setAuthority(e.target.checked);
              changed();
            }}
          />
          I am the named individual or am authorised to bind the named organisation for this
          channel.
        </label>
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.target.checked);
              changed();
            }}
          />
          I agree to the exact Creator / Channel Agreement, Terms of Use and Community &amp; Content
          Guidelines shown above.
        </label>
        <button
          type="button"
          disabled={!capacity || !authority || !confirmed || party.legalName.trim().length < 2}
          onClick={() => void save()}
        >
          {busy ? "Recording…" : "Record agreement acceptance"}
        </button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
