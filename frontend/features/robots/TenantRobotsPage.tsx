"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import { Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { RobotJobs } from "@/features/jobs/RobotJobs";
import { RobotDialog } from "@/features/robots/RobotDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Robot } from "@/types/api";

/**
 * Semua robot penyewa, dengan folder tempat masing-masing ditugaskan.
 *
 * Robot tidak tinggal di satu folder: satu mesin bisa melayani beberapa
 * folder. Menugaskannya ada di Setelan setiap folder; di sini robotnya
 * dilihat, disetel, dan, kalau sudah tidak dipakai, dihapus.
 *
 * Robot UNATTENDED didaftarkan di sini: diikat ke mesin yang Robot Agent-nya
 * akan melayaninya, beserta akun Windows yang dipakai agent untuk login.
 * Sandi Windows hanya bisa ditulis — dasbor tidak pernah menerimanya kembali.
 */
export function TenantRobotsPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<{ robot: Robot | null } | null>(null);

  const robots = useQuery({ queryKey: ["robots", "semua"], queryFn: () => OpenOrchestratorApi.robots(), refetchInterval: 10_000 });
  const refresh = () => client.invalidateQueries({ queryKey: ["robots"] });

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteRobot,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div>
      <Toolbar
        actions={
          can("robots.create") ? (
            <Button variant="primary" onClick={() => setDialog({ robot: null })}>
              <Plus size={16} />
              {t("Tambah robot")}
            </Button>
          ) : null
        }
      >
        <p className="text-sm text-muted">
          {t(
            "Robot mendaftarkan dirinya sendiri saat Open Assistant berdenyut pertama kali, dan langsung ditugaskan ke folder Shared.",
          )}{" "}
          {t("Robot unattended ditambahkan di sini dan diikat ke mesin Robot Agent-nya.")}
        </p>
      </Toolbar>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={robots.data ?? []}
          itemKey={(r) => r.name}
          empty={robots.isLoading ? "Memuat..." : "Belum ada robot yang mendaftar."}
          columns={[
            {
              title: "Nama",
              cells: (r) => (
                <span className="flex items-center gap-1.5 font-medium">
                  {r.name}
                  {r.needsAttention ? (
                    <span title={t("Perlu perhatian: {0}", r.needsAttention)} className="text-danger">
                      <AlertTriangle size={14} />
                    </span>
                  ) : null}
                </span>
              ),
              sortValue: (r) => r.name,
            },
            { title: "Mesin|satu", cells: (r) => <span className="text-muted">{r.machineName ?? "-"}</span>, sortValue: (r) => r.machineName },
            { title: "Tipe", cells: (r) => r.type, sortValue: (r) => r.type },
            {
              title: "Sesi Windows",
              cells: (r) => <SessionCell robot={r} />,
            },
            {
              title: "Pekerjaan|satu",
              cells: (r) => <RobotJobs robot={r} />,
            },
            {
              title: "Folder",
              cells: (r) =>
                r.folders?.length ? (
                  <span className="text-muted" title={r.folders.join(", ")}>
                    {r.folders.length > 3 ? `${r.folders.slice(0, 3).join(", ")} +${r.folders.length - 3}` : r.folders.join(", ")}
                  </span>
                ) : (
                  <span className="text-warn">{t("Tidak di folder mana pun")}</span>
                ),
            },
            {
              title: "Denyut",
              cells: (r) => <span className="text-muted">{dateTimeOf(r.lastHeartbeatAt)}</span>,
              sortValue: (r) => r.lastHeartbeatAt,
            },
            { title: "Status", cells: (r) => <Badge value={r.status} />, sortValue: (r) => r.status },
            {
              title: "",
              cells: (r) => (
                <div className="flex justify-end gap-1">
                  {can("robots.create") ? (
                    <IconButton label={t("Ubah")} onClick={() => setDialog({ robot: r })}>
                      <Pencil size={16} />
                    </IconButton>
                  ) : null}
                  {can("robots.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${r.name}"?`)) remove.mutate(r.name);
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

      {dialog ? <RobotDialog robot={dialog.robot} onClose={() => setDialog(null)} onDone={refresh} /> : null}
    </div>
  );
}

/** Sesi Windows menurut Robot Agent: nomor, keadaan, dan alasan kalau belum siap. */
function SessionCell({ robot }: { robot: Robot }) {
  const { t, tp } = useT();

  if (!robot.machineId) return <span className="text-muted">-</span>;
  if (!robot.agentState) return <span className="text-muted">{t("Belum ada kabar dari agent")}</span>;

  const isReady = robot.sessionReady !== false && robot.agentState !== "Error";
  const description = robot.reasonText ? tp(robot.reasonText) : robot.reasonCode;

  return (
    <span className="flex flex-col">
      <span className="flex items-center gap-2">
        <Badge value={isReady ? "AVAILABLE" : "STOPPING"} label={t(isReady ? "Siap" : "Belum siap")} />
        <span className="text-xs text-muted">
          {robot.sessionState ?? "-"}
          {robot.sessionId != null ? ` #${robot.sessionId}` : ""}
          {robot.executorState === "Running" && robot.executorPid ? ` · PID ${robot.executorPid}` : ""}
        </span>
      </span>
      {!isReady && description ? <span className="mt-0.5 text-xs text-warn">{description}</span> : null}
      {robot.resolutionWidth ? (
        <span className="mt-0.5 text-xs text-muted">
          {t("Resolusi {0}", `${robot.resolutionWidth}×${robot.resolutionHeight}${robot.resolutionDepth ? ` · ${robot.resolutionDepth}-bit` : ""}`)}
        </span>
      ) : null}
    </span>
  );
}
