"use client";
import type { SocialProfile } from "../../lib/domain/social";
import { EncryptionExplainer } from "./encryption-explainer";

export function MessagesScreen(_props: { me: SocialProfile; peerId?: string }) {
  return <EncryptionExplainer />;
}
export function MessageView(_props: {
  me: SocialProfile;
  peerId?: string;
  initialFlare: string | null;
}) {
  return <EncryptionExplainer />;
}
