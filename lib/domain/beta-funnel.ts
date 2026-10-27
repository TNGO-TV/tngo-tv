export const betaFunnelEvents=['invite_sent','invite_accepted','signup_completed','onboarding_completed','first_play','first_flare','first_enrol','feedback_sent'] as const;
export type BetaFunnelEvent=typeof betaFunnelEvents[number];
