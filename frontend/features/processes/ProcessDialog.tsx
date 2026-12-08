"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { Badge } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { dateTimeOf, logTimeOf } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Process } from "@/types/api";

/**
 * Detail proses: riwayat jalannya DAN catatannya, di satu tempat.
 *
 * Halaman Catatan yang terpisah tetap ada untuk pencarian menyeluruh, tapi
 * orang yang sedang menyelidiki satu proses tidak seharusnya menyaring seluruh
 * catatan lebih dulu untuk sampai ke sini.
 */
export function ProcessDialog({
  process,
  folderId,
  onClose,
}: {
  process: Process | null;
  folderId: string;
  onClose: () => void;
}) {
  const { t, tp } = useT();
  const [tab, setTab] = useState<"runs" | "logs">("runs");

  // Disaring folder juga: proses bernama sama di folder lain adalah proses
  // lain, dengan riwayatnya sendiri.
  const jobs = useQuery({
    queryKey: ["jobs", "process", folderId, process?.name],
    queryFn: () => OpenOrchestratorApi.jobs({ process: process!.name, folderId, limit: 200 }),
    enabled: !!process,
  });

  const log = useQuery({
    queryKey: ["logs", "process", folderId, process?.name],
    queryFn: () => OpenOrchestratorApi.logs({ process: process!.name, folderId, limit: 500 }),
    enabled: !!process && tab === "logs",
  });

  if (!process) return null;

  return (
    <Dialog title={process.name} expanded onClose={onClose} width="max-w-4xl">
      <div className="mb-4 flex gap-2 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setTab("runs")}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${tab === "runs" ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Pekerjaan")} ({process.jobCount})
        </button>
        <button
          type="button"
          onClick={() => setTab("logs")}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${tab === "logs" ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Catatan")}
        </button>
      </div>

      {tab === "runs" ? (
        <div className="max-h-[26rem] overflow-y-auto rounded-lg border border-line">
          <DataTable
            data={jobs.data ?? []}
            itemKey={(j) => j.id}
            pageSize={0}
            columns={[
              { title: "Keadaan", cells: (j) => <Badge value={j.state} /> },
              { title: "Robot|satu", cells: (j) => j.robotName ?? "-" },
              { title: "Sumber", cells: (j) => <span className="text-muted">{j.source}</span> },
              { title: "Dimulai", cells: (j) => <span className="text-muted">{dateTimeOf(j.startedAt)}</span> },
              { title: "Selesai", cells: (j) => <span className="text-muted">{dateTimeOf(j.endedAt)}</span> },
              { title: "Info", cells: (j) => <span className="text-muted">{j.info ? tp(j.info) : "-"}</span> },
            ]}
          />
        </div>
      ) : (
        <div className="max-h-[26rem] overflow-y-auto rounded-lg border border-line">
          {log.data?.length ? (
            log.data.map((l) => (
              <div key={l.id} className="flex gap-3 border-b border-line/70 px-3 py-1.5 text-xs last:border-0">
                <span className="shrink-0 whitespace-nowrap tabular-nums text-muted">{logTimeOf(l.loggedAt)}</span>
                <span className="w-14 shrink-0 font-medium">{l.level}</span>
                <span className="w-28 shrink-0 truncate text-muted">{l.robotName ?? "-"}</span>
                <span className="break-all">{tp(l.message)}</span>
              </div>
            ))
          ) : (
            <p className="px-3 py-8 text-center text-sm text-muted">
              {log.isFetching ? t("Memuat...") : t("Belum ada data.")}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
