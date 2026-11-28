import { AgeGateBoundary } from "../age-gate";
import "./social.css";
export default function SocialLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      {children}
    </>
  );
}
