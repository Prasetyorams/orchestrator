"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderInput, FolderOpen, Trash2 } from "lucide-react";
import { FolderRequired, PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { BucketDialog, FilesDialog } from "@/features/buckets/BucketDialogs";
import { MoveDialog } from "@/features/folders/MoveDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf, formatFileSize } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Bucket, FolderNode } from "@/types/api";

/**
 * Ember penyimpanan: berkas yang dipakai bersama oleh proses — masukan,
 * keluaran, lampiran — seperti Storage Buckets di Orchestrator.
 */
export function BucketsPage() {
  return <FolderRequired>{(folder) => <BucketsContent folder={folder} />}</FolderRequired>;
}

function BucketsContent({ folder }: { folder: FolderNode }) {
  const { t, tp } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [detail, setDetail] = useState<Bucket | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [moving, setMoving] = useState<Bucket | null>(null);
  const [error, setError] = useState("");

  const bucket = useQuery({ queryKey: ["buckets", folder.id], queryFn: () => OpenOrchestratorApi.buckets(folder.id) });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["buckets"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteBucket,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const closeNew = useCallback(() => setNewValue(false), []);

  return (
    <div>
      <PageHeading
        title={t("Ember Penyimpanan")}
        actions={
          can("buckets.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah ember")}
            </Button>
          ) : null
        }
      />

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={bucket.data ?? []}
          itemKey={(g) => g.name}
          onOpen={setDetail}
          empty={bucket.isLoading ? "Memuat..." : "Belum ada ember penyimpanan di folder ini."}
          columns={[
            { title: "Nama", cells: (g) => <span className="font-medium">{g.name}</span>, sortValue: (g) => g.name },
            {
              title: "Keterangan",
              cells: (g) => <span className="text-muted">{g.description ? tp(g.description) : "-"}</span>,
            },
            { title: "Berkas", cells: (g) => <span className="tabular-nums">{g.fileCount}</span>, sortValue: (g) => g.fileCount },
            {
              title: "Ukuran",
              cells: (g) => <span className="tabular-nums text-muted">{formatFileSize(g.totalBytes)}</span>,
              sortValue: (g) => g.totalBytes,
            },
            {
              title: "Dibuat",
              cells: (g) => <span className="text-muted">{dateTimeOf(g.createdAt)}</span>,
              sortValue: (g) => g.createdAt,
            },
            {
              title: "",
              cells: (g) => (
                <div className="flex justify-end gap-0.5">
                  <IconButton label={t("Buka isinya")} onClick={() => setDetail(g)}>
                    <FolderOpen size={16} />
                  </IconButton>
                  {can("buckets.update") ? (
                    <IconButton label={t("Pindahkan ke folder lain")} onClick={() => setMoving(g)}>
                      <FolderInput size={16} />
                    </IconButton>
                  ) : null}
                  {can("buckets.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(t("Hapus ember \"{0}\" beserta {1} berkasnya?", g.name, g.fileCount))) {
                          remove.mutate(g.name);
                        }
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Berkas yang dipakai bersama oleh proses — masukan, keluaran, lampiran. Klik ganda untuk melihat isinya.")}
      </p>

      <FilesDialog bucket={detail} onClose={() => setDetail(null)} />

      {newValue ? <BucketDialog folder={folder} onClose={closeNew} onDone={refresh} /> : null}

      {moving ? (
        <MoveDialog
          title={t("Pindahkan ember \"{0}\"", moving.name)}
          description={t("Berkas-berkasnya ikut pindah bersama embernya.")}
          currentFolder={folder.id}
          onClose={() => setMoving(null)}
          onMove={async (destination) => {
            await OpenOrchestratorApi.moveBucket(moving.name, destination);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
