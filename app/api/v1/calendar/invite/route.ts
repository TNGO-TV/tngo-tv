import { env as workerEnv } from "cloudflare:workers";
import {
  emailConfigured,
  emailTransport,
  type EmailEnvironment,
} from "../../../../../lib/server/email/cloudflare";
import { readJsonBody, JsonBodyError } from "../../../../../lib/server/json-body";
import { logError, logEvent } from "../../../../../lib/server/log";
import { verifyCsrfToken, type CsrfEnvironment } from "../../../../../lib/server/csrf";
import { requireSameOrigin } from "../../../../../lib/server/request";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function clean(value: unknown, max: number): string {
  return typeof value === "string"
    ? value
        .replace(/[\r\n\t]+/g, " ")
        .trim()
        .slice(0, max)
    : "";
}

export async function POST(request: Request) {
  try {
    const originCheck = requireSameOrigin(request);
    if (originCheck) return originCheck;
    const csrf = request.headers.get("x-tngo-csrf");
    if (
      csrf !== null &&
      !(await verifyCsrfToken(csrf, (workerEnv ?? {}) as unknown as CsrfEnvironment))
    ) {
      return Response.json(
        { error: "CSRF_INVALID", message: "Reload the page and try again." },
        { status: 403, headers: { "cache-control": "no-store" } },
      );
    }

    const body = (await readJsonBody(request, 8192)) as Record<string, unknown>;
    const organizerEmail = clean(body?.organizerEmail, 254).toLowerCase();
    const organizerName = clean(body?.organizerName, 120);
    const senderName = clean(body?.senderName, 100);

    if (!organizerEmail || !EMAIL_RE.test(organizerEmail)) {
      return Response.json(
        { error: "INVALID_EMAIL", message: "Enter a valid organizer email address." },
        { status: 400 },
      );
    }

    const requestOrigin = new URL(request.url).origin;
    const publicOrigin = requestOrigin.includes("localhost") ? "https://tngo.tv" : requestOrigin;
    const params = new URLSearchParams();
    if (organizerName) params.set("org", organizerName);
    if (senderName) params.set("ref", senderName);
    const qs = params.toString();
    const shareUrl = `${publicOrigin}/calendar/submit${qs ? `?${qs}` : ""}`;

    const subject = organizerName
      ? `List ${organizerName} on the TNGO.TV Event Calendar`
      : "List your event on the TNGO.TV Event Calendar";

    const greeting = organizerName ? `Hi ${organizerName} team,` : "Hi there,";
    const invitedBy = senderName
      ? `${senderName} invited you to list your upcoming events on the TNGO.TV Event Calendar (Sponsored by Shot Bonus).`
      : "You have been invited to list your upcoming events on the TNGO.TV Event Calendar (Sponsored by Shot Bonus).";

    const text = [
      greeting,
      "",
      invitedBy,
      "",
      "TNGO lists and promotes sport shooting, hunting, fishing, and outdoor adventure events, exhibitions, and trade shows across the United States.",
      "",
      "Complete the 2-minute organizer submission form here:",
      shareUrl,
      "",
      "— TNGO.TV Event Calendar Team",
    ].join("\n");

    const mailtoUrl = `mailto:${encodeURIComponent(organizerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

    const mailEnv = (workerEnv ?? {}) as unknown as EmailEnvironment;
    let sent = false;
    if (emailConfigured(mailEnv)) {
      try {
        await emailTransport(mailEnv).send({
          to: organizerEmail,
          subject,
          text,
        });
        sent = true;
        logEvent("calendar.invite.sent", { request, status: 200 });
      } catch (err) {
        logError("calendar.invite.send_failed", err, { request, status: 200 });
      }
    }

    return Response.json(
      { ok: true, sent, shareUrl, mailtoUrl },
      { status: 200, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    if (error instanceof JsonBodyError) {
      return Response.json(
        { error: error.code, message: "Invalid request payload." },
        { status: 400 },
      );
    }
    logError("calendar.invite.error", error, { request, status: 500 });
    return Response.json(
      { error: "INVITE_FAILED", message: "Could not prepare the invite link right now." },
      { status: 500 },
    );
  }
}
