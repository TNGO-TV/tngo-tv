export type ClerkEnvironment = {
  CLERK_PUBLISHABLE_KEY?: string;
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  TNGO_CLERK_ENABLED?: string;
  TNGO_CLERK_OWNER_USER_ID?: string;
};

/** Legacy UI callers stay signed out until a replacement sign-in service is available. */
export function clerkConfiguration(_env: ClerkEnvironment) {
  return { enabled: false, publishableKey: "" };
}
