import { useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useSignIn } from "@clerk/expo";
import { Action, Copy, type as typography } from "./foundations.tsx";
import { colors } from "./theme.ts";
import { sendEmailCode, verifyEmailCode } from "./email-code.ts";

/** Figma 82:14111 / 82:14268. No session or successful state is simulated. */
export function EmailSignInForm({
  sent = false, email, code, busy = false, unavailable = false, message = "",
  onEmail, onCode, onSubmit, onResend,
}: {
  sent?: boolean; email: string; code: string; busy?: boolean;
  unavailable?: boolean; message?: string;
  onEmail: (value: string) => void; onCode: (value: string) => void;
  onSubmit: () => void; onResend: () => void;
}) {
  return (
    <View style={form.content} testID={sent ? "email-verification-screen" : "sign-in-screen"}>
      <Copy kind="h2">{sent ? "Email verification" : "Sign in"}</Copy>
      <View style={{ gap: 24 }}>
        {sent ? (
          <TextInput
            key="verification-code"
            editable={!busy && !unavailable}
            value={code}
            onChangeText={onCode}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            placeholder="Verification code"
            placeholderTextColor={colors.text}
            accessibilityLabel="Verification code"
            style={form.input}
            onSubmitEditing={onSubmit}
          />
        ) : (
          <TextInput
            key="email-address"
            editable={!busy && !unavailable}
            value={email}
            onChangeText={onEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            placeholder="Email address"
            placeholderTextColor={colors.text}
            accessibilityLabel="Email address"
            style={form.input}
            onSubmitEditing={onSubmit}
          />
        )}
        <View style={{ gap: 12 }}>
          <Action label={sent ? "Verify" : "Continue"} disabled={busy || unavailable} onPress={onSubmit} />
          {sent && <Action label="Resend code" raised disabled={busy || unavailable} onPress={onResend} />}
        </View>
      </View>
      {Boolean(message) && <View accessibilityRole="alert"><Copy kind="small">{message}</Copy></View>}
    </View>
  );
}

export function UnavailableSignIn() {
  return <EmailSignInForm email="" code="" unavailable message="Sign-in is unavailable."
    onEmail={() => {}} onCode={() => {}} onSubmit={() => {}} onResend={() => {}} />;
}

/** Clerk's email-code flow, using only the configured development instance. */
export function EmailSignIn({ onDone }: { onDone: () => void }) {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);

  async function sendCode() {
    const error = await sendEmailCode(signIn, email);
    if (error) { setMessage(error); return; }
    setCode("");
    setSent(true);
  }
  async function confirmCode() {
    const error = await verifyEmailCode(signIn, code);
    if (error) { setMessage(error); return; }
    onDone();
  }
  async function perform(operation: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try { await operation(); }
    catch { setMessage("Sign-in is unavailable. Try again."); }
    finally { pending.current = false; setBusy(false); }
  }
  return <EmailSignInForm sent={sent} email={email} code={code} busy={busy} message={message}
    onEmail={setEmail} onCode={setCode}
    onSubmit={() => void perform(sent ? confirmCode : sendCode)}
    onResend={() => void perform(sendCode)} />;
}

const form = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 48, gap: 32 },
  input: { ...typography.nav, color: colors.text, textAlign: "center", borderWidth: 1.5,
    borderColor: colors.border, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 14, minHeight: 49 },
});
