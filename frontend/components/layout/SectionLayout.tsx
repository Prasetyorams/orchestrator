"use client";

import type { ReactNode } from "react";
import { PageHeading } from "@/components/layout/PageLayout";
import { SubTabs } from "@/components/ui/SubTabs";
import { useT } from "@/lib/i18n";
import type { SubTab } from "@/lib/navigation";

/**
 * Kepala sebuah bagian yang punya beberapa halaman — Automations,
 * Pemantauan, Pengguna, Robot: tempatnya, judulnya, lalu tab halamannya.
 * Halaman di dalamnya cukup menggambar isinya sendiri.
 */
export function SectionLayout({
  title,
  subTabs,
  context = "folder",
  children,
}: {
  title: string;
  subTabs: SubTab[];
  context?: "folder" | "tenant";
  children: ReactNode;
}) {
  const { t } = useT();

  return (
    <>
      <PageHeading title={t(title)} context={context} />
      <SubTabs items={subTabs} />
      {children}
    </>
  );
}
