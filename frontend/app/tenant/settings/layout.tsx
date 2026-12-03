import type { ReactNode } from "react";
import { SectionLayout } from "@/components/layout/SectionLayout";
import { SUB_TABS } from "@/lib/navigation";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <SectionLayout title="Setelan" subTabs={SUB_TABS.tenantSettings} context="tenant">
      {children}
    </SectionLayout>
  );
}
