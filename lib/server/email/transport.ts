/** Shared email boundary. No delivery is claimed until the provider acknowledges it. */
export type EmailMessage = { to: string; subject: string; text: string; html?: string };
export interface EmailTransport { send(message: EmailMessage): Promise<{ messageId: string }> }
export class EmailUnavailable extends Error {
  constructor() { super('EMAIL_TRANSPORT_UNAVAILABLE'); }
}
/** The base checkout has no SES sender. Production wiring is explicit, never a fake delivery. */
export const unavailableEmailTransport: EmailTransport = { async send() { throw new EmailUnavailable(); } };
