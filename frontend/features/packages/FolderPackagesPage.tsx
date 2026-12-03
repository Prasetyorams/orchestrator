"use client";

import Link from "next/link";
import { FolderRequired } from "@/components/layout/PageLayout";
import { PackageList } from "@/features/packages/PackageList";
import { useT } from "@/lib/i18n";

/**
 * Paket di dalam folder: yang DIPAKAI proses folder ini.
 *
 * Paket sendiri tidak tinggal di folder — umpannya satu untuk seluruh
 * penyewa, seperti umpan penyewa di Orchestrator — jadi daftar lengkapnya ada
 * di Tenant › Paket.
 */
export function FolderPackagesPage() {
  const { t } = useT();

  return (
    <FolderRequired>
      {(folder) => (
        <div>
          <p className="mb-4 text-sm text-muted">
            {t("Paket yang dipakai proses di folder ini.")}{" "}
            <Link href="/tenant/packages" className="font-medium text-brand hover:underline">
              {t("Lihat seluruh umpan paket")}
            </Link>
          </p>
          <PackageList folderId={folder.id} />
        </div>
      )}
    </FolderRequired>
  );
}
