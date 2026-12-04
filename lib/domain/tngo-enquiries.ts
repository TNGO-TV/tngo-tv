/** Public intent descriptors only. Native company/team/stage IDs are server-owned. */
export type TngoEnquiryIntent = "creator" | "teaching" | "advertising" | "brand";

function descriptor(intent: TngoEnquiryIntent, label: string, team: string) {
  return Object.freeze({
    intent,
    id: `tngo.${intent}`,
    label,
    consent: `I agree that TNGo may store this enquiry and my contact details and route them to its ${team} team to respond. This does not subscribe me to marketing.`,
  });
}

export const TNGO_ENQUIRY_ROUTES = Object.freeze([
  descriptor("creator", "TNGo Creator Enquiries", "Creator Partnerships"),
  descriptor("teaching", "TNGo Teaching Partnerships", "Teaching Partners"),
  descriptor("advertising", "TNGo Advertising & Sponsorships", "Advertising & Sponsorships"),
  descriptor("brand", "TNGo Brand Partnerships", "Advertising & Sponsorships"),
]);

export function resolveTngoEnquiryRoute(value: unknown) {
  return TNGO_ENQUIRY_ROUTES.find((route) => route.intent === value);
}

export const TNGO_ADVERTISING_ENQUIRY_ROUTE = TNGO_ENQUIRY_ROUTES[2];

export const TNGO_ENQUIRY_LIMITS = Object.freeze({
  name: 120,
  replyEmail: 254,
  country: 100,
  subject: 160,
  message: 2000,
});

export const TNGO_ENQUIRY_CONSENT = TNGO_ADVERTISING_ENQUIRY_ROUTE.consent;
