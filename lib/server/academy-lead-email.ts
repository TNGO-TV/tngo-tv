import { logError } from "./log";
import { env } from "cloudflare:workers";
export type AcademyLeadNotice = { id: string; kind: string };
/** SES transport interface; never log provider bodies, credentials or lead PII. */
export interface AcademyLeadEmail {
  send(notice: AcademyLeadNotice): Promise<boolean>;
}
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
const encode = new TextEncoder();
async function hash(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", encode.encode(value)));
}
async function hmac(key: Uint8Array, value: string) {
  const k = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, encode.encode(value)));
}
export function academyLeadEmail(): AcademyLeadEmail {
  return {
    async send(notice) {
      const config = env as unknown as Record<string, string | undefined>;
      const access = config.AWS_ACCESS_KEY_ID,
        secret = config.AWS_SECRET_ACCESS_KEY,
        region = config.AWS_REGION,
        from = config.SES_FROM_EMAIL,
        to = config.SES_OWNER_EMAIL;
      if (!access || !secret || !region || !from || !to) return false;
      if (!/^[a-z]{2}-[a-z]+-\d$/.test(region) || /[\r\n]/.test(from + to)) return false;
      const host = `email.${region}.amazonaws.com`,
        url = `https://${host}/v2/email/outbound-emails`;
      const body = JSON.stringify({
        FromEmailAddress: from,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: "TNGO Academy enquiry", Charset: "UTF-8" },
            Body: {
              Text: {
                Data: `${notice.kind}\n${notice.id}\nhttps://tngo.tv/studio/leads`,
                Charset: "UTF-8",
              },
            },
          },
        },
      });
      const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""),
        day = date.slice(0, 8),
        payload = await hash(body);
      const headers: Record<string, string> = {
        "content-type": "application/json",
        host: host,
        "x-amz-content-sha256": payload,
        "x-amz-date": date,
      };
      if (config.AWS_SESSION_TOKEN) headers["x-amz-security-token"] = config.AWS_SESSION_TOKEN;
      const names = Object.keys(headers).sort(),
        signed = names.join(";"),
        canonical = names.map((n) => `${n}:${headers[n].trim()}\n`).join("");
      const request = `POST\n/v2/email/outbound-emails\n\n${canonical}\n${signed}\n${payload}`,
        scope = `${day}/${region}/ses/aws4_request`;
      let key = await hmac(encode.encode(`AWS4${secret}`), day);
      key = await hmac(key, region);
      key = await hmac(key, "ses");
      key = await hmac(key, "aws4_request");
      const signature = hex(
        (await hmac(key, `AWS4-HMAC-SHA256\n${date}\n${scope}\n${await hash(request)}`))
          .buffer as ArrayBuffer,
      );
      headers.authorization = `AWS4-HMAC-SHA256 Credential=${access}/${scope}, SignedHeaders=${signed}, Signature=${signature}`;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers,
          body,
          signal: AbortSignal.timeout(10000),
        });
        return response.ok;
      } catch (error) {
        if (!(
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "SyntaxError")
        ))
          logError("academy.leads.send", error);

        return false;
      }
    },
  };
}
