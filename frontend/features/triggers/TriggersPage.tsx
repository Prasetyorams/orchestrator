"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { FolderRequired, Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { TriggerDialog } from "@/features/triggers/TriggerDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Trigger } from "@/types/api";

export function TriggersPage() {
  return <FolderRequired>{(folder) => <TriggersContent folder={folder} />}</FolderRequired>;
}

function TriggersContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [editing, setEditing] = useState<Trigger | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [error, setError] = useState("");

  const trigger = useQuery({
    queryKey: ["triggers", folder.id],
    queryFn: () => OpenOrchestratorApi.triggers(folder.id),
    refetchInterval: 10_000,
  });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["triggers"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const toggleTrigger = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.toggleTrigger(name, folder.id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const remove = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.deleteTrigger(name, folder.id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const close = useCallback(() => {
    setNewValue(false);
    setEditing(null);
  }, []);

  return (
    <div>
      <Toolbar
        actions={
          can("triggers.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah pemicu")}
            </Button>
          ) : null
        }
      />

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={trigger.data ?? []}
          itemKey={(p) => p.name}
          onOpen={can("triggers.update") ? setEditing : undefined}
          empty={trigger.isLoading ? "Memuat..." : "Belum ada pemicu di folder ini."}
          columns={[
            { title: "Nama", cells: (p) => <span className="font-medium">{p.name}</span>, sortValue: (p) => p.name },
            { title: "Proses|satu", cells: (p) => p.processName, sortValue: (p) => p.processName },
            {
              title: "Jadwal",
              cells: (p) =>
                p.type === "Queue" ? (
                  <span className="text-muted">
                    {t("Antrean {0} (min {1}, maks {2} job)", p.queueName ?? "?", p.minNumberOfItems ?? 1,
                      p.maxNumberOfPendingAndRunningJobsAllowed ?? 1)}
                  </span>
                ) : p.cron ? (
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{p.cron}</code>
                ) : (
                  <span className="text-muted">{t("tiap {0} menit", p.intervalMinutes)}</span>
                ),
              sortValue: (p) => (p.type === "Queue" ? `q:${p.queueName}` : (p.cron ?? `${p.intervalMinutes}m`)),
            },
            { title: "Zona Waktu", cells: (p) => <span className="text-muted">{p.timezone}</span>, sortValue: (p) => p.timezone },
            {
              title: "Hari Non-Kerja",
              cells: (p) => <span className="text-muted">{p.calendarName ?? "-"}</span>,
              sortValue: (p) => p.calendarName ?? "",
            },
            {
              title: "Status",
              cells: (p) => (
                <Badge value={p.enabled ? "AVAILABLE" : "STOPPED"} label={t(p.enabled ? "Aktif" : "Nonaktif")} />
              ),
              sortValue: (p) => String(p.enabled),
            },
            {
              title: "Jalan Berikutnya",
              cells: (p) => <span className="text-muted">{dateTimeOf(p.nextRunAt)}</span>,
              sortValue: (p) => p.nextRunAt,
            },
            {
              title: "Jalan Terakhir",
              cells: (p) => <span className="text-muted">{dateTimeOf(p.lastRunAt)}</span>,
              sortValue: (p) => p.lastRunAt,
            },
            {
              title: "",
              cells: (p) => (
                <div className="flex justify-end gap-0.5">
                  {can("triggers.update") ? (
                    <>
                      <IconButton
                        label={p.enabled ? t("Matikan") : t("Nyalakan")}
                        tone={p.enabled ? "default" : "ok"}
                        onClick={() => toggleTrigger.mutate(p.name)}
                      >
                        {p.enabled ? <PowerOff size={16} /> : <Power size={16} />}
                      </IconButton>
                      <IconButton label={t("Ubah")} onClick={() => setEditing(p)}>
                        <Pencil size={15} />
                      </IconButton>
                    </>
                  ) : null}
                  {can("triggers.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${p.name}"?`)) remove.mutate(p.name);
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
        {t("Pemicu tinggal di folder prosesnya: memindah proses ke folder lain ikut memindah pemicunya.")}
      </p>

      {newValue || editing ? (
        <TriggerDialog key={editing?.name ?? "baru"} initial={editing} folder={folder} onClose={close} onDone={refresh} />
      ) : null}
    </div>
  );
}
