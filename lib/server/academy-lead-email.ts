import { logError } from "./log";
import { env } from "cloudflare:workers";
import { emailTransport } from "./email/cloudflare";
import { EmailUnavailable } from "./email/transport";
export type AcademyLeadNotice = { id: string; kind: string };
/** Tells the TNGO owner about a new Academy lead. Never logs provider bodies or lead PII. */
export interface AcademyLeadEmail {
  send(notice: AcademyLeadNotice): Promise<boolean>;
}
export function academyLeadEmail(): AcademyLeadEmail {
  return {
    async send(notice) {
      const to = env.TNGO_BOOTSTRAP_OWNER_EMAIL?.trim();
      if (!to) return false;
      try {
        await emailTransport(env).send({
          to,
          subject: "TNGO Academy enquiry",
          text: `${notice.kind}\n${notice.id}\nhttps://tngo.tv/studio/leads`,
        });
        return true;
      } catch (error) {
        if (!(error instanceof EmailUnavailable)) logError("academy.leads.send", error);
        return false;
      }
    },
  };
}
