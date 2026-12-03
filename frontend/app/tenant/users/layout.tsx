import type { ReactNode } from "react";
import { SectionLayout } from "@/components/layout/SectionLayout";
import { SUB_TABS } from "@/lib/navigation";

export default function UsersLayout({ children }: { children: ReactNode }) {
  return (
    <SectionLayout title="Pengguna" subTabs={SUB_TABS.tenantUsers} context="tenant">
      {children}
    </SectionLayout>
  );
}
