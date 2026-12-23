import Link from "next/link";
import "../account.css";

export const metadata = {
  title: "Delete your account | TNGO TV",
  description: "How to request deletion of your TNGO TV account and what happens to your data.",
};

export default function AccountDeletePage() {
  return (
    <main id="main-content" className="accountDeletePage">
      <article className="accountDeleteContent">
        <header>
          <p className="accountDeleteEyebrow">TNGO TV · tngo.tv · tv.tngo.app</p>
          <h1>Delete your TNGO TV account</h1>
          <p>
            You can request account deletion on the website. This page is available without signing
            in. Deletion can involve several steps; a request or sign-out does not mean every copy
            of your data has already been erased.
          </p>
          <Link prefetch={false} href="/account/settings" className="accountDeleteAction">
            Open account settings
          </Link>
        </header>

        <section aria-labelledby="accountDeleteWeb">
          <h2 id="accountDeleteWeb">Delete on the website</h2>
          <ol>
            <li>Sign in to the TNGO TV account you want to delete.</li>
            <li>
              Open{" "}
              <Link prefetch={false} href="/account/settings">
                Account settings
              </Link>{" "}
              and choose Delete account.
            </li>
            <li>
              Type <strong>DELETE</strong> exactly, then select Delete account to confirm.
            </li>
            <li>
              Check the result. If deletion is pending or unavailable, follow the message or contact
              support below.
            </li>
          </ol>
          <p>When the account service confirms deletion, the website signs you out.</p>
        </section>

        <section aria-labelledby="accountDeleteApp">
          <h2 id="accountDeleteApp">Using the app</h2>
          <p>
            If your installed version offers deletion, open Account, then Delete account, type
            <strong> DELETE</strong>, and confirm. Check the result and retry local cleanup if the
            app reports it is incomplete.
          </p>
          <p>
            In-app availability depends on your version and account services. If the option is
            missing or the request cannot be confirmed, use Account settings on the website.
            Uninstalling the app alone does not delete your account.
          </p>
        </section>

        <section aria-labelledby="accountDeleteData">
          <h2 id="accountDeleteData">What happens to your data</h2>
          <dl>
            <div>
              <dt>Profile and access</dt>
              <dd>
                As soon as your request is accepted, TNGO marks your social profile deleted, clears
                its name, bio, preferences and interests, makes it private, and revokes device
                authorisations and account memberships. Remaining profile records need further
                cleanup.
              </dd>
            </div>
            <div>
              <dt>Contact email and phone</dt>
              <dd>
                Deleting your account asks our separate, encrypted contact store to remove your
                email address and phone number. This may not be immediate. Contact support to check
                a request that is still pending.
              </dd>
            </div>
            <div>
              <dt>Flares, Stories and other server data</dt>
              <dd>
                Removing your content and media can take longer than closing your account. Sending
                the request does not mean that everything, including shared records, has been erased
                yet.
              </dd>
            </div>
            <div>
              <dt>Sessions</dt>
              <dd>
                Signing you out is separate from removing your data. While a request is pending, you
                may still be signed in on some devices.
              </dd>
            </div>
            <div>
              <dt>Local E2EE keys and message history</dt>
              <dd>
                Website account deletion does not automatically clear browser keys and encrypted
                history. Before deleting, use Messages, then Security &amp; Devices, then Reset
                local encrypted data on each browser you use. App versions with deletion cleanup
                attempt to clear that account&apos;s local encrypted data after confirmed deletion.
                Other devices and recipients may retain their copies.
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="accountDeleteRetention">
          <h2 id="accountDeleteRetention">Retained records and timing</h2>
          <p>
            We may keep payment and order records, rights and dispute records, security records and
            backups for longer. How long depends on the record. Contact support to ask what applies
            to your request, including any records that cannot be deleted yet.
          </p>
          <p>
            See the{" "}
            <Link prefetch={false} href="/legal/privacy">
              Privacy Policy
            </Link>{" "}
            for its current publication status and information about requests and choices.
          </p>
        </section>

        <section aria-labelledby="accountDeleteHelp">
          <h2 id="accountDeleteHelp">Need help or cannot sign in?</h2>
          <p>
            Email <a href="mailto:privacy@tngo.tv">privacy@tngo.tv</a> to request deletion or ask
            about its status. You do not need a TNGO account to send a request. Do not send your
            password or verification codes.
          </p>
        </section>
      </article>
    </main>
  );
}
