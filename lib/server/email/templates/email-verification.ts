import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "Confirm your email address",
    heading: "Confirm your email address",
    paragraphs: ["Confirm that this is your email address to keep your TNGO account secure."],
    label: "Confirm email",
    note: "If you didn't ask for this, you can ignore this email.",
    reason: "You're getting this email because this address was added to a TNGO account.",
  });
