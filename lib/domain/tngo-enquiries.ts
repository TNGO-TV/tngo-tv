/** Public form descriptor; routing and delivery remain server-controlled. */
export const TNGO_ADVERTISING_ENQUIRY_ROUTE = Object.freeze({
  id: "tngo.advertising",
  label: "TNGo Advertising & Sponsorships",
});

export const TNGO_ENQUIRY_LIMITS = Object.freeze({
  name: 120, replyEmail: 254, country: 100, subject: 160, message: 2000,
});

export const TNGO_ENQUIRY_CONSENT = "I agree that TNGo may store this enquiry and my contact details and route them to its Advertising & Sponsorships team to respond. This does not subscribe me to marketing.";
