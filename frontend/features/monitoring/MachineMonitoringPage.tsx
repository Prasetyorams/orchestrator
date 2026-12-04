"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, CircleCheck, Play, WifiOff } from "lucide-react";
import { FolderRequired } from "@/components/layout/PageLayout";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { DonutChart } from "@/components/ui/DonutChart";
import { ColumnPicker, SearchBox } from "@/components/ui/Filters";
import { Badge, ErrorNotice } from "@/components/ui/primitives";
import { type Block, MonitoringFilters, Section, STATUS_COLORS, StatusBlocks } from "@/features/monitoring/MonitoringParts";
import { useT } from "@/lib/i18n";
import { dateTimeOf, formatShortTime } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, MonitoringMachine } from "@/types/api";

/** Open Orchestrator tidak memakai lisensi: tempat "Unlicensed" di UiPath diisi mesin yang dimatikan admin. */
const RUNTIME_STYLES = [
  { status: "UNRESPONSIVE", label: "Hilang kontak", color: STATUS_COLORS.red, icon: WifiOff },
  { status: "DISABLED", label: "Nonaktif", color: STATUS_COLORS.lightGray, icon: Ban },
  { status: "AVAILABLE", label: "Tersedia", color: STATUS_COLORS.green, icon: CircleCheck },
  { status: "IN_USE", label: "Dipakai", color: STATUS_COLORS.blue, icon: Play },
];

const COLUMNS: Column<MonitoringMachine>[] = [
  { title: "Nama komputer", cells: (m) => <span className="font-medium">{m.hostname ?? "-"}</span>, sortValue: (m) => m.hostname },
  { title: "Mesin|satu", cells: (m) => m.name, sortValue: (m) => m.name },
  { title: "Tipe", cells: (m) => m.type, sortValue: (m) => m.type },
  { title: "Status", cells: (m) => <Badge value={m.status} />, sortValue: (m) => m.status },
  { title: "Runtime", cells: (m) => <span className="tabular-nums">{m.runtimes}</span>, sortValue: (m) => m.runtimes },
  { title: "Dipakai", cells: (m) => <span className="tabular-nums">{m.inUse}</span>, sortValue: (m) => m.inUse },
  {
    title: "Denyut",
    cells: (m) => (
      <span className="whitespace-nowrap text-muted" title={dateTimeOf(m.lastHeartbeatAt)}>
        {formatShortTime(m.lastHeartbeatAt)}
      </span>
    ),
    sortValue: (m) => m.lastHeartbeatAt,
  },
];

const COLUMN_TITLES = COLUMNS.map((c) => c.title);

function getIdleStatus(machine: MonitoringMachine) {
  if (machine.status === "ONLINE") return "AVAILABLE";
  return machine.status === "MAINTENANCE" || machine.status === "DISABLED" ? "DISABLED" : "UNRESPONSIVE";
}

/** Runtime di mesin yang hilang kontak tidak diketahui masih bekerja atau tidak, jadi tidak disebut dipakai. */
function toBlocks(machines: MonitoringMachine[]): Block[] {
  return machines.flatMap((m) => {
    const idle = getIdleStatus(m);

    return Array.from({ length: m.runtimes }, (_, i) => ({
      itemKey: `${m.id}-${i}`,
      title: m.name,
      status: i < m.inUse && idle !== "UNRESPONSIVE" ? "IN_USE" : idle,
    }));
  });
}

export function MachineMonitoringPage() {
  return <FolderRequired>{(folder) => <MachinesContent folder={folder} />}</FolderRequired>;
}

function MachinesContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const [subfolders, setSubfolders] = useState(false);
  const [isGrouped, setGrouped] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [columns, setColumns] = useState(COLUMN_TITLES);

  const machines = useQuery({
    queryKey: ["monitoring", "machines", folder.id, subfolders],
    queryFn: () => OpenOrchestratorApi.monitoringMachines(folder.id, subfolders),
    refetchInterval: 10_000,
  });

  const data = machines.data ?? [];
  const blocks = toBlocks(data);
  const keyword = searchText.trim().toLowerCase();
  const matches = data.filter((m) => !keyword || `${m.name} ${m.hostname ?? ""}`.toLowerCase().includes(keyword));

  return (
    <div>
      <MonitoringFilters subfolders={subfolders} onSubfoldersChange={setSubfolders} />
      <ErrorNotice message={machines.isError ? errorText(machines.error) : null} className="mb-4" />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Section
          title={t("Runtime ({0})", blocks.length)}
          action={
            <label className="flex shrink-0 items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={isGrouped} onChange={(e) => setGrouped(e.target.checked)} className="h-4 w-4 rounded border-line" />
              {t("Kelompokkan per mesin")}
            </label>
          }
        >
          <StatusBlocks
            blocks={blocks}
            styles={RUNTIME_STYLES}
            isGrouped={isGrouped}
            empty={machines.isLoading ? t("Memuat...") : t("Belum ada mesin di folder ini.")}
          />
        </Section>

        <Section title={t("Status Runtime")}>
          <div className="px-5 pb-5 pt-3">
            <DonutChart
              title={t("Status Runtime")}
              middle={blocks.length}
              centerCaption="runtime"
              slices={RUNTIME_STYLES.map((s) => ({
                itemKey: s.status,
                label: t(s.label),
                value: blocks.filter((b) => b.status === s.status).length,
                color: s.color,
                icon: s.icon,
              }))}
            />
          </div>
        </Section>

        <div className="min-w-0 xl:col-span-2">
          <Section
            title={t("Mesin ({0})", data.length)}
            action={
              <div className="flex items-center gap-2">
                <div className="-mb-1.5 w-40 sm:w-56">
                  <SearchBox value={searchText} onChange={setSearchText} placeholder={t("Cari mesin...")} />
                </div>
                <ColumnPicker choices={COLUMN_TITLES} selection={columns} onChange={(x) => setColumns(x.length ? x : columns)} />
              </div>
            }
          >
            <DataTable
              data={matches}
              itemKey={(m) => m.id}
              columns={COLUMNS.filter((c) => columns.includes(c.title))}
              empty={machines.isLoading ? "Memuat..." : keyword ? "Tidak ada yang cocok." : "Belum ada mesin di folder ini."}
            />
          </Section>
        </div>
      </div>
    </div>
  );
}
