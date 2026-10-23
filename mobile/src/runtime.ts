/** The phone build talks only to the test site. Production stays untouched. */
export const TEST_SITE = "https://tngotv.com";

/** Test Clerk keys only. A live key is ignored so this build cannot sign into production. */
export function testClerkKey() {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ?? "";
  return key.startsWith("pk_test_") ? key : "";
}
