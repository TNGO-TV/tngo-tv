import { AgeGateBoundary } from "../age-gate";
import "./social.css";
import { SocialAccessPrompts } from "./access-prompts";
export default function SocialLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      <SocialAccessPrompts />
      {children}
    </>
  );
}
