"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { FolderRequired } from "@/components/layout/PageLayout";
import { ErrorNotice } from "@/components/ui/primitives";
import {
  DurationBars,
  JobStateTiles,
  MonitoringFilters,
  Section,
  STATUS_COLORS,
  StatusBlocks,
  TimelineChart,
} from "@/features/monitoring/MonitoringParts";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, MonitoringInterval } from "@/types/api";

const PROCESS_STYLES = [
  { status: "NOT_EXECUTED", label: "Tidak dijalankan", color: STATUS_COLORS.lightGray },
  { status: "SUCCESSFUL", label: "Berhasil dijalankan", color: STATUS_COLORS.green },
  { status: "EXECUTING", label: "Sedang dijalankan", color: STATUS_COLORS.blue },
  { status: "WAITING", label: "Menunggu robot", color: STATUS_COLORS.yellow },
  { status: "FAULTED", label: "Dijalankan dengan galat", color: STATUS_COLORS.red },
  { status: "SUSPENDED", label: "Dijeda", color: STATUS_COLORS.violet },
  { status: "STOPPED", label: "Dihentikan", color: STATUS_COLORS.gray },
];

export function ProcessMonitoringPage() {
  return <FolderRequired>{(folder) => <ProcessesContent folder={folder} />}</FolderRequired>;
}

function ProcessesContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const [subfolders, setSubfolders] = useState(false);
  const [interval, setInterval] = useState<MonitoringInterval>("1d");

  const monitoring = useQuery({
    queryKey: ["monitoring", "processes", folder.id, subfolders, interval],
    queryFn: () => OpenOrchestratorApi.monitoringProcesses(folder.id, subfolders, interval),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  });

  const data = monitoring.data;

  return (
    <div>
      <MonitoringFilters subfolders={subfolders} onSubfoldersChange={setSubfolders} interval={interval} onIntervalChange={setInterval} />
      <ErrorNotice message={monitoring.isError ? errorText(monitoring.error) : null} className="mb-4" />

      {!data ? (
        monitoring.isLoading ? <p className="text-sm text-muted">{t("Memuat...")}</p> : null
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <Section title={t("Ikhtisar Proses ({0})", data.processes.length)}>
            <StatusBlocks
              blocks={data.processes.map((p) => ({
                itemKey: p.id,
                title: p.name,
                detail: subfolders ? p.folderName : undefined,
                status: p.status,
              }))}
              styles={PROCESS_STYLES}
              empty={t("Belum ada proses di folder ini.")}
            />
          </Section>

          <Section title={t("Keadaan Pekerjaan")} subtitle={t("Pekerjaan yang belum selesai, saat ini")}>
            <JobStateTiles counts={data.jobStates} />
          </Section>

          <Section title={t("Lama Pekerjaan Berjalan")} subtitle={t("Sepuluh yang paling lama berjalan saat ini")}>
            <DurationBars
              rows={data.runningJobs.map((j) => ({
                itemKey: j.id,
                label: j.robotName ? `${j.processName} · ${j.robotName}` : j.processName,
                seconds: j.runningSeconds,
              }))}
              empty={t("Tidak ada pekerjaan yang sedang berjalan.")}
            />
          </Section>

          <Section title={t("Pekerjaan Selesai")}>
            <TimelineChart
              timeline={data.completedJobs}
              kind="jobs"
              title={t("Pekerjaan Selesai")}
              empty={t("Belum ada pekerjaan yang selesai pada rentang ini.")}
            />
          </Section>
        </div>
      )}
    </div>
  );
}
