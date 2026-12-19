import type { ReactNode } from "react";
import { DashboardShell } from "../brand-studio/studio-frame";
import { AccountNavigation } from "./account-navigation";
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell name="Member account" navigation={<AccountNavigation />} nestedContent>
      {children}
    </DashboardShell>
  );
}
