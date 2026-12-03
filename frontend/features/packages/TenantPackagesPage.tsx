"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudUpload } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/primitives";
import { PackageList } from "@/features/packages/PackageList";
import { UploadPackageDialog } from "@/features/packages/UploadPackageDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";

/**
 * Umpan paket seluruh penyewa — satu untuk semua folder. Proses di folder
 * mana pun memilih paketnya dari sini.
 *
 * Dua jalan masuk ke umpan yang sama: Terbitkan dari OpenStudio, dan Unggah
 * Paket di sini (V17) untuk paket yang sudah jadi.
 */
export function TenantPackagesPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [isUploadOpen, setUploadOpen] = useState(false);

  const close = useCallback(() => setUploadOpen(false), []);
  // Proses ikut berubah: unggahan membuat proses baru atau memindah versinya.
  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["packages"] });
    client.invalidateQueries({ queryKey: ["processes"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  return (
    <div>
      <PageHeading
        title={t("Paket")}
        context="tenant"
        actions={
          can("packages.create") ? (
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              <CloudUpload size={14} className="mr-1.5" />
              {t("Unggah Paket")}
            </Button>
          ) : undefined
        }
      />
      <PackageList canDelete={can("packages.delete")} />
      {isUploadOpen ? <UploadPackageDialog onClose={close} onDone={refresh} /> : null}
    </div>
  );
}
