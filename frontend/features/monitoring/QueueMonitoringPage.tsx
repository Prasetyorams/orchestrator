"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleSlash, CircleX } from "lucide-react";
import { FolderRequired } from "@/components/layout/PageLayout";
import { DonutChart } from "@/components/ui/DonutChart";
import { ErrorNotice } from "@/components/ui/primitives";
import { MonitoringFilters, Section, StatTiles, STATUS_COLORS, StatusBlocks, TimelineChart } from "@/features/monitoring/MonitoringParts";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, MonitoringInterval, MonitoringQueues } from "@/types/api";

const QUEUE_STYLES = [
  { status: "NO_CHANGES", label: "Tidak ada perubahan", color: STATUS_COLORS.lightGray },
  { status: "PROCESSING", label: "Diproses tanpa masalah", color: STATUS_COLORS.green },
  { status: "AT_RISK", label: "Ada butir yang segera terlambat", color: STATUS_COLORS.yellow },
  { status: "FAILED", label: "Ada butir yang gagal", color: STATUS_COLORS.orange },
  { status: "OVERDUE", label: "Ada butir yang terlambat", color: STATUS_COLORS.red },
];

export function QueueMonitoringPage() {
  return <FolderRequired>{(folder) => <QueuesContent folder={folder} />}</FolderRequired>;
}

function QueuesContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const [subfolders, setSubfolders] = useState(false);
  const [interval, setInterval] = useState<MonitoringInterval>("1d");

  const monitoring = useQuery({
    queryKey: ["monitoring", "queues", folder.id, subfolders, interval],
    queryFn: () => OpenOrchestratorApi.monitoringQueues(folder.id, subfolders, interval),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <MonitoringFilters subfolders={subfolders} onSubfoldersChange={setSubfolders} interval={interval} onIntervalChange={setInterval} />
      <ErrorNotice message={monitoring.isError ? errorText(monitoring.error) : null} className="mb-4" />

      {monitoring.data ? (
        <QueueCards data={monitoring.data} showsFolder={subfolders} />
      ) : monitoring.isLoading ? (
        <p className="text-sm text-muted">{t("Memuat...")}</p>
      ) : null}
    </div>
  );
}

function QueueCards({ data, showsFolder }: { data: MonitoringQueues; showsFolder: boolean }) {
  const { t } = useT();
  const sum = (column: "inProgress" | "remaining" | "added") => data.queues.reduce((s, q) => s + q[column], 0);
  const total = (series: string) => data.transactions.points.reduce((s, p) => s + Number(p[series]), 0);

  const slices = [
    { itemKey: "successful", label: t("Berhasil"), value: total("successful"), color: STATUS_COLORS.green, icon: CircleCheck },
    { itemKey: "failed", label: t("Gagal"), value: total("failed"), color: STATUS_COLORS.red, icon: CircleX },
    { itemKey: "abandoned", label: t("Ditinggalkan"), value: total("abandoned"), color: STATUS_COLORS.gray, icon: CircleSlash },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Section title={t("Ikhtisar Antrean ({0})", data.queues.length)}>
        <StatusBlocks
          blocks={data.queues.map((q) => ({
            itemKey: q.id,
            title: q.name,
            detail: showsFolder ? q.folderName : undefined,
            status: q.status,
          }))}
          styles={QUEUE_STYLES}
          empty={t("Belum ada antrean di folder ini.")}
        />
      </Section>

      <Section title={t("Butir Belum Diproses")}>
        <StatTiles
          items={[
            { label: t("Sedang diproses"), value: sum("inProgress"), color: STATUS_COLORS.blue },
            { label: t("Menunggu diproses"), value: sum("remaining"), color: STATUS_COLORS.yellow },
            { label: t("Baru ditambahkan"), value: sum("added"), color: STATUS_COLORS.green },
          ]}
        />
        <p className="px-5 pb-5 text-xs text-muted">{t("Baru ditambahkan menghitung butir yang masuk pada rentang yang dipilih.")}</p>
      </Section>

      <Section title={t("Ikhtisar Transaksi")}>
        <div className="px-5 pb-5 pt-3">
          <DonutChart
            title={t("Ikhtisar Transaksi")}
            middle={slices.reduce((s, x) => s + x.value, 0)}
            centerCaption={t("transaksi")}
            empty={t("Tidak ada transaksi.")}
            slices={slices}
          />
        </div>
      </Section>

      <Section title={t("Transaksi dari Waktu ke Waktu")}>
        <TimelineChart
          timeline={data.transactions}
          kind="transactions"
          title={t("Transaksi dari Waktu ke Waktu")}
          empty={t("Tidak ada transaksi.")}
        />
      </Section>
    </div>
  );
}
