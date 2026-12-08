import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "Welcome to TNGO",
    heading: "Welcome to TNGO",
    paragraphs: [
      "Your invitation is accepted and your TNGO account is ready.",
      "Finish your membership and verification to start watching, posting and messaging.",
    ],
    label: "Continue to TNGO",
    reason: "You're getting this email because you accepted a TNGO invitation.",
  });
