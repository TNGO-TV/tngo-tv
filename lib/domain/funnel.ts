export const funnelEvents=['invite_sent','invite_accepted','signup_completed','onboarding_completed','first_play','first_flare','first_enrol','feedback_sent'] as const;
export type FunnelEvent=typeof funnelEvents[number];
