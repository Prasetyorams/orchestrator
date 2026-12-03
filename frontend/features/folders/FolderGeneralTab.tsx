"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import { DetailField } from "@/components/ui/DetailField";
import { Button, Card, CardHeader, ErrorNotice } from "@/components/ui/primitives";
import { FolderDialog } from "@/features/folders/FolderDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

// ---------------------------------------------------------------------
// Umum
// ---------------------------------------------------------------------

export function GeneralTab({ folder }: { folder: FolderNode }) {
  const { t, tp } = useT();
  const router = useRouter();
  const client = useQueryClient();
  const { getPathName, select } = useFolder();
  const { can } = usePermissions();

  const [dialog, setDialog] = useState<"edit" | "createChild" | null>(null);
  const [error, setError] = useState("");

  const close = useCallback(() => setDialog(null), []);

  const remove = useMutation({
    mutationFn: () => OpenOrchestratorApi.deleteFolder(folder.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["folders"] });
      router.push("/");
    },
    onError: (e) => setError(errorText(e)),
  });

  const kind = folder.isDefault ? "Folder bawaan" : folder.personal ? "Folder pribadi" : "Folder bersama";

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader
          title={t("Folder ini")}
          action={
            !folder.personal && (can("folders.update") || can("folders.create")) ? (
              <div className="flex gap-1">
                {can("folders.update") ? (
                  <Button onClick={() => setDialog("edit")}>
                    <Pencil size={14} className="mr-1.5" />
                    {t("Ubah")}
                  </Button>
                ) : null}
                {can("folders.create") ? (
                  <Button onClick={() => setDialog("createChild")}>
                    <FolderPlus size={14} className="mr-1.5" />
                    {t("Subfolder baru")}
                  </Button>
                ) : null}
              </div>
            ) : undefined
          }
        />
        <dl className="grid gap-4 p-5 sm:grid-cols-2">
          <DetailField className="mt-0.5 break-words" label={t("Nama")} value={folder.personal ? t("Folder Saya") : folder.name} />
          <DetailField className="mt-0.5 break-words" label={t("Jenis")} value={t(kind)} />
          <DetailField className="mt-0.5 break-words" label={t("Jalur")} value={getPathName(folder.id)} />
          <DetailField className="mt-0.5 break-words" label={t("Dibuat")} value={dateTimeOf(folder.createdAt)} />
          <div className="sm:col-span-2">
            <DetailField className="mt-0.5 break-words" label={t("Keterangan")} value={tp(folder.description) || "-"} />
          </div>
        </dl>
      </Card>

      <Card>
        <CardHeader title={t("Tentang folder")} />
        <div className="space-y-2 p-5 text-sm text-muted">
          <p>{t("Proses, pemicu, antrean, aset, dan ember penyimpanan tinggal di satu folder.")}</p>
          <p>{t("Robot hanya mengambil pekerjaan dari folder tempat ia ditugaskan, kecuali pekerjaan yang menyebut namanya langsung.")}</p>
          <p>{t("Pekerjaan folder ini hanya berjalan di mesin yang terdaftar di tab Mesin.")}</p>
          <p>{t("Nama proses dan pemicu cukup unik di dalam folder. Nama antrean, aset, dan ember tetap unik untuk seluruh penyewa, karena robot memanggilnya lewat nama.")}</p>
        </div>

        {can("folders.delete") && !folder.isDefault ? (
          <div className="border-t border-line p-5">
            <Button
              className="text-danger"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(t("Hapus folder \"{0}\"? Folder harus sudah kosong; riwayat pekerjaannya pindah ke induknya.", folder.personal ? t("Folder Saya") : folder.name))) {
                  remove.mutate();
                }
              }}
            >
              <Trash2 size={14} className="mr-1.5" />
              {t("Hapus folder")}
            </Button>
            <ErrorNotice message={error} className="mt-3" />
          </div>
        ) : null}
      </Card>

      {dialog === "edit" ? <FolderDialog initial={folder} onClose={close} /> : null}
      {dialog === "createChild" ? <FolderDialog initialParent={folder.id} onClose={close} onDone={(id) => select(id)} /> : null}
    </div>
  );
}
