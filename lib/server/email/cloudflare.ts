import type { EmailMessage, EmailTransport } from "./transport";
import { EmailUnavailable } from "./transport";

/** Every TNGO email comes from this address. The production binding only allows this sender. */
export const EMAIL_SENDER = { email: "no-reply@tngo.tv", name: "TNGO" } as const;

export type EmailEnvironment = { EMAIL?: Pick<SendEmail, "send"> };

/** Cloudflare Email Sending, through the Worker's `EMAIL` binding. No keys: the binding is the credential. */
export function emailConfigured(env: EmailEnvironment) {
  return typeof env.EMAIL?.send === "function";
}

export function emailTransport(env: EmailEnvironment): EmailTransport {
  return {
    async send(message: EmailMessage) {
      if (!emailConfigured(env) || /[\r\n]/.test(message.to)) throw new EmailUnavailable();
      let receipt: { messageId?: string } | undefined;
      try {
        receipt = await env.EMAIL!.send({
          from: EMAIL_SENDER,
          to: message.to,
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        });
      } catch {
        // Provider errors can echo addresses; never pass them on.
        throw new EmailUnavailable();
      }
      if (!receipt?.messageId) throw new EmailUnavailable();
      return { messageId: receipt.messageId };
    },
  };
}
