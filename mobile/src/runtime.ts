import Constants from "expo-constants";

/** The phone build talks only to the test site. Production stays untouched. */
export const TEST_SITE = "https://tngotv.com";

export function appMode(): "fixture" | "test-site" {
  const requested = process.env.EXPO_PUBLIC_TNGO_DATA ?? Constants.expoConfig?.extra?.dataMode;
  if (requested === "fixture") return "fixture";
  const origin = process.env.EXPO_PUBLIC_TNGO_API_ORIGIN ?? TEST_SITE;
  return origin === TEST_SITE ? "test-site" : "fixture";
}

/** Test Clerk keys only. A live key is ignored so this build cannot sign into production. */
export function testClerkKey() {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ?? "";
  return key.startsWith("pk_test_") ? key : "";
}
