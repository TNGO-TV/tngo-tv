import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "You're invited to TNGO TV",
    heading: "You're invited to TNGO TV",
    paragraphs: [
      "The TNGO team has invited you to become a member of TNGO TV: independent firearms media, Academy courses, creators and verified brand channels, built for shooters.",
      "Membership is by invitation only, and every member is verified, so you're joining real people.",
    ],
    label: "Accept invitation",
    note: `This invitation is for ${input.to} only and expires in 14 days.`,
    reason: "You're getting this email because the TNGO team invited this address.",
  });
