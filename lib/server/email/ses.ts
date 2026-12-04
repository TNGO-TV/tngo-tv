import type { EmailMessage, EmailTransport } from "./transport";
import { EmailUnavailable } from "./transport";
export type SesEnvironment = {
  AWS_REGION?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_SESSION_TOKEN?: string;
  SES_FROM_EMAIL?: string;
  SES_CONFIGURATION_SET?: string;
};
const bytes = (value: string) => new TextEncoder().encode(value);
const hex = (value: ArrayBuffer) =>
  Array.from(new Uint8Array(value), (b) => b.toString(16).padStart(2, "0")).join("");
async function digest(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", bytes(value)));
}
async function hmac(key: Uint8Array, value: string) {
  const imported = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, bytes(value)));
}
export function sesConfigured(env: SesEnvironment) {
  return Boolean(
    env.AWS_REGION?.trim() &&
    env.AWS_ACCESS_KEY_ID?.trim() &&
    env.AWS_SECRET_ACCESS_KEY?.trim() &&
    env.SES_FROM_EMAIL?.trim(),
  );
}
/** AWS Signature V4; credentials remain in the server binding and never enter errors. */
export async function sesRequest(
  env: SesEnvironment,
  path: string,
  body: string,
  method = "POST",
  fetcher: typeof fetch = fetch,
  now = new Date(),
) {
  if (!sesConfigured(env) || !/^[a-z]{2}(?:-[a-z]+)+-\d$/.test(env.AWS_REGION!))
    throw new EmailUnavailable();
  const region = env.AWS_REGION!,
    host = `email.${region}.amazonaws.com`,
    date = now.toISOString().replace(/[:-]|\.\d{3}/g, ""),
    day = date.slice(0, 8);
  const headers: Record<string, string> = {
    "content-type": "application/x-www-form-urlencoded; charset=utf-8",
    host,
    "x-amz-date": date,
  };
  if (env.AWS_SESSION_TOKEN) headers["x-amz-security-token"] = env.AWS_SESSION_TOKEN;
  const keys = Object.keys(headers).sort(),
    signed = keys.join(";"),
    canonical = keys.map((key) => `${key}:${headers[key].trim()}\n`).join("");
  const request = [method, path, "", canonical, signed, await digest(body)].join("\n"),
    scope = `${day}/${region}/ses/aws4_request`;
  let key = await hmac(bytes(`AWS4${env.AWS_SECRET_ACCESS_KEY}`), day);
  for (const part of [region, "ses", "aws4_request"]) key = await hmac(key, part);
  const signature = hex(
    (await hmac(key, `AWS4-HMAC-SHA256\n${date}\n${scope}\n${await digest(request)}`))
      .buffer as ArrayBuffer,
  );
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${env.AWS_ACCESS_KEY_ID}/${scope}, SignedHeaders=${signed}, Signature=${signature}`;
  const response = await fetcher(`https://${host}${path}`, {
    method,
    headers,
    ...(method === "GET" ? {} : { body }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new EmailUnavailable();
  return response;
}
function xmlValue(xml: string, name: string) {
  return new RegExp(`<${name}>([^<]+)</${name}>`).exec(xml)?.[1] ?? "";
}
export function sesTransport(env: SesEnvironment, fetcher: typeof fetch = fetch): EmailTransport {
  return {
    async send(message: EmailMessage) {
      const params = new URLSearchParams({
        Action: "SendEmail",
        Version: "2010-12-01",
        Source: env.SES_FROM_EMAIL ?? "",
        "Destination.ToAddresses.member.1": message.to,
        "Message.Subject.Data": message.subject,
        "Message.Subject.Charset": "UTF-8",
        "Message.Body.Text.Data": message.text,
        "Message.Body.Text.Charset": "UTF-8",
      });
      if (message.html) {
        params.set("Message.Body.Html.Data", message.html);
        params.set("Message.Body.Html.Charset", "UTF-8");
      }
      if (env.SES_CONFIGURATION_SET) params.set("ConfigurationSetName", env.SES_CONFIGURATION_SET);
      const response = await sesRequest(env, "/", params.toString(), "POST", fetcher),
        messageId = xmlValue(await response.text(), "MessageId");
      if (!messageId) throw new EmailUnavailable();
      return { messageId };
    },
  };
}
export async function sesReadiness(env: SesEnvironment, fetcher: typeof fetch = fetch) {
  const quota = await sesRequest(
    env,
    "/",
    new URLSearchParams({ Action: "GetSendQuota", Version: "2010-12-01" }).toString(),
    "POST",
    fetcher,
  );
  const xml = await quota.text(),
    account = (await (await sesRequest(env, "/v2/email/account", "", "GET", fetcher)).json()) as {
      ProductionAccessEnabled?: boolean;
      SendingEnabled?: boolean;
    };
  const max24HourSend = Number(xmlValue(xml, "Max24HourSend") || NaN),
    sentLast24Hours = Number(xmlValue(xml, "SentLast24Hours") || NaN),
    maxSendRate = Number(xmlValue(xml, "MaxSendRate"));
  if (
    ![max24HourSend, sentLast24Hours, maxSendRate].every(Number.isFinite) ||
    maxSendRate <= 0 ||
    sentLast24Hours < 0
  )
    throw new EmailUnavailable();
  const accountReady =
    account.ProductionAccessEnabled === true &&
    account.SendingEnabled === true &&
    (max24HourSend === -1 || (max24HourSend >= 1000 && sentLast24Hours < max24HourSend));
  let senderVerified = false;
  if (accountReady) {
    const email = env.SES_FROM_EMAIL!.trim();
    const domain = email.split("@").at(-1)!.split(".");
    const identities = [email];
    while (domain.length > 1) {
      identities.push(domain.join("."));
      domain.shift();
    }
    const params = new URLSearchParams({
      Action: "GetIdentityVerificationAttributes",
      Version: "2010-12-01",
    });
    identities.forEach((id, index) => params.set("Identities.member." + String(index + 1), id));
    const reply = await sesRequest(env, "/", params.toString(), "POST", fetcher);
    senderVerified = /<VerificationStatus>Success<\/VerificationStatus>/.test(await reply.text());
    if (senderVerified && env.SES_CONFIGURATION_SET) {
      const response = await sesRequest(
        env,
        "/v2/email/configuration-sets/" + encodeURIComponent(env.SES_CONFIGURATION_SET),
        "",
        "GET",
        fetcher,
      );
      const set = (await response.json()) as { SendingOptions?: { SendingEnabled?: boolean } };
      if (set.SendingOptions?.SendingEnabled === false)
        return {
          max24HourSend,
          sentLast24Hours,
          maxSendRate,
          production: true,
          sending: false,
          senderVerified,
          ready: false,
        };
    }
  }
  return {
    max24HourSend,
    sentLast24Hours,
    maxSendRate,
    production: account.ProductionAccessEnabled === true,
    sending: account.SendingEnabled === true,
    senderVerified,
    ready: accountReady && senderVerified,
  };
}
