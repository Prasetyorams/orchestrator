import type { ReactNode } from "react";
import { SectionLayout } from "@/components/layout/SectionLayout";
import { SUB_TABS } from "@/lib/navigation";

export default function MonitoringLayout({ children }: { children: ReactNode }) {
  return (
    <SectionLayout title="Pemantauan" subTabs={SUB_TABS.monitoring}>
      {children}
    </SectionLayout>
  );
}
