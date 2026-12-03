import type { ReactNode } from "react";
import { SectionLayout } from "@/components/layout/SectionLayout";
import { SUB_TABS } from "@/lib/navigation";

export default function AutomationLayout({ children }: { children: ReactNode }) {
  return (
    <SectionLayout title="Automations" subTabs={SUB_TABS.automation}>
      {children}
    </SectionLayout>
  );
}
