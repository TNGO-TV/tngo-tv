import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

/** Isolated challenge-provider boundary. Production verification still validates
 * the issued token, secret, hostname and action. This is not hosted widget proof. */
export function turnstileProviderFixture() {
  const secret = randomBytes(32).toString("base64url"),
    tokens = new Map();
  let verified = 0;
  return {
    bindings: { TURNSTILE_SECRET_KEY: secret },
    get verified() {
      return verified;
    },
    async outbound(request) {
      assert.equal(request.url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.equal(request.method, "POST");
      const data = new URLSearchParams(await request.text());
      assert.equal(data.get("secret"), secret);
      const proof = tokens.get(data.get("response"));
      tokens.delete(data.get("response"));
      if (!proof) return Response.json({ success: false });
      verified++;
      return Response.json({ success: true, ...proof });
    },
    async configure(context, routes) {
      await context.route("https://tngo.tv/api/**", async (route) => {
        const request = route.request(),
          url = new URL(request.url());
        const match = routes.find(([path]) => path.test(url.pathname));
        if (!match) return route.fallback();
        const token = randomBytes(32).toString("base64url");
        tokens.set(token, { hostname: url.hostname, action: match[1] });
        return route.continue({
          headers: { ...request.headers(), "cf-turnstile-response": token },
        });
      });
    },
  };
}
