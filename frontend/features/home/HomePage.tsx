"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AppWindow, CopyPlus, Laptop, Network, Users, Zap } from "lucide-react";
import { FolderRequired, PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { LevelSelect } from "@/components/ui/LevelSelect";
import { Badge, Card, CardHeader, ErrorNotice, KpiCard } from "@/components/ui/primitives";
import { JobsCard, ProcessDonut } from "@/features/home/HomeCharts";
import { describeRange, PeriodSelect, usePeriod } from "@/features/home/homePeriod";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf, formatShortTime } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

const ALERT_LEVELS = ["Info", "Warning", "Error"];

export function HomePage() {
  return <FolderRequired>{(folder) => <HomeContent folder={folder} />}</FolderRequired>;
}

function HomeContent({ folder }: { folder: FolderNode }) {
  const { t, tp } = useT();

  // Setiap donat memilih rentangnya sendiri, dan pilihannya diingat sendiri.
  const [jobsPeriod, setJobsPeriod] = usePeriod("pekerjaan");
  const [historyPeriod, setHistoryPeriod] = usePeriod("riwayat");

  const [levels, setLevels] = useState<string[]>([]);

  // Disegarkan tiap 5 detik. Dasbor yang tidak bergerak selama satu menit
  // terlihat sama dengan dasbor yang rusak.
  //
  // Angka keempat periode datang bersama dalam satu jawaban, jadi berganti
  // pilihan di sebuah donat langsung mengganti isinya — tanpa permintaan baru.
  const d = useQuery({
    queryKey: ["dashboard", folder.id],
    queryFn: () => OpenOrchestratorApi.dashboard(folder.id),
    refetchInterval: 5_000,
  });

  // Peringatan milik seluruh penyewa, bukan folder: robot yang terputus harus
  // terlihat dari folder mana pun.
  const warning = useQuery({
    queryKey: ["alerts", "dasbor", levels],
    queryFn: () => OpenOrchestratorApi.alerts({ severity: levels, limit: 20 }),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  });

  if (d.isLoading) return <p className="text-sm text-muted">{t("Memuat...")}</p>;

  if (d.isError || !d.data) return <ErrorNotice message={t("Tidak bisa mengambil data dasbor.")} />;

  const x = d.data;
  const library = x.library;

  return (
    <div className="space-y-5">
      <PageHeading title={t("Beranda")} />

      <section className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label={t("Processes")} value={library.processes} icon={Network} href="/automation/processes" />
        <KpiCard label={t("Assets")} value={library.assets} icon={AppWindow} href="/assets" />
        <KpiCard label={t("Queues")} value={library.queues} icon={CopyPlus} href="/queues" />
        <KpiCard
          label={t("Triggers")}
          value={library.triggers}
          icon={Zap}
          href="/automation/triggers"
          hint={t("{0} aktif", library.triggersEnabled)}
        />
        <KpiCard label={t("Users")} value={library.users} icon={Users} href="/folder-settings?tab=pengguna" />
        <KpiCard
          label={t("Machines")}
          value={library.machines}
          icon={Laptop}
          href="/folder-settings?tab=mesin"
          hint={t("Robot: {0}", library.robots)}
        />
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <JobsCard data={x} period={jobsPeriod} onPeriodChange={setJobsPeriod} />

        <Card>
          <CardHeader
            title={t("Jobs History")}
            subtitle={t("Pekerjaan per proses · {0}", describeRange(historyPeriod, x.periods[historyPeriod].start, t))}
            action={<PeriodSelect value={historyPeriod} onChange={setHistoryPeriod} periodLabel={t("Jobs History")} />}
          />
          <div className="px-5 pb-4 pt-3">
            <ProcessDonut data={x} period={historyPeriod} />
          </div>

          <h3 className="border-t border-line px-5 pb-1 pt-4 text-sm font-semibold text-ink">{t("Sedang Berjalan")}</h3>
          <DataTable
            data={x.jobsInProgress}
            itemKey={(j) => j.id}
            pageSize={0}
            isDense
            empty="Tidak ada pekerjaan yang sedang berjalan."
            columns={[
              { title: "Proses|satu", cells: (j) => <span className="font-medium">{j.processName}</span> },
              { title: "Robot|satu", cells: (j) => j.robotName ?? "-" },
              { title: "Keadaan", cells: (j) => <Badge value={j.state} /> },
              {
                title: "Kemajuan",
                cells: (j) => (
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${j.progress}%` }} />
                    </div>
                    <span className="text-xs tabular-nums text-muted">{j.progress}%</span>
                  </div>
                ),
              },
              {
                title: "Dibuat",
                cells: (j) => (
                  <span className="whitespace-nowrap text-muted" title={dateTimeOf(j.createdAt)}>
                    {formatShortTime(j.createdAt)}
                  </span>
                ),
              },
            ]}
          />
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("Robot")} subtitle={t("Robot yang ditugaskan ke folder ini")} />
          <DataTable
            data={x.activeRobots}
            itemKey={(r) => r.name}
            pageSize={0}
            isDense
            empty="Belum ada robot yang ditugaskan ke folder ini."
            columns={[
              { title: "Robot|satu", cells: (r) => <span className="font-medium">{r.name}</span> },
              { title: "Status", cells: (r) => <Badge value={r.status} /> },
              {
                title: "CPU / Memori",
                cells: (r) => (
                  <span className="tabular-nums text-muted">
                    {Math.round(r.cpuPercent)}% / {Math.round(r.memoryMb)} MB
                  </span>
                ),
              },
              {
                title: "Denyut",
                cells: (r) => (
                  <span className="whitespace-nowrap text-muted" title={dateTimeOf(r.lastHeartbeatAt)}>
                    {formatShortTime(r.lastHeartbeatAt)}
                  </span>
                ),
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title={t("Pemicu Berikutnya")} />
          <DataTable
            data={x.upcomingTriggers}
            itemKey={(q) => q.name}
            pageSize={0}
            isDense
            empty="Tidak ada pemicu yang aktif."
            columns={[
              { title: "Nama", cells: (q) => <span className="font-medium">{q.name}</span> },
              { title: "Proses|satu", cells: (q) => q.processName },
              {
                title: "Jadwal",
                cells: (q) =>
                  q.cron ? (
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{q.cron}</code>
                  ) : (
                    <span className="text-muted">{t("tiap {0} menit", q.intervalMinutes)}</span>
                  ),
              },
              {
                title: "Jalan Berikutnya",
                cells: (q) => (
                  <span className="whitespace-nowrap text-muted" title={dateTimeOf(q.nextRunAt)}>
                    {formatShortTime(q.nextRunAt)}
                  </span>
                ),
              },
            ]}
          />
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("Ringkasan Antrean")} />
          <DataTable
            data={x.queueSummary}
            itemKey={(q) => q.name}
            pageSize={0}
            isDense
            empty="Belum ada antrean di folder ini."
            columns={[
              { title: "Nama", cells: (q) => <span className="font-medium">{q.name}</span> },
              { title: "Baru", cells: (q) => <span className="tabular-nums">{q.newCount}</span> },
              { title: "Diproses", cells: (q) => <span className="tabular-nums">{q.inProgressCount}</span> },
              { title: "Berhasil", cells: (q) => <span className="tabular-nums text-ok">{q.successfulCount}</span> },
              {
                title: "Gagal",
                cells: (q) => (
                  <span className={q.failedCount > 0 ? "tabular-nums text-danger" : "tabular-nums"}>
                    {q.failedCount}
                  </span>
                ),
              },
            ]}
          />
        </Card>

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">{t("Peringatan Terbaru")}</h2>
              <p className="mt-0.5 text-xs text-muted">{t("Seluruh penyewa")}</p>
            </div>
            <LevelSelect choices={ALERT_LEVELS} selection={levels} onChange={setLevels} />
          </div>

          <div
            className={cn(
              "max-h-[26rem] overflow-y-auto transition-opacity",
              warning.isPlaceholderData && "opacity-60",
            )}
          >
            <DataTable
              data={warning.data ?? []}
              itemKey={(a) => String(a.id)}
              pageSize={0}
              isDense
              empty={
                warning.isLoading
                  ? "Memuat..."
                  : levels.length
                    ? "Tidak ada peringatan pada tingkat ini."
                    : "Belum ada peringatan."
              }
              columns={[
                { title: "Tingkat", cells: (a) => <Badge value={a.severity.toUpperCase()} /> },
                {
                  title: "Pesan",
                  cells: (a) => (
                    <div>
                      <p className="font-medium text-ink">{tp(a.title)}</p>
                      {a.message ? <p className="text-xs text-muted">{tp(a.message)}</p> : null}
                    </div>
                  ),
                },
                {
                  title: "Waktu",
                  cells: (a) => (
                    <span className="whitespace-nowrap text-muted" title={dateTimeOf(a.createdAt)}>
                      {formatShortTime(a.createdAt)}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        </Card>
      </section>
    </div>
  );
}
