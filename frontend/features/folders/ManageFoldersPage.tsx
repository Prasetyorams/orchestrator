"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FolderLock, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Button, Card, CardHeader, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { FolderDialog } from "@/features/folders/FolderDialog";
import { flattenTree } from "@/features/folders/folderTree";
import { usePermissions } from "@/hooks/usePermissions";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText, getErrorStatus } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { ManagedFolder } from "@/types/api";

/**
 * Pengelolaan folder seluruh penyewa: pohonnya, isinya, dan Folder Saya
 * setiap orang.
 *
 * Folder yang masih berisi tidak bisa dihapus dari sini — tombolnya mati dan
 * menjelaskan sebabnya — karena menghapus folder tidak boleh sekaligus
 * menghapus proses dan aset yang mungkin masih dijalankan robot.
 */
export function ManageFoldersPage() {
  const { t, tp } = useT();
  const { can } = usePermissions();
  const router = useRouter();
  const client = useQueryClient();
  const { select, isLoading } = useFolder();

  const [editing, setEditing] = useState<ManagedFolder | null>(null);
  const [newFolderParent, setNewFolderParent] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");

  const folders = useQuery({
    queryKey: ["folders", "manage"],
    queryFn: OpenOrchestratorApi.foldersManage,
    enabled: can("folders.read"),
    retry: false,
  });

  const sharedFolders = useMemo(() => (folders.data ?? []).filter((f) => !f.personal), [folders.data]);
  const personalFolder = useMemo(() => (folders.data ?? []).filter((f) => f.personal), [folders.data]);

  // Urutan pohon, dengan kedalaman untuk indentasi nama.
  const row = useMemo(() => {
    const byId = new Map(sharedFolders.map((f) => [f.id, f]));
    return flattenTree(sharedFolders).map((b) => ({ ...byId.get(b.node.id)!, depth: b.depth }));
  }, [sharedFolders]);

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteFolder,
    onSuccess: () => client.invalidateQueries({ queryKey: ["folders"] }),
    onError: (e) => setError(errorText(e)),
  });

  const close = useCallback(() => {
    setEditing(null);
    setNewFolderParent(undefined);
  }, []);

  function open(id: string) {
    select(id);
    router.push("/");
  }

  const content = (f: ManagedFolder) => f.processCount + f.triggerCount + f.queueCount + f.assetCount + f.bucketCount;

  function getDeleteBlockReason(f: ManagedFolder): string | null {
    if (f.isDefault) return t("Folder bawaan tidak bisa dihapus.");
    if (f.childCount > 0) return t("Masih punya subfolder.");
    if (content(f) > 0) return t("Masih berisi proses, pemicu, antrean, aset, atau ember.");
    return null;
  }

  if (isLoading) return <p className="text-sm text-muted">{t("Memuat...")}</p>;

  if (!can("folders.read") || getErrorStatus(folders.error) === 403) {
    return (
      <div>
        <PageHeading title={t("Folder|tab")} context="tenant" />
        <ErrorNotice message={t("Peran Anda tidak mengizinkan membuka halaman ini.")} />
      </div>
    );
  }

  return (
    <div>
      <PageHeading
        title={t("Folder|tab")}
        context="tenant"
        actions={
          can("folders.create") ? (
            <Button variant="primary" onClick={() => setNewFolderParent(null)}>
              <FolderPlus size={15} className="mr-1.5" />
              {t("Folder baru")}
            </Button>
          ) : null
        }
      />

      <ErrorNotice message={error || (folders.isError ? errorText(folders.error) : "")} className="mb-4" />

      <Card>
        <DataTable
          data={row}
          itemKey={(f) => f.id}
          pageSize={0}
          onOpen={(f) => open(f.id)}
          empty={folders.isLoading ? "Memuat..." : "Belum ada folder."}
          columns={[
            {
              title: "Nama",
              cells: (f) => (
                <div style={{ paddingLeft: f.depth * 18 }}>
                  <p className="font-medium text-ink">
                    {f.name}
                    {f.isDefault ? (
                      <span className="ml-2 rounded-full bg-brandSoft px-2 py-0.5 text-[11px] font-medium text-brand">
                        {t("bawaan")}
                      </span>
                    ) : null}
                  </p>
                  {f.description ? <p className="text-xs text-muted">{tp(f.description)}</p> : null}
                </div>
              ),
            },
            { title: "Proses", cells: (f) => <span className="tabular-nums">{f.processCount}</span> },
            { title: "Antrean", cells: (f) => <span className="tabular-nums">{f.queueCount}</span> },
            { title: "Aset", cells: (f) => <span className="tabular-nums">{f.assetCount}</span> },
            { title: "Pengguna", cells: (f) => <span className="tabular-nums">{f.userCount}</span> },
            { title: "Robot", cells: (f) => <span className="tabular-nums">{f.robotCount}</span> },
            { title: "Dibuat", cells: (f) => <span className="text-muted">{dateTimeOf(f.createdAt)}</span> },
            {
              title: "",
              cells: (f) => {
                const reason = getDeleteBlockReason(f);

                return (
                  <div className="flex justify-end gap-0.5">
                    <IconButton label={t("Buka folder ini")} onClick={() => open(f.id)}>
                      <ArrowRight size={16} />
                    </IconButton>
                    {can("folders.create") ? (
                      <IconButton label={t("Subfolder baru")} onClick={() => setNewFolderParent(f.id)}>
                        <FolderPlus size={16} />
                      </IconButton>
                    ) : null}
                    {can("folders.update") ? (
                      <IconButton label={t("Ubah")} onClick={() => setEditing(f)}>
                        <Pencil size={15} />
                      </IconButton>
                    ) : null}
                    {can("folders.delete") ? (
                      <IconButton
                        label={reason ?? t("Hapus")}
                        tone="danger"
                        disabled={!!reason}
                        onClick={() => {
                          if (window.confirm(t("Hapus folder \"{0}\"? Riwayat pekerjaannya pindah ke induknya.", f.name))) {
                            remove.mutate(f.id);
                          }
                        }}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    ) : null}
                  </div>
                );
              },
            },
          ]}
        />
      </Card>

      <Card className="mt-5">
        <CardHeader
          title={t("Folder Saya milik pengguna")}
          subtitle={t("Folder pribadi hanya terlihat oleh pemiliknya. Yang kosong ikut terhapus saat penggunanya dihapus.")}
        />
        <DataTable
          data={personalFolder}
          itemKey={(f) => f.id}
          pageSize={0}
          empty="Belum ada yang membuka Folder Saya."
          columns={[
            {
              title: "Pemilik",
              cells: (f) => (
                <span className="flex items-center gap-2 font-medium">
                  <FolderLock size={14} className="text-muted" />@{f.ownerUsername ?? "?"}
                </span>
              ),
            },
            { title: "Proses", cells: (f) => <span className="tabular-nums">{f.processCount}</span> },
            { title: "Aset", cells: (f) => <span className="tabular-nums">{f.assetCount}</span> },
            { title: "Robot", cells: (f) => <span className="tabular-nums">{f.robotCount}</span> },
            { title: "Dibuat", cells: (f) => <span className="text-muted">{dateTimeOf(f.createdAt)}</span> },
            {
              title: "",
              cells: (f) => {
                const empty = content(f) === 0;

                return !can("folders.delete") ? null : (
                  <div className="flex justify-end">
                    <IconButton
                      label={empty ? t("Hapus") : t("Masih berisi proses, pemicu, antrean, aset, atau ember.")}
                      tone="danger"
                      disabled={!empty}
                      onClick={() => {
                        if (window.confirm(t("Hapus Folder Saya milik \"{0}\"?", f.ownerUsername ?? "?"))) {
                          remove.mutate(f.id);
                        }
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  </div>
                );
              },
            },
          ]}
        />
      </Card>

      {editing ? <FolderDialog initial={editing} onClose={close} /> : null}
      {newFolderParent !== undefined ? <FolderDialog initialParent={newFolderParent} onClose={close} /> : null}
    </div>
  );
}
