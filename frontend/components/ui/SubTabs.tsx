"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import type { SubTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * Tab kedua di dalam sebuah bagian — Proses, Pekerjaan, Pemicu, Paket di
 * bawah Automations — seperti tab halaman di Orchestrator.
 *
 * Dicocokkan PERSIS: /tenant/users adalah awalan dari /tenant/users/roles,
 * dan dengan awalan kedua tab akan tampak aktif bersamaan.
 */
export function SubTabs({ items }: { items: SubTab[] }) {
  const pathname = usePathname();
  const { t } = useT();
  const { can } = usePermissions();

  // Sub-tab yang tidak boleh dibuka tidak ditawarkan. Yang sedang dibuka
  // tetap tampil — orangnya sampai ke sana lewat alamat langsung, dan tab
  // yang aktif harus tetap terlihat di atas pesan penolakannya.
  const visibleTabs = items.filter((item) => !item.permission || can(item.permission) || pathname === item.href);

  return (
    <nav aria-label={t("Bagian")} className="no-scrollbar mb-5 flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_rgb(var(--c-line))]">
      {visibleTabs.map((item) => {
        const active = pathname === item.href;

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm transition",
              active
                ? "border-brand font-medium text-brand"
                : "border-transparent text-muted hover:border-slate-300 hover:text-ink",
            )}
          >
            {t(item.label)}
          </Link>
        );
      })}
    </nav>
  );
}
