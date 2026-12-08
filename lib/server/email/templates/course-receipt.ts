import { emailLayout, type TemplateInput } from "../layout";
export const template = (input: TemplateInput) =>
  emailLayout(input, {
    subject: "Your TNGO course is ready",
    heading: "Your course is ready",
    paragraphs: ["Thanks for your purchase. Your course is now in My learning."],
    label: "Go to My learning",
    reason: "You're getting this email because you bought a course on TNGO.",
  });
