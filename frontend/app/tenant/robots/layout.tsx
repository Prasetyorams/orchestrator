import type { ReactNode } from "react";
import { SectionLayout } from "@/components/layout/SectionLayout";
import { SUB_TABS } from "@/lib/navigation";

export default function RobotsLayout({ children }: { children: ReactNode }) {
  return (
    <SectionLayout title="Robot" subTabs={SUB_TABS.tenantRobots} context="tenant">
      {children}
    </SectionLayout>
  );
}
