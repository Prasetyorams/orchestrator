"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, FolderMinus, Plus } from "lucide-react";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { useNotify } from "@/components/ui/Notifications";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { AddMachineDialog, MachineDetailsDialog } from "@/features/folders/FolderMachineDialogs";
import { describeRuntimes, getTotalRuntimes, refreshFolderMachines } from "@/features/folders/folderMachines";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderMachine, FolderMembers, FolderNode } from "@/types/api";

/**
 * Mesin yang terdaftar di folder ini. Hanya mesin ini yang menjalankan job
 * folder ini — robot folder ini di mesin lain tidak mengambilnya.
 * "Hapus dari Folder" hanya memutus pendaftarannya; mesinnya sendiri tetap
 * ada, dan dihapus (kalau perlu) dari halaman Mesin.
 */
export function MachinesTab({ folder, members, machine }: { folder: FolderNode; members: FolderMembers; machine: FolderMachine[] }) {
  const { t } = useT();
  const client = useQueryClient();
  const notify = useNotify();
  const canConfigure = members.canManageMachines;
  const folderName = folder.personal ? t("Folder Saya") : folder.name;

  const [isAdding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<FolderMachine | null>(null);
  const [removing, setRemoving] = useState<FolderMachine | null>(null);
  const [deleteError, setDeleteError] = useState("");

  const remove = useMutation({
    mutationFn: (m: FolderMachine) => OpenOrchestratorApi.removeFolderMachine(folder.id, m.id),
    onSuccess: () => {
      setRemoving(null);
      refreshFolderMachines(client, folder.id);
      notify(t("Machine berhasil dihapus dari Folder."));
    },
    onError: (e) => setDeleteError(errorText(e)),
  });

  return (
    <div className="space-y-4">
      {canConfigure ? (
        <div>
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={14} className="mr-1.5" />
            {t("Tambah Mesin")}
          </Button>
        </div>
      ) : null}

      <Card>
        <DataTable
          data={machine}
          itemKey={(m) => m.id}
          pageSize={0}
          onOpen={(m) => setViewing(m)}
          empty="Belum ada mesin yang terdaftar di folder ini. Job folder ini akan menunggu sampai ada."
          columns={[
            { title: "Nama Mesin", cells: (m) => <span className="font-medium">{m.name}</span>, sortValue: (m) => m.name.toLowerCase() },
            { title: "Nama Host", cells: (m) => <span className="text-muted">{m.hostname ?? "-"}</span>, sortValue: (m) => m.hostname ?? "" },
            { title: "Tipe", cells: (m) => m.type, sortValue: (m) => m.type },
            { title: "Status|mesin", cells: (m) => <Badge value={m.status} />, sortValue: (m) => m.status },
            {
              title: "Runtime",
              cells: (m) => {
                const details = describeRuntimes(m.runtimes, t);
                return (
                  <span title={details || undefined}>
                    <span className="font-medium">{getTotalRuntimes(m.runtimes)}</span>
                    {details ? <span className="ml-1.5 text-xs text-muted">{details}</span> : null}
                  </span>
                );
              },
              sortValue: (m) => getTotalRuntimes(m.runtimes),
            },
            {
              title: "",
              cells: (m) => (
                <div className="flex justify-end">
                  <ActionMenu
                    label={t("Aksi untuk {0}", m.name)}
                    item={[
                      { label: t("Lihat"), icon: Eye, onSelect: () => setViewing(m) },
                      { separator: true },
                      {
                        label: t("Hapus dari Folder"),
                        icon: FolderMinus,
                        isDanger: true,
                        disabled: !canConfigure,
                        hint: canConfigure ? undefined : t("Hanya pengelola folder yang bisa mengatur mesin folder ini."),
                        onSelect: () => {
                          setDeleteError("");
                          setRemoving(m);
                        },
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>

      <p className="text-xs text-muted">
        {t("Mesin baru selalu terdaftar di folder Shared. Subfolder baru mewarisi mesin induknya saat dibuat. Job yang sedang berjalan tidak dihentikan saat mesinnya dihapus dari folder.")}
      </p>

      {isAdding ? <AddMachineDialog folder={folder} onClose={() => setAdding(false)} /> : null}
      {viewing ? <MachineDetailsDialog machine={viewing} onClose={() => setViewing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title={t("Hapus dari Folder")}
          label={t("Hapus|dari folder")}
          isDanger
          isBusy={remove.isPending}
          error={deleteError}
          onConfirm={() => remove.mutate(removing)}
          onClose={() => setRemoving(null)}
        >
          <p>{t("Apakah Anda yakin ingin menghapus Machine {0} dari Folder {1}?", removing.name, folderName)}</p>
          <p className="text-muted">
            {t("Machine tidak akan dihapus dari sistem. Machine hanya tidak lagi tersedia pada Folder ini.")}
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
