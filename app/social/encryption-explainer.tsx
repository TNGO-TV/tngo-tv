export function EncryptionExplainer() {
  return (
    <section className="sx-panel" aria-labelledby="private-messaging-heading">
      <h1 id="private-messaging-heading">Private messaging is unavailable</h1>
      <p>
        End-to-end encryption is being integrated and verified. Direct messages and private squads
        cannot send, receive, or display message history in this version. There is no plaintext
        fallback.
      </p>
      <p>
        Earlier messages were stored on the server without end-to-end encryption. This update does
        not encrypt or delete those records.
      </p>
      <p>
        Device key custody, encrypted local history, member removal, disappearing messages, and
        delivery deletion are not available yet. No hardware-backed key or independent audit
        guarantee is made.
      </p>
      <p>
        Public Event discussions, Flares, and Stories are not private messages. Their content and
        reports can be read by the service. Private-message reporting is unavailable; no message
        content is submitted from this screen.
      </p>
      <p>
        Account information and ordinary request metadata still reach the service. This is not an
        anonymity feature.
      </p>
    </section>
  );
}
