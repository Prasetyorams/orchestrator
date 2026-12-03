"use client";

import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CloudUpload } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { inputClass } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/primitives";
import { LibraryList } from "@/features/libraries/LibraryList";
import { UploadLibraryDialog } from "@/features/libraries/UploadLibraryDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Feed library seluruh penyewa (V20) — padanan feed Libraries di UiPath
 * Orchestrator. Satu untuk semua folder, seperti umpan paket. Izinnya izin
 * paket: library juga kode yang dijalankan robot.
 */
export function TenantLibrariesPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [isUploadOpen, setUploadOpen] = useState(false);
  const [searchText, setSearchText] = useState("");

  const close = useCallback(() => setUploadOpen(false), []);
  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["libraries"] });
  }, [client]);

  return (
    <div>
      <PageHeading
        title={t("Library")}
        context="tenant"
        actions={
          can("packages.create") ? (
            <Button variant="primary" onClick={() => setUploadOpen(true)}>
              <CloudUpload size={14} className="mr-1.5" />
              {t("Unggah Library")}
            </Button>
          ) : undefined
        }
      >
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder={t("Cari Id atau keterangan...")}
          aria-label={t("Cari Id atau keterangan...")}
          className={cn(inputClass, "w-64")}
        />
      </PageHeading>
      <LibraryList searchText={searchText} canDelete={can("packages.delete")} />
      {isUploadOpen ? <UploadLibraryDialog onClose={close} onDone={refresh} /> : null}
    </div>
  );
}
