import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "Your upload is live on TNGO",
    heading: "Your upload is live",
    paragraphs: ["Your upload has been published on TNGO."],
    label: "View upload",
    reason: "You're getting this email because you uploaded to TNGO.",
  });
