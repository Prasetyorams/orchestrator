"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { FOLDER_TABS, getContextFor, getVisibleTabs, isTabActive, TENANT_TABS } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Baris tab di atas isi halaman: tab fitur milik konteks yang sedang dibuka.
 *
 * Konteksnya dipilih di bilah kiri, bukan di sini — seperti Orchestrator:
 * mengklik sebuah folder membuka isi folder itu, mengklik penyewa di puncak
 * bilah membuka pengelolaan penyewa. Dua tombol konteks di baris ini hanya
 * mengulang pilihan yang sudah terlihat di sebelahnya.
 *
 * Tab yang tidak boleh dibuka peran orangnya tidak ditampilkan sama sekali.
 */
export function NavBar() {
  const pathname = usePathname();
  const { t } = useT();
  const { can } = usePermissions();

  const tabs = getVisibleTabs(getContextFor(pathname) === "tenant" ? TENANT_TABS : FOLDER_TABS, can);

  return (
    <nav
      aria-label={t("Menu utama")}
      className="no-scrollbar flex h-12 shrink-0 items-stretch overflow-x-auto border-b border-line bg-card px-1 sm:px-2"
    >
      {tabs.map((tab) => {
        const active = isTabActive(tab, pathname);
        const Icon = tab.icon;

        return (
          <Link
            key={tab.prefix}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 whitespace-nowrap border-b-[3px] px-3 pt-[3px] text-sm transition",
              active
                ? "border-brand font-semibold text-brand"
                : "border-transparent text-ink/80 hover:bg-slate-50 hover:text-ink",
            )}
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.9} />
            {t(tab.label)}
          </Link>
        );
      })}
    </nav>
  );
}
