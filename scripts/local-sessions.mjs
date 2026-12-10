import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

// Only the disposable Miniflare instance knows this run's issuer key.
const issuer = "fixture.clerk.accounts.dev";
const owner = { id: "fixture_owner", email: "owner@tngo.test" };
const member = { id: "fixture_social", email: "social@tngo.test" };
const creator = { id: "fixture_instructor", email: "instructor@tngo.test" };
export function checkerIdentity(page) {
  if (page.identity) return page.identity;
  if (/^\/studio(?:\/|$)/.test(page.route)) return owner;
  if (/^\/(?:course|channel|creator|business)-studio(?:\/|$)/.test(page.route)) return creator;
  if (/^\/(?:account|social)(?:\/|$)/.test(page.route) || page.route === "/academy/library")
    return member;
  return null;
}
function subject(identity) {
  assert.match(identity.id, /^fixture[_-][a-z_]+$/);
  assert.match(identity.email, /^[a-z]+@tngo\.test$/);
  return "user_" + identity.id.replace(/[^a-z]/g, "");
}

export function checkerAccountId(identity) {
  return "clerk:" + subject(identity);
}

export function checkerSessions(identities, localDeletion) {
  const users = new Map(
    identities.map((identity) => {
      const id = subject(identity);
      return [
        id,
        {
          object: "user",
          id,
          first_name: identity.email.split("@")[0],
          primary_email_address_id: "email",
          email_addresses: [
            {
              id: "email",
              linked_to: [],
              email_address: identity.email,
              verification: { status: "verified" },
            },
          ],
        },
      ];
    }),
  );
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = randomBytes(12).toString("hex");
  return {
    bindings: users.size
      ? {
          TNGO_CLERK_ENABLED: "true",
          TNGO_CLERK_OWNER_USER_ID: subject(owner),
          CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from(issuer + "$").toString("base64"),
          CLERK_SECRET_KEY: "sk_test_" + randomBytes(24).toString("hex"),
        }
      : {},
    outbound(request) {
      const url = new URL(request.url);
      if (request.method === "DELETE" && url.origin === "https://api.clerk.com" && localDeletion) {
        const id = url.pathname.split("/").at(-1);
        if (url.pathname === "/v1/users/" + id && users.has(id) && localDeletion.accept(id)) {
          users.delete(id);
          return Response.json({ id, object: "user", deleted: true });
        }
        return new Response(null, { status: 404 });
      }
      if (request.method === "GET" && url.origin === "https://api.clerk.com") {
        if (url.pathname === "/v1/jwks")
          return Response.json({
            keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" }],
          });
        if (url.pathname === "/v1/users" || url.pathname === "/v1/users/count") {
          const data = url.searchParams
            .getAll("user_id")
            .map((id) => users.get(id))
            .filter(Boolean);
          return Response.json(
            url.pathname.endsWith("/count")
              ? { object: "total_count", total_count: data.length }
              : data,
          );
        }
        const id = url.pathname.slice("/v1/users/".length);
        const identity = users.get(id);
        if (identity && url.pathname === "/v1/users/" + id) return Response.json(identity);
      }
      return new Response(null, { status: 404 });
    },
    async configure(context, localOrigin, identity, canonicalMail = false) {
      assert.equal(new URL(localOrigin).hostname, "127.0.0.1");
      // The invite-email test resolves tngo.tv exclusively to this local TLS Worker.
      const origin = canonicalMail ? "https://tngo.tv" : localOrigin;
      if (!identity) return;
      const id = subject(identity);
      assert(users.has(id));
      const iat = Math.floor(Date.now() / 1000);
      const encode = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
      const sid = "sess_" + randomBytes(12).toString("hex");
      const claims = {
        iss: "https://" + issuer,
        azp: origin,
        sub: id,
        sid,
        iat,
        nbf: iat - 1,
        exp: iat + 3600,
      };
      const payload = encode({ alg: "RS256", typ: "JWT", kid }) + "." + encode(claims);
      const token =
        payload + "." + sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
      await context.addCookies(
        Object.entries({
          __session: token,
          __client_uat: String(iat),
          __clerk_db_jwt: "local",
        }).map(([name, value]) => ({
          name,
          value,
          url: origin,
          // The member UI detects Clerk's browser session for follow and settings controls.
          httpOnly: !canonicalMail || name !== "__session",
          sameSite: "Lax",
        })),
      );
      // Stand in only for the browser identity provider. Application requests still
      // go to the built Worker and undergo normal session and database checks.
      await context.addInitScript(browserProvider, {
        origin,
        id,
        sid,
        email: identity.email,
        claims,
      });
    },
  };
}

export function browserProvider({ origin, id, sid, email, claims }) {
  if (location.origin !== origin) return;
  const user = {
    id,
    firstName: email.split("@")[0],
    primaryEmailAddress: { emailAddress: email },
    organizationMemberships: [],
  };
  const session = { id: sid, status: "active", user, lastActiveToken: { jwt: { claims } } };
  const resources = { client: { sessions: [session] }, session, user, organization: null };
  window.Clerk = {
    ...resources,
    loaded: true,
    isSignedIn: true,
    __internal_lastEmittedResources: resources,
    addListener(callback) {
      callback(resources);
      return () => {};
    },
  };
}
