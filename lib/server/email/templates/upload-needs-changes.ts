import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "Your TNGO upload wasn't published",
    heading: "Your upload wasn't published",
    paragraphs: ["Open your upload to see the note from the TNGO team."],
    label: "Review upload",
    reason: "You're getting this email because you uploaded to TNGO.",
  });
