"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleCheck, CircleStop, CircleX, RotateCw } from "lucide-react";
import { FolderRequired } from "@/components/layout/PageLayout";
import { DonutChart } from "@/components/ui/DonutChart";
import { ErrorNotice, IconButton } from "@/components/ui/primitives";
import { JobStateTiles, Section, STATUS_COLORS, TimelineChart } from "@/features/monitoring/MonitoringParts";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

export function OverviewPage() {
  return <FolderRequired>{(folder) => <OverviewContent folder={folder} />}</FolderRequired>;
}

function OverviewContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();

  const overview = useQuery({
    queryKey: ["monitoring", "overview", folder.id],
    queryFn: () => OpenOrchestratorApi.monitoringOverview(folder.id),
    refetchInterval: 10_000,
  });

  if (overview.isError) return <ErrorNotice message={errorText(overview.error)} />;
  if (!overview.data) return <p className="text-sm text-muted">{t("Memuat...")}</p>;

  const { jobStates, jobHistory, transactions } = overview.data;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <Section title={t("Keadaan Pekerjaan")} subtitle={t("Pekerjaan yang belum selesai, saat ini")}>
        <JobStateTiles counts={jobStates} />
      </Section>

      <Section title={t("Riwayat Pekerjaan")} subtitle={t("Semua pekerjaan selesai yang masih tersimpan di folder ini")}>
        <div className="px-5 pb-5 pt-3">
          <DonutChart
            title={t("Riwayat Pekerjaan")}
            middle={jobHistory.successful + jobHistory.faulted + jobHistory.stopped}
            centerCaption={t("pekerjaan")}
            empty={t("Belum ada pekerjaan yang selesai.")}
            slices={[
              { itemKey: "successful", label: t("Berhasil"), value: jobHistory.successful, color: STATUS_COLORS.green, icon: CircleCheck },
              { itemKey: "faulted", label: t("Gagal"), value: jobHistory.faulted, color: STATUS_COLORS.red, icon: CircleX },
              { itemKey: "stopped", label: t("Dihentikan"), value: jobHistory.stopped, color: STATUS_COLORS.gray, icon: CircleStop },
            ]}
          />
        </div>
      </Section>

      {transactions ? (
        <div className="min-w-0 xl:col-span-2">
          <Section
            title={t("Transaksi")}
            subtitle={`${dateTimeOf(transactions.from)} – ${dateTimeOf(transactions.until)}`}
            action={
              <IconButton label={t("Muat ulang")} onClick={() => overview.refetch()}>
                <RotateCw size={16} />
              </IconButton>
            }
          >
            <TimelineChart timeline={transactions} kind="transactions" title={t("Transaksi")} empty={t("Tidak ada transaksi.")} />
          </Section>
        </div>
      ) : null}
    </div>
  );
}
