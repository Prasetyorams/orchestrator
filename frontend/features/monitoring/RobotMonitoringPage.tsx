"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FolderRequired, Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Card } from "@/components/ui/primitives";
import { RobotJobs } from "@/features/jobs/RobotJobs";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

/**
 * Robot yang ditugaskan ke folder ini, dengan keadaan hidupnya.
 *
 * Hanya robot inilah yang mengambil pekerjaan folder ini tanpa disebut
 * namanya. Mendaftarkan dan menghapus robot adalah urusan penyewa (Tenant ›
 * Robot); menugaskannya ke folder ada di Setelan folder.
 */
export function RobotMonitoringPage() {
  return <FolderRequired>{(folder) => <RobotsContent folder={folder} />}</FolderRequired>;
}

function RobotsContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const { can } = usePermissions();

  const robots = useQuery({
    queryKey: ["robots", folder.id],
    queryFn: () => OpenOrchestratorApi.robots(folder.id),
    refetchInterval: 10_000,
  });

  // Robot folder bersama diatur pengelola folder; robot Folder Saya oleh pemiliknya.
  const canConfigure = can("folders.update") || folder.personal;

  return (
    <div>
      <Toolbar
        actions={
          canConfigure ? (
            <Link
              href="/folder-settings?tab=robot"
              className="inline-flex items-center rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium hover:bg-slate-50"
            >
              {t("Atur robot folder ini")}
            </Link>
          ) : undefined
        }
      >
        <p className="text-sm text-muted">
          {t("Robot yang ditugaskan ke folder ini mengambil pekerjaannya. Robot baru masuk ke folder Shared saat pertama kali tersambung.")}
        </p>
      </Toolbar>

      <Card>
        <DataTable
          data={robots.data ?? []}
          itemKey={(r) => r.name}
          empty={robots.isLoading ? "Memuat..." : "Belum ada robot yang ditugaskan ke folder ini."}
          columns={[
            { title: "Nama", cells: (r) => <span className="font-medium">{r.name}</span>, sortValue: (r) => r.name },
            {
              title: "Mesin|satu",
              cells: (r) => <span className="text-muted">{r.machineName ?? "-"}</span>,
              sortValue: (r) => r.machineName,
            },
            { title: "Tipe", cells: (r) => r.type, sortValue: (r) => r.type },
            {
              // Job Robot Agent, atau automasi lokal Open Assistant (V14); robot v1 "-".
              title: "Pekerjaan|satu",
              cells: (r) => <RobotJobs robot={r} />,
            },
            { title: "Lingkungan|satu", cells: (r) => r.environment ?? "-", sortValue: (r) => r.environment },
            {
              title: "CPU",
              cells: (r) => <span className="tabular-nums">{r.cpuPercent.toFixed(1)}%</span>,
              sortValue: (r) => r.cpuPercent,
            },
            {
              title: "Memori",
              cells: (r) => <span className="tabular-nums">{r.memoryMb.toFixed(0)} MB</span>,
              sortValue: (r) => r.memoryMb,
            },
            {
              title: "Denyut",
              cells: (r) => <span className="text-muted">{dateTimeOf(r.lastHeartbeatAt)}</span>,
              sortValue: (r) => r.lastHeartbeatAt,
            },
            { title: "Status", cells: (r) => <Badge value={r.status} />, sortValue: (r) => r.status },
          ]}
        />
      </Card>
    </div>
  );
}
