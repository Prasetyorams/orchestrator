"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FolderRequired } from "@/components/layout/PageLayout";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { ColumnPicker } from "@/components/ui/Filters";
import { ErrorNotice } from "@/components/ui/primitives";
import { formatDuration, MonitoringFilters, Section, STATUS_COLORS, StatusBlocks } from "@/features/monitoring/MonitoringParts";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, QueueSla } from "@/types/api";

const SLA_STYLES = [
  { status: "NO_SLA", label: "Belum ada SLA atau rata-rata waktu", color: STATUS_COLORS.lightGray },
  { status: "OK", label: "Tanpa masalah", color: STATUS_COLORS.green },
  { status: "RISK", label: "Diperkirakan berisiko", color: STATUS_COLORS.yellow },
  { status: "BREACH", label: "Diperkirakan melanggar SLA", color: STATUS_COLORS.red },
];

type NumberField = "inSla" | "atRisk" | "outSla" | "runningRobots" | "riskBreaches" | "slaBreaches" | "riskRobots" | "slaRobots";

function numberColumn(title: string, field: NumberField, isAlert = false): Column<QueueSla> {
  return {
    title,
    cells: (q) => <span className={cn("tabular-nums", isAlert && (q[field] ?? 0) > 0 && "font-medium text-danger")}>{q[field] ?? "-"}</span>,
    sortValue: (q) => q[field],
  };
}

export function QueueSlaPage() {
  return <FolderRequired>{(folder) => <SlaContent folder={folder} />}</FolderRequired>;
}

function SlaContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const [subfolders, setSubfolders] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);

  const queues = useQuery({
    queryKey: ["monitoring", "sla", folder.id, subfolders],
    queryFn: () => OpenOrchestratorApi.queueSla(folder.id, subfolders),
    refetchInterval: 10_000,
  });

  const columns: Column<QueueSla>[] = [
    { title: "Antrean|satu", cells: (q) => <span className="font-medium">{q.name}</span>, sortValue: (q) => q.name },
    { title: "Proses|satu", cells: (q) => q.processName ?? "-", sortValue: (q) => q.processName },
    numberColumn("Dalam SLA", "inSla"),
    numberColumn("Berisiko", "atRisk"),
    numberColumn("Lewat SLA", "outSla", true),
    numberColumn("Robot berjalan", "runningRobots"),
    {
      title: "Waktu per butir",
      cells: (q) => <span className="whitespace-nowrap tabular-nums">{q.handlingSeconds === null ? "-" : formatDuration(q.handlingSeconds, t)}</span>,
      sortValue: (q) => q.handlingSeconds,
    },
    numberColumn("Akan berisiko", "riskBreaches"),
    numberColumn("Akan lewat SLA", "slaBreaches", true),
    numberColumn("Robot untuk batas berisiko", "riskRobots"),
    numberColumn("Robot untuk SLA", "slaRobots"),
  ];
  const titles = columns.map((c) => c.title);
  const data = queues.data ?? [];

  return (
    <div>
      <MonitoringFilters subfolders={subfolders} onSubfoldersChange={setSubfolders} />
      <ErrorNotice message={queues.isError ? errorText(queues.error) : null} className="mb-4" />

      <div className="space-y-5">
        <Section title={t("Ikhtisar SLA Antrean ({0})", data.length)}>
          <StatusBlocks
            blocks={data.map((q) => ({ itemKey: q.id, title: q.name, detail: subfolders ? q.folderName : undefined, status: q.status }))}
            styles={SLA_STYLES}
            empty={queues.isLoading ? t("Memuat...") : t("Belum ada antrean di folder ini.")}
          />
        </Section>

        <Section
          title={t("Prakiraan SLA")}
          action={
            <ColumnPicker
              choices={titles.slice(1)}
              selection={titles.slice(1).filter((x) => !hidden.includes(x))}
              onChange={(shown) => setHidden(titles.slice(1).filter((x) => !shown.includes(x)))}
            />
          }
        >
          <DataTable
            data={data.filter((q) => q.slaMinutes !== null)}
            itemKey={(q) => q.id}
            columns={columns.filter((c) => !hidden.includes(c.title))}
            isDense
            empty={queues.isLoading ? "Memuat..." : "Belum ada antrean dengan SLA. Atur SLA-nya di menu Queues."}
          />
          <p className="border-t border-line px-5 py-3 text-xs text-muted">
            {t("Prakiraan dihitung dari rata-rata waktu 100 butir berhasil terakhir dan jumlah robot yang sedang menjalankan prosesnya.")}
          </p>
        </Section>
      </div>
    </div>
  );
}
