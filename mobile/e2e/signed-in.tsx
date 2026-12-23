/** Stands in for src/trigger-auth.tsx in the throwaway build of the chat journey only. The person
 * is a made-up member of the isolated service, which also hands out the access token. */
import type { ReactNode } from "react";

const state = {
  isLoaded: true,
  isSignedIn: true,
  userId: "trigger:user_fixturesocial",
  getToken: async () => {
    const response = await fetch("https://tngo.tv/journey-token");
    return response.ok ? response.text() : null;
  },
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
};
export const TriggerAuthProvider = ({ children }: { children: ReactNode }) => children;
export const useTriggerAuth = () => state;
