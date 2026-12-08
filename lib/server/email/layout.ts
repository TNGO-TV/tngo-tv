import type { EmailMessage } from "./transport";
export type TemplateInput = { to: string; url: string; accountUserId?: string };
export type EmailContent = {
  subject: string;
  heading: string;
  /** Plain sentences, one paragraph each. */
  paragraphs: string[];
  label: string;
  /** Small print under the button, such as an expiry. */
  note?: string;
  /** Why the recipient got this email. */
  reason: string;
};
export function emailEscape(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

const LOGO = "https://tngo.tv/branding/email/tngo-logo-320.png";
const INK = "#0b0d0c",
  CARD = "#16191a",
  TEXT = "#f4f5ef",
  BODY = "#d4d7cf",
  MUTED = "#8b9088",
  LIME = "#c5da20",
  FONT = "Arial, Helvetica, sans-serif";

/**
 * One layout for every TNGO email. Table layout with inline styles, so Outlook (Word engine),
 * Gmail and Apple Mail draw the same thing; a VML button for Outlook; dark colours set on
 * every cell so clients keep them in dark mode. One action link per message.
 */
export function emailLayout(input: TemplateInput, content: EmailContent): EmailMessage {
  const url = new URL(input.url);
  if (url.protocol !== "https:" || url.hostname !== "tngo.tv" || url.username || url.password)
    throw Error("EMAIL_URL_INVALID");
  const href = emailEscape(url.href),
    label = emailEscape(content.label);
  const paragraphs = content.paragraphs
    .map(
      (text) =>
        `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:24px;color:${BODY};">${emailEscape(text)}</p>`,
    )
    .join("");
  const note = content.note
    ? `<p style="margin:16px 0 0;font-family:${FONT};font-size:14px;line-height:20px;color:${MUTED};">${emailEscape(content.note)}</p>`
    : "";
  const button = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;">
<tr><td align="left" bgcolor="${LIME}" style="border-radius:26px;background:${LIME};">
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:52px;v-text-anchor:middle;width:240px;" arcsize="50%" stroke="f" fillcolor="${LIME}"><w:anchorlock/><center style="color:${INK};font-family:${FONT};font-size:16px;font-weight:bold;">${label}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${href}" target="_blank" style="display:inline-block;padding:16px 32px;font-family:${FONT};font-size:16px;line-height:20px;font-weight:bold;color:${INK};text-decoration:none;border-radius:26px;background:${LIME};mso-hide:all;">${label}</a><!--<![endif]-->
</td></tr></table>`;
  const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${emailEscape(content.subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
:root{color-scheme:dark;supported-color-schemes:dark;}
body{margin:0;padding:0;}
@media (max-width:620px){.tngo-card{width:100% !important;}.tngo-pad{padding-left:24px !important;padding-right:24px !important;}}
</style>
</head>
<body style="margin:0;padding:0;background:${INK};" bgcolor="${INK}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${emailEscape(content.paragraphs[0] ?? content.heading)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${INK}" style="background:${INK};">
<tr><td align="center" style="padding:32px 12px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="tngo-card" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="${CARD}" style="width:600px;max-width:600px;background:${CARD};border-radius:12px;">
<tr><td class="tngo-pad" style="padding:40px 48px 8px;">
<img src="${LOGO}" alt="TNGO" width="120" height="47" style="display:block;width:120px;height:47px;border:0;outline:none;text-decoration:none;">
</td></tr>
<tr><td class="tngo-pad" style="padding:24px 48px 0;">
<h1 style="margin:0 0 20px;font-family:${FONT};font-size:28px;line-height:34px;font-weight:bold;color:${TEXT};">${emailEscape(content.heading)}</h1>
${paragraphs}
${button}
${note}
</td></tr>
<tr><td class="tngo-pad" style="padding:28px 48px 0;">
<p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};">If the button doesn't work, copy this address into your browser:</p>
<p style="margin:4px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${BODY};word-break:break-all;">${href}</p>
</td></tr>
<tr><td class="tngo-pad" style="padding:32px 48px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #2a2e2c;font-size:0;line-height:0;">&nbsp;</td></tr></table>
<p style="margin:20px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${emailEscape(content.reason)} This mailbox isn't monitored, so please don't reply.</p>
<p style="margin:8px 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">TNGO TV &middot; tngo.tv</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
  const text = [
    content.heading,
    "",
    ...content.paragraphs.flatMap((p) => [p, ""]),
    `${content.label}: ${url.href}`,
    ...(content.note ? ["", content.note] : []),
    "",
    "--",
    `${content.reason} This mailbox isn't monitored, so please don't reply.`,
    "TNGO TV · tngo.tv",
  ].join("\n");
  return { to: input.to, subject: content.subject, text, html };
}
