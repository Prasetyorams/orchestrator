"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CirclePause, CirclePlay, CircleStop, CircleX, FileText, List, MonitorPlay, RotateCw } from "lucide-react";
import { FolderRequired, Toolbar } from "@/components/layout/PageLayout";
import { ActionMenu, type MenuItem } from "@/components/ui/ActionMenu";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { useNotify } from "@/components/ui/Notifications";
import { Badge, Button, Card, ErrorNotice, getStateLabel } from "@/components/ui/primitives";
import { RUNNING_STATES } from "@/constants/api";
import { DetailDialog, RecordingDialog } from "@/features/jobs/JobDetailDialog";
import { getPriorityLabel, PriorityIcon } from "@/features/jobs/jobLabels";
import { StartJobDialog } from "@/features/jobs/StartJobDialog";
import { StateCell } from "@/features/jobs/StateCell";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Job } from "@/types/api";

const STATES = [
  "",
  "PENDING",
  "ASSIGNED",
  "PREPARING_SESSION",
  "RUNNING",
  "UNRESPONSIVE",
  "STOPPING",
  "SUCCESSFUL",
  "FAULTED",
  "STOPPED",
];

/** Dipegang robot: sudah diambil, belum selesai — ada proses yang bisa dihentikan atau dimatikan. */
const HELD_STATES = ["ASSIGNED", "PREPARING_SESSION", "RUNNING", "UNRESPONSIVE", "STOPPING"];

const FINISHED_STATES = ["SUCCESSFUL", "FAULTED", "STOPPED"];

type JobAction = "stop" | "kill" | "pause" | "resume" | "restart";

export function JobsPage() {
  return <FolderRequired>{(folder) => <JobsContent folder={folder} />}</FolderRequired>;
}

function JobsContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const client = useQueryClient();
  const router = useRouter();
  const notify = useNotify();
  const { can } = usePermissions();
  const canSelect = can("jobs.update") || can("jobs.delete");

  const [filterText, setFilterText] = useState("");
  const [detail, setDetail] = useState<Job | null>(null);
  const [start, setStart] = useState(false);
  const [recording, setRecording] = useState<Job | null>(null);
  const [confirmation, setConfirmation] = useState<{ job: Job; actions: "stop" | "kill" } | null>(null);
  const [error, setError] = useState("");

  const jobs = useQuery({
    queryKey: ["jobs", folder.id, filterText],
    queryFn: () => OpenOrchestratorApi.jobs({ state: filterText || undefined, folderId: folder.id, limit: 500 }),
    refetchInterval: 5_000,
  });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["jobs"] });
    client.invalidateQueries({ queryKey: ["job"] });
    client.invalidateQueries({ queryKey: ["processes"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const actions = useMutation({
    mutationFn: ({ job, kind }: { job: Job; kind: JobAction }) =>
      ({
        stop: OpenOrchestratorApi.stopJob,
        kill: OpenOrchestratorApi.killJob,
        pause: OpenOrchestratorApi.pauseJob,
        resume: OpenOrchestratorApi.resumeJob,
        restart: OpenOrchestratorApi.restartJob,
      })[kind](job.id),
    onMutate: () => setError(""),
    onSuccess: (_, { kind }) => {
      refresh();
      setConfirmation(null);
      notify(
        t(
          {
            stop: "Permintaan berhenti dikirim ke robot.",
            kill: "Permintaan mematikan paksa dikirim ke robot.",
            pause: "Permintaan jeda dikirim ke robot.",
            resume: "Permintaan lanjut dikirim ke robot.",
            restart: "Job berhasil dijalankan ulang.",
          }[kind],
        ),
      );
    },
    onError: (e) => setError(errorText(e)),
  });

  const stopMany = useMutation({
    mutationFn: (list: Job[]) => Promise.all(list.map((j) => OpenOrchestratorApi.stopJob(j.id))),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteJob,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const closeStart = useCallback(() => setStart(false), []);

  /**
   * Isi menu tiga titik untuk satu job. Aksi yang tidak berlaku tetap tampil,
   * nonaktif, dengan alasannya di petunjuk.
   */
  function getJobMenu(j: Job): MenuItem[] {
    const canUpdate = can("jobs.update");
    const canCreate = can("jobs.create");
    const isHeld = HELD_STATES.includes(j.state);
    const isDone = FINISHED_STATES.includes(j.state);
    const hasNoPermission = t("Peran Anda tidak mengizinkan aksi ini.");

    // Hentikan: yang menunggu dibatalkan, yang dipegang robot diminta berhenti.
    const canStop = j.state === "PENDING" || (isHeld && j.state !== "STOPPING");
    // Jeda berlaku untuk yang sedang berjalan; Lanjutkan untuk yang dijeda dari dasbor.
    const isLocallyPaused = j.paused && j.pauseSource === "local" && !j.pauseRequested;
    const canPause = j.state === "RUNNING" && !j.pauseRequested && !j.paused;
    const canResume = j.state === "RUNNING" && (j.pauseRequested || (j.paused && !isLocallyPaused));
    const hasRecording = (j.attachmentCount ?? 0) > 0;

    return [
      {
        label: t("Hentikan"),
        icon: CircleStop,
        disabled: !canUpdate || !canStop,
        hint: !canUpdate
          ? hasNoPermission
          : j.state === "STOPPING"
            ? t("Sedang dihentikan. Pakai Matikan untuk menghentikannya paksa.")
            : !canStop
              ? t("Pekerjaan ini sudah selesai.")
              : j.state === "PENDING"
                ? t("Batalkan sebelum diambil robot.")
                : t("Minta robot menghentikan pekerjaan ini dengan rapi."),
        onSelect: () => setConfirmation({ job: j, actions: "stop" }),
      },
      {
        label: t("Matikan|job"),
        icon: CircleX,
        isDanger: true,
        disabled: !canUpdate || !isHeld,
        hint: !canUpdate
          ? hasNoPermission
          : j.state === "PENDING"
            ? t("Belum diambil robot — belum ada proses yang perlu dimatikan.")
            : !isHeld
              ? t("Pekerjaan ini sudah selesai.")
              : t("Hentikan paksa, tanpa menunggu robot berhenti dengan rapi."),
        onSelect: () => setConfirmation({ job: j, actions: "kill" }),
      },
      {
        label: t("Jeda"),
        icon: CirclePause,
        disabled: !canUpdate || !canPause,
        hint: !canUpdate
          ? hasNoPermission
          : j.paused || j.pauseRequested
            ? t("Sudah dijeda atau sedang dijeda.")
            : j.state !== "RUNNING"
              ? t("Hanya pekerjaan yang sedang berjalan yang bisa dijeda.")
              : t("Tahan workflow sebelum activity berikutnya. Robot yang belum mendukung jeda mengabaikannya."),
        onSelect: () => actions.mutate({ job: j, kind: "pause" }),
      },
      {
        label: t("Lanjutkan"),
        icon: CirclePlay,
        disabled: !canUpdate || !canResume,
        hint: !canUpdate
          ? hasNoPermission
          : isLocallyPaused
            ? t("Dijeda langsung di PC robot — lanjutkan dari sana.")
            : isDone
              ? t("Pekerjaan yang sudah selesai tidak bisa dilanjutkan dari tengah. Pakai Jalankan Ulang.")
              : !canResume
                ? t("Pekerjaan ini tidak sedang dijeda.")
                : t("Lanjutkan pekerjaan yang dijeda dari dasbor."),
        onSelect: () => actions.mutate({ job: j, kind: "resume" }),
      },
      {
        label: t("Jalankan Ulang"),
        icon: RotateCw,
        disabled: !canCreate || j.state === "PENDING",
        hint: !canCreate
          ? hasNoPermission
          : j.state === "PENDING"
            ? t("Pekerjaan ini belum berjalan.")
            : t("Buat pekerjaan baru dengan konfigurasi yang sama. Pekerjaan ini tetap tercatat."),
        onSelect: () => actions.mutate({ job: j, kind: "restart" }),
      },
      { separator: true },
      {
        label: t("Buka Rekaman"),
        icon: MonitorPlay,
        disabled: !hasRecording,
        hint: hasRecording
          ? t("{0} rekaman dari robot.", j.attachmentCount ?? 0)
          : t("Tidak ada rekaman untuk pekerjaan ini. Robot Agent menyimpan tangkapan layar saat pekerjaan gagal."),
        onSelect: () => setRecording(j),
      },
      {
        label: t("Lihat Log Job Ini"),
        icon: FileText,
        disabled: !can("logs.read"),
        hint: can("logs.read") ? undefined : hasNoPermission,
        onSelect: () => router.push(`/monitoring/logs?jobId=${encodeURIComponent(j.id)}`),
      },
      {
        label: t("Lihat Semua Log Proses"),
        icon: List,
        disabled: !can("logs.read"),
        hint: can("logs.read") ? undefined : hasNoPermission,
        onSelect: () => router.push(`/monitoring/logs?process=${encodeURIComponent(j.processName)}`),
      },
    ];
  }

  return (
    <div>
      <Toolbar
        actions={
          <>
            <Button onClick={refresh}>{t("Muat ulang")}</Button>
            {can("jobs.create") ? (
              <Button variant="primary" onClick={() => setStart(true)}>
                {t("Jalankan")}
              </Button>
            ) : null}
          </>
        }
      >
        <select
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          aria-label={t("Keadaan")}
          className={cn(inputClass, "w-48")}
        >
          {STATES.map((k) => (
            <option key={k} value={k}>
              {k ? t(getStateLabel(k)) : t("Semua keadaan")}
            </option>
          ))}
        </select>
      </Toolbar>

      {/* Selama dialog konfirmasi terbuka, galatnya tampil di dialog itu. */}
      <ErrorNotice message={confirmation ? "" : error} className="mb-4" />

      <Card>
        <DataTable
          data={jobs.data ?? []}
          itemKey={(j) => j.id}
          onOpen={setDetail}
          // Baris hanya bisa dipilih kalau ada yang boleh dilakukan atasnya.
          onSelect={canSelect ? () => {} : undefined}
          empty={jobs.isLoading ? "Memuat..." : "Belum ada pekerjaan di folder ini."}
          selectionActions={canSelect ? (selected) => (
              <>
                {can("jobs.update") ? (
                  <Button onClick={() => stopMany.mutate(selected.filter((j) => RUNNING_STATES.includes(j.state)))}>
                    {t("Hentikan")}
                  </Button>
                ) : null}
                {can("jobs.delete") ? (
                  <Button
                    onClick={() => {
                      // Konfirmasi memuat JUMLAHNYA, bukan cuma "Anda yakin?".
                      // Memilih 200 baris dan menghapusnya karena mengira ada 2
                      // adalah kesalahan yang tidak bisa dibatalkan.
                      if (window.confirm(`${t("Yakin menghapus")} ${selected.length} ${t("Pekerjaan").toLowerCase()}?`)) {
                        selected.forEach((j) => remove.mutate(j.id));
                      }
                    }}
                  >
                    {t("Hapus")}
                  </Button>
                ) : null}
              </>
          ) : undefined}
          columns={[
            {
              title: "Proses|satu",
              cells: (j) => (
                <span className="font-medium">
                  {j.processName}
                  {j.attempt && j.attempt > 1 ? (
                    <span className="ml-2 text-xs font-normal text-muted">{t("percobaan {0}", j.attempt)}</span>
                  ) : null}
                </span>
              ),
              sortValue: (j) => j.processName,
            },
            {
              title: "Robot|satu",
              cells: (j) => (
                <span className="flex flex-col">
                  <span>{j.robotName ?? j.targetRobotName ?? "-"}</span>
                  {j.machineName ?? j.targetMachineName ? (
                    <span className="text-[11px] text-muted">{j.machineName ?? j.targetMachineName}</span>
                  ) : null}
                </span>
              ),
              sortValue: (j) => j.robotName ?? j.targetRobotName,
            },
            {
              title: "Runtime",
              cells: (j) =>
                j.isBackground ? (
                  <Badge value="BACKGROUND" label="Background" />
                ) : (
                  <span className="text-muted">{j.runtimeType ? t(j.runtimeType) : "-"}</span>
                ),
              sortValue: (j) => (j.isBackground ? "Background" : j.runtimeType),
            },
            {
              title: "Keadaan",
              cells: (j) => <StateCell job={j} />,
              sortValue: (j) => (j.paused ? "RUNNING-PAUSED" : j.state),
            },
            { title: "Sumber", cells: (j) => <span className="text-muted">{j.source}</span>, sortValue: (j) => j.source },
            {
              title: "Prioritas",
              cells: (j) => (
                <span className="inline-flex items-center gap-1.5">
                  <PriorityIcon priority={j.priority} />
                  {t(getPriorityLabel(j.priority))}
                </span>
              ),
              sortValue: (j) => ({ High: 0, Normal: 1, Low: 2 } as Record<string, number>)[j.priority] ?? 3,
            },
            {
              title: "Dibuat",
              cells: (j) => <span className="text-muted">{dateTimeOf(j.createdAt)}</span>,
              sortValue: (j) => j.createdAt,
            },
            {
              title: "",
              cssClass: "w-12 text-right",
              cells: (j) => <ActionMenu label={t("Aksi untuk {0}", j.processName)} item={getJobMenu(j)} />,
            },
          ]}
        />
      </Card>

      <DetailDialog job={detail} onClose={() => setDetail(null)} />

      {recording ? <RecordingDialog job={recording} onClose={() => setRecording(null)} /> : null}

      {confirmation ? (
        <ConfirmDialog
          title={confirmation.actions === "kill" ? t("Matikan paksa pekerjaan ini?") : t("Hentikan pekerjaan ini?")}
          label={confirmation.actions === "kill" ? t("Matikan|job") : t("Hentikan")}
          isDanger={confirmation.actions === "kill"}
          isBusy={actions.isPending}
          error={error}
          onClose={() => {
            setConfirmation(null);
            setError("");
          }}
          onConfirm={() => actions.mutate({ job: confirmation.job, kind: confirmation.actions })}
        >
          <p>
            <span className="font-medium">{confirmation.job.processName}</span>
            {confirmation.job.robotName ? ` — ${confirmation.job.robotName}` : ""} · {t(getStateLabel(confirmation.job.state))}
          </p>
          {confirmation.actions === "kill" ? (
            <>
              <p>
                {t("Robot akan mematikan proses workflow SEKARANG, tanpa menunggu activity yang sedang berjalan selesai dan tanpa jeda berhenti rapi.")}
              </p>
              <p className="text-muted">
                {t("Pekerjaan yang setengah jalan tidak dibereskan: berkas yang sedang ditulis bisa rusak, dan aplikasi yang dibuka workflow ditutup paksa. Pakai Hentikan kalau robot masih bisa berhenti dengan rapi.")}
              </p>
            </>
          ) : confirmation.job.state === "PENDING" ? (
            <p>{t("Pekerjaan ini belum diambil robot, jadi langsung dibatalkan.")}</p>
          ) : (
            <p>
              {t("Robot diminta berhenti dengan rapi pada denyut berikutnya. Kalau robotnya tidak berhenti, pakai Matikan.")}
            </p>
          )}
        </ConfirmDialog>
      ) : null}

      {start ? <StartJobDialog folder={folder} onClose={closeStart} /> : null}

      <p className="mt-3 text-xs text-muted">
        {t("Klik ganda pada barisnya untuk melihat rincian dan catatannya.")}
      </p>
    </div>
  );
}
