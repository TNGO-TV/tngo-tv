/** Narrow view of the installed Clerk email-code API; no tokens leave Clerk. */
export type EmailCodeClient = {
  status: string | null;
  emailCode: {
    sendCode: (input: { emailAddress: string }) => Promise<{ error?: unknown }>;
    verifyCode: (input: { code: string }) => Promise<{ error?: unknown }>;
  };
  finalize: () => Promise<{ error?: unknown }>;
};

export async function sendEmailCode(client: EmailCodeClient, email: string): Promise<string | null> {
  if (!email.trim()) return "Enter your email address.";
  const result = await client.emailCode.sendCode({ emailAddress: email.trim() });
  return result.error ? "Could not send a code. Try again." : null;
}

/** Verification is not a session until Clerk reports complete and finalizes. */
export async function verifyEmailCode(client: EmailCodeClient, code: string): Promise<string | null> {
  if (!code.trim()) return "Enter your verification code.";
  const result = await client.emailCode.verifyCode({ code: code.trim() });
  if (result.error) return "That code was not accepted.";
  if (client.status !== "complete") return "Finish signing in on tngotv.com.";
  const finished = await client.finalize();
  return finished.error ? "Sign-in did not finish. Request a new code." : null;
}
