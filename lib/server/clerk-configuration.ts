import { logError } from "./log";
export type ClerkEnvironment = {
  CLERK_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  TNGO_CLERK_ENABLED?: string;
  TNGO_CLERK_OWNER_USER_ID?: string;
};

export function clerkConfiguration(env: ClerkEnvironment) {
  const publishableKey =
    (env.CLERK_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)?.trim() ?? "";
  const secretKey = env.CLERK_SECRET_KEY?.trim() ?? "";
  const publicMode = /^pk_(test|live)_[A-Za-z0-9+/=]+$/.exec(publishableKey)?.[1];
  const secretMode = /^sk_(test|live)_[A-Za-z0-9]+$/.exec(secretKey)?.[1];
  let issuer = "";
  if (publicMode) {
    try {
      const decoded = atob(publishableKey.replace(/^pk_(?:test|live)_/, ""));
      if (/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\$$/i.test(decoded))
        issuer = `https://${decoded.slice(0, -1)}`;
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== "AbortError")
        logError("public.clerk.configure", error);
      /* Invalid publishable keys keep registration disabled. */
    }
  }
  const configured = Boolean(issuer && publicMode && publicMode === secretMode);
  return {
    enabled: env.TNGO_CLERK_ENABLED === "true" && configured,
    configured,
    publishableKey,
    secretKey,
    issuer,
  };
}
