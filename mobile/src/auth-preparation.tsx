/** Not mounted by the fixture app. Requires Native API/provider/redirect receipts. */
import { ClerkProvider, useSSO } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import type { ReactNode } from "react";
export function PreparedClerkProvider({ children }: { children: ReactNode }) {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!key) throw new Error("Mobile Clerk publishable key required");
  return (
    <ClerkProvider publishableKey={key} tokenCache={tokenCache}>
      {children}
    </ClerkProvider>
  );
}
export function usePreparedBrowserSignIn() {
  const { startSSOFlow } = useSSO();
  return async (strategy: "oauth_google" | "oauth_apple") => {
    // Call only for a provider verified enabled in the designated instance.
    const result = await startSSOFlow({
      strategy,
      redirectUrl: "tngo-preview://sso-callback",
    });
    if (result.createdSessionId && result.setActive) {
      await result.setActive({ session: result.createdSessionId });
      return "signed-in";
    }
    if (result.signUp?.status === "missing_requirements")
      return "requirements-pending";
    return "cancelled";
  };
}
