"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderInput, ListChecks, Timer, Trash2 } from "lucide-react";
import { FolderRequired, PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { MoveDialog } from "@/features/folders/MoveDialog";
import { QueueDialog, QueueItemsDialog, QueueSlaDialog } from "@/features/queues/QueueDialogs";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Queue } from "@/types/api";

export function QueuesPage() {
  return <FolderRequired>{(folder) => <QueuesContent folder={folder} />}</FolderRequired>;
}

function QueuesContent({ folder }: { folder: FolderNode }) {
  const { t, tp } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [detail, setDetail] = useState<Queue | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [moving, setMoving] = useState<Queue | null>(null);
  const [slaQueue, setSlaQueue] = useState<Queue | null>(null);
  const [error, setError] = useState("");

  const queue = useQuery({
    queryKey: ["queues", folder.id],
    queryFn: () => OpenOrchestratorApi.queues(folder.id),
    refetchInterval: 10_000,
  });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["queues"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteQueue,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const closeNew = useCallback(() => setNewValue(false), []);

  return (
    <div>
      <PageHeading
        title={t("Queues")}
        actions={
          can("queues.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah antrean")}
            </Button>
          ) : null
        }
      />

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={queue.data ?? []}
          itemKey={(q) => q.name}
          onOpen={setDetail}
          empty={queue.isLoading ? "Memuat..." : "Belum ada antrean di folder ini."}
          columns={[
            {
              title: "Nama",
              cells: (q) => (
                <div>
                  <p className="font-medium">{q.name}</p>
                  {q.description ? <p className="text-xs text-muted">{tp(q.description)}</p> : null}
                </div>
              ),
              sortValue: (q) => q.name,
            },
            { title: "Baru", cells: (q) => <span className="tabular-nums">{q.newCount}</span>, sortValue: (q) => q.newCount },
            {
              title: "Diproses",
              cells: (q) => <span className="tabular-nums text-info">{q.inProgressCount}</span>,
              sortValue: (q) => q.inProgressCount,
            },
            {
              title: "Berhasil",
              cells: (q) => <span className="tabular-nums text-ok">{q.successfulCount}</span>,
              sortValue: (q) => q.successfulCount,
            },
            {
              title: "Gagal",
              cells: (q) => (
                <span className={q.failedCount > 0 ? "tabular-nums text-danger" : "tabular-nums"}>{q.failedCount}</span>
              ),
              sortValue: (q) => q.failedCount,
            },
            { title: "Total", cells: (q) => <span className="tabular-nums">{q.totalCount}</span>, sortValue: (q) => q.totalCount },
            {
              title: "Percobaan",
              cells: (q) => <span className="text-muted">{t("maks {0}", q.maxRetries)}</span>,
              sortValue: (q) => q.maxRetries,
            },
            {
              title: "",
              cells: (q) => (
                <div className="flex justify-end gap-0.5">
                  <IconButton label={t("Lihat butir")} onClick={() => setDetail(q)}>
                    <ListChecks size={16} />
                  </IconButton>
                  {can("queues.update") ? (
                    <>
                      <IconButton label={t("Atur SLA")} onClick={() => setSlaQueue(q)}>
                        <Timer size={16} />
                      </IconButton>
                      <IconButton label={t("Pindahkan ke folder lain")} onClick={() => setMoving(q)}>
                        <FolderInput size={16} />
                      </IconButton>
                    </>
                  ) : null}
                  {can("queues.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        // Jumlahnya disebut: butirnya ikut terhapus, dan tidak
                        // ada jalan untuk mengembalikannya.
                        if (window.confirm(t("Hapus antrean \"{0}\" beserta {1} butirnya?", q.name, q.totalCount))) {
                          remove.mutate(q.name);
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

      <p className="mt-3 text-xs text-muted">{t("Klik ganda pada barisnya untuk melihat butir-butirnya.")}</p>

      <QueueItemsDialog queue={detail} onClose={() => setDetail(null)} />

      {newValue ? <QueueDialog folder={folder} onClose={closeNew} onDone={refresh} /> : null}

      {slaQueue ? <QueueSlaDialog queue={slaQueue} onClose={() => setSlaQueue(null)} onDone={refresh} /> : null}

      {moving ? (
        <MoveDialog
          title={t("Pindahkan antrean \"{0}\"", moving.name)}
          description={t("Butir-butirnya ikut pindah bersama antreannya.")}
          currentFolder={folder.id}
          onClose={() => setMoving(null)}
          onMove={async (destination) => {
            await OpenOrchestratorApi.moveQueue(moving.name, destination);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
